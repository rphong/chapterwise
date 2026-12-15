// Run with node tests/previously-seek.mjs [phone] [desktop] against the local preview data.
// Presses on the header line of Previously On (Last 50 and From the start at chapter 492) at 0, 10, 20 ... 100%
// of its length and reads the chapter at the reading line once the column has settled. Each press is made twice:
// from a freshly loaded page at the start of the column, as a reader would, and, as the control, after every
// stretch of the column has loaded, when the page knows where each passage is. The control's presses must land
// within a chapter. Prints each press's chapter, where it landed, and the largest miss. Findings, not a gate: the
// script fails only on page errors, leaked requests, a column that does not settle or a failed control.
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
assert(viewports.length, "Unknown viewport in " + wanted.join(" "));
const fractions = Array.from({ length: 11 }, (_, i) => i / 10);

function leaked(url) {
  const path = new URL(url).pathname;
  if (blockInfo(url)) return leaksIn([url], { [sid]: pos }).length > 0;
  if (path === `/data/${sid}/manifest.json`) return false;
  const match = path.match(/^\/data\/([^/]+)\/recap\/c(\d{4})\.json$/);
  return !match || match[1] !== sid || +match[2] < 1 || +match[2] > pos;
}

// Opens the range on a fresh page. (Going to the same address again would only move to its fragment, so the page
// goes to a blank one first.)
async function open(page, base, back) {
  await page.goto("about:blank");
  await page.goto(new URL(`${dir.path}?series=${sid}#/`, base).href);
  await page.waitForFunction(() => document.documentElement.dataset.cwReady === "1");
  await page.click("#begin");
  await page.click(`[data-back="${back}"]`);
  await page.waitForSelector("main[data-tour] #passage section:first-child:not([aria-busy]) [data-anchor]");
}

// Presses the header line at a fraction of its length and reads the chapter at the reading line once the column
// has settled: the same number of stretches still loading, the same scroll position and the same chapter at the
// line for 1 s.
async function press(page, vp, f) {
  const { lo, hi, x, y } = await page.evaluate(f => {
    const through = document.getElementById("through"), r = through.getBoundingClientRect();
    return { lo: +through.getAttribute("aria-valuemin"), hi: +through.getAttribute("aria-valuemax"),
      x: r.left + 4 + f * (r.width - 8), y: r.top + r.height / 2 };
  }, f);
  if (vp.hasTouch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  let last = "", same = 0;
  for (let i = 0; i < 75 && same < 5; i++) {
    await page.waitForTimeout(200);
    const now = await page.evaluate(() => {
      const p = document.getElementById("passage");
      return [p.querySelectorAll("section[aria-busy]").length, Math.round(p.scrollTop), document.getElementById("line").textContent].join("|");
    });
    same = now === last ? same + 1 : 0;
    last = now;
  }
  assert.equal(same, 5, `The column did not settle after the press at ${f} on ${vp.id}`);
  const landed = await page.evaluate(() => +document.getElementById("line").textContent);
  return { pressed: Math.round(lo + f * (hi - lo)), landed, lo, hi };
}

async function measure(browser, base, vp, back) {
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
    if (location.protocol === "about:") return;
    localStorage.setItem("chapterwise:series", sid);
    localStorage.setItem(`chapterwise:${sid}:pos`, String(pos));
  }, { sid, pos });
  const fresh = [];
  for (const f of fractions) {
    await open(page, base, back);
    fresh.push(await press(page, vp, f));
  }
  // The control: load every stretch by walking down the column, go back to the top, then press.
  await open(page, base, back);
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
  await page.evaluate(() => { document.getElementById("passage").scrollTop = 0; });
  const control = [];
  for (const f of fractions) control.push(await press(page, vp, f));
  await context.close();
  assert.deepEqual(errors, []);
  assert.equal(urls.filter(leaked).length, 0, "Leaked requests");
  return { fresh, control };
}

const server = await createServer({ configFile: join(root, "vite.config.mjs"),
  server: { port: 5599, strictPort: false, hmr: false }, logLevel: "error" });
let browser;
try {
  await server.listen();
  const base = server.resolvedUrls.local[0];
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
  for (const vp of viewports) {
    for (const [back, label] of [["50", "Last 50"], ["all", "From the start"]]) {
      const { fresh, control } = await measure(browser, base, vp, back);
      console.log(`${vp.id}, ${label} (${fresh[0].lo} to ${fresh[0].hi}): pressed ${fresh.map(r => r.pressed).join(", ")}`);
      for (const [name, rows] of [["fresh page", fresh], ["all loaded", control]]) {
        const miss = rows.map(r => Math.abs(r.landed - r.pressed));
        console.log(`  ${name.padEnd(10)} landed ${rows.map(r => r.landed).join(", ")}; largest miss ${Math.max(...miss)} chapters, ` +
          `${miss.filter(m => m > 1).length} of ${rows.length} presses more than 1 off`);
      }
      const misses = control.map(r => Math.abs(r.landed - r.pressed));
      assert(misses.every(m => m <= 1), `With every stretch loaded, presses missed on ${vp.id} in ${label}: ${misses.join(", ")}`);
    }
  }
} finally {
  await browser?.close();
  await server.close();
}
