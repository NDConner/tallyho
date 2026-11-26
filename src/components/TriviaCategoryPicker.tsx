"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setTriviaOnlyCategories } from "@/app/dashboard/g/[id]/actions";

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

/** Simple category list for trivia-only games — no sub-topics. Random questions
 *  are drawn from whatever categories are here. Saves on every change. */
export function TriviaCategoryPicker({ groupId, initial }: { groupId: string; initial: string[] }) {
  const router = useRouter();
  const [cats, setCats] = useState<string[]>(initial);
  const [custom, setCustom] = useState("");
  const [pending, start] = useTransition();
  const [saved, setSaved] = useState(false);

  function persist(next: string[]) {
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
    persist([...cats, n]);
  }
  function remove(name: string) {
    persist(cats.filter((c) => c !== name));
  }

  return (
    <div>
      <div className="flex flex-wrap gap-1.5">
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
