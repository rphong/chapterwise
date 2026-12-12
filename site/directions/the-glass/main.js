// The Glass (sketch). The wiki as a glass disc floating over whatever app the novel is read in: slide it onto
// a name and it says who that is, as of the chapter under it. All story text comes through site/core/wiki.js.
// The reading apps, browser, camera and e-reader are staged drawings; the page under the glass is a stand-in
// set from the wiki's own words (chapter summary and facts), never the novel's text.
import { Wiki, position } from "../../core/wiki.js";
import { seriesFromUrl } from "../../core/routes.js";
import { synopsisFor, renderRefs, rangeText } from "../../core/gate.js";
import { partsOf, plainOf, boxOf, fitLines } from "./type.js";
import { phoneApp, titlePagePhone, deskBook, pageCrop, browserTab, cameraApp, phoneInset, BOOK } from "./scene.js";
import { glassGL, glass2D } from "./lens.js";

const frame = Number(new URLSearchParams(location.search).get("frame")) || 0;
const sid = seriesFromUrl(location.search, "lotm");
const wiki = new Wiki("../../data");
const ui = document.querySelector("#ui");
let out = document.querySelector("#view");
const page = document.createElement("canvas");
const mctx = document.createElement("canvas").getContext("2d");
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
const fmt = (n) => n.toLocaleString("en-US");
const BAND = 0.24;
let renderer = null;
let pageVersion = 0;

const W = () => window.innerWidth;
const H = () => window.innerHeight;
const isPhone = () => W() < 760;
const dprNow = () => Math.min(2, window.devicePixelRatio || 1, 4096 / Math.max(W(), H()));

