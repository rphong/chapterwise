// Run with node tests/previously-return.mjs against the local preview data.
// A reader halfway through Previously On (Last 50 at chapter 492) opens a name from the passage on the
// chart, then closes the entry. Prints where that leaves them on each screen, and fails unless the recap is
// open again with the same passage on the chart, at the same height against the reading line (to 1 px).
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { createServer } from "vite";
import { join } from "node:path";
import { frontEnds, VIEWPORTS } from "../tools/capture.mjs";
import { blockInfo, leaksIn } from "../tools/gate-requests.mjs";

const root = join(import.meta.dirname, "..");
const dir = frontEnds().find(d => d.slug === "atlas");
const pos = 492, sid = dir.series, passageAt = 30;

function leaked(url) {
  const path = new URL(url).pathname;
  if (blockInfo(url)) return leaksIn([url], { [sid]: pos }).length > 0;
  if (path === `/data/${sid}/manifest.json`) return false;
  const match = path.match(/^\/data\/([^/]+)\/recap\/c(\d{4})\.json$/);
  return !match || match[1] !== sid || +match[2] < 1 || +match[2] > pos;
}

// Where the reader is: the passage on the chart (its first words, and its top against the reading line), the
// chapter at the reading line and the lights at full strength. The scroll position itself depends on which
// stretches above have loaded, so it is reported, not compared.
const where = () => {
  const p = document.getElementById("passage"), state = window.fogExplore.state(), line = document.getElementById("line").getBoundingClientRect();
  const span = [...p.querySelectorAll("[data-anchor]")].find(s => s.style.getPropertyValue("--lit") === "1.000");
  return { tour: document.querySelector("main").dataset.tour ?? null, top: p.scrollTop, line: document.getElementById("line").textContent,
    words: span?.textContent.slice(0, 60) ?? null, from: span ? span.getBoundingClientRect().top - (line.top + line.height / 2) : null,
    lit: (state.lit ?? []).filter(([, w]) => w >= .9).map(([id]) => id).sort(), entry: state.entry };
};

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
    window.clicks = 0;
    addEventListener("click", () => window.clicks++, true);
  }, { sid, pos });
  await page.goto(new URL(`${dir.path}?series=${sid}&frame=2`, base).href);
  await page.waitForFunction(() => document.documentElement.dataset.cwReady === "1");
  await page.waitForTimeout(400);
  // Load every stretch, then put passage 31 of 58 at the reading line.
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
  // The first passage from number 31 on that names someone (the passages are the anchor spans, in order).
  const at = await page.evaluate(from => {
    const spans = [...document.querySelectorAll("#passage [data-anchor]")];
    let i = from;
    while (i < spans.length && !spans[i].querySelector("a[data-id]")) i++;
    return i;
  }, passageAt);
  assert(at < anchors.length, "No passage with a name");
  await page.evaluate(y => { document.getElementById("passage").scrollTop = y; }, anchors[at].y);
  await page.waitForTimeout(400);
  const before = await page.evaluate(where);
  assert.equal(before.tour, "reading");
  assert(before.lit.length > 0, "No lights at the reading line");
  // The first name in the passage on the chart (its names are underlined at full strength).
  const link = await page.evaluateHandle(() => {
    const span = [...document.querySelectorAll("#passage [data-anchor]")].find(s => s.style.getPropertyValue("--lit") === "1.000");
    return span?.querySelector("a[data-id]") ?? null;
  });
  const id = await link.evaluate(a => a?.dataset.id ?? null);
  assert(id, "No name in the passage on the chart");
  const start = await page.evaluate(() => window.clicks);
  // A mouse click opens the entry; on a touch screen the first tap previews and the second, on the same
  // spot, opens it.
  if (vp.hasTouch) {
    const box = await link.boundingBox();
    for (let i = 0; i < 2; i++) { await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2); await page.waitForTimeout(300); }
  } else await link.click();
  await page.waitForFunction(id => window.fogExplore.state().entry === id, id);
  await page.waitForTimeout(1600);
  await page.click("#close");
  await page.waitForTimeout(800);
  const after = await page.evaluate(where);
  const clicks = await page.evaluate(() => window.clicks) - start;
  await context.close();
  assert.deepEqual(errors, []);
  assert.equal(urls.filter(leaked).length, 0, "Leaked requests");
  assert(before.words, "No passage on the chart before");
  const back = after.tour === "reading" && after.words === before.words && Math.abs(after.from - before.from) <= 1 &&
    after.line === before.line && JSON.stringify(after.lit) === JSON.stringify(before.lit);
  console.log(`${vp.id}: opened ${id} from passage ${at + 1} of ${anchors.length} (chapter ${before.line}, ${Math.round(before.top)} px down) ` +
    `with ${clicks - 1} ${clicks - 1 === 1 ? "click" : "clicks"} and closed it; ` + (back ? `back in the recap at chapter ${after.line}, ${Math.round(after.top)} px down` :
      after.tour ? `recap open at chapter ${after.line}, ${Math.round(after.top)} px down` : `recap closed (reopening takes 2 clicks and ${Math.round(before.top)} px of scrolling)`));
  return back;
}

const server = await createServer({ configFile: join(root, "vite.config.mjs"),
  server: { port: 5599, strictPort: false, hmr: false }, logLevel: "error" });
let browser;
try {
  await server.listen();
  const base = server.resolvedUrls.local[0];
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
  const results = [];
  for (const vp of VIEWPORTS) results.push(await measure(browser, base, vp));
  assert(results.every(Boolean), "Closing an entry opened from the recap must return to the same place in the recap");
} finally {
  await browser?.close();
  await server.close();
}
