// Run with node tests/previously-hops.mjs [phone] [desktop] against the local preview data.
// Names that hop on the Previously On chart (Last 50 at chapter 492) while the reader scrolls. The script reads the
// chart at 12 evenly spaced points between every two passages and at every passage, in order from the first to
// the last, keeping the column scrolling in place as it waits (220 ms), as the chart is while the reader scrolls.
// At each reading it records every shown name's place against its own star. A hop: a name shown at two readings
// in a row whose place against its star moved more than 12 px between them, at the same size; a side change: a
// hop that also moved it to another side of its star (above, below, left or right). A name that became the
// passage's lead or stopped being it (its size changed) is counted apart. Of the hops, it also counts those
// where the star crossed the height at which a name goes above its star rather than below (labels.js: 20% of
// the height on the phone, 38% elsewhere). The control: the same names' places on the screen, which move with
// their stars, must change more often than their places against the stars.
// Findings, not a gate: the script fails only on page errors, leaked requests or a failed control.
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { createServer } from "vite";
import { join } from "node:path";
import { frontEnds, VIEWPORTS } from "../tools/capture.mjs";
import { blockInfo, leaksIn } from "../tools/gate-requests.mjs";

const root = join(import.meta.dirname, "..");
const dir = frontEnds().find(d => d.slug === "atlas");
const pos = 492, sid = dir.series, steps = 12;
const wanted = process.argv.slice(2);
const viewports = VIEWPORTS.filter(v => !wanted.length || wanted.includes(v.id));
assert(viewports.length, "Unknown viewport in " + wanted.join(" "));

function leaked(url) {
  const path = new URL(url).pathname;
  if (blockInfo(url)) return leaksIn([url], { [sid]: pos }).length > 0;
  if (path === `/data/${sid}/manifest.json`) return false;
  const match = path.match(/^\/data\/([^/]+)\/recap\/c(\d{4})\.json$/);
  return !match || match[1] !== sid || +match[2] < 1 || +match[2] > pos;
}

// Each shown name (opacity at least .3) with the middle of its bold line, on the screen and against its star.
function places() {
  const main = document.querySelector("main").getBoundingClientRect(), out = {};
  for (const el of document.querySelectorAll("#labels .name")) {
    if (el.style.visibility === "hidden" || +el.style.opacity < .3) continue;
    const q = window.fogExplore.project(el.dataset.id);
    if (!q) continue;
    const r = el.querySelector("b").getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const sx = main.left + q[0], sy = main.top + q[1];
    out[el.dataset.id] = { x, y, dx: x - sx, dy: y - sy, side: r.bottom < sy ? "above" : r.top > sy ? "below" : x < sx ? "left" : "right",
      big: el.classList.contains("big"), high: q[1] / main.height };
  }
  return out;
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
  const points = anchors.flatMap((a, i) => [
    ...(i ? Array.from({ length: steps }, (_, k) => ({ y: anchors[i - 1].y + (a.y - anchors[i - 1].y) * (k + 1) / (steps + 1), at: i - 1 + (k + 1) / (steps + 1) })) : []),
    { y: a.y, at: i }]);
  let previous = null, pairs = 0, hops = 0, sides = 0, moved = 0, resized = 0, crossed = 0;
  const where = new Map(), line = vp.id === "phone" ? .2 : .38;
  for (const { y, at } of points) {
    await page.evaluate(async y => {
      const p = document.getElementById("passage");
      p.scrollTop = y;
      for (const end = performance.now() + 220; performance.now() < end;) {
        await new Promise(resolve => setTimeout(resolve, 40));
        p.dispatchEvent(new Event("scroll"));
      }
    }, y);
    const now = await page.evaluate(places);
    if (previous) for (const [id, b] of Object.entries(now)) {
      const a = previous[id];
      if (!a) continue;
      pairs++;
      if (Math.hypot(b.x - a.x, b.y - a.y) > 12) moved++;
      if (b.big !== a.big) { resized++; continue; }
      if (Math.hypot(b.dx - a.dx, b.dy - a.dy) > 12) {
        hops++;
        if (b.side !== a.side) sides++;
        if ((a.high < line) !== (b.high < line)) crossed++;
        const k = Math.floor(at) + 1;
        where.set(k, (where.get(k) ?? 0) + 1);
      }
    }
    previous = now;
  }
  await context.close();
  assert.deepEqual(errors, []);
  assert.equal(urls.filter(leaked).length, 0, "Leaked requests");
  return { readings: points.length, pairs, hops, sides, moved, where, resized, crossed };
}

const server = await createServer({ configFile: join(root, "vite.config.mjs"),
  server: { port: 5599, strictPort: false, hmr: false }, logLevel: "error" });
let browser;
try {
  await server.listen();
  const base = server.resolvedUrls.local[0];
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
  for (const vp of viewports) {
    const r = await measure(browser, base, vp);
    console.log(`${vp.id}: ${r.readings} readings; ${r.pairs} times a name was shown at two readings in a row`);
    console.log(`  hops against the star: ${r.hops} (${r.sides} to another side; ${r.crossed} as the star crossed the line for going above); moves on the screen (the control): ${r.moved}`);
    console.log(`  names that changed size (became the lead or stopped being it), not counted as hops: ${r.resized}`);
    console.log(`  hops by the passage they start after: ${[...r.where].map(([k, n]) => `${k}:${n}`).join(" ") || "none"}`);
    assert(r.moved > r.hops, `The control failed on ${vp.id}: names moved on the screen ${r.moved} times, against their stars ${r.hops}`);
  }
} finally {
  await browser?.close();
  await server.close();
}
