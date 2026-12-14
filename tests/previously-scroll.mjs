// Run with node tests/previously-scroll.mjs against the local preview data.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { createServer } from "vite";
import { directions, VIEWPORTS } from "../tools/capture.mjs";
import { blockInfo, leaksIn } from "../tools/gate-requests.mjs";

const root = join(import.meta.dirname, "..");
const dir = directions().find(d => d.slug === "previously-on");
const desktop = VIEWPORTS.find(v => v.id === "desktop");
assert.deepEqual(desktop.viewport, { width: 1440, height: 900 });
const pos = 492, sid = dir.series;
const lastName = `c${String(pos).padStart(4, "0")}.json`;
const lastFile = join(root, "site", "data", sid, "recap", lastName);
const lastNote = JSON.parse(readFileSync(lastFile, "utf8")).pieces.find(p => p.from === pos && p.to === pos);
assert(lastNote.text.trim().length > 0);

function leaked(url) {
  const path = new URL(url).pathname;
  if (blockInfo(url)) return leaksIn([url], { [sid]: pos }).length > 0;
  if (path === `/data/${sid}/manifest.json`) return false;
  const match = path.match(/^\/data\/([^/]+)\/recap\/c(\d{4})\.json$/);
  return !match || match[1] !== sid || +match[2] < 1 || +match[2] > pos;
}
const testURL = `http://localhost/data/${sid}/`;
for (const path of ["recap/c0493.json", "b1/0493.json"]) assert(leaked(testURL + path));
for (const path of ["recap/c0492.json", "b1/0492.json"]) assert(!leaked(testURL + path));

async function measure(browser, base, back, run) {
  const page = await browser.newPage({ ...desktop, reducedMotion: "no-preference", serviceWorkers: "block" });
  const urls = [], errors = [];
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
    window.wheels = 0;
    addEventListener("click", () => window.clicks++, true);
    addEventListener("wheel", e => { if (e.isTrusted) window.wheels++; }, { capture: true, passive: true });
  }, { sid, pos });
  await page.goto(new URL(`${dir.path}?series=${sid}#/`, base).href);
  await page.waitForFunction(() => document.documentElement.dataset.cwReady === "1");
  await page.click("#begin");
  await page.click(`[data-back="${back}"]`);
  await page.waitForSelector("main[data-tour] #passage section:first-child:not([aria-busy]) [data-anchor]");
  const start = await page.evaluate(() => {
    const p = document.getElementById("passage");
    const line = document.getElementById("line").getBoundingClientRect(), y = line.top + line.height / 2;
    const first = p.querySelector("[data-anchor]").getBoundingClientRect();
    return { clicks: window.clicks, first: p.querySelector("[data-from]").dataset.from, top: p.scrollTop,
      aligned: first.top <= y && y <= first.bottom, viewport: { width: innerWidth, height: innerHeight } };
  });
  assert.deepEqual(start.viewport, desktop.viewport);
  assert(start.aligned, "The first passage must be at the reading line");
  assert(await page.isVisible("#air"), "WebGL canvas missing");
  assert.equal(start.clicks, 2, "Both opening clicks must register");
  assert.equal(start.first, String(back === "all" ? 1 : pos - Number(back) + 1));
  assert.equal(start.top, 0);
  const result = await run(page);
  await page.waitForSelector(`#passage section[data-to="${pos}"]:not([aria-busy]) [data-anchor]`, { timeout: 5000 });
  const end = await page.evaluate(expected => {
    const p = document.getElementById("passage"), line = document.getElementById("line").getBoundingClientRect();
    const last = [...p.querySelectorAll("[data-anchor]")].at(-1);
    const rect = last.getBoundingClientRect(), y = line.top + line.height / 2, area = p.getBoundingClientRect();
    const text = last.innerText.trim().replace(/\s+/g, " ");
    return { clicks: window.clicks, wheels: window.wheels, chapter: last.closest("[data-to]").dataset.to,
      ends: text.length > 0 && expected.trim().replace(/\s+/g, " ").endsWith(text),
      shown: line.height > 0 && y > Math.max(0, area.top) && y < Math.min(innerHeight, area.bottom),
      line: y, top: rect.top, bottom: rect.bottom, scroll: p.scrollTop };
  }, lastNote.text);
  assert(await page.isVisible("#air"), "WebGL canvas lost");
  await page.close();
  assert.deepEqual(errors, []);
  assert(urls.some(u => blockInfo(u)?.end === pos));
  assert(urls.some(u => new URL(u).pathname === `/data/${sid}/recap/${lastName}`));
  const leaks = urls.filter(leaked).length;
  assert.equal(leaks, 0);
  assert.equal(end.chapter, String(pos));
  assert(end.ends, "The final passage must contain the end of the published note");
  assert(end.shown && end.top <= end.line && end.line <= end.bottom, JSON.stringify(end));
  assert(Number.isInteger(end.clicks) && Number.isInteger(end.wheels));
  assert(end.scroll > 0);
  return { ...result, ...end, clicks: end.clicks - start.clicks, requests: urls.length, leaks };
}

