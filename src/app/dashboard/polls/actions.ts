"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { generatePollSlug } from "@/lib/polls/poll";
import { generateJSON, hasAI } from "@/lib/ai/anthropic";
import { questionHasOptions } from "@/lib/polls/questions";
import type {
  DemographicRequest,
  PollQuestionStatus,
  PollQuestionType,
  PollResultVisibility,
  PollStatus,
  PollType,
} from "@/lib/polls/types";

// Creator actions. All writes go through the RLS server client (the host's
// session), so ownership is enforced by the polls_owner_all / *_owner_all
// policies in 0010 — no service role needed here.

interface OptionInput {
  key?: string;
  label: string;
}

function normalizeOptions(options: OptionInput[] | undefined | null): { key: string; label: string }[] | null {
  if (!options || !options.length) return null;
  const seen = new Set<string>();
  const out: { key: string; label: string }[] = [];
  for (const o of options) {
    const label = String(o?.label ?? "").trim();
    if (!label) continue;
    let key = (o?.key && String(o.key).trim()) || `k${Math.random().toString(36).slice(2, 8)}`;
    while (seen.has(key)) key = `k${Math.random().toString(36).slice(2, 8)}`;
    seen.add(key);
    out.push({ key, label: label.slice(0, 160) });
  }
  return out.length ? out : null;
}

export type CreatePollResult = { ok: true; pollId: string; slug: string } | { ok: false; error: string };

export async function createPoll(input: {
  title: string;
  description?: string;
  poll_type?: PollType;
}): Promise<CreatePollResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "You must be signed in." };

  const title = (input.title ?? "").trim();
  if (!title) return { ok: false, error: "Give your poll a title." };
  const allowedTypes: PollType[] = ["fun", "informational", "travel", "consumer"];
  const pollType: PollType = allowedTypes.includes(input.poll_type as PollType)
    ? (input.poll_type as PollType)
    : "fun";

  for (let attempt = 0; attempt < 6; attempt++) {
    const slug = generatePollSlug(22);
    const { data, error } = await supabase
      .from("polls")
      .insert({
        created_by: user.id,
        title: title.slice(0, 200),
        description: (input.description ?? "").trim().slice(0, 1000) || null,
        slug,
        status: "draft",
        poll_type: pollType,
        audience_type: "public_link",
        result_visibility: "after_answer",
      })
      .select("id, slug")
      .single();
    if (!error && data) {
      revalidatePath("/dashboard/polls");
      return { ok: true, pollId: data.id, slug: data.slug };
    }
    if (error && error.code !== "23505") return { ok: false, error: error.message };
    // 23505 = slug collision → retry
  }
  return { ok: false, error: "Could not generate a unique link. Please try again." };
}

export interface UpdatePollPatch {
  title?: string;
  description?: string | null;
  result_visibility?: PollResultVisibility;
  require_account?: boolean;
  collect_demographics?: DemographicRequest[];
  audience_type?: "public_link" | "private_group" | "segment";
  group_id?: string | null;
  opens_at?: string | null;
  closes_at?: string | null;
  settings?: Record<string, unknown>;
}

export async function updatePoll(pollId: string, patch: UpdatePollPatch): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createSupabaseServerClient();
  const row: Record<string, unknown> = {};
  if (patch.title !== undefined) row.title = patch.title.trim().slice(0, 200);
  if (patch.description !== undefined) row.description = (patch.description ?? "")?.toString().trim().slice(0, 1000) || null;
  if (patch.result_visibility !== undefined) row.result_visibility = patch.result_visibility;
  if (patch.require_account !== undefined) row.require_account = patch.require_account;
  if (patch.collect_demographics !== undefined) row.collect_demographics = patch.collect_demographics;
  if (patch.audience_type !== undefined) row.audience_type = patch.audience_type;
  if (patch.group_id !== undefined) row.group_id = patch.group_id;
  if (patch.opens_at !== undefined) row.opens_at = patch.opens_at;
  if (patch.closes_at !== undefined) row.closes_at = patch.closes_at;
  if (patch.settings !== undefined) row.settings = patch.settings;
  if (!Object.keys(row).length) return { ok: true };

  const { error } = await supabase.from("polls").update(row).eq("id", pollId);
  if (error) return { ok: false, error: error.message };
  revalidatePath(`/dashboard/polls/${pollId}`);
  revalidatePath("/dashboard/polls");
  return { ok: true };
}

export async function setPollStatus(pollId: string, status: PollStatus): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createSupabaseServerClient();
  const row: Record<string, unknown> = { status };
  // Clear a stale cache whenever the poll reopens so analytics rebuild live.
  if (status === "open") row.analytics_cache = null;
  const { error } = await supabase.from("polls").update(row).eq("id", pollId);
  if (error) return { ok: false, error: error.message };
  revalidatePath(`/dashboard/polls/${pollId}`);
  revalidatePath("/dashboard/polls");
  return { ok: true };
}

