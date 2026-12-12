// Fog of Memory: proof of concept. A volume of gray fog; everything the reader has met is a named light, and
// its depth is how long ago the book last mentioned it. Fly into it, reach for a light, turn your chapter.
// All data comes through core/wiki.js.
import { Wiki, position } from "../../core/wiki.js";
import { renderRefs, rangeText, synopsisFor } from "../../core/gate.js";
import { vw, vh, DPR, PHONE, S, SH, ZN, F, XC, YC, MINPX, clamp, lerp, overlap, znOf, runsOf, nodesOf, labelSpec, rectAt, inBounds, hits, place, GAP } from "./field.js";
import { TRAIL, U, sway, setCam, proj, unproj, initLights, initSheets, setHalo, setCore, moveName, nameGain, setNames, draw, sync } from "./gfx.js";

const qs = new URLSearchParams(location.search);
const SID = qs.get("series") || position.series() || "lotm";
const FRAME = [1, 2, 3, 4].includes(Number(qs.get("frame"))) ? Number(qs.get("frame")) : 0;
const PLAY = FRAME ? null : qs.get("play");
const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
const $ = (s) => document.querySelector(s);
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
const fx = (n) => n.toFixed(1);
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2); // in-out: a glide
const easeOut = (t) => 1 - Math.pow(1 - t, 3); // arriving
const wiki = new Wiki("../../data");
if (qs.get("look") === "day") document.body.classList.add("day"); // the pale-fog look: same page, other palette

const st = {
  m: null, pos: null, view: null, sc: null, nodes: [], byId: new Map(),
  depth: 0, vel: 0, maxDepth: 0, fly: null, // camera: how far into the fog, and any travel under way
  pulled: null, k: 0, reach: null, off: { x: 0, y: 0 }, arr: null, // a light brought to the reader
  turn: null, // a change of chapter under way
  shown: new Set(), fadeIn: new Map(), rects: new Map(), staged: { depth: -99, t: 0, live: false },
  mark: null, tag: "", look: null, subMin: PHONE ? 15 : 17, dirty: true,
};
const HEAD = PHONE ? { x0: 0, y0: 0, x1: vw, y1: 118 } : { x0: 0, y0: 0, x1: 480, y1: 176 };
const EXCL = PHONE ? { x0: 0, y0: 250, x1: vw, y1: vh } : { x0: 0, y0: 100, x1: 700, y1: vh };
const ANCHOR = PHONE ? { x: 22, y: 318 } : { x: 68, y: 200 };
const POCKET = PHONE ? { x: 195, y: 600, rx: 460, ry: 500 } : { x: 372, y: 520, rx: 600, ry: 600 };
const span = (a, b) => (a === b ? `${a}` : `${a}–${b}`);

// ---------- depth and chapters ----------
const zOfBack = (back) => ZN * znOf(back);
const backOfZ = (z) => 6 * (Math.exp((z / ZN - 1) / 0.62) - 1);
// The chapter in focus: the one whose lights hang at the nearest comfortable distance ahead of the camera.
function chapterAt(depth) {
  const want = backOfZ(depth + ZN);
  let best = st.pos, bd = Infinity;
  for (const ch of st.view.byChapter.keys()) {
    const d = Math.abs(st.sc.back[ch] - want);
    if (d < bd) { bd = d; best = ch; }
  }
  return best;
}
const depthOfChapter = (c) => clamp(zOfBack(st.sc.back[c] ?? 0) - ZN, 0, st.maxDepth);

// ---------- lights ----------
function prep(n) {
  n.haloR = lerp(0.72, 1.4, n.wn / 1.3) * SH;
  n.haloPk = (0.17 + 0.34 * (n.wn / 1.3)) * (1 - 0.8 * n.age);
  n.coreR = (0.018 + 0.026 * n.wn) * Math.sqrt(S);
  n.a = n.a ?? 1;
  n.cx = n.x; n.cy = n.y; n.cz = n.z;
}
function writeLight(n) {
  const ex = n === st.pulled ? 1 : 0;
  const k = ex ? st.k : 0;
  setHalo(n.i, n.cx, n.cy, n.cz, lerp(n.haloR, 2.0 * SH, k), lerp(n.haloPk, 0.6, k) * n.a, lerp(n.age, 0, k), ex);
  setCore(n.i, n.cx, n.cy, n.cz, lerp(n.coreR, 0.062, k), (1 + 0.3 * k) * n.a, lerp(n.age, 0, k), ex);
  moveName(n.li, n.cx, n.cy, n.cz);
}
function useNodes(nodes) {
  st.nodes = nodes;
  st.byId = new Map(nodes.map((n) => [n.id, n]));
  initLights(nodes.length);
  nodes.forEach((n, i) => { n.i = i; n.li = -1; prep(n); writeLight(n); });
  for (let j = 0; j < TRAIL; j++) setHalo(nodes.length + j, 0, 0, -9, 0.1, 0, 0, 1);
  st.maxDepth = Math.max(0, Math.max(0, ...nodes.map((n) => n.Z)) - ZN + 0.6);
  initSheets(PHONE ? 22 : 30, Math.max(14, st.maxDepth + ZN + 4), XC, YC);
  st.shown = new Set();
  st.staged.depth = -99;
}

