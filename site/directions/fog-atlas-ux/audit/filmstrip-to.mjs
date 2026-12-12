// A copy of tools/filmstrip.mjs that writes to site/directions/fog-atlas-ux/audit/strips/<slug>/ instead of the
// direction's own strips folder, so the audit can strip fog-ui-atlas without writing into it. Nothing else changed.
//
// Motion strip: one image of a page at several moments, for judging motion without a video.
//
//   node tools/filmstrip.mjs --only <slug> [--state recap] [--query "play=advance"] [--name advance]
//        [--at 0,150,300,600,1000,1600,2400] [--viewport phone|desktop|both]
//        [--click "<css selector>"] [--eval "<one line of script>"] [--after <series>=<chapter>,...]
//
// Loads a direction exactly as tools/capture.mjs does (the same reader and review state), waits for
// cwReady, optionally clicks or runs a line of script, then photographs the page at each time in --at,
// counted in milliseconds from that moment. Writes site/directions/<slug>/strips/<name>-<viewport>.jpg with
// the real time under each frame, and prints how much consecutive frames differ (mean change per colour
// channel, 0 to 255, measured on the frames themselves): a strip whose frames do not differ shows no motion.
// The spoiler gate applies to every request made while it played. A leak, a page error or a page that never
// became ready fails the run. Requests made before the click or script are judged against the review state's
// chapters. Requests made after it are judged against the same chapters unless --after names the chapter the
// action sets (for example --after lotm=150 when the script enters chapter 150 on a first visit): a page that
// then asks for anything past that chapter still fails.
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { chromium } from "@playwright/test";
import { leaksIn } from "../../../../tools/gate-requests.mjs";
import { directions, VIEWPORTS } from "../../../../tools/capture.mjs";
import { statesFor, withQuery } from "../../../../tools/review-states.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..", "..", "..");
const dirs = join(root, "site", "directions");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function args() {
  const a = process.argv.slice(2);
  const val = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : null; };
  const at = (val("--at") ?? "0,150,300,600,1000,1600,2400").split(",").map((x) => Number(x));
  return {
    only: val("--only"), state: val("--state"), query: val("--query") ?? "", name: val("--name"),
    viewport: val("--viewport") ?? "both", click: val("--click"), script: val("--eval"), at,
    after: val("--after"),
  };
}