/** Normalize a datetime-local / ISO string to a stored value, or null. */
function cleanTimestamp(v: string | null | undefined): string | null {
  const s = (v ?? "").trim();
  if (!s) return null;
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

export async function addQuestion(
  pollId: string,
  input: {
    prompt: string;
    type: PollQuestionType;
    options?: OptionInput[];
    status?: PollQuestionStatus;
    opens_at?: string | null;
    closes_at?: string | null;
  },
): Promise<{ ok: boolean; questionId?: string; error?: string }> {
  const supabase = await createSupabaseServerClient();
  const prompt = (input.prompt ?? "").trim();
  if (!prompt) return { ok: false, error: "Enter a question." };
  const options = questionHasOptions(input.type) ? normalizeOptions(input.options) : null;
  if (questionHasOptions(input.type) && (!options || options.length < 2)) {
    return { ok: false, error: "Add at least two options." };
  }

  const { data: last } = await supabase
    .from("poll_questions")
    .select("position")
    .eq("poll_id", pollId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  const position = ((last?.position as number) ?? -1) + 1;

  const allowed: PollQuestionStatus[] = ["draft", "open", "closed"];
  const status: PollQuestionStatus = allowed.includes(input.status as PollQuestionStatus)
    ? (input.status as PollQuestionStatus)
    : "open";

  const { data, error } = await supabase
    .from("poll_questions")
    .insert({
      poll_id: pollId,
      prompt: prompt.slice(0, 500),
      type: input.type,
      options,
      position,
      status,
      opens_at: cleanTimestamp(input.opens_at),
      closes_at: cleanTimestamp(input.closes_at),
    })
    .select("id")
    .single();
  if (error) return { ok: false, error: error.message };
  revalidatePath(`/dashboard/polls/${pollId}`);
  return { ok: true, questionId: data.id };
}

/** One-click open/close for a single question (the "poll group" lifecycle). */
export async function setQuestionStatus(
  questionId: string,
  status: PollQuestionStatus,
): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createSupabaseServerClient();
  const row: Record<string, unknown> = { status };
  // Manually reopening a question clears a stale close time so it doesn't re-close instantly.
  if (status === "open") row.closes_at = null;
  const { error } = await supabase.from("poll_questions").update(row).eq("id", questionId);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function updateQuestion(
  questionId: string,
  patch: {
    prompt?: string;
    type?: PollQuestionType;
    options?: OptionInput[];
    required?: boolean;
    status?: PollQuestionStatus;
    opens_at?: string | null;
    closes_at?: string | null;
  },
): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createSupabaseServerClient();
  const row: Record<string, unknown> = {};
  if (patch.prompt !== undefined) row.prompt = patch.prompt.trim().slice(0, 500);
  if (patch.type !== undefined) row.type = patch.type;
  if (patch.required !== undefined) row.required = patch.required;
  if (patch.status !== undefined) row.status = patch.status;
  if (patch.opens_at !== undefined) row.opens_at = cleanTimestamp(patch.opens_at);
  if (patch.closes_at !== undefined) row.closes_at = cleanTimestamp(patch.closes_at);
  if (patch.options !== undefined) {
    const type = patch.type;
    row.options = type && !questionHasOptions(type) ? null : normalizeOptions(patch.options);
  }
  if (!Object.keys(row).length) return { ok: true };
  const { error } = await supabase.from("poll_questions").update(row).eq("id", questionId);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function deleteQuestion(questionId: string): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("poll_questions").delete().eq("id", questionId);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function reorderQuestions(pollId: string, orderedIds: string[]): Promise<{ ok: boolean }> {
  const supabase = await createSupabaseServerClient();
  await Promise.all(
    orderedIds.map((id, i) => supabase.from("poll_questions").update({ position: i }).eq("id", id).eq("poll_id", pollId)),
  );
  revalidatePath(`/dashboard/polls/${pollId}`);
  return { ok: true };
}

export interface SuggestedQuestion {
  prompt: string;
  type: PollQuestionType;
  options?: string[];
}

/** AI poll-question suggestions (optional; returns [] without a key). Reuses the
 *  generateJSON-with-fallback primitive — never blocks poll creation. */
export async function suggestQuestions(topic: string, count = 5): Promise<SuggestedQuestion[]> {
  if (!hasAI()) return [];
  const t = (topic ?? "").trim().slice(0, 300);
  if (!t) return [];
  const data = await generateJSON<{ questions: SuggestedQuestion[] }>({
    system:
      "You design clear, unbiased poll/survey questions for a general audience. Prefer single_select with 3–5 concise options; use open_text or rating/nps only when it fits. Return JSON only.",
    prompt: `Write ${count} poll questions about: "${t}".
Return JSON only: {"questions":[{"prompt":"...","type":"single_select|multi_select|rating|nps|open_text","options":["..."]}]}.
Only include "options" for single_select/multi_select. Keep prompts neutral and under 140 chars.`,
    maxTokens: 1200,
  });
  const allowed: PollQuestionType[] = ["single_select", "multi_select", "rating", "nps", "open_text"];
  return (data?.questions ?? [])
    .filter((q) => q && typeof q.prompt === "string" && allowed.includes(q.type))
    .slice(0, count)
    .map((q) => ({
      prompt: q.prompt.trim().slice(0, 200),
      type: q.type,
      options: Array.isArray(q.options) ? q.options.map((o) => String(o).slice(0, 160)).slice(0, 8) : undefined,
    }));
}