// The pulled light, its wake, and the dimming of everything else, at reach amount k (0 home, 1 arrived).
function pose(k) {
  st.k = k;
  setCam(st.depth, st.off.x * k, st.off.y * k);
  U.uDim.value = 0.62 * k;
  U.uPocketAmt.value = k;
  const P = st.pulled;
  if (!P) return;
  if (k > 0) st.arr = unproj(ANCHOR.x, ANCHOR.y, 4.4);
  P.cx = lerp(P.x, st.arr?.x ?? P.x, k); P.cy = lerp(P.y, st.arr?.y ?? P.y, k); P.cz = lerp(P.z, st.arr?.z ?? P.z, k);
  writeLight(P);
  for (let j = 0; j < TRAIL; j++) {
    const t = j / (TRAIL - 1);
    setHalo(st.nodes.length + j, lerp(P.x, P.cx, t), lerp(P.y, P.cy, t), lerp(P.z, P.cz, t),
      (0.14 + 0.42 * t * t) * SH * (0.4 + 0.6 * k), (0.05 + 0.32 * Math.pow(t, 1.5)) * Math.min(1, k * 2.5) * (k < 0.999 || st.reach ? 1 : 0.5), 0.2 * (1 - t), 1);
  }
}

// ---------- names ----------
// Which names can be read from where the camera stands: names already showing keep their place, then the
// largest; none overlapping. live: drawn scaled while the camera moves (no pixel snapping).
function gapFrames() {
  const out = [];
  for (const run of st.sc?.runs ?? []) {
    const Zb = ZN * znOf(run.mid);
    const a = proj(-XC, YC, -Zb), b = proj(XC, -YC, -Zb);
    if (a.d < 2.5 || a.sx < 4 || a.sy < 4 || b.sx > vw - 4 || b.sy > vh - 4) continue;
    const box = { x0: a.sx, y0: a.sy, x1: b.sx, y1: b.sy };
    if (st.k > 0.5 && !st.leaving && overlap(box, EXCL)) continue;
    const text = PHONE ? `${span(run.from, run.to)}: not in the wiki yet` : `Chapters ${span(run.from, run.to)} are not in the wiki yet`;
    const lw = text.length * 7 + 22, cx = (a.sx + b.sx) / 2;
    let y = a.sy, label = { x0: cx - lw / 2, x1: cx + lw / 2, y0: y - 14, y1: y + 14 };
    if (overlap(label, HEAD)) { y = b.sy; label = { ...label, y0: y - 14, y1: y + 14 }; } // under the header: label the bottom edge
    if (label.y1 > vh - 112) continue; // would sit on the chapter line
    out.push({ box, text, cx, y, label });
  }
  return out;
}
// A far name may sit partly behind a much nearer one: the near name covers it, as a near thing would.
function behind(r, q) {
  if (!q.d || !r.d || r.d < 1.7 * q.d) return false;
  const ox = Math.min(r.x1, q.x1) - Math.max(r.x0, q.x0), oy = Math.min(r.y1, q.y1) - Math.max(r.y0, q.y0);
  return ox > 0 && oy > 0 && ox * oy < 0.4 * (r.x1 - r.x0) * (r.y1 - r.y0);
}
function stage(live) {
  const frames = gapFrames();
  const reserved = [HEAD, ...frames.map((f) => f.label)];
  if (st.k > 0.5 && !st.leaving) reserved.push(EXCL);
  const tag = markTag();
  if (tag) reserved.push(tag.rect);
  const list = [];
  for (const n of st.nodes) {
    const p = proj(n.cx, n.cy, n.cz);
    Object.assign(n, p);
    const px = (n.hW * F) / p.d;
    if (p.d < 4 || px < MINPX || n.a < 0.05 || (n === st.pulled && st.k > 0)) continue;
    list.push({ n, px, was: st.shown.has(n.id) });
  }
  list.sort((a, b) => (b.n === st.mark) - (a.n === st.mark) || b.was - a.was || b.px - a.px || (a.n.id < b.n.id ? -1 : 1));
  const labels = [];
  st.rects = new Map();
  for (const it of list) {
    const lab = labelSpec(it.n, it.px, st.subMin);
    const r = rectAt(lab, it.n.sx, it.n.sy);
    r.d = it.n.d;
    if (!inBounds(r) || hits(r, reserved.filter((q) => !behind(r, q)), it.n === st.mark)) continue;
    reserved.push(r);
    labels.push(lab);
    st.rects.set(it.n.id, r);
  }
  st.nodes.forEach((n) => { n.li = -1; });
  labels.sort((a, b) => b.n.d - a.n.d); // drawn back to front, so a near name covers a far one
  setNames(labels, st.pulled);
  const now = performance.now(), first = st.shown.size === 0 && !live;
  for (const l of labels) {
    if (l.n.li < 0) continue;
    if (!first && !RM && !FRAME && !st.shown.has(l.n.id)) { st.fadeIn.set(l.n.id, now); nameGain(l.n.li, 0); } // a name arriving
    else { st.fadeIn.delete(l.n.id); nameGain(l.n.li, l.n.a); }
  }
  st.shown = new Set(labels.map((l) => l.n.id));
  U.uLive.value = live ? 1 : 0;
  st.staged = { depth: st.depth, t: performance.now(), live };
  let svg = "", html = "";
  for (const f of frames) {
    svg += `<rect x="${fx(f.box.x0)}" y="${fx(f.box.y0)}" width="${fx(f.box.x1 - f.box.x0)}" height="${fx(f.box.y1 - f.box.y0)}" fill="none" stroke="rgba(226,231,238,.5)" stroke-dasharray="2 6"/>`;
    html += `<div class="gap" style="left:${fx(f.cx)}px;top:${fx(f.y)}px">${esc(f.text)}</div>`;
  }
  if (tag) {
    const lx = tag.x > tag.p.sx ? tag.x - 6 : tag.x + tag.w + 6, dir = Math.sign(lx - tag.p.sx);
    svg += `<path d="M${fx(lx)} ${fx(tag.p.sy - 2)}H${fx(tag.p.sx + dir * 9)}" stroke="rgba(246,222,170,.85)" stroke-width="1.2"/>`;
    html += `<div class="tag" style="left:${fx(tag.x)}px;top:${fx(tag.y)}px">${esc(st.tag)}</div>`;
  }
  $("#ov").innerHTML = svg;
  $("#tags").innerHTML = html;
}
function markTag() {
  const m = st.mark;
  if (!m || st.k > 0 || st.depth > 0.2 || st.turn) return null;
  const p = proj(m.cx, m.cy, m.cz);
  if (p.d < 4) return null;
  const w = st.tag.length * 7.4 + 8;
  const x = clamp(p.sx > vw * (PHONE ? 0.5 : 0.62) ? p.sx - 24 - w : p.sx + 24, 6, vw - w - 6);
  return { p, x, w, y: p.sy - 11, rect: { x0: x - 4, x1: x + w + 4, y0: p.sy - 13, y1: p.sy + 11, tag: true } };
}

