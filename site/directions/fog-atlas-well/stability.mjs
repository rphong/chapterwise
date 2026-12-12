// The Well. Compare photographs at rest, after 1.5 s, on preview, before and after
// choice, and with the index open. A 40 px pan must register before any quiet
// reading counts. Use the Atlas meter's mask and its 15 × 15 CSS px local means.
// Include the actual pixel counts for each pair. Red in a map means a change
// of more than 6 levels in a channel. Blue means a masked pixel.
import assert from "node:assert/strict";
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
const LEVELS = 6, BRIGHT = 140, DARK = 90, BLUE = 40, LIGHT_PAGE = 128, WIDEN = 20, RADIUS = 7;

const argv = process.argv.slice(2);
const val = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const slug = val("--page", "fog-atlas-well"), vpId = val("--viewport", "both");
assert.equal(slug, "fog-atlas-well");
const dir = directions().find((d) => d.slug === slug);
assert(dir, "no Well in the registry");
const state = statesFor(dir).find((s) => s.id === "recap");
assert(state && Number.isInteger(state.positions[dir.series]), "missing recap chapter");
const viewports = VIEWPORTS.filter((v) => vpId === "both" || v.id === vpId);
assert.equal(viewports.length, vpId === "both" ? 2 : 1);

// Boxes of everything drawn over the fog that may legitimately change: names, cards, previews, controls.
const boxesInPage = () => {
  const sel = "button,a,article,aside,header,form,input,svg,h1,h2,p,span,b,i,strong,em,kbd,li,#notice,#scale,#results,#book,#key";
  const W = innerWidth, H = innerHeight, boxes = [];
  for (const el of document.querySelectorAll(sel)) {
    // The plate and the leader use full-page SVG. Only their ink counts.
    if (el.matches("#reserve,#flat,#leader")) continue;
    // The panel box masks its scroll area. Offscreen rows cannot cover the fog.
    if (el.closest("#results *,#read *")) continue;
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
    // So does its shadow.
    const sh = cs.boxShadow === "none" ? [0,0,0,0] : cs.boxShadow.match(/-?[\d.]+px/g)?.map(parseFloat);
    if (sh?.length !== 4 || !sh.every(Number.isFinite)) throw Error("unrecognised box shadow");
    const [ox, oy, blur, spread] = sh, e = blur + spread;
    boxes.push([r.left - Math.max(0, e - ox), r.top - Math.max(0, e - oy), r.width + Math.max(0, e - ox) + Math.max(0, e + ox), r.height + Math.max(0, e - oy) + Math.max(0, e + oy)]);
  }
  return boxes;
};

// Aim at the actual projected root, independent of its label side.
const targetInPage = () => {
  const W = innerWidth, H = innerHeight;
  let best = null, bd = Infinity;
  for (const el of document.querySelectorAll(".name.named")) {
    const cs = getComputedStyle(el);
    if (cs.visibility !== "visible" || cs.display === "none" || Number(cs.opacity) < 0.6 || el.getBoundingClientRect().width < 4) continue;
    const id = el.dataset.id;
    const q = window.fogExplore.project(id);
    if (!id || !q || !Number.isFinite(q[0]) || !Number.isFinite(q[1])) throw Error("missing named root");
    const [x, y] = q;
    if (x < 1 || x >= W || y < 1 || y >= H) continue;
    const d = Math.hypot(x - W * 0.68, y - H * 0.46);
    if (d < bd) { bd = d; best = { x, y, id }; }
  }
  return best;
};

