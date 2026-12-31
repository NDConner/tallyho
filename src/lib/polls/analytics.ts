import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { normalize } from "@/lib/match";
import { RATING_MAX } from "./questions";
import type { Poll, PollAnswer, PollOption, PollQuestion, PollRespondent } from "./types";
import type {
  CrossTab,
  CrossTabCell,
  CreatorQuestion,
  PollCreatorAnalytics,
  PollPublicSummary,
  PublicQuestion,
  SummaryBucket,
} from "./analytics-types";

export type {
  CrossTab,
  CrossTabCell,
  CreatorQuestion,
  PollCreatorAnalytics,
  PollPublicSummary,
  PublicQuestion,
  SummaryBucket,
} from "./analytics-types";

// ============================================================================
// Poll analytics. Two builders enforce privacy STRUCTURALLY (like recap.ts'
// public recap vs. host analytics):
//   • buildPollPublicSummary  — safe for anyone (totals + bars, no demographics,
//     no identifiers, open-text singletons hidden).
//   • buildPollCreatorAnalytics — owner-only (the caller MUST confirm ownership
//     before calling): adds demographic cross-tabs with small-cell suppression,
//     full open-text, funnel, timeline, and CSV export rows.
// Aggregation is app-side + lazily cached into polls.analytics_cache once a poll
// is closed, mirroring getOrBuildRecap.
// ============================================================================

export const ANALYTICS_VERSION = 1;
const SUPPRESS_THRESHOLD = 5; // demographic cells with fewer responders are hidden
const FACETS: (keyof Pick<PollRespondent, "age_range" | "gender" | "location" | "segment" | "source">)[] = [
  "age_range",
  "gender",
  "location",
  "segment",
  "source",
];

type Loaded = {
  poll: Poll;
  questions: PollQuestion[];
  respondents: PollRespondent[];
  answers: PollAnswer[];
};

async function loadPollData(admin: SupabaseClient, pollId: string): Promise<Loaded | null> {
  const { data: poll } = await admin.from("polls").select("*").eq("id", pollId).maybeSingle();
  if (!poll) return null;
  const [{ data: questions }, { data: respondents }, { data: answers }] = await Promise.all([
    admin.from("poll_questions").select("*").eq("poll_id", pollId).order("position").order("created_at"),
    admin.from("poll_respondents").select("*").eq("poll_id", pollId),
    admin.from("poll_answers").select("*").eq("poll_id", pollId),
  ]);
  return {
    poll: poll as Poll,
    questions: (questions ?? []) as PollQuestion[],
    respondents: (respondents ?? []) as PollRespondent[],
    answers: (answers ?? []) as PollAnswer[],
  };
}

function pctOf(n: number, total: number): number {
  return total ? Math.round((n / total) * 1000) / 10 : 0;
}

/** Tally one question's answers into display buckets (option order preserved for
 *  closed types). `includeSingletons=false` hides one-off open-text (privacy). */