// ---------- the chapter line ----------
// Every light as a bar at the chapter that last mentioned it; unwritten chapters a hatched block. It ends at
// the reader's chapter because nothing past it is known. A bracket shows the chapters in focus; tap to go there.
let stripGeom = null;
function strip() {
  const R = st.view.pos;
  const W = Math.min(900, vw - 28), H = 84, x0 = 8, x1 = W - 8, base = 52;
  const X = (c) => x0 + (R > 1 ? (c - 1) / (R - 1) : 1) * (x1 - x0);
  stripGeom = { W, x0, x1, R };
  const stepW = (x1 - x0) / Math.max(1, R - 1), bw = clamp(stepW * 0.72, 1, 3.2);
  let s = `<defs><pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="7" stroke="rgba(226,231,238,.32)" stroke-width="1.2"/></pattern></defs>`;
  s += `<rect x="0" y="0" width="${W}" height="${H}" fill="transparent"/>`;
  s += `<line x1="${x0}" y1="${base}" x2="${x1}" y2="${base}" stroke="rgba(236,228,210,.42)"/>`;
  for (const [a, b] of runsOf(st.view.missing)) {
    const xa = X(a) - stepW / 2, xb = X(b) + stepW / 2, txt = `${span(a, b)} not written yet`, tw = txt.length * 7 + 16;
    const box = `x="${fx(xa)}" y="${base - 10}" width="${fx(Math.max(2, xb - xa))}" height="20"`;
    s += `<rect ${box} class="blk" fill="#1b1f25"/><rect ${box} fill="url(#hatch)" stroke="rgba(226,231,238,.36)"/>`;
    if (xb - xa > tw + 8) s += `<rect x="${fx((xa + xb) / 2 - tw / 2)}" y="${base - 9}" width="${fx(tw)}" height="18" class="blk" fill="#1b1f25"/><text x="${fx((xa + xb) / 2)}" y="${base + 5}" text-anchor="middle">${txt}</text>`;
  }
  const cnt = new Map(), age = new Map();
  for (const n of st.nodes) { const c = n.e.lastSeen; cnt.set(c, (cnt.get(c) ?? 0) + 1); age.set(c, n.age); }
  for (const [c, k] of cnt) {
    const h = Math.min(30, 2 + 3.3 * Math.pow(k, 0.8)), a = age.get(c);
    s += `<rect x="${fx(X(c) - bw / 2)}" y="${fx(base - h)}" width="${fx(bw)}" height="${fx(h)}" fill="rgb(${Math.round(lerp(255, 160, a))},${Math.round(lerp(196, 182, a))},${Math.round(lerp(120, 205, a))})" opacity="${(0.95 - 0.45 * a).toFixed(2)}"/>`;
  }
  s += `<circle cx="${fx(X(R))}" cy="${base}" r="4.6" fill="#ffd08a" stroke="#ffd08a" stroke-width="1.2"/>`;
  s += `<text x="${x0}" y="${base + 24}">chapter 1</text><text x="${x1}" y="${base + 24}" text-anchor="end">${PHONE ? `${R}, your place` : `chapter ${R}, your place`}</text>`;
  s += `<g id="look"></g>`;
  $("#strip").innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Chapter line: lights by the chapter that last mentioned them. Tap a chapter to travel there.">${s}</svg>`;
  st.look = null;
  lookMark();
}
// The bracket and words that say where in the book the camera is looking. Redrawn only when that changes.
function lookMark() {
  if (!stripGeom || !st.view) return;
  const c = chapterAt(st.depth);
  const key = `${c}|${st.depth < 0.05}`;
  if (key === st.look) return;
  st.look = key;
  const { W, x0, x1, R } = stripGeom;
  const X = (ch) => x0 + (R > 1 ? (ch - 1) / (R - 1) : 1) * (x1 - x0);
  const back = R - c, near = st.depth < 0.05;
  const txt = near ? (PHONE ? "Near: just mentioned. Drag up to go back." : "Near: just mentioned. Drag, scroll or press the up arrow to go back.")
    : `Looking back to chapter ${c}, ${back} chapter${back === 1 ? "" : "s"} ago`;
  const tw = txt.length * 7;
  $("#look").innerHTML = `<line x1="${fx(X(c))}" y1="18" x2="${fx(X(c))}" y2="${52 + 9}" stroke="#ffd08a" stroke-width="1.5"/><text class="lk" x="${fx(clamp(X(c), x0 + tw / 2, W - x0 - tw / 2))}" y="13" text-anchor="middle">${txt}</text>`;
  $("#where").textContent = near ? "" : `Looking at chapter ${c}`;
}

