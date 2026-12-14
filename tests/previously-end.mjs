// Run with node tests/previously-end.mjs against the local preview data.
// The end of Previously On (Last 50 at chapter 492, scrolled to the bottom): how much of the column is blank
// below the last passage, and where the last passage sits against the reading line, on each screen. It also
// reports what the chart shows there. The blank area is a finding, not a gate: the script fails only on errors,
// leaks, a missing ending or a reading line that is not on the last passage at the end.
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { createServer } from "vite";
import { join } from "node:path";
import { frontEnds, VIEWPORTS } from "../tools/capture.mjs";
import { blockInfo, leaksIn } from "../tools/gate-requests.mjs";

const root = join(import.meta.dirname, "..");
const dir = frontEnds().find(d => d.slug === "atlas");
const pos = 492, sid = dir.series;

function leaked(url) {
  const path = new URL(url).pathname;
  if (blockInfo(url)) return leaksIn([url], { [sid]: pos }).length > 0;
  if (path === `/data/${sid}/manifest.json`) return false;
  const match = path.match(/^\/data\/([^/]+)\/recap\/c(\d{4})\.json$/);
  return !match || match[1] !== sid || +match[2] < 1 || +match[2] > pos;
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
  // Frame 5 opens Last 50 and scrolls the column to its end.
  await page.goto(new URL(`${dir.path}?series=${sid}&frame=5`, base).href);
  await page.waitForFunction(() => document.documentElement.dataset.cwReady === "1");
  await page.waitForTimeout(1200);
  const end = await page.evaluate(() => {
    const p = document.getElementById("passage"), column = p.getBoundingClientRect();
    const line = document.getElementById("line").getBoundingClientRect(), y = line.top + line.height / 2;
    const last = p.querySelector("section:last-child"), text = last.querySelector("p:last-of-type").getBoundingClientRect();
    const span = [...last.querySelectorAll("[data-anchor]")].at(-1).getBoundingClientRect();
    const state = window.fogExplore.state();
    return { chapter: last.dataset.to, column: [column.top, column.bottom], line: y, text: [last.getBoundingClientRect().top, text.bottom],
      span: [span.top, span.bottom], atEnd: p.scrollTop >= p.scrollHeight - p.clientHeight - 1,
      lit: (state.lit ?? []).filter(([, w]) => w >= .9).length, fade: state.fade };
  });
  await context.close();
  assert.deepEqual(errors, []);
  assert.equal(urls.filter(leaked).length, 0, "Leaked requests");
  assert.equal(end.chapter, String(pos), "The column does not end at chapter 492");
  assert(end.atEnd, "The column is not at its end");
  assert(end.span[0] <= end.line && end.line <= end.span[1], `The reading line is not on the last passage on ${vp.id}`);
  const height = end.column[1] - end.column[0], blank = Math.max(0, end.column[1] - end.text[1]);
  console.log(`${vp.id}: at the end, ${Math.round(blank)} of the column's ${Math.round(height)} px (${Math.round(100 * blank / height)}%) are blank ` +
    `below the last passage; its last span runs ${Math.round(end.span[0])} to ${Math.round(end.span[1])} px, the reading line is at ${Math.round(end.line)} px; ` +
    `${end.lit} lights at full strength, fades ${end.fade?.map(f => f.toFixed(2)).join(" and ")}`);
}

const server = await createServer({ configFile: join(root, "vite.config.mjs"),
  server: { port: 5599, strictPort: false, hmr: false }, logLevel: "error" });
let browser;
try {
  await server.listen();
  const base = server.resolvedUrls.local[0];
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
  for (const vp of VIEWPORTS) await measure(browser, base, vp);
} finally {
  await browser?.close();
  await server.close();
}
