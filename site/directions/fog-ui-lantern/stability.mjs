// Steady-fog meter: does the fog change when only the hover or the selection changes?
//
//   node site/directions/fog-ui-lantern/stability.mjs --page fog-explore|fog-ui-lantern [--viewport desktop|phone]
//
// Loads a direction the way tools/filmstrip.mjs does (same server, reader and review state, same request gate)
// and lets it settle. Without moving the view it photographs the page at rest, at rest again 1.5 s later (idle),
// with the pointer resting on a named light (hover), with the pointer gone again, and after clicking that light
// (select, checked against the camera pose where the page reports one). Last, as a positive control, it drags
// the view 40 px: the fog must then register as changed. For each pair it masks what the change may touch:
// every visible name, card, preview and control (their boxes with any shade or shadow they cast, widened by
// 20 px), and every bright pixel in either picture (lights, their halos and lit threads: luminance above 140,
// widened by 20 px). On what is left - the fog - it compares local averages (15 x 15 px, masked pixels left
// out) and prints the share of fog pixels whose average moved by more than 6 levels of 255, and the mean move.
// Thin threads vanish in the average; a relit or reshaped fog does not.
// Lantern addition (copied from fog-explore; the measurement above is unchanged and printed first): where the page
// reports a reader's lamp (window.fogExplore.lamp), a second block repeats every comparison with the lamp's pool
// also masked in both pictures (a circle of the radius past which the lamp adds exactly nothing). The first block
// says how much of the fog changed; the second says whether anything changed outside the lamp.
// It may load any direction read-only. It writes only into the stability/ folder beside this file.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { chromium } from "@playwright/test";
import { leaksIn } from "../../../tools/gate-requests.mjs";
import { directions, VIEWPORTS } from "../../../tools/capture.mjs";
import { statesFor, withQuery } from "../../../tools/review-states.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..", "..");
const out = join(here, "stability");
const LEVELS = 6, BRIGHT = 140, WIDEN = 20, RADIUS = 7;

const argv = process.argv.slice(2);
const val = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const slug = val("--page", null), vpId = val("--viewport", "desktop");
if (!slug) { console.error("usage: node site/directions/fog-ui-lantern/stability.mjs --page <slug> [--viewport desktop|phone]"); process.exit(2); }
const dir = directions().find((d) => d.slug === slug);
if (!dir) { console.error(`no direction "${slug}"`); process.exit(2); }
const state = statesFor(dir).find((s) => s.id === "recap");
const vp = VIEWPORTS.find((v) => v.id === vpId);
if (!state || !vp) { console.error("needs the recap state and a known viewport"); process.exit(2); }

// Boxes of everything drawn over the fog that may legitimately change: names, cards, previews, controls.
const boxesInPage = () => {
  const sel = "button,a,article,aside,header,form,input,svg,h1,h2,p,span,b,i,strong,em,kbd,li,#preview,#notice,#pointer";
  const W = innerWidth, H = innerHeight, boxes = [];
  for (const el of document.querySelectorAll(sel)) {
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden") continue;
    let o = 1;
    for (let p = el; p && p !== document.documentElement; p = p.parentElement) o *= Number(getComputedStyle(p).opacity);
    if (o < 0.02) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || r.right < 0 || r.bottom < 0 || r.left > W || r.top > H) continue;
    // A backdrop drawn by ::before or ::after belongs to its element (a card's shade reaches past its box).
    for (const pseudo of ["::before", "::after"]) {
      const ps = getComputedStyle(el, pseudo);
      if (ps.content === "none" || ps.content === "normal" || ps.display === "none" || !/absolute|fixed/.test(ps.position)) continue;
      const [t, rt, bt, lt] = [ps.top, ps.right, ps.bottom, ps.left].map(parseFloat);
      if ([t, rt, bt, lt].some(Number.isNaN)) continue;
      const x0 = Math.max(0, r.left + lt), y0 = Math.max(0, r.top + t), x1 = Math.min(W, r.right - rt), y1 = Math.min(H, r.bottom - bt);
      if (x1 > x0 && y1 > y0) boxes.push([x0, y0, x1 - x0, y1 - y0]);
    }
    if (r.width * r.height > 0.8 * W * H) continue;
    // So does its shadow.
    const sh = cs.boxShadow === "none" ? [] : (cs.boxShadow.match(/-?[\d.]+px/g) ?? []).map(parseFloat);
    const [ox = 0, oy = 0, blur = 0, spread = 0] = sh, e = blur + spread;
    boxes.push([r.left - Math.max(0, e - ox), r.top - Math.max(0, e - oy), r.width + Math.max(0, e - ox) + Math.max(0, e + ox), r.height + Math.max(0, e - oy) + Math.max(0, e + oy)]);
  }
  return boxes;
};

