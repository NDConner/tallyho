import { NextResponse } from "next/server";
import { hasAI, AI_MODEL } from "@/lib/ai/anthropic";

export const dynamic = "force-dynamic";

/**
 * Tiny health check: is AI generation configured on this deploy? Returns only a
 * boolean and the model name — never the key itself. Lets us confirm the
 * ANTHROPIC_API_KEY env var is live without logging in.
 */
export async function GET() {
  const on = hasAI();
  return NextResponse.json({ ok: true, ai: on, model: on ? AI_MODEL : null });
}
