// Capture every front end at every review state, and gate each one on what it downloads.
//
//   node tools/capture.mjs                 screenshots + gate, then one contact sheet per front end
//   node tools/capture.mjs --no-shots      gate only (what CI runs)
//   node tools/capture.mjs --only atlas,plain
//   node tools/capture.mjs --states recap,character
//   node tools/capture.mjs --control       positive control: injects a request for a later chapter's
//                                          data into every page; the run MUST fail
//   node tools/capture.mjs --dist          gate the static build in dist/ (what gets deployed) instead
//                                          of the dev server; never writes screenshots
//
// The front ends are listed in frontEnds() below, of two kinds: "book" (one series, named in the URL) and
// "home" (the site root as a reader arrives, where storage decides which book opens).
// The gate: each state sets the reader's chapter per book, then records every network request the
// page makes. A request for a data block that ends after the reader's chapter in that book is a
// leak, whatever code made it. So is a page error, a page that never sets <html data-cw-ready="1">, or a
// page without the element its state expects (tools/review-states.mjs). Any of them fails the run.
//
// Each capture is also measured (text size, line length, tap targets, sideways overflow, fonts in use):
// facts a vision model cannot read off a downscaled screenshot. They print as "warn" lines and never fail a run.
// Screenshots, report.json and the contact sheet go to review/<slug>/shots/ (review/ is not tracked).
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer, preview } from "vite";
import { chromium } from "@playwright/test";
import { blockInfo, leaksIn } from "./gate-requests.mjs";
import { statesFor } from "./review-states.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const site = join(root, "site");
// Capture output of one front end: shots/, history/ (the contact sheet of every full capture) and strips/
// (tools/filmstrip.mjs).
export const reviewDir = (slug) => join(root, "review", slug);

export const VIEWPORTS = [
  { id: "desktop", viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, isMobile: false },
  { id: "phone", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
];
// Which shots go on each front end's contact sheet.
const SHEET = {
  atlas: { desktop: ["recap", "early", "f1", "f2", "f3", "f4"], phone: ["recap", "early", "ahead", "onboarding", "f2", "f3"] },
  home: { desktop: ["returning", "first"], phone: ["returning", "early", "first"] },
  plain: { desktop: ["recap", "character", "index", "chapter"], phone: ["recap", "character", "early", "onboarding"] },
};

function args() {
  const a = process.argv.slice(2);
  const val = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : null; };
  return {
    shots: !a.includes("--no-shots") && !a.includes("--dist"),
    dist: a.includes("--dist"),
    control: a.includes("--control"),
    only: val("--only")?.split(",").filter(Boolean) ?? null,
    states: val("--states")?.split(",").filter(Boolean) ?? null,
  };
}

// The front ends. "atlas" and "home" are one page (site/index.html, code in site/atlas/): "atlas" opens it with
// the book in the URL, "home" opens the bare root as a reader arrives. "plain" is the plain book wiki, the text
// version and the test baseline. history: keep every full capture's contact sheet.
export function frontEnds() {
  return [
    { slug: "atlas", kind: "book", series: "lotm", title: "Previously On", path: "/index.html", history: true },
    { slug: "home", kind: "home", title: "Previously On, no book in the URL", path: "/index.html" },
    { slug: "plain", kind: "book", series: "lotm", title: "Plain book wiki", path: "/book.html" },
  ];
}

