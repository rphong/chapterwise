// Run with node tests/chart-preview.mjs [phone] [desktop] against the local preview data.
// Does the open chart come back as it was after a preview? At chapter 492 without the recap, at the start and
// after each of two presses on the deeper button, the script opens the preview of each shown name in turn (a tap
// on the phone, the mouse on the desktop) and closes it again (Escape on the phone; on the desktop the mouse
// moves off the chart, as a reader's would), then compares the names on the chart 800 ms later with the names
// just before: the previewed name back in its place (to 2 px), elsewhere or gone, and the other names gone, new
// or moved. The control is a press on the deeper button, which must change the names. Findings, not a gate: the
// script fails only on page errors, leaked requests or a failed control.
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { createServer } from "vite";
import { join } from "node:path";
import { frontEnds, VIEWPORTS } from "../tools/capture.mjs";
import { blockInfo, leaksIn } from "../tools/gate-requests.mjs";

const root = join(import.meta.dirname, "..");
const dir = frontEnds().find(d => d.slug === "atlas");
const pos = 492, sid = dir.series, presses = 2;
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

// The names on the chart now (opacity at least .3): id -> [left, top] of the name line, and its middle.
function names() {
  const out = {};
  for (const el of document.querySelectorAll("#labels .name")) {
    if (el.style.visibility === "hidden" || +el.style.opacity < .3) continue;
    const r = el.querySelector("b").getBoundingClientRect();
    out[el.dataset.id] = [r.left, r.top, r.left + r.width / 2, r.top + r.height / 2];
  }
  return out;
}

function compare(before, after, id) {
  const moved = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) > 2;
  const others = Object.keys(before).filter(k => k !== id);
  return {
    own: !after[id] ? "gone" : moved(before[id], after[id]) ? "elsewhere" : "back",
    gone: others.filter(k => !after[k]).length,
    moved: others.filter(k => after[k] && moved(before[k], after[k])).length,
    added: Object.keys(after).filter(k => !before[k]).length,
  };
}

async function settle(page) {
  await page.waitForFunction(() => { const c = window.fogExplore.cam; return c.mode === "free" && !c.vx && !c.vy && !c.vz; }, null, { timeout: 8000 });
  await page.waitForTimeout(800);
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
  await page.goto(new URL(`${dir.path}?series=${sid}#/`, base).href);
  await page.waitForFunction(() => document.documentElement.dataset.cwReady === "1");
  await settle(page);
  const rows = [], controls = [];
  for (let pose = 0; pose <= presses; pose++) {
    if (pose) {
      const before = await page.evaluate(names);
      await page.evaluate(() => document.getElementById("deeper").click());
      await settle(page);
      controls.push(compare(before, await page.evaluate(names), null));
    }
    for (const id of Object.keys(await page.evaluate(names))) {
      const before = await page.evaluate(names);
      if (!before[id]) continue;
      const [, , x, y] = before[id];
      if (vp.hasTouch) await page.touchscreen.tap(x, y);
      else await page.mouse.move(x, y, { steps: 2 });
      await page.waitForTimeout(400);
      const opened = await page.evaluate(() => document.getElementById("preview").dataset.id || null);
      if (vp.hasTouch) await page.keyboard.press("Escape");
      else await page.mouse.move(1, 1, { steps: 2 });
      await page.waitForTimeout(800);
      const closed = await page.evaluate(() => !document.getElementById("preview").classList.contains("on"));
      rows.push({ id, pose, opened, closed, ...compare(before, await page.evaluate(names), id) });
    }
  }
  await context.close();
  assert.deepEqual(errors, []);
  assert.equal(urls.filter(leaked).length, 0, "Leaked requests");
  return { rows, controls };
}

function report(vp, { rows, controls }) {
  const trials = rows.filter(r => r.opened === r.id && r.closed);
  const count = own => trials.filter(r => r.own === own).length, sum = key => trials.reduce((s, r) => s + r[key], 0);
  console.log(`${vp.id}: ${trials.length} previews opened and closed in ${presses + 1} poses (${rows.length - trials.length} other taps left out)`);
  console.log(`  the previewed name: back in its place ${count("back")}, elsewhere ${count("elsewhere")}, gone ${count("gone")}`);
  console.log(`  the other names: ${sum("gone")} gone, ${sum("added")} new, ${sum("moved")} moved (in ${trials.filter(r => r.gone || r.added || r.moved).length} of ${trials.length} previews)`);
  const changed = c => c.gone + c.added + c.moved;
  console.log(`  control, a press on the deeper button: ${controls.map(changed).join(" and ")} names gone, new or moved`);
  assert(controls.length && controls.every(c => changed(c) > 0), `The control saw no change on ${vp.id}`);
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
