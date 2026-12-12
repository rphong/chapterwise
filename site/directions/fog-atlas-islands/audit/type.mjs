// Read ink and paper from Chromium. Leave the pointer down for each sample of the dive.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { createServer } from "vite";
import { chromium } from "@playwright/test";
import { VIEWPORTS } from "../../../../tools/capture.mjs";
import { leaksIn } from "../../../../tools/gate-requests.mjs";

function geometry() {
  const runs = [], targets = [], marks = [];
  const key = e => e.id ? "#" + e.id : e.localName + (e.classList[0] ? "." + e.classList[0] : "");
  const slips = [...document.querySelectorAll("#preview, #results, article")].filter(e => !e.hidden);
  const clip = (e, r) => {
    let l = Math.max(r.left, 0), t = Math.max(r.top, 0), u = Math.min(r.right, innerWidth), b = Math.min(r.bottom, innerHeight);
    for (let p = e; p; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.visibility !== "visible" || cs.display === "none" || Number(cs.opacity) === 0) return null;
      if (p !== e && (cs.overflowX !== "visible" || cs.overflowY !== "visible")) {
        const q = p.getBoundingClientRect();
        l = Math.max(l, q.left); t = Math.max(t, q.top); u = Math.min(u, q.right); b = Math.min(b, q.bottom);
      }
      if (cs.position === "fixed") break;
    }
    if (u <= l || b <= t) return null;
    const covers = [];
    if (e.closest("#labels")) for (const slip of slips) {
      const {left,right,top,bottom} = slip.getBoundingClientRect();
      if (left <= l && right >= u && top <= t && bottom >= b) return null;
      if (left < u && right > l && top < b && bottom > t) covers.push({left,right,top,bottom});
    }
    return {l, t, u, b, covers};
  };
  const add = (e, r, css) => {
    const box = clip(e, r);
    if (box) runs.push({...box, key: key(e), size: parseFloat(css.fontSize), chart:e.closest(".name")?.dataset.id});
  };
  const it = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = it.nextNode());) {
    const e = n.parentElement;
    if (!n.data.trim() || e.closest("script, style, title, desc")) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) add(e, r, getComputedStyle(e));
  }
  for (const e of document.querySelectorAll('button, a[href], input, select, [role="slider"], [role="button"]')) {
    const r = e.getBoundingClientRect(), box = clip(e, r);
    if (!box) continue;
    if (e.matches("input") && (e.value || e.placeholder)) add(e, r, getComputedStyle(e, e.value ? null : "::placeholder"));
    targets.push({ key: key(e), size: Math.min(r.width, r.height) });
    if (e.matches(".name,.point")) marks.push({...box, named:e.matches(".name")});
  }
  let collisions = 0;
  for (const [i, a] of marks.entries()) for (const b of marks.slice(i + 1)) {
    if (a.l < b.u && b.l < a.u && a.t < b.b && b.t < a.b) collisions++;
  }
  return {runs, targets, collisions, marks:marks.length, labels:marks.filter(m => m.named).length};
}

async function ink({images, runs}) {
  const pixels = await Promise.all(images.map(async src => {
    const img = new Image();
    img.src = "data:image/png;base64," + src;
    await img.decode();
    const width = img.naturalWidth, height = img.naturalHeight;
    if (width !== innerWidth * devicePixelRatio || height !== innerHeight * devicePixelRatio) throw Error("Wrong scale");
    const c = Object.assign(document.createElement("canvas"), {width, height});
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0);
    return ctx.getImageData(0, 0, width, height).data;
  }));
  const [base, paper, white, black] = pixels, d = devicePixelRatio;
  const mask = i => Math.min(white[i] - black[i], white[i+1] - black[i+1], white[i+2] - black[i+2]);
  function linear(n) {
    const v = n / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }
  const lum = (p, i) => 0.2126 * linear(p[i]) + 0.7152 * linear(p[i+1]) + 0.0722 * linear(p[i+2]);
  const visible = [];
  for (const {l, u, t, b, key, size, chart, covers} of runs) {
    // White minus black locates just the ink. Its maximum gives the solid interiors.
    // Use the actual printed colour at that coverage against every paper pixel under the glyphs.
    const under = [];
    let peak = 0;
    for (let y = Math.floor(t*d); y < Math.ceil(b*d); y++) for (let x = Math.floor(l*d); x < Math.ceil(u*d); x++) {
      const i = 4 * (y * innerWidth * d + x), coverage = mask(i);
      if (coverage <= 0) continue;
      if (covers.some(c => x >= c.left*d && x < c.right*d && y >= c.top*d && y < c.bottom*d)) continue;
      under.push(i);
      peak = Math.max(peak, coverage);
    }
    if (!under.length) continue;
    const filled = under.filter(i => mask(i) === peak);
    const fg = filled.reduce((s, i) => s + lum(base, i), 0) / filled.length;
    let ratio = Infinity;
    for (const i of under) {
      const bg = lum(paper, i);
      ratio = Math.min(ratio, (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05));
    }
    visible.push({key, size, ratio, chart, pixels:under.length});
  }
  return visible;
}

async function sample(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
  const boxes = await page.evaluate(geometry);
  const images = [];
  for (const colour of [null, "transparent", "white", "black"]) {
    const style = colour ? "* , *::placeholder { -webkit-text-fill-color:" + colour + " !important }" : "";
    const png = await page.screenshot({style, caret:"hide", type:"png"});
    images.push(png.toString("base64"));
  }
  assert(JSON.stringify(await page.evaluate(geometry)) === JSON.stringify(boxes), "Layout changed during sample");
  const rows = await page.evaluate(ink, {images, runs:boxes.runs});
  const least = (list, k) => {
    assert(list.length && list.every(r => Number.isFinite(r[k])), "Missing " + k);
    return list.reduce((a,b) => a[k] < b[k] ? a : b);
  };
  return {type:least(rows, "size"), target:least(boxes.targets, "size"), contrast:least(rows, "ratio"),
    count:rows.length, chart:rows.filter(r => r.chart), targets:boxes.targets.length,
    collisions:boxes.collisions, labels:boxes.labels, marks:boxes.marks};
}

