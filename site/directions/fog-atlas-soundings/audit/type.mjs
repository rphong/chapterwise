// Compare the printed page with the same frame stripped of type. Black and
// white impressions measure glyph coverage independently of paper colour.
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { createServer } from "vite";
import { VIEWPORTS } from "../../../../tools/capture.mjs";
import { leaksIn, blockInfo } from "../../../../tools/gate-requests.mjs";

async function inventory() {
  const runs = [], targets = [], controls = new Map();
  const colors = new Map();
  // Sample a solid glyph in the run's actual fill. The anti-aliased edge
  // of a small glyph against white can otherwise shift the colour by 5 RGB levels.
  const plate = document.createElement("canvas").getContext("2d", {willReadFrequently:true});
  function ink(style) {
    const color = style.webkitTextFillColor;
    if (!color) throw Error("Missing fill");
    if (!colors.has(color)) {
      plate.clearRect(0,0,64,64);
      plate.fillStyle = color;
      plate.font = "48px serif";
      plate.fillText("█", 0, 48);
      const pixel = [...plate.getImageData(12, 24, 1, 1).data];
      if (!pixel[3]) throw Error("Empty ink swatch " + color);
      colors.set(color, pixel);
    }
    return colors.get(color);
  }
  function locate(el, box, style) {
    let { left, top, right, bottom } = box;
    left = Math.max(left, 0); top = Math.max(top, 0);
    right = Math.min(right, innerWidth); bottom = Math.min(bottom, innerHeight);
    let opacity = 1, scaleY = 1, translated = true;
    for (let e = el; e; e = e.parentElement) {
      const css = getComputedStyle(e);
      if (css.visibility !== "visible" || css.display === "none") return;
      opacity *= Number(css.opacity);
      if (css.transform !== "none") {
        const transform = new DOMMatrixReadOnly(css.transform);
        scaleY *= Math.hypot(transform.c, transform.d);
        if (!transform.is2D || transform.a !== 1 || transform.b || transform.c || transform.d !== 1) translated = false;
      }
      if (css.scale !== "none" || css.rotate !== "none" || css.zoom !== "1") translated = false;
      if (e === document.body || e === document.documentElement) continue;
      if (css.overflowX === "visible" && css.overflowY === "visible") continue;
      const b = e.getBoundingClientRect();
      if (css.overflowX !== "visible") { left = Math.max(left, b.left); right = Math.min(right, b.right); }
      if (css.overflowY !== "visible") { top = Math.max(top, b.top); bottom = Math.min(bottom, b.bottom); }
    }
    if (opacity <= 0 || right <= left || bottom <= top) return;
    const tag = el.id ? "#" + el.id : el.localName + "." + [...el.classList].join(".");
    if (!style) controls.set(el,{ tag, translated, box });
    else runs.push({ tag, left, top, right, bottom, opacity, size: parseFloat(style.fontSize) * scaleY, ink: ink(style) });
  }
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    const el = text.parentElement;
    if (!text.data.trim() || el.closest("style,script,svg title")) continue;
    range.selectNodeContents(text);
    for (const rect of range.getClientRects()) locate(el, rect, getComputedStyle(el));
  }
  for (const el of document.querySelectorAll("input")) {
    if (el.value || el.placeholder) locate(el, el.getBoundingClientRect(), getComputedStyle(el, el.value ? null : "::placeholder"));
  }
  for (const el of document.querySelectorAll("button,input,a[href],[role=slider],[role=button],select,textarea,summary")) {
    locate(el, el.getBoundingClientRect());
  }
  // ResizeObserver gives the exact layout border box before translation.
  // Client rectangles subtract rounded endpoints and lose low bits near 44.
  if (controls.size) await new Promise((resolve,reject) => {
    const observer = new ResizeObserver(entries => {
      for (const entry of entries) {
        const { tag, translated, box } = controls.get(entry.target);
        const { inlineSize, blockSize } = entry.borderBoxSize[0];
        const min = translated ? Math.min(inlineSize,blockSize) : Math.min(box.width,box.height);
        if (translated && Math.max(Math.abs(box.width-inlineSize),Math.abs(box.height-blockSize)) > .001) {
          reject(Error("Layout and transformed bounds differ for " + tag));
        }
        targets.push({tag,min});
      }
      observer.disconnect();
      if (entries.length !== controls.size) reject(Error("Missing control measurements"));
      resolve();
    });
    for (const el of controls.keys()) observer.observe(el, {box:"border-box"});
  });
  return { runs, targets, scale: devicePixelRatio, w: innerWidth, h: innerHeight };
}

