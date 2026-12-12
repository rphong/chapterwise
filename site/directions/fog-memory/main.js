// Fog of Memory, round 3: the act of reaching for a name you have half forgotten.
// Everything you have met is a light in gray fog; its depth is how long ago the book last mentioned it.
// At rest one light is in focus with its name, its one-line identification and its date; a few others carry
// names; every other light is only a point. Tap to focus, tap again (or pick from Find) and the name stays
// under the eye while its light comes to it. All data comes through core/wiki.js.
import { Wiki, position } from "../../core/wiki.js";
import { renderRefs, rangeText, synopsisFor, refIds } from "../../core/gate.js";
import { vw, vh, PHONE, S, SH, ZN, XC, YC, BREAK, rnd, clamp, lerp, znOf, runsOf, nodesOf, place } from "./field.js";
import { TRAIL, MAXTIES, U, sway, setCam, proj, unproj, initLights, initSheets, initTies, setTie, tiesDone, tieMask, setHalo, setCore, draw, sync, glOK, onGLFail } from "./gfx.js";

const qs = new URLSearchParams(location.search);
const SID = qs.get("series") || position.series() || "lotm";
const FRAME = [1, 2, 3, 4].includes(Number(qs.get("frame"))) ? Number(qs.get("frame")) : 0;
const PLAY = FRAME ? null : qs.get("play");
// ?motion=reduce takes the same path as the reader's prefers-reduced-motion setting.
const RM = matchMedia("(prefers-reduced-motion: reduce)").matches || qs.get("motion") === "reduce";
const $ = (s) => document.querySelector(s);
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
const fx = (n) => n.toFixed(1);
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const span = (a, b) => (a === b ? `${a}` : `${a}–${b}`);
let wiki = new Wiki("../../data");

const st = {
  m: null, pos: null, view: null, sc: null, nodes: [], byId: new Map(),
  depth: 0, vel: 0, maxDepth: 0, fly: null,
  focus: null, pulled: null, k: 0, reach: null, off: { x: 0, y: 0 }, arr: null, turn: null,
  labels: new Map(), shown: [], staged: { depth: -99, t: 0 }, swayT: null,
  ties: [], tieOf: new Map(), tiesDirty: true, tieHide: false, via: null, card: null, form: null,
};
const RAIL_H = 84;
const LABELS = PHONE ? 5 : 10; // names besides the focus
const headBottom = () => Math.ceil($("#head").getBoundingClientRect().bottom);
const safe = () => ({ x0: 6, y0: headBottom() + 6, x1: vw - 6, y1: vh - RAIL_H - 10 });
const overlap = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

// ---------- the view's own words ----------
const plain = (t) => renderRefs(t, st.view, (x, label) => esc(label ?? x.name), esc);
const rich = (t) => renderRefs(t, st.view, (x, label) => `<a class="ref" href="#/e/${esc(x.id)}">${esc(label ?? x.name)}</a>`, esc);
// What a reader most needs about a thing in one line: its latest status, role or location, else its latest fact.
function brief(e) {
  for (const k of ["status", "role", "location", "affiliation", "sequence"]) if (e.slots.has(k)) return e.slots.get(k).text;
  const f = e.facts[e.facts.length - 1] ?? e.mentions[e.mentions.length - 1];
  return f ? f.text : "";
}
const TYPE_ONE = { character: "Character", group: "Group", place: "Place", item: "Item", concept: "Concept", event: "Event" };
const lastLine = (e) => (e.lastSeen === st.view.pos ? `Last mentioned in chapter ${e.lastSeen}, your latest` : `Last mentioned in chapter ${e.lastSeen}`);

// ---------- depth and chapters ----------
const backOfZ = (z) => 6 * (Math.exp((z / ZN - 1) / 0.62) - 1);
function chapterAt(depth) {
  const want = backOfZ(depth + ZN);
  let best = null, bd = Infinity;
  for (const ch of st.view.byChapter.keys()) {
    const d = Math.abs(st.sc.back[ch] - want);
    if (d < bd) { bd = d; best = ch; }
  }
  return best;
}
const depthOfChapter = (c) => clamp(ZN * znOf(st.sc.back[c] ?? 0) - ZN, 0, st.maxDepth);
const depthFor = (n) => clamp(n.Z - 5.4, 0, st.maxDepth);

// ---------- lights ----------
function prep(n) {
  n.haloR = 1.0 * SH; // size means distance only: every light is the same size at the same depth
  n.haloPk = (0.16 + 0.3 * Math.min(1, n.wn)) * (1 - 0.75 * n.age); // weight shows as brightness
  n.coreR = 0.034 * Math.sqrt(S);
  n.a = n.a ?? 1;
  n.cx = n.x; n.cy = n.y; n.cz = n.z;
}
function writeLight(n) {
  if (n.i == null) return;
  const lit = n === st.pulled || n === st.focus ? 1 : 0; // the light in focus is clear of the fog
  const k = n === st.pulled ? st.k : 0;
  setHalo(n.i, n.cx, n.cy, n.cz, lerp(n.haloR * (lit ? 1.25 : 1), 2.0 * SH, k), lerp(n.haloPk * (lit ? 1.7 : 1), 0.6, k) * n.a, lerp(n.age, 0, k), lit);
  setCore(n.i, n.cx, n.cy, n.cz, lerp(n.coreR * (lit ? 1.3 : 1), 0.062, k), (lit ? 1.5 : 1) * n.a, lerp(n.age, 0, k), lit);
}
function useNodes(nodes) {
  st.nodes = nodes;
  st.byId = new Map(nodes.map((n) => [n.id, n]));
  initLights(nodes.length);
  nodes.forEach((n, i) => { n.i = i; prep(n); writeLight(n); });
  for (let j = 0; j < TRAIL; j++) setHalo(nodes.length + j, 0, 0, -9, 0.1, 0, 0, 1);
  st.maxDepth = Math.max(0, Math.max(0, ...nodes.map((n) => n.Z)) - ZN + 0.6);
  initSheets(PHONE ? 22 : 30, Math.max(14, st.maxDepth + ZN + 4), XC, YC);
  for (const [id, el] of st.labels) if (!st.byId.has(id)) { el.remove(); st.labels.delete(id); }
  st.shown = [];
  st.staged.depth = -99;
  bindTies();
}
function pose(k) {
  st.k = k;
  setCam(st.depth, st.off.x * k, st.off.y * k);
  U.uDim.value = 0.62 * k;
  U.uPocketAmt.value = k;
  const P = st.pulled;
  if (!P) return;
  if (k > 0) st.arr = unproj(st.anchor.x, st.anchor.y, 4.4);
  P.cx = lerp(P.x, st.arr?.x ?? P.x, k); P.cy = lerp(P.y, st.arr?.y ?? P.y, k); P.cz = lerp(P.z, st.arr?.z ?? P.z, k);
  writeLight(P);
  for (let j = 0; j < TRAIL; j++) {
    const t = j / (TRAIL - 1);
    if (j === 0) st.tiesDirty = true;
    setHalo(st.nodes.length + j, lerp(P.x, P.cx, t), lerp(P.y, P.cy, t), lerp(P.z, P.cz, t),
      (0.14 + 0.42 * t * t) * SH * (0.4 + 0.6 * k), (0.05 + 0.32 * Math.pow(t, 1.5)) * Math.min(1, k * 2.5) * (st.reach ? 1 : 0.45), 0.2 * (1 - t), 1);
  }
}

