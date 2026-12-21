import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { DEVICE_COOKIE, logConsent, lookupPoll } from "@/lib/polls/poll";
import type { PollRespondent } from "@/lib/polls/types";

export const runtime = "nodejs";

/**
 * Bind this device's anonymous response to the signed-in account, atomically and
 * only if still unclaimed — mirrors /api/join/claim. After this the response is
 * part of the person's history.
 */
export async function POST(req: Request) {
  const { slug } = await req.json().catch(() => ({}));
  if (!slug) return NextResponse.json({ ok: false, error: "Missing poll." }, { status: 400 });

  const authed = await createSupabaseServerClient();
  const {
    data: { user },
  } = await authed.auth.getUser();
  if (!user) return NextResponse.json({ ok: false, error: "Sign in first." }, { status: 401 });

  const ctx = await lookupPoll(String(slug));
  if (!ctx) return NextResponse.json({ ok: false, error: "We couldn't find that poll." }, { status: 404 });
  const { poll } = ctx;

  const jar = await cookies();
  const token = jar.get(DEVICE_COOKIE)?.value ?? null;
  if (!token) return NextResponse.json({ ok: false, error: "No response to link." }, { status: 400 });

  const admin = createSupabaseAdminClient();
  const { data: respondent } = await admin
    .from("poll_respondents")
    .select("*")
    .eq("poll_id", poll.id)
    .eq("device_token", token)
    .maybeSingle();
  const r = respondent as PollRespondent | null;
  if (!r) return NextResponse.json({ ok: false, error: "No response to link." }, { status: 404 });
  if (r.user_id === user.id) return NextResponse.json({ ok: true, alreadyMine: true });
  if (r.user_id) return NextResponse.json({ ok: false, error: "Already linked to another account." }, { status: 409 });

  // One account holds at most one response per poll.
  const { data: mine } = await admin
    .from("poll_respondents")
    .select("id")
    .eq("poll_id", poll.id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (mine) {
    return NextResponse.json(
      { ok: false, error: "You already answered this poll on another device." },
      { status: 409 },
    );
  }

  const { data: updated, error } = await admin
    .from("poll_respondents")
    .update({ user_id: user.id })
    .eq("id", r.id)
    .is("user_id", null)
    .select("id")
    .maybeSingle();
  if (error || !updated) {
    return NextResponse.json({ ok: false, error: "Could not link — please try again." }, { status: 409 });
  }

  await logConsent(admin, {
    subjectType: "user",
    userId: user.id,
    respondentId: r.id,
    pollId: poll.id,
    purpose: "account_demographics",
    granted: true,
    policyVersion: "v1",
    textShown: "You linked this poll response to your account.",
  });
  return NextResponse.json({ ok: true });
}
