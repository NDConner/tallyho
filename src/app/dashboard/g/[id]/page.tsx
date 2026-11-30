import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { CATEGORY_LABELS } from "@/lib/brand";
import { memberInvite, captainInvite, joinLink } from "@/lib/invites";
import { InviteCard } from "@/components/InviteCard";
import { CopyButton } from "@/components/CopyButton";
import { RosterEditor } from "@/components/RosterEditor";
import { GroupAdmin } from "@/components/GroupAdmin";
import { GameLengthControl } from "@/components/GameLengthControl";
import { GameSchedule } from "@/components/GameSchedule";
import {
  addMember,
  generateTriviaBank,
  reshuffleTeams,
  addGuest,
  removeMember,
  setAnswerLock,
  setRequireMemberLogin,
  unclaimMember,
  closeOutGame,
  reopenGroup,
} from "./actions";
import { startTriviaOnlyGame } from "@/app/play/actions";
import { DuplicateDialog } from "@/components/DuplicateDialog";
import { FeudSubjectEditor } from "@/components/FeudSubjectEditor";
import { GameFormatEditor } from "@/components/GameFormatEditor";
import { TriviaCategoryPicker } from "@/components/TriviaCategoryPicker";
import { TriviaPoolManager } from "@/components/TriviaPoolManager";
import { KnownPlayerAdder } from "@/components/KnownPlayerAdder";
import { isAnswersLocked, lockReason } from "@/lib/lock";
import { normalizeFeudSubject } from "@/lib/feud/subjects";
import { defaultGuidance } from "@/lib/trivia/guidance";
import { getKnownPlayers } from "@/lib/known-players";
import type { Group, Member, Team } from "@/lib/types";

function appUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
}

const STATUS_LABEL: Record<string, string> = {
  setup: "open",
  ready: "locked",
  live: "live",
  done: "closed",
};
const STATUS_CHIP: Record<string, string> = {
  setup: "border-cyan/30 text-cyan",
  ready: "border-green/30 text-green",
  live: "border-magenta/30 text-magenta-soft",
  done: "border-white/20 text-cream/50",
};