// ---------- ties: what the book has said joins two things ----------
// A fact about one thing that names another ties the two from that fact's chapter. Only facts in the
// reader's view, and only up to the bookmark, ever make a tie. Strength: how many facts make it. Age: the
// written chapters since the latest fact renewed it, on the same scale as a light's depth.
function tiesOf(view, upto) {
  const m = new Map();
  for (const f of view.facts.values()) {
    if (f.chapter > upto || !st.byId.has(f.about)) continue;
    for (const id of new Set(refIds(f.text))) {
      if (id === f.about || !st.byId.has(id)) continue;
      const [a, b] = f.about < id ? [f.about, id] : [id, f.about];
      const key = `${a}|${b}`;
      let t = m.get(key);
      if (!t) m.set(key, (t = { key, a, b, facts: [], first: f.chapter, last: f.chapter }));
      t.facts.push(f);
      if (f.chapter < t.first) t.first = f.chapter;
      if (f.chapter > t.last) t.last = f.chapter;
    }
  }
  return [...m.values()];
}
function tieLook(t, back, count) {
  t.rec = Math.exp(-back / 30); // renewed lately: bright; long ago: gone into the fog
  t.str = Math.min(1, Math.log(1 + count) / Math.log(8));
}
function bindTies() {
  const list = st.view ? tiesOf(st.view, st.pos) : [];
  for (const t of list) {
    t.na = st.byId.get(t.a); t.nb = st.byId.get(t.b);
    t.facts.sort((x, y) => y.chapter - x.chapter || y.order - x.order);
    tieLook(t, st.sc?.back[t.last] ?? 0, t.facts.length);
  }
  list.sort((x, y) => y.rec * (0.4 + 0.6 * y.str) - x.rec * (0.4 + 0.6 * x.str) || (x.key < y.key ? -1 : 1));
  st.ties = list.slice(0, MAXTIES);
  st.tieOf = new Map();
  for (const t of st.ties) for (const id of [t.a, t.b]) { if (!st.tieOf.has(id)) st.tieOf.set(id, []); st.tieOf.get(id).push(t); }
  // a thing tied to everything would hide every other constellation behind its own: its resting ties are dimmer
  for (const t of st.ties) t.hub = clamp(3 / Math.sqrt(Math.max((st.tieOf.get(t.a)?.length ?? 1), (st.tieOf.get(t.b)?.length ?? 1))), 0.22, 1);
  initTies(st.ties.length);
  st.tiesDirty = true;
}
const other = (t, n) => (t.na === n ? t.nb : t.na);
const tieBetween = (a, b) => (a && b ? (st.tieOf.get(a.id) ?? []).find((t) => other(t, a) === b) : null);
const isLit = (t) => !!st.focus && (t.na === st.focus || t.nb === st.focus) && !st.form;
function writeTies() {
  st.tiesDirty = false;
  const F = st.focus, open = !!st.pulled;
  st.ties.forEach((t, i) => {
    let a = t.na, b = t.nb;
    const lit = isLit(t);
    if (lit && b === F) [a, b] = [b, a]; // the bead runs out from the focus
    const vis = st.tieHide || t.hidden ? 0 : Math.min(a.a, b.a);
    const rest = (0.03 + 0.22 * t.rec * (0.35 + 0.65 * t.str)) * (t.hub ?? 1) * (F && !st.form ? 0.6 : 1) * (open ? 0.5 : 1);
    const inten = (lit ? 0.62 + 0.3 * t.rec + 0.2 * t.str : rest) * vis;
    setTie(i, a.cx, a.cy, a.cz, b.cx, b.cy, b.cz, inten, 1 - t.rec, lit ? 1 : 0, lit ? 1.4 + 1.4 * t.str : 0.7 + 0.6 * t.str);
  });
  tiesDone();
}
// The lit tie under a point (CSS px), if any.
function tieAt(x, y) {
  const F = st.focus;
  if (!F || st.pulled) return null;
  let best = null, bd = PHONE ? 16 : 10;
  for (const t of st.tieOf.get(F.id) ?? []) {
    const a = proj(t.na.cx, t.na.cy, t.na.cz), b = proj(t.nb.cx, t.nb.cy, t.nb.cz);
    if (a.d < 1.3 || b.d < 1.3) continue;
    const dx = b.sx - a.sx, dy = b.sy - a.sy, L2 = dx * dx + dy * dy || 1;
    const u = clamp(((x - a.sx) * dx + (y - a.sy) * dy) / L2, 0.08, 0.92);
    const d = Math.hypot(x - (a.sx + u * dx), y - (a.sy + u * dy));
    if (d < bd) { bd = d; best = t; }
  }
  return best;
}
// The facts behind a tie, newest first.
function tieCard(t, x, y, how) {
  const el = $("#tie");
  if (!t) { if (!how || st.card?.how === how) { el.hidden = true; st.card = null; } return; }
  if (st.card?.t !== t) {
    const A = st.focus && t.nb === st.focus ? t.nb : t.na, B = other(t, A);
    const more = t.facts.length - 3;
    el.innerHTML = `<b>${esc(A.e.name)} <span>and</span> ${esc(B.e.name)}</b>${t.facts.slice(0, 3).map((f) => `<p>${plain(f.text)} <i>ch ${f.chapter}</i></p>`).join("")}${more > 0 ? `<p class="mt">and ${more} earlier ${more === 1 ? "fact" : "facts"}, from chapter ${t.first}</p>` : ""}`;
  }
  st.card = { t, how };
  el.hidden = false;
  const w = el.offsetWidth, h = el.offsetHeight, sf = safe();
  el.style.transform = `translate(${fx(clamp(x + 14, sf.x0, sf.x1 - w))}px, ${fx(clamp(y + 14, sf.y0, Math.max(sf.y0, sf.y1 - h)))}px)`;
}

