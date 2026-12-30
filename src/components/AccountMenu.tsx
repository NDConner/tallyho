"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

/**
 * Always-present account control for the top nav. Shows the signed-in email and
 * a dropdown to manage your account (home, profile/demographics) with Sign out
 * tucked inside — so the header stays clean and the account entry point never moves.
 */
export function AccountMenu({ email }: { email: string | null }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const initial = (email?.trim()?.[0] ?? "?").toUpperCase();

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="btn btn-ghost flex items-center gap-2 text-sm"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <span className="grid h-6 w-6 place-items-center rounded-full bg-magenta text-xs font-bold text-white">
          {initial}
        </span>
        <span className="hidden sm:inline">Account</span>
        <span aria-hidden className="text-cream/50">
          ▾
        </span>
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-2 w-64 overflow-hidden rounded-2xl border border-white/10 bg-[#141A36] shadow-[0_24px_60px_-12px_rgba(0,0,0,0.65)]"
        >
          <div className="border-b border-white/10 px-4 py-3">
            <div className="label">Signed in</div>
            <div className="truncate text-sm font-semibold text-cream">{email ?? "—"}</div>
          </div>
          <nav className="p-1.5 text-sm">
            <Link
              href="/me"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="block rounded-xl px-3 py-2 text-cream/80 hover:bg-white/5 hover:text-cream"
            >
              🏠 Your home
            </Link>
            <Link
              href="/me#profile"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="block rounded-xl px-3 py-2 text-cream/80 hover:bg-white/5 hover:text-cream"
            >
              🧬 Profile &amp; demographics
            </Link>
            <Link
              href="/dashboard"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="block rounded-xl px-3 py-2 text-cream/80 hover:bg-white/5 hover:text-cream"
            >
              📊 Host dashboard
            </Link>
          </nav>
          <form action="/auth/signout" method="post" className="border-t border-white/10 p-1.5">
            <button
              type="submit"
              className="block w-full rounded-xl px-3 py-2 text-left text-sm text-cream/70 hover:bg-white/5 hover:text-cream"
            >
              Sign out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
