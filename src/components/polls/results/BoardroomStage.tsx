"use client";

import { useEffect, useRef, useState } from "react";
import { type VisQuestion, easeOutCubic, clamp01 } from "./experience";

// ============================================================================
// BoardroomStage — clean, fast BI. Bars count up to their share and NPS shows a
// gauge. Calm by design (creativity barely matters here). Self-contained: it
// re-animates whenever `playToken` changes.
// ============================================================================

export function BoardroomStage({
  questions,
  playToken,
}: {
  questions: VisQuestion[];
  playToken: number;
}) {
  const [r, setR] = useState(0); // reveal progress 0..1

  useEffect(() => {
    let raf = 0;
    const DUR = 1300;
    let start: number | null = null;
    setR(0);
    const tick = (ts: number) => {
      if (start == null) start = ts;
      const p = clamp01((ts - start) / DUR);
      setR(easeOutCubic(p));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playToken]);

  return (
    <div className="grid gap-4 p-1 sm:grid-cols-2">
      {questions.map((q) => (
        <div key={q.id} className="rounded-2xl border border-white/8 bg-ink-soft/70 p-5">
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-display text-base font-bold leading-tight">{q.prompt}</h3>
            {q.npsScore != null && <NpsGauge score={q.npsScore} r={r} />}
          </div>
          <div className="mt-3 space-y-2">
            {q.isOpenText ? (
              <OpenTextList q={q} r={r} />
            ) : (
              q.buckets.map((b) => {
                const shown = Math.round(b.count * r);
                const pct = q.total ? (shown / q.total) * 100 : 0;
                const isTop = b.count > 0 && b.count === Math.max(...q.buckets.map((x) => x.count));
                return (
                  <div key={b.key} className="flex items-center gap-2 text-sm">
                    <span className="w-28 shrink-0 truncate text-cream/75" title={b.label}>
                      {b.label}
                    </span>
                    <div className="h-3 flex-1 overflow-hidden rounded-full bg-white/8">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(pct, shown > 0 ? 2 : 0)}%`,
                          background: b.color,
                          boxShadow: isTop ? `0 0 16px ${b.color}66` : "none",
                        }}
                      />
                    </div>
                    <span className="w-14 shrink-0 text-right text-xs tabular-nums text-cream/60">
                      {Math.round((b.count / Math.max(1, q.total)) * 1000 * r) / 10}% · {shown}
                    </span>
                  </div>
                );
              })
            )}
          </div>
          <div className="mt-2 text-xs text-cream/40">{Math.round(q.total * r)} answered</div>
        </div>
      ))}
    </div>
  );
}

function OpenTextList({ q, r }: { q: VisQuestion; r: number }) {
  const show = Math.ceil(q.buckets.length * r);
  if (!q.buckets.length) return <p className="text-sm text-cream/40">Written answers aren&apos;t shown here.</p>;
  return (
    <div className="space-y-1.5">
      {q.buckets.slice(0, Math.max(1, show)).slice(0, 10).map((b, i) => (
        <div key={i} className="flex items-center justify-between gap-2 text-sm">
          <span className="truncate text-cream/80">“{b.label}”</span>
          <span className="shrink-0 text-xs text-cream/50">×{b.count}</span>
        </div>
      ))}
    </div>
  );
}

/** Semicircular NPS gauge (-100..100), needle animated by reveal `r`. */
function NpsGauge({ score, r }: { score: number; r: number }) {
  const shown = Math.round(score * r);
  // map -100..100 → 180..0 degrees (left=detractor, right=promoter)
  const angle = 180 - ((clamp01((shown + 100) / 200)) * 180);
  const rad = (angle * Math.PI) / 180;
  const cx = 44;
  const cy = 42;
  const rr = 34;
  const nx = cx + Math.cos(rad) * rr;
  const ny = cy - Math.sin(rad) * rr;
  const color = shown >= 50 ? "#34D399" : shown >= 0 ? "#FFC53D" : "#FF2E88";
  return (
    <svg width="88" height="52" viewBox="0 0 88 52" className="shrink-0">
      <path d="M10 42 A34 34 0 0 1 78 42" fill="none" stroke="#FF2E88" strokeOpacity="0.25" strokeWidth="6" strokeLinecap="round" />
      <path d="M44 8 A34 34 0 0 1 78 42" fill="none" stroke="#34D399" strokeOpacity="0.35" strokeWidth="6" strokeLinecap="round" />
      <line x1={cx} y1={cy} x2={nx} y2={ny} stroke={color} strokeWidth="3" strokeLinecap="round" />
      <circle cx={cx} cy={cy} r="4" fill={color} />
      <text x={cx} y={cy - 12} textAnchor="middle" fontSize="15" fontWeight="800" fill={color} fontFamily="var(--font-outfit), sans-serif">
        {shown}
      </text>
      <text x={cx} y={cy + 8} textAnchor="middle" fontSize="7" fill="rgba(251,247,239,0.5)">NPS</text>
    </svg>
  );
}