// ---------- names: one focus, a few labels, the rest points ----------
function labelEl(n) {
  let el = st.labels.get(n.id);
  if (!el) {
    el = document.createElement("button");
    el.type = "button";
    el.className = "lab off";
    el.dataset.id = n.id;
    el.innerHTML = `<span>${esc(n.e.name)}</span>`;
    $("#labels").append(el);
    st.labels.set(n.id, el);
  }
  return el;
}
function focusCard(n) {
  const el = $("#focus");
  if (!n) { el.hidden = true; el.dataset.id = ""; return; }
  if (el.dataset.id !== n.id) {
    el.dataset.id = n.id;
    const b = brief(n.e);
    const k = (st.tieOf.get(n.id) ?? []).length;
    const via = st.via && st.via.to === n ? st.via : null;
    const f = via?.t.facts[0];
    el.innerHTML = `<b class="nm">${esc(n.e.name)}</b>${f ? `<span class="via"><i>With ${esc(via.from.e.name)}:</i> ${plain(f.text)} <i>ch ${f.chapter}</i></span>` : b ? `<span class="br">${plain(b)}</span>` : ""}<span class="mt">${TYPE_ONE[n.e.type] ?? esc(n.e.type)}. ${lastLine(n.e)}.${k ? ` Tied to ${k}.` : ""}</span><span class="open">Open</span>`;
  }
  el.hidden = false;
}
const dHaze = (d) => 1 - Math.exp(-0.075 * Math.max(0, d - 4.5));
// Where a name sits beside its light: right of it when there is room, else left.
function slot(n, w, h, p, sf) {
  const right = p.sx + 14 + w <= sf.x1;
  const x = right ? p.sx + 14 : p.sx - 14 - w;
  const y = clamp(p.sy - h / 2, sf.y0, sf.y1 - h);
  return { x, y, r: { x0: Math.min(x, p.sx - 10), y0: y, x1: Math.max(x + w, p.sx + 10), y1: y + h } };
}
// The focus card: beside its light if it fits, else just under (or over) it.
function slotCard(w, h, p, sf) {
  if (p.sx + 14 + w <= sf.x1) return { x: p.sx + 14, y: clamp(p.sy - 18, sf.y0, sf.y1 - h), side: 1 };
  if (p.sx - 14 - w >= sf.x0) return { x: p.sx - 14 - w, y: clamp(p.sy - 18, sf.y0, sf.y1 - h), side: -1 };
  const x = clamp(p.sx - 22, sf.x0, sf.x1 - w);
  const below = p.sy + 16 + h <= sf.y1;
  return { x, y: below ? p.sy + 16 : Math.max(sf.y0, p.sy - 16 - h), side: 0 };
}
const cardRect = (c, w, h, p) => ({ x0: Math.min(c.x, p.sx - 10), y0: Math.min(c.y, p.sy - 10), x1: Math.max(c.x + w, p.sx + 10), y1: Math.max(c.y + h, p.sy + 10) });
function stage() {
  st.staged = { depth: st.depth, t: performance.now() };
  const hr = $("#lede").getBoundingClientRect(), cr = $("#row").getBoundingClientRect();
  tieMask("B", { left: Math.min(hr.left, cr.left) - 6, top: cr.top - 4, right: Math.max(hr.right, cr.right) + 6, bottom: hr.bottom + 4 });
  const sf = safe(), taken = [];
  const open = !!st.pulled || !!st.turn;
  // the focus first
  const F = st.focus && !open && !st.form ? st.focus : null;
  focusCard(F);
  const near = new Map();
  if (F) for (const t of st.tieOf.get(F.id) ?? []) near.set(other(t, F), t.rec * (0.4 + 0.6 * t.str));
  if (F) {
    const p = proj(F.cx, F.cy, F.cz), el = $("#focus");
    const w = el.offsetWidth, h = el.offsetHeight;
    if (p.d < 4.2 || p.sx < 0 || p.sx > vw || p.sy < sf.y0 || p.sy > sf.y1) el.classList.add("off");
    else { el.classList.remove("off"); taken.push(cardRect(slotCard(w, h, p, sf), w, h, p)); }
  }
  // then the few others: heaviest first, nearer preferred, none overlapping, each a 44 px target
  const cand = [];
  if (!open) for (const n of st.nodes) {
    if (n === F || n.a < 0.5 || !n.e) continue;
    const p = proj(n.cx, n.cy, n.cz);
    if (p.d < 4.4 || p.sx < sf.x0 + 8 || p.sx > sf.x1 - 8 || p.sy < sf.y0 + 22 || p.sy > sf.y1 - 22) continue;
    cand.push({ n, p, s: near.has(n) ? 1e6 * (1 + near.get(n)) : n.w / (1 + (p.d - ZN) / 5) }); // its constellation is named first
  }
  cand.sort((a, b) => b.s - a.s || (a.n.id < b.n.id ? -1 : 1));
  const shown = [];
  for (const c of cand.slice(0, 60)) {
    if (shown.length >= LABELS) break;
    const el = labelEl(c.n);
    const s = slot(c.n, el.offsetWidth, 44, c.p, sf);
    if (taken.some((r) => overlap(r, s.r))) continue;
    taken.push(s.r);
    shown.push(c.n);
  }
  for (const [id, el] of st.labels) { el.classList.toggle("tied", near.has(st.byId.get(id))); if (!shown.some((n) => n.id === id)) el.classList.add("off"); }
  st.shown = shown;
  placeLabels();
}
// Every frame: names follow their lights; a name about to cross the header or the rail retires.
function placeLabels() {
  const sf = safe();
  for (const n of st.shown) {
    const el = st.labels.get(n.id);
    const p = proj(n.cx, n.cy, n.cz);
    const w = el.offsetWidth;
    const s = slot(n, w, 44, p, sf);
    const ok = p.d >= 4.2 && s.x >= sf.x0 && s.x + w <= sf.x1 && p.sy - 22 >= sf.y0 && p.sy + 22 <= sf.y1;
    el.classList.toggle("off", !ok);
    el.style.transform = `translate(${fx(s.x)}px, ${fx(s.y)}px)`;
    const hz = dHaze(p.d); // farther names read paler and cooler, never below reading contrast
    el.style.color = `rgb(${Math.round(lerp(246, 182, hz))},${Math.round(lerp(238, 190, hz))},${Math.round(lerp(222, 200, hz))})`;
  }
  const F = st.focus;
  if (F && !$("#focus").hidden) {
    const el = $("#focus"), p = proj(F.cx, F.cy, F.cz);
    const s = slotCard(el.offsetWidth, el.offsetHeight, p, sf);
    const ok = p.d >= 4.2 && p.sx >= 0 && p.sx <= vw && p.sy >= sf.y0 && p.sy <= sf.y1;
    el.classList.toggle("off", !ok);
    el.style.transform = `translate(${fx(s.x)}px, ${fx(s.y)}px)`;
  }
}

