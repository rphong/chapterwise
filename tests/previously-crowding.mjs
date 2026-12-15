// Run with node tests/previously-crowding.mjs [phone] [desktop] [--steps N | --handover N] [--rest] [--shots]
// against the local preview data. --shots saves a screenshot of every sample with a problem in review/atlas/crowding/ (cleared first).
// Crowding on the Previously On chart over Last 50 at chapter 492, sampled at every passage at rest and at
// the midpoint between every two passages (a hand-over). With --steps N it samples N evenly spaced points
// between every two passages instead of the midpoint alone (--steps 3: a quarter, a half and three quarters
// of the way). With --handover N it samples N points evenly spaced through the hand-over itself, the middle
// stretch where the chart changes (--handover 9: a tenth of the hand-over done, two tenths and so on).
// Each sample is read 220 ms after the scroll, with the column kept scrolling in place, as the chart is while
// the reader scrolls. With --rest the samples between passages are read 1,000 ms after the scroll instead, as
// the reader sees them after stopping there, and it counts those that show one whole passage (a fade at nine
// tenths or more). After each of those readings it scrolls 40 px on towards the passage the chart went on to
// (at most as far as that passage), or 40 px back the other way in every second sample, in four steps 60 ms
// apart, and records the weakest of that passage's lights on the way. Scrolling back must lose them: that is
// the control showing the reading can see a light fade.
// It also counts names under the column's fade: the paper the column fades out with (#flight::before, read as
// the page computes that gradient) covering more than a third of a name where the name comes nearest the column.
// Its control: the same reading at the reading line, inside the column, must find the paper nearly opaque.
// The counts are findings, not a gate: the script fails only when it cannot read the chart, the
// page logs an error or a request leaks past chapter 492.
// The definitions are the ones round 2 used (site/atlas/NOTES.md, round 2 passes 7, 8 and 12).
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { createServer } from "vite";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { frontEnds, reviewDir, VIEWPORTS } from "../tools/capture.mjs";
import { blockInfo, leaksIn } from "../tools/gate-requests.mjs";
import { handover } from "../site/atlas/chart.js";

const root = join(import.meta.dirname, "..");
const dir = frontEnds().find(d => d.slug === "atlas");
const pos = 492, sid = dir.series;
const argv = process.argv.slice(2), flag = ["--steps", "--handover"].filter(f => argv.includes(f));
assert(flag.length <= 1, "Use --steps or --handover, not both");
const flagAt = flag.length ? argv.indexOf(flag[0]) : -1, within = flag[0] === "--handover";
const steps = flagAt < 0 ? 1 : Number(argv[flagAt + 1]);
assert(Number.isInteger(steps) && steps >= 1 && steps <= 9, `${flag[0]} takes a whole number from 1 to 9`);
// The fraction of the way from one passage to the next at which the hand-over has done a part t of its change.
const along = t => { let lo = 0, hi = 1; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (handover(m) < t) lo = m; else hi = m; } return (lo + hi) / 2; };
const fractions = Array.from({ length: steps }, (_, k) => (k + 1) / (steps + 1)).map(f => within ? along(f) : f);
const shots = argv.includes("--shots") && join(reviewDir(dir.slug), "crowding"), resting = argv.includes("--rest");
if (shots) { rmSync(shots, { recursive: true, force: true }); mkdirSync(shots, { recursive: true }); }
const wanted = argv.filter((a, i) => a !== "--shots" && a !== "--rest" && (flagAt < 0 || (i !== flagAt && i !== flagAt + 1)));
const viewports = VIEWPORTS.filter(v => !wanted.length || wanted.includes(v.id));
assert(viewports.length && viewports.length >= new Set(wanted).size, "Unknown viewport in " + wanted.join(" "));

function leaked(url) {
  const path = new URL(url).pathname;
  if (blockInfo(url)) return leaksIn([url], { [sid]: pos }).length > 0;
  if (path === `/data/${sid}/manifest.json`) return false;
  const match = path.match(/^\/data\/([^/]+)\/recap\/c(\d{4})\.json$/);
  return !match || match[1] !== sid || +match[2] < 1 || +match[2] > pos;
}