async function compare({ shots, runs, targets, scale, w, h }) {
  const W = w * scale, H = h * scale;
  async function pixels(s) {
    const image = new Image();
    image.src = "data:image/png;base64," + s;
    await image.decode();
    if (image.naturalWidth !== W || image.naturalHeight !== H) throw Error("Unexpected capture size");
    const c = Object.assign(document.createElement("canvas"), { width: W, height: H });
    const ctx = c.getContext("2d");
    ctx.drawImage(image, 0, 0);
    return ctx.getImageData(0, 0, W, H).data;
  }
  const [print, paper, black, white] = await Promise.all(shots.map(pixels));
  if (!runs.length || !targets.length) throw Error("Missing type or targets");
  for (const n of [...targets.map(t => t.min), ...runs.flatMap(r => [r.opacity, r.size])]) {
    if (!(Number.isFinite(n) && n > 0)) throw Error("Invalid type or target reading");
  }
  // A line box can overlap its neighbours. Give each pixel to its nearest line.
  const owner = new Int32Array(W * H).fill(-1), distance = new Float64Array(W * H).fill(Infinity);
  for (const [i, r] of runs.entries()) {
    r.indices = [];
    for (let y = Math.max(0, Math.floor((r.top - 3) * scale)); y < Math.min(H, (r.bottom + 3) * scale); y++) {
      for (let x = Math.max(0, Math.floor((r.left - 4) * scale)); x < Math.min(W, (r.right + 4) * scale); x++) {
        const j = y * W + x;
        const dx = Math.max(0, r.left - (x + .5) / scale, (x + .5) / scale - r.right);
        const dy = Math.abs((y + .5) / scale - (r.top + r.bottom) / 2);
        const d = 2 * dx + dy;
        if (d < distance[j]) { distance[j] = d; owner[j] = i; }
      }
    }
  }
  let count = 0, unknown = 0, printed = 0;
  let first;
  for (let j = 0; j < W * H; j++) {
    const k = j * 4;
    if (white[k] === black[k] && white[k+1] === black[k+1] && white[k+2] === black[k+2]) continue;
    if (owner[j] < 0) { unknown++; if (!first) first = [j % W / scale, Math.floor(j / W) / scale,black[k],white[k],print[k],paper[k]]; continue; }
    if (print[k] !== paper[k] || print[k+1] !== paper[k+1] || print[k+2] !== paper[k+2]) printed++;
    count++;
    runs[owner[j]].indices.push(k);
  }
  if (!count || !printed || unknown) throw Error("Glyph mask has " + count + " measured, " + printed + " printed and " + unknown + " unidentified pixels near " + first);
  const lum = (rgb) => {
    const [r,g,b] = rgb.map(channel => {
      const f = channel / 255;
      return f <= .04045 ? f / 12.92 : ((f + .055) / 1.055) ** 2.4;
    });
    return r * .2126 + g * .7152 + b * .0722;
  };
  let worst = null;
  const visible = runs.filter(r => r.indices.length);
  for (const tag of ["#at", "#now"]) {
    if (runs.some(r => r.tag === tag) && !visible.some(r => r.tag === tag))
      throw Error("Missing printed control " + tag);
  }
  for (const r of visible) {
    const ink = r.ink.slice(0,3), alpha = r.opacity * r.ink[3] / 255;
    for (const k of r.indices) {
      const bg = [paper[k], paper[k+1], paper[k+2]];
      const back = lum(bg), front = lum(ink.map((value,i) => bg[i] + (value - bg[i]) * alpha));
      const ratio = (Math.max(back, front) + .05) / (Math.min(back, front) + .05);
      if (!worst || ratio < worst.ratio) {
        worst = { ratio, tag: r.tag, x: (k / 4 % W) / scale, y: Math.floor(k / 4 / W) / scale, ink, bg, printed: [...print.slice(k,k+3)] };
      }
    }
  }
  const smallest = visible.sort((a,b) => a.size - b.size)[0];
  const target = targets.sort((a,b) => a.min - b.min)[0];
  return { count, printed, lines: visible.length, targets: targets.length, size: smallest.size, text: smallest.tag, min: target.min, control: target.tag, worst };
}

