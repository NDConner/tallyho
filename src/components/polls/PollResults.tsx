"use client";

import type { PollPublicSummary, PublicQuestion, SummaryBucket } from "@/lib/polls/analytics-types";

function Bar({ b, top }: { b: SummaryBucket; top: boolean }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="w-32 shrink-0 truncate text-cream/75" title={b.label}>
        {b.label}
      </span>
      <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-white/10">
        <div
          className={`h-full rounded-full ${top ? "bg-magenta" : "bg-cyan"}`}
          style={{ width: `${Math.max(b.pct, b.count > 0 ? 2 : 0)}%` }}
        />
      </div>
      <span className="w-16 shrink-0 text-right text-xs tabular-nums text-cream/60">
        {b.pct}% · {b.count}
      </span>
    </div>
  );
}

function QuestionCard({ q }: { q: PublicQuestion }) {
  const maxCount = Math.max(0, ...q.buckets.map((b) => b.count));
  return (
    <section className="card p-5">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-display text-lg font-bold">{q.prompt}</h3>
        {q.npsScore !== null && (
          <span className="chip shrink-0 border border-cyan/30 text-xs text-cyan">NPS {q.npsScore}</span>
        )}
      </div>
      <div className="mt-3 space-y-1.5">
        {q.type === "open_text" ? (
          q.buckets.length ? (
            q.buckets.slice(0, 12).map((b, i) => (
              <div key={i} className="flex items-center justify-between gap-2 text-sm">
                <span className="text-cream/80">“{b.label}”</span>
                <span className="shrink-0 text-xs text-cream/50">×{b.count}</span>
              </div>
            ))
          ) : (
            <p className="text-sm text-cream/40">Individual written answers aren&apos;t shown here.</p>
          )
        ) : (
          q.buckets.map((b, i) => <Bar key={b.key ?? i} b={b} top={b.count > 0 && b.count === maxCount} />)
        )}
      </div>
      <div className="mt-2 text-xs text-cream/40">{q.responseCount} answered</div>
    </section>
  );
}

/** Privacy-safe public results (totals + bars). Used post-answer and on the
 *  public results page. Never carries demographics or raw identifiers. */
export function PollResults({ summary }: { summary: PollPublicSummary }) {
  return (
    <div className="space-y-4">
      <div className="text-sm text-cream/60">
        {summary.totalResponses} response{summary.totalResponses === 1 ? "" : "s"} so far
      </div>
      {summary.questions.map((q) => (
        <QuestionCard key={q.id} q={q} />
      ))}
    </div>
  );
}