// ---------- the chapter rail ----------
// Written chapters share the width; each unwritten stretch is one short labelled break.
let rail = null;
function railMap() {
  const R = st.view.pos, W = Math.min(900, vw - 28), x0 = 10, x1 = W - 10;
  const runs = runsOf(st.view.missing);
  const BRK = PHONE ? 46 : 70;
  const written = Math.max(1, R - st.view.missing.length);
  const unit = Math.max(0, (x1 - x0 - BRK * runs.length) / Math.max(1, written - 1));
  const xs = new Map();
  let x = x0, inRun = null;
  for (let c = 1; c <= R; c++) {
    const run = runs.find(([a, b]) => c >= a && c <= b);
    if (run) { if (inRun !== run) { inRun = run; run.xa = x; x += BRK; run.xb = x; } continue; }
    if (xs.size) x += inRun && x === inRun.xb ? 0 : unit;
    inRun = null;
    xs.set(c, x);
  }
  return { W, x0, x1, R, xs, runs, X: (c) => xs.get(c) ?? x0 };
}
function strip() {
  rail = railMap();
  const { W, x0, x1, R, runs, X } = rail;
  const base = 44;
  let s = `<rect x="0" y="0" width="${W}" height="${RAIL_H}" fill="transparent"/>`;
  let segStart = x0;
  for (const r of runs) { if (r.xa > segStart) s += `<line x1="${fx(segStart)}" y1="${base}" x2="${fx(r.xa - 4)}" y2="${base}" class="ln"/>`; segStart = r.xb + 4; }
  if (x1 > segStart) s += `<line x1="${fx(segStart)}" y1="${base}" x2="${fx(x1)}" y2="${base}" class="ln"/>`;
  const endsInGap = runs.some((r) => r[1] === R);
  for (const r of runs) {
    const cx = (r.xa + r.xb) / 2, txt = `${span(r[0], r[1])} ${PHONE ? "not written" : "not in the wiki yet"}`, tw = txt.length * 7.6;
    s += `<path d="M${fx(r.xa + 2)} ${base + 6}l6 -12M${fx(r.xb - 8)} ${base + 6}l6 -12" class="brk"/>`;
    s += `<text x="${fx(clamp(cx, x0 + 24 + tw / 2, x1 - (endsInGap ? 0 : 46) - tw / 2))}" y="${base + 26}" text-anchor="middle" class="bt">${txt}</text>`;
  }
  const cnt = new Map(), age = new Map();
  for (const n of st.nodes) { const c = n.e.lastSeen; cnt.set(c, (cnt.get(c) ?? 0) + 1); age.set(c, n.age); }
  for (const [c, k] of cnt) {
    const h = Math.min(26, 2 + 3 * Math.pow(k, 0.8)), a = age.get(c);
    s += `<rect x="${fx(X(c) - 1.2)}" y="${fx(base - h)}" width="2.4" height="${fx(h)}" fill="rgb(${Math.round(lerp(255, 160, a))},${Math.round(lerp(196, 182, a))},${Math.round(lerp(120, 205, a))})" opacity="${(0.95 - 0.45 * a).toFixed(2)}"/>`;
  }
  s += `<text x="${x0}" y="${base + 26}">1</text>`;
  if (!endsInGap) s += `<text x="${x1}" y="${base + 26}" text-anchor="end">${R}</text>`;
  s += `<g id="look"></g>`;
  $("#strip").innerHTML = `<svg width="${W}" height="${RAIL_H}" viewBox="0 0 ${W} ${RAIL_H}" role="img" aria-label="Chapter rail: lights by the chapter that last mentioned them. Tap a chapter to look there.">${s}</svg>`;
  st.look = null;
  lookMark();
}
// The movable clock: what the camera is looking at. The saved place never moves with it.
function lookMark() {
  if (!rail || !st.view || !st.view.byChapter.size) return;
  const c = st.form ? st.form.c : chapterAt(st.depth);
  const key = st.form ? `f${c}` : c;
  if (key === st.look) return;
  st.look = key;
  const { W, x0, X } = rail;
  const txt = st.form ? `The sky after chapter ${c}` : `Last mentioned around ${c}`;
  const tw = txt.length * 7.2;
  $("#look").innerHTML = `<line x1="${fx(X(c))}" y1="18" x2="${fx(X(c))}" y2="52" stroke="#ffd08a" stroke-width="2"/><text class="lk" x="${fx(clamp(X(c), x0 + tw / 2, W - x0 - tw / 2))}" y="13" text-anchor="middle">${txt}</text>`;
}

