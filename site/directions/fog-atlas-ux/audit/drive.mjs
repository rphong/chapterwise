// Drives a direction by hand for the UX audit: wheel, mouse drags, keys, typing and touch, never a posed state.
//
//   node site/directions/fog-atlas-ux/audit/drive.mjs --page fog-ui-atlas|fog-atlas-ux
//        [--viewport desktop|phone|both] [--seq first,scroll,fling,pan,hover,card,search,chapter,kinds,neighbour]
//
// Same server, browser, reader and request gate as tools/filmstrip.mjs. Each sequence starts from a fresh load
// of the recap state (reader at chapter 279). Frames go to audit/frames/<page>/<viewport>/<seq>-<nn>.jpg, one
// sheet per sequence to audit/frames/<page>/<viewport>/<seq>.jpg, and the measured facts of every frame to
// audit/frames/<page>/<viewport>/<seq>.json. The log holds interface copy and counts only: no names from the book.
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
const val = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const slug = val("--page", "fog-ui-atlas");
const vpArg = val("--viewport", "both");
const ALL = ["first", "scroll", "fling", "pan", "hover", "card", "search", "chapter", "kinds", "neighbour"];
const unknown = val("--seq", "").split(",").filter((s) => s && !ALL.includes(s));
if (unknown.length) { console.error("unknown sequence: " + unknown.join(", ")); process.exit(2); }
const seqs = val("--seq", ALL.join(",")).split(",").filter((s) => ALL.includes(s));
const dir = directions().find((d) => d.slug === slug);
if (!dir) { console.error(`no direction "${slug}"`); process.exit(2); }
const state = statesFor(dir).find((s) => s.id === "recap");
const vps = VIEWPORTS.filter((v) => vpArg === "both" || v.id === vpArg);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- what is on screen: runs in the page ----------
const inventory = () => {
  const vis = (el) => {
    if (!el || !el.isConnected) return false;
    let o = 1;
    for (let p = el; p && p !== document.documentElement; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.display === "none" || cs.visibility === "hidden") return false;
      o *= Number(cs.opacity);
    }
    if (o < 0.25) return false;
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
  };
  const region = (el) => {
    if (el.closest(".name")) return el.closest("i") ? "caption" : "name";
    if (el.closest(".key")) return "key";
    if (el.closest(".ring")) return "ring";
    if (el.closest("#book")) return "title";
    if (el.closest("#guide")) return "guide";
    if (el.closest("#chapter")) return "chapter";
    if (el.closest("#gap")) return "gap";
    if (el.closest("#when")) return "when";
    if (el.closest("#ticks")) return "ticks";
    if (el.closest("#now")) return "now";
    if (el.closest("#scale")) return "scale";
    if (el.closest("#results")) return "results";
    if (el.closest("#lookup")) return "index";
    if (el.closest("#preview")) return el.closest("strong") ? "preview-name" : el.closest(".who") ? "preview-who" : "preview";
    if (el.closest("article")) return "card";
    if (el.closest("#ask")) return "ask";
    if (el.closest("#notice")) return "notice";
    return "other";
  };
  const text = {};
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let t; (t = walker.nextNode());) {
    const s = t.textContent.replace(/\s+/g, " ").trim();
    if (!s || !vis(t.parentElement)) continue;
    (text[region(t.parentElement)] ??= []).push(s);
  }
  const q = document.getElementById("query");
  if (q && vis(q) && !q.value) (text.placeholder ??= []).push(q.placeholder);
  const names = [...document.querySelectorAll(".name")].filter(vis);
  const st = window.fogExplore?.state?.() ?? {};
  return {
    text, names: names.length, ids: names.map((el) => el.dataset.id).sort(),
    pose: st.pose ? Object.fromEntries(Object.entries(st.pose).map(([k, v]) => [k, +v.toFixed(3)])) : null,
    entry: !!st.entry, preview: !!st.preview, hits: st.hits ?? null, ties: st.ties ?? null,
    card: vis(document.querySelector("article")),
  };
};
// Interface copy may be logged; names from the book may not. Words are counted with numbers left out.
const COPY = new Set(["guide", "when", "ring", "placeholder", "chapter", "index", "now", "gap", "key", "ask", "notice", "preview"]);
const wordsIn = (list = []) => list.join(" ").split(/\s+/).filter((w) => w && !/^[\d–,.;:]+$/.test(w) && !/^[−+×/]$/.test(w)).length;
function summarise(inv) {
  const words = Object.fromEntries(Object.entries(inv.text).map(([k, v]) => [k, wordsIn(v)]));
  const copy = Object.fromEntries(Object.entries(inv.text).filter(([k]) => COPY.has(k)).map(([k, v]) => [k, [...new Set(v)].slice(0, 6)]));
  // Explanatory text: sentences and instructions (guide, the depth readout, the search prompt, the gap note) and
  // the phrases that explain a number (ring legends, the captions under names, a key's words).
  const explain = ["guide", "when", "placeholder", "gap", "ring", "caption", "key", "preview"].reduce((n, k) => n + (words[k] ?? 0), 0);
  return { names: inv.names, words, explain, copy, pose: inv.pose, entry: inv.entry, preview: inv.preview, hits: inv.hits, card: inv.card, ties: inv.ties };
}

