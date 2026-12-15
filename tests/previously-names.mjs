// Run with node tests/previously-names.mjs [phone] [desktop] against the local preview data.
// Pointing at the Previously On chart (Last 50 at chapter 492): at every passage at rest the script taps (phone)
// or clicks (desktop) the middle of each lit star's name and the centre of each lit star, and counts which open
// that light's preview. The stars are the control: if they do not open their previews, the reading is broken.
// Names whose middle lies under the header or the recap's panel are left out. Each preview is closed before the
// next tap, and the script counts the taps that found a name away from where it was when the passage came to
// rest. It prints each name that did not open its own preview. Findings, not a gate: the script fails only on
// page errors, leaked requests or a failed control.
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

function leaked(url) {
  const path = new URL(url).pathname;
  if (blockInfo(url)) return leaksIn([url], { [sid]: pos }).length > 0;
  if (path === `/data/${sid}/manifest.json`) return false;
  const match = path.match(/^\/data\/([^/]+)\/recap\/c(\d{4})\.json$/);
  return !match || match[1] !== sid || +match[2] < 1 || +match[2] > pos;
}

// The targets on the chart now: each lit star (weight at least one half) and its name if shown (opacity at
// least .3), with the distance from the name's middle to its star.
function targets() {
  const state = window.fogExplore.state(), main = document.querySelector("main").getBoundingClientRect();
  // On the desktop the recap's column spans the screen and the chart shows through its empty part.
  const free = (x, y) => {
    const el = document.elementFromPoint(x, y);
    return !!el && (el.id === "passage" || !el.closest("#flight,header,#title,button:not(.name),#preview,aside,form,dialog"));
  };
  const out = [];
  for (const [id, w] of state.lit ?? []) {
    if (w < .5) continue;
    const q = window.fogExplore.project(id);
    if (!q || q[2] < .3) continue;
    const star = [main.left + q[0], main.top + q[1]];
    if (free(...star)) out.push({ id, kind: "star", x: star[0], y: star[1], far: 0 });
    const label = document.querySelector(`#labels .name[data-id="${CSS.escape(id)}"]`);
    if (!label || label.style.visibility === "hidden" || +label.style.opacity < .3) continue;
    const r = label.querySelector("b").getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    // For the report of a name that does not open its own preview: its letters and its button at rest.
    const box = el => { const b = el.getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map(Math.round).join(","); };
    if (free(x, y)) out.push({ id, kind: "name", x, y, far: Math.hypot(x - star[0], y - star[1]),
      letters: box(label.querySelector("b")), button: box(label) });
  }
  return out;
}

// Where each shown name is, to tell whether the chart is as it was when the passage came to rest.
function places() {
  return Object.fromEntries([...document.querySelectorAll("#labels .name")]
    .filter(el => el.style.visibility !== "hidden" && +el.style.opacity >= .3).map(el => [el.dataset.id, el.style.transform]));
}

// What lies under a point, top first.
function under([x, y]) {
  return document.elementsFromPoint(x, y).slice(0, 3).map(el =>
    el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + [...el.classList].map(c => "." + c).join("")).join(" > ");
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
  const rows = [];
  for (const [i, anchor] of anchors.entries()) {
    await page.evaluate(y => { document.getElementById("passage").scrollTop = y; }, anchor.y);
    await page.waitForTimeout(400);
    const rest = await page.evaluate(places);
    for (const target of await page.evaluate(targets)) {
      // Scrolling the column closes any preview, so each target starts from none.
      await page.evaluate(() => document.getElementById("passage").dispatchEvent(new Event("scroll")));
      await page.waitForTimeout(60);
      const now = await page.evaluate(places), hit = await page.evaluate(under, [target.x, target.y]);
      const moved = Object.keys(rest).filter(id => now[id] !== rest[id]);
      if (vp.hasTouch) await page.touchscreen.tap(target.x, target.y);
      else await page.mouse.click(target.x, target.y);
      await page.waitForTimeout(250);
      const shown = await page.evaluate(() => {
        const card = document.getElementById("preview");
        return card.classList.contains("on") ? card.dataset.id : null;
      });
      rows.push({ ...target, passage: i + 1, shown, moved, hit });
    }
    if (!vp.hasTouch) await page.mouse.move(1, vp.viewport.height - 1);
  }
  await context.close();
  assert.deepEqual(errors, []);
  assert.equal(urls.filter(leaked).length, 0, "Leaked requests");
  return rows;
}

function report(vp, rows) {
  const stars = rows.filter(r => r.kind === "star"), names = rows.filter(r => r.kind === "name");
  const own = list => list.filter(r => r.shown === r.id).length;
  const other = list => list.filter(r => r.shown && r.shown !== r.id).length;
  // Control: the stars must open their own previews, or the taps or the reading do not work.
  assert(stars.length && own(stars) >= stars.length - 2, `Stars did not open their previews on ${vp.id}: ${own(stars)} of ${stars.length}`);
  const far = names.filter(r => r.far > 24), passages = new Set(rows.map(r => r.passage)).size;
  console.log(`${vp.id}: ${names.length} names and ${stars.length} stars in ${passages} passages`);
  console.log(`  names: ${own(names)} opened their own preview, ${other(names)} another, ${names.length - own(names) - other(names)} none`);
  console.log(`  names more than 24 px from their star: ${own(far)} of ${far.length} opened their own preview`);
  console.log(`  stars (the control): ${own(stars)} of ${stars.length} opened their own preview, ${other(stars)} another`);
  console.log(`  taps that found a name away from its place at rest: ${rows.filter(r => r.moved.length).length} of ${rows.length}`);
  for (const r of names.filter(r => r.shown !== r.id)) {
    console.log(`  name not opened: passage ${r.passage}, ${r.id}, tap ${Math.round(r.x)},${Math.round(r.y)}, ` +
      `opened ${r.shown ?? "none"}, ${Math.round(r.far)} px from its star; at rest its letters ${r.letters} and button ${r.button}; ` +
      `under the tap ${r.hit}; away from their places ${r.moved.join(", ") || "none"}`);
  }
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