// ---------- the entry ----------
function entryHTML(n) {
  const e = n.e, view = st.view;
  const { pieces, uncovered, through } = synopsisFor(e);
  const unwritten = view.missing.filter((c) => c > e.lastSeen);
  const b = brief(e);
  const when = `${TYPE_ONE[e.type] ?? esc(e.type)}. ${lastLine(e)}.${unwritten.length ? ` Chapters ${rangeText(unwritten)} are not in the wiki yet.` : ""}`;
  const SLOTS = [["status", "Status"], ["role", "Role"], ["location", "Location"], ["affiliation", "Affiliation"], ["sequence", "Sequence"]];
  const slots = SLOTS.filter(([k]) => e.slots.has(k) && e.slots.get(k).text !== b).slice(0, 3).map(([k, l]) => `<p class="slot"><b>${l}</b> ${rich(e.slots.get(k).text)}</p>`).join("");
  const story = pieces.map((p) => `<h3>${p.from === p.to ? `Chapter ${p.from}` : `Chapters ${p.from}–${p.to}`}</h3><p>${rich(p.text)}</p>`).join("");
  const since = uncovered.slice(0, 6).map((f) => `<p>${rich(f.text)}</p>`).join("");
  const ties = (st.tieOf.get(n.id) ?? []).slice().sort((x, y) => y.last - x.last || y.facts.length - x.facts.length).slice(0, 8);
  const tied = ties.map((t) => { const o = other(t, n), f = t.facts[0]; return `<p class="tie"><a class="ref" href="#/e/${esc(o.id)}">${esc(o.e.name)}</a> <i>ch ${f.chapter}${t.facts.length > 1 ? `, ${t.facts.length} facts` : ""}</i><br>${rich(f.text)}</p>`; }).join("");
  return `<button id="back" type="button">Put it back</button><h1>${esc(e.name)}</h1>${b ? `<p class="id">${rich(b)}</p>` : ""}<p class="when">${when}</p><div class="body">${slots}${story ? `<h2>The story so far</h2>${story}` : ""}${since ? `<h3>${through ? `Since chapter ${through}` : "What the wiki holds"}</h3>${since}` : ""}${tied ? `<h2>What ties it to others, latest first</h2>${tied}` : ""}</div>`;
}
// The name stays under the eye: the heading starts exactly where the chosen name was, at its size.
function nameFrom(rect, fs, dir, dur) {
  const h1 = $("#entry h1");
  if (!h1 || !rect || RM || !dur) return;
  const r = h1.getBoundingClientRect(), f1 = parseFloat(getComputedStyle(h1).fontSize);
  const sc = fs / f1;
  const from = `translate(${fx(rect.left - r.left)}px, ${fx(rect.top - r.top)}px) scale(${sc.toFixed(3)})`;
  h1.style.transformOrigin = "0 0";
  const kf = [{ transform: from }, { transform: "none" }];
  h1.animate(dir > 0 ? kf : kf.slice().reverse(), { duration: dur, easing: dir > 0 ? "cubic-bezier(.33,1,.68,1)" : "cubic-bezier(.65,0,.35,1)", fill: "both" });
}
function open(n, fromEl, travel = false) {
  if (!n || st.turn) return;
  if (st.pulled && st.pulled !== n) closeEntry(true);
  const rect = fromEl?.getBoundingClientRect(), fs = fromEl ? parseFloat(getComputedStyle(fromEl).fontSize) : 0;
  openFind(false);
  st.pulled = n; st.focus = n;
  const el = $("#entry");
  el.style.top = `${headBottom() + (PHONE ? 2 : 10)}px`;
  el.innerHTML = entryHTML(n);
  el.hidden = false;
  el.scrollTop = 0;
  document.body.classList.add("open");
  $("#back").onclick = () => closeEntry();
  const h1r = el.querySelector("h1").getBoundingClientRect();
  const er = el.getBoundingClientRect();
  tieMask("A", { left: h1r.left - 6, top: h1r.top - 6, right: er.right + 8, bottom: er.bottom }); // threads leave the light, never cross the words
  st.anchor = { x: h1r.left - (PHONE ? 14 : 22), y: h1r.top + Math.min(h1r.height, PHONE ? 40 : 62) / 2 };
  st.off = PHONE ? { x: 0, y: -0.3 * vh } : { x: 0.21 * vw, y: 0.03 * vh };
  const dur = RM ? 0 : 950;
  st.reach = { t0: performance.now(), dur, from: st.k, to: 1 };
  nameFrom(rect, fs, 1, Math.round(dur * 0.72)); // the name settles first; the light keeps coming
  if (dur) el.querySelector(".body").animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, delay: 160, easing: "ease-out", fill: "both" });
  if (travel) flyTo(depthFor(n), RM ? 0 : 1500); // the fog catches up behind the name; nothing waits for it
  if (location.hash !== `#/e/${n.id}`) history.replaceState(null, "", `#/e/${n.id}`);
  stage();
}
function closeEntry(instant = false) {
  const n = st.pulled;
  if (!n) return;
  const dur = instant || RM ? 0 : 700;
  const el = $("#entry");
  if (dur) {
    el.querySelectorAll(".id, .when, .body, #back").forEach((x) => x.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: "both" }));
    const p = proj(n.x, n.y, n.z);
    nameFrom({ left: p.sx + 14, top: p.sy - 10 }, PHONE ? 20 : 22, -1, dur);
  }
  st.reach = { t0: performance.now(), dur, from: st.k, to: 0 };
  document.body.classList.remove("open");
  tieMask("A", null); // the threads follow the light home
  if (location.hash.startsWith("#/e/")) history.replaceState(null, "", "#/");
  if (!dur) reachDone();
}
function reachDone() {
  const r = st.reach;
  st.reach = null;
  if (r && r.to === 0) {
    const n = st.pulled;
    st.pulled = null;
    pose(0);
    if (n) writeLight(n);
    $("#entry").hidden = true;
    $("#entry").innerHTML = "";
    tieMask("A", null);
    st.focus = n ?? st.focus; // the lamp goes back to the field, still in focus
    stage();
  }
}
function setFocus(n) {
  const old = st.focus;
  const t = tieBetween(old, n);
  st.via = t ? { from: old, to: n, t } : null; // walking a tie: the card says what joins them
  st.focus = n;
  st.tiesDirty = true;
  tieCard(null);
  if (old) writeLight(old);
  writeLight(n);
  stage();
}
function tapOn(n, el) {
  if (!n) return;
  if (st.focus === n) open(n, el);
  else setFocus(n);
}

// ---------- travel ----------
function flyTo(depth, dur, then) {
  const to = clamp(depth, 0, st.maxDepth);
  if (RM || !dur) { st.depth = to; st.vel = 0; st.fly = null; then?.(); return; }
  st.fly = { t0: performance.now(), dur, from: st.depth, to, then };
  st.vel = 0;
}
function find(id, instant) {
  const n = st.byId.get(id);
  if (!n) { note(`That page is not part of what you have read by chapter ${st.pos}.`); return; }
  if (st.pulled === n) return;
  if (instant) { flyTo(depthFor(n), 0); setCam(st.depth, 0, 0); open(n, null); return; }
  open(n, st.labels.get(id)?.querySelector("span") ?? null, true);
}
function note(t) {
  const el = $("#note");
  el.textContent = t;
  el.hidden = !t;
}

// ---------- the bookmark ----------
// Lowering it drops every later light and our own cached views at once; only survivors move. Raising it
// commits first; what is new arrives after the survivors have settled. The saved number never counts.
async function setBookmark(n, { save = true } = {}) {
  if (st.turn) return;
  if (st.pulled) closeEntry(true);
  const lowering = st.pos != null && n < st.pos;
  document.body.classList.remove("first");
  if (save) position.set(SID, n);
  st.pos = n;
  header();
  if (lowering) {
    wiki = new Wiki("../../data"); // a fresh cache: nothing fetched for the higher bookmark is kept
    await wiki.open(SID);
    const keep = st.nodes.filter((m) => m.e.intro <= n);
    st.tieHide = true; // until the lower view is in, no tie is drawn at all
    if (keep.length !== st.nodes.length) { useNodes(keep); stage(); }
  }
  const view = await wiki.at(n);
  const next = nodesOf(view);
  place(next.nodes, [], 15);
  const old = st.byId, union = [];
  for (const m of next.nodes) {
    const o = old.get(m.id);
    m.from = o ? { x: o.cx, y: o.cy, z: o.cz, a: o.a } : { x: m.x, y: m.y, z: m.z, a: 0 };
    m.to = { x: m.x, y: m.y, z: m.z, a: 1 };
    union.push(m);
  }
  const fromView = st.view;
  st.view = view; st.sc = next.sc;
  st.tieHide = false;
  if (st.focus && !union.some((m) => m.id === st.focus.id)) st.focus = null;
  else if (st.focus) st.focus = union.find((m) => m.id === st.focus.id);
  useNodes(union);
  for (const m of union) { m.x = m.from.x; m.y = m.from.y; m.z = m.from.z; m.cx = m.x; m.cy = m.y; m.cz = m.z; m.a = m.from.a; writeLight(m); }
  st.turn = { t0: performance.now(), dur: RM || !fromView ? 0 : 1700, d0: st.depth, keep: next.nodes };
  header();
  strip(); // the rail is the new bookmark's at once
  stage();
}
function turnStep(t) {
  const e = ease(clamp(t / 0.7, 0, 1)); // survivors glide first
  for (const m of st.nodes) {
    if (m.from.a > 0) { m.cx = lerp(m.from.x, m.to.x, e); m.cy = lerp(m.from.y, m.to.y, e); m.cz = lerp(m.from.z, m.to.z, e); m.a = 1; }
    else { m.cx = m.to.x; m.cy = m.to.y; m.cz = m.to.z; m.a = clamp((t - 0.62) / 0.38, 0, 1); } // then the new arrive
    writeLight(m);
  }
  st.tiesDirty = true;
  st.depth = lerp(st.turn.d0, 0, e);
}
function turnDone() {
  const keep = st.turn.keep;
  st.turn = null;
  for (const m of keep) { m.a = 1; m.x = m.to.x; m.y = m.to.y; m.z = m.to.z; delete m.from; delete m.to; }
  st.depth = 0;
  useNodes(keep);
  setCam(0, 0, 0);
  if (!st.focus) st.focus = defaultFocus();
  writeLight(st.focus);
  strip();
  stage();
}

