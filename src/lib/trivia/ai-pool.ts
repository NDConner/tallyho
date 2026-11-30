import "server-only";
import { generateJSON, hasAI } from "@/lib/ai/anthropic";
import { difficultyPhrase } from "@/lib/trivia/difficulty";

export interface PoolQ {
  category: string;
  prompt: string;
  answer: string;
  variants: string[];
}

/**
 * Generate trivia questions per category with the AI, honoring a difficulty
 * level (1-10) and each category's own guidance comment (e.g. Bible → "include
 * Old Testament"). Returns null when there's no API key or the model fails, so
 * the caller falls back to the curated pool. Categories run in parallel;
 * prompts are de-duped.
 */
export async function aiPoolQuestions(
  items: { name: string; guidance: string }[],
  perCategory: number,
  difficulty: number,
): Promise<PoolQ[] | null> {
  if (!hasAI() || !items.length) return null;
  const level = difficultyPhrase(difficulty);

  const results = await Promise.all(
    items.map((it) =>
      generateJSON<{ questions: { prompt: string; answer: string; variants?: string[] }[] }>({
        system:
          "You write accurate trivia questions, each with exactly one clear correct answer and a few accepted answer variants. Return JSON only.",
        prompt: `Write ${perCategory} ${level} trivia questions about "${it.name}".
${it.guidance?.trim() ? `Follow this guidance from the host: ${it.guidance.trim()}\n` : ""}Rules: every question must be factually correct and unambiguous with one clear answer; vary the sub-topics so they don't all cover the same thing; no near-duplicates and no gimmes.
Return JSON only: {"questions":[{"prompt":"...","answer":"...","variants":["alt1","alt2"]}]}`,
        maxTokens: 1900,
        temperature: 0.85,
      }).then((ai) => ({ cat: it.name, ai })),
    ),
  );

  const out: PoolQ[] = [];
  const seen = new Set<string>();
  for (const { cat, ai } of results) {
    let taken = 0;
    for (const q of ai?.questions ?? []) {
      if (taken >= perCategory) break;
      if (!q?.prompt || !q?.answer) continue;
      const prompt = String(q.prompt).trim().slice(0, 240);
      const key = prompt.toLowerCase();
      if (!prompt || seen.has(key)) continue;
      seen.add(key);
      out.push({
        category: cat,
        prompt,
        answer: String(q.answer).trim().slice(0, 120),
        variants: Array.isArray(q.variants)
          ? q.variants.map((v) => String(v).trim()).filter(Boolean).slice(0, 6)
          : [],
      });
      taken++;
    }
  }
  return out.length ? out : null;
}
