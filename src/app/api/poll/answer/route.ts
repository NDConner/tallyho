import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { DEVICE_COOKIE, authorizeRespondent, currentUserId } from "@/lib/polls/poll";
import { isQuestionOpen } from "@/lib/polls/lock";
import { buildAnswerRow, type AnswerInput } from "@/lib/polls/questions";

export const runtime = "nodejs";

/** Save one answer. Gated by slug + device token; upserts on (question, respondent). */
export async function POST(req: Request) {
  const { slug, questionId, answer } = await req.json().catch(() => ({}));
  if (!slug || !questionId) return NextResponse.json({ ok: false }, { status: 400 });

  const jar = await cookies();
  const token = jar.get(DEVICE_COOKIE)?.value ?? null;
  const userId = await currentUserId();
  const access = await authorizeRespondent(String(slug), token, userId);
  if (!access.ok) return NextResponse.json({ ok: false, error: access.error }, { status: access.status });
  const { poll, questions, respondent } = access;
  if (!respondent) return NextResponse.json({ ok: false, error: "start_required" }, { status: 409 });

  const q = questions.find((x) => x.id === questionId);
  if (!q) return NextResponse.json({ ok: false, error: "Unknown question." }, { status: 400 });
  // Per-question lifecycle gate: the poll may be open but this question closed.
  if (!isQuestionOpen(poll, q)) {
    return NextResponse.json({ ok: false, error: "This question has closed." }, { status: 423 });
  }

  const built = buildAnswerRow(q.type, q.options, (answer ?? {}) as AnswerInput);
  if ("error" in built) return NextResponse.json({ ok: false, error: built.error }, { status: 400 });

  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("poll_answers").upsert(
    {
      poll_id: poll.id,
      question_id: q.id,
      respondent_id: respondent.id,
      raw_answer: built.raw_answer,
      value_bucket: built.value_bucket,
      option_keys: built.option_keys,
    },
    { onConflict: "question_id,respondent_id" },
  );
  if (error) return NextResponse.json({ ok: false, error: "Could not save — try again." }, { status: 500 });
  return NextResponse.json({ ok: true });
}
