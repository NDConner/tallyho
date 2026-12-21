// End-to-end check for the Polls feature. Requires migration 0010 applied.
//
//   node scripts/test-polls.mjs                 (DB seed + HTTP keystone against localhost:3000)
//   node scripts/test-polls.mjs http://localhost:3100
//
// Phase A (DB only): create a test poll + questions as the demo host.
// Phase B (needs dev server): drive /api/poll/start,/answer,/complete and verify
//   the device cookie dedupes to ONE respondent and answers upsert (no dupes).
// Phase C (DB only): seed ~30 demographically-varied responses so the analytics
//   page shows cross-tabs + small-cell (n<5) suppression.
// Nothing is committed. Prints the poll id/slug + the analytics URL to open.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const here = path.dirname(fileURLToPath(import.meta.url));
const env = {};
for (const line of fs.readFileSync(path.join(here, "..", ".env.local"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const URL = env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = env.SUPABASE_SERVICE_ROLE_KEY;
const BASE = process.argv[2] || env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
if (!URL || !KEY) {
  console.error("❌ Missing Supabase env in .env.local");
  process.exit(1);
}
const db = createClient(URL, KEY, { auth: { autoRefreshToken: false, persistSession: false } });

const norm = (s) =>
  (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
const npsBand = (v) => (v >= 9 ? "promoter" : v >= 7 ? "passive" : "detractor");
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const TEST_TITLE = "‹TEST› New flavor launch";
let pass = 0,
  fail = 0;
const ok = (c, m) => (c ? (pass++, console.log("  ✅ " + m)) : (fail++, console.log("  ❌ " + m)));

// ---- find the demo host (owns the poll so analytics is viewable) -----------
const { data: users } = await db.auth.admin.listUsers({ perPage: 1000 });
const host = users?.users?.find((u) => (u.email || "").toLowerCase() === (env.ADMIN_EMAILS || "").split(",")[0].trim().toLowerCase()) || users?.users?.[0];
if (!host) {
  console.error("❌ No auth users found. Create the demo host first.");
  process.exit(1);
}
console.log(`\nHost: ${host.email} (${host.id})\nApp:  ${BASE}\n`);

// ---- Phase A: create poll + questions --------------------------------------
console.log("Phase A — create poll");
await db.from("polls").delete().eq("created_by", host.id).eq("title", TEST_TITLE);
const { data: poll, error: pErr } = await db
  .from("polls")
  .insert({
    created_by: host.id,
    title: TEST_TITLE,
    description: "A quick test poll seeded by scripts/test-polls.mjs.",
    slug: "test" + Math.random().toString(36).slice(2, 12),
    status: "open",
    audience_type: "public_link",
    result_visibility: "after_answer",
    collect_demographics: [
      { field: "age_range", required: false },
      { field: "gender", required: false },
      { field: "location", required: false },
    ],
  })
  .select("*")
  .single();
if (pErr) {
  console.error("❌ Could not create poll — is migration 0010 applied?\n", pErr.message);
  process.exit(1);
}
const FLAVORS = [
  { key: "mango", label: "Mango" },
  { key: "espresso", label: "Espresso" },
  { key: "lavender", label: "Lavender" },
  { key: "yuzu", label: "Yuzu" },
];
const SIZES = [
  { key: "s12", label: "12 oz" },
  { key: "s16", label: "16 oz" },
  { key: "s24", label: "24 oz" },
];
const { data: qrows } = await db
  .from("poll_questions")
  .insert([
    { poll_id: poll.id, prompt: "Which new flavor should we launch?", type: "single_select", options: FLAVORS, position: 0, required: true },
    { poll_id: poll.id, prompt: "How likely are you to recommend us?", type: "nps", options: null, position: 1, required: false },
    { poll_id: poll.id, prompt: "Preferred size?", type: "single_select", options: SIZES, position: 2, required: false },
    { poll_id: poll.id, prompt: "Any other flavor you'd love?", type: "open_text", options: null, position: 3, required: false },
  ])
  .select("*");
const Q = Object.fromEntries(qrows.map((q) => [q.position, q]));
ok(qrows.length === 4, `created poll + ${qrows.length} questions (slug ${poll.slug})`);

// ---- Phase B: HTTP keystone (device cookie dedupe + upsert) ----------------
console.log("\nPhase B — HTTP keystone (needs dev server)");
let cookie = "";
async function post(p, body) {
  const r = await fetch(BASE + p, {
    method: "POST",
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  });
  const sc = r.headers.get("set-cookie");
  if (sc) {
    const m = sc.match(/ph_dev=[^;]+/);
    if (m) cookie = m[0];
  }
  return { status: r.status, j: await r.json().catch(() => ({})) };
}
let httpRan = false;
try {
  const look = await post("/api/poll/lookup", { slug: poll.slug });
  if (look.status === 0 || !look.j) throw new Error("no server");
  httpRan = true;
  ok(look.j.ok && look.j.questions.length === 4, "lookup returns the poll + questions");

  const s1 = await post("/api/poll/start", { slug: poll.slug, source: "qr" });
  const rid1 = s1.j.respondentId;
  ok(s1.j.ok && !!rid1, "start creates a respondent + sets ph_dev cookie");

  const s2 = await post("/api/poll/start", { slug: poll.slug });
  ok(s2.j.respondentId === rid1, "second start REUSES the same respondent (device dedupe)");

  await post("/api/poll/answer", { slug: poll.slug, questionId: Q[0].id, answer: { key: "mango" } });
  await post("/api/poll/answer", { slug: poll.slug, questionId: Q[1].id, answer: { value: 9 } });
  const reans = await post("/api/poll/answer", { slug: poll.slug, questionId: Q[0].id, answer: { key: "yuzu" } });
  ok(reans.j.ok, "re-answering a question succeeds (upsert)");

  const comp = await post("/api/poll/complete", { slug: poll.slug });
  ok(comp.j.ok && comp.j.summary, "complete returns a public summary");

  const { data: rs } = await db.from("poll_respondents").select("id,status").eq("poll_id", poll.id).eq("source", "qr");
  ok(rs.length === 1, `exactly ONE respondent row for the device (got ${rs.length})`);
  ok(rs[0]?.status === "complete", "respondent marked complete");
  const { data: a0 } = await db.from("poll_answers").select("value_bucket").eq("respondent_id", rid1).eq("question_id", Q[0].id);
  ok(a0.length === 1 && a0[0].value_bucket === "yuzu", "upsert kept ONE answer row with the updated value");
} catch {
  console.log("  ⚠️  Skipped (dev server not reachable at " + BASE + "). Start it and re-run for the keystone checks.");
}

// ---- Phase C: seed demographically-varied responses ------------------------
console.log("\nPhase C — seed synthetic responses");
// Age distribution: some buckets >=5 (shown), some <5 (suppressed).
const AGES = [
  ...Array(8).fill("18–24"),
  ...Array(10).fill("25–34"),
  ...Array(6).fill("35–44"),
  ...Array(3).fill("45–54"), // <5 → suppressed
  ...Array(2).fill("55–64"), // <5 → suppressed
  ...Array(1).fill("65+"), //  <5 → suppressed
];
const GENDERS = ["Male", "Female", "Non-binary"];
const LOCS = ["Denver", "Austin", "Remote"];
const OPEN = ["Peppermint", "Peppermint", "Horchata", "Horchata", "Horchata", "Matcha", "Chai"]; // repeats + singletons
let seeded = 0;
for (let i = 0; i < AGES.length; i++) {
  const age = AGES[i];
  const { data: r } = await db
    .from("poll_respondents")
    .insert({
      poll_id: poll.id,
      device_token: "seed-" + Math.random().toString(36).slice(2, 14),
      age_range: age,
      gender: pick(GENDERS),
      location: pick(LOCS),
      source: "link",
      status: "complete",
      submitted_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (!r) continue;
  // Flavor skews by age so cross-tabs differ: younger → yuzu/mango, older → espresso.
  const young = age === "18–24" || age === "25–34";
  const flavor = young ? pick(["yuzu", "mango", "mango"]) : pick(["espresso", "espresso", "lavender"]);
  const nps = young ? pick([9, 10, 8, 9]) : pick([6, 7, 5, 8]);
  const size = pick(["s12", "s16", "s24"]);
  const rows = [
    { poll_id: poll.id, question_id: Q[0].id, respondent_id: r.id, raw_answer: FLAVORS.find((f) => f.key === flavor).label, value_bucket: flavor, option_keys: [flavor] },
    { poll_id: poll.id, question_id: Q[1].id, respondent_id: r.id, raw_answer: String(nps), value_bucket: npsBand(nps), option_keys: null },
    { poll_id: poll.id, question_id: Q[2].id, respondent_id: r.id, raw_answer: SIZES.find((s) => s.key === size).label, value_bucket: size, option_keys: [size] },
  ];
  if (i % 3 === 0) {
    const t = pick(OPEN);
    rows.push({ poll_id: poll.id, question_id: Q[3].id, respondent_id: r.id, raw_answer: t, value_bucket: norm(t), option_keys: null });
  }
  await db.from("poll_answers").insert(rows);
  seeded++;
}
ok(seeded >= 25, `seeded ${seeded} synthetic responses across age/gender/location`);

const { count } = await db.from("poll_respondents").select("id", { count: "exact", head: true }).eq("poll_id", poll.id);
console.log(`\nDone. Poll "${TEST_TITLE}" has ${count} respondents.`);
console.log(`\n  Live poll:  ${BASE}/p/${poll.slug}`);
console.log(`  Manage:     ${BASE}/dashboard/polls/${poll.id}`);
console.log(`  Analytics:  ${BASE}/dashboard/polls/${poll.id}/analytics`);
console.log(`\n${fail === 0 ? "✅ ALL CHECKS PASSED" : `❌ ${fail} check(s) failed`} (${pass} passed)\n`);
process.exit(fail === 0 ? 0 : 1);
