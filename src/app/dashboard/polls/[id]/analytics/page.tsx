import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { pollsEnabled } from "@/lib/flags";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { buildPollCreatorAnalytics } from "@/lib/polls/analytics";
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
