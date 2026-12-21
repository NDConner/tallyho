import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { DEVICE_COOKIE, currentUserId, lookupPoll } from "@/lib/polls/poll";
import { buildPollPublicSummary } from "@/lib/polls/analytics";
import type { PollRespondent } from "@/lib/polls/types";

export const runtime = "nodejs";

/**
 * Mark a response complete and return the quick-results summary when the poll's
 * visibility allows. Finishing is allowed even if the poll just closed (answers
 * are already saved per-question); we only resolve the caller's own row.
 */
export async function POST(req: Request) {
  const { slug } = await req.json().catch(() => ({}));
  if (!slug) return NextResponse.json({ ok: false }, { status: 400 });

  const ctx = await lookupPoll(String(slug));
  if (!ctx) return NextResponse.json({ ok: false, error: "We couldn't find that poll." }, { status: 404 });
  const { poll } = ctx;

  const jar = await cookies();
  const token = jar.get(DEVICE_COOKIE)?.value ?? null;
  const userId = await currentUserId();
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
  }
  if (respondent && respondent.user_id && userId && respondent.user_id !== userId) {
    return NextResponse.json({ ok: false, error: "This response belongs to another account." }, { status: 403 });
  }
  if (respondent && respondent.status !== "complete") {
    await admin
      .from("poll_respondents")
      .update({ status: "complete", submitted_at: new Date().toISOString() })
      .eq("id", respondent.id);
  }

  const showResults = poll.result_visibility === "after_answer" || poll.result_visibility === "public";
  const summary = showResults ? await buildPollPublicSummary(poll.id) : null;
  return NextResponse.json({ ok: true, resultVisibility: poll.result_visibility, summary });
}
