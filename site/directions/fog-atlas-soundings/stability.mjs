// Compare the exposed fog with the audited Atlas meter. Test a 40 px drag first.
// Each pair excludes ink and interface bounds in both frames, plus 20 CSS px around them.
// Count changes above six levels in any channel of a local mean, radius seven CSS px.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { chromium } from "@playwright/test";
import { leaksIn } from "../../../tools/gate-requests.mjs";
import { directions, VIEWPORTS } from "../../../tools/capture.mjs";
import { statesFor } from "../../../tools/review-states.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..", "..");
const out = join(here, "stability");
const LEVELS = 6, BRIGHT = 140, DARK = 90, BLUE = 40, LIGHT_PAGE = 128, WIDEN = 20, RADIUS = 7;

const argv = process.argv.slice(2);
const val = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const slug = "fog-atlas-soundings", vpId = val("--viewport", "both");
assert.equal(val("--page", slug), slug);
const dir = directions().find((d) => d.slug === slug);
assert(dir);
const state = statesFor(dir).find((s) => s.id === "recap");
assert.equal(state.positions[dir.series], 279);
const viewports = VIEWPORTS.filter((v) => vpId === "both" || v.id === vpId);
assert.equal(viewports.length, vpId === "both" ? 2 : 1);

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
    if (r.width * r.height > Math.floor(4 * W * H / 5)) continue;
    // So does its shadow.
    boxes.push([r.left, r.top, r.width, r.height]);
    if (cs.boxShadow !== "none") {
      const sh = cs.boxShadow.match(/-?[\d.]+px/g)?.map(parseFloat);
      if (!sh || sh.length % 4 || !sh.every(Number.isFinite)) throw Error("Unreadable shadow");
      for (let i = 0; i < sh.length; i += 4) {
        const [ox, oy, blur, spread] = sh.slice(i, i + 4), e = blur + spread;
        boxes.push([r.left - Math.max(0, e - ox), r.top - Math.max(0, e - oy), r.width + Math.max(0, e - ox) + Math.max(0, e + ox), r.height + Math.max(0, e - oy) + Math.max(0, e + oy)]);
      }
    }
  }
  return boxes;
};

// Point at the centre of a printed mark. Check the actual response in each photograph.
const targetInPage = (lower) => {
  const W = innerWidth, H = innerHeight;
  const shown = [...document.querySelectorAll("button.name[data-id]")].filter((el) => {
    const cs = getComputedStyle(el);
    return cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) >= 0.6 && el.getBoundingClientRect().width >= 4;
  });
  let best = null, bd = Infinity;
  for (const el of shown) {
    const [x, y] = window.fogExplore.project(el.dataset.id);
    if (!(x > 0 && x < W && y > 0 && y < H)) continue;
    const d = Math.hypot(x - W * (lower ? 0.43 : 0.68), y - H * (lower ? 0.76 : 0.46));
    if (d < bd) { bd = d; best = { x, y, id: el.dataset.id }; }
  }
  return best;
};