// One sample, read from the page as drawn.
function sample() {
  const state = window.fogExplore.state();
  if (!Array.isArray(state.lit)) return { error: "The chart has no list of lit stars" };
  // A lit star: weight at least one half.
  const lit = state.lit.filter(([, w]) => w >= .5).map(([id]) => id);
  // Every star fully lit or dark: none between a tenth and nine tenths of its weight.
  const settled = Number(state.lit.every(([, w]) => w <= .1 || w >= .9));
  // Both passages drawn at once: the leaving one still above a tenth of its strength and the arriving one
  // already above a tenth.
  const fade = state.fade;
  if (!Array.isArray(fade) || fade.length !== 2 || !fade.every(Number.isFinite)) return { error: "The chart has no fades" };
  const both = Number(fade[0] > .1 && fade[1] > .1), whole = Number(Math.max(...fade) >= .9);
  // A shown name: opacity at least .3; its box is the bold line, 2 px in from each side and 3 px from top and bottom.
  const names = new Map();
  for (const b of document.querySelectorAll("#labels .name")) {
    if (b.style.visibility === "hidden" || +b.style.opacity < .3) continue;
    const r = b.querySelector("b").getBoundingClientRect();
    names.set(b.dataset.id, [r.left + 2, r.top + 3, r.right - 2, r.bottom - 3]);
  }
  const missing = lit.filter(id => !names.has(id));
  // How much of the column's paper (a linear gradient on #flight::before, opaque at one side) covers a box
  // [left, top, right, bottom] where the box comes nearest that side.
  const flight = document.getElementById("flight"), before = getComputedStyle(flight, "::before");
  const fr = flight.getBoundingClientRect(), px = v => Number.parseFloat(v) || 0;
  const paper = [fr.left + px(before.left), fr.top + px(before.top), fr.right - px(before.right), fr.bottom - px(before.bottom)];
  const gradient = before.backgroundImage.match(/^linear-gradient\((?:(\d+)deg|to (\w+)), (.*)\)$/);
  if (!gradient) return { error: "The column's fade is not a linear gradient" };
  const angle = gradient[1] !== undefined ? +gradient[1] : { top: 0, right: 90 }[gradient[2]];
  const parts = gradient[3].split(/,(?![^(]*\))/).map(s => s.trim());
  const stops = parts.map((s, i) => {
    const m = s.match(/^(rgba?\([^)]*\)|transparent)(?: ([\d.]+)%)?$/);
    if (!m) return null;
    const alpha = m[1] === "transparent" ? 0 : m[1].startsWith("rgba") ? Number(m[1].split(",")[3].replace(")", "")) : 1;
    return [m[2] !== undefined ? Number(m[2]) / 100 : i === 0 ? 0 : 1, alpha];
  });
  if (angle !== 0 && angle !== 90 || stops.some(s => !s || !Number.isFinite(s[1]))) return { error: "Cannot read the column's fade" };
  const alphaAt = p => {
    if (p <= stops[0][0]) return stops[0][1];
    for (let i = 1; i < stops.length; i++) if (p <= stops[i][0]) {
      const [a, x] = stops[i - 1], [b, y] = stops[i];
      return b > a ? x + (y - x) * (p - a) / (b - a) : y;
    }
    return stops.at(-1)[1];
  };
  const cover = n => {
    if (n[2] < paper[0] || n[0] > paper[2] || n[3] < paper[1] || n[1] > paper[3]) return 0;
    const p = angle === 90 ? (n[0] - paper[0]) / (paper[2] - paper[0]) : (paper[3] - n[3]) / (paper[3] - paper[1]);
    return alphaAt(Math.min(1, Math.max(0, p)));
  };
  const faded = [...names.values()].filter(n => cover(n) > 1 / 3).length;
  const lineBox = document.getElementById("line").getBoundingClientRect();
  const inside = cover([lineBox.left, lineBox.top, lineBox.right, lineBox.bottom]);
  // A tie at opacity .5 or more: the names its whole curve passes through, sampled every 3 px, and the names
  // the part drawn so far passes through (a tie draws from its first end as a passage arrives).
  let crossings = 0, drawn = 0;
  const polys = [];
  for (const thread of document.querySelectorAll("#paths .thread")) {
    let op = 1;
    for (let n = thread; n && n.id !== "paths"; n = n.parentElement) op *= +getComputedStyle(n).opacity;
    if (op < .5) continue;
    const line = thread.querySelector(".line");
    const len = line.getTotalLength();
    if (!len) continue;
    const shown = 1 - Number.parseFloat(thread.style.getPropertyValue("--offset"));
    if (!Number.isFinite(shown)) return { error: "A tie has no drawn length" };
    const m = line.getScreenCTM();
    const hit = new Set(), seen = new Set(), poly = [];
    for (let s = 0; s <= len; s += 3) {
      const q = line.getPointAtLength(s);
      const x = q.x * m.a + q.y * m.c + m.e, y = q.x * m.b + q.y * m.d + m.f;
      poly.push([x, y]);
      for (const [id, r] of names) if (x > r[0] && x < r[2] && y > r[1] && y < r[3]) {
        hit.add(id);
        if (s <= shown * len) seen.add(id);
      }
    }
    polys.push(poly);
    crossings += hit.size;
    drawn += seen.size;
  }
  // Pairs of ties that cross more than 28 px from the ends of either.
  const cut = (a, b, c, d) => {
    const den = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]);
    if (!den) return false;
    const u = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / den;
    const v = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / den;
    return u >= 0 && u <= 1 && v >= 0 && v <= 1;
  };
  const near = (p, poly) => Math.hypot(p[0] - poly[0][0], p[1] - poly[0][1]) < 28 ||
    Math.hypot(p[0] - poly.at(-1)[0], p[1] - poly.at(-1)[1]) < 28;
  let tangles = 0;
  for (let i = 0; i < polys.length; i++) for (let j = 0; j < i; j++) {
    const A = polys[i], B = polys[j];
    let found = false;
    for (let s = 1; s < A.length && !found; s++) {
      if (near(A[s], A) || near(A[s], B)) continue;
      for (let k = 1; k < B.length; k++) if (cut(A[s - 1], A[s], B[k - 1], B[k])) { found = true; break; }
    }
    if (found) tangles++;
  }
  // A name over the centre of another star drawn at opacity .5 or more, with 6 px to spare.
  let covered = 0;
  const stars = new Map();
  for (const g of document.querySelectorAll("#paths .compass[data-id]")) {
    if (+getComputedStyle(g).opacity < .5) continue;
    const r = g.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    stars.set(g.dataset.id, [cx, cy]);
    for (const [id, n] of names) if (id !== g.dataset.id && cx > n[0] - 6 && cx < n[2] + 6 && cy > n[1] - 6 && cy < n[3] + 6) covered++;
  }
  // Two lit names that would sit more than 4 px closer, in sum, to each other's stars.
  const gapTo = ([x, y], n) => Math.hypot(Math.max(n[0] - x, 0, x - n[2]), Math.max(n[1] - y, 0, y - n[3]));
  const pairs = [];
  for (const id of lit) if (names.has(id) && stars.has(id)) pairs.push([stars.get(id), names.get(id)]);
  let swaps = 0;
  for (let i = 0; i < pairs.length; i++) for (let j = 0; j < i; j++) {
    const [A, a] = pairs[i], [B, b] = pairs[j];
    if (gapTo(A, b) + gapTo(B, a) < gapTo(A, a) + gapTo(B, b) - 4) swaps++;
  }
  return { lit: lit.length, missing, crossings, drawn, covered, tangles, ties: polys.length, swaps, names: names.size, settled, fade, both, whole, faded, inside };
}