// ---------- the sky forming, chapter 1 to the bookmark ----------
// Derived only from the reader's own view: when each thing appeared up to chapter c, how long ago that was
// at c (the same depth rule, measured from c), and which facts up to c tie what. Nothing past the bookmark.
const lastAt = (arr, c) => { let lo = 0, hi = arr.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (arr[m] <= c) { r = m; lo = m + 1; } else hi = m - 1; } return r; };
function formStart() {
  if (!st.view || st.turn || st.form || RM || !st.nodes.length) return;
  if (st.pulled) closeEntry(true);
  tieCard(null);
  const R = st.pos, view = st.view, P = new Float32Array(R + 2);
  let acc = 0;
  for (let c = 1; c <= R; c++) { // steps up to c, as depthScale counts them: a written chapter 1, an unwritten run one BREAK
    if (view.byChapter.has(c)) acc += 1;
    else if (c === R || view.byChapter.has(c + 1)) acc += BREAK;
    P[c] = acc;
  }
  for (const n of st.nodes) { n.apps = [...n.e.appearances].filter((c) => c <= R).sort((a, b) => a - b); n.age0 = n.age; n.a = 0; }
  for (const t of st.ties) t.chs = t.facts.map((f) => f.chapter).sort((a, b) => a - b);
  const written = [...view.byChapter.keys()].filter((c) => c <= R).sort((a, b) => a - b);
  st.form = { t0: performance.now(), dur: Math.min(12000, 4000 + written.length * 45), P, written, c: written[0] };
  st.fly = null; st.vel = 0; st.depth = 0;
  document.body.classList.add("forming");
  stage();
}
function formStep(now, dt) {
  const f = st.form, u = clamp((now - f.t0) / f.dur, 0, 1);
  const c = f.written[Math.min(f.written.length - 1, Math.floor(u * f.written.length))];
  f.c = c;
  const k = 1 - Math.exp(-dt * 6);
  for (const n of st.nodes) {
    const j = lastAt(n.apps, c);
    if (j < 0) { n.a = 0; writeLight(n); continue; }
    const back = f.P[c] - f.P[n.apps[j]];
    const tz = -ZN * znOf(back);
    if (n.a < 0.01) n.cz = tz; // a new light appears where it belongs, then drifts back as the book moves on
    n.cx = n.x; n.cy = n.y; n.cz += (tz - n.cz) * k;
    n.a = Math.min(1, n.a + dt * 3);
    n.age = 1 - Math.exp(-back / 40);
    n.haloPk = (0.16 + 0.3 * Math.min(1, n.wn)) * (1 - 0.75 * n.age);
    writeLight(n);
  }
  for (const t of st.ties) {
    const j = lastAt(t.chs, c);
    t.hidden = j < 0;
    if (j >= 0) tieLook(t, f.P[c] - f.P[t.chs[j]], j + 1);
  }
  st.tiesDirty = true;
  if (u >= 1) formDone();
}
function formDone() {
  st.form = null;
  document.body.classList.remove("forming");
  for (const n of st.nodes) { n.age = n.age0 ?? n.age; n.a = 1; prep(n); writeLight(n); }
  bindTies();
  st.look = null;
  stage();
}

// ---------- header, chapter control, find ----------
function header() {
  const R = st.pos;
  if (R == null) { $("#chap").textContent = "Set your chapter"; $("#lede").textContent = "Here everything you have met in the book hangs as a light in the fog, deeper the longer since you last saw it, joined by what the book has said joins them. The sky is drawn only from what you have read: tell it where you are."; return; }
  const inGap = st.view && st.view.missing.includes(R);
  const last = st.view ? Math.max(0, ...[...st.view.byChapter.keys()].filter((c) => c <= R)) : 0;
  $("#chap").innerHTML = inGap && last ? `Finished ${R} <span class="sub">· Wiki through ${last}</span>` : `Finished ${R}`;
  const n = (st.turn?.keep ?? st.nodes).length;
  $("#lede").textContent = !st.view ? "" : !n ? "Nothing is in the wiki yet at your chapter, so the fog is empty."
    : `${n} lights, one for each thing you have met, hanging deeper the longer since the book last mentioned it. Lines join what a fact joins.${glOK() ? "" : " (The fog cannot be drawn here; names, Find and entries still work.)"}`;
}
function openChapter(open) {
  const el = $("#chapter");
  el.style.top = `${headBottom() + 10}px`; // the question sits under the header's words, never over them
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
  el.style.top = `${headBottom() + 10}px`;
  el.hidden = !open;
  if (open) { $("#q").value = ""; results(""); $("#q").focus({ preventScroll: true }); }
}
function results(q) {
  const t = q.trim().toLowerCase();
  const all = st.nodes.filter((n) => n.a > 0.5 && n.e);
  let hit;
  if (!t) hit = all.slice().sort((a, b) => b.w - a.w || (a.id < b.id ? -1 : 1)).slice(0, 8);
  else {
    hit = all.map((n) => {
      const names = [n.e.name, ...(n.e.aliases ?? []).filter((a) => a && typeof a === "object" && (a.chapter ?? 0) <= st.pos).map((a) => a.name)];
      let s = -1;
      for (const nm of names) { const l = nm.toLowerCase(); const i = l.indexOf(t); if (i >= 0) s = Math.max(s, (i === 0 ? 2 : l.includes(" " + t) ? 1 : 0) + (nm === n.e.name ? 0.5 : 0)); }
      return { n, s };
    }).filter((x) => x.s >= 0).sort((a, b) => b.s - a.s || b.n.w - a.n.w).slice(0, 8).map((x) => x.n);
  }
  $("#res").innerHTML = hit.map((n) => {
    const b = brief(n.e);
    return `<li><button type="button" data-id="${esc(n.id)}"><span class="nm">${esc(n.e.name)}</span>${b ? `<span class="br">${plain(b)}</span>` : ""}<span class="mt">${lastLine(n.e)}</span></button></li>`;
  }).join("") || `<li class="none">No name you have met matches.</li>`;
}