// ---------- the entry ----------
const TYPE_ONE = { character: "Character", group: "Group", place: "Place", item: "Item", concept: "Concept", event: "Event" };
const SLOTS = [["status", "Status"], ["role", "Role"], ["location", "Location"], ["affiliation", "Affiliation"], ["sequence", "Sequence"]];
function entryHTML(n) {
  const e = n.e, view = st.view;
  const rich = (t) => renderRefs(t, view, (x, label) => `<a class="ref" href="#/e/${esc(x.id)}">${esc(label ?? x.name)}</a>`, esc);
  const { pieces, uncovered, through } = synopsisFor(e);
  const ago = view.pos - e.lastSeen;
  const unwritten = view.missing.filter((c) => c > e.lastSeen);
  const when = `${TYPE_ONE[e.type] ?? esc(e.type)}. Last mentioned in chapter ${e.lastSeen}${ago ? `, ${ago} chapter${ago === 1 ? "" : "s"} before your place` : ", your chapter"}.${unwritten.length ? ` Chapters ${rangeText(unwritten)} are not in the wiki yet.` : ""}`;
  const slots = SLOTS.filter(([k]) => e.slots.has(k)).slice(0, 3).map(([k, l]) => `<p class="slot"><b>${l}</b> ${rich(e.slots.get(k).text)}</p>`).join("");
  const story = pieces.map((p) => `<h3>${p.from === p.to ? `Chapter ${p.from}` : `Chapters ${p.from}–${p.to}`}</h3><p>${rich(p.text)}</p>`).join("");
  const since = uncovered.slice(0, 6).map((f) => `<p>${rich(f.text)}</p>`).join("");
  return `<div class="bar"><button id="back" type="button">Put it back</button></div><h1>${esc(e.name)}</h1><div class="body"><p class="when">${when}</p>${slots}${story ? `<h2>The story so far</h2>${story}` : ""}${since ? `<h3>${through ? `Since chapter ${through}` : "What the wiki holds"}</h3>${since}` : ""}</div>`;
}
// The name leaves the light and becomes the title: the title starts where the name hung, at its size.
function nameFlight(n, dir, dur) {
  const h1 = $("#entry h1");
  if (!h1 || RM || dur === 0) return;
  const r = h1.getBoundingClientRect();
  const fs = parseFloat(getComputedStyle(h1).fontSize);
  const p = proj(n.x, n.y, n.z);
  const px = clamp((n.hW * F) / Math.max(p.d, 0.1), 9, 60);
  const sx = p.sx, sy = p.sy + GAP(px);
  const from = `translate(${fx(sx - (r.left + r.width / 2))}px, ${fx(sy - r.top)}px) scale(${(px / fs).toFixed(3)})`;
  const kf = [{ transform: from, opacity: 0.55 }, { transform: "none", opacity: 1 }];
  h1.style.transformOrigin = "50% 0";
  h1.animate(dir > 0 ? kf : kf.slice().reverse(), { duration: dur, easing: dir > 0 ? "cubic-bezier(.33,1,.68,1)" : "cubic-bezier(.65,0,.35,1)", fill: "both" });
}

