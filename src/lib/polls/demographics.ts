// Demographic facets captured at answer time (point-in-time snapshot on the
// respondent row) and used for cross-tabs. Bucketed values keep pivots clean.
// Pure / client-safe.
import type { DemographicField } from "./types";

export const POLL_AGE_RANGES = ["Under 18", "18–24", "25–34", "35–44", "45–54", "55–64", "65+"];
export const POLL_GENDERS = ["Male", "Female", "Non-binary", "Prefer not to say"];

export const DEMOGRAPHIC_FIELDS: { field: DemographicField; label: string; kind: "select" | "text"; options?: string[] }[] = [
  { field: "age_range", label: "Age range", kind: "select", options: POLL_AGE_RANGES },
  { field: "gender", label: "Gender", kind: "select", options: POLL_GENDERS },
  { field: "location", label: "Location", kind: "text" },
];

/** Normalize a submitted demographic value against its allowed set (keeps buckets
 *  clean); free-text location is just trimmed/capped. Returns null if invalid. */
export function cleanDemographic(field: DemographicField, value: unknown): string | null {
  const v = String(value ?? "").trim();
  if (!v) return null;
  if (field === "age_range") return POLL_AGE_RANGES.includes(v) ? v : null;
  if (field === "gender") return POLL_GENDERS.includes(v) ? v : null;
  return v.slice(0, 80); // location
}
