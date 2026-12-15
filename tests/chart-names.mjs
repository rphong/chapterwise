// Run with node tests/chart-names.mjs [phone] [desktop] against the local preview data.
// The open chart at chapter 492 (no recap): at the start and after each of two presses on the deeper button,
// the script points at each shown name and counts which open that light's preview. A tap (phone) or the mouse
// (desktop, pointing: a click opens the entry and flies the camera, and both go through the same search) goes
// to the middle of the name's letters, the middle of its caption, and 2 px inside each edge of the area a
// 44 px target would cover around its box. Each named star at its centre is the control: those outside every
// other name's box must open their own previews, or the reading is broken (a name may lie over a lesser star
// and answer for it). Each point is read again just before it is used, as names move when previews come and go.
// Findings, not a gate: the script fails only on page errors, leaked requests or a failed control.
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

// The names shown on the chart now (opacity at least .3).
const shownNames = () => [...document.querySelectorAll("#labels .name")]
  .filter(el => el.style.visibility !== "hidden" && +el.style.opacity >= .3).map(el => el.dataset.id);

// One target as the chart stands now, or null when its name no longer shows or the point is under the page's
// controls: kind "letters" and "caption" are the middles of the name's two lines, "top", "bottom", "left" and
// "right" lie 2 px inside the edges of the area a 44 px target would cover (the name's box, widened to 44 px each
// way about its middle), and "star" is the star's centre. covered: the point lies inside another shown name's
// box as the scene reads it (4 px each side, 3 above and below), where that name answers for it by design.
function locate([id, kind]) {
  const free = (x, y) => {
    const el = document.elementFromPoint(x, y);
    return !!el && !el.closest("header,#title,button:not(.name),#preview,aside,form,dialog,article,#scale,#lookup,#rings");
  };
  const shown = [...document.querySelectorAll("#labels .name")].filter(el => el.style.visibility !== "hidden" && +el.style.opacity >= .3);
  const el = shown.find(el => el.dataset.id === id);
  if (!el) return null;
  const r = el.getBoundingClientRect(), main = document.querySelector("main").getBoundingClientRect();
  const middle = node => { const b = node?.getBoundingClientRect(); return b && [b.left + b.width / 2, b.top + b.height / 2]; };
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2, hw = Math.max(22, r.width / 2), hh = Math.max(22, r.height / 2);
  const q = window.fogExplore.project(id);
  const p = { letters: middle(el.querySelector("b")), caption: middle(el.querySelector("i")),
    top: [cx, cy - hh + 2], bottom: [cx, cy + hh - 2], left: [cx - hw + 2, cy], right: [cx + hw - 2, cy],
    star: q && q[2] > .3 ? [main.left + q[0], main.top + q[1]] : null }[kind];
  if (!p || !free(...p)) return null;
  const covered = shown.some(other => {
    if (other === el) return false;
    const b = other.getBoundingClientRect();
    return p[0] >= b.left - 4 && p[0] <= b.right + 4 && p[1] >= b.top - 3 && p[1] <= b.bottom + 3;
  });
  return { x: p[0], y: p[1], w: r.width, h: r.height, covered };
}

async function settle(page) {
  await page.waitForFunction(() => { const c = window.fogExplore.cam; return c.mode === "free" && !c.vx && !c.vy && !c.vz; }, null, { timeout: 8000 });
  await page.waitForTimeout(500);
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
  const rows = [];
  for (let pose = 0; pose <= presses; pose++) {
    if (pose) { await page.evaluate(() => document.getElementById("deeper").click()); await settle(page); }
    const kinds = ["letters", "caption", "top", "bottom", "left", "right", "star"];
    for (const [id, kind] of (await page.evaluate(shownNames)).flatMap(id => kinds.map(kind => [id, kind]))) {
      await page.keyboard.press("Escape");
      // Names crowded out by the last preview card fade back in over 200 ms; each point is read again after.
      await page.waitForTimeout(250);
      const target = await page.evaluate(locate, [id, kind]);
      if (!target) continue;
      if (vp.hasTouch) await page.touchscreen.tap(target.x, target.y);
      else await page.mouse.move(target.x, target.y, { steps: 2 });
      await page.waitForTimeout(120);
      const shown = await page.evaluate(() => {
        const card = document.getElementById("preview"), state = window.fogExplore.state();
        return state.entry ?? (card.classList.contains("on") ? card.dataset.id : null);
      });
      rows.push({ ...target, id, kind, pose, shown });
      if (!vp.hasTouch) await page.mouse.move(1, 1);
    }
    await page.keyboard.press("Escape");
  }
  await context.close();
  assert.deepEqual(errors, []);
  assert.equal(urls.filter(leaked).length, 0, "Leaked requests");
  return rows;
}

function report(vp, rows) {
  const of = kind => rows.filter(r => r.kind === kind);
  const own = list => list.filter(r => r.shown === r.id).length;
  const other = list => list.filter(r => r.shown && r.shown !== r.id).length;
  const stars = of("star").filter(r => !r.covered);
  const names = new Map(rows.map(r => [r.pose + "|" + r.id, r]));
  const small = [...names.values()].filter(r => r.w < 43.5 || r.h < 43.5);
  const least = ["w", "h"].map(k => Math.min(...[...names.values()].map(r => r[k])));
  console.log(`${vp.id}: ${names.size} names in ${presses + 1} poses; ${small.length} with a box under 44 px either way (narrowest ${Math.round(least[0])} px, lowest ${Math.round(least[1])} px)`);
  const line = (label, list) => console.log(`  ${label.padEnd(14)} ${own(list)} of ${list.length} opened their own preview, ${other(list)} another, ${list.length - own(list) - other(list)} none`);
  for (const kind of ["letters", "caption", "top", "bottom", "left", "right"]) line(kind, of(kind));
  line("star", stars);
  line("covered star", of("star").filter(r => r.covered));
  for (const r of stars.filter(r => r.shown !== r.id)) console.log(`  star ${r.id} at pose ${r.pose} (${Math.round(r.x)}, ${Math.round(r.y)}) showed ${r.shown}`);
  // Control: the stars must open their own previews, or the pointing or the reading does not work.
  assert(stars.length && own(stars) >= stars.length - 2, `Stars did not open their previews on ${vp.id}: ${own(stars)} of ${stars.length}`);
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