async function measure(page) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const data = await page.evaluate(inventory);
  const take = async () => {
    // Composite both the scrolling history and the fixed ruler after each ink change.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))));
    return (await page.screenshot({ type: "png", caret: "hide" })).toString("base64");
  };
  const shots = [await take()];
  for (const fill of ["transparent", "black", "white"]) {
    const style = await page.addStyleTag({ content: "*,*::before,*::after,*::placeholder{-webkit-text-fill-color:" + fill + "!important} svg,svg *{-webkit-text-fill-color:currentColor!important}" });
    shots.push(await take());
    await style.evaluate(el => el.remove());
  }
  assert.deepEqual(await page.evaluate(inventory), data, "Type moved between impressions");
  const m = await page.evaluate(compare, { shots, ...data });
  for (const value of [m.count, m.lines, m.targets, m.size, m.min, m.worst.ratio]) assert(Number.isFinite(value) && value > 0);
  return m;
}

async function control(browser) {
  const page = await browser.newPage({ viewport: { width: 300, height: 100 } });
  try {
    for (const [ink, px, target] of [["#000", 18, 48], ["#777", 12, 32]]) {
      await page.setContent('<button style="color:' + ink + ';font-size:' + px + 'px;height:' + target + 'px;width:100px;background:#fff">AaBb</button>');
      const m = await measure(page);
      assert.equal(m.size, px);
      assert.equal(m.min, target);
      assert(Math.abs(m.worst.ratio - (ink === "#000" ? 21 : 4.478)) < .015, JSON.stringify(m));
    }
    await page.setContent('<button style="color:#000;font-size:18px;min-height:44px;background:repeating-linear-gradient(#fff 0 2px,#222 2px 3px)">AaBb</button>');
    const hatch = await measure(page);
    assert.deepEqual(hatch.worst.bg, [34,34,34]);
    assert(hatch.worst.ratio < 1.33);
    console.log("Controls detected the small target, small text and low contrast over flat and hatched paper.");
  } finally { await page.close(); }
}

