"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  addQuestion,
  deleteQuestion,
  reorderQuestions,
  setPollStatus,
  updatePoll,
  updateQuestion,
  suggestQuestions,
  type SuggestedQuestion,
} from "@/app/dashboard/polls/actions";
import { POLL_QUESTION_TYPES, questionHasOptions } from "@/lib/polls/questions";
import { DEMOGRAPHIC_FIELDS } from "@/lib/polls/demographics";
import type {
  DemographicField,
  DemographicRequest,
  PollOption,
  PollQuestionType,
  PollResultVisibility,
  PollStatus,
} from "@/lib/polls/types";

export interface EditorPoll {
  id: string;
  title: string;
  description: string | null;
  status: PollStatus;
  result_visibility: PollResultVisibility;
  require_account: boolean;
  collect_demographics: DemographicRequest[];
}
export interface EditorQuestion {
  id: string;
  prompt: string;
  type: PollQuestionType;
  options: PollOption[] | null;
  required: boolean;
  position: number;
}

const TYPE_LABEL = new Map(POLL_QUESTION_TYPES.map((t) => [t.type, t.label]));

export function PollEditor({ poll, questions }: { poll: EditorPoll; questions: EditorQuestion[] }) {
  const router = useRouter();
  const refresh = () => router.refresh();

  return (
    <div className="space-y-8">
      <StatusBar poll={poll} onChange={refresh} />
      <QuestionsSection pollId={poll.id} questions={questions} onChange={refresh} />
      <SettingsSection poll={poll} onChange={refresh} />
    </div>
  );
}

// ---- Status ----------------------------------------------------------------
function StatusBar({ poll, onChange }: { poll: EditorPoll; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
  async function go(status: PollStatus) {
    setBusy(true);
    await setPollStatus(poll.id, status);
    setBusy(false);
    onChange();
  }
  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="label">Status</span>
          <p className="mt-0.5 font-display text-xl font-bold capitalize">{poll.status}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {poll.status === "draft" && (
            <button disabled={busy} onClick={() => go("open")} className="btn btn-primary text-sm">
              Open poll
            </button>
          )}
          {poll.status === "open" && (
            <button disabled={busy} onClick={() => go("closed")} className="btn btn-primary text-sm">
              Close poll
            </button>
          )}
          {poll.status === "closed" && (
            <button disabled={busy} onClick={() => go("open")} className="btn btn-primary text-sm">
              Reopen
            </button>
          )}
          {poll.status !== "draft" && (
            <button disabled={busy} onClick={() => go("draft")} className="btn btn-ghost text-sm">
              Back to draft
            </button>
          )}
        </div>
      </div>
      <p className="mt-3 text-xs text-cream/50">
        {poll.status === "open"
          ? "Live — anyone with the link can answer. Share it below."
          : poll.status === "draft"
            ? "Draft — not answerable yet. Add your questions, then open it."
            : poll.status === "closed"
              ? "Closed — no new responses. Results are still available."
              : "Archived."}
      </p>
    </section>
  );
}

