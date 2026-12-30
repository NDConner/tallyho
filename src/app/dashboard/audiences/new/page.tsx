import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { pollsEnabled } from "@/lib/flags";
import { CATEGORY_LABELS } from "@/lib/brand";
import { createAudience } from "../actions";

const VISIBILITY_OPTS: [string, string, string][] = [
  ["private", "Private", "Only people with the link. Nothing is discoverable."],
  ["unlisted", "Unlisted", "Anyone with the link can see and join."],
  ["public", "Public", "Can show up in a public For You feed (later)."],
];
const ADMIN_OPTS: [string, string, string][] = [
  ["owner", "Just me", "Only you add or remove people."],
  ["all_members", "Everyone", "Any member can add more people."],
];

export default async function NewAudiencePage() {
  if (!pollsEnabled()) redirect("/dashboard");
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/dashboard/audiences" className="text-sm text-cream/50 hover:text-cream">
        ← Audiences
      </Link>
      <h1 className="mt-4 font-display text-3xl font-black">New audience</h1>
      <p className="mt-1 text-sm text-cream/60">
        An audience is a group of people you can send polls to — your high-school crew, the Denver
        friends, a customer panel. No teams, no game. You can always start a game from it later.
      </p>

      <form action={createAudience} className="card mt-6 space-y-5 p-6">
        <div>
          <label className="label" htmlFor="name">
            Name
          </label>
          <input
            id="name"
            name="name"
            required
            maxLength={60}
            className="input mt-1"
            placeholder="e.g. College friends"
          />
        </div>

        <div>
          <label className="label" htmlFor="category">
            Type
          </label>
          <select id="category" name="category" className="input mt-1" defaultValue="friends">
            {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="label" htmlFor="description">
            What is this audience? <span className="text-cream/40">(optional)</span>
          </label>
          <textarea
            id="description"
            name="description"
            maxLength={280}
            rows={2}
            className="input mt-1"
            placeholder="A sentence so you remember who's in here."
          />
        </div>

        <fieldset>
          <legend className="label">Who can see it</legend>
          <div className="mt-2 space-y-2">
            {VISIBILITY_OPTS.map(([val, title, desc]) => (
              <label
                key={val}
                className="flex cursor-pointer items-start gap-3 rounded-xl border border-white/10 bg-white/5 p-3"
              >
                <input
                  type="radio"
                  name="visibility"
                  value={val}
                  defaultChecked={val === "private"}
                  className="mt-1"
                />
                <span>
                  <span className="font-semibold text-cream">{title}</span>
                  <span className="block text-xs text-cream/55">{desc}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="label">Who can manage it</legend>
          <div className="mt-2 space-y-2">
            {ADMIN_OPTS.map(([val, title, desc]) => (
              <label
                key={val}
                className="flex cursor-pointer items-start gap-3 rounded-xl border border-white/10 bg-white/5 p-3"
              >
                <input
                  type="radio"
                  name="admin_mode"
                  value={val}
                  defaultChecked={val === "owner"}
                  className="mt-1"
                />
                <span>
                  <span className="font-semibold text-cream">{title}</span>
                  <span className="block text-xs text-cream/55">{desc}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <label className="flex cursor-pointer items-center gap-3">
          <input type="checkbox" name="allow_guests" defaultChecked />
          <span className="text-sm text-cream/80">Let people join without an account (as a guest)</span>
        </label>

        <div className="flex items-center gap-3 pt-2">
          <button type="submit" className="btn btn-primary">
            Create audience
          </button>
          <Link href="/dashboard/audiences" className="btn btn-ghost">
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
