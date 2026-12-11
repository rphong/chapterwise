// Capture every design direction at every review state, and gate each one on what it downloads.
//
//   node tools/capture.mjs                 screenshots + gate, then writes the gallery
//   node tools/capture.mjs --no-shots      gate only (what CI runs)
//   node tools/capture.mjs --only plain,ink-and-fog
//   node tools/capture.mjs --control       positive control: injects a request for a later chapter's
//                                          data into every page; the run MUST fail
//
// The gate: each state sets the reader's chapter, then records every network request the page makes.
// A request for a data block that ends after that chapter is a leak, whatever code made it. So is a
// page error, or a page that never sets <html data-cw-ready="1">. Any of them fails the run.
import { mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { chromium } from "@playwright/test";
import { blockEnd, leaksIn } from "./gate-requests.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const site = join(root, "site");
const dirs = join(site, "directions");

export const STATES = [
  { id: "recap", pos: 279, hash: "#/", label: "Refresher, reader at ch 279" },
  { id: "character", pos: 279, hash: "#/e/klein-moretti", label: "Major character" },
  { id: "place", pos: 279, hash: "#/e/tingen-city", label: "Place" },
  { id: "event", pos: 279, hash: "#/e/hunt-for-ray-bieber", label: "Event" },
  { id: "index", pos: 279, hash: "#/index?type=character", label: "Characters index" },
  { id: "chapter", pos: 279, hash: "#/ch/75", label: "Chapter page" },
  { id: "early", pos: 12, hash: "#/e/gray-eyed-inspector", label: "Early reader (ch 12): a name just learned" },
  { id: "gap", pos: 100, hash: "#/", label: "Reader inside a coverage gap (ch 100)" },
  { id: "onboarding", pos: null, hash: "#/", label: "First visit, no chapter set" },
];
export const VIEWPORTS = [
  { id: "desktop", viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, isMobile: false },
  { id: "phone", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
];
const SID = "lotm";

function args() {
  const a = process.argv.slice(2);
  const val = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : null; };
  return {
    shots: !a.includes("--no-shots"),
    control: a.includes("--control"),
    only: val("--only")?.split(",").filter(Boolean) ?? null,
    states: val("--states")?.split(",").filter(Boolean) ?? null,
  };
}

export function directions() {
  const reg = existsSync(join(dirs, "directions.json"))
    ? JSON.parse(readFileSync(join(dirs, "directions.json"), "utf8")).directions
    : [];
  const plain = { slug: "plain", title: "Plain proof of concept", path: "/index.html", status: "baseline", schemes: ["light"] };
  return [plain, ...reg.map((d) => ({ schemes: ["light"], ...d, path: `/directions/${d.slug}/index.html` }))];
}

async function captureOne(browser, base, dir, state, vp, opts, scheme) {
  const ctx = await browser.newContext({ ...vp, colorScheme: scheme, reducedMotion: "no-preference" });
  const page = await ctx.newPage();
  const requests = [];
  const errors = [];
  page.on("request", (r) => requests.push(r.url()));
  page.on("pageerror", (e) => errors.push(String(e.message ?? e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()}`); });
  await page.addInitScript(({ sid, pos }) => {
    localStorage.clear();
    localStorage.setItem("chapterwise:series", sid);
    if (pos != null) localStorage.setItem(`chapterwise:${sid}:pos`, String(pos));
  }, { sid: SID, pos: state.pos });
  if (opts.control) {
    const n = String((state.pos ?? 0) + 1).padStart(4, "0");
    await page.addInitScript((u) => { window.addEventListener("load", () => { fetch(u).catch(() => {}); }); },
      `${base}/data/${SID}/b1/${n}.json`);
  }
  let ready = true;
  await page.goto(`${base}${dir.path}${state.hash}`, { waitUntil: "load" });
  try {
    await page.waitForFunction(() => document.documentElement.dataset.cwReady === "1", null, { timeout: 20000 });
  } catch {
    ready = false;
  }
  await page.waitForTimeout(900); // let entrance motion settle
  // 404s on the control's injected request still count: the request itself is the leak.
  const dataReqs = requests.filter((u) => u.includes("/data/"));
  const leaks = leaksIn(dataReqs, state.pos, SID);
  let shot = null;
  if (opts.shots) {
    const name = `${state.id}-${vp.id}${scheme === "dark" ? "-dark" : ""}.png`;
    const out = join(dirs, dir.slug, "shots");
    mkdirSync(out, { recursive: true });
    await page.screenshot({ path: join(out, name) });
    shot = name;
  }
  await ctx.close();
  return {
    state: state.id, viewport: vp.id, scheme, ready, errors, leaks, shot,
    data_requests: dataReqs.length,
    max_block_end: Math.max(0, ...dataReqs.map((u) => blockEnd(u, SID) ?? 0)),
  };
}

function gallery(results) {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const ds = directions().filter((d) => results.some((r) => r.slug === d.slug));
  const cell = (d, s, vp) => {
    const r = results.find((x) => x.slug === d.slug && x.state === s.id && x.viewport === vp && x.scheme === "light");
    if (!r?.shot) return "<td></td>";
    const bad = !r.ready || r.errors.length || r.leaks.length;
    const href = `${d.slug === "plain" ? "../index.html" : `${d.slug}/index.html`}${s.hash}`;
    return `<td class="${bad ? "bad" : ""}"><a href="${esc(href)}"><img loading="lazy" src="${esc(d.slug)}/shots/${esc(r.shot)}" alt=""></a>${bad ? `<p>${esc([!r.ready && "not ready", ...r.errors, ...r.leaks.map((l) => `LEAK ${l}`)].filter(Boolean).join("; "))}</p>` : ""}</td>`;
  };
  const head = ds.map((d) => `<th><b>${esc(d.title)}</b><br><span>${esc(d.slug)}${d.model ? ` · ${esc(d.model)}` : ""} · ${esc(d.status ?? "")}</span>${d.techniques ? `<br><span>${esc(d.techniques.join(", "))}</span>` : ""}</th>`).join("");
  const rows = (vp) => STATES.map((s) => `<tr><th class="state">${esc(s.label)}<br><code>${esc(s.hash)}</code></th>${ds.map((d) => cell(d, s, vp)).join("")}</tr>`).join("\n");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Chapterwise · design directions</title>
<style>
body{margin:0;font:14px/1.4 system-ui,sans-serif;background:#111;color:#ddd}
header{padding:16px 20px}h1{margin:0 0 4px;font-size:18px}header p{margin:0;color:#999}
nav a{color:#9cf;margin-right:12px}
.wrap{overflow:auto}table{border-collapse:collapse}
th,td{border:1px solid #333;padding:6px;vertical-align:top}
thead th{position:sticky;top:0;background:#1b1b1b;text-align:left;min-width:300px}
th span{color:#999;font-weight:normal;font-size:12px}
th.state{position:sticky;left:0;background:#1b1b1b;width:170px;text-align:left;font-weight:normal}
img{display:block;width:300px;height:auto}
.phone img{width:150px}
td.bad{outline:3px solid #e33}td.bad p{color:#f88;margin:4px 0 0;font-size:12px;max-width:300px}
code{color:#aaa;font-size:11px}
</style></head><body>
<header><h1>Design directions</h1>
<p>Generated by <code>npm run capture</code> on ${esc(new Date().toISOString())}. Every cell passed the spoiler gate unless outlined red. Click a shot to open it live.</p>
<nav><a href="#desktop">Desktop</a><a href="#phone">Phone</a></nav></header>
<h2 id="desktop" style="padding:0 20px">Desktop 1440×900</h2>
<div class="wrap"><table><thead><tr><th class="state"></th>${head}</tr></thead><tbody>${rows("desktop")}</tbody></table></div>
<h2 id="phone" style="padding:0 20px">Phone 390×844</h2>
<div class="wrap phone"><table><thead><tr><th class="state"></th>${head}</tr></thead><tbody>${rows("phone")}</tbody></table></div>
</body></html>
`;
}

async function main() {
  const opts = args();
  if (!existsSync(join(site, "data", SID, "manifest.json"))) {
    console.error("site/data is missing: run python -m chapterwise build --series data/lotm tests/fixtures/mini --out site/data");
    process.exit(2);
  }
  const server = await createServer({ configFile: join(root, "vite.config.mjs"), server: { port: 5199, strictPort: false }, logLevel: "error" });
  await server.listen();
  const base = server.resolvedUrls.local[0].replace(/\/$/, "");
  const browser = await chromium.launch();
  const results = [];
  try {
    for (const dir of directions().filter((d) => !opts.only || opts.only.includes(d.slug))) {
      if (opts.shots) rmSync(join(dirs, dir.slug, "shots"), { recursive: true, force: true });
      for (const state of STATES.filter((s) => !opts.states || opts.states.includes(s.id))) {
        for (const vp of VIEWPORTS) {
          for (const scheme of dir.schemes) {
            const r = { slug: dir.slug, ...(await captureOne(browser, base, dir, state, vp, opts, scheme)) };
            results.push(r);
            const bad = [!r.ready && "NOT READY", r.errors.length && `${r.errors.length} error(s)`, r.leaks.length && `${r.leaks.length} LEAK(S)`].filter(Boolean);
            console.log(`${bad.length ? "FAIL" : "ok  "} ${dir.slug.padEnd(22)} ${state.id.padEnd(10)} ${vp.id.padEnd(7)} ${scheme.padEnd(5)} data=${r.data_requests} max_block_end=${r.max_block_end} pos=${state.pos ?? "-"} ${bad.join(", ")}`);
            for (const e of r.errors.slice(0, 3)) console.log(`       ${e.slice(0, 200)}`);
            for (const l of r.leaks) console.log(`       LEAK ${l}`);
          }
        }
      }
    }
  } finally {
    await browser.close();
    await server.close();
  }
  for (const slug of new Set(results.map((r) => r.slug))) {
    if (opts.shots) writeFileSync(join(dirs, slug, "shots", "report.json"), JSON.stringify(results.filter((r) => r.slug === slug), null, 1));
  }
  if (opts.shots) writeFileSync(join(dirs, "index.html"), gallery(results));
  const failed = results.filter((r) => !r.ready || r.errors.length || r.leaks.length);
  const leaks = results.reduce((n, r) => n + r.leaks.length, 0);
  console.log(`\n${results.length} capture(s): ${results.length - failed.length} passed, ${failed.length} failed; ${leaks} leaked request(s)`);
  if (opts.shots) console.log(`gallery: ${join(dirs, "index.html")}`);
  process.exit(failed.length ? 1 : 0);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
