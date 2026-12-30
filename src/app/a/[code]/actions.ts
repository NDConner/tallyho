"use server";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { newDeviceToken } from "@/lib/polls/poll";
import { AUD_DEVICE_COOKIE } from "@/lib/audiences";
import type { Group } from "@/lib/types";

/**
 * Self-serve join for an audience. Gated by the unguessable join_code (service
 * role bypasses RLS after we validate the code — same model as the poll routes).
 *  - Signed in  → bind the member to the account, de-duped on (group_id, user_id).
 *  - Guest      → create an account-less member, de-duped on (group_id, device_token)
 *                 via an httpOnly cookie. Requires allow_guests.
 */
export async function joinAudience(formData: FormData) {
  const code = String(formData.get("code") ?? "").trim();
  const displayName = String(formData.get("display_name") ?? "").trim().slice(0, 40);
  if (!code) redirect("/");
  if (!displayName) redirect(`/a/${code}`);

  const admin = createSupabaseAdminClient();
  const { data: groupData } = await admin
    .from("groups")
    .select("*")
    .eq("join_code", code)
    .maybeSingle();
  if (!groupData) redirect(`/a/${code}`);
  const group = groupData as Group;
  if ((group.join_policy ?? "open") === "closed") redirect(`/a/${code}`);

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    // Account join — unique (group_id, user_id) index (migration 0005).
    const { data: existing } = await admin
      .from("members")
      .select("id")
      .eq("group_id", group.id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (existing) {
      await admin.from("members").update({ display_name: displayName }).eq("id", existing.id);
    } else {
      await admin.from("members").insert({
        group_id: group.id,
        display_name: displayName,
        user_id: user.id,
        is_captain: false,
        is_guest: false,
        is_admin: false,
        joined_via: "link",
        joined_at: new Date().toISOString(),
      });
    }
    redirect(`/a/${code}?joined=1`);
  }

  // Guest join — requires guests allowed; de-duped on (group_id, device_token).
  if (!(group.allow_guests ?? true)) redirect(`/a/${code}`);
  const jar = await cookies();
  let token = jar.get(AUD_DEVICE_COOKIE)?.value ?? null;
  if (!token) {
    token = newDeviceToken();
    jar.set(AUD_DEVICE_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  }

  const { data: existing } = await admin
    .from("members")
    .select("id")
    .eq("group_id", group.id)
    .eq("device_token", token)
    .maybeSingle();
  if (existing) {
    await admin.from("members").update({ display_name: displayName }).eq("id", existing.id);
  } else {
    await admin.from("members").insert({
      group_id: group.id,
      display_name: displayName,
      device_token: token,
      is_captain: false,
      is_guest: true,
      is_admin: false,
      joined_via: "link",
      joined_at: new Date().toISOString(),
    });
    // A unique(group_id, device_token) race just means the row now exists — fine.
  }
  redirect(`/a/${code}?joined=1`);
}
