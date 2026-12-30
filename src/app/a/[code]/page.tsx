import Link from "next/link";
import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { joinAudience } from "./actions";
import type { Group } from "@/lib/types";

export default async function AudienceJoinPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ joined?: string }>;
}) {
  const { code } = await params;
  const { joined } = await searchParams;

  // Anon visitors have no RLS read on groups — resolve by the unguessable code
  // with the service-role client (the same security model as the game join).
  const admin = createSupabaseAdminClient();
  const { data: groupData } = await admin
    .from("groups")
    .select("*")
    .eq("join_code", code)
    .maybeSingle();
  if (!groupData) notFound();
  const group = groupData as Group;

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const allowGuests = group.allow_guests ?? true;
  const closed = (group.join_policy ?? "open") === "closed";

  if (joined) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="text-5xl">🎉</div>
        <h1 className="mt-4 font-display text-3xl font-black">You&apos;re in!</h1>
        <p className="mt-2 text-sm text-cream/60">
          You&apos;ve joined <span className="font-semibold text-cream">{group.name}</span>. Their
          polls will come to you here.
        </p>
        {!user && (
          <div className="mt-6 rounded-xl border border-cyan/30 bg-cyan/5 p-4 text-sm text-cream/70">
            Want every poll you answer in one place, plus a heads-up when a new one drops?
            <Link href={`/login?next=/a/${code}`} className="btn btn-primary mt-3 block">
              Make an account
            </Link>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <div className="text-center">
        <h1 className="font-display text-3xl font-black">Join {group.name}</h1>
        {group.description && <p className="mt-2 text-sm text-cream/60">{group.description}</p>}
      </div>

      {closed ? (
        <div className="card mt-8 p-6 text-center text-sm text-cream/60">
          This audience isn&apos;t taking new members right now.
        </div>
      ) : user ? (
        <form action={joinAudience} className="card mt-8 space-y-4 p-6">
          <input type="hidden" name="code" value={code} />
          <p className="text-sm text-cream/70">You&apos;re signed in — join as yourself:</p>
          <input name="display_name" required maxLength={40} className="input" placeholder="Your name" />
          <button type="submit" className="btn btn-primary w-full">
            Join {group.name}
          </button>
        </form>
      ) : (
        <div className="mt-8 space-y-4">
          {allowGuests && (
            <form action={joinAudience} className="card space-y-4 p-6">
              <input type="hidden" name="code" value={code} />
              <input type="hidden" name="guest" value="1" />
              <label className="label" htmlFor="dn">
                Join as a guest
              </label>
              <input
                id="dn"
                name="display_name"
                required
                maxLength={40}
                className="input"
                placeholder="Your name"
              />
              <button type="submit" className="btn btn-primary w-full">
                Join as guest
              </button>
            </form>
          )}
          <div className="card p-6 text-center">
            <p className="text-sm text-cream/70">Have an account, or want one?</p>
            <div className="mt-3 flex gap-2">
              <Link href={`/login?next=/a/${code}`} className="btn btn-secondary flex-1">
                Log in
              </Link>
              <Link href={`/login?next=/a/${code}`} className="btn btn-ghost flex-1">
                Make an account
              </Link>
            </div>
            <p className="mt-2 text-xs text-cream/45">
              We recommend an account — you&apos;ll see every poll in one place.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