const browser = await chromium.launch({args:["--enable-unsafe-swiftshader"]});
let server;
try {
  const control = await browser.newPage({viewport:{width:330,height:140}});
  await control.setContent(`<style>button{background:white;border:0;font:bold 14px serif;height:30px;width:96px;position:absolute} p{color:#777;font:bold 20px serif}</style>
    <p>Contrast</p><button class="name">One</button><button class="name" style="left:80px">Two</button>`);
  const c = await sample(control);
  assert.equal(c.target.size,30);
  assert.equal(c.type.size,14);
  assert.equal(c.collisions,1);
  console.log("Control", c.type.size, "px type,", c.target.size, "px target,", c.contrast.ratio.toFixed(3), "contrast,", c.collisions, "overlap");
  assert(c.contrast.ratio > 4.47 && c.contrast.ratio < 4.49);
  await control.addStyleTag({content: "p{color:black;background:linear-gradient(to right,white 12px,#444 12px 24px,white 24px)}"});
  const stripe = await sample(control);
  console.log("Stripe", stripe.contrast.ratio.toFixed(3), "contrast");
  assert(stripe.contrast.ratio > 2.15 && stripe.contrast.ratio < 2.17);
  await control.close();
  if (!process.argv.includes("--control")) {
    server = await createServer({configFile:false, root:resolve("site"), logLevel:"error",
      optimizeDeps:{noDiscovery:true,include:[]}, server:{host:"127.0.0.1",port:5468,hmr:false,watch:null}});
    await server.listen();
    for (const vp of VIEWPORTS) {
      const page = await browser.newPage({...vp, colorScheme:"light"});
      const requests = [], errors = [], frames = [];
      page.on("request", r => requests.push(r.url()));
      page.on("pageerror", e => errors.push(e.message));
      await page.addInitScript(() => {
        const get = Storage.prototype.getItem;
        Storage.prototype.getItem = function(k) {
          if (k === "chapterwise:series") return "lotm";
          if (k === "chapterwise:lotm:pos") return "279";
          return get.call(this,k);
        };
      });
      const url = server.resolvedUrls.local[0] + "directions/fog-atlas-islands/index.html?series=lotm";
      await page.goto(url);
      await page.waitForFunction(() => document.documentElement.dataset.cwReady === "1");
      async function read(state) {
        const {type,target,contrast,count,targets,collisions,labels,chart,marks} = await sample(page);
        frames.push({type:type.size, target:target.size, contrast:contrast.ratio, count, targets, collisions});
        console.log(vp.id, state, count, "runs", type.size, "px", type.key, contrast.ratio.toFixed(3),
          "contrast", contrast.key, targets, "targets", target.size, "px", target.key, labels, "labels", marks, "marks", collisions, "overlaps");
        if ((vp.id === "phone" && type.size < 16) || target.size < 44 || contrast.ratio < 4.5 || collisions) process.exitCode = 1;
        if (state === "rest" || state.startsWith("dive")) {
          assert(labels && chart.length, "No printed labels at " + state);
          for (const k of ["b","em"]) assert.equal(new Set(chart.filter(r => r.key === k).map(r => r.chart)).size,
            labels, "Missing printed " + k + " at " + state);
          console.log("  chart", chart.length, "runs,", Math.min(...chart.map(r => r.ratio)).toFixed(3), "contrast");
        }
      }
      await read("rest");
      const r = await page.locator("#ruler").boundingBox();
      assert(r && r.width >= 44 && r.height >= 44);
      await page.mouse.move(r.x + 1, r.y + r.height/2);
      await page.mouse.down();
      const samples = new Set();
      for (const t of [0.19,0.43,0.65,0.85,1]) {
        await page.mouse.move(r.x + t * r.width, r.y + r.height/2, {steps:3});
        await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
        const chapter = await page.locator("#at").innerText();
        assert(/^\d+$/.test(chapter));
        samples.add(chapter);
        await read("dive " + chapter);
      }
      assert.equal(samples.size,5);
      await page.mouse.up();
      await page.locator("#now").click();
      await page.waitForFunction(() => document.querySelector("#at").innerText === "279");
      const first = await page.locator('.name[data-id="gray-eyed-inspector"]').boundingBox();
      assert(first);
      const point = [first.x + first.width/2, first.y + first.height/2];
      if (vp.hasTouch) await page.touchscreen.tap(...point);
      else await page.mouse.move(...point);
      await page.locator("#preview").waitFor({state:"visible"});
      await read("preview");
      await page.locator("#query").click();
      await page.keyboard.type("gray");
      const result = page.locator("#results button").first();
      await result.waitFor({state:"visible"});
      await read("search");
      await result.click();
      await page.locator("article").waitFor({state:"visible"});
      await read("card");
      assert(requests.some(u => u.includes("/data/")));
      assert.deepEqual(leaksIn(requests, {lotm:279}), []);
      assert.deepEqual(errors,[]);
      const min = k => Math.min(...frames.map(f => f[k]));
      const sum = k => frames.reduce((s,f) => s + f[k],0);
      console.log(vp.id, frames.length, "frames,", sum("count"), "runs,", sum("targets"), "targets,",
        sum("collisions"), "overlaps. Minima", min("type"), "px type,", min("target"), "px target,", min("contrast").toFixed(3), "contrast");
      await page.close();
    }
  }
} finally {
  await browser.close();
  if (server) await server.close();
}
