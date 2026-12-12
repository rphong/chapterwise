// Frame-time meter for the lantern page, in the capture browser (software WebGL: it says nothing about a phone).
//
//   node site/directions/fog-ui-lantern/timing.mjs [--viewport desktop|phone|both]
//
// Loads the recap reader exactly as stability.mjs does (same server, reader state and request gate), plays
// ?play=explore with ?timing=1 (the page then records one sample per drawn frame in window.fogTimings: the draw's
// time with a GPU sync, whether the fog was marched or reused, the fog target's size, the quality tier) and prints
// the median and 95th percentile of frames that marched the fog and of frames that reused it, and the median
// interval between frames. It writes nothing.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { chromium } from "@playwright/test";
import { leaksIn } from "../../../tools/gate-requests.mjs";
import { directions, VIEWPORTS } from "../../../tools/capture.mjs";
import { statesFor, withQuery } from "../../../tools/review-states.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..", "..");
const argv = process.argv.slice(2);
const pick = argv.includes("--viewport") ? argv[argv.indexOf("--viewport") + 1] : "both";
const dir = directions().find((d) => d.slug === "fog-ui-lantern");
const state = statesFor(dir).find((s) => s.id === "recap");
const viewports = VIEWPORTS.filter((v) => pick === "both" || v.id === pick);
if (!viewports.length) { console.error("usage: node site/directions/fog-ui-lantern/timing.mjs [--viewport desktop|phone|both]"); process.exit(2); }

const quantile = (a, q) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
const server = await createServer({ configFile: join(root, "vite.config.mjs"), server: { port: 5440, strictPort: false }, logLevel: "error" });
await server.listen();
const base = server.resolvedUrls.local[0].replace(/\/$/, "");
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
let failed = false;
try {
  for (const vp of viewports) {
    const ctx = await browser.newContext({ ...vp, colorScheme: "light", reducedMotion: "no-preference" });
    const page = await ctx.newPage();
    const requests = [], errors = [];
    page.on("request", (r) => requests.push(r.url()));
    page.on("pageerror", (e) => errors.push(String(e.message ?? e)));
    await page.addInitScript((positions) => {
      localStorage.clear();
      const ids = Object.keys(positions);
      if (ids.length) localStorage.setItem("chapterwise:series", ids[0]);
      for (const id of ids) localStorage.setItem(`chapterwise:${id}:pos`, String(positions[id]));
    }, state.positions);
    await page.goto(`${base}${withQuery(state.url, "play=explore&timing=1")}`, { waitUntil: "load" });
    await page.waitForFunction(() => document.documentElement.dataset.cwReady === "1", null, { timeout: 20000 });
    await page.waitForTimeout(4500);
    const { samples, info } = await page.evaluate(() => ({ samples: window.fogTimings ?? [], info: window.fogExplore?.info?.() ?? null }));
    await ctx.close();
    const leaks = leaksIn(requests.filter((u) => u.includes("/data/")), state.positions);
    if (errors.length || leaks.length) { failed = true; for (const e of [...errors, ...leaks].slice(0, 3)) console.log("problem " + String(e).slice(0, 200)); }
    const march = samples.filter((s) => s.fogDrawn).map((s) => s.ms), reuse = samples.filter((s) => !s.fogDrawn).map((s) => s.ms);
    const gaps = samples.slice(1).map((s, i) => s.t - samples[i].t);
    const last = samples.at(-1) ?? {};
    const f = (x) => Number.isFinite(x) ? x.toFixed(1) : "n/a";
    console.log(`${vp.id} ${vp.viewport.width}x${vp.viewport.height} at ${vp.deviceScaleFactor ?? 1}x, ?play=explore: ${samples.length} frames; ` +
      `fog marched in ${march.length}: median ${f(quantile(march, 0.5))} ms, p95 ${f(quantile(march, 0.95))} ms; ` +
      `fog reused in ${reuse.length}: median ${f(quantile(reuse, 0.5))} ms; frame interval median ${f(quantile(gaps, 0.5))} ms; ` +
      `fog target ${last.rw}x${last.rh}, ${last.steps} steps, tier ${last.tier}${last.software ? " (software)" : ""}; info ${JSON.stringify(info?.measured ?? null)}`);
  }
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
