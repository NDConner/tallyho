import type {
  AudienceVisibility,
  AudienceAdminMode,
  AudienceJoinPolicy,
} from "@/lib/types";

/** The public self-serve join link for an audience (anyone with it can join). */
export function audienceJoinLink(joinCode: string, appUrl: string): string {
  return `${appUrl.replace(/\/$/, "")}/a/${joinCode}`;
}

/** httpOnly device cookie that de-dupes a guest within an audience. */
export const AUD_DEVICE_COOKIE = "th_aud_dev";

export const VISIBILITY_LABELS: Record<AudienceVisibility, string> = {
  private: "Private · link only",
  unlisted: "Unlisted · anyone with the link",
  public: "Public · discoverable",
};

export const ADMIN_MODE_LABELS: Record<AudienceAdminMode, string> = {
  owner: "Only you can add or remove people",
  all_members: "Any member can add people",
};

export const JOIN_POLICY_LABELS: Record<AudienceJoinPolicy, string> = {
  open: "Open · join instantly with the link",
  approval: "Approval · you approve each join",
  closed: "Closed · no new members",
};
