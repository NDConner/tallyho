import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { pollsEnabled } from "@/lib/flags";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { PollEditor, type EditorPoll, type EditorQuestion } from "@/components/polls/PollEditor";
import { SharePanel } from "@/components/polls/SharePanel";

export const dynamic = "force-dynamic";

function baseUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
}

export default async function ManagePollPage({ params }: { params: Promise<{ id: string }> }) {
  if (!pollsEnabled()) notFound();
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // RLS ensures only the owner can read this poll.
  const { data: poll } = await supabase.from("polls").select("*").eq("id", id).maybeSingle();
  if (!poll) notFound();
  const { data: questions } = await supabase
    .from("poll_questions")
    .select("*")
    .eq("poll_id", id)
    .order("position")
    .order("created_at");

  const editorPoll: EditorPoll = {
    id: poll.id,
    title: poll.title,
    description: poll.description,
    status: poll.status,
    poll_type: poll.poll_type ?? "fun",
    result_visibility: poll.result_visibility,
    require_account: poll.require_account,
    collect_demographics: poll.collect_demographics ?? [],
  };
  const editorQuestions: EditorQuestion[] = (questions ?? []).map((q) => ({
    id: q.id,
    prompt: q.prompt,
    type: q.type,
    options: q.options,
    required: q.required,
    position: q.position,
    status: q.status ?? "open",
    opens_at: q.opens_at ?? null,
    closes_at: q.closes_at ?? null,
  }));

  return (
    <div>
      <Link href="/dashboard/polls" className="text-sm text-cream/50 hover:text-cream">
        ← Back to polls
      </Link>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <h1 className="font-display text-3xl font-black">{poll.title}</h1>
        <div className="flex gap-2">
          <Link href={`/p/${poll.slug}`} target="_blank" className="btn btn-ghost text-sm">
            ↗ Open live
          </Link>
          <Link href={`/dashboard/polls/${poll.id}/analytics`} className="btn btn-primary text-sm">
            📈 Analytics
          </Link>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_320px]">
        <div>
          <PollEditor poll={editorPoll} questions={editorQuestions} />
        </div>
        <aside>
          <section className="card p-5 lg:sticky lg:top-6">
            <h2 className="font-display text-sm font-bold">Share</h2>
            <p className="mt-1 text-xs text-cream/50">
              {poll.status === "open"
                ? "Your poll is live — send it anywhere."
                : "Open the poll (left) to start collecting responses."}
            </p>
            <div className="mt-3">
              <SharePanel slug={poll.slug} title={poll.title} baseUrl={baseUrl()} />
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