async function measure(browser, base, vp) {
  const context = await browser.newContext({ viewport: vp.viewport, deviceScaleFactor: vp.deviceScaleFactor,
    isMobile: vp.isMobile, hasTouch: !!vp.hasTouch, colorScheme: "light", reducedMotion: "no-preference" });
  const page = await context.newPage();
  const errors = [], urls = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  await page.route("**/data/**", route => {
    const url = route.request().url();
    urls.push(url);
    return leaked(url) ? route.abort() : route.continue();
  });
  await page.addInitScript(({ sid, pos }) => {
    localStorage.setItem("chapterwise:series", sid);
    localStorage.setItem(`chapterwise:${sid}:pos`, String(pos));
  }, { sid, pos });
  await page.goto(new URL(`${dir.path}?series=${sid}&frame=2`, base).href);
  await page.waitForFunction(() => document.documentElement.dataset.cwReady === "1");
  await page.waitForTimeout(400);
  // Load every stretch by walking down the column.
  let loaded = false;
  for (let i = 0; i < 400 && !loaded; i++) {
    loaded = await page.evaluate(() => {
      const p = document.getElementById("passage");
      p.scrollTop = Math.min(p.scrollTop + p.clientHeight, p.scrollHeight);
      return p.scrollTop >= p.scrollHeight - p.clientHeight - 1 && !p.querySelector("[aria-busy]");
    });
    await page.waitForTimeout(120);
  }
  assert(loaded, "The column did not finish loading");
  const anchors = await page.evaluate(() => window.fogExplore.anchors());
  assert(Array.isArray(anchors) && anchors.length > 1, "Fewer than two passages");
  // u: how far along from one passage to the next (0 at rest); at: the passage number from 0, plus u.
  const points = anchors.flatMap((a, i) => [
    ...(i ? fractions.map(u => ({ y: anchors[i - 1].y + (a.y - anchors[i - 1].y) * u, u, at: i - 1 + u })) : []),
    { y: a.y, u: 0, at: i }]);
  const rows = [];
  for (const { y, u, at } of points) {
    // The chart follows the scroll with a 25 ms lag: wait well past it. Left still for 250 ms inside a hand-over
    // the chart goes on to the nearer passage, so while it waits the script keeps the column scrolling in
    // place (a scroll event every 40 ms), except for the samples read at rest.
    const still = resting && u > 0;
    await page.evaluate(async ({ y, ms, still }) => {
      const p = document.getElementById("passage");
      p.scrollTop = y;
      for (const end = performance.now() + ms; performance.now() < end;) {
        await new Promise(resolve => setTimeout(resolve, 40));
        if (!still) p.dispatchEvent(new Event("scroll"));
      }
    }, { y, ms: still ? 1000 : 220, still });
    const row = await page.evaluate(sample);
    assert(!row.error, row.error);
    if (shots && (row.crossings || row.covered || row.missing.length || row.swaps || row.faded))
      await page.screenshot({ path: join(shots, `${vp.id}-${+(at + 1).toFixed(2)}.png`) });
    if (still) {
      const i = Math.floor(at), back = rows.filter(r => r.probe).length % 2 === 1;
      row.probe = await page.evaluate(async ({ y, above, below, back }) => {
        const state = window.fogExplore.state();
        const toward = state.fade[1] >= .9 ? 1 : state.fade[0] >= .9 ? 0 : -1;
        if (toward < 0) return null;
        const ids = state.lit.filter(([, w]) => w >= .9).map(([id]) => id);
        const down = (toward === 1) !== back, d = Math.min(40, down ? below - y : y - above);
        const p = document.getElementById("passage");
        let weakest = 1;
        for (let k = 1; k <= 5; k++) {
          if (k <= 4) p.scrollTop = y + (down ? d : -d) * k / 4;
          await new Promise(resolve => setTimeout(resolve, k <= 4 ? 60 : 200));
          const lit = new Map(window.fogExplore.state().lit);
          weakest = Math.min(weakest, ...ids.map(id => lit.get(id) ?? 0));
        }
        return { back, weakest };
      }, { y, above: anchors[i].y, below: anchors[i + 1].y, back });
    }
    rows.push({ ...row, u, at });
  }
  await context.close();
  assert.deepEqual(errors, []);
  assert.equal(urls.filter(leaked).length, 0, "Leaked requests");
  assert(urls.some(u => blockInfo(u)?.end === pos), `No block through chapter ${pos}`);
  assert.equal(rows.length, anchors.length + steps * (anchors.length - 1));
  return rows;
}

