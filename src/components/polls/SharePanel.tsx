"use client";

import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { shareChannels } from "@/lib/polls/share";

/** Copy link + one-tap share into common channels + a scannable QR. The public
 *  URL is derived from the live origin (robust across environments). */
export function SharePanel({ slug, title, baseUrl }: { slug: string; title: string; baseUrl: string }) {
  const [origin, setOrigin] = useState(baseUrl);
  useEffect(() => {
    if (typeof window !== "undefined") setOrigin(window.location.origin);
  }, []);

  const url = `${origin.replace(/\/$/, "")}/p/${slug}`;
  const ch = shareChannels(title, url);
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard denied — the field is selectable as a fallback */
    }
  }

  const channels: { label: string; href: string }[] = [
    { label: "💬 Text", href: ch.sms },
    { label: "🟢 WhatsApp", href: ch.whatsapp },
    { label: "✦ X", href: ch.x },
    { label: "f Facebook", href: ch.facebook },
    { label: "✉️ Email", href: ch.email },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <input readOnly value={url} className="input flex-1 text-sm" onFocus={(e) => e.currentTarget.select()} />
        <button onClick={copy} className="btn btn-primary whitespace-nowrap text-sm">
          {copied ? "Copied ✓" : "Copy link"}
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {channels.map((c) => (
          <a key={c.label} href={c.href} target="_blank" rel="noopener noreferrer" className="chip text-sm hover:bg-white/10">
            {c.label}
          </a>
        ))}
      </div>

      <div className="flex items-center gap-4">
        <div className="rounded-xl bg-white p-2">
          <QRCodeSVG value={url} size={104} marginSize={0} />
        </div>
        <p className="text-xs text-cream/50">
          Scan to open the poll on a phone. No account needed to answer — anyone with the link can respond in seconds.
        </p>
      </div>
    </div>
  );
}