async function plate(browser, base, vp) {
  const page = await browser.newPage({ ...vp, reducedMotion: "no-preference", colorScheme: "light" });
  const errors = [], urls = [], samples = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("request", r => urls.push(r.url()));
  const pose = () => page.evaluate(() => window.fogExplore.state().pose);
  const sample = async label => {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))));
    const before = await pose();
    if (label !== "onboarding") assert(["x","y","z"].every(axis => Number.isFinite(before[axis])), "Incomplete pose");
    if (label.startsWith("answer")) {
      assert.equal(await page.locator("#evidence .verb:visible").count(), 2, "Missing action on card");
      assert.equal(await page.locator("#identity .who:visible").count(), 1, "Missing identity");
      assert(await page.locator("#identity").evaluate(el => el.scrollHeight <= el.clientHeight + 1), "Identification needs scrolling");
    }
    const m = await measure(page);
    assert.deepEqual(await pose(), before, "Camera moved between impressions");
    samples.push(m);
    const bad = m.size < 16 || m.min < 44 || m.worst.ratio < 4.5;
    console.log(vp.id, label, m.lines + " lines", m.count + " pixels", m.size + "px", m.worst.ratio.toFixed(3) + ":1", m.targets + " targets", m.min + "px");
    if (bad) { console.error(m); process.exitCode = 1; }
  };
  const press = el => vp.hasTouch ? el.tap() : el.click();
  try {
    await page.goto(base + "directions/fog-atlas-soundings/index.html?series=lotm#/");
    await page.waitForFunction(() => document.documentElement.dataset.cwReady === "1");
    assert.equal(await page.evaluate(() => ["webgl","webgl2"].some(kind => document.createElement("canvas").getContext(kind) !== null)), false);
    await sample("onboarding");
    await page.locator("#num").fill("279");
    await page.locator("#num").press("Enter");
    await page.locator("button.name").first().waitFor({ state: "visible" });
    await sample("rest");
    const mark = page.locator('button.name[data-id="gray-eyed-inspector"]');
    if (vp.hasTouch) await mark.tap(); else await mark.hover();
    await page.waitForFunction(() => window.fogExplore.state().preview === "gray-eyed-inspector");
    await sample("preview");
    await press(page.locator("#query"));
    await page.keyboard.type("gray");
    const hit = page.locator("#results button").first();
    await hit.waitFor({ state: "visible" });
    await sample("index");
    if (vp.hasTouch) {
      await page.setViewportSize({ width: vp.viewport.width, height: 525 });
      await sample("index at 525px");
    }
    await press(hit);
    await page.waitForFunction(() => window.fogExplore.state().entry === "gray-eyed-inspector");
    if (vp.hasTouch) {
      await sample("answer at 525px");
      await page.setViewportSize(vp.viewport);
    }
    await sample("answer");
    await press(page.locator("#close"));
    const box = await page.locator("#ruler").boundingBox();
    assert(box && box.width >= 44 && box.height >= 44);
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + 1, y);
    await page.mouse.down();
    let previous = await pose();
    for (const fraction of [.155, .39, .66, 1]) {
      await page.mouse.move(box.x + fraction * box.width, y, { steps: 5 });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => resolve(true))));
      await page.locator("button.name").first().waitFor({ state: "visible" });
      const current = await pose();
      assert.notDeepEqual(current, previous, "Scrub did not move the chart");
      await sample("scrub " + fraction);
      previous = current;
    }
    await page.mouse.up();
    assert.deepEqual(errors, []);
    assert.deepEqual(leaksIn(urls, { lotm: 279 }), []);
    assert(urls.some(u => blockInfo(u)?.end === 279));
    const total = key => samples.reduce((sum, m) => sum + m[key], 0);
    console.log(vp.id, "WebGL disabled,", samples.length, "frames,", total("lines"), "runs,", total("count"), "glyph pixels,", total("targets"), "targets, minima",
      Math.min(...samples.map(s => s.size)) + "px", Math.min(...samples.map(s => s.worst.ratio)).toFixed(3) + ":1", Math.min(...samples.map(s => s.min)) + "px");
  } finally { await page.close(); }
}

const browser = await chromium.launch({ args: ["--disable-webgl"] });
try {
  await control(browser);
  if (!process.argv.includes("--control")) {
    const server = await createServer({
      configFile: false, root: "site", publicDir: false, logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] },
      server: { port: 5472, strictPort: false, hmr: false, watch: null }
    });
    try {
      await server.listen();
      for (const vp of VIEWPORTS) if (!process.argv.includes("--phone") || vp.hasTouch) await plate(browser, server.resolvedUrls.local[0], vp);
    } finally { await server.close(); }
  }
} finally { await browser.close(); }
