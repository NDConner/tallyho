import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  DEVICE_COOKIE,
  clientIpHash,
  currentUserId,
  logConsent,
  lookupPoll,
  newDeviceToken,
  userAgentHash,
} from "@/lib/polls/poll";
import { isPollOpen } from "@/lib/polls/lock";
import type { PollRespondent } from "@/lib/polls/types";

export const runtime = "nodejs";

/**
 * Begin (or resume) a response: set the anonymous device cookie, create the
 * poll_respondents row, and log answer-consent on first start. Idempotent — a
 * returning device/account resumes its existing row and prior answers.
 */
export async function POST(req: Request) {
  const { slug, source } = await req.json().catch(() => ({}) as { slug?: string; source?: string });
  if (!slug) return NextResponse.json({ ok: false, error: "Missing poll." }, { status: 400 });

  const ctx = await lookupPoll(String(slug));
  if (!ctx) return NextResponse.json({ ok: false, error: "We couldn't find that poll." }, { status: 404 });
  const { poll } = ctx;
  if (!isPollOpen(poll)) return NextResponse.json({ ok: false, error: "This poll is closed." }, { status: 423 });

  const userId = await currentUserId();
  if (poll.require_account && !userId) {
    return NextResponse.json({ ok: false, error: "Sign in to answer this poll." }, { status: 401 });
  }

  const jar = await cookies();
  let token: string | null = jar.get(DEVICE_COOKIE)?.value ?? null;
  const admin = createSupabaseAdminClient();

  let respondent: PollRespondent | null = null;
  if (token) {
    const { data } = await admin
      .from("poll_respondents")
      .select("*")
      .eq("poll_id", poll.id)
      .eq("device_token", token)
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
    if (respondent) token = respondent.device_token;
  }
  // A device row owned by a different account — start a fresh anonymous one.
  if (respondent && respondent.user_id && userId && respondent.user_id !== userId) {
    respondent = null;
    token = null;
  }

  let created = false;
  if (!respondent) {
    const newTok = token || newDeviceToken();
    const src = typeof source === "string" && source ? source.slice(0, 16) : "link";
    const { data, error } = await admin
      .from("poll_respondents")
      .insert({
        poll_id: poll.id,
        user_id: userId,
        device_token: newTok,
        source: src,
        ip_hash: clientIpHash(req),
        ua_hash: userAgentHash(req),
        status: "partial",
      })
      .select("*")
      .maybeSingle();
    if (error) {
      // unique(poll_id, device_token) race — adopt the existing row.
      const { data: existing } = await admin
        .from("poll_respondents")
        .select("*")
        .eq("poll_id", poll.id)
        .eq("device_token", newTok)
        .maybeSingle();
      respondent = (existing as PollRespondent | null) ?? null;
    } else {
      respondent = data as PollRespondent;
      created = true;
    }
    token = newTok;
  }
  if (!respondent || !token) {
    return NextResponse.json({ ok: false, error: "Could not start — please try again." }, { status: 500 });
  }

  if (created) {
    await logConsent(admin, {
      subjectType: "respondent",
      respondentId: respondent.id,
      pollId: poll.id,
      purpose: "answer",
      granted: true,
      policyVersion: String((poll.consent_config as { policy_version?: string })?.policy_version ?? "v1"),
      textShown: "By answering, you agree your responses may be used for this poll's results and analytics.",
      ipHash: clientIpHash(req),
      uaHash: userAgentHash(req),
    });
  }

  // Prior answers (for resume) — stored shape; the UI maps keys back to selections.
  const { data: prior } = await admin
    .from("poll_answers")
    .select("question_id, raw_answer, value_bucket, option_keys")
    .eq("respondent_id", respondent.id);

  const res = NextResponse.json({
    ok: true,
    respondentId: respondent.id,
    demographics: {
      age_range: respondent.age_range,
      gender: respondent.gender,
      location: respondent.location,
    },
    answers: prior ?? [],
    signedIn: Boolean(userId),
    claimed: Boolean(respondent.user_id),
  });
  res.cookies.set(DEVICE_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  return res;
}
