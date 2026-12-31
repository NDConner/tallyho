"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  addQuestion,
  deleteQuestion,
  reorderQuestions,
  setPollStatus,
  setQuestionStatus,
  updatePoll,
  updateQuestion,
  suggestQuestions,
  type SuggestedQuestion,
} from "@/app/dashboard/polls/actions";
import { POLL_QUESTION_TYPES, POLL_TYPES, pollTypeMeta, questionHasOptions } from "@/lib/polls/questions";
import { questionLifecycle, type QuestionLifecycle } from "@/lib/polls/lock";
import { DEMOGRAPHIC_FIELDS } from "@/lib/polls/demographics";
import type {
  DemographicField,
  DemographicRequest,
  PollOption,
  PollQuestionStatus,
  PollQuestionType,
  PollResultVisibility,
  PollStatus,
  PollType,
} from "@/lib/polls/types";

export interface EditorPoll {
  id: string;
  title: string;
  description: string | null;
  status: PollStatus;
  poll_type: PollType;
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
  status: PollQuestionStatus;
  opens_at: string | null;
  closes_at: string | null;
}

const TYPE_LABEL = new Map(POLL_QUESTION_TYPES.map((t) => [t.type, t.label]));

// ---- date helpers ----------------------------------------------------------
function isoToLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function fmtWhen(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  return isNaN(d.getTime())
    ? ""
    : d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

const LIFECYCLE: Record<QuestionLifecycle, { label: string; cls: string }> = {
  open: { label: "● Collecting", cls: "text-green" },
  closed: { label: "■ Closed", cls: "text-cream/50" },
  draft: { label: "○ Draft", cls: "text-cream/40" },
  scheduled: { label: "◷ Scheduled", cls: "text-cyan" },
  ended: { label: "■ Window ended", cls: "text-cream/50" },
};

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

// ---- Status (poll container) -----------------------------------------------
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
          <span className="label">Poll status</span>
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
              Close whole poll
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
          ? "Live — the link works and every question marked Collecting is taking answers. Open and close each question below on its own schedule."
          : poll.status === "draft"
            ? "Draft — nothing is answerable yet. Add your questions, then open the poll."
            : poll.status === "closed"
              ? "Closed — no question is collecting. Results are still available. Reopen to resume."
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

  const typeMeta = pollTypeMeta(poll.poll_type);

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

        <div className="block sm:col-span-2">
          <span className="label">Type</span>
          <p className="mt-1 text-sm text-cream/70">
            {typeMeta.emoji} {typeMeta.label} <span className="text-cream/40">· {typeMeta.hint}</span>
          </p>
        </div>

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
  const [busyId, setBusyId] = useState<string | null>(null);

  async function move(idx: number, dir: -1 | 1) {
    const next = [...questions];
    const j = idx + dir;
    if (j < 0 || j >= next.length) return;
    [next[idx], next[j]] = [next[j], next[idx]];
    await reorderQuestions(pollId, next.map((q) => q.id));
    onChange();
  }

  async function toggleStatus(q: EditorQuestion) {
    setBusyId(q.id);
    await setQuestionStatus(q.id, q.status === "open" ? "closed" : "open");
    setBusyId(null);
    onChange();
  }

  return (
    <section>
      <div className="flex items-center justify-between">
        <h2 className="font-display text-lg font-bold">Questions</h2>
        <span className="text-sm text-cream/50">{questions.length}</span>
      </div>
      <p className="mt-1 text-xs text-cream/50">
        A poll is a living container — add questions over time. Each one opens and closes on its own schedule, so you can
        close one question and add another a week later.
      </p>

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
            <div key={q.id} className="card p-4">
              <div className="flex items-start justify-between gap-3">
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

              {/* Per-question lifecycle row */}
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-white/5 pt-3 text-xs">
                <QuestionBadge q={q} />
                {q.opens_at && questionLifecycle(q) === "scheduled" && (
                  <span className="text-cream/50">opens {fmtWhen(q.opens_at)}</span>
                )}
                {q.closes_at && (
                  <span className="text-cream/50">
                    {questionLifecycle(q) === "ended" ? "closed" : "auto-closes"} {fmtWhen(q.closes_at)}
                  </span>
                )}
                <button
                  disabled={busyId === q.id}
                  onClick={() => toggleStatus(q)}
                  className="btn btn-ghost ml-auto px-3 py-1 text-xs"
                >
                  {q.status === "open" ? "Close responses" : "Open responses"}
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

function QuestionBadge({ q }: { q: EditorQuestion }) {
  const life = questionLifecycle(q);
  const meta = LIFECYCLE[life];
  return <span className={`font-semibold ${meta.cls}`}>{meta.label}</span>;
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
  const [status, setStatus] = useState<PollQuestionStatus>(initial.status);
  const [closesAt, setClosesAt] = useState<string>(isoToLocalInput(initial.closes_at));
  const [opensAt, setOpensAt] = useState<string>(isoToLocalInput(initial.opens_at));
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
      status,
      opens_at: opensAt || null,
      closes_at: closesAt || null,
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

      <div className="grid gap-3 border-t border-white/5 pt-3 sm:grid-cols-3">
        <label className="block">
          <span className="label">Status</span>
          <select className="input mt-1" value={status} onChange={(e) => setStatus(e.target.value as PollQuestionStatus)}>
            <option value="open">Collecting</option>
            <option value="draft">Draft (hidden)</option>
            <option value="closed">Closed</option>
          </select>
        </label>
        <label className="block">
          <span className="label">Open at <span className="text-cream/40">(optional)</span></span>
          <input type="datetime-local" className="input mt-1" value={opensAt} onChange={(e) => setOpensAt(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">Auto-close at <span className="text-cream/40">(optional)</span></span>
          <input type="datetime-local" className="input mt-1" value={closesAt} onChange={(e) => setClosesAt(e.target.value)} />
        </label>
      </div>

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
  const [closesAt, setClosesAt] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const hasOptions = questionHasOptions(type);

  function reset() {
    setPrompt("");
    setType("single_select");
    setOptions([{ key: "", label: "" }, { key: "", label: "" }]);
    setClosesAt("");
    setErr(null);
  }

  async function add() {
    setBusy(true);
    setErr(null);
    const res = await addQuestion(pollId, {
      prompt,
      type,
      options: hasOptions ? options.filter((o) => o.label.trim()) : undefined,
      status: "open",
      closes_at: closesAt || null,
    });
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
      <label className="block">
        <span className="label">Auto-close at <span className="text-cream/40">(optional — leave blank to close it yourself)</span></span>
        <input type="datetime-local" className="input mt-1" value={closesAt} onChange={(e) => setClosesAt(e.target.value)} />
      </label>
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
    await addQuestion(pollId, { prompt: s.prompt, type: s.type, options: s.options?.map((label) => ({ label })), status: "open" });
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