function questionBuckets(q: PollQuestion, answers: PollAnswer[], includeSingletons = true): SummaryBucket[] {
  const total = answers.length;
  const opts = (q.options ?? []) as PollOption[];

  if (q.type === "single_select" || q.type === "likelihood") {
    const counts = new Map<string, number>();
    for (const a of answers) {
      const k = a.value_bucket ?? a.option_keys?.[0] ?? null;
      if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    const buckets = opts.map((o) => ({ key: o.key, label: o.label, count: counts.get(o.key) ?? 0, pct: pctOf(counts.get(o.key) ?? 0, total) }));
    for (const [k, c] of counts) if (!opts.some((o) => o.key === k)) buckets.push({ key: k, label: k, count: c, pct: pctOf(c, total) });
    return buckets;
  }

  if (q.type === "multi_select" || q.type === "ranking") {
    const counts = new Map<string, number>();
    for (const a of answers) for (const k of a.option_keys ?? []) counts.set(k, (counts.get(k) ?? 0) + 1);
    const buckets = opts.map((o) => ({ key: o.key, label: o.label, count: counts.get(o.key) ?? 0, pct: pctOf(counts.get(o.key) ?? 0, total) }));
    return buckets.sort((a, b) => b.count - a.count);
  }

  if (q.type === "rating") {
    const counts = new Map<number, number>();
    for (const a of answers) {
      const v = Number(a.value_bucket);
      if (Number.isFinite(v)) counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    return Array.from({ length: RATING_MAX }, (_, i) => i + 1).map((v) => ({
      key: String(v),
      label: `${v}★`,
      count: counts.get(v) ?? 0,
      pct: pctOf(counts.get(v) ?? 0, total),
    }));
  }

  if (q.type === "nps") {
    const labelMap: Record<string, string> = {
      promoter: "Promoter (9–10)",
      passive: "Passive (7–8)",
      detractor: "Detractor (0–6)",
    };
    const counts = new Map<string, number>();
    for (const a of answers) if (a.value_bucket) counts.set(a.value_bucket, (counts.get(a.value_bucket) ?? 0) + 1);
    return ["promoter", "passive", "detractor"].map((k) => ({
      key: k,
      label: labelMap[k],
      count: counts.get(k) ?? 0,
      pct: pctOf(counts.get(k) ?? 0, total),
    }));
  }

  // open_text: group by normalized bucket, label with a representative casing.
  const groups = new Map<string, { label: string; count: number }>();
  for (const a of answers) {
    const key = a.value_bucket || normalize(a.raw_answer ?? "");
    if (!key) continue;
    const cur = groups.get(key);
    if (cur) cur.count += 1;
    else groups.set(key, { label: (a.raw_answer ?? "").trim() || key, count: 1 });
  }
  let arr = [...groups.values()].sort((a, b) => b.count - a.count);
  if (!includeSingletons) arr = arr.filter((g) => g.count >= 2);
  return arr.map((g) => ({ key: null, label: g.label, count: g.count, pct: pctOf(g.count, total) }));
}

function npsScore(answers: PollAnswer[]): number | null {
  if (!answers.length) return 0;
  let p = 0;
  let d = 0;
  for (const a of answers) {
    if (a.value_bucket === "promoter") p++;
    else if (a.value_bucket === "detractor") d++;
  }
  return Math.round(((p - d) / answers.length) * 100);
}

function topLabel(buckets: SummaryBucket[]): string | null {
  const top = [...buckets].filter((b) => b.count > 0).sort((a, b) => b.count - a.count)[0];
  return top ? top.label : null;
}

function groupBy<T>(rows: T[], key: (r: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const r of rows) {
    const k = key(r);
    const arr = m.get(k);
    if (arr) arr.push(r);
    else m.set(k, [r]);
  }
  return m;
}

/** Respondents who actually answered something (the headline denominator). */
function responderIds(answers: PollAnswer[]): Set<string> {
  return new Set(answers.map((a) => a.respondent_id));
}

export function summarize(data: Loaded): PollPublicSummary {
  const answersByQ = groupBy(data.answers, (a) => a.question_id);
  const questions: PublicQuestion[] = data.questions.map((q) => {
    const ans = answersByQ.get(q.id) ?? [];
    const buckets = questionBuckets(q, ans, false);
    return {
      id: q.id,
      prompt: q.prompt,
      type: q.type,
      responseCount: ans.length,
      buckets,
      topLabel: topLabel(buckets),
      npsScore: q.type === "nps" ? npsScore(ans) : null,
      status: q.status,
      opensAt: q.opens_at ?? null,
      closesAt: q.closes_at ?? null,
    };
  });
  return {
    version: ANALYTICS_VERSION,
    pollId: data.poll.id,
    title: data.poll.title,
    description: data.poll.description,
    totalResponses: responderIds(data.answers).size,
    questions,
  };
}

export function analyze(data: Loaded): PollCreatorAnalytics {
  const answersByQ = groupBy(data.answers, (a) => a.question_id);
  const respById = new Map(data.respondents.map((r) => [r.id, r]));

  const questions: CreatorQuestion[] = data.questions.map((q) => {
    const ans = answersByQ.get(q.id) ?? [];
    const buckets = questionBuckets(q, ans, true);
    return {
      id: q.id,
      prompt: q.prompt,
      type: q.type,
      responseCount: ans.length,
      buckets,
      topLabel: topLabel(buckets),
      npsScore: q.type === "nps" ? npsScore(ans) : null,
      status: q.status,
      opensAt: q.opens_at ?? null,
      closesAt: q.closes_at ?? null,
      openText:
        q.type === "open_text"
          ? [...groupBy(ans, (a) => a.value_bucket || normalize(a.raw_answer ?? "")).entries()]
              .filter(([k]) => k)
              .map(([, list]) => ({ label: (list[0].raw_answer ?? "").trim(), count: list.length }))
              .sort((a, b) => b.count - a.count)
          : null,
    };
  });

  // ---- Demographic cross-tabs (with small-cell suppression) ----------------
  const crosstabs: CrossTab[] = [];
  const facetsPresent = FACETS.map((facet) => ({
    facet,
    present: new Set(data.respondents.map((r) => r[facet]).filter(Boolean)).size >= 2,
  }));
  for (const { facet, present } of facetsPresent) {
    if (!present) continue;
    for (const q of data.questions) {
      if (q.type === "open_text") continue; // cross-tabbing free text isn't meaningful
      const ans = answersByQ.get(q.id) ?? [];
      const byValue = groupBy(
        ans.filter((a) => respById.get(a.respondent_id)?.[facet]),
        (a) => String(respById.get(a.respondent_id)?.[facet]),
      );
      const cells: CrossTabCell[] = [];
      let suppressed = 0;
      for (const [facetValue, list] of byValue) {
        if (list.length < SUPPRESS_THRESHOLD) {
          suppressed += list.length;
          continue;
        }
        cells.push({ facetValue, n: list.length, buckets: questionBuckets(q, list, true) });
      }
      if (cells.length) crosstabs.push({ questionId: q.id, facet, cells: cells.sort((a, b) => b.n - a.n), suppressed });
    }
  }

  // ---- Funnel / channel / timeline -----------------------------------------
  const responders = responderIds(data.answers);
  const started = data.respondents.length;
  const completed = data.respondents.filter((r) => r.submitted_at || r.status === "complete").length;
  const byChannel = [...groupBy(data.respondents, (r) => r.source || "link").entries()]
    .map(([source, list]) => ({ source, count: list.length }))
    .sort((a, b) => b.count - a.count);
  const timeline = [...groupBy(data.respondents, (r) => (r.created_at || "").slice(0, 10)).entries()]
    .filter(([d]) => d)
    .map(([date, list]) => ({ date, count: list.length }))
    .sort((a, b) => a.date.localeCompare(b.date));

  // ---- CSV export rows (one per responder) ---------------------------------
  const promptCols = data.questions.map((q) => q.prompt);
  const exportColumns = ["respondent", "submitted_at", "age_range", "gender", "location", "segment", "source", ...promptCols];
  const answersByResp = groupBy(data.answers, (a) => a.respondent_id);
  const exportRows: Record<string, string>[] = data.respondents
    .filter((r) => responders.has(r.id))
    .map((r) => {
      const mine = new Map((answersByResp.get(r.id) ?? []).map((a) => [a.question_id, a.raw_answer ?? ""]));
      const row: Record<string, string> = {
        respondent: r.id.slice(0, 8),
        submitted_at: r.submitted_at ?? "",
        age_range: r.age_range ?? "",
        gender: r.gender ?? "",
        location: r.location ?? "",
        segment: r.segment ?? "",
        source: r.source ?? "",
      };
      for (const q of data.questions) row[q.prompt] = mine.get(q.id) ?? "";
      return row;
    });

  return {
    version: ANALYTICS_VERSION,
    pollId: data.poll.id,
    title: data.poll.title,
    description: data.poll.description,
    totalResponses: responders.size,
    started,
    completed,
    byChannel,
    timeline,
    facets: facetsPresent.map((f) => ({ facet: f.facet, present: f.present })),
    questions,
    crosstabs,
    exportColumns,
    exportRows,
    builtAt: new Date().toISOString(),
  };
}

/** Public, privacy-safe summary. Always fresh (cheap). */
export async function buildPollPublicSummary(pollId: string): Promise<PollPublicSummary | null> {
  const admin = createSupabaseAdminClient();
  const data = await loadPollData(admin, pollId);
  if (!data) return null;
  return summarize(data);
}

/**
 * Owner-only analytics. The CALLER must confirm the viewer owns the poll before
 * invoking this — it is never attached to a public payload. Lazily cached into
 * polls.analytics_cache once the poll is closed (rebuilt live while open).
 */
export async function buildPollCreatorAnalytics(pollId: string): Promise<PollCreatorAnalytics | null> {
  const admin = createSupabaseAdminClient();
  const data = await loadPollData(admin, pollId);
  if (!data) return null;

  const closed = data.poll.status === "closed" || data.poll.status === "archived";
  const cached = data.poll.analytics_cache as PollCreatorAnalytics | null;
  if (closed && cached && cached.version === ANALYTICS_VERSION) return cached;

  const result = analyze(data);
  if (closed) {
    try {
      await admin.from("polls").update({ analytics_cache: result, analytics_built_at: result.builtAt }).eq("id", pollId);
    } catch {
      /* non-fatal: analytics still returned for this view */
    }
  }
  return result;
}
