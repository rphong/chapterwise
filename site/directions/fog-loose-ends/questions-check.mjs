// Loose-ends meter: does the page draw exactly the questions its rules give, from the reader's view alone?
//
//   node site/directions/fog-loose-ends/questions-check.mjs [--broken] [--list]
//
// 1. Recomputes the questions at chapters 12 and 279 without the page's code (questions.js is not imported).
//    Names are read from the view itself, chapter by chapter (the view at every chapter up to the reader's), so a
//    rename is wherever the view's name changes; statuses are the entity's status facts, read with the word lists
//    restated below. Prints, per rule, how many questions are open and how many answered.
// 2. Opens the page as a reader at that chapter (same server, storage keys and request gate as tools/capture.mjs)
//    and reads back what it hands the renderer: for each question, the loose-thread and knot samples in the very
//    buffer it draws, then turns on the loose-ends view and reads its list. Every recomputed question must be drawn,
//    loose if open and knotted if answered, with the same chapters and the same form of question; nothing else may
//    be drawn; the list must hold exactly the open ones.
// --broken serves the page a copy of questions.js with its "held" rule switched off (the file on disk is not
// touched): the check must then fail. --list prints every recomputed question.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { chromium } from "@playwright/test";
import { Wiki } from "../../core/wiki.js";
import { leaksIn } from "../../../tools/gate-requests.mjs";
import { directions } from "../../../tools/capture.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..", "..");
const broken = process.argv.includes("--broken"), listAll = process.argv.includes("--list");
const CHAPTERS = [12, 279];

// Reuse peek's local transport, as check.mjs does; its example output is irrelevant. Only Wiki reads data.
const args = process.argv, print = console.log;
try {
  process.argv = [...args.slice(0, 2), "lotm", "12"];
  console.log = () => {};
  await import("../../../tools/peek.mjs");
} finally {
  console.log = print;
  process.argv = args;
}

// ---------- the rules, restated ----------
// (a) A name is a description when one of its words starts in lower case and is not a linking word.
const LINKING = "of the de van von du la le al and da di del der den bin ibn y zu".split(" ");
const isDescription = (name) => String(name).trim().split(/\s+/).some((w) => {
  const c = w.charAt(0);
  return c >= "a" && c <= "z" && !LINKING.includes(w.toLowerCase().replace(/[^a-z]/g, ""));
});
// (b) Status words. A settling phrase anywhere wins; then "missing" words, then "gone" words, then "held" words.
const SETTLING = ["is dead", "are dead", "has died", "is killed", "has been killed", "has been rescued", "has been freed",
  "has been released", "has been found", "is rescued", "is freed", "is released", "is found", "is alive", "is back",
  "returns home", "has returned"];
const MISSING = ["missing", "vanish", "vanished", "vanishes", "vanishing", "disappear", "disappeared", "disappears", "at large",
  "whereabouts are unknown", "whereabouts is unknown", "whereabouts remain unknown", "in hiding", "into hiding", "on the run",
  "escapes", "escaped", "fled", "flees", "fleeing", "wanted"];
const GONE = ["has not reached", "has not arrived", "has not returned", "has not been seen", "have not seen", "not been seen",
  "no trace", "unaccounted"];
const HELD = ["kidnapped", "abducted", "imprisoned", "jailed", "captive", "in custody", "under arrest", "arrested", "detained",
  "being taken in", "taken in", "taken prisoner", "taken captive", "taken hostage", "held captive", "held prisoner",
  "held hostage", "held in"];
const words = (text) => " " + String(text).replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, id, label) => label ?? id)
  .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() + " ";
// Where a phrase occurs as whole words; "missing" words do not count right after "have" (a plural subject).
function says(text, phrases, notAfterHave = false) {
  for (const p of phrases) {
    let at = text.indexOf(" " + p + " ");
    while (at >= 0) {
      if (!notAfterHave || !text.slice(0, at + 1).endsWith(" have ")) return true;
      at = text.indexOf(" " + p + " ", at + 1);
    }
  }
  return false;
}
function statusKind(fact) {
  const t = words(fact.text);
  if (says(t, SETTLING)) return null;
  if (says(t, MISSING, true)) return { rule: "where", form: "Where is " };
  if (says(t, GONE)) return { rule: "where", form: "What happened to " };
  if (says(t, HELD)) return { rule: "held", form: "What happens to " };
  return null;
}

