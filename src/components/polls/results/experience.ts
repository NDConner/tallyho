// ============================================================================
// Results "experience" — shared pure helpers + types for the fun viz layer.
// No server-only imports, so this is safe in client bundles.
//
// The experience scales across three creativity LEVELS:
//   • boardroom — clean animated BI (count-up bars, NPS gauge). Fast, calm.
//   • lively    — a 2D canvas reel: responses pour in, buckets race, confetti.
//   • film      — a cinematic 3D (WebGL) data film of the same accumulation.
// A creator sets the default; a viewer can "crank it" live.
// ============================================================================
import type { PollPublicSummary, PublicQuestion } from "@/lib/polls/analytics-types";

export type CreativityLevel = "boardroom" | "lively" | "film";
export const LEVELS: CreativityLevel[] = ["boardroom", "lively", "film"];

export const LEVEL_LABELS: Record<CreativityLevel, string> = {
  boardroom: "Boardroom",
  lively: "Lively",
  film: "Signal Film",
};
export const LEVEL_BLURB: Record<CreativityLevel, string> = {
  boardroom: "Clean, fast BI",
  lively: "Playful animated reel",
  film: "Cinematic 3D data film",
};
export const LEVEL_ICON: Record<CreativityLevel, string> = {
  boardroom: "📊",
  lively: "✨",
  film: "🎬",
};

// Vibrant, distinct chip palette (hex — for canvas/WebGL where Tailwind tokens
// aren't available). Index 0 (magenta) reads as the "hero" colour.
export const SCENE_COLORS = [
  "#FF2E88", // magenta
  "#22D3EE", // cyan
  "#FFC53D", // gold
  "#34D399", // green
  "#FF6FB0", // magenta-soft
  "#8B5CF6", // violet
  "#60A5FA", // blue
  "#F97316", // orange
  "#A3E635", // lime
  "#F472B6", // pink
];
export const INK = "#0B1026";
export const INK_SOFT = "#141A36";
export const CREAM = "#FBF7EF";

export function colorFor(i: number): string {
  return SCENE_COLORS[((i % SCENE_COLORS.length) + SCENE_COLORS.length) % SCENE_COLORS.length];
}

export interface VisBucket {
  key: string;
  label: string;
  count: number;
  pct: number;
  color: string;
}
export interface VisQuestion {
  id: string;
  prompt: string;
  type: string;
  total: number;
  buckets: VisBucket[];
  npsScore: number | null;
  isOpenText: boolean;
}

/** Derive the view model from a privacy-safe public summary. */
export function toVisQuestions(summary: PollPublicSummary): VisQuestion[] {
  return summary.questions.map((q: PublicQuestion) => {
    const buckets: VisBucket[] = q.buckets.map((b, i) => ({
      key: b.key ?? `b${i}`,
      label: b.label,
      count: b.count,
      pct: b.pct,
      color: colorFor(i),
    }));
    return {
      id: q.id,
      prompt: q.prompt,
      type: q.type,
      total: q.responseCount,
      buckets,
      npsScore: q.npsScore,
      isOpenText: q.type === "open_text",
    };
  });
}

/** Questions worth animating as a "pour-in" (closed types with ≥1 bucket). */
export function animatableQuestions(qs: VisQuestion[]): VisQuestion[] {
  return qs.filter((q) => !q.isOpenText && q.buckets.some((b) => b.count > 0));
}

/**
 * Deterministic interleave of bucket indices so a pour-in looks mixed, not
 * blocky. Returns an array of length `total` where bucket b appears `counts[b]`
 * times, spread as evenly as possible (largest-remainder stepping). We don't
 * have real submission order from a summary, so this stands in for it — the
 * reveal reads as a believable live accumulation.
 */
export function interleaveBuckets(counts: number[]): number[] {
  const total = counts.reduce((a, b) => a + b, 0);
  if (total <= 0) return [];
  const acc = counts.map(() => 0);
  const order: number[] = [];
  for (let k = 0; k < total; k++) {
    let best = -1;
    let bestDeficit = -Infinity;
    for (let b = 0; b < counts.length; b++) {
      if (acc[b] >= counts[b]) continue;
      const ideal = (counts[b] * (k + 1)) / total;
      const deficit = ideal - acc[b];
      if (deficit > bestDeficit) {
        bestDeficit = deficit;
        best = b;
      }
    }
    if (best < 0) break;
    acc[best]++;
    order.push(best);
  }
  return order;
}

export const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
export const easeOutCubic = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);
export const easeInOutCubic = (t: number) =>
  clamp01(t) < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * clamp01(t) + 2, 3) / 2;
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}
