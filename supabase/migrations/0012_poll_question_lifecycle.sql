-- ============================================================================
-- 0012 — Poll "groups": per-question lifecycle + poll type
--
-- Turns a poll into a living CONTAINER you add questions to over time. Each
-- question now opens and closes on its OWN schedule, independent of the others:
--   • status   — draft | open | closed (the master switch for one question)
--   • opens_at — optional "go live" time (a question is not answerable before it)
--   • closes_at— optional "stop collecting" time (not answerable at/after it)
--
-- A question is answerable iff the POLL is open (poll.status='open' + poll window)
-- AND the question is open (status='open' + inside its own window). The poll stays
-- open as a container; individual questions come and go. See src/lib/polls/lock.ts.
--
-- `polls.poll_type` tags the poll (fun | informational | travel | consumer) for
-- the browse / For-You / business framing to come.
--
-- Additive + idempotent. No existing column changes, so it's safe on the live DB
-- (feature stays hidden behind NEXT_PUBLIC_POLLS_ENABLED). Existing questions get
-- status='open' by default, so they behave exactly as before (gated only by poll).
-- ============================================================================

begin;

alter table public.poll_questions
  add column if not exists status    text not null default 'open',   -- draft | open | closed
  add column if not exists opens_at  timestamptz,
  add column if not exists closes_at timestamptz;

create index if not exists poll_questions_status_idx
  on public.poll_questions (poll_id, status);

alter table public.polls
  add column if not exists poll_type text not null default 'fun';     -- fun | informational | travel | consumer

commit;
