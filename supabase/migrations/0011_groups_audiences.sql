-- 0011_groups_audiences.sql
-- Phase 1 of the audience reframe: a GROUP becomes a reusable AUDIENCE you send
-- polls to (your high-school crew, Denver friends, a customer panel) and can
-- OPTIONALLY start a game from. Games stop being the reason a group exists.
--
-- Additive + idempotent. Existing game groups keep working unchanged (every new
-- column has a default). Builds on 0001 (groups/members/teams) and 0005 (member
-- accounts — members.user_id + the (group_id,user_id) unique index already exist,
-- so we do NOT re-add them here).

begin;

-- 1) Group-as-audience settings ----------------------------------------------
alter table public.groups
  add column if not exists description  text,                             -- "what this audience is" (freeform)
  add column if not exists visibility   text not null default 'private',  -- private | unlisted | public
  add column if not exists admin_mode   text not null default 'owner',    -- owner | all_members
  add column if not exists join_policy  text not null default 'open',     -- open | approval | closed
  add column if not exists allow_guests boolean not null default true,     -- can people join without an account
  add column if not exists settings     jsonb not null default '{}'::jsonb;

comment on column public.groups.visibility  is
  'private = link only; unlisted = anyone with the link; public = discoverable (For You feed).';
comment on column public.groups.admin_mode  is
  'owner = only the creator can add/remove; all_members = every member can add people.';
comment on column public.groups.join_policy is
  'How the shareable join link behaves: open (join instantly) | approval (owner approves) | closed.';

-- 2) Members who JOIN themselves (not just an admin-seeded roster) ------------
-- 0005 gave members.user_id (+ a unique (group_id,user_id) index). Here we record
-- HOW a member arrived and support account-less GUEST joiners, device-token
-- de-duped exactly like poll_respondents. Service-role join routes do the writes;
-- the existing owner + member-self RLS policies from 0001/0005 still apply.
alter table public.members
  add column if not exists joined_via   text not null default 'seeded',   -- seeded | link | import
  add column if not exists is_guest     boolean not null default false,    -- joined without an account
  add column if not exists is_admin     boolean not null default false,    -- group-level admin (creator is always admin)
  add column if not exists device_token text,                             -- guest de-dupe within a group
  add column if not exists joined_at    timestamptz;

-- one guest device = at most one member per group (idempotent self-join)
create unique index if not exists members_group_device_uniq
  on public.members (group_id, device_token) where device_token is not null;

commit;
