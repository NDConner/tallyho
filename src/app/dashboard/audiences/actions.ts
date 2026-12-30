"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { generateJoinCode } from "@/lib/utils";
import type { GroupCategory } from "@/lib/types";

function pick<T extends string>(v: FormDataEntryValue | null, allowed: T[], fallback: T): T {
  const s = String(v ?? "");
  return (allowed as string[]).includes(s) ? (s as T) : fallback;
}

/**
 * Create an AUDIENCE — a group of people you send polls to. Unlike createGroup
 * (the game wizard), this makes no teams, no members, and never drops you into a
 * game. Reuses the groups table + the unique join-code retry loop.
 */
export async function createAudience(formData: FormData) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const name = String(formData.get("name") ?? "").trim();
  if (!name) redirect("/dashboard/audiences/new?error=name");

  const category = pick<GroupCategory>(
    formData.get("category"),
    ["family", "work", "travel", "church", "friends", "general", "custom"],
    "friends",
  );
  const description = String(formData.get("description") ?? "").trim() || null;
  const visibility = pick(formData.get("visibility"), ["private", "unlisted", "public"], "private");
  const admin_mode = pick(formData.get("admin_mode"), ["owner", "all_members"], "owner");
  const allow_guests = formData.get("allow_guests") != null;

  let groupId: string | null = null;
  let lastErr = "";
  for (let attempt = 0; attempt < 6 && !groupId; attempt++) {
    const join_code = generateJoinCode(6);
    const { data, error } = await supabase
      .from("groups")
      .insert({
        created_by: user.id,
        name,
        category,
        category_custom_desc: null,
        dynamic_note: "",
        description,
        visibility,
        admin_mode,
        join_policy: "open",
        allow_guests,
        join_code,
        status: "setup",
        require_member_login: false, // audiences allow open / guest join by default
      })
      .select("id")
      .single();
    if (!error && data) {
      groupId = data.id as string;
      break;
    }
    if (error) {
      lastErr = error.message;
      if (error.code !== "23505") break; // not a join-code collision — real error
    }
  }
  if (!groupId) redirect(`/dashboard/audiences/new?error=${encodeURIComponent(lastErr || "create")}`);
  redirect(`/dashboard/audiences/${groupId}?created=1`);
}

/** Owner-only settings edit (RLS also enforces created_by = auth.uid()). */
export async function updateAudienceSettings(formData: FormData) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const id = String(formData.get("id") ?? "");
  if (!id) return;

  const patch: Record<string, unknown> = {};
  if (formData.has("visibility"))
    patch.visibility = pick(formData.get("visibility"), ["private", "unlisted", "public"], "private");
  if (formData.has("admin_mode"))
    patch.admin_mode = pick(formData.get("admin_mode"), ["owner", "all_members"], "owner");
  if (formData.has("join_policy"))
    patch.join_policy = pick(formData.get("join_policy"), ["open", "approval", "closed"], "open");
  if (formData.get("has_allow_guests")) patch.allow_guests = formData.get("allow_guests") != null;
  if (formData.has("name")) {
    const n = String(formData.get("name")).trim();
    if (n) patch.name = n;
  }
  if (formData.has("description")) patch.description = String(formData.get("description")).trim() || null;

  if (Object.keys(patch).length) {
    await supabase.from("groups").update(patch).eq("id", id).eq("created_by", user.id);
  }
  revalidatePath(`/dashboard/audiences/${id}`);
  redirect(`/dashboard/audiences/${id}?saved=1`);
}
