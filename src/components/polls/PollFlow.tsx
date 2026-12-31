"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { ResultsExperience } from "./results/ResultsExperience";
import type { PollPublicSummary } from "@/lib/polls/analytics-types";
import type { DemographicRequest, PollOption, PollQuestionType } from "@/lib/polls/types";
import { POLL_AGE_RANGES, POLL_GENDERS } from "@/lib/polls/demographics";

interface ClientQuestion {
  id: string;
  prompt: string;
  type: PollQuestionType;
  options: PollOption[] | null;
  required: boolean;
  position: number;
}
interface ClientPoll {
  id: string;
  title: string;
  description: string | null;
  slug: string;
  open: boolean;
  anyOpen: boolean;
  closedReason: string;
  resultVisibility: string;
  requireAccount: boolean;
  collectDemographics: DemographicRequest[];
  settings: Record<string, unknown>;
}
interface AnswerState {
  key?: string;
  keys?: string[];
  value?: number;
  text?: string;
  status?: "saved" | "saving" | "error";
}
type Demo = { age_range?: string; gender?: string; location?: string };
type Phase = "loading" | "closed" | "answering" | "done";

async function api(path: string, body: unknown) {
  try {
    const r = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return await r.json();
  } catch {
    return { ok: false, error: "Network error." };
  }
}

const CLOSED_COPY: Record<string, string> = {
  draft: "This poll isn't open yet.",
  closed: "This poll has closed. Thanks for stopping by!",
  archived: "This poll is no longer available.",
  scheduled: "This poll hasn't opened yet — check back soon.",
  ended: "This poll has closed. Thanks for stopping by!",
};

function isAnswered(q: ClientQuestion, a: AnswerState | undefined): boolean {
  if (!a) return false;
  switch (q.type) {
    case "single_select":
    case "likelihood":
      return Boolean(a.key);
    case "multi_select":
    case "ranking":
      return Boolean(a.keys && a.keys.length);
    case "rating":
    case "nps":
      return typeof a.value === "number";
    case "open_text":
      return Boolean(a.text && a.text.trim());
    default:
      return false;
  }
}

function toInput(q: ClientQuestion, a: AnswerState) {
  switch (q.type) {
    case "single_select":
    case "likelihood":
      return { key: a.key };
    case "multi_select":
    case "ranking":
      return { keys: a.keys ?? [] };
    case "rating":
    case "nps":
      return { value: a.value };
    case "open_text":
      return { text: a.text ?? "" };
    default:
      return {};
  }
}

