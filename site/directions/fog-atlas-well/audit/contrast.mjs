// Principle 10. Four lossless exposures of the same pose. No screenshots leave memory.
import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "@playwright/test";
import { VIEWPORTS } from "../../../../tools/capture.mjs";
import { leaksIn } from "../../../../tools/gate-requests.mjs";

// A black and a white impression give per-pixel coverage. Remove that coverage
// from the real ink to avoid measuring the antialiased fringe as the text colour.
// Read the paper under the very same pixel with just the glyphs missing.
async function measure({ exposures, plate }) {
  const scale = devicePixelRatio;
  const width = innerWidth * scale, height = innerHeight * scale;
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  async function pixels(data) {
    const img = new Image();
    img.src = "data:image/png;base64," + data;
    await img.decode();
    if (img.naturalWidth !== width || img.naturalHeight !== height) throw Error("Unexpected image size");
    ctx.drawImage(img, 0, 0);
    return ctx.getImageData(0, 0, width, height).data;
  }
  const [ink, paper, black, white] = await Promise.all(exposures.map(pixels));
  const linear = x => {
    const c = Math.min(255, Math.max(0, x)) / 255;
    return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
  };
  const lum = (r, g, b) => .2126 * linear(r) + .7152 * linear(g) + .0722 * linear(b);
  const chart = new Uint8Array(width * height);
  for (const el of document.querySelectorAll(".name.named,.ring")) {
    const r = el.getBoundingClientRect();
    const start = Math.max(0, Math.floor(r.left * scale)), end = Math.min(width, Math.ceil(r.right * scale));
    if (start >= end) continue;
    for (let y = Math.max(0, Math.floor(r.top * scale)); y < Math.min(height, r.bottom * scale); y++) {
      chart.fill(1, y * width + start, y * width + end);
    }
  }
  let ratio = Infinity, count = 0, onChart = 0, worst;
  for (let i = 0; i < ink.length; i += 4) {
    const coverage = k => white[k] - black[k];
    // At least 64 of 255 levels. The anti-aliased fringe is less reliable.
    if (Math.min(coverage(i), coverage(i + 1), coverage(i + 2)) < 64) continue;
    const channel = k => 255 * (ink[k] - black[k]) / coverage(k);
    const fg = lum(channel(i), channel(i + 1), channel(i + 2));
    const bg = lum(paper[i], paper[i + 1], paper[i + 2]);
    const r = (Math.max(fg, bg) + .05) / (Math.min(fg, bg) + .05);
    if (r < ratio) {
      ratio = r;
      worst = [(i / 4 % width) / scale, Math.floor(i / 4 / width) / scale];
    }
    count++;
    onChart += chart[i / 4];
  }
  if (!count || !Number.isFinite(ratio)) throw Error("No measured glyph pixels");
  if (!plate) return { ratio, count };

  const shown = el => {
    const r = el.getBoundingClientRect();
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    return r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
  };
  const sizes = [], targets = [];
  for (const el of document.body.querySelectorAll("*")) {
    if (el.matches("script,style,title,desc") || !shown(el)) continue;
    if (el.matches("button,input,a[href],#ruler,[role=slider],[role=button]")) {
      const r = el.getBoundingClientRect();
      targets.push({ size: Math.min(r.width, r.height), tag: el.id || el.localName + "." + el.className });
    }
    const input = el instanceof HTMLInputElement;
    if (!input && ![...el.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim())) continue;
    const cs = getComputedStyle(el, input && !el.value ? "::placeholder" : null);
    let factor = 1;
    if (el instanceof SVGTextContentElement) factor = Math.hypot(el.getScreenCTM().c, el.getScreenCTM().d);
    else for (let p = el; p; p = p.parentElement) {
      const transform = getComputedStyle(p).transform;
      if (transform === "none") continue;
      const m = new DOMMatrix(transform);
      factor *= Math.hypot(m.c, m.d);
    }
    const size = parseFloat(cs.fontSize) * factor;
    if (!(size > 0)) throw Error("No measured type size");
    sizes.push(size);
  }
  if (!targets.length || !sizes.length) throw Error("Empty plate");
  const smallest = targets.sort((a, b) => a.size - b.size)[0];
  return { ratio, worst, count, onChart, type: Math.min(...sizes), target: smallest.size, tag: smallest.tag };
}