// ---- Settings --------------------------------------------------------------
function SettingsSection({ poll, onChange }: { poll: EditorPoll; onChange: () => void }) {
  const [vis, setVis] = useState<PollResultVisibility>(poll.result_visibility);
  const [requireAccount, setRequireAccount] = useState(poll.require_account);
  const [demo, setDemo] = useState<DemographicField[]>(poll.collect_demographics.map((d) => d.field));
  const [title, setTitle] = useState(poll.title);
  const [desc, setDesc] = useState(poll.description ?? "");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  function toggleDemo(f: DemographicField) {
    setDemo((prev) => (prev.includes(f) ? prev.filter((x) => x !== f) : [...prev, f]));
    setSaved(false);
  }

  async function save() {
    setBusy(true);
    await updatePoll(poll.id, {
      title,
      description: desc,
      result_visibility: vis,
      require_account: requireAccount,
      collect_demographics: demo.map((field) => ({ field, required: false })),
    });
    setBusy(false);
    setSaved(true);
    onChange();
  }

  return (
    <section className="card p-5">
      <h2 className="font-display text-lg font-bold">Settings</h2>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="block sm:col-span-2">
          <span className="label">Title</span>
          <input className="input mt-1" value={title} onChange={(e) => { setTitle(e.target.value); setSaved(false); }} maxLength={200} />
        </label>
        <label className="block sm:col-span-2">
          <span className="label">Description</span>
          <textarea className="input mt-1 min-h-16" value={desc} onChange={(e) => { setDesc(e.target.value); setSaved(false); }} maxLength={1000} />
        </label>

        <label className="block">
          <span className="label">Who sees results</span>
          <select className="input mt-1" value={vis} onChange={(e) => { setVis(e.target.value as PollResultVisibility); setSaved(false); }}>
            <option value="after_answer">Respondents, after they answer</option>
            <option value="public">Public — anyone with the link</option>
            <option value="creator_only">Only me</option>
          </select>
        </label>

        <label className="flex items-center gap-2 pt-6">
          <input type="checkbox" checked={requireAccount} onChange={(e) => { setRequireAccount(e.target.checked); setSaved(false); }} />
          <span className="text-sm text-cream/80">Require an account to answer</span>
        </label>
      </div>

      <div className="mt-4">
        <span className="label">Ask respondents for (optional demographics)</span>
        <div className="mt-2 flex flex-wrap gap-2">
          {DEMOGRAPHIC_FIELDS.map((d) => {
            const on = demo.includes(d.field);
            return (
              <button
                key={d.field}
                onClick={() => toggleDemo(d.field)}
                className={`chip text-sm ${on ? "border border-cyan/40 bg-cyan/10 text-cream" : "hover:bg-white/10"}`}
              >
                {on ? "✓ " : ""}
                {d.label}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-cream/40">
          Powers demographic cross-tabs. Captured at answer time, optional for the respondent, and never shown
          next to anyone&apos;s name.
        </p>
      </div>

      <div className="mt-4 flex items-center gap-3">
        <button onClick={save} disabled={busy} className="btn btn-primary text-sm">
          {busy ? "Saving…" : saved ? "Saved ✓" : "Save settings"}
        </button>
      </div>
    </section>
  );
}

// ---- Questions -------------------------------------------------------------
function QuestionsSection({ pollId, questions, onChange }: { pollId: string; questions: EditorQuestion[]; onChange: () => void }) {
  const [editing, setEditing] = useState<string | null>(null);

  async function move(idx: number, dir: -1 | 1) {
    const next = [...questions];
    const j = idx + dir;
    if (j < 0 || j >= next.length) return;
    [next[idx], next[j]] = [next[j], next[idx]];
    await reorderQuestions(pollId, next.map((q) => q.id));
    onChange();
  }

  return (
    <section>
      <div className="flex items-center justify-between">
        <h2 className="font-display text-lg font-bold">Questions</h2>
        <span className="text-sm text-cream/50">{questions.length}</span>
      </div>

      <div className="mt-3 space-y-2">
        {questions.map((q, i) =>
          editing === q.id ? (
            <QuestionEditor
              key={q.id}
              initial={q}
              onCancel={() => setEditing(null)}
              onSaved={() => {
                setEditing(null);
                onChange();
              }}
            />
          ) : (
            <div key={q.id} className="card flex items-start justify-between gap-3 p-4">
              <div className="min-w-0">
                <p className="font-medium">
                  <span className="mr-1.5 text-cream/40">{i + 1}.</span>
                  {q.prompt}
                  {q.required && <span className="ml-1 text-magenta">*</span>}
                </p>
                <p className="mt-1 text-xs text-cream/50">
                  {TYPE_LABEL.get(q.type) ?? q.type}
                  {q.options && q.options.length ? ` · ${q.options.map((o) => o.label).join(", ")}` : ""}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1 text-sm">
                <button onClick={() => move(i, -1)} className="btn btn-ghost px-2" aria-label="Move up">
                  ↑
                </button>
                <button onClick={() => move(i, 1)} className="btn btn-ghost px-2" aria-label="Move down">
                  ↓
                </button>
                <button onClick={() => setEditing(q.id)} className="btn btn-ghost px-2">
                  Edit
                </button>
                <button
                  onClick={async () => {
                    if (confirm("Delete this question?")) {
                      await deleteQuestion(q.id);
                      onChange();
                    }
                  }}
                  className="btn btn-ghost px-2 text-magenta"
                >
                  ✕
                </button>
              </div>
            </div>
          ),
        )}
      </div>

      <AddQuestion pollId={pollId} onAdded={onChange} />
      <AiSuggest pollId={pollId} onAdded={onChange} />
    </section>
  );
}

function OptionsEditor({ options, setOptions }: { options: PollOption[]; setOptions: (o: PollOption[]) => void }) {
  return (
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
          <button onClick={() => setOptions(options.filter((_, j) => j !== i))} className="btn btn-ghost px-3" aria-label="Remove option">
            ✕
          </button>
        </div>
      ))}
      <button onClick={() => setOptions([...options, { key: "", label: "" }])} className="btn btn-ghost text-sm">
        + Add option
      </button>
    </div>
  );
}

function QuestionEditor({ initial, onCancel, onSaved }: { initial: EditorQuestion; onCancel: () => void; onSaved: () => void }) {
  const [prompt, setPrompt] = useState(initial.prompt);
  const [type, setType] = useState<PollQuestionType>(initial.type);
  const [options, setOptions] = useState<PollOption[]>(initial.options ?? [{ key: "", label: "" }, { key: "", label: "" }]);
  const [required, setRequired] = useState(initial.required);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const hasOptions = questionHasOptions(type);

  async function save() {
    setBusy(true);
    setErr(null);
    const res = await updateQuestion(initial.id, {
      prompt,
      type,
      required,
      options: hasOptions ? options.filter((o) => o.label.trim()) : undefined,
    });
    setBusy(false);
    if (res.ok) onSaved();
    else setErr(res.error ?? "Could not save.");
  }

  return (
    <div className="card space-y-3 border-cyan/30 p-4">
      <input className="input" value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Question" maxLength={500} />
      <div className="flex flex-wrap items-center gap-3">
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
        <label className="flex items-center gap-2 text-sm text-cream/80">
          <input type="checkbox" checked={required} onChange={(e) => setRequired(e.target.checked)} /> Required
        </label>
      </div>
      {hasOptions && <OptionsEditor options={options} setOptions={setOptions} />}
      {err && <p className="text-sm text-magenta">{err}</p>}
      <div className="flex gap-2">
        <button onClick={save} disabled={busy} className="btn btn-primary text-sm">
          {busy ? "Saving…" : "Save"}
        </button>
        <button onClick={onCancel} className="btn btn-ghost text-sm">
          Cancel
        </button>
      </div>
    </div>
  );
}

function AddQuestion({ pollId, onAdded }: { pollId: string; onAdded: () => void }) {
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [type, setType] = useState<PollQuestionType>("single_select");
  const [options, setOptions] = useState<PollOption[]>([{ key: "", label: "" }, { key: "", label: "" }]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const hasOptions = questionHasOptions(type);

  function reset() {
    setPrompt("");
    setType("single_select");
    setOptions([{ key: "", label: "" }, { key: "", label: "" }]);
    setErr(null);
  }

  async function add() {
    setBusy(true);
    setErr(null);
    const res = await addQuestion(pollId, { prompt, type, options: hasOptions ? options.filter((o) => o.label.trim()) : undefined });
    setBusy(false);
    if (res.ok) {
      reset();
      setOpen(false);
      onAdded();
    } else {
      setErr(res.error ?? "Could not add.");
    }
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="btn btn-ghost mt-3 text-sm">
        + Add question
      </button>
    );
  }

  return (
    <div className="card mt-3 space-y-3 border-dashed p-4">
      <input className="input" value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Your question" maxLength={500} />
      <div className="flex flex-wrap items-center gap-3">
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
      </div>
      {hasOptions && <OptionsEditor options={options} setOptions={setOptions} />}
      {err && <p className="text-sm text-magenta">{err}</p>}
      <div className="flex gap-2">
        <button onClick={add} disabled={busy || !prompt.trim()} className="btn btn-primary text-sm">
          {busy ? "Adding…" : "Add question"}
        </button>
        <button onClick={() => { reset(); setOpen(false); }} className="btn btn-ghost text-sm">
          Cancel
        </button>
      </div>
    </div>
  );
}

function AiSuggest({ pollId, onAdded }: { pollId: string; onAdded: () => void }) {
  const [topic, setTopic] = useState("");
  const [busy, setBusy] = useState(false);
  const [suggestions, setSuggestions] = useState<SuggestedQuestion[]>([]);
  const [note, setNote] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setNote(null);
    const res = await suggestQuestions(topic, 6);
    setBusy(false);
    setSuggestions(res);
    if (!res.length) setNote("No suggestions (AI may be unavailable). Add questions manually above.");
  }

  async function addOne(s: SuggestedQuestion) {
    await addQuestion(pollId, { prompt: s.prompt, type: s.type, options: s.options?.map((label) => ({ label })) });
    setSuggestions((prev) => prev.filter((x) => x !== s));
    onAdded();
  }

  return (
    <div className="card mt-3 border-dashed p-4">
      <span className="label">✨ AI question ideas</span>
      <div className="mt-2 flex gap-2">
        <input className="input flex-1" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Topic, e.g. new tumbler colors" maxLength={300} />
        <button onClick={run} disabled={busy || !topic.trim()} className="btn btn-ghost text-sm">
          {busy ? "Thinking…" : "Suggest"}
        </button>
      </div>
      {note && <p className="mt-2 text-xs text-cream/50">{note}</p>}
      {suggestions.length > 0 && (
        <div className="mt-3 space-y-2">
          {suggestions.map((s, i) => (
            <div key={i} className="flex items-start justify-between gap-3 rounded-lg bg-white/5 p-3">
              <div className="min-w-0">
                <p className="text-sm">{s.prompt}</p>
                <p className="mt-0.5 text-xs text-cream/50">
                  {TYPE_LABEL.get(s.type) ?? s.type}
                  {s.options?.length ? ` · ${s.options.join(", ")}` : ""}
                </p>
              </div>
              <button onClick={() => addOne(s)} className="btn btn-ghost shrink-0 px-3 text-sm">
                + Add
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
