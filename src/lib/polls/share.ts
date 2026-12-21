// Multi-channel share links for a poll. Pure / client-safe. No third-party
// services — just the public poll URL dropped into each channel's share intent.
import { BRAND } from "@/lib/brand";

export function pollLink(slug: string, appUrl: string): string {
  return `${appUrl.replace(/\/$/, "")}/p/${slug}`;
}

/** A friendly copy-paste message for texts / chats. */
export function pollShareText(title: string, url: string): string {
  return [
    `📊 ${title}`,
    ``,
    `Tap to answer — takes a few seconds, no account needed:`,
    url,
    ``,
    `— via ${BRAND.name}`,
  ].join("\n");
}

export interface ShareChannels {
  sms: string;
  whatsapp: string;
  x: string;
  facebook: string;
  email: string;
}

/** Deep links that open each channel's share composer pre-filled. */
export function shareChannels(title: string, url: string): ShareChannels {
  const text = pollShareText(title, url);
  const encText = encodeURIComponent(text);
  const encUrl = encodeURIComponent(url);
  const encTitle = encodeURIComponent(title);
  return {
    sms: `sms:?&body=${encText}`,
    whatsapp: `https://wa.me/?text=${encText}`,
    x: `https://twitter.com/intent/tweet?text=${encTitle}&url=${encUrl}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encUrl}`,
    email: `mailto:?subject=${encTitle}&body=${encText}`,
  };
}
