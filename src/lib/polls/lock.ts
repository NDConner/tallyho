// When is a poll answerable? Pure (no server deps), mirrors src/lib/lock.ts.
import type { Poll } from "./types";

type OpenablePoll = Pick<Poll, "status" | "opens_at" | "closes_at">;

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
