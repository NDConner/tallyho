import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { pollsEnabled } from "@/lib/flags";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { buildPollCreatorAnalytics } from "@/lib/polls/analytics";
import { questionLifecycle, type QuestionLifecycle } from "@/lib/polls/lock";
import { CrossTabView } from "@/components/polls/CrossTabView";
import { ExportButton } from "@/components/polls/ExportButton";
import { ResultsExperience } from "@/components/polls/results/ResultsExperience";
import type { PollPublicSummary } from "@/lib/polls/analytics-types";

export const dynamic = "force-dynamic";

function Stat({ value, label }: { value: number | string; label: string }) {
  return (
    <div className="card p-4 text-center">
      <div className="font-display text-3xl font-black tabular-nums">{value}</div>
      <div className="label mt-1">{label}</div>
    </div>
  );
}

const LIFE: Record<QuestionLifecycle, { label: string; cls: string }> = {
  open: { label: "● Collecting", cls: "text-green" },
  closed: { label: "■ Closed", cls: "text-cream/50" },
  draft: { label: "○ Draft", cls: "text-cream/40" },
  scheduled: { label: "◷ Scheduled", cls: "text-cyan" },
  ended: { label: "■ Window ended", cls: "text-cream/50" },
};

export default async function PollAnalyticsPage({ params }: { params: Promise<{ id: string }> }) {
  if (!pollsEnabled()) notFound();
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Confirm ownership (RLS) BEFORE building analytics — the builder uses the
  // service role and would otherwise bypass ownership.
  const { data: poll } = await supabase.from("polls").select("id, slug").eq("id", id).maybeSingle();
  if (!poll) notFound();

  const analytics = await buildPollCreatorAnalytics(id);
  if (!analytics) notFound();

  const summary: PollPublicSummary = {
    version: analytics.version,
    pollId: analytics.pollId,
    title: analytics.title,
    description: analytics.description,
    totalResponses: analytics.totalResponses,
    questions: analytics.questions,
  };

  return (
    <div>
      <Link href={`/dashboard/polls/${id}`} className="text-sm text-cream/50 hover:text-cream">
        ← Back to poll
      </Link>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-display text-3xl font-black">{analytics.title}</h1>
        <ExportButton columns={analytics.exportColumns} rows={analytics.exportRows} filename={`${poll.slug}-responses.csv`} />
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat value={analytics.totalResponses} label="Responses" />
        <Stat value={analytics.completed} label="Completed" />
        <Stat value={analytics.started} label="Started" />
        <Stat value={analytics.questions.length} label="Questions" />
      </div>

      {analytics.byChannel.length > 1 && (
        <p className="mt-3 text-xs text-cream/50">
          Channels:{" "}
          {analytics.byChannel.map((c) => `${c.source} (${c.count})`).join(" · ")}
        </p>
      )}

      <h2 className="mt-8 mb-3 font-display text-xl font-bold">By question</h2>
      <div className="space-y-2">
        {analytics.questions.map((q, i) => {
          const life = questionLifecycle({ status: q.status, opens_at: q.opensAt, closes_at: q.closesAt });
          const meta = LIFE[life];
          return (
            <div key={q.id} className="card flex flex-wrap items-center justify-between gap-x-4 gap-y-1 p-4">
              <div className="min-w-0">
                <p className="font-medium">
                  <span className="mr-1.5 text-cream/40">{i + 1}.</span>
                  {q.prompt}
                </p>
                {q.topLabel && (
                  <p className="mt-0.5 text-xs text-cream/50">
                    Top answer: <span className="text-cream/80">{q.topLabel}</span>
                  </p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-4 text-xs">
                <span className={`font-semibold ${meta.cls}`}>{meta.label}</span>
                <span className="tabular-nums text-cream/60">
                  {q.responseCount} {q.responseCount === 1 ? "answer" : "answers"}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      <h2 className="mt-8 mb-3 font-display text-xl font-bold">Overall results</h2>
      {analytics.totalResponses > 0 ? (
        <ResultsExperience summary={summary} defaultLevel="lively" />
      ) : (
        <p className="text-sm text-cream/50">No responses yet. Share the poll to start collecting.</p>
      )}

      <h2 className="mt-8 mb-3 font-display text-xl font-bold">By demographic</h2>
      <CrossTabView analytics={analytics} />
    </div>
  );
}
