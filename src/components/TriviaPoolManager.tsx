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

  function generate() {
    start(async () => {
      await generateTriviaPool({ groupId });
      router.refresh();
    });
  }
  function saveEdit(q: Q) {
    const prompt = draftPrompt.trim();
    const answer = draftAnswer.trim();
    setEditingId(null);
    if (!prompt || !answer) return;
    start(async () => {
      await updateTrivia({
        groupId,
        questionId: q.id,
        topic: q.category,
        prompt,
        correctAnswer: answer,
        variants: q.accepted_variants,
      });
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
      await addPoolQuestion({
        groupId,
        category: newCat || categories[0] || "Trivia",
        prompt,
        correctAnswer: answer,
        variants: [],
      });
      setNewPrompt("");
      setNewAnswer("");
      setAdding(false);
      router.refresh();
    });
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-cream/60">{questions.length} questions in the bank</span>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={generate}
            disabled={pending || categories.length === 0}
            className="btn btn-secondary text-sm"
            title={categories.length === 0 ? "Add categories first" : "Fill the bank from your categories"}
          >
            ⚡ {questions.length ? "Regenerate" : "Generate"} from categories
          </button>
          <button onClick={() => setAdding((a) => !a)} className="btn btn-ghost text-sm">
            ＋ Add question
          </button>
        </div>
      </div>

      {adding && (
        <div className="mt-3 space-y-2 rounded-xl border border-magenta/30 p-3">
          <div className="flex flex-wrap gap-2">
            <select value={newCat} onChange={(e) => setNewCat(e.target.value)} className="input w-auto text-sm">
              {categories.length === 0 && <option value="">(add a category first)</option>}
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <textarea
            value={newPrompt}
            onChange={(e) => setNewPrompt(e.target.value)}
            placeholder="Question…"
            maxLength={240}
            className="input min-h-[56px] resize-y text-sm"
          />
          <input
            value={newAnswer}
            onChange={(e) => setNewAnswer(e.target.value)}
            placeholder="Correct answer"
            maxLength={120}
            className="input text-sm"
          />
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
          No questions yet. Hit <span className="font-semibold text-cream">Generate from categories</span> to
          fill the bank (Bible, Christmas Movies, and Christmas Songs come loaded), then edit, add, or
          remove any of them before you play.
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
                      <textarea
                        value={draftPrompt}
                        onChange={(e) => setDraftPrompt(e.target.value)}
                        maxLength={240}
                        className="input min-h-[56px] resize-y text-sm"
                      />
                      <input
                        value={draftAnswer}
                        onChange={(e) => setDraftAnswer(e.target.value)}
                        maxLength={120}
                        className="input text-sm"
                      />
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
                        <div className="mt-0.5 text-xs text-green">✓ {q.correct_answer}</div>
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
                        <button
                          onClick={() => remove(q.id)}
                          disabled={pending}
                          className="px-1.5 text-sm text-cream/45 hover:text-magenta"
                          title="Delete"
                        >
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
