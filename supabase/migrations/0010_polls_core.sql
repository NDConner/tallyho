-- ============================================================================
-- 0010 — Polls core (audience-insights MVP)
--
-- A NEW, isolated feature that lives alongside the game. Polls stand apart from
-- groups/games/feud_* — they only optionally reference `groups` (for a crew-
-- targeted poll or a "segue into a game" link). Nothing here alters the game
-- tables, so this is safe to apply to the live database; the UI stays hidden
-- behind the NEXT_PUBLIC_POLLS_ENABLED flag until we flip it on.
--
-- Security model (identical to the game's):
--   • The host/creator is an auth.users row; RLS restricts them to polls they
--     own (polls.created_by = auth.uid()).
--   • Respondents DO NOT authenticate. All anonymous reads/writes go through
--     server routes that hold the SERVICE ROLE key and validate the poll's
--     unguessable `slug` first (like the game's join_code). The service role
--     bypasses RLS, so anon clients never get direct table access.
--   • Additive self-scoped policies let a signed-in respondent read only their
--     OWN rows (defense in depth), exactly like 0005's member policies.
--   • consent_records is service-role-only (RLS on, no policy) like question_bank.
--
-- The one genuinely new primitive is the ACCOUNT-LESS respondent
-- (poll_respondents), identified by a device token rather than a roster slot,
-- carrying a point-in-time demographic snapshot so answers can be cross-tabbed
-- even when the person never makes an account.
--
-- Safe to run more than once (idempotent).
-- ============================================================================

begin;

-- ============================ polls =========================================
create table if not exists public.polls (
  id                 uuid primary key default gen_random_uuid(),
  created_by         uuid not null references auth.users (id) on delete cascade,
  title              text not null,
  description        text,
  slug               text not null unique,                 -- unguessable public link id (long join-code)
  status             text not null default 'draft',         -- draft | open | closed | archived
  audience_type      text not null default 'public_link',   -- public_link | private_group | segment
  group_id           uuid references public.groups (id) on delete set null,  -- crew target / game segue
  result_visibility  text not null default 'after_answer',  -- creator_only | after_answer | public
  require_account    boolean not null default false,
  collect_demographics jsonb not null default '[]'::jsonb,  -- [{field:'age_range'|'gender'|'location', required:bool}]
  consent_config     jsonb not null default '{}'::jsonb,    -- {items:[...], policy_version}
  anti_fraud         jsonb not null default '{}'::jsonb,    -- {onePerDevice, captcha, ipVelocity}
  opens_at           timestamptz,
  closes_at          timestamptz,
  settings           jsonb not null default '{}'::jsonb,    -- segue CTA, theme, etc.
  analytics_cache    jsonb,                                 -- lazy-built creator analytics (when closed)
  analytics_built_at timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

-- ============================ poll_questions ================================
create table if not exists public.poll_questions (
  id         uuid primary key default gen_random_uuid(),
  poll_id    uuid not null references public.polls (id) on delete cascade,
  prompt     text not null,
  type       text not null,                                 -- single_select|multiple_choice|multi_select|likelihood|rating|nps|ranking|open_text
  options    jsonb,                                         -- [{key, label}] for closed types (stable key, edit-proof)
  position   int  not null default 0,                       -- display order
  required   boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============================ poll_respondents ==============================
-- The keystone: an account-less identity + point-in-time demographic snapshot.
create table if not exists public.poll_respondents (
  id           uuid primary key default gen_random_uuid(),
  poll_id      uuid not null references public.polls (id) on delete cascade,
  user_id      uuid references auth.users (id) on delete set null,  -- null until claimed
  device_token text not null,                               -- random id in an httpOnly signed cookie
  ip_hash      text,                                        -- salted hash only (never raw IP) — fraud velocity
  ua_hash      text,
  -- Answer-time demographic snapshot (immutable; copied even when prefilled from profiles):
  age_range    text,
  gender       text,
  location     text,
  segment      text,
  source       text not null default 'link',               -- link|qr|sms|whatsapp|social|panel
  status       text not null default 'partial',             -- partial | complete
  honeypot_ok  boolean,
  elapsed_ms   int,
  started_at   timestamptz not null default now(),
  submitted_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (poll_id, device_token)                            -- one response-set per device per poll
);

-- One account holds at most one respondent row per poll (prevents double-answer
-- after claiming on a second device). Mirrors members_user_per_group in 0005.
create unique index if not exists poll_respondents_user_per_poll
  on public.poll_respondents (poll_id, user_id) where user_id is not null;

-- ============================ poll_answers ==================================
create table if not exists public.poll_answers (
  id           uuid primary key default gen_random_uuid(),
  poll_id      uuid not null references public.polls (id) on delete cascade,  -- denormalized for fast analytics
  question_id  uuid not null references public.poll_questions (id) on delete cascade,
  respondent_id uuid not null references public.poll_respondents (id) on delete cascade,
  raw_answer   text,                                        -- human value (JSON string for multi_select/ranking)
  value_bucket text,                                        -- pivot value: option.key | nps band | rating bucket | normalize(open_text)
  option_keys  text[],                                      -- for multi_select / ranking (avoids parsing JSON in pivots)
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (question_id, respondent_id)
);

-- ============================ consent_records ===============================
-- Append-only, granular, never-bundled consent log. Withdrawal = a new row with
-- granted=false. Service-role only (RLS on, no policy) like question_bank.
create table if not exists public.consent_records (
  id              uuid primary key default gen_random_uuid(),
  subject_type    text not null,                            -- respondent | user | panel_member
  respondent_id   uuid references public.poll_respondents (id) on delete cascade,
  user_id         uuid references auth.users (id) on delete cascade,
  poll_id         uuid references public.polls (id) on delete set null,
  purpose         text not null,                            -- answer | account_demographics | marketing_email | marketing_sms | marketing_whatsapp | data_resale
  channel         text,
  granted         boolean not null default true,
  policy_version  text,
  text_shown      text,                                     -- the EXACT copy shown (required for TCPA)
  ip_hash         text,
  ua_hash         text,
  created_at      timestamptz not null default now()
);

-- ============================ indexes =======================================
create index if not exists polls_created_by_idx       on public.polls (created_by);
create index if not exists polls_group_idx            on public.polls (group_id);
create index if not exists poll_questions_poll_idx    on public.poll_questions (poll_id);
create index if not exists poll_respondents_poll_idx  on public.poll_respondents (poll_id);
create index if not exists poll_respondents_user_idx  on public.poll_respondents (user_id) where user_id is not null;
create index if not exists poll_respondents_poll_created_idx on public.poll_respondents (poll_id, created_at);
create index if not exists poll_answers_question_idx  on public.poll_answers (question_id);
create index if not exists poll_answers_respondent_idx on public.poll_answers (respondent_id);
create index if not exists poll_answers_poll_idx      on public.poll_answers (poll_id);
create index if not exists consent_records_poll_idx   on public.consent_records (poll_id);
create index if not exists consent_records_respondent_idx on public.consent_records (respondent_id);

-- ============================ updated_at triggers ===========================
-- Reuses public.touch_updated_at() defined in 0001.
drop trigger if exists polls_touch_updated_at on public.polls;
create trigger polls_touch_updated_at
  before update on public.polls
  for each row execute function public.touch_updated_at();

drop trigger if exists poll_questions_touch_updated_at on public.poll_questions;
create trigger poll_questions_touch_updated_at
  before update on public.poll_questions
  for each row execute function public.touch_updated_at();

drop trigger if exists poll_respondents_touch_updated_at on public.poll_respondents;
create trigger poll_respondents_touch_updated_at
  before update on public.poll_respondents
  for each row execute function public.touch_updated_at();

drop trigger if exists poll_answers_touch_updated_at on public.poll_answers;
create trigger poll_answers_touch_updated_at
  before update on public.poll_answers
  for each row execute function public.touch_updated_at();

-- ============================ row level security ============================
alter table public.polls            enable row level security;
alter table public.poll_questions   enable row level security;
alter table public.poll_respondents enable row level security;
alter table public.poll_answers     enable row level security;
alter table public.consent_records  enable row level security;

-- polls: direct ownership
drop policy if exists polls_owner_all on public.polls;
create policy polls_owner_all on public.polls
  for all using (created_by = auth.uid())
  with check (created_by = auth.uid());

-- child tables: owner via the parent poll's created_by
drop policy if exists poll_questions_owner_all on public.poll_questions;
create policy poll_questions_owner_all on public.poll_questions
  for all using (exists (select 1 from public.polls p where p.id = poll_questions.poll_id and p.created_by = auth.uid()))
  with check (exists (select 1 from public.polls p where p.id = poll_questions.poll_id and p.created_by = auth.uid()));

drop policy if exists poll_respondents_owner_all on public.poll_respondents;
create policy poll_respondents_owner_all on public.poll_respondents
  for all using (exists (select 1 from public.polls p where p.id = poll_respondents.poll_id and p.created_by = auth.uid()))
  with check (exists (select 1 from public.polls p where p.id = poll_respondents.poll_id and p.created_by = auth.uid()));

drop policy if exists poll_answers_owner_all on public.poll_answers;
create policy poll_answers_owner_all on public.poll_answers
  for all using (exists (select 1 from public.polls p where p.id = poll_answers.poll_id and p.created_by = auth.uid()))
  with check (exists (select 1 from public.polls p where p.id = poll_answers.poll_id and p.created_by = auth.uid()));

-- additive self-scoped reads: a signed-in respondent sees only their OWN rows
-- (so a route bug can never expose another person's answers via the anon client).
drop policy if exists poll_respondents_self_select on public.poll_respondents;
create policy poll_respondents_self_select on public.poll_respondents
  for select using (user_id = auth.uid());

drop policy if exists poll_answers_self_select on public.poll_answers;
create policy poll_answers_self_select on public.poll_answers
  for select using (
    exists (
      select 1 from public.poll_respondents r
      where r.id = poll_answers.respondent_id and r.user_id = auth.uid()
    )
  );

-- consent_records: no policy on purpose (service-role only).

-- ============================ realtime ======================================
-- Let a creator watch responses stream in live (RLS-scoped to owner). Guarded so
-- re-running the migration doesn't error on an already-published table.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'poll_answers'
  ) then
    alter publication supabase_realtime add table public.poll_answers;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'poll_respondents'
  ) then
    alter publication supabase_realtime add table public.poll_respondents;
  end if;
end $$;

commit;
