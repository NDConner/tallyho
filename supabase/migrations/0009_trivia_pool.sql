-- ============================================================================
-- 0009 — Group-level trivia bank (for trivia-only games)
--
-- Trivia-only games draw from a single group bank organized by category (not
-- per-team topics). We reuse trivia_questions for it with team_id = NULL, so the
-- host can review/edit the exact questions before randomizing them at play time.
-- Making team_id nullable is safe: feud+trivia paths always filter by team, so
-- null-team rows are invisible to them.
-- ============================================================================

begin;

alter table public.trivia_questions alter column team_id drop not null;

commit;