async function capture(browser, base, vp, compare) {
  const ctx = await browser.newContext({ ...vp, colorScheme: "light", reducedMotion: "no-preference" });
  const page = await ctx.newPage();
  const requests = [], errors = [];
  page.on("request", (r) => requests.push(r.url()));
  page.on("pageerror", (e) => errors.push(String(e.message ?? e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()}`); });
  await page.goto(`${base}${state.url}`, { waitUntil: "load" });
  await page.waitForFunction(() => document.documentElement.dataset.cwReady === "1", null, { timeout: 20000 });
  await page.locator("#num").fill(String(state.positions[dir.series]));
  await page.locator("#num").press("Enter");
  await page.locator("button.name:visible").first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);
  const shots = {};
  const read = () => page.evaluate(() => {
    const {pose, preview, entry} = window.fogExplore.state();
    return {pose, preview, entry};
  });
  const snap = async (key, expectedPreview = null, expectedEntry = null) => {
    const before = await read();
    assert.equal(before.preview, expectedPreview, key + " preview");
    assert.equal(before.entry, expectedEntry, key + " selection");
    for (const axis of ["x", "y", "z"]) assert(Number.isFinite(before.pose[axis]), key + " missing " + axis);
    if (key === "pan") {
      assert.equal(before.pose.x - shots.start.pose.x, 40, "pan distance in CSS px");
      for (const axis of ["y", "z"]) assert.equal(before.pose[axis], shots.start.pose[axis], "pan changed " + axis);
    }
    else if (key === "rest") {
      for (const axis of ["x", "y", "z"]) assert(Math.abs(before.pose[axis] - shots.start.pose[axis]) <= 0.01, "Now missed " + axis);
    } else if (key !== "start") assert.deepEqual(before.pose, shots.rest.pose, key + " moved the camera");
    const png = (await page.screenshot({ type: "png" })).toString("base64");
    const boxes = await page.evaluate(boxesInPage);
    assert(boxes.length > 0);
    assert.deepEqual(await read(), before, key + " changed during exposure");
    shots[key] = {png, boxes, pose: before.pose};
  };
  const W = vp.viewport.width, H = vp.viewport.height;
  await snap("start");
  const x = Math.round(W * 0.83), y = Math.round(H * 0.65);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 40, y, {steps: 8});
  await page.waitForTimeout(300);
  await page.mouse.up();
  await page.mouse.move(W - 3, 3);
  await page.waitForTimeout(500);
  await snap("pan");
  await compare("pan control", shots.start, shots.pan);
  await page.locator("#now").click();
  await page.waitForTimeout(800);
  await snap("rest");
  await page.waitForTimeout(1500);
  await snap("idle");
  const target = await page.evaluate(targetInPage, false);
  if (!target) throw new Error("no named light on screen to point at");
  assert(target.id);
  await page.mouse.move(target.x, target.y);
  await page.waitForTimeout(700);
  assert(await page.locator("#preview").isVisible());
  await snap("hover", target.id);
  await page.mouse.move(W - 3, H * 0.45);
  await page.waitForTimeout(900);
  await snap("away");
  await page.locator("#query").focus();
  await page.keyboard.type("gray");
  const results = page.locator("#results button");
  assert.equal(await results.count(), 4);
  assert.equal(await results.first().getAttribute("data-id"), target.id);
  assert(await results.first().isVisible());
  await snap("search");
  await page.locator("#dismiss").click();
  assert(await page.locator("#results").isHidden());
  await page.mouse.click(target.x, target.y);
  await page.waitForTimeout(800);
  assert(await page.locator("#close").isVisible());
  await snap("select", null, target.id);
  // The full phone detail covers most of the engraving. Check a second card
  // without the detail to sample the bank below the surface as well.
  let lower;
  if (vp.id === "phone") {
    await page.locator("#close").click();
    lower = await page.evaluate(targetInPage, true);
    assert(lower?.id && lower.id !== target.id);
    await page.touchscreen.tap(lower.x, lower.y);
    assert.equal((await read()).preview, lower.id);
    await page.touchscreen.tap(lower.x, lower.y);
    await page.waitForTimeout(400);
    assert(await page.locator("#close").isVisible());
    assert.equal(await page.locator("#evidence").evaluate((el) => el.hidden), true);
    await snap("second", null, lower.id);
  }
  await ctx.close();
  const data = requests.filter((u) => u.includes("/data/"));
  assert(data.length > 0);
  const leaks = leaksIn(data, state.positions);
  assert.deepEqual(errors, []);
  assert.deepEqual(leaks, []);
  console.log(`${vp.id} hover and selection ${target.id}, ${leaks.length}/${data.length} leaked`);
  for (const key of ["idle", "hover", "away", "search", "select"]) await compare(key, shots.rest, shots[key]);
  if (lower) await compare("second card", shots.rest, shots.second);
}

// Runs in a blank page: decodes two pictures, builds the mask, compares local averages, draws a map.
const compareInPage = async ({ a, b, boxes, LEVELS, BRIGHT, DARK, BLUE, LIGHT_PAGE, WIDEN, RADIUS }) => {
  const load = async (src) => { const img = new Image(); img.src = "data:image/png;base64," + src; await img.decode(); return img; };
  const [A, B] = await Promise.all([load(a), load(b)]);
  const W = A.naturalWidth, H = A.naturalHeight, scale = W / innerWidth;
  if (!W || !H || W !== B.naturalWidth || H !== B.naturalHeight || scale !== devicePixelRatio || H !== innerHeight * scale) throw Error("Image sizes differ");
  const pixels = (img) => {
    const c = Object.assign(document.createElement("canvas"), { width: W, height: H });
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    return g.getImageData(0, 0, W, H).data;
  };
  const pa = pixels(A), pb = pixels(B);
  const N = W * H, mask = new Uint8Array(N);
  // Marks in either picture (bright ones on a dark page; dark or blue ones on a light page), then boxes; both widened.
  const lum = (p, i) => 0.2126 * p[i * 4] + 0.7152 * p[i * 4 + 1] + 0.0722 * p[i * 4 + 2];
  let meanA = 0;
  for (let i = 0; i < N; i++) meanA += lum(pa, i);
  const light = meanA / N > LIGHT_PAGE;
  const mark = light
    ? (p, i) => lum(p, i) < DARK || p[i * 4 + 2] - p[i * 4] > BLUE
    : (p, i) => lum(p, i) > BRIGHT;
  const seedMask = new Uint8Array(N);
  for (let i = 0; i < N; i++) if (mark(pa, i) || mark(pb, i)) seedMask[i] = 1;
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
  const required = Math.ceil(3 * area / 10); // 68 of 225 samples or 253 of 841 at double density.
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
    if (n < required) { map.data[i * 4] = map.data[i * 4 + 1] = map.data[i * 4 + 2] = grey; continue; }
    let d = 0;
    for (let k = 0; k < 3; k++) d = Math.max(d, Math.abs(sum(ta[k], x0, y0, x1, y1) - sum(tb[k], x0, y0, x1, y1)) / n);
    counted++; total += d;
    if (d > LEVELS) { changed++; map.data[i * 4] = 255; map.data[i * 4 + 1] = 60; map.data[i * 4 + 2] = 40; }
    else { map.data[i * 4] = map.data[i * 4 + 1] = map.data[i * 4 + 2] = grey; }
  }
  const c = Object.assign(document.createElement("canvas"), { width: W, height: H });
  c.getContext("2d").putImageData(map, 0, 0);
  if (!counted || !masked) throw Error("No mask or no exposed fog");
  return { changed, counted, mean: total / counted, png: c.toDataURL("image/png").split(",")[1] };
};

const server = await createServer({ configFile: join(root, "vite.config.mjs"), server: { port: 5420, strictPort: false }, logLevel: "error" });
await server.listen();
const base = server.resolvedUrls.local[0].replace(/\/$/, "");
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
try {
  mkdirSync(out, { recursive: true });
  for (const vp of viewports) {
    assert(Number.isFinite(vp.deviceScaleFactor));
    const ctx = await browser.newContext({ viewport: vp.viewport, deviceScaleFactor: vp.deviceScaleFactor });
    const page = await ctx.newPage();
    await page.setContent("<!doctype html><title>compare</title>");
    await capture(browser, base, vp, async (label, first, second) => {
      const boxes = [...first.boxes, ...second.boxes];
      const r = await page.evaluate(compareInPage, { a: first.png, b: second.png, boxes, LEVELS, BRIGHT, DARK, BLUE, LIGHT_PAGE, WIDEN, RADIUS });
      const {changed, counted} = r;
      assert(Number.isInteger(counted) && counted > 0);
      assert(Number.isInteger(changed) && changed >= 0 && changed <= counted);
      assert(Number.isFinite(r.mean));
      const file = join(out, `${slug}-${vp.id}-${label.replace(/ /g, "-")}.png`);
      writeFileSync(file, Buffer.from(r.png, "base64"));
      const pan = label === "pan control";
      const limit = pan ? Math.floor(counted / 10) + 1 : label === "idle" ? 0 : Math.floor(counted / 200);
      const movement = pan ? (second.pose.x - first.pose.x) + " px" : "held";
      console.log(`${vp.id} ${label} ${changed}/${counted} (${(100 * changed / counted).toFixed(2)}%), ${pan ? "min" : "max"} ${limit}/${counted}, ${movement}`);
      assert(pan ? changed >= limit : changed <= limit, label + " outside limit");
    });
    await ctx.close();
  }
} finally {
  await browser.close();
  await server.close();
}
