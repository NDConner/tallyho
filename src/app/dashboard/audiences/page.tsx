import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { pollsEnabled } from "@/lib/flags";
import { CATEGORY_LABELS } from "@/lib/brand";
import type { Group } from "@/lib/types";

export default async function AudiencesPage() {
  if (!pollsEnabled()) redirect("/dashboard");
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: groupData } = await supabase
    .from("groups")
    .select("*")
    .eq("created_by", user.id)
    .order("created_at", { ascending: false });
  const groups = (groupData ?? []) as Group[];

  const ids = groups.map((g) => g.id);
  const countByGroup = new Map<string, number>();
  if (ids.length) {
    const { data: memberRows } = await supabase.from("members").select("group_id").in("group_id", ids);
    for (const m of (memberRows ?? []) as { group_id: string }[]) {
      countByGroup.set(m.group_id, (countByGroup.get(m.group_id) ?? 0) + 1);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-black">Audiences</h1>
          <p className="mt-1 max-w-xl text-sm text-cream/60">
            Groups of people you can send polls to — or start a game with. Build one from a shareable
            join link, then reuse it any time.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/dashboard" className="btn btn-ghost whitespace-nowrap">
            ← Dashboard
          </Link>
          <Link href="/dashboard/audiences/new" className="btn btn-primary whitespace-nowrap">
            + New audience
          </Link>
        </div>
      </div>

      {groups.length === 0 ? (
        <div className="card mt-8 flex flex-col items-center px-6 py-16 text-center">
          <div className="text-5xl">👥</div>
          <h2 className="mt-4 font-display text-2xl font-bold">No audiences yet</h2>
          <p className="mt-2 max-w-sm text-sm text-cream/60">
            Create your first audience, share the join link, and watch people roll in. Then send them
            a poll.
          </p>
          <Link href="/dashboard/audiences/new" className="btn btn-primary mt-6">
            Create an audience →
          </Link>
        </div>
      ) : (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {groups.map((g) => (
            <Link
              key={g.id}
              href={`/dashboard/audiences/${g.id}`}
              className="card flex flex-col p-5 transition hover:border-cyan/40"
            >
              <h3 className="font-display text-xl font-bold">{g.name}</h3>
              <p className="mt-1 text-sm text-cream/55">{CATEGORY_LABELS[g.category] ?? g.category}</p>
              {g.description && <p className="mt-2 line-clamp-2 text-xs text-cream/50">{g.description}</p>}
              <div className="mt-3 flex items-center gap-3 text-xs text-cream/60">
                <span>👥 {countByGroup.get(g.id) ?? 0} members</span>
                <span className="chip cursor-default text-[10px]">{g.visibility ?? "private"}</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
