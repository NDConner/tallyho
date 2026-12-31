import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { pollsEnabled } from "@/lib/flags";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { pollTypeMeta } from "@/lib/polls/questions";
import type { PollType } from "@/lib/polls/types";

export const dynamic = "force-dynamic";

const STATUS_CHIP: Record<string, string> = {
  draft: "border-white/20 text-cream/50",
  open: "border-green/30 text-green",
  closed: "border-magenta/30 text-magenta-soft",
  archived: "border-white/15 text-cream/40",
};

function fmtDate(iso: string): string {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "" : d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export default async function PollsListPage() {
  if (!pollsEnabled()) notFound();
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: polls } = await supabase
    .from("polls")
    .select("id, title, status, poll_type, slug, result_visibility, created_at")
    .eq("created_by", user.id)
    .order("created_at", { ascending: false });

  // RLS limits poll_respondents to the host's own polls, so a plain select tallies safely.
  const { data: resp } = await supabase.from("poll_respondents").select("poll_id, status");
  const byPoll = new Map<string, { total: number; done: number }>();
  for (const r of resp ?? []) {
    const cur = byPoll.get(r.poll_id as string) ?? { total: 0, done: 0 };
    cur.total += 1;
    if (r.status === "complete") cur.done += 1;
    byPoll.set(r.poll_id as string, cur);
  }

  const list = polls ?? [];

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-black">Polls</h1>
          <p className="mt-1 max-w-xl text-sm text-cream/60">
            Ask anyone — a friend group, your company, customers, or the public. Share a link, they answer in
            seconds (no account needed), and you get live results with demographic breakdowns.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/dashboard" className="btn btn-ghost whitespace-nowrap">
            ← Games
          </Link>
          <Link href="/dashboard/polls/new" className="btn btn-primary whitespace-nowrap">
            + New poll
          </Link>
        </div>
      </div>

      {list.length === 0 ? (
        <div className="card mt-8 flex flex-col items-center px-6 py-16 text-center">
          <div className="text-5xl">📊</div>
          <h2 className="mt-4 font-display text-2xl font-bold">No polls yet</h2>
          <p className="mt-2 max-w-sm text-sm text-cream/60">
            Create your first poll, add a few questions, and share the link anywhere. Results and demographic
            cross-tabs build up as people answer.
          </p>
          <Link href="/dashboard/polls/new" className="btn btn-primary mt-6">
            Create your first poll →
          </Link>
        </div>
      ) : (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((p) => {
            const counts = byPoll.get(p.id) ?? { total: 0, done: 0 };
            return (
              <Link key={p.id} href={`/dashboard/polls/${p.id}`} className="card flex flex-col p-5 transition hover:border-white/25">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-display text-lg font-bold">
                    <span className="mr-1">{pollTypeMeta(p.poll_type as PollType | undefined).emoji}</span>
                    {p.title}
                  </h3>
                  <span className={`chip cursor-default border text-xs ${STATUS_CHIP[p.status] ?? STATUS_CHIP.draft}`}>{p.status}</span>
                </div>
                <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-cream/60">
                  <span>🗣️ {counts.total} responses</span>
                  <span>✅ {counts.done} completed</span>
                  <span>📅 {fmtDate(p.created_at)}</span>
                </div>
                <span className="mt-3 text-sm text-cyan">Open →</span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