// ---------- recompute from the view ----------
async function recompute(pos) {
  const wiki = new Wiki("data");
  await wiki.open("lotm");
  const final = await wiki.at(pos);
  assert.equal(final.pos, pos);
  const chapters = final.chapters.map((c) => c.chapter).filter((c) => c <= pos).sort((a, b) => a - b);
  assert(chapters.length > 0 && chapters.at(-1) === pos);
  // Every character's name at every chapter, read from the view at that chapter.
  const runs = new Map();
  for (const c of chapters) {
    const v = await wiki.at(c);
    for (const [id, e] of v.entities) {
      if (e.type !== "character") continue;
      assert(typeof e.name === "string" && e.name.trim(), "a character without a name at chapter " + c);
      if (!runs.has(id)) runs.set(id, []);
      const r = runs.get(id);
      if (!r.length || r.at(-1).name !== e.name) r.push({ name: e.name, from: c });
    }
  }
  const out = [];
  for (const [id, r] of runs) {
    r.forEach((s, i) => {
      if (!isDescription(s.name)) return;
      out.push({ key: "who|" + id + "|" + s.from, rule: "who", about: id, raised: s.from, answered: r[i + 1]?.from ?? null, form: "Who is " });
    });
  }
  for (const [id, e] of final.entities) {
    if (e.type !== "character" && e.type !== "item") continue;
    let open = null;
    for (const f of e.facts.filter((x) => x.slot === "status")) {
      assert(Number.isInteger(f.chapter) && f.chapter <= pos);
      const k = statusKind(f);
      if (open && k && k.rule === open.rule) continue;
      if (open) { open.answered = f.chapter; out.push(open); open = null; }
      if (k) open = { key: k.rule + "|" + id + "|" + f.chapter, rule: k.rule, about: id, raised: f.chapter, answered: null, form: k.form, text: f.text };
    }
    if (open) out.push(open);
  }
  return { out, names: new Map([...final.entities].map(([id, e]) => [id, e.name])) };
}

// ---------- what the page draws ----------
const dir = directions().find((d) => d.slug === "fog-loose-ends");
assert(dir, "fog-loose-ends is not in the registry");
let brokenText = null;
if (broken) {
  const src = readFileSync(join(here, "questions.js"), "utf8");
  brokenText = src.replace("if (HELD.test(t)) return", "if (false && HELD.test(t)) return");
  assert.notEqual(brokenText, src, "the held rule was not found in questions.js; the broken copy would equal the page");
}
async function shown(browser, base, pos) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "light", reducedMotion: "no-preference" });
  const page = await ctx.newPage();
  const requests = [], errors = [];
  page.on("request", (r) => requests.push(r.url()));
  page.on("pageerror", (e) => errors.push(String(e.message ?? e)));
  if (brokenText) {
    await page.route("**/directions/fog-loose-ends/questions.js*", (route) => route.fulfill({ status: 200, contentType: "text/javascript", body: brokenText }));
  }
  await page.addInitScript((p) => {
    localStorage.clear();
    localStorage.setItem("chapterwise:series", "lotm");
    localStorage.setItem("chapterwise:lotm:pos", String(p));
  }, pos);
  await page.goto(`${base}${dir.path}?series=lotm#/`, { waitUntil: "load" });
  await page.waitForFunction(() => document.documentElement.dataset.cwReady === "1", null, { timeout: 30000 });
  await page.waitForTimeout(500);
  const drawn = await page.evaluate(() => window.fogLooseEnds.shown());
  await page.evaluate(() => window.fogLooseEnds.setLoose(true));
  await page.waitForTimeout(400);
  const listed = await page.evaluate(() => window.fogLooseEnds.shown());
  await ctx.close();
  const data = requests.filter((u) => u.includes("/data/"));
  return { drawn, listed, errors, leaks: leaksIn(data, { lotm: pos }), dataRequests: data.length };
}

