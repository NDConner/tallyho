import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { pollsEnabled } from "@/lib/flags";
import { CATEGORY_LABELS } from "@/lib/brand";
import { CopyButton } from "@/components/CopyButton";
import {
  audienceJoinLink,
  VISIBILITY_LABELS,
  ADMIN_MODE_LABELS,
  JOIN_POLICY_LABELS,
} from "@/lib/audiences";
import { updateAudienceSettings } from "../actions";
import type { Group, Member } from "@/lib/types";

function appUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
}

export default async function AudiencePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string; saved?: string }>;
}) {
  if (!pollsEnabled()) redirect("/dashboard");
  const { id } = await params;
  const { created, saved } = await searchParams;

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: groupData } = await supabase.from("groups").select("*").eq("id", id).single();
  if (!groupData) notFound();
  const group = groupData as Group;

  const { data: memberData } = await supabase
    .from("members")
    .select("*")
    .eq("group_id", id)
    .order("created_at");
  const members = (memberData ?? []) as Member[];

  const link = audienceJoinLink(group.join_code, appUrl());
  const visibility = group.visibility ?? "private";
  const adminMode = group.admin_mode ?? "owner";
  const joinPolicy = group.join_policy ?? "open";
  const allowGuests = group.allow_guests ?? true;

  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex items-center justify-between gap-3">
        <Link href="/dashboard/audiences" className="text-sm text-cream/50 hover:text-cream">
          ← Audiences
        </Link>
        <Link href="/me" className="text-sm text-cream/50 hover:text-cream">
          🏠 Your home
        </Link>
      </div>

      {created && (
        <div className="mt-3 rounded-xl border border-green/30 bg-green/10 px-4 py-3 text-sm text-green">
          🎉 <span className="font-semibold">{group.name}</span> is ready. Share the join link below
          to start building your audience.
        </div>
      )}
      {saved && (
        <div className="mt-3 rounded-xl border border-cyan/30 bg-cyan/10 px-4 py-3 text-sm text-cyan">
          Settings saved.
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-4xl font-black">{group.name}</h1>
            <span className="chip cursor-default border border-cyan/30 text-xs text-cyan">👥 audience</span>
          </div>
          <p className="mt-1 text-sm text-cream/55">
            {CATEGORY_LABELS[group.category] ?? group.category}
            {group.description ? ` · ${group.description}` : ""}
          </p>
        </div>
        <div className="text-right">
          <div className="label">Join code</div>
          <div className="font-mono text-2xl font-bold tracking-[0.3em] text-cream">{group.join_code}</div>
        </div>
      </div>

      {/* Join link */}
      <section className="card mt-6 p-5">
        <h2 className="font-display text-lg font-bold">Invite people in</h2>
        <p className="mt-1 text-sm text-cream/55">
          Send this link in a group text or GroupMe.{" "}
          {allowGuests
            ? "People can join as a guest or make an account."
            : "People need an account to join."}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <code className="min-w-0 flex-1 truncate rounded-lg bg-white/5 px-3 py-2 text-sm text-cream/80">
            {link}
          </code>
          <CopyButton text={link} label="Copy link" className="text-sm" />
          <Link href={`/a/${group.join_code}`} target="_blank" className="btn btn-ghost text-sm">
            ↗ Open
          </Link>
        </div>
      </section>

      {/* Members */}
      <section className="card mt-6 p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">Who&apos;s in this audience</h2>
          <span className="text-sm text-cream/50">{members.length}</span>
        </div>
        {members.length === 0 ? (
          <p className="mt-2 text-sm text-cream/55">
            No one&apos;s joined yet. Share the link above — people show up here as they join.
          </p>
        ) : (
          <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
            {members.map((m) => (
              <li
                key={m.id}
                className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-3 py-2 text-sm"
              >
                <span className="min-w-0 truncate">{m.display_name}</span>
                <span className="flex shrink-0 items-center gap-1">
                  {m.is_admin && (
                    <span className="chip cursor-default border-gold/40 text-[10px] text-gold">admin</span>
                  )}
                  {m.is_guest ? (
                    <span className="chip cursor-default border-white/15 text-[10px] text-cream/45">
                      guest
                    </span>
                  ) : (
                    <span className="chip cursor-default border-green/40 text-[10px] text-green">
                      account
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Do something with it */}
      <section className="card mt-6 p-5">
        <h2 className="font-display text-lg font-bold">Do something with this audience</h2>
        <p className="mt-1 text-sm text-cream/55">
          Send everyone a poll, or round them into teams for a game.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href={`/dashboard/polls/new?audience=${group.id}`} className="btn btn-primary text-sm">
            📊 Send a poll
          </Link>
          <Link href={`/dashboard/g/${group.id}`} className="btn btn-secondary text-sm">
            🎮 Start a game
          </Link>
        </div>
      </section>

      {/* Settings */}
      <section className="card mt-6 p-5">
        <h2 className="font-display text-lg font-bold">Settings</h2>
        <form action={updateAudienceSettings} className="mt-3 space-y-4">
          <input type="hidden" name="id" value={group.id} />
          <input type="hidden" name="has_allow_guests" value="1" />
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="label" htmlFor="visibility">
                Visibility
              </label>
              <select id="visibility" name="visibility" defaultValue={visibility} className="input mt-1">
                <option value="private">Private</option>
                <option value="unlisted">Unlisted</option>
                <option value="public">Public</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="admin_mode">
                Who manages
              </label>
              <select id="admin_mode" name="admin_mode" defaultValue={adminMode} className="input mt-1">
                <option value="owner">Just me</option>
                <option value="all_members">Every member</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="join_policy">
                Join policy
              </label>
              <select id="join_policy" name="join_policy" defaultValue={joinPolicy} className="input mt-1">
                <option value="open">Open</option>
                <option value="approval">Approval</option>
                <option value="closed">Closed</option>
              </select>
            </div>
          </div>
          <label className="flex cursor-pointer items-center gap-3">
            <input type="checkbox" name="allow_guests" defaultChecked={allowGuests} />
            <span className="text-sm text-cream/80">Allow guests (join without an account)</span>
          </label>
          <div className="text-xs text-cream/50">
            {VISIBILITY_LABELS[visibility]} · {ADMIN_MODE_LABELS[adminMode]} · {JOIN_POLICY_LABELS[joinPolicy]}
          </div>
          <button type="submit" className="btn btn-ghost text-sm">
            Save settings
          </button>
        </form>
      </section>
    </div>
  );
}
