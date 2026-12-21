import Link from "next/link";
import { notFound } from "next/navigation";
import { pollsEnabled } from "@/lib/flags";
import { NewPollForm } from "@/components/polls/NewPollForm";

export const dynamic = "force-dynamic";

export default async function NewPollPage() {
  if (!pollsEnabled()) notFound();
  return (
    <div>
      <Link href="/dashboard/polls" className="text-sm text-cream/50 hover:text-cream">
        ← Back to polls
      </Link>
      <h1 className="mt-3 mb-6 font-display text-3xl font-black">New poll</h1>
      <NewPollForm />
    </div>
  );
}
