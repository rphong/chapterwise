// Capture every front end at every review state, and gate each one on what it downloads.
//
//   node tools/capture.mjs                 screenshots + gate, contact sheets, then the gallery
//   node tools/capture.mjs --no-shots      gate only (what CI runs)
//   node tools/capture.mjs --only plain,gray-fog
//   node tools/capture.mjs --states recap,character
//   node tools/capture.mjs --control       positive control: injects a request for a later chapter's
//                                          data into every page; the run MUST fail
//   node tools/capture.mjs --dist          gate the static build in dist/ (what gets deployed) instead
//                                          of the dev server; never writes screenshots
//
// Two kinds of front end: "home" (the library, any book) and "book" (one series' theme).
// The gate: each state sets the reader's chapter per book, then records every network request the
// page makes. A request for a data block that ends after the reader's chapter in that book is a
// leak, whatever code made it. So is a page error, or a page that never sets
// <html data-cw-ready="1">. Any of them fails the run.
import { mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer, preview } from "vite";
import { chromium } from "@playwright/test";
import { blockInfo, leaksIn } from "./gate-requests.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const site = join(root, "site");
const dirs = join(site, "directions");

// Review states for a book theme, per series (the ids are that book's).
export const BOOK_STATES = {
  lotm: [
    { id: "recap", pos: 279, hash: "#/", label: "Refresher, reader at ch 279" },
    { id: "character", pos: 279, hash: "#/e/klein-moretti", label: "Major character" },
    { id: "place", pos: 279, hash: "#/e/tingen-city", label: "Place" },
    { id: "event", pos: 279, hash: "#/e/hunt-for-ray-bieber", label: "Event" },
    { id: "index", pos: 279, hash: "#/index?type=character", label: "Characters index" },
    { id: "chapter", pos: 279, hash: "#/ch/75", label: "Chapter page" },
    { id: "early", pos: 12, hash: "#/e/gray-eyed-inspector", label: "Early reader (ch 12): a name just learned" },
    { id: "gap", pos: 100, hash: "#/", label: "Reader inside a coverage gap (ch 100)" },
    { id: "onboarding", pos: null, hash: "#/", label: "First visit to the book, no chapter set" },
  ],
};
export const HOME_STATES = [
  { id: "first", positions: {}, label: "First visit: no book started" },
  { id: "early", positions: { lotm: 12 }, label: "One book started (ch 12)" },
  { id: "returning", positions: { lotm: 279, mini: 2 }, label: "Returning reader: ch 279 in one book, ch 2 in another" },
];
export const VIEWPORTS = [
  { id: "desktop", viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, isMobile: false },
  { id: "phone", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
];
// Which shots go on a direction's contact sheet.
const SHEET = {
  book: { desktop: ["recap", "character", "index", "chapter"], phone: ["recap", "character", "early", "onboarding"] },
  home: { desktop: ["returning", "first"], phone: ["returning", "early", "first"] },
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

export function directions() {
  const reg = existsSync(join(dirs, "directions.json"))
    ? JSON.parse(readFileSync(join(dirs, "directions.json"), "utf8")).directions
    : [];
  const plain = [
    { slug: "plain-home", kind: "home", title: "Plain home page", path: "/index.html", status: "baseline" },
    { slug: "plain", kind: "book", series: "lotm", title: "Plain book wiki", path: "/book.html", status: "baseline" },
  ];
  const built = reg.filter((d) => existsSync(join(dirs, d.slug, "index.html")));
  return [...plain, ...built.map((d) => ({ ...d, path: `/directions/${d.slug}/index.html` }))];
}

function statesFor(dir) {
  if (dir.kind === "home") return HOME_STATES.map((s) => ({ ...s, url: dir.path }));
  const list = BOOK_STATES[dir.series];
  if (!list) throw new Error(`${dir.slug}: no review states for series ${dir.series}`);
  return list.map((s) => ({
    ...s,
    positions: s.pos == null ? {} : { [dir.series]: s.pos },
    url: `${dir.path}?series=${dir.series}${s.hash}`,
  }));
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
  // A refused or missing file still counts: the request itself is the leak.
  const dataReqs = requests.filter((u) => u.includes("/data/"));
  const leaks = leaksIn(dataReqs, state.positions);
  let shot = null;
  if (opts.shots) {
    const name = `${state.id}-${vp.id}.png`;
    const out = join(dirs, dir.slug, "shots");
    mkdirSync(out, { recursive: true });
    await page.screenshot({ path: join(out, name) });
    shot = name;
  }
  await ctx.close();
  const ends = dataReqs.map(blockInfo).filter(Boolean);
  return {
    slug: dir.slug, kind: dir.kind, state: state.id, viewport: vp.id, ready, errors, leaks, shot,
    positions: state.positions, data_requests: dataReqs.length,
    max_block_end: Object.fromEntries([...new Set(ends.map((b) => b.sid))].map((sid) =>
      [sid, Math.max(...ends.filter((b) => b.sid === sid).map((b) => b.end))])),
  };
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const bad = (r) => !r.ready || r.errors.length > 0 || r.leaks.length > 0;

// One image per direction with its key screens, for reviewing on a phone.
async function contactSheet(browser, base, dir, results) {
  const pick = SHEET[dir.kind];
  const have = (state, vp) => results.find((r) => r.slug === dir.slug && r.state === state && r.viewport === vp && r.shot);
  const img = (state, vp) => have(state, vp) ? `<img src="${base}/directions/${dir.slug}/shots/${state}-${vp}.png">` : "";
  const html = `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;padding:18px;background:#15151a;color:#eee;font:15px/1.3 system-ui,sans-serif;width:1500px}
    h1{font-size:22px;margin:0 0 4px}p{margin:0 0 14px;color:#aaa}
    .d{display:grid;grid-template-columns:1fr 1fr;gap:10px}.d img{width:100%;display:block}
    .p{display:flex;gap:10px;margin-top:10px}.p img{width:calc((100% - ${(pick.phone.length - 1) * 10}px)/${pick.phone.length});display:block}
  </style><h1>${esc(dir.title)}</h1><p>${esc(dir.slug)} · ${esc(dir.kind === "home" ? "home page" : `book theme · ${dir.series}`)}${dir.techniques ? ` · ${esc(dir.techniques.join(", "))}` : ""}</p>
  <div class="d">${pick.desktop.map((s) => img(s, "desktop")).join("")}</div>
  <div class="p">${pick.phone.map((s) => img(s, "phone")).join("")}</div>`;
  const ctx = await browser.newContext({ viewport: { width: 1536, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.setContent(html, { waitUntil: "load" });
  await page.screenshot({ path: join(dirs, dir.slug, "shots", "sheet.jpg"), fullPage: true, type: "jpeg", quality: 82 });
  await ctx.close();
}

function gallery(results, ds) {
  const liveHref = (d, s) => (d.slug === "plain-home" ? "../index.html" : d.slug === "plain" ? `../book.html?series=${d.series}${s.hash ?? ""}`
    : `${d.slug}/index.html${d.kind === "book" ? `?series=${d.series}${s.hash ?? ""}` : ""}`);
  const cell = (d, s, vp) => {
    const r = results.find((x) => x.slug === d.slug && x.state === s.id && x.viewport === vp);
    if (!r?.shot) return "<td></td>";
    return `<td class="${bad(r) ? "bad" : ""}"><a href="${esc(liveHref(d, s))}"><img loading="lazy" src="${esc(d.slug)}/shots/${esc(r.shot)}" alt=""></a>${bad(r) ? `<p>${esc([!r.ready && "not ready", ...r.errors, ...r.leaks.map((l) => `LEAK ${l}`)].filter(Boolean).join("; "))}</p>` : ""}</td>`;
  };
  const section = (kind, title) => {
    const cols = ds.filter((d) => d.kind === kind && results.some((r) => r.slug === d.slug));
    if (!cols.length) return "";
    const states = kind === "home" ? HOME_STATES : BOOK_STATES[cols[0].series];
    const head = cols.map((d) => `<th><b>${esc(d.title)}</b><br><span>${esc(d.slug)}${d.model ? ` · ${esc(d.model)}` : ""} · ${esc(d.status ?? "")}</span>${d.techniques ? `<br><span>${esc(d.techniques.join(", "))}</span>` : ""}</th>`).join("");
    const table = (vp) => `<div class="wrap ${vp}"><table><thead><tr><th class="state">${vp}</th>${head}</tr></thead><tbody>${states.map((s) =>
      `<tr><th class="state">${esc(s.label)}</th>${cols.map((d) => cell(d, s, vp)).join("")}</tr>`).join("\n")}</tbody></table></div>`;
    return `<h2>${esc(title)}</h2>${table("desktop")}${table("phone")}`;
  };
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Chapterwise · design directions</title>
<style>
body{margin:0;font:14px/1.4 system-ui,sans-serif;background:#111;color:#ddd}
header{padding:16px 20px}h1{margin:0 0 4px;font-size:18px}header p{margin:0;color:#999}h2{padding:0 20px;font-size:16px}
.wrap{overflow:auto;margin-bottom:18px}table{border-collapse:collapse}
th,td{border:1px solid #333;padding:6px;vertical-align:top}
thead th{position:sticky;top:0;background:#1b1b1b;text-align:left;min-width:300px}
th span{color:#999;font-weight:normal;font-size:12px}
th.state{position:sticky;left:0;background:#1b1b1b;min-width:120px;width:150px;text-align:left;font-weight:normal}
img{display:block;width:300px;height:auto}.phone img{width:150px}.phone thead th{min-width:150px}
td.bad{outline:3px solid #e33}td.bad p{color:#f88;margin:4px 0 0;font-size:12px;max-width:300px}
a{color:#9cf}
</style></head><body>
<header><h1>Chapterwise · design directions</h1>
<p>Generated by <code>npm run capture</code> on ${esc(new Date().toISOString())}. Every cell passed the spoiler gate unless outlined red. Click a shot to open that design live.</p></header>
${section("home", "Home page (the library)")}
${section("book", "Book themes · Lord of the Mysteries")}
</body></html>
`;
}

async function main() {
  const opts = args();
  const data = opts.dist ? join(root, "dist", "data") : join(site, "data");
  if (!existsSync(join(data, "lotm", "manifest.json"))) {
    console.error(opts.dist ? "dist/ is missing: run node tools/build-preview.mjs"
      : "site/data is missing: run python -m chapterwise build --series data/lotm tests/fixtures/mini --out site/data");
    process.exit(2);
  }
  const configFile = join(root, "vite.config.mjs");
  const server = opts.dist
    ? await preview({ configFile, preview: { port: 5299, strictPort: false }, logLevel: "error" })
    : await createServer({ configFile, server: { port: 5199, strictPort: false }, logLevel: "error" });
  if (!opts.dist) await server.listen();
  const base = server.resolvedUrls.local[0].replace(/\/$/, "");
  const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
  const all = directions();
  const chosen = all.filter((d) => !opts.only || opts.only.includes(d.slug));
  const results = [];
  try {
    for (const dir of chosen) {
      if (opts.shots) rmSync(join(dirs, dir.slug, "shots"), { recursive: true, force: true });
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
        }
      }
      if (opts.shots) {
        writeFileSync(join(dirs, dir.slug, "shots", "report.json"), JSON.stringify(results.filter((r) => r.slug === dir.slug), null, 1));
        await contactSheet(browser, base, dir, results);
      }
    }
  } finally {
    await browser.close();
    await server.close();
  }
  // The gallery lists every direction that has shots on disk, not only the ones captured now.
  if (opts.shots) {
    const prior = all.filter((d) => !chosen.includes(d)).flatMap((d) => {
      const f = join(dirs, d.slug, "shots", "report.json");
      return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : [];
    });
    writeFileSync(join(dirs, "index.html"), gallery([...prior, ...results], all));
  }
  const failed = results.filter(bad);
  const leaks = results.reduce((n, r) => n + r.leaks.length, 0);
  console.log(`\n${results.length} capture(s): ${results.length - failed.length} passed, ${failed.length} failed; ${leaks} leaked request(s)`);
  if (opts.shots) console.log(`gallery: ${join(dirs, "index.html")}`);
  process.exit(failed.length ? 1 : 0);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