async function wheel(page) {
  await page.waitForSelector("#paths .compass[data-id]");
  const box = await page.locator("#passage section").first().boundingBox();
  await page.mouse.move(box.x - 6, box.y + 10);
  await page.evaluate(() => {
    const sample = () => {
      const { pose, lit } = window.fogExplore.state();
      const stars = [...document.querySelectorAll("#paths .compass[data-id]")].map(g => {
        let weight = Number.parseFloat(getComputedStyle(g).opacity);
        for (let node = g.parentElement; node instanceof SVGElement; node = node.parentElement)
          weight *= Number.parseFloat(getComputedStyle(node).opacity);
        return [g.dataset.id, weight];
      });
      return structuredClone({ pose, lit, stars, top: document.getElementById("passage").scrollTop });
    };
    window.before = sample();
    document.getElementById("passage").addEventListener("scroll", () => {
      requestAnimationFrame(() => { window.after = sample(); });
    }, { once: true });
  });
  await page.mouse.wheel(0, 200);
  await page.waitForFunction(() => window.after !== undefined);
  const [a, b] = await page.evaluate(() => [window.before, window.after]);
  assert.equal(a.top, 0);
  assert(b.top > a.top);
  for (const key of ["x", "y", "z"]) assert(Number.isFinite(a.pose[key]) && Number.isFinite(b.pose[key]));
  const distance = Math.hypot(...["x", "y", "z"].map(key => b.pose[key] - a.pose[key]));
  assert(distance > 0, "Camera unchanged in first frame");
  function changed(first, next) {
    for (const items of [first, next]) {
      assert(Array.isArray(items) && items.length > 0);
      for (const [id, weight] of items) assert(typeof id === "string" && id && Number.isFinite(weight));
    }
    const visible = items => {
      const map = new Map();
      for (const [id, weight] of items)
        if (weight > 0 && (!map.has(id) || weight > map.get(id))) map.set(id, weight);
      return map;
    };
    const from = visible(first), to = visible(next);
    assert(from.size && to.size);
    return [...new Set([...from.keys(), ...to.keys()])].filter(id => from.get(id) !== to.get(id)).length;
  }
  const lit = changed(a.lit, b.lit), stars = changed(a.stars, b.stars);
  assert(lit > 0 && stars > 0, "Lights unchanged in first frame");
  for (let count = 1; count < 200; count++) {
    const { top, max } = await page.evaluate(() => {
      const p = document.getElementById("passage");
      return { top: p.scrollTop, max: p.scrollHeight - p.clientHeight };
    });
    if (top >= max) return { count, step: b.top - a.top, distance, lit, stars };
    await page.mouse.wheel(0, 240);
    await page.waitForFunction(y => document.getElementById("passage").scrollTop > y, top, { timeout: 5000 });
  }
  assert.fail("Wheel traversal did not finish");
}

async function timed(page) {
  return page.evaluate(async duration => {
    const p = document.getElementById("passage");
    if (!PerformanceObserver.supportedEntryTypes.includes("longtask")) throw Error("No long task observer");
    const entries = [];
    const observer = new PerformanceObserver(list => entries.push(...list.getEntries()));
    observer.observe({ type: "longtask" });
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    await frame();
    const control = performance.now();
    while (performance.now() - control < 80) { /* Check the observer outside the timed run. */ }
    await frame();
    entries.push(...observer.takeRecords());
    if (!entries.some(e => e.startTime <= control && e.startTime + e.duration >= control + 78))
      throw Error("Long task control missing");
    let frames = 0, moves = 0, elapsed;
    p.addEventListener("scroll", () => moves++);
    await frame();
    const start = performance.now();
    do {
      await frame();
      elapsed = performance.now() - start;
      p.scrollTop = (p.scrollHeight - p.clientHeight) * Math.min(1, elapsed / duration);
      frames++;
    } while (elapsed < duration);
    await frame();
    await frame();
    entries.push(...observer.takeRecords());
    observer.disconnect();
    for (const e of entries) if (!Number.isFinite(e.startTime) || !Number.isFinite(e.duration)) throw Error("Invalid task");
    const tasks = entries.filter(e => e.duration > 50 && e.startTime < start + duration && e.startTime + e.duration > start);
    return { duration, elapsed, frames, moves, tasks: tasks.map(e => e.duration) };
  }, 10000);
}

const server = await createServer({ configFile: join(root, "vite.config.mjs"),
  server: { port: 5599, strictPort: false, hmr: false }, logLevel: "error" });
let browser;
try {
  await server.listen();
  const base = server.resolvedUrls.local[0];
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
  const w = await measure(browser, base, "50", wheel);
  assert.equal(w.clicks, 0);
  assert.equal(w.wheels, w.count);
  console.log(`${w.clicks} clicks after opening, ${w.wheels} wheels, chapter ${w.chapter} at ${w.top}..${w.bottom} px, line ${w.line} px`);
  console.log(`First frame after ${w.step} px, camera moved ${w.distance.toFixed(6)}, ${w.lit} lights and ${w.stars} SVG stars changed`);
  const t = await measure(browser, base, "all", timed);
  assert(t.elapsed >= t.duration && t.frames > 1 && t.moves > 1);
  console.log(`${t.tasks.length} tasks over 50 ms in ${t.duration} ms, ${t.frames} frames, ${t.moves} scroll events, ${t.scroll} px to chapter ${t.chapter}`);
  console.log(`${w.leaks + t.leaks} leaked requests in ${w.requests + t.requests} data requests`);
} finally {
  await browser?.close();
  await server.close();
}