function reach(n, instant = false) {
  if (!n || st.turn) return;
  if (st.pulled && st.pulled !== n) { putBack(true); }
  st.pulled = n; st.mark = null;
  st.off = PHONE ? { x: 0, y: -0.24 * vh } : { x: 0.21 * vw, y: 0.03 * vh };
  setCam(st.depth, st.off.x, st.off.y);
  st.arr = unproj(ANCHOR.x, ANCHOR.y, 4.4);
  setCam(st.depth, 0, 0);
  const el = $("#entry");
  el.innerHTML = entryHTML(n);
  el.hidden = false;
  el.scrollTop = 0;
  document.body.classList.add("open");
  $("#back").onclick = () => putBack();
  nameGain(n.li, 0);
  const dur = instant || RM ? 0 : 950;
  st.reach = { t0: performance.now(), dur, from: st.k, to: 1 };
  nameFlight(n, 1, dur);
  el.querySelector(".body").animate?.([{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "none" }], { duration: dur ? 520 : 0, delay: dur ? 420 : 0, easing: "cubic-bezier(.2,.7,.1,1)", fill: "both" });
  if (location.hash !== `#/e/${n.id}`) history.replaceState(null, "", `#/e/${n.id}`);
  st.dirty = true;
}
function putBack(instant = false) {
  const n = st.pulled;
  if (!n) return;
  const dur = instant || RM ? 0 : 700;
  const el = $("#entry");
  el.querySelector(".body")?.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: dur ? 180 : 0, fill: "both" });
  nameFlight(n, -1, dur);
  st.reach = { t0: performance.now(), dur, from: st.k, to: 0 };
  st.leaving = true;
  document.body.classList.remove("open");
  if (dur) stage(false); // the other names come back while the light returns
  if (location.hash.startsWith("#/e/")) history.replaceState(null, "", "#/");
  st.dirty = true;
}
function reachDone() {
  if (st.reach.to === 0) {
    const n = st.pulled;
    st.pulled = null;
    pose(0);
    if (n) writeLight(n);
    $("#entry").hidden = true;
    $("#entry").innerHTML = "";
    document.body.classList.remove("open");
    st.leaving = false;
    st.staged.depth = -99; // restage: the name returns to its light
  } else {
    stage(false);
  }
  st.reach = null;
}

// ---------- travel ----------
function flyTo(depth, dur, then) {
  const to = clamp(depth, 0, st.maxDepth);
  if (RM || dur === 0) { st.depth = to; st.vel = 0; st.fly = null; st.dirty = true; then?.(); return; }
  st.fly = { t0: performance.now(), dur, from: st.depth, to, then };
  st.vel = 0;
}
const depthFor = (n) => clamp(n.Z - 5.4, 0, st.maxDepth);
function find(id, instant) {
  const n = st.byId.get(id);
  if (!n) { note(`That page is not part of what you have read by chapter ${st.pos}.`); return; }
  if (st.pulled === n) return;
  if (st.pulled) putBack(true);
  if (instant || RM) { st.depth = depthFor(n); setCam(st.depth, 0, 0); stage(false); reach(n, true); return; }
  flyTo(depthFor(n), 1100, () => { stage(false); reach(n); });
}
function note(t) {
  const el = $("#note");
  el.textContent = t;
  el.hidden = !t;
}

// ---------- turning the chapter ----------
async function turnTo(n, { dur = 1800, save = true } = {}) {
  if (st.turn) return;
  if (st.pulled) putBack(true);
  if (save) { position.set(SID, n); }
  const view = await wiki.at(n); // the reader's own chapter, or an earlier one
  const next = nodesOf(view);
  place(next.nodes, [HEAD], st.subMin);
  const old = st.byId;
  const union = [];
  for (const m of next.nodes) {
    const o = old.get(m.id);
    m.from = o ? { x: o.cx, y: o.cy, z: o.cz, a: o.a } : { x: m.x, y: m.y, z: m.z, a: 0 };
    m.to = { x: m.x, y: m.y, z: m.z, a: 1 };
    m.a = m.from.a;
    union.push(m);
  }
  for (const o of old.values()) {
    if (next.nodes.some((m) => m.id === o.id)) continue;
    o.from = { x: o.cx, y: o.cy, z: o.cz, a: o.a }; o.to = { ...o.from, a: 0 };
    union.push(o);
  }
  const fromPos = st.view?.pos ?? 0;
  st.view = view; st.sc = next.sc; st.pos = n;
  useNodes(union);
  for (const m of union) { m.x = m.from.x; m.y = m.from.y; m.z = m.from.z; m.cx = m.x; m.cy = m.y; m.cz = m.z; m.a = m.from.a; writeLight(m); }
  st.mark = null;
  const d0 = st.depth;
  st.turn = { t0: performance.now(), dur: RM ? 0 : dur, fromPos, toPos: n, d0, keep: next.nodes };
  header();
  stage(true);
  st.dirty = true;
}
function turnStep(t) {
  const e = ease(t);
  for (const m of st.nodes) {
    m.cx = lerp(m.from.x, m.to.x, e); m.cy = lerp(m.from.y, m.to.y, e); m.cz = lerp(m.from.z, m.to.z, e);
    m.a = lerp(m.from.a, m.to.a, clamp(m.to.a > m.from.a ? (t - 0.35) / 0.65 : t / 0.6, 0, 1));
    writeLight(m);
    if (m.li >= 0) nameGain(m.li, m.a);
  }
  st.depth = lerp(st.turn.d0, 0, e);
  const shownPos = st.turn.fromPos ? Math.round(lerp(st.turn.fromPos, st.turn.toPos, e)) : st.turn.toPos;
  $("#chap").textContent = `Chapter ${shownPos}`;
}
function turnDone() {
  const keep = st.turn.keep;
  st.turn = null;
  for (const m of keep) { m.a = 1; m.x = m.to.x; m.y = m.to.y; m.z = m.to.z; delete m.from; delete m.to; }
  st.depth = 0;
  useNodes(keep);
  setCam(0, 0, 0);
  stage(false);
  strip();
  header();
}