// The densest group of named lights on screen, as screen points (for hovering and tapping a cluster).
const cluster = (box) => {
  const W = innerWidth, H = innerHeight;
  const pts = [];
  for (const el of document.querySelectorAll(".name")) {
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || Number(cs.opacity) < 0.5) continue;
    const q = window.fogExplore?.project(el.dataset.id);
    if (!q || q[0] < box[0] * W || q[0] > box[2] * W || q[1] < box[1] * H || q[1] > box[3] * H) continue;
    pts.push([q[0], q[1]]);
  }
  let best = [];
  for (const p of pts) {
    const near = pts.filter((o) => Math.hypot(o[0] - p[0], o[1] - p[1]) < (W < 760 ? 90 : 130));
    if (near.length > best.length) best = near;
  }
  return best.sort((a, b) => a[0] - b[0]).slice(0, 6);
};
// A named light near the middle-right of the open chart, clear of other names, to open.
const target = () => {
  const W = innerWidth, H = innerHeight;
  let best = null, bd = Infinity;
  for (const el of document.querySelectorAll(".name")) {
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || Number(cs.opacity) < 0.6) continue;
    const q = window.fogExplore?.project(el.dataset.id);
    if (!q || q[0] < 60 || q[0] > W - 60 || q[1] < H * 0.22 || q[1] > H * 0.7) continue;
    const d = Math.hypot(q[0] - W * 0.62, q[1] - H * 0.48);
    if (d < bd) { bd = d; best = [q[0], q[1]]; }
  }
  return best;
};

