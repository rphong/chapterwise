// The spoiler gate against a deployed site: the same readers and review states as tools/capture.mjs, but on
// the real origin, with its redirects, headers and caching.
//
//   node tools/gate-live.mjs --base https://<host> --only atlas,home,plain [--control] [--states a,b]
//
// For every chosen front end, review state and screen size it opens the live page as that reader, waits for
// cwReady, and records every request. A request for a data block past the reader's chapter, a page error or
// a page that never becomes ready fails the run. --control plants such a request in every page: the run
// must then fail (exit 1), which proves the gate can see a leak on that origin.
// --only is required: frontEnds() in tools/capture.mjs says what this tree has, not what was deployed there.
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { blockInfo, leaksIn } from "./gate-requests.mjs";
import { frontEnds, VIEWPORTS } from "./capture.mjs";
import { statesFor } from "./review-states.mjs";

function args() {
  const a = process.argv.slice(2);
  const val = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : null; };
  return {
    base: val("--base")?.replace(/\/$/, "") ?? null,
    only: val("--only")?.split(",").filter(Boolean) ?? null,
    states: val("--states")?.split(",").filter(Boolean) ?? null,
    control: a.includes("--control"),
  };
}

async function visit(browser, base, dir, state, vp, control) {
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
  let planted = null;
  if (control) {
    const sid = dir.series ?? "lotm";
    planted = `${base}/data/${sid}/b1/${String((state.positions[sid] ?? 0) + 1).padStart(4, "0")}.json`;
    await page.addInitScript((u) => { window.addEventListener("load", () => { fetch(u).catch(() => {}); }); }, planted);
  }
  let ready = true;
  let status = null;
  try {
    const res = await page.goto(`${base}${state.url}`, { waitUntil: "load", timeout: 45000 });
    status = res?.status() ?? null;
    await page.waitForFunction(() => document.documentElement.dataset.cwReady === "1", null, { timeout: 30000 });
  } catch {
    ready = false;
  }
  await page.waitForTimeout(1200);
  const landed = page.url();
  await ctx.close();
  // A page error caused only by the planted request's 404 is the control working, not a fault of the page.
  const real = errors.filter((e) => !(planted && e.includes("404")));
  const dataReqs = requests.filter((u) => u.includes("/data/"));
  const ends = dataReqs.map(blockInfo).filter(Boolean);
  const sids = [...new Set(ends.map((b) => b.sid))];
  return {
    ready, status, landed, errors: real, leaks: leaksIn(dataReqs, state.positions), data_requests: dataReqs.length,
    max_block_end: Object.fromEntries(sids.map((sid) => [sid, Math.max(...ends.filter((b) => b.sid === sid).map((b) => b.end))])),
  };
}

async function main() {
  const opts = args();
  if (!opts.base || !/^https?:\/\//.test(opts.base) || !opts.only?.length) {
    console.error("usage: node tools/gate-live.mjs --base https://<host> --only atlas,home,plain [--control] [--states a,b]");
    process.exit(2);
  }
  const all = frontEnds();
  const unknown = opts.only.filter((s) => !all.some((d) => d.slug === s));
  if (unknown.length) { console.error(`no front end named ${unknown.join(", ")}; the front ends are ${all.map((d) => d.slug).join(", ")}`); process.exit(2); }
  const chosen = all.filter((d) => opts.only.includes(d.slug));
  const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
  const results = [];
  try {
    for (const dir of chosen) {
      for (const state of statesFor(dir).filter((s) => !opts.states || opts.states.includes(s.id))) {
        for (const vp of VIEWPORTS) {
          const r = await visit(browser, opts.base, dir, state, vp, opts.control);
          results.push(r);
          const bad = !r.ready || r.errors.length > 0 || r.leaks.length > 0;
          const why = [!r.ready && "NOT READY", r.errors.length && `${r.errors.length} error(s)`, r.leaks.length && `${r.leaks.length} LEAK(S)`].filter(Boolean);
          const at = Object.entries(state.positions).map(([k, v]) => `${k}@${v}`).join(",") || "none";
          const got = Object.entries(r.max_block_end).map(([k, v]) => `${k}<=${v}`).join(",") || "no blocks";
          console.log(`${bad ? "FAIL" : "ok  "} ${dir.slug.padEnd(14)} ${state.id.padEnd(10)} ${vp.id.padEnd(7)} reader ${at.padEnd(18)} http ${r.status} fetched ${got} ${why.join(", ")}`);
          for (const e of r.errors.slice(0, 3)) console.log(`       ${e.slice(0, 200)}`);
          for (const l of r.leaks) console.log(`       LEAK ${l}`);
          if (bad && !r.ready) console.log(`       landed on ${r.landed}`);
        }
      }
    }
  } finally {
    await browser.close();
  }
  const failed = results.filter((r) => !r.ready || r.errors.length > 0 || r.leaks.length > 0);
  const leaks = results.reduce((n, r) => n + r.leaks.length, 0);
  console.log(`\n${opts.base}: ${results.length} live visit(s): ${results.length - failed.length} passed, ${failed.length} failed; ${leaks} leaked request(s)`);
  process.exit(failed.length ? 1 : 0);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
