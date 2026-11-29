"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  generateTriviaPool,
  addPoolQuestion,
  updateTrivia,
  deleteTrivia,
} from "@/app/dashboard/g/[id]/actions";

interface Q {
  id: string;
  category: string;
  prompt: string;
  correct_answer: string;
  accepted_variants: string[];
}

const DIFF_LABELS = ["", "Very easy", "Easy", "Medium", "Hard", "Very hard"];

export function TriviaPoolManager({
  groupId,
  questions,
  categories,
}: {
  groupId: string;
  questions: Q[];
  categories: string[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [revealed, setRevealed] = useState(false);
  const [difficulty, setDifficulty] = useState(3);
  const [guidance, setGuidance] = useState("");
  const [note, setNote] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftPrompt, setDraftPrompt] = useState("");
  const [draftAnswer, setDraftAnswer] = useState("");
  const [adding, setAdding] = useState(false);
  const [newCat, setNewCat] = useState(categories[0] ?? "");
  const [newPrompt, setNewPrompt] = useState("");
  const [newAnswer, setNewAnswer] = useState("");

  // Group by category (topic field holds the category for trivia-only).
  const byCat = new Map<string, Q[]>();
  for (const q of questions) {
    const arr = byCat.get(q.category) ?? [];
    arr.push(q);
    byCat.set(q.category, arr);
  }

  function run(targetDifficulty: number) {
    const d = Math.max(1, Math.min(5, targetDifficulty));
    setDifficulty(d);
    setNote(null);
    start(async () => {
      const res = await generateTriviaPool({ groupId, difficulty: d, guidance });
      if (!res.ok) {
        setNote(res.error ?? "Couldn't generate.");
        return;
      }
      if ((res.added ?? 0) === 0) {
        setNote("No curated questions matched these categories — add an API key for AI, or add questions below.");
      } else if (!res.usedAI && (d !== 3 || guidance.trim())) {
        setNote("Used the built-in question set. To apply difficulty + your comment, set ANTHROPIC_API_KEY on the server.");
      } else if (res.usedAI) {
        setNote(`✨ AI wrote ${res.added} questions at “${DIFF_LABELS[d]}” difficulty.`);
      }
      router.refresh();
    });
  }
  function saveEdit(q: Q) {
    const prompt = draftPrompt.trim();
    const answer = draftAnswer.trim();
    setEditingId(null);
    if (!prompt || !answer) return;
    start(async () => {
      await updateTrivia({ groupId, questionId: q.id, topic: q.category, prompt, correctAnswer: answer, variants: q.accepted_variants });
      router.refresh();
    });
  }
  function remove(id: string) {
    start(async () => {
      await deleteTrivia({ groupId, questionId: id });
      router.refresh();
    });
  }
  function addQ() {
    const prompt = newPrompt.trim();
    const answer = newAnswer.trim();
    if (!prompt || !answer) return;
    start(async () => {
      await addPoolQuestion({ groupId, category: newCat || categories[0] || "Trivia", prompt, correctAnswer: answer, variants: [] });
      setNewPrompt("");
      setNewAnswer("");
      setAdding(false);
      router.refresh();
    });
  }

  return (
    <div>
      {/* AI generation controls */}
      <div className="rounded-xl border border-white/10 bg-white/5 p-3">
        <label className="label">Tell the AI what to adjust (optional)</label>
        <textarea
          value={guidance}
          onChange={(e) => setGuidance(e.target.value)}
          maxLength={500}
          placeholder="e.g. For Bible, don't make it all about Jesus — include Old Testament. Keep them family-friendly."
          className="input mt-1 min-h-[52px] resize-y text-sm"
        />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button onClick={() => run(difficulty)} disabled={pending || categories.length === 0} className="btn btn-secondary text-sm">
            {pending ? "Generating…" : questions.length ? "⚡ Regenerate" : "⚡ Generate questions"}
          </button>
          <button onClick={() => run(difficulty + 1)} disabled={pending || difficulty >= 5} className="btn btn-ghost text-sm" title="Regenerate a notch harder">
            🔥 Harder
          </button>
          <button onClick={() => run(difficulty - 1)} disabled={pending || difficulty <= 1} className="btn btn-ghost text-sm" title="Regenerate a notch easier">
            🧊 Easier
          </button>
          <span className="text-xs text-cream/50">Difficulty: {DIFF_LABELS[difficulty]}</span>
        </div>
        {note && <p className="mt-2 text-xs text-cream/60">{note}</p>}
      </div>

      {/* bank header */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-cream/60">{questions.length} questions in the bank</span>
        <div className="flex flex-wrap gap-2">
          {questions.length > 0 && (
            <button onClick={() => setRevealed((r) => !r)} className="btn btn-ghost text-sm">
              {revealed ? "🙈 Hide answers" : "👁 Reveal answers"}
            </button>
          )}
          <button onClick={() => setAdding((a) => !a)} className="btn btn-ghost text-sm">
            ＋ Add question
          </button>
        </div>
      </div>

      {adding && (
        <div className="mt-3 space-y-2 rounded-xl border border-magenta/30 p-3">
          <select value={newCat} onChange={(e) => setNewCat(e.target.value)} className="input w-auto text-sm">
            {categories.length === 0 && <option value="">(add a category first)</option>}
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <textarea value={newPrompt} onChange={(e) => setNewPrompt(e.target.value)} placeholder="Question…" maxLength={240} className="input min-h-[56px] resize-y text-sm" />
          <input value={newAnswer} onChange={(e) => setNewAnswer(e.target.value)} placeholder="Correct answer" maxLength={120} className="input text-sm" />
          <div className="flex justify-end gap-2">
            <button onClick={() => setAdding(false)} className="btn btn-ghost text-sm">
              Cancel
            </button>
            <button onClick={addQ} disabled={pending || !newPrompt.trim() || !newAnswer.trim()} className="btn btn-primary text-sm">
              Add
            </button>
          </div>
        </div>
      )}

      {questions.length === 0 ? (
        <p className="mt-4 rounded-xl bg-white/5 p-4 text-sm text-cream/55">
          No questions yet. Add a comment above if you like, then hit{" "}
          <span className="font-semibold text-cream">Generate questions</span> — review them (answers
          stay hidden until you Reveal), nudge the difficulty, or add your own. They&apos;re randomized
          when you host.
        </p>
      ) : (
        <div className="mt-4 space-y-4">
          {[...byCat.entries()].map(([cat, qs]) => (
            <div key={cat}>
              <h3 className="font-display text-sm font-bold text-cream/80">
                {cat} <span className="text-cream/40">· {qs.length}</span>
              </h3>
              <ul className="mt-2 space-y-2">
                {qs.map((q) =>
                  editingId === q.id ? (
                    <li key={q.id} className="space-y-2 rounded-xl border border-magenta/30 p-3">
                      <textarea value={draftPrompt} onChange={(e) => setDraftPrompt(e.target.value)} maxLength={240} className="input min-h-[56px] resize-y text-sm" />
                      <input value={draftAnswer} onChange={(e) => setDraftAnswer(e.target.value)} maxLength={120} className="input text-sm" />
                      <div className="flex justify-end gap-2">
                        <button onClick={() => setEditingId(null)} className="btn btn-ghost text-xs">
                          Cancel
                        </button>
                        <button onClick={() => saveEdit(q)} disabled={pending} className="btn btn-primary text-xs">
                          Save
                        </button>
                      </div>
                    </li>
                  ) : (
                    <li key={q.id} className="flex items-start justify-between gap-3 rounded-xl bg-white/5 px-3 py-2">
                      <div className="min-w-0">
                        <div className="text-sm text-cream/90">{q.prompt}</div>
                        <div className="mt-0.5 text-xs">
                          {revealed ? (
                            <span className="text-green">✓ {q.correct_answer}</span>
                          ) : (
                            <span className="text-cream/35">answer hidden</span>
                          )}
                        </div>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <button
                          onClick={() => {
                            setEditingId(q.id);
                            setDraftPrompt(q.prompt);
                            setDraftAnswer(q.correct_answer);
                          }}
                          className="px-1.5 text-sm text-cream/45 hover:text-cyan"
                          title="Edit"
                        >
                          ✏️
                        </button>
                        <button onClick={() => remove(q.id)} disabled={pending} className="px-1.5 text-sm text-cream/45 hover:text-magenta" title="Delete">
                          🗑️
                        </button>
                      </div>
                    </li>
                  ),
                )}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
