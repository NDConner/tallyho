// When is a poll answerable? Pure (no server deps), mirrors src/lib/lock.ts.
import type { Poll, PollQuestion } from "./types";

type OpenablePoll = Pick<Poll, "status" | "opens_at" | "closes_at">;
type OpenableQuestion = Pick<PollQuestion, "status" | "opens_at" | "closes_at">;

export function isPollOpen(poll: OpenablePoll, now: Date = new Date()): boolean {
  if (poll.status !== "open") return false;
  const t = now.getTime();
  if (poll.opens_at) {
    const o = new Date(poll.opens_at).getTime();
    if (!isNaN(o) && t < o) return false;
  }
  if (poll.closes_at) {
    const c = new Date(poll.closes_at).getTime();
    if (!isNaN(c) && t >= c) return false;
  }
  return true;
}

export type PollClosedReason = "open" | "draft" | "closed" | "archived" | "scheduled" | "ended";

/** Why a poll is (not) open — drives the respondent-facing copy. */
export function pollClosedReason(poll: OpenablePoll, now: Date = new Date()): PollClosedReason {
  if (poll.status === "draft") return "draft";
  if (poll.status === "closed") return "closed";
  if (poll.status === "archived") return "archived";
  const t = now.getTime();
  if (poll.opens_at && t < new Date(poll.opens_at).getTime()) return "scheduled";
  if (poll.closes_at && t >= new Date(poll.closes_at).getTime()) return "ended";
  return "open";
}

// ============================================================================
// Per-question lifecycle (0012). A poll is a living container; each question
// opens and closes on its own schedule. A question is answerable only when the
// POLL is open AND the question itself is open within its own window.
// `status` is optional until the 0012 migration is applied — a missing status
// is treated as "open", so pre-migration behaviour (poll-level gating) is kept.
// ============================================================================

export function isQuestionOpen(
  poll: OpenablePoll,
  question: OpenableQuestion,
  now: Date = new Date(),
): boolean {
  if (!isPollOpen(poll, now)) return false;
  if (question.status && question.status !== "open") return false; // draft | closed
  const t = now.getTime();
  if (question.opens_at) {
    const o = new Date(question.opens_at).getTime();
    if (!isNaN(o) && t < o) return false;
  }
  if (question.closes_at) {
    const c = new Date(question.closes_at).getTime();
    if (!isNaN(c) && t >= c) return false;
  }
  return true;
}

export type QuestionLifecycle = "draft" | "open" | "closed" | "scheduled" | "ended";

/** A question's state for the creator UI — distinguishes a manual close from a
 *  scheduled open that hasn't started, or a window that has already ended. */
export function questionLifecycle(question: OpenableQuestion, now: Date = new Date()): QuestionLifecycle {
  if (question.status === "draft") return "draft";
  if (question.status === "closed") return "closed";
  const t = now.getTime();
  if (question.opens_at && t < new Date(question.opens_at).getTime()) return "scheduled";
  if (question.closes_at && t >= new Date(question.closes_at).getTime()) return "ended";
  return "open";
}
