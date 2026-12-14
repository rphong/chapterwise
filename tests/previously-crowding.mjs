// Run with node tests/previously-crowding.mjs [phone] [desktop] against the local preview data.
// Crowding on the Previously On chart over Last 50 at chapter 492, sampled at every passage at rest and at
// the midpoint between every two passages (a hand-over). The counts are findings, not a gate: the script
// fails only when it cannot read the chart, the page logs an error or a request leaks past chapter 492.
// The definitions are the ones round 2 used (site/atlas/NOTES.md, round 2 passes 7, 8 and 12).
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { createServer } from "vite";
import { join } from "node:path";
import { frontEnds, VIEWPORTS } from "../tools/capture.mjs";
import { blockInfo, leaksIn } from "../tools/gate-requests.mjs";

const root = join(import.meta.dirname, "..");
const dir = frontEnds().find(d => d.slug === "atlas");
const pos = 492, sid = dir.series;
const wanted = process.argv.slice(2);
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
  // A shown name: opacity at least .3; its box is the bold line, 2 px in from each side and 3 px from top and bottom.
  const names = new Map();
  for (const b of document.querySelectorAll("#labels .name")) {
    if (b.style.visibility === "hidden" || +b.style.opacity < .3) continue;
    const r = b.querySelector("b").getBoundingClientRect();
    names.set(b.dataset.id, [r.left + 2, r.top + 3, r.right - 2, r.bottom - 3]);
  }
  const missing = lit.filter(id => !names.has(id));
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
  return { lit: lit.length, missing, crossings, drawn, covered, tangles, ties: polys.length, swaps, names: names.size };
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
  const ys = anchors.flatMap((a, i) => i ? [(anchors[i - 1].y + a.y) / 2, a.y] : [a.y]);
  const rows = [];
  for (const y of ys) {
    await page.evaluate(y => { document.getElementById("passage").scrollTop = y; }, y);
    // The chart follows the scroll with a 25 ms lag: wait well past it.
    await page.waitForTimeout(220);
    const row = await page.evaluate(sample);
    assert(!row.error, row.error);
    rows.push(row);
  }
  await context.close();
  assert.deepEqual(errors, []);
  assert.equal(urls.filter(leaked).length, 0, "Leaked requests");
  assert(urls.some(u => blockInfo(u)?.end === pos), `No block through chapter ${pos}`);
  assert.equal(rows.length, 2 * anchors.length - 1);
  return rows;
}

const sum = (list, key) => list.reduce((s, r) => s + (Array.isArray(r[key]) ? r[key].length : r[key]), 0);
function report(vp, rows) {
  const rest = rows.filter((_, i) => i % 2 === 0), over = rows.filter((_, i) => i % 2 === 1);
  // Positive controls: a reading that finds no names, no lit stars or no ties at rest is reading nothing.
  for (const key of ["names", "lit", "ties"]) assert(sum(rest, key) > 0, `No ${key} at rest on ${vp.id}`);
  const samples = (list, key) => list.filter(r => r[key]).length;
  const split = (all, at, by) => `${all} (${at} at rest, ${by} in hand-overs)`;
  const each = (key, f = sum) => split(f(rows, key), f(rest, key), f(over, key));
  const { width, height } = vp.viewport;
  console.log(`${vp.id} ${width}x${height}: ${rest.length} passages at rest and ${over.length} hand-overs, ${rows.length} samples`);
  // Round 2 and the round 3 brief counted crossings (one per tie and name), not samples.
  console.log(`  ties through names: ${each("crossings")} crossings in ${each("crossings", samples)} samples`);
  console.log(`  drawn part of a tie through a name: ${each("drawn")} crossings in ${each("drawn", samples)} samples`);
  console.log(`  names over another lit star: ${each("covered")}`);
  console.log(`  lit stars without a name: ${each("missing")} of ${each("lit")} lit`);
  console.log(`  pairs of names nearer each other's stars: ${each("swaps")}`);
  console.log(`  pairs of crossed ties: ${each("tangles")} among ${each("ties")} ties`);
  const bad = rows.map((r, i) => r.crossings || r.covered || r.missing.length || r.swaps
    ? `${i / 2 + 1}:${r.crossings}/${r.covered}/${r.missing.length}/${r.swaps}` : null).filter(Boolean);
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