// ---------- one sequence ----------
async function sequence(browser, base, vp, seq) {
  const ctx = await browser.newContext({ ...vp, colorScheme: "light", reducedMotion: "no-preference" });
  const page = await ctx.newPage();
  const phone = vp.id === "phone", W = vp.viewport.width, H = vp.viewport.height;
  const requests = [], errors = [];
  let allowed = { ...state.positions };
  page.on("request", (r) => { if (r.url().includes("/data/")) requests.push({ url: r.url(), allowed: { ...allowed } }); });
  page.on("pageerror", (e) => errors.push(String(e.message ?? e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()}`); });
  await page.addInitScript((positions) => {
    if (location.protocol === "about:") return;
    localStorage.clear();
    const ids = Object.keys(positions);
    if (ids.length) localStorage.setItem("chapterwise:series", ids[0]);
    for (const id of ids) localStorage.setItem(`chapterwise:${id}:pos`, String(positions[id]));
  }, state.positions);
  const t0 = Date.now();
  await page.goto(`${base}${withQuery(state.url, "")}`, { waitUntil: "load" });
  await page.waitForFunction(() => document.documentElement.dataset.cwReady === "1", null, { timeout: 25000 });
  const readyMs = Date.now() - t0;
  const out = join(here, "frames", slug, vp.id);
  mkdirSync(out, { recursive: true });
  const frames = [];
  const shot = async (label) => {
    const n = String(frames.length + 1).padStart(2, "0");
    const file = join(out, `${seq}-${n}.jpg`);
    const buf = await page.screenshot({ type: "jpeg", quality: 76, scale: "css" });
    writeFileSync(file, buf);
    const inv = await page.evaluate(inventory);
    const facts = summarise(inv);
    // The ids stay in memory to compare name sets; the log keeps only the comparison.
    frames.push({ n, label, ms: Date.now() - t0, ...facts, b64: buf.toString("base64"), _ids: inv.ids });
  };
  const sameNames = (a, b) => {
    const A = new Set(a._ids), B = new Set(b._ids);
    const gone = [...A].filter((x) => !B.has(x)).length, added = [...B].filter((x) => !A.has(x)).length;
    return gone || added ? `names differ from rest: ${gone} gone, ${added} new` : "same names as at rest";
  };
  // Touch through the browser's own input pipeline (CDP), so the page sees real touch pointers.
  const cdp = phone ? await ctx.newCDPSession(page) : null;
  const touch = async (type, points) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y], id) => ({ x, y, id, radiusX: 6, radiusY: 6, force: 1 })) });
  const swipe = async ([x0, y0], [x1, y1], steps, gap, hold = 0) => {
    await touch("touchStart", [[x0, y0]]);
    for (let i = 1; i <= steps; i++) { await touch("touchMove", [[x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps]]); if (gap) await wait(gap); }
    if (hold) await wait(hold);
    await touch("touchEnd", []);
  };
  const pinch = async (cx, cy, from, to, steps) => {
    await touch("touchStart", [[cx - from / 2, cy], [cx + from / 2, cy]]);
    for (let i = 1; i <= steps; i++) { const d = from + (to - from) * i / steps; await touch("touchMove", [[cx - d / 2, cy], [cx + d / 2, cy]]); await wait(30); }
    await wait(200);
    await touch("touchEnd", []);
  };
  const tap = async (x, y) => page.touchscreen.tap(x, y);
  const drag = async ([x0, y0], [x1, y1], steps, gap, hold = 0) => {
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    for (let i = 1; i <= steps; i++) { await page.mouse.move(x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps); if (gap) await wait(gap); }
    if (hold) await wait(hold);
    await page.mouse.up();
  };
  const press = async (sel) => {
    const b = await page.locator(sel).first().boundingBox();
    if (!b) throw new Error("not on screen: " + sel);
    if (phone) await tap(b.x + b.width / 2, b.y + b.height / 2);
    else await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  };
  const back = async () => { if (phone) { if (await page.locator("#close").isVisible()) await press("#close"); else await press("#dismiss"); } else await page.keyboard.press("Escape"); };

  await wait(300);
  if (seq === "first") await shot("ready + 0.3 s");
  await wait(2700);
  if (seq === "first") { await shot("at rest, 3 s after ready"); }

  if (seq === "scroll") {
    await shot("at rest");
    if (!phone) {
      await page.mouse.move(W * 0.5, H * 0.5);
      for (let i = 1; i <= 28; i++) {
        await page.mouse.wheel(0, 100);
        await wait(280);
        if (i % 4 === 0) await shot(`wheel notch ${i} of 28`);
      }
    } else {
      for (let i = 1; i <= 6; i++) { await pinch(W / 2, H * 0.45, 90, 180, 10); await wait(500); await shot(`pinch out ${i} of 6`); }
    }
    await wait(1500);
    await shot("settled");
  }

  if (seq === "fling") {
    await shot("at rest");
    if (!phone) await drag([W * 0.7, H * 0.55], [W * 0.38, H * 0.5], 5, 8);
    else await swipe([W * 0.82, H * 0.5], [W * 0.2, H * 0.47], 5, 8);
    const let_go = Date.now();
    for (const ms of [120, 300, 600, 1000, 2000]) { await wait(Math.max(0, ms - (Date.now() - let_go))); await shot(`${ms} ms after release`); }
  }

  if (seq === "pan") {
    await shot("at rest");
    for (let i = 1; i <= 5; i++) {
      if (!phone) await drag([W * 0.8, H * 0.5], [W * 0.25, H * 0.5], 20, 16, 160);
      else await swipe([W * 0.85, H * 0.5], [W * 0.15, H * 0.5], 16, 16, 160);
      await wait(900);
      await shot(`after sideways drag ${i} of 5`);
    }
  }

  if (seq === "hover") {
    const pts = await page.evaluate(cluster, phone ? [0.05, 0.15, 0.95, 0.75] : [0.15, 0.18, 0.85, 0.82]);
    await shot(`at rest; densest cluster has ${pts.length} named lights`);
    if (!phone) {
      await page.mouse.move(pts[0][0] - 60, pts[0][1] + 20);
      for (const [i, [x, y]] of pts.entries()) {
        await page.mouse.move(x, y, { steps: 8 });
        await wait(520);
        await shot(`pointer on named light ${i + 1} of ${pts.length}`);
        const nx = pts[i + 1];
        if (nx) { await page.mouse.move((x + nx[0]) / 2, (y + nx[1]) / 2 + 9, { steps: 4 }); await wait(380); await shot(`pointer between lights ${i + 1} and ${i + 2}`); }
      }
      await page.mouse.move(W - 4, H * 0.5, { steps: 6 });
      await wait(600);
      await shot("pointer gone");
      frames.at(-1).returned = sameNames(frames[0], frames.at(-1));
    } else {
      for (const [i, [x, y]] of pts.entries()) {
        const under = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest("#preview"), [x, y]);
        await tap(x, y); await wait(650);
        await shot(`tap on named light ${i + 1} of ${pts.length}${under ? ", which lies under the annotation" : ""}`);
      }
      await tap(W * 0.5, H * 0.08 + 300);
      await wait(600);
      await shot("tap on open paper");
    }
  }

  if (seq === "neighbour" && phone) {
    // Two lights 14 to 44 px apart: tap the first, then tap the second where it is not under the annotation.
    // Each pair starts from a fresh load, so a card opened by one pair cannot move the next.
    const pairs = await page.evaluate(() => {
      const W = innerWidth, H = innerHeight, pts = [];
      for (const el of document.querySelectorAll("#labels .name")) {
        const q = window.fogExplore?.project(el.dataset.id);
        if (q && q[0] > 24 && q[0] < W - 24 && q[1] > H * 0.18 && q[1] < H * 0.76) pts.push({ id: el.dataset.id, x: q[0], y: q[1] });
      }
      const out = [];
      for (const a of pts) for (const b of pts) {
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (a.id < b.id && d >= 14 && d < 44) out.push({ a, b, d });
      }
      return out.sort((p, q) => p.d - q.d).slice(0, 24);
    });
    const tally = { pairs: pairs.length, tested: 0, "opened the first light's card": 0, "previewed the tapped light": 0, "previewed another light": 0, "under the annotation": 0, "first tap missed": 0, other: 0 };
    let fresh = true;
    for (const { a, b } of pairs) {
      if (tally.tested >= 6) break;
      if (!fresh) {
        // Through a blank page: going to the same address with another hash would not reload.
        await page.goto("about:blank");
        await page.goto(`${base}${withQuery(state.url, "")}`, { waitUntil: "load" });
        await page.waitForFunction(() => document.documentElement.dataset.cwReady === "1", null, { timeout: 25000 });
        await wait(2500);
      }
      fresh = false;
      // Whatever the first tap previews is the first light; the second tap goes to a neighbour 14 to 44 px from it.
      await tap(a.x, a.y); await wait(650);
      const s1 = await page.evaluate(() => window.fogExplore.state());
      const P = s1.preview && await page.evaluate((id) => window.fogExplore.project(id), s1.preview);
      const N = !P ? null : [a, b].find((c) => c.id !== s1.preview && Math.hypot(c.x - P[0], c.y - P[1]) >= 14 && Math.hypot(c.x - P[0], c.y - P[1]) < 44);
      if (!N) { tally["first tap missed"]++; continue; }
      const under = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest("#preview"), [N.x, N.y]);
      if (under) { tally["under the annotation"]++; continue; }
      const first = tally.tested < 2;
      if (first) await shot(`pair ${tally.tested + 1}: first light previewed`);
      await tap(N.x, N.y); await wait(650);
      const s2 = await page.evaluate(() => window.fogExplore.state());
      tally.tested++;
      const k = s2.entry === s1.preview ? "opened the first light's card" : s2.preview === N.id ? "previewed the tapped light" : s2.preview ? "previewed another light" : "other";
      tally[k]++;
      if (first) await shot(`pair ${tally.tested}: second light tapped, ${k}`);
    }
    if (!frames.length) await shot("no pair to test");
    frames.at(-1).tally = tally;
  }

  if (seq === "card") {
    const p = await page.evaluate(target);
    await shot("at rest");
    const before = (await page.evaluate(inventory)).pose;
    if (!phone) await page.mouse.click(p[0], p[1]);
    else { await tap(p[0], p[1]); await wait(600); await shot("first tap: preview"); await tap(p[0], p[1]); }
    await wait(350);
    await shot("card opening");
    await wait(1600);
    await shot("card open");
    await back();
    await wait(350);
    await shot("closing");
    await wait(1600);
    await shot("back on the chart");
    frames.at(-1).returned = (JSON.stringify(before) === JSON.stringify(frames.at(-1).pose) ? "same pose" : "pose changed") + "; " + sameNames(frames[0], frames.at(-1));
  }

  if (seq === "search") {
    await shot("at rest");
    const open = async () => { if (phone) await press("#bar"); else await page.keyboard.press("/"); await wait(250); };
    for (const q of ["Dun", "gray", "Aud"]) {
      await open();
      await page.keyboard.type(q, { delay: 150 });
      await wait(900);
      await shot(`typed "${q}"`);
      if (q === "gray") {
        // An alias from the view itself: the first index line that points on with "see".
        const alias = await page.evaluate(() => [...document.querySelectorAll("#results button")].find((b) => b.querySelector(".see"))?.querySelector("strong")?.textContent ?? null);
        await back(); await wait(300);
        if (alias) {
          await open();
          await page.keyboard.type(alias, { delay: 60 });
          await wait(900);
          await shot("typed an alias in full");
          if (phone) await press("#results button"); else await page.keyboard.press("Enter");
          await wait(1800);
          await shot("alias chosen: card");
          await back(); await wait(1200);
        }
        continue;
      }
      if (phone) await press("#results button"); else await page.keyboard.press("Enter");
      await wait(1800);
      await shot(`"${q}": first result chosen`);
      await back();
      await wait(1200);
    }
    await wait(900);
    await shot("back on the chart");
    frames.at(-1).returned = (JSON.stringify(frames[0].pose) === JSON.stringify(frames.at(-1).pose) ? "same pose" : "pose changed") + "; " + sameNames(frames[0], frames.at(-1));
  }

  if (seq === "chapter") {
    await shot("at rest at 279");
    for (const c of [12, 279, 493]) {
      await press("#chapter");
      await wait(500);
      if (c === 12) await shot("chapter question open");
      // From Enter on, the page may ask for nothing past the chapter the reader just set.
      allowed = { lotm: c };
      await page.keyboard.press(phone ? "Backspace" : "Control+a");
      await page.keyboard.type(String(c), { delay: 90 });
      await page.keyboard.press("Enter");
      await wait(400);
      await shot(`chapter ${c}: 0.4 s after Enter`);
      await wait(2400);
      await shot(`chapter ${c}: settled`);
    }
  }

  let kinds = null;
  if (seq === "kinds") {
    // The kind of every named light on screen, read from the page's own hover annotation: at first sight, then
    // after scrolling about half way back (16 wheel notches, or 3 pinches on the phone).
    const readKinds = async () => {
      const lights = await page.evaluate(() => [...document.querySelectorAll(".name")].filter((el) => {
        const cs = getComputedStyle(el);
        return cs.visibility !== "hidden" && Number(cs.opacity) >= 0.25;
      }).map((el) => ({ id: el.dataset.id, q: window.fogExplore?.project(el.dataset.id) })).filter((l) => l.q));
      const out = { named: lights.length, read: 0 };
      for (const { id, q } of lights) {
        if (phone) await tap(q[0], q[1]); else await page.mouse.move(q[0], q[1], { steps: 3 });
        await wait(420);
        const k = await page.evaluate((id) => {
          const el = document.getElementById("preview");
          return el.dataset.id === id ? (el.querySelector(".kind")?.textContent ?? el.dataset.kind ?? "?") : null;
        }, id);
        if (k) { out[k] = (out[k] ?? 0) + 1; out.read++; }
        if (phone) { await tap(W - 12, H * 0.62); await wait(250); }
      }
      return out;
    };
    await shot("at rest");
    kinds = { rest: await readKinds() };
    if (!phone) {
      await page.mouse.move(W * 0.5, H * 0.5);
      for (let i = 0; i < 16; i++) { await page.mouse.wheel(0, 100); await wait(280); }
    } else for (let i = 0; i < 3; i++) { await pinch(W / 2, H * 0.45, 90, 180, 10); await wait(400); }
    await page.mouse.move(W - 3, 3);
    await wait(1500);
    await shot("half way back");
    kinds.deeper = await readKinds();
  }

  await ctx.close();
  const leaks = requests.flatMap((r) => leaksIn([r.url], r.allowed));
  return { frames, errors, leaks, readyMs, data: requests.length, kinds };
}

// ---------- a sheet per sequence ----------
async function sheet(browser, file, title, vp, frames) {
  const phone = vp.id === "phone", cols = phone ? Math.min(frames.length, 6) : Math.min(frames.length, 3), w = phone ? 250 : 470;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:12px;background:#15151a;color:#ddd;font:12px/1.3 system-ui,sans-serif;width:${cols * w + (cols - 1) * 8}px}
    h1{font-size:15px;margin:0 0 8px}.g{display:grid;grid-template-columns:repeat(${cols},${w}px);gap:8px}figure{margin:0}img{width:100%;display:block}figcaption{color:#bbb;padding:3px 0 6px}</style>
    <h1>${esc(title)}</h1><div class="g">${frames.map((f) => `<figure><img src="data:image/jpeg;base64,${f.b64}"><figcaption>${f.n} · ${esc(f.label)}<br>${f.names} names · ${f.explain} explanatory words${f.copy.when ? " · " + esc(f.copy.when[0]) : ""}</figcaption></figure>`).join("")}</div>`;
  const ctx = await browser.newContext({ viewport: { width: cols * w + (cols - 1) * 8 + 24, height: 600 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.setContent(html, { waitUntil: "load" });
  await page.screenshot({ path: file, fullPage: true, type: "jpeg", quality: 80 });
  await ctx.close();
}

const server = await createServer({ configFile: join(root, "vite.config.mjs"), server: { port: 5440, strictPort: false }, logLevel: "error" });
await server.listen();
const base = server.resolvedUrls.local[0].replace(/\/$/, "");
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
let failed = 0;
try {
  for (const vp of vps) for (const seq of seqs) {
    if (seq === "neighbour" && vp.id !== "phone") continue;
    let r;
    try { r = await sequence(browser, base, vp, seq); } catch (e) { failed++; console.log(`FAIL ${slug} ${vp.id} ${seq}: ${String(e.message ?? e).slice(0, 300)}`); continue; }
    const out = join(here, "frames", slug, vp.id);
    await sheet(browser, join(out, `${seq}.jpg`), `${dir.title} · ${seq} · ${vp.id}`, vp, r.frames);
    const log = r.frames.map(({ b64, _ids, ...f }) => f);
    writeFileSync(join(out, `${seq}.json`), JSON.stringify({ page: slug, viewport: vp.id, seq, readyMs: r.readyMs, dataRequests: r.data, leaks: r.leaks, errors: r.errors.slice(0, 5), kinds: r.kinds, frames: log }, null, 1));
    if (r.kinds) console.log(`     kinds of the named lights on screen: ${JSON.stringify(r.kinds)}`);
    const bad = r.errors.length || r.leaks.length;
    if (bad) failed++;
    console.log(`${bad ? "FAIL" : "ok  "} ${slug} ${vp.id} ${seq}: ${r.frames.length} frames, ready ${r.readyMs} ms, ${r.data} data requests, ${r.leaks.length} leaked, ${r.errors.length} errors`);
    for (const f of log) console.log(`     ${f.n} ${f.label}: names ${f.names}, explanatory words ${f.explain}${f.copy.when ? `, readout "${f.copy.when[0]}"` : ""}${f.copy.ring ? `, rings [${f.copy.ring.join(" | ")}]` : ""}${f.pose ? `, z ${f.pose.z} x ${f.pose.x}` : ""}${f.ties ? `, ties drawn ${f.ties}` : ""}${f.returned ? `, ${f.returned}` : ""}${f.tally ? `, ${JSON.stringify(f.tally)}` : ""}`);
    for (const e of r.errors.slice(0, 3)) console.log(`     ${e.slice(0, 200)}`);
    for (const l of r.leaks) console.log(`     LEAK ${l}`);
  }
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
