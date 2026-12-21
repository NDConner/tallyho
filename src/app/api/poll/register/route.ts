import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { lookupPoll } from "@/lib/polls/poll";

export const runtime = "nodejs";

/**
 * Create a confirmed account straight from a poll (no email round-trip), so a
 * respondent can save their response and explore the app. Gated by a valid poll
 * slug so it isn't an open sign-up endpoint. Mirrors /api/auth/register; the
 * client signs in with the same password right after and then claims.
 */
export async function POST(req: Request) {
  const { email, password, slug } = await req.json().catch(() => ({}));
  const em = String(email ?? "").trim().toLowerCase();
  const pw = String(password ?? "");
  if (!em || pw.length < 6) {
    return NextResponse.json(
      { ok: false, error: "Enter an email and a password of at least 6 characters." },
      { status: 400 },
    );
  }
  if (!slug || !(await lookupPoll(String(slug)))) {
    return NextResponse.json({ ok: false, error: "Open this from a poll link." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.auth.admin.createUser({
    email: em,
    password: pw,
    email_confirm: true,
  });
  if (error) {
    const msg = (error.message ?? "").toLowerCase();
    if (msg.includes("already") || msg.includes("registered") || msg.includes("exists")) {
      return NextResponse.json({ ok: true, created: false });
    }
    return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
  }
  return NextResponse.json({ ok: true, created: true, userId: data.user?.id ?? null });
}