// Picks a named light near the right middle of the screen (clear of the card that opens on the left) and points
// at its name. Where the page reports its lights (fog-explore), it points at the light itself instead, and only
// lights close enough to read without a flight, and not under another name, qualify, so the selection is
// measured with the camera held; the pose and selection checks below confirm it.
const targetInPage = () => {
  const W = innerWidth, H = innerHeight;
  const shown = [...document.querySelectorAll(".name")].filter((el) => {
    const cs = getComputedStyle(el);
    return cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) >= 0.6 && el.getBoundingClientRect().width >= 4;
  });
  let best = null, bd = Infinity;
  for (const el of shown) {
    const r = el.getBoundingClientRect();
    let x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (window.fogExplore) {
      const q = window.fogExplore.project(el.dataset.id);
      if (!(q && q[2] < 3.2 && q[0] > W * 0.55 && q[0] < W - 140 && q[1] > H * 0.25 && q[1] < H * 0.75)) continue;
      [x, y] = q;
      const covered = shown.some((o) => {
        if (o === el) return false;
        const b = o.getBoundingClientRect();
        return x > b.left - 6 && x < b.right + 6 && y > b.top - 6 && y < b.bottom + 6;
      });
      if (covered) continue;
    }
    const d = Math.hypot(x - W * 0.68, y - H * 0.46);
    if (d < bd) { bd = d; best = { x, y, name: el.innerText.split("\n")[0].trim(), id: el.dataset.id ?? "" }; }
  }
  return best;
};

