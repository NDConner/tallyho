"use client";

import { useState } from "react";
import type { PollCreatorAnalytics, SummaryBucket } from "@/lib/polls/analytics-types";

const FACET_LABEL: Record<string, string> = {
  age_range: "Age",
  gender: "Gender",
  location: "Location",
  segment: "Segment",
  source: "Channel",
};

function MiniBars({ buckets }: { buckets: SummaryBucket[] }) {
  const max = Math.max(0, ...buckets.map((b) => b.count));
  const shown = buckets.filter((b) => b.count > 0);
  if (!shown.length) return <p className="text-xs text-cream/40">No answers</p>;
  return (
    <div className="space-y-1">
      {shown.map((b, i) => (
        <div key={b.key ?? i} className="flex items-center gap-2 text-xs">
          <span className="w-24 shrink-0 truncate text-cream/60" title={b.label}>
            {b.label}
          </span>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
            <div className={`h-full rounded-full ${b.count === max ? "bg-magenta" : "bg-cyan"}`} style={{ width: `${b.pct}%` }} />
          </div>
          <span className="w-9 shrink-0 text-right tabular-nums text-cream/50">{b.pct}%</span>
        </div>
      ))}
    </div>
  );
}

/** Demographic cross-tabs. Cells with fewer than 5 responders are already
 *  suppressed by the analytics builder; this only displays what's allowed. */
export function CrossTabView({ analytics }: { analytics: PollCreatorAnalytics }) {
  const promptById = new Map(analytics.questions.map((q) => [q.id, q.prompt]));
  const availableFacets = [...new Set(analytics.crosstabs.map((c) => c.facet))];
  const [facet, setFacet] = useState(availableFacets[0] ?? "");

  if (!analytics.crosstabs.length) {
    return (
      <p className="text-sm text-cream/50">
        Not enough demographic data yet. Cross-tabs appear once at least 5 respondents share a trait (age,
        gender, location, channel…). Turn on demographic questions in the poll settings, or widen the audience.
      </p>
    );
  }

  const shown = analytics.crosstabs.filter((c) => c.facet === facet);
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {availableFacets.map((f) => (
          <button
            key={f}
            onClick={() => setFacet(f)}
            className={`chip text-sm ${facet === f ? "border border-magenta/40 bg-magenta/10 text-cream" : "hover:bg-white/10"}`}
          >
            {FACET_LABEL[f] ?? f}
          </button>
        ))}
      </div>

      <div className="mt-4 space-y-4">
        {shown.map((ct) => (
          <section key={ct.questionId + ct.facet} className="card p-5">
            <h4 className="text-sm font-semibold">{promptById.get(ct.questionId)}</h4>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              {ct.cells.map((cell) => (
                <div key={cell.facetValue} className="rounded-lg border border-white/10 p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-sm font-medium text-cream">{cell.facetValue}</span>
                    <span className="text-xs text-cream/40">n={cell.n}</span>
                  </div>
                  <MiniBars buckets={cell.buckets} />
                </div>
              ))}
            </div>
            {ct.suppressed > 0 && (
              <p className="mt-2 text-xs text-cream/35">
                {ct.suppressed} response{ct.suppressed === 1 ? "" : "s"} hidden — groups under 5 are suppressed to
                protect privacy.
              </p>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