// Runs inside the page. Self-contained: it is sent to the browser as source.
function measureInPage() {
  const vw = innerWidth, vh = innerHeight;
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw) return false;
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) < 0.05) return false;
    }
    return true;
  };
  const squash = (t) => t.replace(/\s+/g, " ").trim();
  const own = new Map(); // element -> characters in its own text nodes
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let seen = 0;
  for (let n = walker.nextNode(); n && seen < 8000; n = walker.nextNode(), seen++) {
    const len = squash(n.nodeValue).length;
    const el = n.parentElement;
    if (!len || !el || el.closest("script,style,noscript,title,desc,[aria-hidden='true']")) continue;
    own.set(el, (own.get(el) ?? 0) + len);
  }
  const fonts = new Map();
  const reading = [];
  let chars = 0, tiny = 0, lineChars = 0;
  for (const [el, len] of own) {
    if (!shown(el)) continue;
    const cs = getComputedStyle(el);
    const px = parseFloat(cs.fontSize);
    const family = cs.fontFamily.split(",")[0].trim().replace(/^["']|["']$/g, "");
    fonts.set(family, (fonts.get(family) ?? 0) + len);
    chars += len;
    if (px < 12) tiny += len;
    if (len < 80) continue; // below this it is a label, not running text
    reading.push(px);
    const range = document.createRange();
    range.selectNodeContents(el);
    const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top / (px * 0.6)))).size;
    if (lines >= 2) lineChars = Math.max(lineChars, Math.round(squash(el.textContent).length / lines));
  }
  let targets = 0, small = 0, smallest = null;
  const controls = 'a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="link"], [role="tab"]';
  for (const el of document.querySelectorAll(controls)) {
    if (!shown(el)) continue;
    if (el.tagName === "A" && getComputedStyle(el).display === "inline"
      && squash(el.parentElement?.textContent ?? "").length > squash(el.textContent).length + 12) continue; // a link inside a sentence
    const r = el.getBoundingClientRect();
    const m = Math.min(r.width, r.height);
    targets++;
    if (m < 43.5) { small++; smallest = smallest == null ? m : Math.min(smallest, m); }
  }
  reading.sort((a, b) => a - b);
  return {
    overflowX: Math.max(0, document.documentElement.scrollWidth - vw),
    chars, tinyShare: chars ? tiny / chars : 0,
    readingMin: reading.length ? reading[0] : null,
    readingMedian: reading.length ? reading[Math.floor(reading.length / 2)] : null,
    lineChars, targets, smallTargets: small, smallestTarget: smallest,
    fonts: [...fonts].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([f, n]) => [f, chars ? n / chars : 0]),
    canvases: document.querySelectorAll("canvas").length, svgs: document.querySelectorAll("svg").length,
  };
}

const DEFAULT_FONT = /^(system-ui|-apple-system|blinkmacsystemfont|segoe ui|arial|helvetica( neue)?|inter|roboto|open sans|lato|sans-serif|serif|times( new roman)?|georgia)$/i;
export function warningsFor(m, vp) {
  if (!m) return [];
  if (m.error) return [`could not measure the page: ${m.error}`];
  const w = [];
  if (m.overflowX > 1) w.push(`page is ${m.overflowX}px wider than the screen`);
  if (m.readingMin != null && m.readingMin < 15.5) w.push(`running text as small as ${m.readingMin}px (16 or more)`);
  if (m.tinyShare > 0.05) w.push(`${Math.round(m.tinyShare * 100)}% of visible text is under 12px`);
  if (m.lineChars > 95) w.push(`lines of about ${m.lineChars} characters (45 to 85 reads best)`);
  if (vp.isMobile && m.smallTargets > 0) w.push(`${m.smallTargets} of ${m.targets} tap targets under 44px (smallest ${Math.round(m.smallestTarget)}px)`);
  const plain = m.fonts.filter(([f]) => DEFAULT_FONT.test(f));
  const share = plain.reduce((n, [, x]) => n + x, 0);
  if (share > 0.5) w.push(`${Math.round(share * 100)}% of text is set in a default font (${plain.map(([f]) => f).join(", ")})`);
  return w;
}

function keepHistory(dir) {
  const hist = join(reviewDir(dir.slug), "history");
  mkdirSync(hist, { recursive: true });
  const n = readdirSync(hist).filter((f) => /^\d+-sheet\.jpg$/.test(f)).length + 1;
  copyFileSync(join(reviewDir(dir.slug), "shots", "sheet.jpg"), join(hist, `${String(n).padStart(2, "0")}-sheet.jpg`));
}

