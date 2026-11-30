"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  generateTriviaPool,
  addPoolQuestion,
  updateTrivia,
  deleteTrivia,
} from "@/app/dashboard/g/[id]/actions";
import { difficultyTier, DIFFICULTY_MIN, DIFFICULTY_MAX, DIFFICULTY_DEFAULT } from "@/lib/trivia/difficulty";

interface Q {
  id: string;
  category: string;
  prompt: string;
  correct_answer: string;
  accepted_variants: string[];
}

interface Cat {
  name: string;
  guidance: string;
}

export function TriviaPoolManager({
  groupId,
  questions,
  categories,
}: {
  groupId: string;
  questions: Q[];
  categories: Cat[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [revealed, setRevealed] = useState(false);
  const [difficulty, setDifficulty] = useState(DIFFICULTY_DEFAULT);
  const [guidanceByCat, setGuidanceByCat] = useState<Record<string, string>>({});
  const [showGuide, setShowGuide] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftPrompt, setDraftPrompt] = useState("");
  const [draftAnswer, setDraftAnswer] = useState("");
  const [adding, setAdding] = useState(false);
  const [newCat, setNewCat] = useState(categories[0]?.name ?? "");
  const [newPrompt, setNewPrompt] = useState("");
  const [newAnswer, setNewAnswer] = useState("");

  const catNames = categories.map((c) => c.name);
  const guidanceFor = (c: Cat) => guidanceByCat[c.name] ?? c.guidance;

  // Group by category (topic field holds the category for trivia-only).
  const byCat = new Map<string, Q[]>();
  for (const q of questions) {
    const arr = byCat.get(q.category) ?? [];
    arr.push(q);
    byCat.set(q.category, arr);
  }

  function generate() {
    setNote(null);
    const guidance = Object.fromEntries(categories.map((c) => [c.name, guidanceFor(c)]));
    start(async () => {
      const res = await generateTriviaPool({ groupId, difficulty, guidanceByCategory: guidance });
      if (!res.ok) {
        setNote(res.error ?? "Couldn't generate.");
        return;
      }
      if ((res.added ?? 0) === 0) {
        setNote("No curated questions matched these categories — add an API key for AI, or add questions below.");
      } else if (!res.usedAI) {
        setNote("Used the built-in question set (no AI key on the server), so difficulty + comments weren't applied.");
      } else {
        setNote(`✨ AI wrote ${res.added} questions at “${difficultyTier(difficulty)}” difficulty.`);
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
      await addPoolQuestion({ groupId, category: newCat || catNames[0] || "Trivia", prompt, correctAnswer: answer, variants: [] });
      setNewPrompt("");
      setNewAnswer("");
      setAdding(false);
      router.refresh();
    });
  }

  return (
    <div>
      {/* generation controls */}
      <div className="rounded-xl border border-white/10 bg-white/5 p-3">
        {/* difficulty bar */}
        <div className="flex items-center justify-between">
          <span className="label">Difficulty</span>
          <span className="text-xs font-semibold text-cream">
            {difficultyTier(difficulty)} <span className="text-cream/45">· {difficulty}/{DIFFICULTY_MAX}</span>
          </span>
        </div>
        <input
          type="range"
          min={DIFFICULTY_MIN}
          max={DIFFICULTY_MAX}
          step={1}
          value={difficulty}
          onChange={(e) => setDifficulty(Number(e.target.value))}
          className="mt-1.5 w-full accent-magenta"
        />
        <div className="flex justify-between text-[0.65rem] text-cream/40">
          <span>Very easy</span>
          <span>Very hard</span>
        </div>

        {/* per-category guidance */}
        {categories.length > 0 && (
          <div className="mt-3">
            <button
              type="button"
              onClick={() => setShowGuide((s) => !s)}
              className="text-xs font-semibold text-cyan hover:text-cream"
            >
              {showGuide ? "▾ Hide per-category guidance" : "▸ Guide the AI per category"}
            </button>
            {showGuide && (
              <div className="mt-2 space-y-2">
                {categories.map((c) => (
                  <div key={c.name}>
                    <label className="text-xs font-semibold text-cream/70">{c.name}</label>
                    <textarea
                      value={guidanceFor(c)}
                      onChange={(e) => setGuidanceByCat((g) => ({ ...g, [c.name]: e.target.value }))}
                      maxLength={500}
                      className="input mt-1 min-h-[48px] resize-y text-sm"
                    />
                  </div>
                ))}
                <p className="text-[0.7rem] text-cream/40">
                  These steer the AI — e.g. Bible comes pre-set to include the Old Testament. Edit freely.
                </p>
              </div>
            )}
          </div>
        )}

        <div className="mt-3">
          <button onClick={generate} disabled={pending || categories.length === 0} className="btn btn-secondary text-sm">
            {pending ? "Generating…" : questions.length ? "⚡ Regenerate questions" : "⚡ Generate questions"}
          </button>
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
            {catNames.length === 0 && <option value="">(add a category first)</option>}
            {catNames.map((c) => (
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
          No questions yet. Set the difficulty, tweak the per-category guidance if you like, then hit{" "}
          <span className="font-semibold text-cream">Generate questions</span>. Review them (answers
          stay hidden until you Reveal), regenerate to taste, or add your own.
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