function prettyDeadline(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  return d.toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default async function GroupPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const { id } = await params;
  const { created } = await searchParams;

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: groupData } = await supabase.from("groups").select("*").eq("id", id).single();
  if (!groupData) notFound();
  const group = groupData as Group;

  const [
    { data: memberData },
    { data: teamData },
    { count: topicCount },
    { count: assignCount },
    { count: triviaCount },
  ] = await Promise.all([
    supabase.from("members").select("*").eq("group_id", id).order("created_at"),
    supabase.from("teams").select("*").eq("group_id", id).order("team_index"),
    supabase
      .from("trivia_topics")
      .select("id", { count: "exact", head: true })
      .eq("group_id", id)
      .eq("selected", true),
    supabase
      .from("feud_question_assignments")
      .select("id", { count: "exact", head: true })
      .eq("group_id", id),
    supabase
      .from("trivia_questions")
      .select("id", { count: "exact", head: true })
      .eq("group_id", id),
  ]);
  const members = (memberData ?? []) as Member[];
  const teams = (teamData ?? []) as Team[];
  // Players take turns & fill out; "answer-only" guests are just pickable names.
  const players = members.filter((m) => m.is_playing !== false);
  const guests = members.filter((m) => m.is_playing === false);

  // Member-account claim status: look up the email behind each claimed slot.
  const claimedUserIds = [
    ...new Set(
      members
        .map((m) => (m as unknown as { user_id?: string | null }).user_id)
        .filter((u): u is string => Boolean(u)),
    ),
  ];
  const emailByUserId = new Map<string, string>();
  if (claimedUserIds.length) {
    // One listUsers call instead of N getUserById round-trips (much faster).
    const admin = createSupabaseAdminClient();
    const { data: list } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    const want = new Set(claimedUserIds);
    for (const u of list?.users ?? []) if (want.has(u.id) && u.email) emailByUserId.set(u.id, u.email);
  }
  const requireLogin = Boolean((group as unknown as { require_member_login?: boolean }).require_member_login);

  // memberId → the email behind its claimed account, for the roster editor.
  const linkedEmail: Record<string, string> = {};
  for (const m of players) {
    const uid = (m as unknown as { user_id?: string | null }).user_id;
    if (uid) linkedEmail[m.id] = emailByUserId.get(uid) ?? "linked";
  }

  // Returning players: accounts that have claimed a slot in this host's games and
  // aren't already on this roster — re-addable in one tap (links + notifies them).
  const rosterUserIds = new Set(
    members
      .map((m) => (m as unknown as { user_id?: string | null }).user_id)
      .filter((u): u is string => Boolean(u)),
  );
  const knownPlayers = (await getKnownPlayers(user.id)).filter((kp) => !rosterUserIds.has(kp.userId));

  // In-progress game to resume. Pick the most-PROGRESSED unfinished game, not
  // merely the newest — an accidental "start a new game" click can leave an empty
  // newer row that would otherwise shadow the real game and strand the host.
  const { data: liveGames } = await supabase
    .from("games")
    .select("id, status, state")
    .eq("group_id", id)
    .in("status", ["active", "paused"])
    .order("created_at", { ascending: false })
    .limit(20);
  type LiveGameRow = { id: string; status: string; state: { cursor?: number; queue?: unknown[] } | null };
  const resumable =
    ((liveGames ?? []) as LiveGameRow[])
      .map((g) => ({
        id: g.id,
        status: g.status,
        cursor: g.state?.cursor ?? 0,
        total: g.state?.queue?.length ?? 0,
      }))
      .filter((g) => g.cursor >= 1 && g.total > 0) // actually started (at least one turn in)
      .sort((a, b) => b.cursor - a.cursor)[0] ?? null;

  // Newest FINISHED game — for the shareable end-of-game recap link.
  const { data: lastDoneGame } = await supabase
    .from("games")
    .select("id")
    .eq("group_id", id)
    .eq("status", "done")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const link = joinLink(group, appUrl());
  // Answers lock when the host locks (status past "setup") OR the deadline passes.
  const deadlineIso = (group as Group & { answer_deadline: string | null }).answer_deadline ?? null;
  const answersLocked = isAnswersLocked(group);
  const lockWhy = lockReason(group);
  const deadlinePretty = prettyDeadline(deadlineIso);
  const feudSubject = normalizeFeudSubject((group as unknown as { feud_subject?: unknown }).feud_subject);
  const gFmt = group as unknown as { feud_ratio?: number; trivia_picker?: string; steals_enabled?: boolean };
  const rawRatio = gFmt.feud_ratio;
  const gameFormat = {
    // Keep a real 0 (trivia-only) — never let `|| 50` or Math.max(1) swallow it.
    feudRatio:
      typeof rawRatio === "number" && Number.isFinite(rawRatio)
        ? Math.max(0, Math.min(100, Math.round(rawRatio)))
        : 50,
    triviaPicker: (gFmt.trivia_picker === "host" ? "host" : "captains") as "captains" | "host",
    stealsEnabled: Boolean(gFmt.steals_enabled),
  };
  const triviaPickerRaw = (gFmt.trivia_picker as string) || "captains"; // captains | host | random
  const hasTrivia = gameFormat.feudRatio < 100; // feud-only (100) needs no trivia bank
  const hostReady = (assignCount ?? 0) > 0 && (!hasTrivia || (triviaCount ?? 0) > 0);

  // Per-member fill-out progress. What a member owes depends on type:
  //   consensus — all of them except their one holdout
  //   guess_who — everyone owes one each
  //   guess_what — only the picked target owes it
  const CONSENSUS_TYPES = ["pick_person", "likelihood", "multiple_choice", "open_text"];
  const { data: qRows } = await supabase
    .from("feud_questions")
    .select("id, type, target_member_id, is_buffer")
    .eq("group_id", id);
  // Buffered questions are hidden from the game, so they don't count toward what
  // members owe or how long the game can run.
  const allQs = (qRows ?? []).filter((q) => !q.is_buffer);
  const totalQuestions = allQs.length;
  const qIds = allQs.map((q) => q.id);
  const consensusCount = allQs.filter((q) => CONSENSUS_TYPES.includes(q.type)).length;
  const guessWhoCount = allQs.filter((q) => q.type === "guess_who").length;
  const guessWhatByTarget = new Map<string, number>();
  for (const q of allQs)
    if (q.type === "guess_what" && q.target_member_id)
      guessWhatByTarget.set(q.target_member_id, (guessWhatByTarget.get(q.target_member_id) ?? 0) + 1);

  const answeredByMember = new Map<string, number>();
  const holdoutCountByMember = new Map<string, number>();
  if (qIds.length) {
    const [{ data: resp }, { data: asg }] = await Promise.all([
      supabase.from("feud_responses").select("member_id").in("question_id", qIds),
      supabase.from("feud_question_assignments").select("member_id").eq("group_id", id),
    ]);
    for (const r of resp ?? []) answeredByMember.set(r.member_id, (answeredByMember.get(r.member_id) ?? 0) + 1);
    for (const a of asg ?? [])
      holdoutCountByMember.set(a.member_id, (holdoutCountByMember.get(a.member_id) ?? 0) + 1);
  }
  const memberProgress = players.map((m) => {
    const answered = answeredByMember.get(m.id) ?? 0;
    const target = Math.max(
      0,
      consensusCount -
        (holdoutCountByMember.get(m.id) ?? 0) +
        guessWhoCount +
        (guessWhatByTarget.get(m.id) ?? 0),
    );
    const status =
      totalQuestions === 0
        ? "waiting"
        : target === 0 || answered >= target
          ? "done"
          : answered > 0
            ? "progress"
            : "notstarted";
    return { id: m.id, name: m.display_name, answered, target, status };
  });
  const doneCount = memberProgress.filter((p) => p.status === "done").length;
  // Most questions-per-team the game can run (all consensus questions split evenly).
  const capacity = Math.max(1, Math.floor(consensusCount / Math.max(1, teams.length)));

  // Trivia bank view: each team's chosen topics + generated questions (with answers).
  const [{ data: triviaTopicRows }, { data: triviaQRows }] = await Promise.all([
    supabase
      .from("trivia_topics")
      .select("team_id, name, category")
      .eq("group_id", id)
      .eq("selected", true),
    supabase
      .from("trivia_questions")
      .select("team_id, topic, prompt, correct_answer, point_value")
      .eq("group_id", id)
      .order("created_at"),
  ]);
  const triviaView = teams.map((t) => ({
    team: t,
    topics: (triviaTopicRows ?? []).filter((x) => x.team_id === t.id),
    questions: (triviaQRows ?? []).filter((x) => x.team_id === t.id),
  }));

  // Steps adapt to the format: trivia steps only show when the game has trivia.
  const stepDefs = [
    { label: "Add feud questions", done: totalQuestions > 0, detail: `${totalQuestions} authored` },
    {
      label: "Members answer their questions",
      done: players.length > 0 && doneCount >= players.length,
      detail: `${doneCount}/${players.length} finished`,
    },
    ...(hasTrivia
      ? [
          { label: "Captains pick trivia topics", done: (topicCount ?? 0) > 0, detail: `${topicCount ?? 0} chosen` },
          { label: "Generate the trivia bank", done: (triviaCount ?? 0) > 0, detail: `${triviaCount ?? 0} questions` },
        ]
      : []),
    { label: "Host the live game", done: false, detail: hostReady ? "ready to host!" : "" },
  ];
  const steps = stepDefs.map((s, i) => ({ ...s, n: i + 1 }));
  const nextStepN = steps.find((s) => !s.done)?.n ?? steps.length;

  // ── Closed game night ──────────────────────────────────────────────────────
  // A finished group reads as "closed": recap + duplicate + reopen, no live-game
  // or setup controls. (A game formally ends → group status "done"; the host can
  // also close it out from the live view.)
  if (group.status === "done") {
    return (
      <div className="mx-auto max-w-2xl">
        <div className="flex items-center justify-between gap-3">
          <Link href="/dashboard" className="text-sm text-cream/50 hover:text-cream">
            ← All groups
          </Link>
          <Link href="/me" className="text-sm text-cream/50 hover:text-cream">
            🏠 My home
          </Link>
        </div>

        <div className="mt-4 flex items-center gap-3">
          <h1 className="font-display text-4xl font-black">{group.name}</h1>
          <span className="chip cursor-default border border-white/20 text-xs text-cream/50">
            closed
          </span>
        </div>
        <p className="mt-1 text-sm text-cream/55">
          {CATEGORY_LABELS[group.category] ?? group.category} · this game night is wrapped
        </p>

        <section className="card mt-6 border-gold/30 bg-gold/5 p-6 text-center">
          <div className="text-4xl">🎉</div>
          <h2 className="mt-2 font-display text-2xl font-black">That&apos;s a wrap!</h2>
          <p className="mt-1 text-sm text-cream/60">
            The game is closed. Relive it in the recap, or spin up a fresh copy to run it back.
          </p>
          {lastDoneGame && (
            <a href={`/recap/${lastDoneGame.id}`} className="btn btn-primary mt-4">
              🎬 Open the recap
            </a>
          )}
        </section>

        <section className="card mt-6 p-5">
          <DuplicateDialog groupId={group.id} groupName={group.name} defaultOpen />
        </section>

        <section className="card mt-6 p-5">
          <h2 className="font-display text-lg font-bold">Who played</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {teams.map((t) => (
              <div key={t.id} className="rounded-xl border border-white/10 bg-white/5 p-3">
                <h3 className="font-display font-bold">{t.name}</h3>
                <ul className="mt-1 space-y-0.5 text-sm text-cream/70">
                  {players
                    .filter((p) => p.team_id === t.id)
                    .map((p) => (
                      <li key={p.id}>
                        {p.display_name}
                        {p.is_captain && " 🎖️"}
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <section className="card mt-6 p-5">
          <h2 className="font-display text-lg font-bold">Reopen or remove</h2>
          <p className="mt-1 text-sm text-cream/55">
            Reopen to edit this same group and play again (keeps every answer, question and score). Or
            delete it for good.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-4">
            <form action={reopenGroup}>
              <input type="hidden" name="groupId" value={group.id} />
              <button type="submit" className="btn btn-secondary text-sm">
                ↩ Reopen for setup
              </button>
            </form>
            <GroupAdmin groupId={group.id} name={group.name} />
          </div>
        </section>
      </div>
    );
  }

  // ── Trivia-only setup ───────────────────────────────────────────────────────
  // No feud questions, no member fill-out — just categories, a reviewable bank,
  // teams, and host. (feud_ratio 0 = trivia only.)
  if (gameFormat.feudRatio === 0) {
    const rawTriviaCats = Array.isArray((group as unknown as { trivia_categories?: unknown }).trivia_categories)
      ? (group as unknown as { trivia_categories: { name?: string; guidance?: string }[] }).trivia_categories
      : [];
    const triviaCats = rawTriviaCats.map((c) => String(c?.name ?? "").trim()).filter(Boolean);
    const triviaCatsFull = rawTriviaCats
      .map((c) => {
        const name = String(c?.name ?? "").trim();
        return {
          name,
          guidance: (typeof c?.guidance === "string" ? c.guidance : "").trim() || defaultGuidance(name),
        };
      })
      .filter((c) => c.name);
    const { data: poolRows } = await supabase
      .from("trivia_questions")
      .select("id, topic, prompt, correct_answer, accepted_variants")
      .eq("group_id", id)
      .is("team_id", null)
      .order("created_at");
    const poolQuestions = (poolRows ?? []).map((q) => ({
      id: q.id as string,
      category: (q.topic as string) ?? "Trivia",
      prompt: q.prompt as string,
      correct_answer: q.correct_answer as string,
      accepted_variants: (q.accepted_variants as string[]) ?? [],
    }));
    const canHost = teams.length > 0 && players.length > 0;

    return (
      <div className="mx-auto max-w-3xl">
        <div className="flex items-center justify-between gap-3">
          <Link href="/dashboard" className="text-sm text-cream/50 hover:text-cream">
            ← All groups
          </Link>
          <Link href="/me" className="text-sm text-cream/50 hover:text-cream">
            🏠 My home
          </Link>
        </div>

        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-display text-4xl font-black">{group.name}</h1>
              <span className="chip cursor-default border border-cyan/30 text-xs text-cyan">🎲 trivia only</span>
            </div>
            <p className="mt-1 text-sm text-cream/55">
              {CATEGORY_LABELS[group.category] ?? group.category} · no one fills anything out — just add
              players and host
            </p>
            <GroupAdmin groupId={group.id} name={group.name} />
            <GameSchedule
              groupId={group.id}
              gameDate={group.scheduled_time}
              answerDeadline={deadlineIso}
            />
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right">
              <div className="label">Join code</div>
              <div className="font-mono text-2xl font-bold tracking-[0.3em] text-cream">{group.join_code}</div>
            </div>
            <CopyButton text={link} label="Copy link" className="text-sm" />
          </div>
        </div>

        {resumable && (
          <section className="card mt-6 border-gold/50 bg-gold/10 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-display text-lg font-bold">🎮 Game in progress</h2>
                <p className="mt-1 text-sm text-cream/70">Jump back in right where you left off.</p>
              </div>
              <a href={`/play/${resumable.id}`} className="btn btn-primary whitespace-nowrap text-sm">
                ▶ Resume game
              </a>
            </div>
          </section>
        )}

        <div className="mt-6 space-y-6">
          {/* game format — up top, so you pick the kind of game first */}
          <section className="card p-5">
            <h2 className="font-display text-lg font-bold">🎛️ Game format</h2>
            <p className="mt-1 text-sm text-cream/55">
              Trivia only right now — no feud questions, nobody fills anything out. Switch to feud +
              trivia, or toggle steals, any time.
            </p>
            <div className="mt-3">
              <GameFormatEditor groupId={group.id} initial={gameFormat} />
            </div>
          </section>

          {/* host — front and center */}
          <section className="card border-magenta/30 bg-magenta/5 p-5">
            <h2 className="font-display text-lg font-bold">▶ Host the trivia game</h2>
            {canHost ? (
              <>
                <p className="mt-1 text-sm text-cream/60">
                  Random questions from your categories, teams go back and forth, {2} points each, first
                  to your target wins.
                </p>
                <form action={startTriviaOnlyGame} className="mt-3 flex flex-wrap items-center gap-2">
                  <input type="hidden" name="groupId" value={group.id} />
                  <label className="text-sm text-cream/60" htmlFor="winTarget">
                    First to
                  </label>
                  <select id="winTarget" name="winTarget" defaultValue="30" className="input w-auto">
                    <option value="20">20 points</option>
                    <option value="30">30 points</option>
                    <option value="40">40 points</option>
                    <option value="50">50 points</option>
                  </select>
                  <button type="submit" className="btn btn-primary text-sm">
                    ▶ Start trivia game
                  </button>
                </form>
                {poolQuestions.length === 0 && (
                  <p className="mt-2 text-xs text-gold">
                    Tip: generate your questions below first, so you play your categories (otherwise it
                    falls back to a general mix).
                  </p>
                )}
              </>
            ) : (
              <p className="mt-1 text-sm text-cream/55">Add players to your teams below, then you can start.</p>
            )}
          </section>

          {/* categories */}
          <section className="card p-5">
            <h2 className="font-display text-lg font-bold">🗂️ Trivia categories</h2>
            <p className="mt-1 text-sm text-cream/55">
              Pick the categories — questions are random within them, no sub-topics.
            </p>
            <div className="mt-3">
              <TriviaCategoryPicker groupId={group.id} initial={triviaCats} picker={triviaPickerRaw} />
            </div>
          </section>

          {/* questions */}
          <section className="card p-5">
            <h2 className="font-display text-lg font-bold">📝 Trivia questions</h2>
            <p className="mt-1 text-sm text-cream/55">
              Generate from your categories, then test them — edit, add, or remove anything. They&apos;re
              shuffled when you host.
            </p>
            <div className="mt-3">
              <TriviaPoolManager groupId={group.id} questions={poolQuestions} categories={triviaCatsFull} />
            </div>
          </section>

          {/* teams & players */}
          <section className="card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold">Teams &amp; players</h2>
              <div className="flex items-center gap-3">
                <span className="text-sm text-cream/50">{players.length} players</span>
                {teams.length > 1 && players.length > 0 && (
                  <form action={reshuffleTeams}>
                    <input type="hidden" name="groupId" value={group.id} />
                    <button type="submit" className="btn btn-ghost text-xs">
                      🔀 Reshuffle
                    </button>
                  </form>
                )}
              </div>
            </div>
            <p className="mt-1 text-xs text-cream/45">
              No one answers anything before the game — just make sure everyone&apos;s on a team.
            </p>
            <RosterEditor groupId={group.id} members={players} teams={teams} linkedEmail={linkedEmail} />
            <form action={addMember} className="mt-4 flex flex-wrap items-end gap-2">
              <input type="hidden" name="groupId" value={group.id} />
              <div className="flex-1">
                <label className="label" htmlFor="new-member-trivia">
                  Add a player
                </label>
                <input
                  id="new-member-trivia"
                  name="name"
                  className="input mt-1"
                  placeholder="New player's name"
                  maxLength={40}
                  required
                />
              </div>
              <select name="teamId" className="input w-auto" defaultValue="">
                <option value="">Balance automatically</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <button type="submit" className="btn btn-ghost">
                Add
              </button>
            </form>
          </section>

          {group.status === "live" && (
            <section className="card border-magenta/30 bg-magenta/5 p-5">
              <h2 className="font-display text-lg font-bold">🏁 Wrap up game night</h2>
              <p className="mt-1 text-sm text-cream/55">
                Done playing? Close it out — the group moves to closed with the recap.
              </p>
              <form action={closeOutGame} className="mt-3">
                <input type="hidden" name="groupId" value={group.id} />
                <button type="submit" className="btn btn-primary text-sm">
                  🏁 Close out game night
                </button>
              </form>
            </section>
          )}

          {lastDoneGame && (
            <section className="card p-5">
              <h2 className="font-display text-lg font-bold">Last game recap</h2>
              <a href={`/recap/${lastDoneGame.id}`} className="btn btn-secondary mt-3 text-sm">
                🎬 Open recap
              </a>
            </section>
          )}

          <section className="card p-5">
            <DuplicateDialog groupId={group.id} groupName={group.name} />
          </section>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <Link href="/dashboard" className="text-sm text-cream/50 hover:text-cream">
          ← All groups
        </Link>
        <Link href="/me" className="text-sm text-cream/50 hover:text-cream">
          🏠 My home
        </Link>
      </div>

      {created && (
        <div className="mt-3 rounded-xl border border-green/30 bg-green/10 px-4 py-3 text-sm text-green">
          🎉 <span className="font-semibold">{group.name}</span> is live in setup mode. Send the
          invites below, and watch answers roll in.
        </div>
      )}

      {/* header */}
      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-4xl font-black">{group.name}</h1>
            <span
              className={
                "chip cursor-default border text-xs " + (STATUS_CHIP[group.status] ?? STATUS_CHIP.setup)
              }
            >
              {STATUS_LABEL[group.status] ?? group.status}
            </span>
          </div>
          <p className="mt-1 text-sm text-cream/55">
            {CATEGORY_LABELS[group.category] ?? group.category}
            {group.dynamic_note ? ` · ${group.dynamic_note}` : ""}
          </p>
          <GroupAdmin groupId={group.id} name={group.name} />
          <GameSchedule
            groupId={group.id}
            gameDate={group.scheduled_time}
            answerDeadline={(group as Group & { answer_deadline: string | null }).answer_deadline ?? null}
          />
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right">
            <div className="label">Join code</div>
            <div className="font-mono text-2xl font-bold tracking-[0.3em] text-cream">
              {group.join_code}
            </div>
          </div>
          <CopyButton text={link} label="Copy link" className="text-sm" />
        </div>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-3">
        {/* left: readiness + roster */}
        <div className="space-y-6 lg:col-span-2">
          {/* game format — up top: pick the kind of game first, the rest adapts */}
          <section className="card p-5">
            <h2 className="font-display text-lg font-bold">🎛️ Game format</h2>
            <p className="mt-1 text-sm text-cream/55">
              Feud + trivia, feud only, or trivia only — plus who picks trivia topics and whether
              missed questions can be stolen. The setup below adapts to what you choose.
            </p>
            <div className="mt-3">
              <GameFormatEditor groupId={group.id} initial={gameFormat} />
            </div>
          </section>

          {/* resume an in-progress game (survives an accidental exit or closed tab) */}
          {resumable && (
            <section className="card border-gold/50 bg-gold/10 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-display text-lg font-bold">🎮 Game in progress</h2>
                  <p className="mt-1 text-sm text-cream/70">
                    You&apos;re on question {Math.min(resumable.cursor + 1, resumable.total)} of{" "}
                    {resumable.total}. Exiting or closing the tab never loses your place — jump back in
                    right where you left off, with every score intact.
                  </p>
                </div>
                <a href={`/play/${resumable.id}`} className="btn btn-primary whitespace-nowrap text-sm">
                  ▶ Resume game
                </a>
              </div>
            </section>
          )}

          {/* answer lock — manual, or automatic at the host's deadline */}
          <section
            className={
              "card p-5 " + (answersLocked ? "border-magenta/40 bg-magenta/5" : "border-green/30 bg-green/5")
            }
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-display text-lg font-bold">
                  {answersLocked ? "🔒 Answers are locked" : "🟢 Answers are open"}
                </h2>
                <p className="mt-1 text-sm text-cream/60">
                  {lockWhy === "played"
                    ? "The game has started — everyone's answers are locked in."
                    : lockWhy === "manual"
                      ? "You locked these in. Everyone can still review their own, but nothing changes — reopen if someone still needs to finish."
                      : lockWhy === "deadline"
                        ? `The deadline passed${deadlinePretty ? ` (${deadlinePretty})` : ""}, so answers locked automatically. Reopen to let someone finish.`
                        : deadlinePretty
                          ? `Members can submit and edit from their phones. These auto-lock at your deadline (${deadlinePretty}) — or lock them now.`
                          : "Members can submit and edit from their phones. Lock them when everyone's done, or set a deadline above to auto-lock."}
                </p>
              </div>
              {!answersLocked && group.status === "setup" && (
                <form action={setAnswerLock}>
                  <input type="hidden" name="groupId" value={group.id} />
                  <input type="hidden" name="lock" value="1" />
                  <button type="submit" className="btn btn-primary text-sm whitespace-nowrap">
                    🔒 Lock now
                  </button>
                </form>
              )}
              {answersLocked && (group.status === "setup" || group.status === "ready") && (
                <form action={setAnswerLock}>
                  <input type="hidden" name="groupId" value={group.id} />
                  <input type="hidden" name="lock" value="0" />
                  <button type="submit" className="btn btn-ghost text-sm whitespace-nowrap">
                    🔓 Reopen answers
                  </button>
                </form>
              )}
            </div>
          </section>

          {/* member sign-in requirement + claim status */}
          <section className={"card p-5 " + (requireLogin ? "border-cyan/30 bg-cyan/5" : "")}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-display text-lg font-bold">
                  {requireLogin ? "🔒 Members sign in to play" : "🔓 Open join (no sign-in)"}
                </h2>
                <p className="mt-1 text-sm text-cream/60">
                  {requireLogin
                    ? "Everyone signs in and claims their name, so only they can see or change their answers — no one can open someone else's."
                    : "Anyone with the code can pick a name (the quick, classic flow). Turn on sign-in to lock each person's answers to their own account."}
                </p>
              </div>
              <form action={setRequireMemberLogin}>
                <input type="hidden" name="groupId" value={group.id} />
                <input type="hidden" name="value" value={requireLogin ? "0" : "1"} />
                <button
                  type="submit"
                  className={"btn whitespace-nowrap text-sm " + (requireLogin ? "btn-ghost" : "btn-primary")}
                >
                  {requireLogin ? "Allow open join" : "🔒 Require sign-in"}
                </button>
              </form>
            </div>
            {(requireLogin || claimedUserIds.length > 0) && players.length > 0 && (
              <div className="mt-4 border-t border-white/10 pt-3">
                <h3 className="font-display text-sm font-bold">Who&apos;s claimed their name</h3>
                <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
                  {players.map((m) => {
                    const uid = (m as unknown as { user_id?: string | null }).user_id ?? null;
                    return (
                      <li
                        key={m.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-3 py-2 text-sm"
                      >
                        <span className="min-w-0 truncate">
                          {m.display_name}
                          {m.is_captain && " 🎖️"}
                        </span>
                        {uid ? (
                          <span className="flex min-w-0 shrink-0 items-center gap-1.5">
                            <span className="max-w-[9rem] truncate text-xs text-green" title={emailByUserId.get(uid)}>
                              ✓ {emailByUserId.get(uid) ?? "claimed"}
                            </span>
                            <form action={unclaimMember}>
                              <input type="hidden" name="groupId" value={group.id} />
                              <input type="hidden" name="memberId" value={m.id} />
                              <button
                                type="submit"
                                className="text-xs text-cream/40 underline hover:text-magenta"
                              >
                                unclaim
                              </button>
                            </form>
                          </span>
                        ) : (
                          <span className="shrink-0 text-xs text-cream/35">— not yet</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </section>

          {/* what "most likely to" answers come from — group roster or a theme */}
          <section className="card p-5">
            <h2 className="font-display text-lg font-bold">🎭 Feud questions are about…</h2>
            <p className="mt-1 text-sm text-cream/55">
              Keep &ldquo;most likely to&rdquo; answers on your own crew, or swap in a theme —
              athletes, Disney characters, or your own list — so players pick from that pool instead.
            </p>
            <div className="mt-3">
              <FeudSubjectEditor groupId={group.id} initial={feudSubject} />
            </div>
          </section>

          {/* path to game night */}
          <section className="card p-5">
            <h2 className="font-display text-lg font-bold">Path to game night</h2>
            <p className="mt-1 text-sm text-cream/55">
              Do these in order — the highlighted one is what&apos;s next.
            </p>
            <ol className="mt-3 space-y-1.5">
              {steps.map((s) => {
                const isNext = s.n === nextStepN;
                return (
                  <li
                    key={s.n}
                    className={
                      "flex items-center gap-3 rounded-xl px-3 py-2 text-sm " +
                      (isNext ? "bg-magenta/10 ring-1 ring-magenta/40" : "")
                    }
                  >
                    <span
                      className={
                        "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold " +
                        (s.done
                          ? "bg-green/20 text-green"
                          : isNext
                            ? "bg-magenta text-white"
                            : "bg-white/8 text-cream/40")
                      }
                    >
                      {s.done ? "✓" : s.n}
                    </span>
                    <span className={s.done || isNext ? "text-cream" : "text-cream/55"}>{s.label}</span>
                    <span className="ml-auto text-xs text-cream/45">{s.detail}</span>
                  </li>
                );
              })}
            </ol>
          </section>

          {/* fill-out progress */}
          <section className="card p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold">Who&apos;s filled out</h2>
              <span className="text-sm text-cream/50">
                {doneCount}/{players.length} done
              </span>
            </div>
            {totalQuestions === 0 ? (
              <p className="mt-2 text-sm text-cream/55">
                Add feud questions first, then invite everyone — progress shows up here.
              </p>
            ) : (
              <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
                {memberProgress.map((p) => (
                  <li
                    key={p.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-3 py-2 text-sm"
                  >
                    <span className="truncate">{p.name}</span>
                    <span
                      className={
                        "chip cursor-default text-xs " +
                        (p.status === "done"
                          ? "border-green/40 text-green"
                          : p.status === "progress"
                            ? "border-gold/40 text-gold"
                            : "border-white/15 text-cream/45")
                      }
                    >
                      {p.status === "done"
                        ? "✓ done"
                        : p.status === "progress"
                          ? `${p.answered}/${p.target}`
                          : "not started"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* setup tasks */}
          <section className="card p-5">
            <h2 className="font-display text-lg font-bold">Build the game</h2>
            <p className="mt-1 text-sm text-cream/55">
              Author feud questions; captains pick trivia topics from their phones, then generate
              the bank.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Link
                href={`/dashboard/g/${group.id}/questions`}
                className="btn btn-secondary text-sm"
              >
                ✏️ Feud questions
              </Link>
              <Link
                href={`/dashboard/g/${group.id}/trivia`}
                className="btn btn-secondary text-sm"
              >
                🧠 Trivia &amp; topics
              </Link>
              <form action={generateTriviaBank}>
                <input type="hidden" name="groupId" value={group.id} />
                <button type="submit" className="btn btn-ghost text-sm">
                  ⚡ Generate trivia bank
                </button>
              </form>
            </div>
            <p className="mt-2 text-xs text-cream/45">
              {topicCount ?? 0} topics chosen · {triviaCount ?? 0} trivia questions in the bank
            </p>
          </section>

          {/* trivia bank view */}
          {(triviaCount ?? 0) > 0 && (
            <section className="card p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold">Trivia bank</h2>
                <Link href={`/dashboard/g/${group.id}/trivia`} className="btn btn-ghost text-xs">
                  ✏️ Edit questions &amp; topics
                </Link>
              </div>
              <p className="mt-1 text-sm text-cream/55">
                Hidden by default so you can play too — click a team to reveal their questions. Edit
                any question, add your own, swap topics, or re-run &ldquo;Generate trivia bank&rdquo;
                for a fresh set.
              </p>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                {triviaView.map(({ team, topics, questions }) => (
                  <details
                    key={team.id}
                    className="rounded-xl border border-white/10 bg-white/5 p-4 [&_summary::-webkit-details-marker]:hidden"
                  >
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-2">
                      <h3 className="font-display font-bold">{team.name}</h3>
                      <span className="chip cursor-pointer text-xs whitespace-nowrap">
                        👁 reveal {questions.length}
                      </span>
                    </summary>
                    <div className="mt-3 flex flex-wrap gap-1">
                      {topics.map((t) => (
                        <span key={t.name} className="chip cursor-default text-xs">
                          {t.name}
                        </span>
                      ))}
                    </div>
                    <ul className="mt-3 space-y-2 text-sm">
                      {questions.map((q, i) => (
                        <li
                          key={i}
                          className="border-t border-white/8 pt-2 first:border-0 first:pt-0"
                        >
                          <div className="text-xs text-cream/45">
                            {q.topic} · {q.point_value} pts
                          </div>
                          <div className="text-cream/90">{q.prompt}</div>
                          <div className="mt-0.5 text-xs text-green">✓ {q.correct_answer}</div>
                        </li>
                      ))}
                    </ul>
                  </details>
                ))}
              </div>
            </section>
          )}

          {/* roster by team */}
          <section className="card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold">Roster</h2>
              <div className="flex items-center gap-3">
                <span className="text-sm text-cream/50">{players.length} players</span>
                {teams.length > 1 && players.length > 0 && (
                  <form action={reshuffleTeams}>
                    <input type="hidden" name="groupId" value={group.id} />
                    <button type="submit" className="btn btn-ghost text-xs">
                      🔀 Reshuffle teams
                    </button>
                  </form>
                )}
              </div>
            </div>
            <p className="mt-1 text-xs text-cream/45">
              Move a player with the dropdown, tap ★ to make someone captain, ✏️ to rename a team, or
              reshuffle to redraw teams and captains at random.
            </p>
            <RosterEditor groupId={group.id} members={players} teams={teams} linkedEmail={linkedEmail} />

            {/* add member */}
            <form action={addMember} className="mt-4 flex flex-wrap items-end gap-2">
              <input type="hidden" name="groupId" value={group.id} />
              <div className="flex-1">
                <label className="label" htmlFor="new-member">
                  Add a player
                </label>
                <input
                  id="new-member"
                  name="name"
                  className="input mt-1"
                  placeholder="New player's name"
                  maxLength={40}
                  required
                />
              </div>
              <select name="teamId" className="input w-auto" defaultValue="">
                <option value="">Balance automatically</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <button type="submit" className="btn btn-ghost">
                Add
              </button>
            </form>

            {/* add a returning player by their account (links + notifies them) */}
            <div className="mt-6 border-t border-white/10 pt-4">
              <h3 className="font-display text-sm font-bold">Add someone who&apos;s played before</h3>
              <p className="mt-0.5 text-xs text-cream/45">
                Returning players who&apos;ve signed in and claimed a name in your games. Adding links
                this game to their account — it shows on their home and they get a notification.
              </p>
              <div className="mt-3">
                <KnownPlayerAdder groupId={group.id} players={knownPlayers} />
              </div>
            </div>

            {/* answer-only names (not playing, but pickable) */}
            <div className="mt-6 border-t border-white/10 pt-4">
              <h3 className="font-display text-sm font-bold">Answer-only names</h3>
              <p className="mt-0.5 text-xs text-cream/45">
                Friends who won&apos;t be at game night but can still be picked as answers on
                pick-a-person questions. They don&apos;t join, get a team, or take a turn.
              </p>
              {guests.length > 0 && (
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {guests.map((g) => (
                    <li key={g.id}>
                      <form action={removeMember}>
                        <input type="hidden" name="groupId" value={group.id} />
                        <input type="hidden" name="memberId" value={g.id} />
                        <span className="chip cursor-default text-xs">
                          {g.display_name}
                          <button
                            type="submit"
                            className="ml-1 text-cream/40 hover:text-magenta"
                            title="Remove"
                            aria-label={`Remove ${g.display_name}`}
                          >
                            ✕
                          </button>
                        </span>
                      </form>
                    </li>
                  ))}
                </ul>
              )}
              <form action={addGuest} className="mt-3 flex flex-wrap items-end gap-2">
                <input type="hidden" name="groupId" value={group.id} />
                <div className="flex-1">
                  <input
                    name="name"
                    className="input"
                    placeholder="Add an answer-only name (a friend who can't make it)"
                    maxLength={40}
                    required
                  />
                </div>
                <button type="submit" className="btn btn-ghost">
                  Add name
                </button>
              </form>
            </div>
          </section>

          {/* host the live game — trivia-only or feud+trivia, per the Game format */}
          <section className="card p-5">
            <h2 className="font-display text-lg font-bold">Host the live game</h2>
            {resumable && (
              <p className="mt-3 rounded-lg border border-gold/30 bg-gold/5 px-3 py-2 text-xs text-gold">
                ⚠ A game is already in progress — use <span className="font-semibold">Resume game</span> at
                the top to continue it. Starting here begins a brand-new game with a 0–0 scoreboard.
              </p>
            )}
            {gameFormat.feudRatio === 0 ? (
              // Trivia-only night: no survey or bank needed — random trivia to a target.
              teams.length > 0 && players.length > 0 ? (
                <>
                  <p className="mt-1 text-sm text-cream/55">
                    Your format is <span className="font-semibold text-cream">trivia only</span> —
                    completely random trivia, teams go back and forth, {2} points a question, first to
                    your target wins. Raise the bar mid-game to keep rolling.
                  </p>
                  <form action={startTriviaOnlyGame} className="mt-3 flex flex-wrap items-center gap-2">
                    <input type="hidden" name="groupId" value={group.id} />
                    <label className="text-sm text-cream/60" htmlFor="winTarget">
                      First to
                    </label>
                    <select id="winTarget" name="winTarget" defaultValue="30" className="input w-auto">
                      <option value="20">20 points</option>
                      <option value="30">30 points</option>
                      <option value="40">40 points</option>
                      <option value="50">50 points</option>
                    </select>
                    <button type="submit" className="btn btn-primary text-sm">
                      ▶ Start trivia game
                    </button>
                  </form>
                </>
              ) : (
                <p className="mt-1 text-sm text-cream/55">
                  Add players and teams first, then start your trivia game.
                </p>
              )
            ) : hostReady ? (
              <>
                <p className="mt-1 text-sm text-cream/55">
                  Mirror your screen to the TV and run it from here. Pick how long you want it — each
                  team plays the same number of feud turns, and trivia follows the blend you set in
                  Game format above.
                </p>
                <GameLengthControl groupId={group.id} capacity={capacity} numTeams={teams.length} />
              </>
            ) : (
              <p className="mt-1 text-sm text-cream/55">
                Finish setup first — you need filled-out feud questions and a trivia bank. (Tip: the
                demo group comes fully loaded and is ready to host immediately. Or switch your Game
                format to <span className="font-semibold">Trivia only</span> to skip setup entirely.)
              </p>
            )}
          </section>

          {/* wrap up a game that's underway (fixes a game stuck on "live") */}
          {group.status === "live" && (
            <section className="card border-magenta/30 bg-magenta/5 p-5">
              <h2 className="font-display text-lg font-bold">🏁 Wrap up game night</h2>
              <p className="mt-1 text-sm text-cream/55">
                Done playing? Close it out — the group moves to{" "}
                <span className="font-semibold">closed</span>, the live-game and setup controls tuck
                away, and you&apos;re left with just the recap. You can always reopen or duplicate it
                later.
              </p>
              <form action={closeOutGame} className="mt-3">
                <input type="hidden" name="groupId" value={group.id} />
                <button type="submit" className="btn btn-primary text-sm">
                  🏁 Close out game night
                </button>
              </form>
            </section>
          )}

          {/* last game recap — only for a FINISHED game, so an in-progress game's
              empty recap never shows up here (that's what sent the host to a recap
              instead of back into their game). */}
          {lastDoneGame && (
            <section className="card p-5">
              <h2 className="font-display text-lg font-bold">Last game recap</h2>
              <p className="mt-1 text-sm text-cream/55">
                Stats, superlatives and a player card for everyone — a fun, shareable wrap-up of your
                last game.
              </p>
              <a href={`/recap/${lastDoneGame.id}`} className="btn btn-secondary mt-3 text-sm">
                🎬 Open recap
              </a>
            </section>
          )}

          {/* duplicate — run it back, or use as a baseline for a new group */}
          <section className="card p-5">
            <DuplicateDialog groupId={group.id} groupName={group.name} />
          </section>
        </div>

        {/* right: invites */}
        <div className="space-y-4">
          <h2 className="font-display text-lg font-bold">Invite your crew</h2>
          <p className="-mt-2 text-sm text-cream/55">
            One-tap copy. Send the captain message to your captains, the member message to
            everyone else.
          </p>
          <InviteCard
            title="For members"
            emoji="🎤"
            message={memberInvite(group, appUrl(), {
              questionCount: totalQuestions,
              deadline: (group as Group & { answer_deadline: string | null }).answer_deadline ?? null,
            })}
            accent="cyan"
          />
          <InviteCard
            title="For captains"
            emoji="🎖️"
            message={captainInvite(group, appUrl(), {
              questionCount: totalQuestions,
              deadline: (group as Group & { answer_deadline: string | null }).answer_deadline ?? null,
            })}
            accent="magenta"
          />
        </div>
      </div>
    </div>
  );
}