async function capture(browser, base, vp) {
  const origin = new URL(base).origin;
  const storageState = { cookies: [], origins: [{ origin, localStorage: [
    { name: "chapterwise:series", value: dir.series },
    { name: `chapterwise:${dir.series}:pos`, value: String(state.positions[dir.series]) },
  ] }] };
  const ctx = await browser.newContext({ ...vp, storageState, colorScheme: "light", reducedMotion: "no-preference" });
  const page = await ctx.newPage();
  const requests = [], errors = [];
  page.on("request", (r) => requests.push(r.url()));
  page.on("pageerror", (e) => errors.push(String(e.message ?? e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(`${base}${withQuery(state.url, "")}`, { waitUntil: "load" });
  await page.waitForFunction(() => document.documentElement.dataset.cwReady === "1", null, { timeout: 20000 });
  await page.waitForTimeout(500);
  const shots = {};
  const snap = async (key, preview = null, entry = null) => {
    const s = await page.evaluate(() => window.fogExplore.state());
    assert.equal(s.preview, preview, key + " preview");
    assert.equal(s.entry, entry, key + " choice");
    if (preview) assert(await page.locator("#preview").isVisible(), "no preview");
    if (entry) assert(await page.locator("article").isVisible(), "no card");
    const pose = s.pose;
    for (const k of ["x", "y", "z"]) assert(Number.isFinite(pose[k]), key + " pose " + k);
    if (key === "pan") {
      assert(Math.abs(Math.abs(pose.x - shots.rest.pose.x) - 40) < 0.01, "pan did not move 40 px");
      assert.equal(pose.y, shots.rest.pose.y);
      assert.equal(pose.z, shots.rest.pose.z);
    } else if (key !== "rest") assert.deepEqual(pose, shots.rest.pose, key + " pose moved");
    const boxes = await page.evaluate(boxesInPage);
    assert(boxes.length && boxes.every((b) => b.length === 4 && b.every(Number.isFinite)), "missing UI mask");
    shots[key] = { png: (await page.screenshot({ type: "png" })).toString("base64"), boxes, pose };
  };

  await snap("rest");
  await page.waitForTimeout(1500);
  await snap("idle");
  const target = await page.evaluate(targetInPage);
  assert(target, "no named light on screen");
  const { x, y, id } = target;
  await page.mouse.move(x, y);
  await page.waitForTimeout(500);
  await snap("hover", id);
  await page.mouse.move(vp.viewport.width - 3, 3);
  await page.waitForTimeout(500);
  await snap("away");
  if (vp.hasTouch) {
    await page.touchscreen.tap(x, y);
    assert.equal(await page.evaluate(() => window.fogExplore.state().preview), id);
    await page.touchscreen.tap(x, y);
  } else await page.mouse.click(x, y);
  await page.waitForTimeout(350);
  await snap("select", null, id);
  await page.locator("#close").click();
  await page.locator("#query").fill("gray");
  assert(await page.locator("#results button").first().isVisible(), "index did not open");
  await snap("search");
  await page.locator("#dismiss").click();
  const { width: w, height: h } = vp.viewport;
  const left = Math.round(w * 0.75), top = Math.round(h * 0.56);
  await page.mouse.move(left, top);
  await page.mouse.down();
  await page.mouse.move(left - 40, top, { steps: 8 });
  await page.waitForTimeout(400);
  await page.mouse.up();
  await page.waitForTimeout(400);
  await snap("pan");
  await ctx.close();
  const data = requests.filter((u) => u.includes("/data/"));
  assert(data.length > 0, "missing reader requests");
  assert.deepEqual(errors, []);
  assert.deepEqual(leaksIn(data, state.positions), []);
  return shots;
}

// Runs in a blank page: decodes two pictures, builds the mask, compares local averages, draws a map.
const compareInPage = async ({ a, b, key, boxes, LEVELS, BRIGHT, DARK, BLUE, LIGHT_PAGE, WIDEN, RADIUS }) => {
  const load = async (src) => { const img = new Image(); img.src = "data:image/png;base64," + src; await img.decode(); return img; };
  const [A, B] = await Promise.all([load(a), load(b)]);
  const W = A.naturalWidth, H = A.naturalHeight, scale = W / innerWidth;
  if (B.naturalWidth !== W || B.naturalHeight !== H || W < 1 || H !== innerHeight * scale) throw Error("frame dimensions changed");
  const pixels = (img, label) => {
    const c = Object.assign(document.createElement("canvas"), { width: W, height: H });
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const data = g.getImageData(0, 0, W, H).data;
    // Lost compositor tiles behind a closed panel are pure black. An ink
    // mask would discard them, so reject a black run before building it.
    for (let y = 0; y < H; y++) {
      let run = 0;
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        run = (data[i] | data[i+1] | data[i+2]) === 0 ? run + 1 : 0;
        if (run >= 32) throw Error(label + " black tile at " + (x - run + 1) + ", " + y);
      }
    }
    return data;
  };
  const pa = pixels(A, "rest"), pb = pixels(B, key);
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
    if (n < Math.ceil(0.3 * area)) { map.data[i * 4] = map.data[i * 4 + 1] = map.data[i * 4 + 2] = grey; continue; }
    let d = 0;
    for (let k = 0; k < 3; k++) d = Math.max(d, Math.abs(sum(ta[k], x0, y0, x1, y1) - sum(tb[k], x0, y0, x1, y1)) / n);
    counted++; total += d;
    if (d > LEVELS) { changed++; map.data[i * 4] = 255; map.data[i * 4 + 1] = 60; map.data[i * 4 + 2] = 40; }
    else { map.data[i * 4] = map.data[i * 4 + 1] = map.data[i * 4 + 2] = grey; }
  }
  const c = Object.assign(document.createElement("canvas"), { width: W, height: H });
  c.getContext("2d").putImageData(map, 0, 0);
  if (!counted) throw Error("no eligible background pixels");
  return { changed, counted, mean: total / counted, masked, light, png: c.toDataURL("image/png").split(",")[1] };
};

const server = await createServer({ configFile: join(root, "vite.config.mjs"), server: { port: 5420, strictPort: false, watch: null, hmr: false }, logLevel: "error" });
await server.listen();
const base = server.resolvedUrls.local[0].replace(/\/$/, "");
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
try {
  mkdirSync(out, { recursive: true });
  for (const vp of viewports) {
    const shots = await capture(browser, base, vp);
    const ctx = await browser.newContext({ viewport: vp.viewport, deviceScaleFactor: vp.deviceScaleFactor });
    const page = await ctx.newPage();
    await page.setContent("<!doctype html><title>Compare</title>");
    for (const key of ["pan", "idle", "hover", "away", "select", "search"]) {
      const boxes = [...shots.rest.boxes, ...shots[key].boxes];
      const r = await page.evaluate(compareInPage, { a: shots.rest.png, b: shots[key].png, key, boxes, LEVELS, BRIGHT, DARK, BLUE, LIGHT_PAGE, WIDEN, RADIUS });
      const { changed, counted } = r;
      assert(Number.isInteger(counted) && counted > 0 && Number.isInteger(changed) && changed >= 0 && changed <= counted, "invalid pixel counts");
      assert(Number.isFinite(r.mean) && Number.isInteger(r.masked) && r.masked > 0 && r.light === true, "invalid mask or tone");
      writeFileSync(join(out, `${slug}-${vp.id}-${key}.png`), Buffer.from(r.png, "base64"));
      const control = key === "pan";
      const limit = control ? Math.floor(counted / 10) + 1 : key === "idle" ? 0 : Math.floor(counted / 200);
      const name = control ? "pan 40 px" : key === "away" ? "after hover" : key;
      console.log(`${vp.id} ${name} ${changed}/${counted} (${(100 * changed / counted).toFixed(2)}%) ${control ? "min" : "max"} ${limit}/${counted}`);
      assert(control ? changed >= limit : changed <= limit, vp.id + " " + name + " failed");
    }
    await ctx.close();
  }
} finally {
  await browser.close();
  await server.close();
}
