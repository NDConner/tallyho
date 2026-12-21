import "server-only";
import { randomBytes, createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isPollOpen } from "./lock";
import type { ConsentPurpose, Poll, PollQuestion, PollRespondent } from "./types";

// ============================================================================
// Poll server helpers. These run in API route handlers behind the service-role
// key, gated by the poll's unguessable `slug` (respondents don't authenticate),
// exactly like the game's join-code flow in src/lib/join.ts.
// ============================================================================

// Cookie that carries the anonymous device token (httpOnly, signed by the host).
export const DEVICE_COOKIE = "ph_dev";

const SLUG_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"; // url-safe, no ambiguous chars
/** A long, unguessable public poll id (the share link). */
export function generatePollSlug(length = 22): string {
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) out += SLUG_ALPHABET[bytes[i] % SLUG_ALPHABET.length];
  return out;
}

/** A fresh anonymous device token (opaque; stored in the ph_dev cookie). */
export function newDeviceToken(): string {
  return randomBytes(18).toString("base64url");
}

const HASH_SALT = process.env.POLL_HASH_SALT || process.env.SUPABASE_SERVICE_ROLE_KEY || "tallyho-polls";
/** Salted, truncated SHA-256 — we store hashes of IP/UA for fraud velocity, never the raw values. */
export function hashValue(value: string | null | undefined): string | null {
  if (!value) return null;
  return createHash("sha256").update(`${HASH_SALT}:${value}`).digest("hex").slice(0, 32);
}

/** Best-effort client IP from the usual proxy headers (Render sits behind one). */
export function clientIpHash(req: Request): string | null {
  const xff = req.headers.get("x-forwarded-for");
  const ip = xff ? xff.split(",")[0].trim() : req.headers.get("x-real-ip");
  return hashValue(ip);
}

export function userAgentHash(req: Request): string | null {
  return hashValue(req.headers.get("user-agent"));
}

/** The signed-in user's id, or null (anonymous respondents have none). */
export async function currentUserId(): Promise<string | null> {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    return user?.id ?? null;
  } catch {
    return null;
  }
}

/** Resolve a poll + its questions by slug (service role; bypasses RLS). */
export async function lookupPoll(
  slug: string,
): Promise<{ poll: Poll; questions: PollQuestion[] } | null> {
  const supabase = createSupabaseAdminClient();
  const { data: poll } = await supabase
    .from("polls")
    .select("*")
    .eq("slug", slug.trim())
    .maybeSingle();
  if (!poll) return null;
  const { data: questions } = await supabase
    .from("poll_questions")
    .select("*")
    .eq("poll_id", poll.id)
    .order("position")
    .order("created_at");
  return { poll: poll as Poll, questions: (questions ?? []) as PollQuestion[] };
}

export type RespondentAccess =
  | { ok: true; poll: Poll; questions: PollQuestion[]; respondent: PollRespondent | null }
  | { ok: false; status: number; error: string };

/**
 * The single gate for a respondent write. Confirms the poll is open, enforces
 * `require_account`, and resolves the caller's respondent row by device token
 * (primary credential) or signed-in account. A row already bound to a different
 * account is refused — mirrors authorizeMember's claimed-slot rule.
 * `respondent` may be null (the caller must POST /api/poll/start first).
 */
export async function authorizeRespondent(
  slug: string,
  deviceToken: string | null,
  userId: string | null,
): Promise<RespondentAccess> {
  const ctx = await lookupPoll(slug);
  if (!ctx) return { ok: false, status: 404, error: "We couldn't find that poll." };
  const { poll, questions } = ctx;
  if (!isPollOpen(poll)) return { ok: false, status: 423, error: "This poll is closed." };
  if (poll.require_account && !userId) {
    return { ok: false, status: 401, error: "Sign in to answer this poll." };
  }

  const admin = createSupabaseAdminClient();
  let respondent: PollRespondent | null = null;
  if (deviceToken) {
    const { data } = await admin
      .from("poll_respondents")
      .select("*")
      .eq("poll_id", poll.id)
      .eq("device_token", deviceToken)
      .maybeSingle();
    respondent = (data as PollRespondent | null) ?? null;
  }
  if (!respondent && userId) {
    const { data } = await admin
      .from("poll_respondents")
      .select("*")
      .eq("poll_id", poll.id)
      .eq("user_id", userId)
      .maybeSingle();
    respondent = (data as PollRespondent | null) ?? null;
  }
  if (respondent && respondent.user_id && userId && respondent.user_id !== userId) {
    return { ok: false, status: 403, error: "This response belongs to another account." };
  }
  return { ok: true, poll, questions, respondent };
}

export interface ConsentInput {
  subjectType: "respondent" | "user" | "panel_member";
  respondentId?: string | null;
  userId?: string | null;
  pollId?: string | null;
  purpose: ConsentPurpose;
  channel?: string | null;
  granted?: boolean;
  policyVersion?: string | null;
  textShown?: string | null;
  ipHash?: string | null;
  uaHash?: string | null;
}

/** Append a consent record (best-effort; never blocks the answer flow). */
export async function logConsent(admin: SupabaseClient, input: ConsentInput): Promise<void> {
  try {
    await admin.from("consent_records").insert({
      subject_type: input.subjectType,
      respondent_id: input.respondentId ?? null,
      user_id: input.userId ?? null,
      poll_id: input.pollId ?? null,
      purpose: input.purpose,
      channel: input.channel ?? null,
      granted: input.granted ?? true,
      policy_version: input.policyVersion ?? null,
      text_shown: input.textShown ?? null,
      ip_hash: input.ipHash ?? null,
      ua_hash: input.uaHash ?? null,
    });
  } catch {
    /* non-fatal: consent logging must never break answering */
  }
}
