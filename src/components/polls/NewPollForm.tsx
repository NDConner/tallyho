"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createPoll } from "@/app/dashboard/polls/actions";

export function NewPollForm() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function go() {
    setBusy(true);
    setErr(null);
    const r = await createPoll({ title, description: desc });
    if (r.ok) {
      router.push(`/dashboard/polls/${r.pollId}`);
    } else {
      setErr(r.error);
      setBusy(false);
    }
  }

  return (
    <div className="card max-w-xl space-y-3 p-6">
      <label className="block">
        <span className="label">Title</span>
        <input
          className="input mt-1"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={200}
          placeholder="e.g. Which new flavor should we launch?"
        />
      </label>
      <label className="block">
        <span className="label">
          Description <span className="text-cream/40">(optional)</span>
        </span>
        <textarea
          className="input mt-1 min-h-20"
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
          maxLength={1000}
          placeholder="A sentence of context for whoever answers."
        />
      </label>
      {err && <p className="text-sm text-magenta">{err}</p>}
      <button onClick={go} disabled={busy || !title.trim()} className="btn btn-primary">
        {busy ? "Creating…" : "Create poll →"}
      </button>
    </div>
  );
}
