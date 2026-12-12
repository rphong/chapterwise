// Fog of Memory, round 3: the act of reaching for a name you have half forgotten.
// Everything you have met is a light in gray fog; its depth is how long ago the book last mentioned it.
// At rest one light is in focus with its name, its one-line identification and its date; a few others carry
// names; every other light is only a point. Tap to focus, tap again (or pick from Find) and the name stays
// under the eye while its light comes to it. All data comes through core/wiki.js.
import { Wiki, position } from "../../core/wiki.js";
import { renderRefs, rangeText, synopsisFor } from "../../core/gate.js";
import { vw, vh, PHONE, S, SH, ZN, XC, YC, clamp, lerp, znOf, runsOf, nodesOf, place } from "./field.js";
import { GL, TRAIL, U, sway, setCam, proj, unproj, initLights, initSheets, setHalo, setCore, draw, sync } from "./gfx.js";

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
    setHalo(st.nodes.length + j, lerp(P.x, P.cx, t), lerp(P.y, P.cy, t), lerp(P.z, P.cz, t),
      (0.14 + 0.42 * t * t) * SH * (0.4 + 0.6 * k), (0.05 + 0.32 * Math.pow(t, 1.5)) * Math.min(1, k * 2.5) * (st.reach ? 1 : 0.45), 0.2 * (1 - t), 1);
  }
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
    el.innerHTML = `<b class="nm">${esc(n.e.name)}</b>${b ? `<span class="br">${plain(b)}</span>` : ""}<span class="mt">${TYPE_ONE[n.e.type] ?? esc(n.e.type)}. ${lastLine(n.e)}</span><span class="open">Open</span>`;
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
  const sf = safe(), taken = [];
  const open = !!st.pulled || !!st.turn;
  // the focus first
  const F = st.focus && !open ? st.focus : null;
  focusCard(F);
  if (F) {
    const p = proj(F.cx, F.cy, F.cz), el = $("#focus");
    const w = el.offsetWidth, h = el.offsetHeight;
    if (p.d < 4.2 || p.sx < 0 || p.sx > vw || p.sy < sf.y0 || p.sy > sf.y1) el.classList.add("off");
    else { el.classList.remove("off"); taken.push(cardRect(slotCard(w, h, p, sf), w, h, p)); }
  }
  // then the few others: heaviest first, nearer preferred, none overlapping, each a 44 px target
  const cand = [];
  if (!open) for (const n of st.nodes) {
    if (n === F || n.a < 0.5) continue;
    const p = proj(n.cx, n.cy, n.cz);
    if (p.d < 4.4 || p.sx < sf.x0 + 8 || p.sx > sf.x1 - 8 || p.sy < sf.y0 + 22 || p.sy > sf.y1 - 22) continue;
    cand.push({ n, p, s: n.w / (1 + (p.d - ZN) / 5) });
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
  for (const [id, el] of st.labels) if (!shown.some((n) => n.id === id)) el.classList.add("off");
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
  const c = chapterAt(st.depth);
  if (c === st.look) return;
  st.look = c;
  const { W, x0, X } = rail;
  const txt = `Last mentioned around ${c}`;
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
  return `<button id="back" type="button">Put it back</button><h1>${esc(e.name)}</h1>${b ? `<p class="id">${rich(b)}</p>` : ""}<p class="when">${when}</p><div class="body">${slots}${story ? `<h2>The story so far</h2>${story}` : ""}${since ? `<h3>${through ? `Since chapter ${through}` : "What the wiki holds"}</h3>${since}` : ""}</div>`;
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
    st.focus = n ?? st.focus; // the lamp goes back to the field, still in focus
    stage();
  }
}
function setFocus(n) {
  const old = st.focus;
  st.focus = n;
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
  if (save) position.set(SID, n);
  st.pos = n;
  header();
  if (lowering) {
    wiki = new Wiki("../../data"); // a fresh cache: nothing fetched for the higher bookmark is kept
    await wiki.open(SID);
    const keep = st.nodes.filter((m) => m.e.intro <= n);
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

// ---------- header, chapter control, find ----------
function header() {
  const R = st.pos;
  if (R == null) { $("#chap").textContent = "Set your chapter"; $("#lede").textContent = "The fog holds only what you have read. Set the last chapter you finished."; return; }
  const inGap = st.view && st.view.missing.includes(R);
  const last = st.view ? Math.max(0, ...[...st.view.byChapter.keys()].filter((c) => c <= R)) : 0;
  $("#chap").innerHTML = inGap && last ? `Finished ${R} <span class="sub">· Wiki through ${last}</span>` : `Finished ${R}`;
  const n = (st.turn?.keep ?? st.nodes).length;
  $("#lede").textContent = !st.view ? "" : !n ? "Nothing is in the wiki yet at your chapter, so the fog is empty."
    : `${n} lights, one for each thing you have met. The longer since the book last mentioned it, the deeper it hangs.${GL ? "" : " (The fog needs WebGL, which is off here; names, Find and entries still work.)"}`;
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
function pick(x, y) {
  let best = null, bd = 30;
  for (const n of st.nodes) {
    if (n.a < 0.5) continue;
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
    const n = pick(e.clientX, e.clientY);
    if (n) tapOn(n, st.labels.get(n.id)?.querySelector("span") ?? null);
  });
  $("#labels").addEventListener("click", (e) => {
    const b = e.target.closest("button.lab");
    if (b) tapOn(st.byId.get(b.dataset.id), b.querySelector("span"));
  });
  $("#focus").onclick = () => { const n = st.byId.get($("#focus").dataset.id); if (n) open(n, $("#focus .nm")); };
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
  if (st.reach) {
    const r = st.reach, t = r.dur ? clamp((now - r.t0) / r.dur, 0, 1) : 1;
    pose(lerp(r.from, r.to, r.to > r.from ? easeOut(t) : ease(t)));
    moving = true;
    if (t >= 1) reachDone();
  } else pose(st.k);
  if (!st.turn && !st.pulled) {
    if (Math.abs(st.depth - st.staged.depth) > 0.6 && now - st.staged.t > 300) stage();
    else if (!moving && st.staged.depth !== st.depth) stage();
  }
  placeLabels();
  if (st.view) lookMark();
  draw();
  if (!FRAME) requestAnimationFrame(tick);
}

// ---------- start ----------
// The light a resting field shows first: the weightiest thing the book has not mentioned for a long while.
function defaultFocus() {
  const maxBack = Math.max(0, ...st.nodes.map((n) => n.back));
  return st.nodes.filter((n) => n.back >= Math.max(8, 0.3 * maxBack)).sort((a, b) => b.w - a.w || (a.id < b.id ? -1 : 1))[0]
    ?? st.nodes.slice().sort((a, b) => b.w - a.w)[0] ?? null;
}
const done = () => requestAnimationFrame(() => { document.documentElement.dataset.cwReady = "1"; });
async function main() {
  const m = await wiki.open(SID);
  st.m = m;
  $("#book").textContent = m.title;
  const saved = position.get(SID);
  await Promise.all(['400 24px "Libre Caslon Text"', 'italic 400 14px "Libre Caslon Text"', '400 16px "Newsreader"', 'italic 400 16px "Newsreader"'].map((f) => document.fonts.load(f))).catch(() => {});
  bindInput();
  setCam(0, 0, 0);
  U.uPocket.value.set(0, 0, 1, 1);
  if (saved == null) {
    useNodes([]);
    header();
    openChapter(true);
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
  draw(); sync();
  if (qs.has("debug")) window.__fog = { lights: st.nodes.length, labels: st.shown.length, frame: FRAME, play: PLAY, gl: GL, rm: RM };
  if (!FRAME) requestAnimationFrame(tick);
  if (PLAY) {
    const P = st.focus;
    const go = () => {
      if (PLAY === "turn" && demoFrom !== saved) setBookmark(saved, { save: false });
      else if (PLAY === "lower") setBookmark(Math.max(1, Math.round(saved * 0.15)), { save: false });
      else if (PLAY === "reach" && P) open(P, $("#focus .nm"));
      else if (PLAY === "back" && P) { open(P, null); pose(1); reachDone(); setTimeout(() => closeEntry(), 250); }
      else if (PLAY === "fly") flyTo(st.maxDepth * 0.62, 2200);
    };
    requestAnimationFrame(() => requestAnimationFrame(go));
  }
}

main().catch((e) => { console.error(e); note("Something went wrong drawing the fog."); }).finally(done);