// ---------- compare ----------
const FORMS = ["Who is ", "Where is ", "What happened to ", "What happens to "];
const server = await createServer({ configFile: join(root, "vite.config.mjs"), server: { port: 5430, strictPort: false }, logLevel: "error" });
await server.listen();
const base = server.resolvedUrls.local[0].replace(/\/$/, "");
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
let total = 0, recomputedTotal = 0;
try {
  for (const pos of CHAPTERS) {
    const t0 = Date.now();
    const { out: expected, names } = await recompute(pos);
    recomputedTotal += expected.length;
    const by = (rule, open) => expected.filter((q) => q.rule === rule && (q.answered == null) === open).length;
    console.log(`chapter ${pos}, recomputed from the view (${((Date.now() - t0) / 1000).toFixed(1)} s): ` +
      ["who", "where", "held"].map((r) => `${r} ${by(r, true)} open, ${by(r, false)} answered`).join("; ") +
      ` (${expected.length} questions, ${expected.filter((q) => q.answered == null).length} open)`);
    if (listAll) {
      for (const q of [...expected].sort((a, b) => b.raised - a.raised)) {
        console.log(`  ${q.rule.padEnd(5)} ${String(q.raised).padStart(3)} -> ${q.answered == null ? "open" : String(q.answered).padStart(4)}  ${q.form}${names.get(q.about)}` +
          (q.text ? `  [${words(q.text).trim().slice(0, 110)}]` : ""));
      }
    }
    const run = await shown(browser, base, pos);
    const bad = [];
    for (const e of run.errors) bad.push("page error: " + e.slice(0, 160));
    for (const l of run.leaks) bad.push("LEAK " + l);
    const { drawn, listed } = run;
    assert.equal(drawn.pos, pos, "the page is not at the reader's chapter");
    assert(Array.isArray(drawn.questions) && Array.isArray(listed.listed));
    const page = new Map();
    for (const q of drawn.questions) {
      assert(typeof q.about === "string" && typeof q.rule === "string" && Number.isInteger(q.raised) && typeof q.asked === "string");
      assert(Number.isInteger(q.loose) && Number.isInteger(q.knot), "sample counts missing for " + q.id);
      assert(q.answered === null || Number.isInteger(q.answered));
      page.set(q.rule + "|" + q.about + "|" + q.raised, q);
    }
    let samples = 0;
    for (const q of expected) {
      const p = page.get(q.key);
      if (!p) { bad.push(`not drawn: ${q.form}${names.get(q.about)} (${q.rule}, raised ${q.raised})`); continue; }
      samples += p.loose + p.knot;
      if (p.answered !== q.answered) bad.push(`${p.asked}: answered ${p.answered} on the page, ${q.answered} recomputed`);
      if (q.answered == null ? !(p.loose > 0 && p.knot === 0) : !(p.knot > 0 && p.loose === 0)) {
        bad.push(`${p.asked}: drawn with ${p.loose} loose and ${p.knot} knot samples while ${q.answered == null ? "open" : "answered"}`);
      }
      if (!p.asked.startsWith(q.form) || !FORMS.some((f) => p.asked.startsWith(f))) bad.push(`${p.asked}: expected the form "${q.form.trim()} ..."`);
    }
    const keys = new Set(expected.map((q) => q.key));
    for (const [k, p] of page) if (!keys.has(k)) bad.push(`drawn but not recomputed: ${p.asked} (${k})`);
    const openKeys = new Set(expected.filter((q) => q.answered == null).map((q) => q.key));
    const listKeys = new Set(listed.listed.map((b) => {
      assert(typeof b.about === "string" && Number.isInteger(b.raised) && typeof b.rule === "string");
      return b.rule + "|" + b.about + "|" + b.raised;
    }));
    for (const k of openKeys) if (!listKeys.has(k)) bad.push("open but not in the loose-ends list: " + k);
    for (const k of listKeys) if (!openKeys.has(k)) bad.push("in the loose-ends list but not open: " + k);
    if (listed.listed.length !== listKeys.size) bad.push("the loose-ends list repeats a question");
    console.log(`chapter ${pos}, the page: ${drawn.questions.length} questions drawn (${drawn.questions.filter((q) => q.loose > 0).length} loose, ` +
      `${drawn.questions.filter((q) => q.knot > 0).length} knotted; ${samples} thread samples), ${listed.listed.length} in the loose-ends list; ` +
      `${run.dataRequests} data requests, ${run.leaks.length} leaked; mismatches ${bad.length}`);
    for (const b of bad.slice(0, 12)) console.log("  " + b);
    if (bad.length > 12) console.log(`  ... and ${bad.length - 12} more`);
    total += bad.length;
  }
} finally {
  await browser.close();
  await server.close();
}
console.log(`total: ${recomputedTotal} questions recomputed at chapters ${CHAPTERS.join(" and ")}${broken ? " against the broken copy" : ""}; mismatches ${total}`);
process.exit(total ? 1 : 0);
