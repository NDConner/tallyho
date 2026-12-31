// Domain types for the Polls feature. Pure (client-safe); mirrors
// supabase/migrations/0010_polls_core.sql.

export type PollStatus = "draft" | "open" | "closed" | "archived";
export type PollAudienceType = "public_link" | "private_group" | "segment";
export type PollResultVisibility = "creator_only" | "after_answer" | "public";

/** A poll's theme — drives browse / For-You / business framing. */
export type PollType = "fun" | "informational" | "travel" | "consumer";

/** A single question's own lifecycle, independent of the other questions. */
export type PollQuestionStatus = "draft" | "open" | "closed";

export type PollQuestionType =
  | "single_select"
  | "multi_select"
  | "likelihood" // a labelled scale (Likert etc.)
  | "rating" // 1–5 stars
  | "nps" // 0–10 recommend score
  | "ranking"
  | "open_text";

export interface PollOption {
  key: string; // stable id — pivots key off this, NOT the (editable) label
  label: string;
}

export type DemographicField = "age_range" | "gender" | "location";
export interface DemographicRequest {
  field: DemographicField;
  required: boolean;
}

export interface Poll {
  id: string;
  created_by: string;
  title: string;
  description: string | null;
  slug: string;
  status: PollStatus;
  poll_type?: PollType; // 0012 (default 'fun'); optional until the migration is applied
  audience_type: PollAudienceType;
  group_id: string | null;
  result_visibility: PollResultVisibility;
  require_account: boolean;
  collect_demographics: DemographicRequest[];
  consent_config: Record<string, unknown>;
  anti_fraud: Record<string, unknown>;
  opens_at: string | null;
  closes_at: string | null;
  settings: Record<string, unknown>;
  analytics_cache: unknown | null;
  analytics_built_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PollQuestion {
  id: string;
  poll_id: string;
  prompt: string;
  type: PollQuestionType;
  options: PollOption[] | null;
  position: number;
  required: boolean;
  // 0012 — per-question lifecycle (optional until the migration is applied).
  status?: PollQuestionStatus;
  opens_at?: string | null;
  closes_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface PollRespondent {
  id: string;
  poll_id: string;
  user_id: string | null;
  device_token: string;
  age_range: string | null;
  gender: string | null;
  location: string | null;
  segment: string | null;
  source: string;
  status: "partial" | "complete";
  honeypot_ok: boolean | null;
  elapsed_ms: number | null;
  started_at: string;
  submitted_at: string | null;
  created_at: string;
}

export interface PollAnswer {
  id: string;
  poll_id: string;
  question_id: string;
  respondent_id: string;
  raw_answer: string | null;
  value_bucket: string | null;
  option_keys: string[] | null;
}

export type ConsentPurpose =
  | "answer"
  | "account_demographics"
  | "marketing_email"
  | "marketing_sms"
  | "marketing_whatsapp"
  | "data_resale";