// ---------- input ----------
function pick(x, y, r = 30) {
  let best = null, bd = r;
  for (const n of st.nodes) {
    if (n.a < 0.5 || !n.e) continue;
    const p = proj(n.cx, n.cy, n.cz);
    if (p.d < 4.2) continue;
    const d = Math.hypot(x - p.sx, y - p.sy);
    if (d < bd) { bd = d; best = n; }
  }
  return best;
}
function bindInput() {
  const cv = $("#fog");
  let drag = null;
  cv.addEventListener("pointerdown", (e) => {
    if (st.turn) return;
    drag = { x: e.clientX, y: e.clientY, t: performance.now(), d0: st.depth, last: e.clientY, lt: performance.now(), moved: false };
    try { cv.setPointerCapture(e.pointerId); } catch { /* a synthetic pointer has no capture */ }
    st.fly = null; st.vel = 0;
  });
  cv.addEventListener("pointermove", (e) => {
    if (!drag || st.pulled) return;
    const dy = drag.y - e.clientY;
    if (Math.abs(dy) > 6 || Math.abs(e.clientX - drag.x) > 6) drag.moved = true;
    if (!drag.moved) return;
    const now = performance.now(), k = (6.5 / vh) * (st.maxDepth / 10 + 0.6);
    st.depth = clamp(drag.d0 + dy * k, 0, st.maxDepth);
    st.vel = lerp(st.vel, ((drag.last - e.clientY) * k) / Math.max(1, now - drag.lt) * 1000, 0.35);
    drag.last = e.clientY; drag.lt = now;
  });
  cv.addEventListener("pointerup", (e) => {
    if (!drag) return;
    const tap = !drag.moved && performance.now() - drag.t < 500;
    drag = null;
    if (!tap) return;
    if (st.pulled) { closeEntry(); return; }
    if (st.form) return;
    const t = tieAt(e.clientX, e.clientY);
    const n = pick(e.clientX, e.clientY, t ? 14 : 30); // on a lit tie, only a light right under the finger wins
    if (n) tapOn(n, st.labels.get(n.id)?.querySelector("span") ?? null);
    else tieCard(t, e.clientX, e.clientY, t ? "tap" : null);
  });
  $("#labels").addEventListener("click", (e) => {
    const b = e.target.closest("button.lab");
    if (b) tapOn(st.byId.get(b.dataset.id), b.querySelector("span"));
  });
  $("#focus").onclick = () => { const n = st.byId.get($("#focus").dataset.id); if (n) open(n, $("#focus .nm")); };
  addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse" || FRAME) return;
    if (!drag && e.target === cv && st.card?.how !== "tap") { const t = tieAt(e.clientX, e.clientY); tieCard(t, e.clientX, e.clientY, "hover"); cv.style.cursor = t ? "help" : ""; }
    if (RM) return;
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
    if (e.key === "Escape") { if (st.pulled) closeEntry(); openFind(false); openChapter(false); }
    else if (e.key === "/") { e.preventDefault(); openFind(true); }
    else if (!st.pulled && (e.key === "ArrowUp" || e.key === "ArrowDown")) { e.preventDefault(); st.fly = null; st.vel += (e.key === "ArrowUp" ? 1 : -1) * 2.2 * (st.maxDepth / 10 + 0.6); }
  });
  $("#strip").addEventListener("pointerdown", (e) => {
    if (!rail || st.pulled || st.turn) return;
    const x = e.clientX - $("#strip").getBoundingClientRect().left;
    let best = null, bd = Infinity;
    for (const [c, cx] of rail.xs) if (st.view.byChapter.has(c) && Math.abs(cx - x) < bd) { bd = Math.abs(cx - x); best = c; }
    if (best) flyTo(depthOfChapter(best), 900);
  });
  $("#chap").onclick = () => openChapter($("#chapter").hidden);
  $("#findb").onclick = () => openFind($("#find").hidden);
  $("#formb").onclick = () => formStart();
  $("#formb").hidden = RM;
  $("#q").oninput = (e) => results(e.target.value);
  $("#q").onkeydown = (e) => { if (e.key === "Enter") $("#res button")?.click(); };
  $("#res").addEventListener("pointerdown", (e) => e.target.closest("button[data-id]")?.classList.add("sel"));
  $("#res").onclick = (e) => {
    const b = e.target.closest("button[data-id]");
    if (!b) return;
    b.classList.add("sel");
    open(st.byId.get(b.dataset.id), b.querySelector(".nm"), true);
  };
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
    if (v !== st.pos) setBookmark(v);
  };
  addEventListener("hashchange", () => {
    const m = location.hash.match(/^#\/e\/([^/?#]+)/);
    if (m) { const id = decodeURIComponent(m[1]); if (st.pulled?.id !== id) find(id, false); }
    else if (st.pulled) closeEntry();
  });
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
  if (st.form) { formStep(now, dt); moving = true; }
  if (st.reach) {
    const r = st.reach, t = r.dur ? clamp((now - r.t0) / r.dur, 0, 1) : 1;
    pose(lerp(r.from, r.to, r.to > r.from ? easeOut(t) : ease(t)));
    moving = true;
    if (t >= 1) reachDone();
  } else pose(st.k);
  if (st.form && now - st.staged.t > 700) stage();
  if (!st.turn && !st.pulled) {
    if (Math.abs(st.depth - st.staged.depth) > 0.6 && now - st.staged.t > 300) stage();
    else if (!moving && st.staged.depth !== st.depth) stage();
  }
  if (st.tiesDirty) writeTies();
  placeLabels();
  if (st.view) lookMark();
  draw();
  if (!FRAME) requestAnimationFrame(tick);
}

