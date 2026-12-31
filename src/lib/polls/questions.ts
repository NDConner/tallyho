// Poll question-type metadata + the answer-row builder (raw value + the faceted
// `value_bucket`/`option_keys` used for pivoting). Pure / client-safe.
import { normalize } from "@/lib/match";
import type { PollOption, PollQuestionType, PollType } from "./types";

/** Poll themes (0012). Drives the create picker + browse/For-You framing. */
export const POLL_TYPES: { type: PollType; label: string; emoji: string; hint: string }[] = [
  { type: "fun", label: "Fun", emoji: "🎉", hint: "Friends, vibes, hot takes" },
  { type: "informational", label: "Informational", emoji: "📊", hint: "Learn what people think" },
  { type: "travel", label: "Travel", emoji: "✈️", hint: "Trips, places, plans" },
  { type: "consumer", label: "Consumer", emoji: "🛍️", hint: "Products, brands, buying" },
];

export function pollTypeMeta(type: PollType | undefined | null) {
  return POLL_TYPES.find((t) => t.type === type) ?? POLL_TYPES[0];
}

export const POLL_QUESTION_TYPES: {
  type: PollQuestionType;
  label: string;
  hasOptions: boolean;
  help: string;
}[] = [
  { type: "single_select", label: "Single choice", hasOptions: true, help: "Pick exactly one" },
  { type: "multi_select", label: "Multiple choice", hasOptions: true, help: "Pick any that apply" },
  { type: "likelihood", label: "Scale", hasOptions: true, help: "A labelled scale (e.g. disagree → agree)" },
  { type: "rating", label: "Star rating", hasOptions: false, help: "1–5 stars" },
  { type: "nps", label: "Recommend (0–10)", hasOptions: false, help: "Net-promoter style score" },
  { type: "ranking", label: "Ranking", hasOptions: true, help: "Put the options in order" },
  { type: "open_text", label: "Open text", hasOptions: false, help: "Free response" },
];

export const CLOSED_TYPES: PollQuestionType[] = ["single_select", "multi_select", "likelihood", "ranking"];
export const RATING_MAX = 5;

export function questionHasOptions(type: PollQuestionType): boolean {
  return POLL_QUESTION_TYPES.find((t) => t.type === type)?.hasOptions ?? false;
}

export function npsBand(v: number): "promoter" | "passive" | "detractor" {
  if (v >= 9) return "promoter";
  if (v >= 7) return "passive";
  return "detractor";
}

/** What the client sends for one answer; the server normalizes it into a row. */
export interface AnswerInput {
  key?: string; // single_select, likelihood
  keys?: string[]; // multi_select (set), ranking (ordered)
  value?: number; // rating, nps
  text?: string; // open_text
}

export interface AnswerRow {
  raw_answer: string | null;
  value_bucket: string | null;
  option_keys: string[] | null;
}

function dedupeKeepOrder(keys: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const k of keys) if (!seen.has(k)) { seen.add(k); out.push(k); }
  return out;
}

/**
 * Turn a client answer into the stored row, or return an error. `value_bucket`
 * is the edit-proof pivot value (option key / band / normalized text);
 * `option_keys` carries the set/ordered keys for multi_select & ranking.
 */
export function buildAnswerRow(
  type: PollQuestionType,
  options: PollOption[] | null,
  input: AnswerInput,
): AnswerRow | { error: string } {
  const labelOf = (k: string) => options?.find((o) => o.key === k)?.label ?? k;
  const validKey = (k: string) => !options || options.some((o) => o.key === k);

  switch (type) {
    case "single_select":
    case "likelihood": {
      const k = (input.key ?? "").trim();
      if (!k || !validKey(k)) return { error: "Pick an option." };
      return { raw_answer: labelOf(k), value_bucket: k, option_keys: [k] };
    }
    case "multi_select": {
      const keys = dedupeKeepOrder((input.keys ?? []).map((k) => String(k).trim()).filter(Boolean).filter(validKey)).sort();
      if (!keys.length) return { error: "Pick at least one option." };
      return { raw_answer: keys.map(labelOf).join(", "), value_bucket: null, option_keys: keys };
    }
    case "ranking": {
      const keys = dedupeKeepOrder((input.keys ?? []).map((k) => String(k).trim()).filter(Boolean).filter(validKey));
      if (!keys.length) return { error: "Rank the options." };
      return { raw_answer: keys.map(labelOf).join(" › "), value_bucket: keys[0] ?? null, option_keys: keys };
    }
    case "rating": {
      const v = Math.round(Number(input.value));
      if (!Number.isFinite(v) || v < 1 || v > RATING_MAX) return { error: "Choose a rating." };
      return { raw_answer: String(v), value_bucket: String(v), option_keys: null };
    }
    case "nps": {
      const v = Math.round(Number(input.value));
      if (!Number.isFinite(v) || v < 0 || v > 10) return { error: "Choose a score from 0 to 10." };
      return { raw_answer: String(v), value_bucket: npsBand(v), option_keys: null };
    }
    case "open_text": {
      const t = (input.text ?? "").trim();
      if (!t) return { error: "Type an answer." };
      return { raw_answer: t.slice(0, 2000), value_bucket: normalize(t).slice(0, 200) || null, option_keys: null };
    }
    default:
      return { error: "Unsupported question type." };
  }
}