async function capture(browser, base) {
  const ctx = await browser.newContext({ ...vp, colorScheme: "light", reducedMotion: "no-preference" });
  const page = await ctx.newPage();
  const requests = [], errors = [];
  page.on("request", (r) => requests.push(r.url()));
  page.on("pageerror", (e) => errors.push(String(e.message ?? e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()}`); });
  // The reader's chapter, set exactly as capture and filmstrip set it.
  await page.addInitScript((positions) => {
    localStorage.clear();
    const ids = Object.keys(positions);
    if (ids.length) localStorage.setItem("chapterwise:series", ids[0]);
    for (const id of ids) localStorage.setItem(`chapterwise:${id}:pos`, String(positions[id]));
  }, state.positions);
  await page.goto(`${base}${withQuery(state.url, "")}`, { waitUntil: "load" });
  await page.waitForFunction(() => document.documentElement.dataset.cwReady === "1", null, { timeout: 20000 });
  await page.waitForTimeout(3000);
  const pose = () => page.evaluate(() => window.fogExplore?.state?.().pose ?? null);
  const shots = {};
  const snap = async (key) => {
    shots[key] = {
      png: (await page.screenshot({ type: "png" })).toString("base64"), boxes: await page.evaluate(boxesInPage), pose: await pose(),
      entry: await page.evaluate(() => window.fogExplore?.state?.().entry ?? null),
      lamp: await page.evaluate(() => window.fogExplore?.lamp?.() ?? null),
    };
  };
  await snap("rest");
  await page.waitForTimeout(1500);
  await snap("idle");
  const target = await page.evaluate(targetInPage);
  if (!target) throw new Error("no named light on screen to point at");
  await page.mouse.move(target.x, target.y, { steps: 6 });
  await page.waitForTimeout(700);
  await snap("hover");
  await page.mouse.move(vp.viewport.width - 3, 3, { steps: 6 });
  await page.waitForTimeout(900);
  await snap("away");
  await page.mouse.click(target.x, target.y);
  await page.waitForTimeout(2600);
  await snap("select");
  // Positive control: the same meter must see the fog move when the view itself moves (a 40 px drag).
  const W = vp.viewport.width, H = vp.viewport.height;
  await page.mouse.move(W * 0.83, H * 0.86);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) { await page.mouse.move(W * 0.83 - i * 5, H * 0.86); await page.waitForTimeout(30); }
  await page.waitForTimeout(400);
  await page.mouse.up();
  await page.waitForTimeout(1800);
  await snap("pan");
  await ctx.close();
  const data = requests.filter((u) => u.includes("/data/"));
  return { shots, target, errors, leaks: leaksIn(data, state.positions), dataRequests: data.length };
}

// Runs in a blank page: decodes two pictures, builds the mask, compares local averages, draws a map.
const compareInPage = async ({ a, b, boxes, circles = [], LEVELS, BRIGHT, WIDEN, RADIUS }) => {
  const load = async (src) => { const img = new Image(); img.src = "data:image/png;base64," + src; await img.decode(); return img; };
  const [A, B] = await Promise.all([load(a), load(b)]);
  const W = A.naturalWidth, H = A.naturalHeight, scale = W / innerWidth;
  const pixels = (img) => {
    const c = Object.assign(document.createElement("canvas"), { width: W, height: H });
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    return g.getImageData(0, 0, W, H).data;
  };
  const pa = pixels(A), pb = pixels(B);
  const N = W * H, mask = new Uint8Array(N);
  // Bright pixels in either picture, then boxes; both widened.
  const seedMask = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const la = 0.2126 * pa[i * 4] + 0.7152 * pa[i * 4 + 1] + 0.0722 * pa[i * 4 + 2];
    const lb = 0.2126 * pb[i * 4] + 0.7152 * pb[i * 4 + 1] + 0.0722 * pb[i * 4 + 2];
    if (la > BRIGHT || lb > BRIGHT) seedMask[i] = 1;
  }
  const R = Math.round(WIDEN * scale);
  // Widen with two passes of a running maximum (a square of side 2R + 1).
  const tmp = new Uint8Array(N);
  for (let y = 0; y < H; y++) {
    let run = -1e9;
    for (let x = 0; x < W; x++) { if (seedMask[y * W + x]) run = x; if (x - run <= R) tmp[y * W + x] = 1; }
    run = 1e9;
    for (let x = W - 1; x >= 0; x--) { if (seedMask[y * W + x]) run = x; if (run - x <= R) tmp[y * W + x] = 1; }
  }
  for (let x = 0; x < W; x++) {
    let run = -1e9;
    for (let y = 0; y < H; y++) { if (tmp[y * W + x]) run = y; if (y - run <= R) mask[y * W + x] = 1; }
    run = 1e9;
    for (let y = H - 1; y >= 0; y--) { if (tmp[y * W + x]) run = y; if (run - y <= R) mask[y * W + x] = 1; }
  }
  for (const [x, y, w, h] of boxes) {
    const x0 = Math.max(0, Math.floor((x - WIDEN) * scale)), y0 = Math.max(0, Math.floor((y - WIDEN) * scale));
    const x1 = Math.min(W, Math.ceil((x + w + WIDEN) * scale)), y1 = Math.min(H, Math.ceil((y + h + WIDEN) * scale));
    for (let yy = y0; yy < y1; yy++) mask.fill(1, yy * W + x0, yy * W + x1);
  }
  // The lamp's pool, exactly: nothing outside this circle may change when only the lamp moved.
  for (const [cx, cy, cr] of circles) {
    const X = cx * scale, Y = cy * scale, R2 = (cr * scale) ** 2;
    for (let yy = Math.max(0, Math.floor(Y - cr * scale)); yy < Math.min(H, Math.ceil(Y + cr * scale)); yy++)
      for (let xx = Math.max(0, Math.floor(X - cr * scale)); xx < Math.min(W, Math.ceil(X + cr * scale)); xx++)
        if ((xx - X) ** 2 + (yy - Y) ** 2 <= R2) mask[yy * W + xx] = 1;
  }
  // Masked local averages through summed-area tables.
  const table = (fn) => {
    const t = new Float64Array((W + 1) * (H + 1));
    for (let y = 0; y < H; y++) {
      let row = 0;
      for (let x = 0; x < W; x++) { row += fn(y * W + x); t[(y + 1) * (W + 1) + x + 1] = t[y * (W + 1) + x + 1] + row; }
    }
    return t;
  };
  const valid = (i) => (mask[i] ? 0 : 1);
  const tv = table(valid);
  const ta = [0, 1, 2].map((k) => table((i) => (mask[i] ? 0 : pa[i * 4 + k])));
  const tb = [0, 1, 2].map((k) => table((i) => (mask[i] ? 0 : pb[i * 4 + k])));
  const r = Math.round(RADIUS * scale), area = (2 * r + 1) ** 2;
  const sum = (t, x0, y0, x1, y1) => t[y1 * (W + 1) + x1] - t[y0 * (W + 1) + x1] - t[y1 * (W + 1) + x0] + t[y0 * (W + 1) + x0];
  const map = new ImageData(W, H);
  let counted = 0, changed = 0, total = 0, masked = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    const grey = (pa[i * 4] + pa[i * 4 + 1] + pa[i * 4 + 2]) / 3 * 0.55;
    map.data[i * 4 + 3] = 255;
    if (mask[i]) { masked++; map.data[i * 4] = grey * 0.4; map.data[i * 4 + 1] = grey * 0.5; map.data[i * 4 + 2] = 90 + grey * 0.4; continue; }
    const x0 = Math.max(0, x - r), y0 = Math.max(0, y - r), x1 = Math.min(W, x + r + 1), y1 = Math.min(H, y + r + 1);
    const n = sum(tv, x0, y0, x1, y1);
    if (n < 0.3 * area) { map.data[i * 4] = map.data[i * 4 + 1] = map.data[i * 4 + 2] = grey; continue; }
    let d = 0;
    for (let k = 0; k < 3; k++) d = Math.max(d, Math.abs(sum(ta[k], x0, y0, x1, y1) - sum(tb[k], x0, y0, x1, y1)) / n);
    counted++; total += d;
    if (d > LEVELS) { changed++; map.data[i * 4] = 255; map.data[i * 4 + 1] = 60; map.data[i * 4 + 2] = 40; }
    else { map.data[i * 4] = map.data[i * 4 + 1] = map.data[i * 4 + 2] = grey; }
  }
  const c = Object.assign(document.createElement("canvas"), { width: W, height: H });
  c.getContext("2d").putImageData(map, 0, 0);
  // Nothing left to compare is not "nothing changed": no share, no mean (the copy from fog-explore printed 0.00%).
  return { share: counted ? changed / counted : null, mean: counted ? total / counted : null, masked: masked / N, counted, png: c.toDataURL("image/png").split(",")[1] };
};

const server = await createServer({ configFile: join(root, "vite.config.mjs"), server: { port: 5420, strictPort: false }, logLevel: "error" });
await server.listen();
const base = server.resolvedUrls.local[0].replace(/\/$/, "");
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
let failed = false;
try {
  const run = await capture(browser, base);
  if (run.errors.length || run.leaks.length) {
    failed = true;
    for (const e of run.errors.slice(0, 3)) console.log("error " + e.slice(0, 200));
    for (const l of run.leaks) console.log("LEAK " + l);
  }
  const ctx = await browser.newContext({ viewport: vp.viewport, deviceScaleFactor: vp.deviceScaleFactor ?? 1 });
  const page = await ctx.newPage();
  await page.setContent("<!doctype html><title>compare</title>");
  mkdirSync(out, { recursive: true });
  const { shots } = run;
  const shareOf = (r) => r.counted ? `${(100 * r.share).toFixed(2)}% (mean change ${r.mean.toFixed(2)} of 255; ` : "NOT MEASURED, no fog pixel left unmasked (";
  console.log(`${slug} ${state.id} ${vp.id}: pointing at "${run.target.name}"; selected: ${run.shots.select.entry ?? "not reported"}; ${run.dataRequests} data requests, ${run.leaks.length} leaked`);
  for (const [label, x, y] of [["idle", "rest", "idle"], ["hover", "rest", "hover"], ["after hover", "rest", "away"], ["select", "rest", "select"], ["pan control", "select", "pan"]]) {
    const boxes = [...shots[x].boxes, ...shots[y].boxes];
    const r = await page.evaluate(compareInPage, { a: shots[x].png, b: shots[y].png, boxes, LEVELS, BRIGHT, WIDEN, RADIUS });
    const file = join(out, `${slug}-${vp.id}-${label.replace(/ /g, "-")}.png`);
    writeFileSync(file, Buffer.from(r.png, "base64"));
    const held = shots[x].pose && shots[y].pose ? (JSON.stringify(shots[x].pose) === JSON.stringify(shots[y].pose) ? "camera held" : "CAMERA MOVED") : "camera not reported";
    console.log(`  ${label.padEnd(11)} fog pixels changed by more than ${LEVELS} levels: ${shareOf(r)}` +
      `${r.counted} fog pixels compared, ${(100 * r.masked).toFixed(1)}% masked; ${held})`);
  }
  const lamps = Object.values(shots).filter((s) => s.lamp && s.lamp.power > 0 && Number.isFinite(s.lamp.x));
  if (lamps.length) {
    console.log("  outside the lamp's pool (each picture's lamp masked to the rim of its pool):");
    for (const [label, x, y] of [["idle", "rest", "idle"], ["hover", "rest", "hover"], ["after hover", "rest", "away"], ["select", "rest", "select"], ["pan control", "select", "pan"]]) {
      const boxes = [...shots[x].boxes, ...shots[y].boxes];
      const circles = [shots[x].lamp, shots[y].lamp].filter((l) => l && l.power > 0).map((l) => [l.x, l.y, l.rim]);
      const r = await page.evaluate(compareInPage, { a: shots[x].png, b: shots[y].png, boxes, circles, LEVELS, BRIGHT, WIDEN, RADIUS });
      writeFileSync(join(out, `${slug}-${vp.id}-${label.replace(/ /g, "-")}-outside-lamp.png`), Buffer.from(r.png, "base64"));
      const lampAt = (l) => l ? `(${Math.round(l.x)},${Math.round(l.y)}) rim ${Math.round(l.rim)}` : "none";
      console.log(`  ${label.padEnd(11)} fog pixels changed by more than ${LEVELS} levels: ${shareOf(r)}` +
        `${r.counted} fog pixels compared, ${(100 * r.masked).toFixed(1)}% masked; lamp ${lampAt(shots[x].lamp)} -> ${lampAt(shots[y].lamp)})`);
    }
  }
  await ctx.close();
  console.log("  maps (red = fog changed, blue = masked): " + out);
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
