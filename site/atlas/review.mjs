// node site/atlas/review.mjs [1 2 3 4 5]
// Include the recap file endings in the Atlas's request gate. Writes to review/atlas/shots and review/atlas/history.
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { createServer } from "vite";
import { frontEnds, reviewDir, VIEWPORTS } from "../../tools/capture.mjs";
import { statesFor, withQuery } from "../../tools/review-states.mjs";
import { blockInfo, leaksIn } from "../../tools/gate-requests.mjs";

const dir = frontEnds().find(d => d.slug === "atlas");
const home = statesFor(dir).find(s => s.id === "recap");
const pos = 492, positions = { [dir.series]: pos };
const states = [null, "reading", "reading", "reading", "reading"];
const args = process.argv.slice(2);
const frames = args.length ? args.map(Number) : states.map((_, i) => i + 1);
assert(frames.every(n => Number.isInteger(n) && n >= 1 && n <= states.length));
const shots = join(reviewDir(dir.slug), "shots"), history = join(reviewDir(dir.slug), "history");
mkdirSync(shots, { recursive: true });
mkdirSync(history, { recursive: true });

// Stop a bad request before it reaches the server. Count even the aborted ones.
const recap = path => path.match(/^\/data\/([^/]+)\/recap\/c(\d{4})\.json$/);
function leaks(urls) {
  return [...leaksIn(urls, positions), ...urls.filter(url => {
    const path = new URL(url).pathname, match = recap(path);
    return path.includes("/recap/") && (!match || match[1] !== dir.series || Number(match[2]) > pos);
  })];
}
const control = `http://localhost/data/${dir.series}/recap/`;
assert.deepEqual(leaks([control + "c0492.json"]), []);
assert.equal(leaks([control + "c0493.json"]).length, 1);
assert.equal(leaks([control.replace("recap/", "b1/0493.json")]).length, 1);

async function capture(browser, base, frame, vp) {
  const page = await browser.newPage({ ...vp, colorScheme: "light", reducedMotion: "no-preference" });
  const errors = [], requests = [];
  const state = `f${frame}`, shot = `${state}-${vp.id}.png`;
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  page.on("request", r => { if (r.url().includes("/data/")) requests.push(r.url()); });
  await page.route("**/data/**", route => leaks([route.request().url()]).length ? route.abort() : route.continue());
  await page.addInitScript(({ sid, pos }) => {
    localStorage.setItem("chapterwise:series", sid);
    localStorage.setItem(`chapterwise:${sid}:pos`, String(pos));
  }, { sid: dir.series, pos });
  let ready = false;
  try {
    await page.goto(new URL(withQuery(home.url, `frame=${frame}`), base).href);
    await page.waitForFunction(() => document.documentElement.dataset.cwReady === "1", null, { timeout: 15000 });
    await page.evaluate(() => document.fonts.ready.then(() => true));
    await page.waitForTimeout(300);
    ready = true;
    if (!await page.isVisible("#air")) errors.push("WebGL canvas missing");
    if (await page.getAttribute("main", "data-tour") !== states[frame - 1]) errors.push("Wrong tour state");
    const observed = await page.evaluate(() => {
      const el = id => document.getElementById(id);
      const passage = el("passage"), line = el("line").getBoundingClientRect();
      const y = line.top + line.height / 2;
      const sections = [...passage.querySelectorAll("section")];
      const current = sections.find(s => {
        const r = s.getBoundingClientRect();
        return r.top <= y && r.bottom >= y;
      });
      const lights = [...document.querySelectorAll(".compass")].filter(g => +getComputedStyle(g).opacity > 0);
      const limit = innerWidth < 760 ? el("flight").getBoundingClientRect().top : innerHeight;
      const inside = lights.every(g => {
        const r = g.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        return x > 0 && x < innerWidth && y > 0 && y < limit;
      });
      return {
        from: Number(sections[0]?.dataset.from), chapter: Number(current?.dataset.to),
        fraction: window.fogExplore.state().fraction, lights: lights.length, inside,
        loaded: !el("flight").hidden && !!current?.querySelector("a") && !current.hasAttribute("aria-busy"),
        top: passage.scrollTop, start: !el("begin").hidden,
      };
    });
    if (frame === 1 && (!observed.start || observed.loaded)) errors.push("Missing start control");
    if (frame > 1 && (!observed.loaded || !observed.inside || !observed.lights)) errors.push("Missing text or lights");
    if (frame === 2 && (observed.top !== 0 || observed.chapter !== pos - 49)) errors.push("Wrong start");
    if (frame === 3 && !(Math.abs(observed.fraction - .5) < .02)) errors.push("Missed midpoint");
    if (frame === 4 && !(observed.from === 1 && observed.chapter > pos / 2 && observed.chapter < pos - 49)) errors.push("Wrong range");
    if (frame === 5 && observed.chapter !== pos) errors.push("Wrong ending");
    await page.screenshot({ path: join(shots, shot) });
    if (frame === 2) await checkLink(page, vp);
    if (frame === 1) {
      await page.click("#begin");
      await page.screenshot({ path: join(shots, `ranges-${vp.id}.png`) });
    }
  } catch (e) {
    errors.push(e.message);
  } finally {
    await page.close();
  }
  const ends = requests.map(blockInfo).filter(b => b?.sid === dir.series).map(b => b.end);
  const recaps = requests.map(u => recap(new URL(u).pathname)).filter(Boolean).map(m => Number(m[2]));
  if (!ends.includes(pos)) errors.push(`Missing block through chapter ${pos}`);
  if (frame === 1 && recaps.length) errors.push("Premature recap request");
  if (frame > 1 && (!recaps.length || frame !== 4 && recaps.some(n => n < pos - 49))) errors.push("Wrong recap range");
  return { slug: dir.slug, kind: dir.kind, positions, state, viewport: vp.id, shot, ready, errors,
    leaks: leaks(requests), data_requests: requests.length, block_ends: ends, recap_chapters: recaps };
}

