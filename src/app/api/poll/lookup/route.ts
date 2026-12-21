import { NextResponse } from "next/server";
import { lookupPoll } from "@/lib/polls/poll";
import { isPollOpen, pollClosedReason } from "@/lib/polls/lock";

export const runtime = "nodejs";

/** Public poll meta + questions by slug. No secrets, no respondent context. */
export async function POST(req: Request) {
  const { slug } = await req.json().catch(() => ({ slug: "" }));
  if (!slug) return NextResponse.json({ ok: false, error: "Missing poll." }, { status: 400 });

  const ctx = await lookupPoll(String(slug));
  if (!ctx) return NextResponse.json({ ok: false, error: "We couldn't find that poll." }, { status: 404 });
  const { poll, questions } = ctx;

  return NextResponse.json({
    ok: true,
    poll: {
      id: poll.id,
      title: poll.title,
      description: poll.description,
      slug: poll.slug,
      status: poll.status,
      open: isPollOpen(poll),
      closedReason: pollClosedReason(poll),
      resultVisibility: poll.result_visibility,
      requireAccount: poll.require_account,
      collectDemographics: poll.collect_demographics ?? [],
      settings: poll.settings ?? {},
    },
    questions: questions.map((q) => ({
      id: q.id,
      prompt: q.prompt,
      type: q.type,
      options: q.options,
      required: q.required,
      position: q.position,
    })),
  });
}
