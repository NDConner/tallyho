// Pure view types for poll results/analytics, so client components can import
// them without pulling in the server-only analytics module.
import type { PollQuestionStatus, PollQuestionType } from "./types";

export interface SummaryBucket {
  key: string | null;
  label: string;
  count: number;
  pct: number;
}

export interface PublicQuestion {
  id: string;
  prompt: string;
  type: PollQuestionType;
  responseCount: number;
  buckets: SummaryBucket[];
  topLabel: string | null;
  npsScore: number | null;
  // 0012 — per-question lifecycle (optional; present on creator analytics).
  status?: PollQuestionStatus;
  opensAt?: string | null;
  closesAt?: string | null;
}

export interface PollPublicSummary {
  version: number;
  pollId: string;
  title: string;
  description: string | null;
  totalResponses: number;
  questions: PublicQuestion[];
}

export interface CrossTabCell {
  facetValue: string;
  n: number;
  buckets: SummaryBucket[];
}

export interface CrossTab {
  questionId: string;
  facet: string;
  cells: CrossTabCell[];
  suppressed: number;
}

export interface CreatorQuestion extends PublicQuestion {
  openText: { label: string; count: number }[] | null;
}

export interface PollCreatorAnalytics {
  version: number;
  pollId: string;
  title: string;
  description: string | null;
  totalResponses: number;
  started: number;
  completed: number;
  byChannel: { source: string; count: number }[];
  timeline: { date: string; count: number }[];
  facets: { facet: string; present: boolean }[];
  questions: CreatorQuestion[];
  crosstabs: CrossTab[];
  exportColumns: string[];
  exportRows: Record<string, string>[];
  builtAt: string;
}
