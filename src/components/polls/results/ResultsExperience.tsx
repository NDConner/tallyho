"use client";

import { useMemo, useRef, useState, useEffect } from "react";
import dynamic from "next/dynamic";
import type { PollPublicSummary } from "@/lib/polls/analytics-types";
import { PollResults } from "../PollResults";
import { BoardroomStage } from "./BoardroomStage";
import { LivelyStage } from "./LivelyStage";
import {
  type CreativityLevel,
  LEVELS,
  LEVEL_LABELS,
  LEVEL_BLURB,
  LEVEL_ICON,
  toVisQuestions,
  animatableQuestions,
  prefersReducedMotion,
} from "./experience";

// 3D tier is heavy (Three.js) — load it only when the viewer selects it.
const SignalFilmStage = dynamic(() => import("./SignalFilmStage").then((m) => m.SignalFilmStage), {
  ssr: false,
  loading: () => (
    <div className="grid h-[420px] place-items-center rounded-2xl bg-ink-soft/70 text-sm text-cream/50">
      Loading the film stage…
    </div>
  ),
});

// ============================================================================
// ResultsExperience — the tiered "fun results" surface. A creator sets a default
// vibe (defaultLevel/defaultCreativity); the viewer can crank it live when
// `allowViewerControl`. Boardroom = clean BI; Lively = 2D reel; Signal Film = 3D.
// ============================================================================

export function ResultsExperience({
  summary,
  defaultLevel = "lively",
  defaultCreativity = 0.55,
  allowViewerControl = true,
}: {
  summary: PollPublicSummary;
  defaultLevel?: CreativityLevel;
  defaultCreativity?: number;
  allowViewerControl?: boolean;
}) {
  const vis = useMemo(() => toVisQuestions(summary), [summary]);
  const anim = useMemo(() => animatableQuestions(vis), [vis]);
  const canAnimate = anim.length > 0 && summary.totalResponses > 0;

  const [level, setLevel] = useState<CreativityLevel>(canAnimate ? defaultLevel : "boardroom");
  const [creativity, setCreativity] = useState(defaultCreativity);
  const [heroId, setHeroId] = useState<string>(anim[0]?.id ?? vis[0]?.id ?? "");
  const [playToken, setPlayToken] = useState(0);
  const [seekT, setSeekT] = useState<number | null>(null);
  const scrubRef = useRef<HTMLInputElement | null>(null);

  // Respect reduced-motion: start calm.
  useEffect(() => {
    if (prefersReducedMotion()) setLevel("boardroom");
  }, []);

  const heroIndex = Math.max(0, anim.findIndex((q) => q.id === heroId));
  const availableLevels: CreativityLevel[] = canAnimate ? LEVELS : ["boardroom"];

  const replay = () => {
    setSeekT(null);
    setPlayToken((p) => p + 1);
    if (scrubRef.current) scrubRef.current.value = "0";
  };

  const onProgress = (t: number) => {
    if (seekT == null && scrubRef.current) scrubRef.current.value = String(Math.round(t * 1000));
  };

  const switchLevel = (l: CreativityLevel) => {
    setLevel(l);
    setSeekT(null);
    setPlayToken((p) => p + 1);
    if (scrubRef.current) scrubRef.current.value = "0";
  };

  // No data yet → simple empty state.
  if (summary.totalResponses === 0) {
    return (
      <div className="card grid place-items-center p-10 text-center">
        <div className="text-3xl">📥</div>
        <p className="mt-2 text-sm text-cream/60">No responses yet — share the link and watch them pour in.</p>
      </div>
    );
  }

  const showReel = (level === "lively" || level === "film") && canAnimate;

  return (
    <div className="space-y-3">
      {/* Mode switcher + total */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-full border border-white/10 bg-ink-soft/70 p-1">
          {availableLevels.map((l) => (
            <button
              key={l}
              onClick={() => switchLevel(l)}
              className={`rounded-full px-3 py-1.5 text-sm font-semibold transition ${
                level === l ? "bg-magenta text-white shadow-[0_6px_20px_-8px_rgba(255,46,136,0.8)]" : "text-cream/70 hover:text-cream"
              }`}
              title={LEVEL_BLURB[l]}
            >
              <span className="mr-1">{LEVEL_ICON[l]}</span>
              {LEVEL_LABELS[l]}
            </button>
          ))}
        </div>
        <div className="text-sm text-cream/60">
          <span className="font-display text-lg font-black text-cream">{summary.totalResponses}</span> response
          {summary.totalResponses === 1 ? "" : "s"}
        </div>
      </div>

      {/* Hero-question tabs (reel modes only) */}
      {showReel && anim.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {anim.map((q) => (
            <button
              key={q.id}
              onClick={() => {
                setHeroId(q.id);
                setSeekT(null);
                setPlayToken((p) => p + 1);
              }}
              className={`max-w-[200px] truncate rounded-full border px-3 py-1 text-xs transition ${
                q.id === heroId ? "border-cyan bg-cyan/10 text-cream" : "border-white/12 text-cream/60 hover:border-white/30"
              }`}
              title={q.prompt}
            >
              {q.prompt}
            </button>
          ))}
        </div>
      )}

      {/* Stage */}
      {level === "boardroom" && <BoardroomStage questions={vis} playToken={playToken} />}
      {level === "lively" && canAnimate && (
        <LivelyStage
          questions={anim}
          heroIndex={heroIndex}
          creativity={creativity}
          playToken={playToken}
          seekT={seekT}
          onProgress={onProgress}
        />
      )}
      {level === "film" && canAnimate && (
        <SignalFilmStage
          questions={anim}
          heroIndex={heroIndex}
          creativity={creativity}
          playToken={playToken}
          seekT={seekT}
          onProgress={onProgress}
        />
      )}

      {/* Transport */}
      {allowViewerControl && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/8 bg-ink-soft/50 px-4 py-3">
          <button onClick={replay} className="btn btn-secondary px-4 py-2 text-sm">
            ▶ Replay
          </button>

          {showReel && (
            <>
              <input
                ref={scrubRef}
                type="range"
                min={0}
                max={1000}
                defaultValue={0}
                onInput={(e) => setSeekT(Number((e.target as HTMLInputElement).value) / 1000)}
                className="h-1.5 flex-1 min-w-[140px] cursor-pointer accent-magenta"
                aria-label="Scrub the reel"
              />
              <label className="flex items-center gap-2 text-xs text-cream/60">
                <span className="hidden sm:inline">Creativity</span>
                <span aria-hidden>🎛️</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(creativity * 100)}
                  onChange={(e) => setCreativity(Number(e.target.value) / 100)}
                  className="h-1.5 w-24 cursor-pointer accent-cyan"
                  aria-label="Creativity level"
                />
              </label>
            </>
          )}
        </div>
      )}

      {/* Always-available plain breakdown (accessible fallback + the detail) */}
      <details className="group">
        <summary className="cursor-pointer select-none text-xs text-cream/45 hover:text-cream/70">
          Show the plain numbers
        </summary>
        <div className="mt-3">
          <PollResults summary={summary} />
        </div>
      </details>
    </div>
  );
}