async function sample(page, plate = true) {
  const exposures = [];
  for (const colour of [null, "transparent", "black", "white"]) {
    const style = colour && `
      html body,html body *,html body input::placeholder,html body *::before,html body *::after {
        -webkit-text-fill-color:${colour}!important
      }
      html body svg :is(text,tspan,textPath) {fill:${colour}!important}`;
    const png = await page.screenshot({ type: "png", caret: "hide", style: style || "" });
    exposures.push(png.toString("base64"));
  }
  return page.evaluate(measure, { exposures, plate });
}

const server = await createServer({
  configFile: false, root: "site", publicDir: false, logLevel: "error",
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { host: "127.0.0.1", port: 5465, strictPort: false, watch: null, hmr: false }
});
await server.listen();
const origin = new URL(server.resolvedUrls.local[0]).origin;
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
try {
  const control = await browser.newPage({ viewport: { width: 320, height: 80 } });
  await control.setContent('<body style="font:32px serif;color:#777;background:white">Calibration</body>');
  const test = await sample(control, false);
  // Chromium can round a #777 stroke to #7b7b7b even at full mask coverage.
  assert(test.ratio > 4.2 && test.ratio < 4.5, "Meter missed a known failure: " + test.ratio);
  console.log("Control", test.ratio.toFixed(2), "under 4.5", test.count, "glyph pixels");
  await control.close();
  for (const vp of VIEWPORTS) {
    const context = await browser.newContext({
      ...vp, storageState: { cookies: [], origins: [{ origin, localStorage: [
        { name: "chapterwise:series", value: "lotm" }, { name: "chapterwise:lotm:pos", value: "279" }
      ] }] }
    });
    const page = await context.newPage(), errors = [], urls = [], records = [];
    page.on("pageerror", err => errors.push(err.message));
    page.on("request", r => urls.push(r.url()));
    const pose = () => page.evaluate(() => window.fogExplore.state().pose);
    const read = async (label, requireChart) => {
      await page.evaluate(() => document.fonts.ready.then(() => {}));
      const before = await pose();
      assert(["x", "y", "z"].every(k => Number.isFinite(before[k])), "Missing pose");
      const r = await sample(page);
      assert.deepEqual(await pose(), before, "Pose moved between exposures");
      assert([r.type, r.target, r.ratio, r.count].every(x => Number.isFinite(x) && x > 0));
      if (requireChart) assert(r.onChart > 0, "Missing chart glyphs");
      const fail = r.target < 44 || r.ratio < 4.5 || (vp.id === "phone" && r.type < 16);
      if (fail) process.exitCode = 1;
      console.log(vp.id, label, r.count, "glyph pixels", r.ratio.toFixed(2), "at", r.worst.join(","),
        r.type, "px type", r.target, "px target", fail ? "FAIL " + r.tag : "");
      records.push(r);
    };
    for (const frame of [1, 2, 3, 4]) {
      await page.goto(origin + "/directions/fog-atlas-well/index.html?series=lotm&frame=" + frame);
      await page.waitForSelector('html[data-cw-ready="1"]', { state: "attached" });
      await page.waitForSelector(["", ".name:visible", "#preview", "#results button", "article h1"][frame]);
      await read("frame " + frame, frame <= 2);
      if (frame !== 1) continue;
      const rail = await page.locator("#ruler").boundingBox();
      assert(rail && rail.width > 0);
      const x = f => rail.x + 15 + f * (rail.width - 30), y = rail.y + rail.height / 2;
      await page.mouse.move(x(0), y);
      await page.mouse.down();
      let prev = await pose();
      for (const f of [.18, .41, .65, .82, 1]) {
        await page.mouse.move(x(f), y, { steps: 3 });
        await page.waitForFunction(z => window.fogExplore.state().pose.z !== z, prev.z);
        await read("scrub " + f, true);
        prev = await pose();
      }
      await page.mouse.up();
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(leaksIn(urls, { lotm: 279 }), []);
    const min = key => Math.min(...records.map(r => r[key]));
    console.log(vp.id, records.length, "frames", records.reduce((sum, r) => sum + r.count, 0),
      "glyph pixels,", records.reduce((sum, r) => sum + r.onChart, 0), "in chart label boxes, minima",
      min("ratio").toFixed(2), min("type"), "px type", min("target"), "px target");
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
}