export function PollFlow({ slug, source, baseUrl }: { slug: string; source: string; baseUrl: string }) {
  const [phase, setPhase] = useState<Phase>("loading");
  const [poll, setPoll] = useState<ClientPoll | null>(null);
  const [questions, setQuestions] = useState<ClientQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, AnswerState>>({});
  const [demo, setDemo] = useState<Demo>({});
  const [summary, setSummary] = useState<PollPublicSummary | null>(null);
  const [claimed, setClaimed] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [showMissing, setShowMissing] = useState(false);
  const textTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const r = await api("/api/poll/lookup", { slug });
      if (cancelled) return;
      if (!r.ok) {
        setErr(r.error ?? "We couldn't find that poll.");
        setPhase("closed");
        return;
      }
      setPoll(r.poll);
      setQuestions(r.questions ?? []);
      if (!r.poll.open) {
        setErr(CLOSED_COPY[r.poll.closedReason] ?? "This poll is closed.");
        setPhase("closed");
        return;
      }
      if (!r.poll.anyOpen) {
        // The container is open but has no question accepting answers right now.
        setErr("No open questions right now — check back soon!");
        setPhase("closed");
        return;
      }
      const s = await api("/api/poll/start", { slug, source });
      if (!cancelled && s.ok) {
        hydrate(s.answers ?? [], r.questions ?? []);
        if (s.demographics) {
          setDemo({
            age_range: s.demographics.age_range ?? undefined,
            gender: s.demographics.gender ?? undefined,
            location: s.demographics.location ?? undefined,
          });
        }
        setClaimed(Boolean(s.claimed));
      }
      if (!cancelled) setPhase("answering");
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  function hydrate(prior: { question_id: string; raw_answer: string | null; value_bucket: string | null; option_keys: string[] | null }[], qs: ClientQuestion[]) {
    const byId = new Map(qs.map((q) => [q.id, q]));
    const next: Record<string, AnswerState> = {};
    for (const p of prior) {
      const q = byId.get(p.question_id);
      if (!q) continue;
      if (q.type === "single_select" || q.type === "likelihood") next[q.id] = { key: p.value_bucket ?? p.option_keys?.[0] ?? undefined, status: "saved" };
      else if (q.type === "multi_select" || q.type === "ranking") next[q.id] = { keys: p.option_keys ?? [], status: "saved" };
      else if (q.type === "rating") next[q.id] = { value: Number(p.value_bucket), status: "saved" };
      else if (q.type === "nps") next[q.id] = { value: Number(p.raw_answer), status: "saved" };
      else if (q.type === "open_text") next[q.id] = { text: p.raw_answer ?? "", status: "saved" };
    }
    setAnswers(next);
  }

  async function save(q: ClientQuestion, partial: AnswerState) {
    const merged: AnswerState = { ...answers[q.id], ...partial, status: "saving" };
    setAnswers((prev) => ({ ...prev, [q.id]: merged }));
    const res = await api("/api/poll/answer", { slug, questionId: q.id, answer: toInput(q, merged) });
    setAnswers((prev) => ({ ...prev, [q.id]: { ...prev[q.id], status: res.ok ? "saved" : "error" } }));
  }

  function onText(q: ClientQuestion, text: string) {
    setAnswers((prev) => ({ ...prev, [q.id]: { ...prev[q.id], text, status: "saving" } }));
    clearTimeout(textTimers.current[q.id]);
    textTimers.current[q.id] = setTimeout(() => {
      if (text.trim()) save(q, { text });
      else setAnswers((prev) => ({ ...prev, [q.id]: { ...prev[q.id], status: undefined } }));
    }, 700);
  }

  async function finish() {
    const missing = questions.filter((q) => q.required && !isAnswered(q, answers[q.id]));
    if (missing.length) {
      setShowMissing(true);
      const el = document.getElementById(`q-${missing[0].id}`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setFinishing(true);
    if (poll?.collectDemographics.length && (demo.age_range || demo.gender || demo.location)) {
      await api("/api/poll/demographics", { slug, demographics: demo });
    }
    const res = await api("/api/poll/complete", { slug });
    setFinishing(false);
    if (res.ok) {
      setSummary(res.summary ?? null);
      setPhase("done");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      setErr(res.error ?? "Could not submit — try again.");
    }
  }

  if (phase === "loading") {
    return <div className="py-20 text-center text-cream/50">Loading poll…</div>;
  }

  if (phase === "closed") {
    return (
      <div className="card mx-auto mt-10 max-w-md p-8 text-center">
        <div className="text-4xl">📊</div>
        <h1 className="mt-3 font-display text-2xl font-bold">{poll?.title ?? "Poll"}</h1>
        <p className="mt-2 text-sm text-cream/60">{err ?? "This poll is closed."}</p>
        <Link href="/" className="btn btn-ghost mt-6">
          Explore Tallyho →
        </Link>
      </div>
    );
  }

  if (phase === "done") {
    return (
      <div className="mx-auto max-w-xl py-6">
        <div className="card p-6 text-center">
          <div className="text-4xl">🎉</div>
          <h1 className="mt-2 font-display text-2xl font-black">Thanks — you&apos;re in!</h1>
          <p className="mt-1 text-sm text-cream/60">Your response was saved.</p>
        </div>
        {summary ? (
          <div className="mt-6">
            <h2 className="mb-3 font-display text-lg font-bold">How everyone answered</h2>
            <ResultsExperience summary={summary} />
          </div>
        ) : (
          <p className="mt-6 text-center text-sm text-cream/50">The creator will share results.</p>
        )}
        <div className="mt-6">
          {!claimed && <AccountCta slug={slug} onClaimed={() => setClaimed(true)} />}
        </div>
        <div className="mt-6 text-center">
          <Link href="/" className="btn btn-ghost">
            Explore Tallyho & play a game →
          </Link>
        </div>
      </div>
    );
  }

  // answering
  return (
    <div className="mx-auto max-w-xl py-6">
      <header className="mb-5">
        <h1 className="font-display text-3xl font-black">{poll?.title}</h1>
        {poll?.description && <p className="mt-1 text-sm text-cream/70">{poll.description}</p>}
        <p className="mt-2 text-xs text-cream/40">Takes a few seconds · no account needed</p>
      </header>

      <div className="space-y-4">
        {questions.map((q, i) => {
          const a = answers[q.id];
          const missing = showMissing && q.required && !isAnswered(q, a);
          return (
            <section
              key={q.id}
              id={`q-${q.id}`}
              className={`card p-5 ${missing ? "ring-1 ring-magenta" : ""}`}
            >
              <div className="flex items-start justify-between gap-2">
                <h2 className="font-semibold">
                  <span className="mr-1.5 text-cream/40">{i + 1}.</span>
                  {q.prompt}
                  {q.required && <span className="ml-1 text-magenta">*</span>}
                </h2>
                <StatusDot status={a?.status} />
              </div>
              <div className="mt-3">
                <QuestionInput q={q} a={a} onSave={save} onText={onText} />
              </div>
              {missing && <p className="mt-2 text-xs text-magenta">This one&apos;s required.</p>}
            </section>
          );
        })}

        {poll && poll.collectDemographics.length > 0 && (
          <DemographicsCard fields={poll.collectDemographics} demo={demo} setDemo={setDemo} />
        )}
      </div>

      {err && <p className="mt-4 text-center text-sm text-magenta">{err}</p>}

      <div className="sticky bottom-0 mt-6 bg-gradient-to-t from-ink via-ink/95 to-transparent pb-3 pt-4">
        <button onClick={finish} disabled={finishing} className="btn btn-primary w-full text-base">
          {finishing ? "Submitting…" : "Submit answers →"}
        </button>
        <p className="mt-2 text-center text-[11px] leading-snug text-cream/40">
          By submitting, you agree your responses may be used for this poll&apos;s results and analytics.
        </p>
      </div>
    </div>
  );
}

function StatusDot({ status }: { status?: "saved" | "saving" | "error" }) {
  if (status === "saving") return <span className="shrink-0 text-xs text-cream/40">saving…</span>;
  if (status === "saved") return <span className="shrink-0 text-xs text-green">saved ✓</span>;
  if (status === "error") return <span className="shrink-0 text-xs text-magenta">retry</span>;
  return null;
}

function QuestionInput({
  q,
  a,
  onSave,
  onText,
}: {
  q: ClientQuestion;
  a: AnswerState | undefined;
  onSave: (q: ClientQuestion, partial: AnswerState) => void;
  onText: (q: ClientQuestion, text: string) => void;
}) {
  const opts = q.options ?? [];

  if (q.type === "single_select" || q.type === "likelihood") {
    return (
      <div className="grid gap-2">
        {opts.map((o) => {
          const sel = a?.key === o.key;
          return (
            <button
              key={o.key}
              onClick={() => onSave(q, { key: o.key })}
              className={`w-full rounded-xl border px-4 py-3 text-left text-sm transition ${
                sel ? "border-magenta bg-magenta/10 text-cream" : "border-white/15 text-cream/80 hover:border-white/30"
              }`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    );
  }

  if (q.type === "multi_select") {
    const keys = a?.keys ?? [];
    const toggle = (k: string) => {
      const next = keys.includes(k) ? keys.filter((x) => x !== k) : [...keys, k];
      onSave(q, { keys: next });
    };
    return (
      <div className="grid gap-2">
        {opts.map((o) => {
          const sel = keys.includes(o.key);
          return (
            <button
              key={o.key}
              onClick={() => toggle(o.key)}
              className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm transition ${
                sel ? "border-cyan bg-cyan/10 text-cream" : "border-white/15 text-cream/80 hover:border-white/30"
              }`}
            >
              <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${sel ? "border-cyan bg-cyan text-ink" : "border-white/30"}`}>
                {sel ? "✓" : ""}
              </span>
              {o.label}
            </button>
          );
        })}
      </div>
    );
  }

  if (q.type === "ranking") {
    const keys = a?.keys ?? [];
    const toggle = (k: string) => {
      const next = keys.includes(k) ? keys.filter((x) => x !== k) : [...keys, k];
      onSave(q, { keys: next });
    };
    return (
      <div>
        <p className="mb-2 text-xs text-cream/50">Tap in order of preference.</p>
        <div className="grid gap-2">
          {opts.map((o) => {
            const rank = keys.indexOf(o.key);
            const sel = rank >= 0;
            return (
              <button
                key={o.key}
                onClick={() => toggle(o.key)}
                className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm transition ${
                  sel ? "border-gold bg-gold/10 text-cream" : "border-white/15 text-cream/80 hover:border-white/30"
                }`}
              >
                <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${sel ? "border-gold bg-gold text-ink" : "border-white/30 text-cream/40"}`}>
                  {sel ? rank + 1 : ""}
                </span>
                {o.label}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  if (q.type === "rating") {
    const v = a?.value ?? 0;
    return (
      <div className="flex gap-1.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            onClick={() => onSave(q, { value: n })}
            aria-label={`${n} star${n > 1 ? "s" : ""}`}
            className={`text-3xl transition ${n <= v ? "text-gold" : "text-white/20 hover:text-white/40"}`}
          >
            ★
          </button>
        ))}
      </div>
    );
  }

  if (q.type === "nps") {
    const v = a?.value;
    return (
      <div className="flex flex-wrap gap-1.5">
        {Array.from({ length: 11 }, (_, n) => (
          <button
            key={n}
            onClick={() => onSave(q, { value: n })}
            className={`h-9 w-9 rounded-lg border text-sm font-semibold transition ${
              v === n ? "border-magenta bg-magenta/15 text-cream" : "border-white/15 text-cream/70 hover:border-white/30"
            }`}
          >
            {n}
          </button>
        ))}
        <div className="mt-1 flex w-full justify-between text-[11px] text-cream/40">
          <span>Not likely</span>
          <span>Very likely</span>
        </div>
      </div>
    );
  }

  // open_text
  return (
    <textarea
      className="input min-h-20 w-full"
      value={a?.text ?? ""}
      onChange={(e) => onText(q, e.target.value)}
      maxLength={2000}
      placeholder="Type your answer…"
    />
  );
}

function DemographicsCard({
  fields,
  demo,
  setDemo,
}: {
  fields: DemographicRequest[];
  demo: Demo;
  setDemo: (d: Demo) => void;
}) {
  const wants = new Set(fields.map((f) => f.field));
  return (
    <section className="card border-dashed p-5">
      <h2 className="font-semibold">A little about you <span className="text-xs font-normal text-cream/40">(optional)</span></h2>
      <p className="mt-1 text-xs text-cream/50">
        Helps the creator understand who responded. Never shown next to your name.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {wants.has("age_range") && (
          <label className="block">
            <span className="label">Age range</span>
            <select className="input mt-1" value={demo.age_range ?? ""} onChange={(e) => setDemo({ ...demo, age_range: e.target.value })}>
              <option value="">Prefer not to say</option>
              {POLL_AGE_RANGES.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </label>
        )}
        {wants.has("gender") && (
          <label className="block">
            <span className="label">Gender</span>
            <select className="input mt-1" value={demo.gender ?? ""} onChange={(e) => setDemo({ ...demo, gender: e.target.value })}>
              <option value="">Prefer not to say</option>
              {POLL_GENDERS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </label>
        )}
        {wants.has("location") && (
          <label className="block sm:col-span-2">
            <span className="label">Location</span>
            <input
              className="input mt-1"
              value={demo.location ?? ""}
              onChange={(e) => setDemo({ ...demo, location: e.target.value })}
              maxLength={80}
              placeholder="City, State / Country"
            />
          </label>
        )}
      </div>
    </section>
  );
}

function AccountCta({ slug, onClaimed }: { slug: string; onClaimed: () => void }) {
  const supabase = createSupabaseBrowserClient();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function go() {
    setBusy(true);
    setMsg(null);
    const em = email.trim().toLowerCase();
    if (!em || password.length < 6) {
      setMsg("Enter an email and a password of at least 6 characters.");
      setBusy(false);
      return;
    }
    await api("/api/poll/register", { slug, email: em, password });
    const { error } = await supabase.auth.signInWithPassword({ email: em, password });
    if (error) {
      setMsg("That email is taken with a different password. Try signing in.");
      setBusy(false);
      return;
    }
    const claim = await api("/api/poll/claim", { slug });
    setBusy(false);
    if (claim.ok) {
      setMsg("Saved to your account ✓");
      onClaimed();
    } else {
      setMsg(claim.error ?? "Could not link — try again.");
    }
  }

  if (!open) {
    return (
      <div className="card p-5 text-center">
        <p className="text-sm text-cream/75">Want to save this and see more polls & games?</p>
        <button onClick={() => setOpen(true)} className="btn btn-primary mt-3 text-sm">
          Create a free account
        </button>
      </div>
    );
  }
  return (
    <div className="card p-5">
      <h3 className="font-semibold">Create a free account</h3>
      <div className="mt-3 grid gap-2">
        <input className="input" type="email" placeholder="you@email.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input className="input" type="password" placeholder="Password (6+ characters)" value={password} onChange={(e) => setPassword(e.target.value)} />
        <button onClick={go} disabled={busy} className="btn btn-primary text-sm">
          {busy ? "Creating…" : "Create account & save"}
        </button>
        {msg && <p className="text-xs text-cream/70">{msg}</p>}
      </div>
    </div>
  );
}