// ---------- the wiki's words ----------
function firstSentence(s) {
  const re = /[.!?](?=\s+[A-Z"'(]|$)/g;
  let m;
  while ((m = re.exec(s))) {
    if (/\b(Mr|Mrs|Ms|Dr|St|Jr|Sr|No)$/.test(s.slice(Math.max(0, m.index - 4), m.index))) continue;
    return s.slice(0, m.index + 1);
  }
  return s;
}
// Shorten the wiki's sentence for the glass, at a clause if one is near, and always mark the cut.
const cutTo = (s, max) => {
  if (s.length <= max) return s;
  const t = s.slice(0, max);
  let k = -1;
  for (const sep of [" with ", ", who ", "; ", ", and "]) {
    const i = t.lastIndexOf(sep);
    if (i > max * 0.55) { k = i; break; }
  }
  if (k < 0) k = t.lastIndexOf(" ");
  return `${t.slice(0, k).replace(/[,;:]$/, "")}…`;
};
// What a reader most needs in one line: latest status, role, location, affiliation, sequence, else latest fact.
function brief(e) {
  for (const k of ["status", "role", "location", "affiliation", "sequence"]) if (e.slots.has(k)) return e.slots.get(k);
  return e.facts[e.facts.length - 1] ?? null;
}
// The brief fact's first sentence, with a leading "<name> is" or "<name>, ...," trimmed off. The wiki's words.
function whoLine(e, view) {
  const f = brief(e);
  if (!f) return "";
  let s = firstSentence(plainOf(f.text, view)).trim();
  const names = [e.name, ...e.aliases.map((a) => a.name)].map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const m = s.match(new RegExp(`^(?:The |Mr\\. |Mrs\\. |Ms\\. |Miss )?(?:${names.join("|")})(,| is )\\s*`, "i"));
  if (m) {
    let rest = s.slice(m[0].length);
    if (m[1] === ",") {
      const cut = rest.indexOf(", ");
      if (cut > 0) rest = `${rest.slice(0, cut)}.`;
    }
    s = rest.charAt(0).toUpperCase() + rest.slice(1);
  }
  return s;
}
// The stand-in page for chapter n: its summary, then its facts two to a paragraph, as linked parts.
function chapterParas(view, n) {
  const c = view.byChapter.get(n);
  let occ = 0;
  const P = (t) => {
    const p = partsOf(t, view, occ);
    occ += p.filter((x) => x.occ != null).length;
    return p;
  };
  const out = [P(c.summary)];
  for (let i = 0; i < c.facts.length; i += 2) out.push(P(c.facts.slice(i, i + 2).map((f) => f.text).join(" ")));
  return out;
}
const lastWritten = (view, n) => {
  const ch = view.chapters.filter((c) => c.chapter <= n);
  return ch.length ? ch[ch.length - 1].chapter : null;
};
// The person on this page the book has said least about lately (largest gap since their last own fact).
// Takes the page's linked parts or its drawn boxes (anything with .ref).
function pickTarget(boxes, view, n) {
  let best = null;
  for (const id of new Set(boxes.map((b) => b.ref).filter(Boolean))) {
    const e = view.entities.get(id);
    if (!e || e.type !== "character") continue;
    const prev = e.facts.filter((f) => f.chapter < n).map((f) => f.chapter);
    if (!prev.length) continue;
    const gap = n - Math.max(...prev);
    if (!best || gap > best.gap) best = { id, gap };
  }
  return best?.id ?? boxes.find((b) => view.entities.get(b.ref)?.type === "character")?.ref ?? boxes[0]?.ref;
}

// ---------- the glass on screen ----------
function newPage() {
  const d = dprNow();
  page.width = Math.round(W() * d);
  page.height = Math.round(H() * d);
  const ctx = page.getContext("2d");
  ctx.setTransform(d, 0, 0, d, 0, 0);
  ctx.textBaseline = "alphabetic";
  pageVersion++;
  return ctx;
}

function draw(scene) {
  const d = dprNow();
  if (!renderer) {
    renderer = glassGL(out);
    if (!renderer) renderer = glass2D(swapCanvas());
  }
  let ok = renderer.draw(page, { ...scene, pageVersion }, d);
  if (ok !== true && renderer.kind === "webgl") {
    console.warn("the-glass: WebGL draw failed, using the 2D glass", ok);
    renderer = glass2D(swapCanvas());
    ok = renderer.draw(page, { ...scene, pageVersion }, d);
  }
  document.documentElement.dataset.lens = renderer.kind;
}
function swapCanvas() {
  const c = document.createElement("canvas");
  c.id = "view";
  out.replaceWith(c);
  out = c;
  return c;
}

const magFor = (b, r) => Math.max(1.3, Math.min(1.9, (1.55 * r) / Math.max(b.w, 1)));
function discOn(b, r) {
  const cx = Math.max(r + 6, Math.min(W() - r - 6, b.cx));
  const cy = Math.max(r + 6, Math.min(H() - r - 6, b.cy));
  return { cx, cy, r, mag: magFor(b, r), box: b };
}

// Lines centred inside a circle, stacked from a starting y (relative to the centre) upward or downward.
function circleLines(r, text, font, lead, startY, dir, maxLines) {
  const ru = r * 0.885 - 5;
  for (let n = 1; n <= maxLines; n++) {
    const tops = [];
    for (let i = 0; i < n; i++) tops.push(dir < 0 ? startY - (n - i) * lead : startY + i * lead);
    const far = tops.map((t) => (dir < 0 ? t : t + lead));
    if (far.some((y) => Math.abs(y) > ru)) return null;
    const widths = far.map((y) => 2 * Math.sqrt(Math.max(0, ru * ru - y * y)) - 8);
    const lines = fitLines(mctx, text, font, widths);
    // fewer lines than slots: going up, keep them nearest the band (those slots are wider, so they still fit)
    if (lines) return lines.map((l, i) => ({ text: l, y: dir < 0 ? tops[n - lines.length + i] : tops[i] }));
  }
  return null;
}

function ring(r, at, total) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", `${-r} ${-r} ${2 * r} ${2 * r}`);
  svg.setAttribute("class", "ring");
  svg.setAttribute("aria-hidden", "true");
  const r0 = r * 0.905;
  const r1 = r * 0.94;
  let paths = "";
  for (let c = 0; c <= total; c += 10) {
    const a = (c / total) * Math.PI * 2 - Math.PI / 2;
    const major = c % 100 === 0;
    const ri = major ? r0 - r * 0.025 : r0;
    const read = c <= at;
    paths += `<line class="${read ? "read" : ""}${major ? " major" : ""}" x1="${(Math.cos(a) * ri).toFixed(2)}" y1="${(Math.sin(a) * ri).toFixed(2)}" x2="${(Math.cos(a) * r1).toFixed(2)}" y2="${(Math.sin(a) * r1).toFixed(2)}"/>`;
  }
  const a = (at / total) * Math.PI * 2 - Math.PI / 2;
  const tip = r * 0.875;
  const p = (rr, da) => `${(Math.cos(a + da) * rr).toFixed(2)},${(Math.sin(a + da) * rr).toFixed(2)}`;
  paths += `<polygon class="mark" points="${p(tip, 0)} ${p(r * 0.955, 0.035)} ${p(r * 0.955, -0.035)}"/>`;
  svg.innerHTML = paths;
  return svg;
}

// The DOM on a glass: who it is (dome), the aim on the magnified name, the name if the page used another,
// and the chapter it answers as of. g: disc; o: { entity, view, asOf, total, since, word }
function glassEl(g, o) {
  const el = document.createElement("div");
  el.className = "glass";
  el.style.left = `${g.cx - g.r}px`;
  el.style.top = `${g.cy - g.r}px`;
  el.style.width = el.style.height = `${2 * g.r}px`;
  el.append(ring(g.r, o.asOf, o.total));
  const k = g.r / 138;
  const ws = Math.round(14.2 * Math.max(1, k * 0.95) * 10) / 10;
  const band = BAND * g.r;
  const add = (cls, text, y, size) => {
    const s = document.createElement("span");
    s.className = cls;
    s.textContent = text;
    s.style.top = `${g.r + y}px`;
    s.style.fontSize = `${size}px`;
    el.append(s);
    return s;
  };
  if (o.entity) {
    const who = whoLine(o.entity, o.view);
    let lines = null;
    for (let max = 96; max >= 30 && !lines; max -= 6) {
      lines = circleLines(g.r, cutTo(who, max), `italic 420 ${ws}px Fraunces`, ws * 1.24, -band - 5, -1, 4);
    }
    for (const l of lines ?? []) add("who", l.text, l.y, ws);
    let y = band + 7;
    const word = (o.word ?? "").toLowerCase();
    if (o.showName || o.entity.name.toLowerCase() !== word) {
      const hs = Math.round(19 * Math.max(1, k * 0.95));
      add("name", o.entity.name, y, hs);
      y += hs * 1.22;
    }
    const as = (o.asOfSize ?? 12.5) * Math.max(1, k * 0.95);
    add("asof", `as of chapter ${o.asOf}`, y, Math.round(as * 10) / 10);
    y += as * 1.36;
    if (o.since && y < g.r * 0.62) add("since", `in the book since chapter ${o.since}`, y, Math.round(11.5 * Math.max(1, k * 0.95) * 10) / 10);
    if (g.box) {
      const hw = (g.box.w / 2) * g.mag + 6;
      const hh = (g.box.h * 0.34) * g.mag;
      const ax = (g.box.cx - g.cx) * g.mag;
      const ay = (g.box.cy - g.cy) * g.mag;
      const aim = document.createElement("i");
      aim.className = "aim";
      aim.style.left = `${g.r + ax - hw}px`;
      aim.style.top = `${g.r + ay - hh}px`;
      aim.style.width = `${hw * 2}px`;
      aim.style.height = `${hh * 2}px`;
      el.append(aim);
    }
  }
  if (o.ask) el.append(o.ask);
  return el;
}

// The sheet the glass opens into: who, then the story so far in the wiki's words, with unwritten stretches said.
function sheetEl(rect, e, view, asOf, firstChapter) {
  const el = document.createElement("section");
  el.className = "sheet";
  el.style.left = `${rect.x0}px`;
  el.style.top = `${rect.y0}px`;
  el.style.width = `${rect.x1 - rect.x0}px`;
  el.style.height = `${Math.min(rect.y1, H()) - rect.y0}px`;
  const rich = (t) => renderRefs(t, view, (x, label) => `<span class="ref">${esc(label)}</span>`, esc);
  const { pieces, uncovered } = synopsisFor(e);
  const items = [
    ...pieces.map((p) => ({ from: p.from, to: p.to, html: rich(p.text) })),
    ...uncovered.map((f) => ({ from: f.chapter, to: f.chapter, html: rich(f.text) })),
  ].sort((a, b) => a.from - b.from || a.to - b.to);
  const rows = [];
  let prev = null;
  for (const it of items) {
    if (prev != null) {
      const gap = view.missing.filter((c) => c > prev && c < it.from);
      if (gap.length) rows.push(`<li class="gap"><b>${rangeText(gap)}</b><p>Not written in the wiki yet.</p></li>`);
    }
    rows.push(`<li><b>${it.from === it.to ? it.from : `${it.from}–${it.to}`}</b><p>${it.html}</p></li>`);
    prev = it.to;
  }
  const lastOwn = Math.max(0, ...e.facts.map((f) => f.chapter));
  const named = [...e.appearances].filter((c) => c > lastOwn && c <= asOf).sort((a, b) => a - b);
  if (named.length) rows.push(`<li class="named"><b>${named.join(", ")}</b><p>Mentioned again.</p></li>`);
  el.innerHTML = `<i class="grab"></i>
    <p class="sh-asof">as of chapter ${asOf}</p>
    <h2>${esc(e.name)}</h2>
    <p class="sh-who">${esc(whoLine(e, view))}</p>
    <p class="sh-meta">In the book since chapter ${firstChapter ?? e.intro}. The story so far:</p>
    <ol class="story">${rows.join("")}</ol>`;
  return el;
}

function staged(text) {
  const p = document.createElement("p");
  p.className = "staged";
  p.textContent = text;
  return p;
}

// ---------- frames ----------
async function scene279(kind) {
  const m = wiki.manifest;
  const pos = position.get(sid) ?? m.extracted_through;
  const view = await wiki.at(pos);
  const n = lastWritten(view, pos);
  const c = view.byChapter.get(n);
  const paras = chapterParas(view, n);
  const base = { W: W(), H: H(), chapter: n, title: c.title, book: m.title, author: m.author, total: m.last_chapter, paras, slug: m.id };
  // the glass goes to the person on this chapter's page the book has said least about lately
  let target = pickTarget(paras.flat(), view, n);
  // Staging: the stand-in page is set a few ways (margins, where the page turn fell, type size) and the one
  // that puts that name where the glass reads best is kept. The camera's e-reader shows the chapter's next page.
  const draws = [];
  let want;
  if (kind === "camera") {
    for (const fontSize of [11.5, 12, 12.5, 13, 13.5, 14, 14.5]) for (const skip of [0, 2, 4, 6]) draws.push((x) => cameraApp(x, { ...base, paras: paras.slice(1), fontSize, skip }));
    want = { x: W() / 2, y: H() * 0.47 };
  } else if (kind === "browser") {
    for (const cw of [600, 615, 630, 645, 660, 675, 690, 705]) draws.push((x) => browserTab(x, { ...base, cw }));
    want = { x: W() / 2 - 120, y: H() * 0.5 };
  } else if (isPhone()) {
    for (const margin of [20, 21.5, 23, 24.5, 26, 27.5, 29, 30.5, 32, 33.5]) for (const skip of [0, 2, 4, 6, 8]) draws.push((x) => phoneApp(x, { ...base, margin, skip }));
    want = { x: W() / 2, y: H() * 0.6 };
  } else {
    for (const margin of [56, 61, 66, 71]) for (const skip of [0, 3, 6]) draws.push((x) => deskBook(x, { ...base, margin, skip }));
    want = { x: W() / 2 - 190, y: H() * 0.5 };
  }
  let { ctx, boxes } = settle(draws, target, want);
  if (!boxOf(boxes, target)) target = pickTarget(boxes, view, n);
  return { m, pos, view, n, ctx, boxes, base, paras, target };
}

// Draw each variant, keep the one whose target name lands nearest `want`, and leave it on the page canvas.
function settle(draws, target, want) {
  let best = null;
  draws.forEach((d, i) => {
    const boxes = d(newPage());
    const b = boxOf(boxes, target);
    if (!b) return;
    const score = Math.abs(b.cx - want.x) + 0.6 * Math.abs(b.cy - want.y);
    if (!best || score < best.score) best = { i, score };
  });
  const ctx = newPage();
  const boxes = draws[best ? best.i : 0](ctx);
  return { ctx, boxes };
}

const STAGED = "Staged app; its page is the wiki's own words standing in for the book.";

async function frameOne() {
  const s = await scene279(isPhone() ? "app" : "book");
  const id = s.target;
  const b = boxOf(s.boxes, id);
  const g = discOn(b, isPhone() ? 138 : 178);
  const e = s.view.entities.get(id);
  draw({ discs: [g], band: BAND });
  ui.replaceChildren(glassEl(g, { entity: e, view: s.view, asOf: s.pos, total: s.m.last_chapter, since: e.intro, word: b.text }));
  if (!isPhone()) ui.append(staged(STAGED));
  return { ...s, g, e, b, id };
}

async function frameTwo() {
  const m = wiki.manifest;
  const id = "gray-eyed-inspector";
  const [v11, v12] = await Promise.all([wiki.at(11), wiki.at(12)]);
  const ctx = newPage();
  const phone = isPhone();
  const halves = phone
    ? [{ x: 0, y: 0, w: W(), h: H() / 2 - 2 }, { x: 0, y: H() / 2 + 2, w: W(), h: H() / 2 - 2 }]
    : [{ x: 0, y: 0, w: W() / 2 - 2, h: H() }, { x: W() / 2 + 2, y: 0, w: W() / 2 - 2, h: H() }];
  ctx.fillStyle = "#d8d7d1";
  ctx.fillRect(0, 0, W(), H());
  const discs = [];
  const els = [];
  // Chapter 10 in the wiki's words: facts around its summary, whose first link to him uses the description.
  const parasFor = (v) => {
    const c = v.byChapter.get(10);
    let occ = 0;
    const P = (t) => { const p = partsOf(t, v, occ); occ += p.filter((x) => x.occ != null).length; return p; };
    const f = (a, b) => P(c.facts.slice(a, b).map((x) => x.text).join(" "));
    return [f(0, 2), f(2, 4), P(c.summary), f(4, 6), f(6, 8)];
  };
  const size = phone ? 17 : 19;
  const crop = (x, hf, paras, pad) => pageCrop(x, {
    ...hf, paras, target: id, font: `400 ${size}px ${BOOK}`, size, lead: phone ? 27.5 : 31, pad, at: 0.5,
  });
  // staging: the margin that sets the description nearest the middle of its line
  const scratch = document.createElement("canvas").getContext("2d");
  const pads = phone ? [20, 23, 26, 29, 32, 35, 38] : [0, 15, 30, 45, 60].map((d) => (halves[0].w - 640) / 2 + d);
  let pad = pads[0];
  let bestScore = Infinity;
  for (const p of pads) {
    const b = boxOf(crop(scratch, halves[0], parasFor(v11), p), id);
    const score = b ? Math.abs(b.cx - (halves[0].x + halves[0].w / 2)) : Infinity;
    if (score < bestScore) { bestScore = score; pad = p; }
  }
  [[v11, 11], [v12, 12]].forEach(([v, at], i) => {
    const hf = halves[i];
    const boxes = crop(ctx, hf, parasFor(v), pad);
    const b = boxOf(boxes, id);
    const r = phone ? 150 : 178;
    const g = { cx: Math.max(hf.x + r + 6, Math.min(hf.x + hf.w - r - 6, b.cx)), cy: hf.y + hf.h / 2, r, mag: magFor(b, r), box: b };
    g.cy = b.cy;
    discs.push(g);
    els.push(glassEl(g, { entity: v.entities.get(id), view: v, asOf: at, total: m.last_chapter, word: b.text, showName: true, asOfSize: 14.5 }));
  });
  draw({ discs, band: BAND });
  ui.replaceChildren(...els);
}

async function frameThree() {
  const s = await scene279(isPhone() ? "app" : "book");
  const e = s.view.entities.get(s.target);
  const rect = isPhone()
    ? { x0: 6, y0: 286, x1: W() - 6, y1: H() + 60, radius: 30, scrim: 0.1 }
    : { x0: W() / 2 + 14, y0: 70, x1: W() - 34, y1: H() + 60, radius: 30, scrim: 0.08 };
  draw({ discs: [], sheet: rect, band: BAND });
  ui.replaceChildren(sheetEl(rect, e, s.view, s.pos));
  if (!isPhone()) ui.append(staged(STAGED));
}

async function frameFour() {
  const phone = isPhone();
  const s = await scene279(phone ? "camera" : "browser");
  const id = s.target;
  const e = s.view.entities.get(id);
  const b = boxOf(s.boxes, id);
  const discs = [discOn(b, phone ? 128 : 168)];
  const els = [glassEl(discs[0], { entity: e, view: s.view, asOf: s.pos, total: s.m.last_chapter, since: e.intro, word: b.text })];
  if (!phone) {
    const rect = { x: W() - 318, y: H() - 584, w: 268, h: 548 };
    const scratch = document.createElement("canvas").getContext("2d");
    let pick = { fontSize: 9.5, skip: 0 };
    let bestScore = Infinity;
    for (const fontSize of [9, 9.5, 10, 10.5]) for (const skip of [0, 2, 4]) {
      const b = boxOf(phoneInset(scratch, { ...s.base, paras: s.paras.slice(1), rect, fontSize, skip }), id);
      const score = b ? Math.abs(b.cx - (rect.x + rect.w / 2)) + 0.6 * Math.abs(b.cy - (rect.y + rect.h * 0.45)) : Infinity;
      if (score < bestScore) { bestScore = score; pick = { fontSize, skip }; }
    }
    const inner = phoneInset(s.ctx, { ...s.base, paras: s.paras.slice(1), rect, ...pick });
    pageVersion++;
    const bi = boxOf(inner, id);
    if (bi) discs.push({ cx: bi.cx, cy: bi.cy, r: 50, mag: 1.9, box: bi, frosted: false });
    els.push(staged("Staged browser and camera; their pages are the wiki's own words standing in for the book."));
  }
  draw({ discs, band: BAND });
  ui.replaceChildren(...els);
}

// ---------- live: drag the glass onto any name; tap to open; first visit asks for the chapter ----------
async function live() {
  const s = await frameOne();
  const state = { g: s.g, e: s.e, b: s.b, open: false };
  const others = s.boxes.filter((x) => s.view.entities.has(x.ref));
  const rebuild = () => {
    ui.replaceChildren(glassEl(state.g, { entity: state.e, view: s.view, asOf: s.pos, total: s.m.last_chapter, since: state.e.intro, word: state.b.text }));
    if (!isPhone()) ui.append(staged(STAGED));
    bind(ui.querySelector(".glass"));
  };
  const bind = (el) => {
    let start = null;
    el.addEventListener("pointerdown", (ev) => {
      el.setPointerCapture(ev.pointerId);
      start = { x: ev.clientX, y: ev.clientY, cx: state.g.cx, cy: state.g.cy, moved: false };
    });
    el.addEventListener("pointermove", (ev) => {
      if (!start) return;
      const dx = ev.clientX - start.x;
      const dy = ev.clientY - start.y;
      if (!start.moved && Math.hypot(dx, dy) < 6) return;
      start.moved = true;
      el.classList.add("moving");
      state.g = { ...state.g, cx: start.cx + dx, cy: start.cy + dy, box: null };
      el.style.left = `${state.g.cx - state.g.r}px`;
      el.style.top = `${state.g.cy - state.g.r}px`;
      requestAnimationFrame(() => draw({ discs: [state.g], band: BAND }));
    });
    el.addEventListener("pointerup", () => {
      if (!start) return;
      const moved = start.moved;
      start = null;
      if (!moved) return openSheet();
      const groups = new Map();
      for (const x of others) {
        const k = `${x.ref}:${x.occ}`;
        if (!groups.has(k)) groups.set(k, boxOf(others.filter((y) => y.occ === x.occ), x.ref));
      }
      let best = null;
      for (const bx of groups.values()) {
        const d = Math.hypot(bx.cx - state.g.cx, bx.cy - state.g.cy);
        if (!best || d < best.d) best = { d, bx };
      }
      if (best && best.d < state.g.r * 0.9) {
        state.b = best.bx;
        state.e = s.view.entities.get(best.bx.ref);
        state.g = discOn(best.bx, state.g.r);
      }
      draw({ discs: [state.g], band: BAND });
      rebuild();
    });
  };
  const openSheet = () => {
    const rect = isPhone()
      ? { x0: 6, y0: 286, x1: W() - 6, y1: H() + 60, radius: 30, scrim: 0.1 }
      : { x0: W() / 2 + 14, y0: 70, x1: W() - 34, y1: H() + 60, radius: 30, scrim: 0.08 };
    draw({ discs: [], sheet: rect, band: BAND });
    const sh = sheetEl(rect, state.e, s.view, s.pos);
    sh.addEventListener("click", () => { draw({ discs: [state.g], band: BAND }); rebuild(); });
    ui.replaceChildren(sh);
  };
  bind(ui.querySelector(".glass"));
}

async function firstVisit() {
  const m = wiki.manifest;
  const ctx = newPage();
  const phone = isPhone();
  if (phone) titlePagePhone(ctx, { W: W(), H: H(), book: m.title, author: m.author, total: m.last_chapter });
  else deskBook(ctx, { W: W(), H: H(), book: m.title, author: m.author, total: m.last_chapter, titlePage: true });
  const r = phone ? 138 : 168;
  const g = phone ? { cx: W() / 2, cy: H() * 0.64, r, mag: 1.6 } : { cx: W() / 2 + Math.min(610, (W() - 120) / 2) / 2, cy: H() * 0.64, r, mag: 1.6 };
  draw({ discs: [g], band: BAND });
  const ask = document.createElement("form");
  ask.className = "ask";
  ask.innerHTML = `<label for="ch">Which chapter have you finished?</label>
    <input id="ch" name="ch" type="number" inputmode="numeric" min="${m.first_chapter}" max="${m.last_chapter}" placeholder="–" autocomplete="off">
    <button type="submit">Show me</button>
    <span class="hint">of ${fmt(m.last_chapter)}. Turn the rim, or type it.</span>`;
  const el = glassEl(g, { asOf: 0, total: m.last_chapter, ask });
  ui.replaceChildren(el);
  const input = ask.querySelector("input");
  const setRing = (n) => el.querySelector(".ring")?.replaceWith(ring(g.r, n, m.last_chapter));
  input.addEventListener("input", () => setRing(Math.max(0, Math.min(m.last_chapter, Number(input.value) || 0))));
  el.addEventListener("pointerdown", (ev) => {
    const rx = ev.clientX - g.cx;
    const ry = ev.clientY - g.cy;
    if (Math.hypot(rx, ry) < g.r * 0.78) return;
    const turn = (e2) => {
      const a = Math.atan2(e2.clientY - g.cy, e2.clientX - g.cx) + Math.PI / 2;
      const n = Math.max(1, Math.round((((a + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2)) * m.last_chapter));
      input.value = n;
      setRing(n);
    };
    turn(ev);
    el.setPointerCapture(ev.pointerId);
    el.addEventListener("pointermove", turn);
    el.addEventListener("pointerup", () => el.removeEventListener("pointermove", turn), { once: true });
  });
  ask.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const n = Number.parseInt(input.value, 10);
    if (!Number.isInteger(n) || n < m.first_chapter || n > m.last_chapter) { input.focus(); return; }
    position.set(sid, n);
    await live();
  });
}

async function main() {
  await wiki.open(sid);
  await Promise.all([
    document.fonts.load(`400 17px ${BOOK}`), document.fonts.load(`italic 400 17px ${BOOK}`), document.fonts.load(`500 17px ${BOOK}`),
    document.fonts.load("400 16px Fraunces"), document.fonts.load("italic 400 16px Fraunces"), document.fonts.load("600 16px Fraunces"),
  ]);
  document.title = `The Glass · ${wiki.manifest.title} · Chapterwise`;
  if (frame === 1) await frameOne();
  else if (frame === 2) await frameTwo();
  else if (frame === 3) await frameThree();
  else if (frame === 4) await frameFour();
  else if (position.get(sid) == null) await firstVisit();
  else await live();
  await document.fonts.ready;
  requestAnimationFrame(() => requestAnimationFrame(() => { document.documentElement.dataset.cwReady = "1"; }));
}

main().catch((err) => {
  console.error(err);
  ui.replaceChildren(staged(`The glass could not load: ${err.message}`));
  document.documentElement.dataset.cwReady = "1";
});