// ---------- the first visit's sample sky (no data) ----------
function sampleSky() {
  const out = [];
  for (let i = 0; i < (PHONE ? 70 : 120); i++) {
    const id = `sample-${i}`, th = rnd(id, "a") * Math.PI * 2, rho = Math.sqrt(0.08 + 0.92 * rnd(id, "r"));
    const c = Math.cos(th), sn = Math.sin(th), q = rho / lerp(1, Math.max(Math.abs(c), Math.abs(sn)), rho);
    const back = Math.pow(rnd(id, "b"), 1.6) * 140, zn = znOf(back), wn = 0.15 + 0.75 * Math.pow(rnd(id, "w"), 3);
    out.push({ e: null, id, w: 1, wn, back, zn, Z: ZN * zn, age: 1 - Math.exp(-back / 40), x: c * q * XC, y: sn * q * YC, z: -ZN * zn });
  }
  return out;
}
function sampleTies() {
  const ns = st.nodes, list = [];
  ns.forEach((n, i) => {
    const near = ns.map((m, j) => ({ m, d: j === i ? Infinity : Math.hypot(m.x - n.x, m.y - n.y, (m.z - n.z) * 0.35) })).sort((a, b) => a.d - b.d);
    for (const { m } of near.slice(0, rnd(n.id, "k") < 0.5 ? 1 : 2)) {
      if (list.some((t) => (t.na === m && t.nb === n) || (t.na === n && t.nb === m))) continue;
      list.push({ key: `${n.id}|${m.id}`, na: n, nb: m, facts: [], rec: Math.exp(-Math.max(n.back, m.back) / 30), str: rnd(n.id, "s"), hub: 1 });
    }
  });
  st.ties = list;
  initTies(list.length);
  st.tiesDirty = true;
}

// ---------- start ----------
// The light a resting field shows first: the weightiest thing the book has not mentioned for a long while.
// Now: the half-remembered thing with the richest constellation (most ties, the recent ones counting most).
function defaultFocus() {
  const maxBack = Math.max(0, ...st.nodes.map((n) => n.back));
  const sky = (n) => (st.tieOf.get(n.id) ?? []).reduce((s, t) => s + t.rec * (0.4 + 0.6 * t.str), 0) + 0.01 * n.w;
  const pool = st.nodes.filter((n) => n.back >= Math.max(6, 0.15 * maxBack) && n.back <= Math.max(12, 0.7 * maxBack));
  return (pool.length ? pool : st.nodes).slice().sort((a, b) => sky(b) - sky(a) || (a.id < b.id ? -1 : 1))[0] ?? null;
}
const done = () => requestAnimationFrame(() => { document.documentElement.dataset.cwReady = "1"; });
async function main() {
  const m = await wiki.open(SID);
  st.m = m;
  $("#book").textContent = m.title;
  const saved = position.get(SID);
  await Promise.all(['400 24px "Libre Caslon Text"', 'italic 400 14px "Libre Caslon Text"', '400 16px "Newsreader"', 'italic 400 16px "Newsreader"'].map((f) => document.fonts.load(f))).catch(() => {});
  bindInput();
  onGLFail(() => { header(); document.documentElement.dataset.fogOff = "1"; });
  setCam(0, 0, 0);
  U.uPocket.value.set(0, 0, 1, 1);
  if (saved == null) {
    // First visit: no chapter yet, so no story data at all. The question sits inside an anonymous sky: lights
    // and threads made from a fixed seed, standing for nothing, so the reader sees what the page is before
    // being asked anything. They make way for the real sky the moment a chapter is set.
    document.body.classList.add("first");
    useNodes(sampleSky());
    sampleTies();
    header();
    openChapter(true);
    writeTies();
    draw(); sync();
    requestAnimationFrame(tick);
    return;
  }
  // ?play=turn and ?play=lower are demos: they start from another bookmark and do not save.
  const demoFrom = PLAY === "turn" ? Math.min(60, Math.max(1, Math.round(saved * 0.22))) : saved;
  st.pos = demoFrom;
  st.view = await wiki.at(demoFrom);
  const set = nodesOf(st.view);
  st.sc = set.sc;
  header();
  setCam(0, 0, 0);
  place(set.nodes, [], 15);
  useNodes(set.nodes);
  header();
  st.focus = defaultFocus();
  if (st.focus) writeLight(st.focus);
  st.tiesDirty = true;
  if (FRAME === 2) {
    st.depth = clamp(st.sc.runs[0] ? ZN * znOf(st.sc.runs[0].mid) - 3.9 : st.maxDepth * 0.6, 0, st.maxDepth);
    setCam(st.depth, 0, 0);
    const sf = safe();
    const near = st.nodes.filter((n) => { const p = proj(n.x, n.y, n.z); return p.d > 5 && p.d < 9 && p.sx > 40 && p.sx < vw - 300 && p.sy > sf.y0 + 20 && p.sy < sf.y1 - 160; }).sort((a, b) => b.w - a.w)[0];
    if (near) setFocus(near);
  }
  strip();
  stage();
  const hm = location.hash.match(/^#\/e\/([^/?#]+)/);
  if (FRAME === 3 && st.focus) open(st.focus, null);
  else if (FRAME === 4) openFind(true);
  else if (hm && !FRAME && !PLAY) find(decodeURIComponent(hm[1]), true);
  if (st.reach) { pose(1); reachDone(); }
  lookMark();
  placeLabels();
  writeTies();
  draw(); sync();
  if (qs.has("debug")) window.__fog = {
    lights: st.nodes.length, ties: st.ties.length, labels: st.shown.length, frame: FRAME, play: PLAY, gl: glOK(), rm: RM,
    // a point on one of the focus's lit ties, clear of lights, cards and labels: for driving a tap in a test
    litTie() {
      const sf = safe(), boxes = [...document.querySelectorAll("#focus, #labels .lab:not(.off)")].map((x) => x.getBoundingClientRect());
      for (const t of st.tieOf.get(st.focus?.id) ?? []) for (const u of [0.5, 0.35, 0.65]) {
        const a = proj(t.na.cx, t.na.cy, t.na.cz), b = proj(t.nb.cx, t.nb.cy, t.nb.cz);
        if (a.d < 1.3 || b.d < 1.3) continue;
        const x = lerp(a.sx, b.sx, u), y = lerp(a.sy, b.sy, u);
        if (x < sf.x0 || x > sf.x1 || y < sf.y0 || y > sf.y1 || pick(x, y, 14) || boxes.some((r) => x > r.left - 6 && x < r.right + 6 && y > r.top - 6 && y < r.bottom + 6)) continue;
        if (tieAt(x, y) !== t) continue;
        return { x, y };
      }
      return null;
    },
  };
  if (!FRAME) requestAnimationFrame(tick);
  if (PLAY) {
    const P = st.focus;
    const go = () => {
      if (PLAY === "turn" && demoFrom !== saved) setBookmark(saved, { save: false });
      else if (PLAY === "lower") setBookmark(Math.max(1, Math.round(saved * 0.15)), { save: false });
      else if (PLAY === "reach" && P) open(P, $("#focus .nm"));
      else if (PLAY === "back" && P) { open(P, null); pose(1); reachDone(); setTimeout(() => closeEntry(), 250); }
      else if (PLAY === "fly") flyTo(st.maxDepth * 0.62, 2200);
      else if (PLAY === "form") formStart();
    };
    requestAnimationFrame(() => requestAnimationFrame(go));
  }
}

main().catch((e) => { console.error(e); note("Something went wrong drawing the fog."); }).finally(done);