async function captureOne(browser, base, dir, state, vp, opts) {
  const ctx = await browser.newContext({ ...vp, colorScheme: "light", reducedMotion: "no-preference" });
  const page = await ctx.newPage();
  const requests = [];
  const errors = [];
  page.on("request", (r) => requests.push(r.url()));
  page.on("pageerror", (e) => errors.push(String(e.message ?? e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()}`); });
  await page.addInitScript((positions) => {
    localStorage.clear();
    const ids = Object.keys(positions);
    if (ids.length) localStorage.setItem("chapterwise:series", ids[0]);
    for (const id of ids) localStorage.setItem(`chapterwise:${id}:pos`, String(positions[id]));
  }, state.positions);
  if (opts.control) {
    const sid = dir.series ?? "lotm";
    const n = String((state.positions[sid] ?? 0) + 1).padStart(4, "0");
    await page.addInitScript((u) => { window.addEventListener("load", () => { fetch(u).catch(() => {}); }); },
      `${base}/data/${sid}/b1/${n}.json`);
  }
  let ready = true;
  await page.goto(`${base}${state.url}`, { waitUntil: "load" });
  try {
    await page.waitForFunction(() => document.documentElement.dataset.cwReady === "1", null, { timeout: 20000 });
  } catch {
    ready = false;
  }
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.waitForTimeout(1200); // let entrance motion settle
  // A state added for one kind of screen must still show it, or the gate is checking some other page.
  if (ready && state.expect && !(await page.locator(state.expect).first().isVisible())) {
    errors.push(`no visible ${state.expect}: the ${state.id} state no longer shows the screen it was added for`);
  }
  const lint =await page.evaluate(measureInPage).catch((e) => ({ error: String(e.message ?? e).slice(0, 160) }));
  // A refused or missing file still counts: the request itself is the leak.
  const dataReqs = requests.filter((u) => u.includes("/data/"));
  const leaks = leaksIn(dataReqs, state.positions);
  let shot = null;
  if (opts.shots) {
    const name = `${state.id}-${vp.id}.png`;
    const out = join(reviewDir(dir.slug), "shots");
    mkdirSync(out, { recursive: true });
    await page.screenshot({ path: join(out, name) });
    shot = name;
  }
  await ctx.close();
  const ends = dataReqs.map(blockInfo).filter(Boolean);
  return {
    slug: dir.slug, kind: dir.kind, state: state.id, viewport: vp.id, ready, errors, leaks, shot,
    lint, warnings: warningsFor(lint, vp),
    positions: state.positions, data_requests: dataReqs.length,
    max_block_end: Object.fromEntries([...new Set(ends.map((b) => b.sid))].map((sid) =>
      [sid, Math.max(...ends.filter((b) => b.sid === sid).map((b) => b.end))])),
  };
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const bad = (r) => !r.ready || r.errors.length > 0 || r.leaks.length > 0;

// One image per front end with its key screens, for reviewing on a phone.
async function contactSheet(browser, dir, results) {
  const pick = SHEET[dir.slug];
  const shots = join(reviewDir(dir.slug), "shots");
  const have = (state, vp) => results.find((r) => r.slug === dir.slug && r.state === state && r.viewport === vp && r.shot);
  // review/ is outside the web root, so each shot goes into the page as a data URL.
  const img = (state, vp) => have(state, vp)
    ? `<img src="data:image/png;base64,${readFileSync(join(shots, `${state}-${vp}.png`)).toString("base64")}">` : "";
  const html = `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;padding:18px;background:#15151a;color:#eee;font:15px/1.3 system-ui,sans-serif;width:1500px}
    h1{font-size:22px;margin:0 0 4px}p{margin:0 0 14px;color:#aaa}
    .d{display:grid;grid-template-columns:1fr 1fr;gap:10px}.d img{width:100%;display:block}
    .p{display:flex;gap:10px;margin-top:10px}.p img{width:calc((100% - ${(pick.phone.length - 1) * 10}px)/${pick.phone.length});display:block}
  </style><h1>${esc(dir.title)}</h1><p>${esc(dir.slug)} · ${esc(dir.kind === "home" ? "site root, no book in the URL" : `book · ${dir.series}`)} · ${esc(dir.path)}</p>
  <div class="d">${pick.desktop.map((s) => img(s, "desktop")).join("")}</div>
  <div class="p">${pick.phone.map((s) => img(s, "phone")).join("")}</div>`;
  const ctx = await browser.newContext({ viewport: { width: 1536, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.setContent(html, { waitUntil: "load" });
  await page.screenshot({ path: join(shots, "sheet.jpg"), fullPage: true, type: "jpeg", quality: 82 });
  await ctx.close();
}

async function main() {
  const opts = args();
  const data = opts.dist ? join(root, "dist", "data") : join(site, "data");
  if (!existsSync(join(data, "lotm", "manifest.json"))) {
    console.error(opts.dist ? "dist/ is missing: run node tools/build-preview.mjs"
      : "site/data is missing: run python -m chapterwise build --series data/lotm tests/fixtures/mini --out site/data");
    process.exit(2);
  }
  const all = frontEnds();
  // A name that matches nothing would capture nothing and pass.
  const unknown = (opts.only ?? []).filter((s) => !all.some((d) => d.slug === s));
  if (unknown.length) {
    console.error(`no front end named ${unknown.join(", ")}; the front ends are ${all.map((d) => d.slug).join(", ")}`);
    process.exit(2);
  }
  const configFile = join(root, "vite.config.mjs");
  const server = opts.dist
    ? await preview({ configFile, preview: { port: 5299, strictPort: false }, logLevel: "error" })
    : await createServer({ configFile, server: { port: 5199, strictPort: false }, logLevel: "error" });
  if (!opts.dist) await server.listen();
  const base = server.resolvedUrls.local[0].replace(/\/$/, "");
  const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
  const chosen = all.filter((d) => !opts.only || opts.only.includes(d.slug));
  const results = [];
  try {
    for (const dir of chosen) {
      if (opts.shots) rmSync(join(reviewDir(dir.slug), "shots"), { recursive: true, force: true });
      for (const state of statesFor(dir).filter((s) => !opts.states || opts.states.includes(s.id))) {
        for (const vp of VIEWPORTS) {
          const r = await captureOne(browser, base, dir, state, vp, opts);
          results.push(r);
          const why = [!r.ready && "NOT READY", r.errors.length && `${r.errors.length} error(s)`, r.leaks.length && `${r.leaks.length} LEAK(S)`].filter(Boolean);
          const at = Object.entries(r.positions).map(([k, v]) => `${k}@${v}`).join(",") || "none";
          const got = Object.entries(r.max_block_end).map(([k, v]) => `${k}<=${v}`).join(",") || "no blocks";
          console.log(`${bad(r) ? "FAIL" : "ok  "} ${dir.slug.padEnd(20)} ${state.id.padEnd(10)} ${vp.id.padEnd(7)} reader ${at.padEnd(18)} fetched ${got} ${why.join(", ")}`);
          for (const e of r.errors.slice(0, 3)) console.log(`       ${e.slice(0, 220)}`);
          for (const l of r.leaks) console.log(`       LEAK ${l}`);
          for (const w of r.warnings) console.log(`       warn ${w}`);
        }
      }
      if (opts.shots) {
        writeFileSync(join(reviewDir(dir.slug), "shots", "report.json"), JSON.stringify(results.filter((r) => r.slug === dir.slug), null, 1));
        await contactSheet(browser, dir, results);
        // Every full capture keeps its sheet: a later round is not always the better one.
        if (!opts.states && dir.history) {
          try { keepHistory(dir); } catch (e) { console.log(`       note: history not kept (${e.message})`); }
        }
      }
    }
  } finally {
    await browser.close();
    await server.close();
  }
  const failed = results.filter(bad);
  const leaks = results.reduce((n, r) => n + r.leaks.length, 0);
  const warned = results.reduce((n, r) => n + r.warnings.length, 0);
  if (warned) console.log(`\n${warned} design warning(s) above: measured facts, not failures`);
  console.log(`\n${results.length} capture(s): ${results.length - failed.length} passed, ${failed.length} failed; ${leaks} leaked request(s)`);
  process.exit(failed.length ? 1 : 0);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
