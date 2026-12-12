// The fixed requirements the sequences do not cover: the chart without WebGL (?gl=0), reduced motion (the +
// button cuts instead of gliding), ?frame=1 to 4, ?play=explore and ?play=lookup. Reader at chapter 279.
//
//   node site/directions/fog-atlas-ux/audit/extras.mjs --page fog-ui-atlas|fog-atlas-ux
//
// Frames go to audit/frames/<page>/extras/. The log holds interface copy and counts only.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { chromium } from "@playwright/test";
import { leaksIn } from "../../../../tools/gate-requests.mjs";
import { directions, VIEWPORTS } from "../../../../tools/capture.mjs";
import { statesFor, withQuery } from "../../../../tools/review-states.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..", "..", "..");
const argv = process.argv.slice(2);
const slug = argv[argv.indexOf("--page") + 1] ?? "fog-atlas-ux";
const dir = directions().find((d) => d.slug === slug);
if (!dir) { console.error(`no direction "${slug}"`); process.exit(2); }
const state = statesFor(dir).find((s) => s.id === "recap");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const out = join(here, "frames", slug, "extras");
mkdirSync(out, { recursive: true });

const server = await createServer({ configFile: join(root, "vite.config.mjs"), server: { port: 5440, strictPort: false }, logLevel: "error" });
await server.listen();
const base = server.resolvedUrls.local[0].replace(/\/$/, "");
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
let failed = 0;

async function open(vpId, query, { reduced = false } = {}) {
  const vp = VIEWPORTS.find((v) => v.id === vpId);
  const ctx = await browser.newContext({ ...vp, colorScheme: "light", reducedMotion: reduced ? "reduce" : "no-preference" });
  const page = await ctx.newPage();
  const errors = [], urls = [];
  page.on("pageerror", (e) => errors.push(String(e.message ?? e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()}`); });
  page.on("request", (r) => { if (r.url().includes("/data/")) urls.push(r.url()); });
  await page.addInitScript((positions) => {
    localStorage.clear();
    const ids = Object.keys(positions);
    if (ids.length) localStorage.setItem("chapterwise:series", ids[0]);
    for (const id of ids) localStorage.setItem(`chapterwise:${id}:pos`, String(positions[id]));
  }, state.positions);
  await page.goto(`${base}${withQuery(state.url, query)}`, { waitUntil: "load" });
  await page.waitForFunction(() => document.documentElement.dataset.cwReady === "1", null, { timeout: 25000 });
  return { ctx, page, errors, urls };
}
function report(name, r, facts) {
  const leaks = leaksIn(r.urls, state.positions);
  const bad = r.errors.length || leaks.length || facts.bad;
  if (bad) failed++;
  console.log(`${bad ? "FAIL" : "ok  "} ${slug} ${name}: ${facts.text}, ${r.urls.length} data requests, ${leaks.length} leaked, ${r.errors.length} errors`);
  for (const e of r.errors.slice(0, 3)) console.log(`     ${e.slice(0, 200)}`);
}

try {
  // Without WebGL: the flat chart. Counts its marks by shape and the names on show.
  for (const vp of ["desktop", "phone"]) {
    const r = await open(vp, "gl=0");
    await wait(2500);
    await r.page.screenshot({ path: join(out, `nogl-${vp}.jpg`), type: "jpeg", quality: 80 });
    const f = await r.page.evaluate(() => {
      const svg = document.getElementById("flat");
      const shown = (el) => el && getComputedStyle(el).display !== "none" && getComputedStyle(el).visibility !== "hidden";
      const names = [...document.querySelectorAll("#labels .name")].filter((el) => el.style.visibility !== "hidden" && Number(el.style.opacity || 1) > 0.25).length;
      return { flat: shown(svg), circles: svg?.querySelectorAll("circle").length ?? 0, rects: svg?.querySelectorAll("rect").length ?? 0, paths: svg?.querySelectorAll("path").length ?? 0, names, canvas: shown(document.getElementById("air")) };
    });
    report(`no WebGL ${vp}`, r, { text: `flat chart ${f.flat ? "shown" : "MISSING"}, ${f.circles} circles, ${f.rects} squares, ${f.paths} diamonds and triangles, ${f.names} names`, bad: !f.flat || f.names === 0 });
    await r.ctx.close();
  }

  // Reduced motion: + cuts to the next ring within two frames.
  for (const reduced of [true, false]) {
    const r = await open("desktop", "", { reduced });
    await wait(1500);
    const z0 = await r.page.evaluate(() => window.fogExplore.state().pose.z);
    const b = await r.page.locator("#deeper").boundingBox();
    await r.page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    const z2 = await r.page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res(window.fogExplore.state().pose.z)))));
    await wait(1500);
    const z9 = await r.page.evaluate(() => window.fogExplore.state().pose.z);
    const cut = Math.abs(z2 - z9) < 0.01 && Math.abs(z9 - z0) > 0.2;
    report(`+ with ${reduced ? "reduced motion" : "motion"}`, r, { text: `z ${z0.toFixed(3)} -> ${z2.toFixed(3)} two frames later -> ${z9.toFixed(3)} settled, ${cut ? "cut" : "glide"}`, bad: reduced ? !cut : false });
    await r.ctx.close();
  }

  // The review frames and the two plays.
  for (const q of ["frame=1", "frame=2", "frame=3", "frame=4", "play=explore", "play=lookup"]) {
    for (const vp of ["desktop", "phone"]) {
      const r = await open(vp, q);
      await wait(q.startsWith("play") ? 6000 : 2000);
      await r.page.screenshot({ path: join(out, `${q.replace("=", "-")}-${vp}.jpg`), type: "jpeg", quality: 76 });
      const f = await r.page.evaluate(() => {
        const st = window.fogExplore?.state() ?? {};
        const named = new Set([...document.querySelectorAll("#labels .name")].filter((el) => el.style.visibility !== "hidden" && Number(el.style.opacity || 1) > 0.25).map((el) => el.dataset.id));
        // Where each drawn tie ends: on screen, and with its name showing.
        const ends = (st.tieEnds ?? []).map((id) => window.fogExplore.project(id)).map((q, i) => ({ on: !!q && q[2] > 0.3 && q[0] >= 0 && q[0] <= innerWidth && q[1] >= 0 && q[1] <= innerHeight, named: named.has(st.tieEnds[i]) }));
        return { entry: !!st.entry, hits: st.hits ?? null, names: named.size, ties: ends.length, onScreen: ends.filter((e) => e.on).length, labelled: ends.filter((e) => e.named).length };
      });
      report(`?${q} ${vp}`, r, { text: `names ${f.names}, entry open ${f.entry}, search hits ${f.hits ?? 0}${f.ties ? `, ties drawn ${f.ties}: ${f.onScreen} end on screen, ${f.labelled} on a shown name` : ""}` });
      await r.ctx.close();
    }
  }
} finally {
  await browser.close();
  await server.close();
}
writeFileSync(join(out, "done.txt"), `failed ${failed}\n`);
process.exit(failed ? 1 : 0);
