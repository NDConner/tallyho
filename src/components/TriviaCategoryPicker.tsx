"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setTriviaOnlyCategories, setTriviaPicker } from "@/app/dashboard/g/[id]/actions";

const SUGGESTED = [
  "Bible",
  "Christmas Movies",
  "Christmas Songs",
  "Sports",
  "Entertainment",
  "Geography",
  "Science & Nature",
  "Literature",
];

const PICKERS: { key: string; label: string }[] = [
  { key: "host", label: "🎛️ I pick" },
  { key: "captains", label: "🎖️ Captains pick" },
  { key: "random", label: "🎲 Random" },
];

/** Trivia-only: who picks the categories, and the category list itself (no
 *  sub-topics). Random questions are drawn from whatever categories are here. */
export function TriviaCategoryPicker({
  groupId,
  initial,
  picker: initialPicker,
}: {
  groupId: string;
  initial: string[];
  picker: string;
}) {
  const router = useRouter();
  const [cats, setCats] = useState<string[]>(initial);
  const [picker, setPicker] = useState(initialPicker);
  const [custom, setCustom] = useState("");
  const [pending, start] = useTransition();
  const [saved, setSaved] = useState(false);

  function persistCats(next: string[]) {
    setCats(next);
    setSaved(false);
    start(async () => {
      await setTriviaOnlyCategories({ groupId, categories: next });
      setSaved(true);
      router.refresh();
    });
  }
  function add(name: string) {
    const n = name.trim();
    if (!n || cats.some((c) => c.toLowerCase() === n.toLowerCase())) return;
    persistCats([...cats, n]);
  }
  function remove(name: string) {
    persistCats(cats.filter((c) => c !== name));
  }
  function setWho(p: string) {
    setPicker(p);
    start(async () => {
      await setTriviaPicker({ groupId, picker: p });
      router.refresh();
    });
  }
  function surprise() {
    const pick = [...SUGGESTED].sort(() => Math.random() - 0.5).slice(0, 3);
    persistCats(pick);
  }

  return (
    <div>
      {/* who picks */}
      <div className="label mb-1.5">Who picks the categories?</div>
      <div className="flex flex-wrap gap-1.5">
        {PICKERS.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => setWho(p.key)}
            disabled={pending}
            className={
              "rounded-lg border px-3 py-1.5 text-xs font-semibold transition " +
              (picker === p.key
                ? "border-magenta bg-magenta/20 text-cream"
                : "border-white/15 bg-white/5 text-cream/70 hover:border-cyan")
            }
          >
            {p.label}
          </button>
        ))}
      </div>

      {picker === "captains" && (
        <p className="mt-2 rounded-lg bg-cyan/10 px-3 py-2 text-xs text-cyan">
          🎖️ Each captain picks a category from their phone when they join. Set a starting list below
          too if you want — you can always override.
        </p>
      )}
      {picker === "random" && (
        <button onClick={surprise} disabled={pending} className="btn btn-secondary mt-2 text-xs">
          🎲 Surprise me — pick 3 at random
        </button>
      )}

      {/* the category list */}
      <div className="mt-4 flex flex-wrap gap-1.5">
        {cats.length === 0 && (
          <span className="text-sm text-cream/45">No categories yet — add a few below.</span>
        )}
        {cats.map((c) => (
          <span key={c} className="chip cursor-default text-sm">
            {c}
            <button
              onClick={() => remove(c)}
              disabled={pending}
              className="ml-1.5 text-cream/40 hover:text-magenta"
              aria-label={`Remove ${c}`}
            >
              ✕
            </button>
          </span>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-cream/45">Quick add:</span>
        {SUGGESTED.filter((s) => !cats.some((c) => c.toLowerCase() === s.toLowerCase())).map((s) => (
          <button
            key={s}
            onClick={() => add(s)}
            disabled={pending}
            className="chip cursor-pointer text-xs hover:border-cyan hover:text-cream"
          >
            + {s}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          add(custom);
          setCustom("");
        }}
        className="mt-3 flex gap-2"
      >
        <input
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          placeholder="Add your own category…"
          maxLength={40}
          className="input text-sm"
        />
        <button type="submit" disabled={pending} className="btn btn-ghost text-sm">
          Add
        </button>
      </form>

      <p className="mt-2 text-xs text-cream/45">
        {pending ? "Saving…" : saved ? "Saved ✓" : "Questions are drawn at random from these categories."}
      </p>
    </div>
  );
}