async function play(browser, base, dir, state, vp, opts) {
  const ctx = await browser.newContext({ ...vp, colorScheme: "light", reducedMotion: "no-preference" });
  const page = await ctx.newPage();
  const requests = [];
  const errors = [];
  page.on("request", (r) => requests.push(r.url()));
  page.on("pageerror", (e) => errors.push(String(e.message ?? e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()}`); });
  await page.addInitScript((positions) => {
    localStorage.clear();
    const ids = Object.keys(positions);
    if (ids.length) localStorage.setItem("chapterwise:series", ids[0]);
    for (const id of ids) localStorage.setItem(`chapterwise:${id}:pos`, String(positions[id]));
  }, state.positions);
  await page.goto(`${base}${withQuery(state.url, opts.query)}`, { waitUntil: "load" });
  let ready = true;
  try {
    await page.waitForFunction(() => document.documentElement.dataset.cwReady === "1", null, { timeout: 20000 });
  } catch {
    ready = false;
  }
  const cut = requests.length;
  if (opts.click) await page.click(opts.click, { timeout: 5000 });
  if (opts.script) await page.evaluate(opts.script);
  const t0 = Date.now();
  const frames = [];
  for (const ms of opts.at) {
    const wait = ms - (Date.now() - t0);
    if (wait > 0) await page.waitForTimeout(wait);
    const at = Date.now() - t0;
    const buf = await page.screenshot({ type: "jpeg", quality: 72 });
    frames.push({ at, b64: buf.toString("base64") });
  }
  await ctx.close();
  const isData = (u) => u.includes("/data/");
  const before = requests.slice(0, cut).filter(isData);
  const after = requests.slice(cut).filter(isData);
  const leaks = [...leaksIn(before, state.positions), ...leaksIn(after, { ...state.positions, ...(opts.afterPos ?? {}) })];
  return { frames, ready, errors, leaks, data_requests: before.length + after.length };
}

// Lays the frames out in one image and measures, on those same frames, how much each differs from the last.
async function compose(browser, file, title, vp, frames) {
  const cols = vp.id === "phone" ? frames.length : Math.min(frames.length, 4);
  const w = vp.id === "phone" ? 250 : 460;
  const width = cols * w + (cols - 1) * 8;
  const html = `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;padding:14px;background:#15151a;color:#ddd;font:13px/1.3 system-ui,sans-serif;width:${width}px}
    h1{font-size:17px;margin:0 0 10px}.g{display:grid;grid-template-columns:repeat(${cols},${w}px);gap:8px}
    figure{margin:0}img{width:100%;display:block}figcaption{color:#aaa;padding:3px 0 6px}
  </style><h1>${esc(title)}</h1><div class="g">${frames.map((f) =>
    `<figure><img src="data:image/jpeg;base64,${f.b64}"><figcaption>${f.at} ms</figcaption></figure>`).join("")}</div>`;
  const ctx = await browser.newContext({ viewport: { width: width + 28, height: 600 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.setContent(html, { waitUntil: "load" });
  const diffs = await page.evaluate(async () => {
    const imgs = [...document.images];
    await Promise.all(imgs.map((i) => i.decode()));
    const W = 96;
    const data = imgs.map((img) => {
      const H = Math.max(1, Math.round((W * img.naturalHeight) / img.naturalWidth));
      const c = Object.assign(document.createElement("canvas"), { width: W, height: H });
      const g = c.getContext("2d");
      g.drawImage(img, 0, 0, W, H);
      return g.getImageData(0, 0, W, H).data;
    });
    const out = [];
    for (let i = 1; i < data.length; i++) {
      const a = data[i - 1], b = data[i];
      if (a.length !== b.length) throw new Error("frames differ in size");
      let sum = 0;
      for (let k = 0; k < a.length; k += 4) sum += Math.abs(a[k] - b[k]) + Math.abs(a[k + 1] - b[k + 1]) + Math.abs(a[k + 2] - b[k + 2]);
      out.push(sum / ((a.length / 4) * 3));
    }
    return out;
  });
  await page.screenshot({ path: file, fullPage: true, type: "jpeg", quality: 80 });
  await ctx.close();
  return diffs;
}

async function main() {
  const opts = args();
  const usage = "usage: node tools/filmstrip.mjs --only <slug> [--state id] [--query \"play=name\"] [--name n] [--at 0,150,...] [--viewport phone|desktop|both] [--click sel] [--eval js] [--after lotm=150]";
  if (!opts.only) { console.error(usage); process.exit(2); }
  if (opts.after !== null) {
    const parts = opts.after.split(",");
    if (!parts.every((x) => /^[a-z0-9-]+=[1-9][0-9]*$/.test(x))) { console.error("--after takes series=chapter pairs, for example lotm=150"); process.exit(2); }
    if (!opts.click && !opts.script) { console.error("--after names the chapter a --click or --eval sets; give one of them"); process.exit(2); }
    opts.afterPos = Object.fromEntries(parts.map((x) => { const [k, v] = x.split("="); return [k, Number(v)]; }));
  }
  if (opts.at.length < 2 || opts.at.some((x) => !Number.isFinite(x) || x < 0)) {
    console.error("--at needs two or more times in milliseconds, for example 0,150,300,600"); process.exit(2);
  }
  const dir = directions().find((d) => d.slug === opts.only);
  if (!dir) { console.error(`no direction "${opts.only}" with an index.html (see site/directions/directions.json)`); process.exit(2); }
  const states = statesFor(dir);
  const state = opts.state ? states.find((s) => s.id === opts.state) : states[0];
  if (!state) { console.error(`${dir.slug} has no state "${opts.state}"; it has: ${states.map((s) => s.id).join(", ")}`); process.exit(2); }
  const vps = VIEWPORTS.filter((v) => opts.viewport === "both" || v.id === opts.viewport);
  if (!vps.length) { console.error("--viewport is phone, desktop or both"); process.exit(2); }
  if (!existsSync(join(root, "site", "data"))) { console.error("site/data is missing: build it first"); process.exit(2); }
  const name = (opts.name ?? (opts.query || state.id)).replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || state.id;
  const server = await createServer({ configFile: join(root, "vite.config.mjs"), server: { port: 5399, strictPort: false }, logLevel: "error" });
  await server.listen();
  const base = server.resolvedUrls.local[0].replace(/\/$/, "");
  const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
  let failed = 0;
  try {
    for (const vp of vps) {
      const r = await play(browser, base, dir, state, vp, opts);
      const out = join(here, "strips", dir.slug);
      mkdirSync(out, { recursive: true });
      const file = join(out, `${name}-${vp.id}.jpg`);
      const title = `${dir.title} · ${state.id}${opts.query ? ` · ?${opts.query}` : ""}${opts.click ? ` · click ${opts.click}` : ""}${opts.script ? " · script" : ""}${opts.after ? ` · after ${opts.after}` : ""} · ${vp.id}`;
      const diffs = await compose(browser, file, title, vp, r.frames);
      const why = [!r.ready && "NOT READY", r.errors.length && `${r.errors.length} error(s)`, r.leaks.length && `${r.leaks.length} LEAK(S)`].filter(Boolean);
      if (why.length) failed += 1;
      const largest = Math.max(...diffs);
      console.log(`${why.length ? "FAIL" : "ok  "} ${dir.slug} ${state.id} ${vp.id}: ${r.frames.length} frame(s) at ${r.frames.map((f) => f.at).join(", ")} ms ${why.join(", ")}`);
      console.log(`     change between frames (0-255): ${diffs.map((x) => x.toFixed(2)).join(", ")}; largest ${largest.toFixed(2)}`);
      if (largest < 0.05) console.log("     warn nothing moved: every frame is the same picture");
      for (const e of r.errors.slice(0, 3)) console.log(`     ${e.slice(0, 220)}`);
      for (const l of r.leaks) console.log(`     LEAK ${l}`);
      console.log(`     ${file}`);
    }
  } finally {
    await browser.close();
    await server.close();
  }
  process.exit(failed ? 1 : 0);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