async function checkLink(page, vp) {
  // Try a visible name beyond the current group whenever possible.
  const index = await page.evaluate(() => {
    const links = [...document.querySelectorAll("#passage a")];
    const ids = new Set(window.fogExplore.state().lit.map(([id]) => id));
    const other = links.findIndex(a => a.getBoundingClientRect().bottom < innerHeight - 44 && !ids.has(a.dataset.id));
    return other < 0 ? 0 : other;
  });
  const link = page.locator("#passage a").nth(index);
  const id = await link.getAttribute("data-id");
  assert(id);
  if (vp.hasTouch) await link.tap();
  else await link.hover();
  await page.waitForSelector("#preview.on", { timeout: 2000 });
  assert.equal(await page.getAttribute("#preview", "data-id"), id);
  assert.equal(await page.getAttribute(".spotlight", "data-id"), id);
  await page.waitForTimeout(350);
  await page.screenshot({ path: join(shots, `preview-${vp.id}.png`) });
  if (vp.hasTouch) await page.tap("#preview");
  else await link.click();
  assert.equal(await page.evaluate(() => window.fogExplore.state().entry), id);
  assert(await page.isVisible("article"));
}

async function sheet(browser, results) {
  const page = await browser.newPage({ viewport: { width: 1184, height: 560 } });
  const images = results.map(r => `<img src="data:image/png;base64,${readFileSync(join(shots, r.shot)).toString("base64")}">`);
  await page.setContent(`<style>body{background:#15151a;display:grid;grid-template-columns:900px 260px;gap:8px}
    img{width:100%}</style>${images.join("")}`);
  await page.screenshot({ path: join(shots, "sheet.jpg"), fullPage: true, quality: 88 });
  await page.close();
  const n = readdirSync(history).filter(f => /^\d+-sheet\.jpg$/.test(f)).length + 1;
  copyFileSync(join(shots, "sheet.jpg"), join(history, `${String(n).padStart(2, "0")}-sheet.jpg`));
}

const server = await createServer({ configFile: join(import.meta.dirname, "../../vite.config.mjs"),
  server: { port: 5499, strictPort: false, hmr: false }, logLevel: "error" });
const results = [];
const bad = r => !r.ready || r.errors.length || r.leaks.length;
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
  for (const f of frames) for (const vp of VIEWPORTS) {
    const r = await capture(browser, server.resolvedUrls.local[0], f, vp);
    results.push(r);
    console.log(bad(r) ? "FAIL" : "ok", r.state, r.viewport, r.data_requests, "requests,", r.recap_chapters.length,
      "recaps", ...r.errors, ...r.leaks);
  }
  writeFileSync(join(shots, "report.json"), JSON.stringify(results, null, 1));
  if (!results.some(bad)) await sheet(browser, results);
} finally {
  await browser?.close();
  await server.close();
}
const failed = results.filter(bad).length, leaked = results.flatMap(r => r.leaks).length;
console.log(`${results.length} capture(s): ${results.length - failed} passed, ${failed} failed; ${leaked} leaked request(s)`);
if (failed) process.exitCode = 1;