const sum = (list, key) => list.reduce((s, r) => s + (Array.isArray(r[key]) ? r[key].length : r[key]), 0);
function report(vp, rows) {
  const rest = rows.filter(r => r.u === 0), over = rows.filter(r => r.u > 0);
  // Positive controls: a reading that finds no names, no lit stars or no ties at rest is reading nothing.
  for (const key of ["names", "lit", "ties"]) assert(sum(rest, key) > 0, `No ${key} at rest on ${vp.id}`);
  // And the readings of one passage: at rest only one passage is drawn, every star fully lit or dark.
  assert.equal(sum(rest, "settled"), rest.length, `A passage at rest is not settled on ${vp.id}: ` +
    rest.filter(r => !r.settled).map(r => `${r.at + 1} (fades ${r.fade.map(f => f.toFixed(3)).join(", ")})`).join(" "));
  assert.equal(sum(rest, "both"), 0, `A passage at rest draws two passages on ${vp.id}`);
  // Samples taken through a hand-over must land inside it, where neither passage is at full strength.
  if (within) assert(over.every(r => r.fade[0] < 1 && r.fade[1] < 1), `A hand-over sample fell outside the hand-over on ${vp.id}`);
  const samples = (list, key) => list.filter(r => r[key]).length;
  const split = (all, at, by) => `${all} (${at} at rest, ${by} in hand-overs)`;
  const each = (key, f = sum) => split(f(rows, key), f(rest, key), f(over, key));
  const { width, height } = vp.viewport;
  const where = within ? `hand-over samples (${steps} through every hand-over)`
    : steps === 1 ? "hand-overs" : `hand-over samples (${steps} between every two passages)`;
  console.log(`${vp.id} ${width}x${height}: ${rest.length} passages at rest and ${over.length} ${where}, ${rows.length} samples`);
  console.log(`  every star fully lit or dark: ${each("settled")} samples`);
  console.log(`  both passages drawn at once (each above a tenth): ${each("both")} samples`);
  if (resting) {
    const on = over.filter(r => r.probe && !r.probe.back), back = over.filter(r => r.probe?.back);
    // Control: scrolling back must lose the passage's lights, or the reading cannot see a light fade.
    assert(on.length && back.length, `No chart went on to a whole passage on ${vp.id}`);
    assert(back.some(r => r.probe.weakest < .5), `Scrolling back never lost a light on ${vp.id}`);
    console.log(`  read at rest between passages, one whole passage on the chart: ${sum(over, "whole")} of ${over.length} samples`);
    console.log(`  scrolling on towards it, weakest of its lights: ${Math.min(...on.map(r => r.probe.weakest)).toFixed(3)} ` +
      `(lowest in ${on.length} samples; below nine tenths in ${on.filter(r => r.probe.weakest < .9).length})`);
    console.log(`  scrolling back (the control), a light below a half in ${back.filter(r => r.probe.weakest < .5).length} of ${back.length} samples`);
  }
  // Round 2 and the round 3 brief counted crossings (one per tie and name), not samples.
  console.log(`  ties through names: ${each("crossings")} crossings in ${each("crossings", samples)} samples`);
  console.log(`  drawn part of a tie through a name: ${each("drawn")} crossings in ${each("drawn", samples)} samples`);
  console.log(`  names over another lit star: ${each("covered")}`);
  console.log(`  lit stars without a name: ${each("missing")} of ${each("lit")} lit`);
  console.log(`  pairs of names nearer each other's stars: ${each("swaps")}`);
  console.log(`  pairs of crossed ties: ${each("tangles")} among ${each("ties")} ties`);
  // Control: at the reading line, inside the column, the paper is nearly opaque, or the reading sees no fade.
  assert(rows.every(r => r.inside > .9), `The column's paper reads under .9 at the reading line on ${vp.id}`);
  const faded = rows.filter(r => r.faded).map(r => `${+(r.at + 1).toFixed(2)}:${r.faded}`);
  console.log(`  names under the column's fade (more than a third covered): ${each("faded")}; samples: ${faded.join(" ") || "none"}`);
  const bad = rows.map(r => r.crossings || r.covered || r.missing.length || r.swaps
    ? `${+(r.at + 1).toFixed(2)}:${r.crossings}/${r.covered}/${r.missing.length}/${r.swaps}` : null).filter(Boolean);
  console.log(`  samples with a problem (passage number, .5 between two: ties through names/names over stars/unnamed/swaps): ${bad.join(" ") || "none"}`);
}

const server = await createServer({ configFile: join(root, "vite.config.mjs"),
  server: { port: 5599, strictPort: false, hmr: false }, logLevel: "error" });
let browser;
try {
  await server.listen();
  const base = server.resolvedUrls.local[0];
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
  for (const vp of viewports) report(vp, await measure(browser, base, vp));
} finally {
  await browser?.close();
  await server.close();
}