// ---------- header, chapter control, find ----------
function header() {
  const n = (st.turn?.keep ?? st.nodes).length, R = st.pos;
  $("#chap").textContent = R == null ? "Set your chapter" : `Chapter ${R}`;
  let p = "";
  if (R != null && st.view) {
    const inGap = st.view.missing.includes(R);
    const run = inGap ? runsOf(st.view.missing).find(([a, b]) => a <= R && R <= b) : null;
    p = n ? (PHONE ? `${n} things you have met. The longer since the book last mentioned one, the deeper it hangs.`
      : `Everything you have met: ${n} lights. The longer since the book last mentioned one, the deeper in the fog it hangs.`)
      : "Nothing is in the wiki yet at your chapter, so the fog is empty.";
    if (run) p += ` Chapters ${span(run[0], run[1])} are not in the wiki yet, so the nearest lights are from before them.`;
  } else p = "The fog holds only what you have read. Set the last chapter you finished.";
  $("#lede").textContent = p;
  const hb = $("#head").getBoundingClientRect();
  if (hb.height) HEAD.y1 = Math.max(HEAD.y1, Math.ceil(hb.bottom + 6)); // names and labels keep clear of the header
}
function openChapter(open) {
  const el = $("#chapter");
  el.hidden = !open;
  $("#chap").setAttribute("aria-expanded", String(open));
  if (open) {
    const v = st.pos ?? 1;
    $("#cnum").value = v; $("#crange").value = v;
    $("#cnum").focus({ preventScroll: true });
  }
}
function openFind(open) {
  const el = $("#find");
  el.hidden = !open;
  if (open) { $("#q").value = ""; results(""); $("#q").focus({ preventScroll: true }); }
}
function results(q) {
  const t = q.trim().toLowerCase();
  const all = st.nodes.filter((n) => n.a > 0.5);
  let hit;
  if (!t) hit = all.slice().sort((a, b) => b.w - a.w).slice(0, 8);
  else {
    hit = all.map((n) => {
      const names = [n.e.name, ...(n.e.aliases ?? []).filter((a) => a && typeof a === "object" && (a.chapter ?? 0) <= st.pos).map((a) => a.name)];
      let s = -1;
      for (const nm of names) { const l = nm.toLowerCase(); const i = l.indexOf(t); if (i >= 0) s = Math.max(s, (i === 0 ? 2 : l.includes(" " + t) ? 1 : 0) + (nm === n.e.name ? 0.5 : 0)); }
      return { n, s };
    }).filter((x) => x.s >= 0).sort((a, b) => b.s - a.s || b.n.w - a.n.w).slice(0, 8).map((x) => x.n);
  }
  $("#res").innerHTML = hit.map((n) => `<li><button type="button" data-id="${esc(n.id)}"><span>${esc(n.e.name)}</span><i>${n.e.lastSeen === st.pos ? "this chapter" : `last in ch ${n.e.lastSeen}`}</i></button></li>`).join("")
    || `<li class="none">No name you have met matches.</li>`;
}

