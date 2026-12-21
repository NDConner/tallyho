import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { DEVICE_COOKIE, authorizeRespondent, currentUserId, logConsent } from "@/lib/polls/poll";
import { DEMOGRAPHIC_FIELDS, cleanDemographic } from "@/lib/polls/demographics";

export const runtime = "nodejs";

/** Save the optional answer-time demographic snapshot onto the respondent row. */
export async function POST(req: Request) {
  const { slug, demographics } = await req.json().catch(() => ({}));
  if (!slug) return NextResponse.json({ ok: false }, { status: 400 });

  const jar = await cookies();
  const token = jar.get(DEVICE_COOKIE)?.value ?? null;
  const userId = await currentUserId();
  const access = await authorizeRespondent(String(slug), token, userId);
  if (!access.ok) return NextResponse.json({ ok: false, error: access.error }, { status: access.status });
  const { poll, respondent } = access;
  if (!respondent) return NextResponse.json({ ok: false, error: "start_required" }, { status: 409 });

  const input = (demographics ?? {}) as Record<string, unknown>;
  const patch: Record<string, string | null> = {};
  for (const { field } of DEMOGRAPHIC_FIELDS) {
    if (field in input) patch[field] = cleanDemographic(field, input[field]);
  }
  if (!Object.keys(patch).length) return NextResponse.json({ ok: true });

  const admin = createSupabaseAdminClient();
  await admin.from("poll_respondents").update(patch).eq("id", respondent.id);
  await logConsent(admin, {
    subjectType: "respondent",
    respondentId: respondent.id,
    pollId: poll.id,
    purpose: "account_demographics",
    granted: true,
    policyVersion: "v1",
    textShown: "You shared optional demographic details to help analyze the results.",
  });
  return NextResponse.json({ ok: true });
}
