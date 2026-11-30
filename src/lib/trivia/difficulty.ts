// Difficulty scale for the trivia AI, 1 (easiest) .. 10 (hardest). Shared by the
// slider UI and the server-side prompt so they always agree. Plain TS (no deps).

export const DIFFICULTY_MIN = 1;
export const DIFFICULTY_MAX = 10;
export const DIFFICULTY_DEFAULT = 5;

/** Short label for the UI (e.g. "Hard"). */
export function difficultyTier(n: number): string {
  const v = Math.max(DIFFICULTY_MIN, Math.min(DIFFICULTY_MAX, Math.round(n)));
  if (v <= 2) return "Very easy";
  if (v <= 4) return "Easy";
  if (v <= 6) return "Medium";
  if (v <= 8) return "Hard";
  return "Very hard";
}

/** Phrase handed to the model so it can calibrate. */
export function difficultyPhrase(n: number): string {
  const v = Math.max(DIFFICULTY_MIN, Math.min(DIFFICULTY_MAX, Math.round(n)));
  if (v <= 2) return "very easy, common-knowledge";
  if (v <= 4) return "easy";
  if (v <= 6) return "medium-difficulty";
  if (v <= 8) return "hard, for enthusiasts";
  return "very hard, expert-level";
}