// ---------- input ----------
function pick(x, y) {
  let best = null, bd = Infinity;
  for (const n of st.nodes) {
    if (n.a < 0.5) continue;
    const r = st.rects.get(n.id);
    if (r && x >= r.x0 && x <= r.x1 && y >= r.y0 - 8 && y <= r.y1) { const d = Math.hypot(x - n.sx, y - n.sy) * 0.5; if (d < bd) { bd = d; best = n; } continue; }
    const p = proj(n.cx, n.cy, n.cz);
    if (p.d < 4) continue;
    const d = Math.hypot(x - p.sx, y - p.sy);
    if (d < 26 && d < bd) { bd = d; best = n; }
  }
  return best;
}
function bindInput() {
  const cv = $("#fog");
  let drag = null;
  cv.addEventListener("pointerdown", (e) => {
    if (st.turn) return;
    drag = { x: e.clientX, y: e.clientY, t: performance.now(), d0: st.depth, last: e.clientY, lt: performance.now(), moved: false };
    try { cv.setPointerCapture(e.pointerId); } catch { /* synthetic pointer: no capture */ }
    st.fly = null; st.vel = 0;
  });
  cv.addEventListener("pointermove", (e) => {
    if (!drag || st.pulled) return;
    const dy = drag.y - e.clientY;
    if (Math.abs(dy) > 6 || Math.abs(e.clientX - drag.x) > 6) drag.moved = true;
    if (!drag.moved) return;
    const now = performance.now(), k = 6.5 / vh;
    st.depth = clamp(drag.d0 + dy * k * (st.maxDepth / 10 + 0.6), 0, st.maxDepth);
    const v = ((drag.last - e.clientY) * k * (st.maxDepth / 10 + 0.6)) / Math.max(1, now - drag.lt) * 1000;
    st.vel = lerp(st.vel, v, 0.35);
    drag.last = e.clientY; drag.lt = now;
    st.dirty = true;
  });
  cv.addEventListener("pointerup", (e) => {
    if (!drag) return;
    const tap = !drag.moved && performance.now() - drag.t < 500;
    drag = null;
    if (!tap) return;
    if (st.pulled) { putBack(); return; }
    const n = pick(e.clientX, e.clientY);
    if (n) reach(n);
  });
  addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse" || RM || FRAME) return;
    st.swayT = { x: (e.clientX / vw - 0.5) * 0.45, y: -(e.clientY / vh - 0.5) * 0.28 };
  });
  addEventListener("wheel", (e) => {
    if (st.pulled || st.turn || e.target.closest("#entry, #find, #chapter")) return;
    e.preventDefault();
    st.fly = null;
    st.vel += clamp(e.deltaY, -120, 120) * 0.008 * (st.maxDepth / 10 + 0.6);
  }, { passive: false });
  addEventListener("keydown", (e) => {
    if (e.target.closest?.("input")) { if (e.key === "Escape") { openFind(false); openChapter(false); } return; }
    if (e.key === "Escape") { if (st.pulled) putBack(); openFind(false); openChapter(false); }
    else if (e.key === "/") { e.preventDefault(); openFind(true); }
    else if (!st.pulled && (e.key === "ArrowUp" || e.key === "ArrowDown")) { e.preventDefault(); st.fly = null; st.vel += (e.key === "ArrowUp" ? 1 : -1) * 2.2 * (st.maxDepth / 10 + 0.6); }
  });
  const sv = $("#strip");
  const stripGo = (e) => {
    if (!stripGeom || st.pulled || st.turn) return;
    const r = sv.getBoundingClientRect();
    const { x0, x1, R } = stripGeom;
    let c = Math.round(1 + ((e.clientX - r.left - x0) / (x1 - x0)) * (R - 1));
    c = clamp(c, 1, R);
    let best = R, bd = Infinity;
    for (const ch of st.view.byChapter.keys()) if (Math.abs(ch - c) < bd) { bd = Math.abs(ch - c); best = ch; }
    flyTo(depthOfChapter(best), 900);
  };
  sv.addEventListener("pointerdown", stripGo);
  $("#chap").onclick = () => openChapter($("#chapter").hidden);
  $("#findb").onclick = () => openFind($("#find").hidden);
  $("#q").oninput = (e) => results(e.target.value);
  $("#q").onkeydown = (e) => { if (e.key === "Enter") { const b = $("#res button"); if (b) b.click(); } };
  $("#res").onclick = (e) => { const b = e.target.closest("button[data-id]"); if (!b) return; openFind(false); location.hash = `#/e/${b.dataset.id}`; };
  const total = st.m.last_chapter ?? 9999;
  $("#crange").max = total; $("#cnum").max = total;
  $("#ctotal").textContent = `of ${total}`;
  $("#crange").oninput = (e) => { $("#cnum").value = e.target.value; };
  $("#cminus").onclick = () => { $("#cnum").value = Math.max(1, Number($("#cnum").value) - 1); $("#crange").value = $("#cnum").value; };
  $("#cplus").onclick = () => { $("#cnum").value = Math.min(total, Number($("#cnum").value) + 1); $("#crange").value = $("#cnum").value; };
  $("#chapter").onsubmit = (e) => {
    e.preventDefault();
    const v = clamp(Math.round(Number($("#cnum").value)), 1, total);
    if (!Number.isFinite(v)) return;
    openChapter(false);
    if (v !== st.pos) turnTo(v);
  };
  addEventListener("hashchange", route);
}
function route() {
  const m = location.hash.match(/^#\/e\/([^/?#]+)/);
  if (m) { const id = decodeURIComponent(m[1]); if (st.pulled?.id !== id) find(id, false); }
  else if (st.pulled) putBack();
}

// ---------- the frame loop ----------
let lastT = performance.now();
function tick(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  if (!FRAME) U.uTime.value = now / 1000;
  let moving = false;
  if (st.turn) {
    const t = st.turn.dur ? clamp((now - st.turn.t0) / st.turn.dur, 0, 1) : 1;
    turnStep(t);
    moving = true;
    if (t >= 1) turnDone();
  }
  if (st.fly) {
    const t = clamp((now - st.fly.t0) / st.fly.dur, 0, 1);
    st.depth = lerp(st.fly.from, st.fly.to, ease(t));
    moving = true;
    if (t >= 1) { const then = st.fly.then; st.fly = null; then?.(); }
  } else if (Math.abs(st.vel) > 0.02 && !st.pulled) {
    st.depth = clamp(st.depth + st.vel * dt, 0, st.maxDepth);
    st.vel *= Math.exp(-dt * 4.2);
    if (st.depth === 0 || st.depth === st.maxDepth) st.vel = 0;
    moving = true;
  }
  if (st.swayT && !st.pulled) {
    const kx = 1 - Math.exp(-dt * 2.5);
    sway.x += (st.swayT.x - sway.x) * kx; sway.y += (st.swayT.y - sway.y) * kx;
  }
  if (st.reach) {
    const r = st.reach, t = r.dur ? clamp((now - r.t0) / r.dur, 0, 1) : 1;
    pose(lerp(r.from, r.to, r.to > r.from ? easeOut(t) : ease(t)));
    moving = true;
    if (t >= 1) reachDone();
  } else pose(st.k);
  if (!st.turn) {
    const far = Math.abs(st.depth - st.staged.depth) > (PHONE ? 1.2 : 0.9);
    if (moving && far && now - st.staged.t > 220) stage(true);
    else if (!moving && (st.staged.live || st.staged.depth !== st.depth)) stage(false);
  }
  for (const [id, t0] of st.fadeIn) {
    const n = st.byId.get(id), g = clamp((now - t0) / 200, 0, 1);
    if (!n || n.li < 0) { st.fadeIn.delete(id); continue; }
    nameGain(n.li, n.a * g);
    if (g >= 1) st.fadeIn.delete(id);
  }
  if (st.view) lookMark();
  draw();
  if (!FRAME) requestAnimationFrame(tick);
}

// ---------- start ----------
const done = () => requestAnimationFrame(() => { document.documentElement.dataset.cwReady = "1"; });
async function main() {
  const m = await wiki.open(SID);
  st.m = m;
  $("#book").textContent = m.title;
  const pos = position.get(SID);
  await Promise.all(['400 24px "Libre Caslon Text"', '500 12px "Libre Caslon Text"', 'italic 400 14px "Libre Caslon Text"', '400 16px "Newsreader"', 'italic 400 16px "Newsreader"'].map((f) => document.fonts.load(f))).catch(() => {});
  bindInput();
  setCam(0, 0, 0);
  U.uPocket.value.set(POCKET.x * DPR, (vh - POCKET.y) * DPR, POCKET.rx * DPR, POCKET.ry * DPR);
  if (pos == null) {
    // No chapter yet: the fog is empty and the first thing on screen is the question.
    useNodes([]);
    header();
    openChapter(true);
    draw(); sync();
    requestAnimationFrame(tick);
    return;
  }
  const then = Math.min(60, Math.max(1, Math.round(pos * 0.22)));
  const startAt = (PLAY === "turn" || FRAME === 4) && then < pos ? then : pos;
  st.pos = startAt;
  st.view = await wiki.at(startAt);
  const set = nodesOf(st.view);
  st.sc = set.sc;
  header();
  setCam(0, 0, 0);
  place(set.nodes, [HEAD, ...gapFrames().map((f) => f.label)], st.subMin); // names keep clear of the "not in the wiki yet" labels
  useNodes(set.nodes);
  // The far light the demos reach for: the weightiest thing not mentioned for a long while.
  const now = st.view, maxBack = Math.max(0, ...st.nodes.map((n) => n.back));
  const P = st.nodes.filter((n) => n.back >= Math.max(8, 0.3 * maxBack)).sort((a, b) => b.w - a.w || (a.id < b.id ? -1 : 1))[0] ?? null;
  header();
  if (FRAME === 4 && startAt !== pos) {
    st.mark = null;
    $("#lede").textContent = `${PHONE ? "" : "The same fog "}${pos - startAt} chapters before your place: ${st.nodes.length} lights then, and different ones near.`;
  } else if (!FRAME && !PLAY) { st.mark = P; st.tag = PHONE ? "Tap a light to bring it near" : "Click any light and it comes to you"; }
  else if (FRAME === 1) { st.mark = P; st.tag = PHONE ? "Tap a light to bring it near" : "Click any light and it comes to you"; }
  if (FRAME === 2) st.depth = clamp(st.sc.runs[0] ? ZN * znOf(st.sc.runs[0].mid) - 3.9 : st.maxDepth * 0.6, 0, st.maxDepth);
  setCam(st.depth, 0, 0);
  stage(false);
  strip();
  const hm = location.hash.match(/^#\/e\/([^/?#]+)/);
  if (FRAME === 3 && P) { st.depth = 0; reach(P, true); pose(1); stage(false); }
  else if (hm && !FRAME && !PLAY) find(decodeURIComponent(hm[1]), true);
  if (st.reach) { pose(1); reachDone(); }
  lookMark();
  draw(); sync();
  if (qs.has("debug")) window.__fog = { lights: st.nodes.length, names: st.shown.size, frame: FRAME, play: PLAY, state: () => ({ k: st.k, reach: !!st.reach, depth: st.depth, staged: st.staged }) };
  if (!FRAME) requestAnimationFrame(tick);
  if (PLAY) {
    // A named transition from load with no input, for the motion strips.
    const go = () => {
      if (PLAY === "turn" && startAt !== pos) turnTo(pos, { dur: 1900, save: false });
      else if (PLAY === "reach" && P) reach(P);
      else if (PLAY === "back" && P) { reach(P, true); setTimeout(() => putBack(), 250); }
      else if (PLAY === "fly") flyTo(st.maxDepth * 0.62, 2200);
    };
    requestAnimationFrame(() => requestAnimationFrame(go));
  }
}

main().catch((e) => { console.error(e); note("Something went wrong drawing the fog."); }).finally(done);
