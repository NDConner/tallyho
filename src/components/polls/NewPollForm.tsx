"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { addQuestion, createPoll } from "@/app/dashboard/polls/actions";
import { POLL_QUESTION_TYPES, POLL_TYPES, questionHasOptions } from "@/lib/polls/questions";
import type { PollOption, PollQuestionType, PollType } from "@/lib/polls/types";

type Mode = "single" | "series";

export function NewPollForm() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [pollType, setPollType] = useState<PollType>("fun");
  const [mode, setMode] = useState<Mode>("single");

  // single-mode inline first question
  const [prompt, setPrompt] = useState("");
  const [type, setType] = useState<PollQuestionType>("single_select");
  const [options, setOptions] = useState<PollOption[]>([{ key: "", label: "" }, { key: "", label: "" }]);

  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const hasOptions = questionHasOptions(type);

  async function go() {
    setBusy(true);
    setErr(null);
    const r = await createPoll({ title, description: desc, poll_type: pollType });
    if (!r.ok) {
      setErr(r.error);
      setBusy(false);
      return;
    }
    if (mode === "single" && prompt.trim()) {
      const qa = await addQuestion(r.pollId, {
        prompt,
        type,
        options: hasOptions ? options.filter((o) => o.label.trim()) : undefined,
        status: "open",
      });
      if (!qa.ok) {
        // Poll exists; send them to the editor to fix the question there.
        router.push(`/dashboard/polls/${r.pollId}`);
        return;
      }
    }
    router.push(`/dashboard/polls/${r.pollId}`);
  }

  return (
    <div className="card max-w-xl space-y-5 p-6">
      <div>
        <span className="label">Type</span>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {POLL_TYPES.map((t) => {
            const on = pollType === t.type;
            return (
              <button
                key={t.type}
                type="button"
                onClick={() => setPollType(t.type)}
                title={t.hint}
                className={`rounded-xl border px-3 py-2 text-left text-sm transition ${
                  on ? "border-magenta bg-magenta/10 text-cream" : "border-white/15 text-cream/80 hover:border-white/30"
                }`}
              >
                <span className="text-base">{t.emoji}</span> {t.label}
              </button>
            );
          })}
        </div>
      </div>

      <label className="block">
        <span className="label">Title</span>
        <input
          className="input mt-1"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={200}
          placeholder="e.g. How my friends feel about sports"
        />
      </label>
      <label className="block">
        <span className="label">
          Description <span className="text-cream/40">(optional)</span>
        </span>
        <textarea
          className="input mt-1 min-h-16"
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
          maxLength={1000}
          placeholder="A sentence of context for whoever answers."
        />
      </label>

      <div>
        <span className="label">Start with</span>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setMode("single")}
            className={`rounded-xl border p-3 text-left transition ${
              mode === "single" ? "border-cyan bg-cyan/10" : "border-white/15 hover:border-white/30"
            }`}
          >
            <p className="text-sm font-semibold">One question</p>
            <p className="mt-0.5 text-xs text-cream/50">Ask one thing now. You can add more later.</p>
          </button>
          <button
            type="button"
            onClick={() => setMode("series")}
            className={`rounded-xl border p-3 text-left transition ${
              mode === "series" ? "border-cyan bg-cyan/10" : "border-white/15 hover:border-white/30"
            }`}
          >
            <p className="text-sm font-semibold">A series</p>
            <p className="mt-0.5 text-xs text-cream/50">An empty container — add questions over time.</p>
          </button>
        </div>
      </div>

      {mode === "single" && (
        <div className="space-y-3 rounded-xl border border-white/10 p-3">
          <label className="block">
            <span className="label">Question</span>
            <input
              className="input mt-1"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              maxLength={500}
              placeholder="e.g. What's your favorite sport to watch?"
            />
          </label>
          <select
            className="input w-auto"
            value={type}
            onChange={(e) => {
              const t = e.target.value as PollQuestionType;
              setType(t);
              if (questionHasOptions(t) && options.length < 2) setOptions([{ key: "", label: "" }, { key: "", label: "" }]);
            }}
          >
            {POLL_QUESTION_TYPES.map((t) => (
              <option key={t.type} value={t.type}>
                {t.label}
              </option>
            ))}
          </select>
          {hasOptions && (
            <div className="space-y-2">
              {options.map((o, i) => (
                <div key={i} className="flex gap-2">
                  <input
                    className="input flex-1"
                    value={o.label}
                    onChange={(e) => setOptions(options.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
                    placeholder={`Option ${i + 1}`}
                    maxLength={160}
                  />
                  <button type="button" onClick={() => setOptions(options.filter((_, j) => j !== i))} className="btn btn-ghost px-3" aria-label="Remove option">
                    ✕
                  </button>
                </div>
              ))}
              <button type="button" onClick={() => setOptions([...options, { key: "", label: "" }])} className="btn btn-ghost text-sm">
                + Add option
              </button>
            </div>
          )}
        </div>
      )}

      {err && <p className="text-sm text-magenta">{err}</p>}
      <button onClick={go} disabled={busy || !title.trim()} className="btn btn-primary">
        {busy ? "Creating…" : "Create poll →"}
      </button>
      <p className="text-xs text-cream/40">
        You&apos;ll land on the poll&apos;s page to review, open it, and share the link.
      </p>
    </div>
  );
}
