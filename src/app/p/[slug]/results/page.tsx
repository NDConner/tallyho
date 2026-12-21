import Link from "next/link";
import { notFound } from "next/navigation";
import { pollsEnabled } from "@/lib/flags";
import { lookupPoll } from "@/lib/polls/poll";
import { buildPollPublicSummary } from "@/lib/polls/analytics";
import { PollResults } from "@/components/polls/PollResults";

export const dynamic = "force-dynamic";

export default async function PublicResultsPage({ params }: { params: Promise<{ slug: string }> }) {
  if (!pollsEnabled()) notFound();
  const { slug } = await params;
  const ctx = await lookupPoll(slug);
  if (!ctx) notFound();
  const { poll } = ctx;

  if (poll.result_visibility !== "public") {
    return (
      <div className="mx-auto mt-10 max-w-md px-4">
        <div className="card p-8 text-center">
          <h1 className="font-display text-2xl font-bold">{poll.title}</h1>
          <p className="mt-2 text-sm text-cream/60">Results for this poll are private.</p>
          <Link href={`/p/${slug}`} className="btn btn-primary mt-6">
            Answer this poll →
          </Link>
        </div>
      </div>
    );
  }

  const summary = await buildPollPublicSummary(poll.id);
  return (
    <div className="mx-auto max-w-xl px-4 py-8">
      <h1 className="font-display text-3xl font-black">{poll.title}</h1>
      {poll.description && <p className="mt-1 text-sm text-cream/70">{poll.description}</p>}
      <div className="mt-6">
        {summary && summary.totalResponses > 0 ? (
          <PollResults summary={summary} />
        ) : (
          <p className="text-sm text-cream/50">No responses yet — be the first.</p>
        )}
      </div>
      <div className="mt-6">
        <Link href={`/p/${slug}`} className="btn btn-ghost">
          Answer this poll →
        </Link>
      </div>
    </div>
  );
}
