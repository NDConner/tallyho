import { notFound } from "next/navigation";
import { pollsEnabled } from "@/lib/flags";
import { PollFlow } from "@/components/polls/PollFlow";

export const dynamic = "force-dynamic";

function baseUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
}

export default async function PollAnswerPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!pollsEnabled()) notFound();
  const { slug } = await params;
  const sp = await searchParams;
  const source = typeof sp.s === "string" ? sp.s : "link";
  return (
    <div className="min-h-full px-4">
      <PollFlow slug={slug} source={source} baseUrl={baseUrl()} />
    </div>
  );
}
