// Fog of Memory: concept sketch. A volume of gray fog; everything the reader has met is a named light, and
// its depth is how long ago the book last mentioned it. All data comes through core/wiki.js.
import { Wiki, position } from "../../core/wiki.js";
import { renderRefs, rangeText, synopsisFor } from "../../core/gate.js";
import { vw, vh, DPR, PHONE, S, SH, ZN, F, XC, YC, MINPX, clamp, lerp, overlap, znOf, runsOf, nodesOf, labelSpec, rectAt, inBounds, hits, place } from "./field.js";
import { TRAIL, U, setCam, proj, unproj, initLights, setHalo, setCore, moveName, setNames, draw, sync } from "./gfx.js";

const qs = new URLSearchParams(location.search);
const SID = qs.get("series") || position.series() || "lotm";
const FRAME = [1, 2, 3, 4].includes(Number(qs.get("frame"))) ? Number(qs.get("frame")) : 0;
const $ = (s) => document.querySelector(s);
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
const fx = (n) => n.toFixed(1);
const wiki = new Wiki("../../data");

// One shot of the space: whose view, where the camera stands, and whether a light has been pulled close.
const st = { nodes: [], sc: null, view: null, now: null, depth: 0, k: 0, pulled: null, off: { x: 0, y: 0 }, arr: null, subMin: PHONE ? 15 : 17, mark: null, tag: "", head: null };
const HEAD = PHONE ? { x0: 0, y0: 0, x1: vw, y1: 96 } : { x0: 0, y0: 0, x1: 470, y1: 158 };
const EXCL = PHONE ? { x0: 0, y0: 262, x1: vw, y1: vh } : { x0: 0, y0: 100, x1: 690, y1: vh }; // where the entry opens
const ANCHOR = PHONE ? { x: 38, y: 290 } : { x: 106, y: 128 }; // where a pulled light comes to rest
const POCKET = PHONE ? { x: 195, y: 600, rx: 460, ry: 500 } : { x: 372, y: 520, rx: 600, ry: 600 };
const span = (r) => (r.from === r.to ? `${r.from}` : `${r.from}–${r.to}`);

// A stretch the wiki has not written yet: a plain dashed frame across the corridor, labelled. Not fog.
function gapFrames() {
  const out = [];
  for (const run of st.sc.runs) {
    const Zb = ZN * znOf(run.mid);
    const a = proj(-XC, YC, -Zb), b = proj(XC, -YC, -Zb);
    if (a.d < 2 || a.sx < 4 || a.sy < 4 || b.sx > vw - 4 || b.sy > vh - 4) continue;
    const box = { x0: a.sx, y0: a.sy, x1: b.sx, y1: b.sy };
    if (st.k >= 1 && overlap(box, EXCL)) continue;
    const text = PHONE ? `${span(run)}: not in the wiki yet` : `Chapters ${span(run)} are not in the wiki yet`;
    const lw = text.length * 6.4 + 22, cx = (a.sx + b.sx) / 2;
    out.push({ box, text, cx, y: a.sy, label: { x0: cx - lw / 2, x1: cx + lw / 2, y0: a.sy - 12, y1: a.sy + 12 } });
  }
  return out;
}

function markTag() {
  const m = st.mark;
  if (!m || st.k > 0) return null;
  const p = proj(m.x, m.y, m.z);
  if (p.d < 4) return null;
  const w = st.tag.length * 6.7 + 8;
  const x = clamp(p.sx > vw * (PHONE ? 0.5 : 0.62) ? p.sx - 24 - w : p.sx + 24, 6, vw - w - 6);
  return { p, x, y: p.sy - 10, rect: { x0: x - 4, x1: x + w + 4, y0: p.sy - 12, y1: p.sy + 9, tag: true } };
}

// Move the camera and, when a light is pulled, the light, its wake, and the dimming of everything else.
function pose(k) {
  st.k = k;
  setCam(st.depth, st.off.x * k, st.off.y * k);
  U.uDim.value = 0.62 * k;
  U.uPocketAmt.value = k;
  const P = st.pulled;
  if (!P) return;
  const cx = lerp(P.x, st.arr.x, k), cy = lerp(P.y, st.arr.y, k), cz = lerp(P.z, st.arr.z, k);
  Object.assign(P, { cx, cy, cz });
  setHalo(P.i, cx, cy, cz, lerp(P.haloR, 2.0 * SH, k), lerp(P.haloPk, 0.6, k), lerp(P.age, 0, k), 1);
  setCore(P.i, cx, cy, cz, lerp(P.coreR, 0.062, k), 1 + 0.3 * k, lerp(P.age, 0, k), 1);
  moveName(P.li, cx, cy, cz);
  for (let j = 0; j < TRAIL; j++) {
    const t = j / (TRAIL - 1);
    setHalo(st.nodes.length + j, lerp(P.x, cx, t), lerp(P.y, cy, t), lerp(P.z, cz, t),
      (0.14 + 0.42 * t * t) * SH * (0.4 + 0.6 * k), (0.05 + 0.32 * Math.pow(t, 1.5)) * Math.min(1, k * 2.5), 0.2 * (1 - t), 1);
  }
}

function fillLights() {
  initLights(st.nodes.length);
  st.nodes.forEach((n, i) => {
    n.i = i;
    n.haloR = lerp(0.72, 1.5, n.wn / 1.3) * SH;
    n.haloPk = (0.19 + 0.36 * (n.wn / 1.3)) * (1 - 0.78 * n.age);
    n.coreR = (0.02 + 0.03 * n.wn) * Math.sqrt(S);
    setHalo(i, n.x, n.y, n.z, n.haloR, n.haloPk, n.age, 0);
    setCore(i, n.x, n.y, n.z, n.coreR, 1, n.age, 0);
  });
  for (let j = 0; j < TRAIL; j++) setHalo(st.nodes.length + j, 0, 0, -9, 0.1, 0, 0, 1);
}

// Which names can be read from where the camera stands: largest first, none overlapping.
function stage() {
  const frames = gapFrames(), tag = markTag();
  const reserved = [st.head, ...frames.map((f) => f.label)];
  if (st.k >= 1) reserved.push(EXCL);
  if (tag) reserved.push(tag.rect);
  const list = [];
  for (const n of st.nodes) {
    const p = proj(n.cx ?? n.x, n.cy ?? n.y, n.cz ?? n.z);
    Object.assign(n, p);
    const px = (n.hW * F) / p.d;
    if (p.d < 4 || px < MINPX || (n === st.pulled && st.k >= 1)) continue;
    list.push({ n, px });
  }
  list.sort((a, b) => (b.n === st.mark) - (a.n === st.mark) || b.px - a.px || (a.n.id < b.n.id ? -1 : 1));
  const labels = [];
  for (const it of list) {
    const lab = labelSpec(it.n, it.px, st.subMin);
    const r = rectAt(lab, it.n.sx, it.n.sy);
    if (!inBounds(r) || hits(r, reserved, it.n === st.mark)) continue;
    reserved.push(r);
    labels.push(lab);
  }
  st.shown = setNames(labels, st.pulled);
  let svg = "", html = "";
  for (const f of frames) {
    svg += `<rect x="${fx(f.box.x0)}" y="${fx(f.box.y0)}" width="${fx(f.box.x1 - f.box.x0)}" height="${fx(f.box.y1 - f.box.y0)}" fill="none" stroke="rgba(226,231,238,.5)" stroke-dasharray="2 6"/>`;
    html += `<div class="gap" style="left:${fx(f.cx)}px;top:${fx(f.y)}px">${esc(f.text)}</div>`;
  }
  if (tag) {
    svg += `<circle cx="${fx(tag.p.sx)}" cy="${fx(tag.p.sy)}" r="15" fill="none" stroke="rgba(246,222,170,.85)"/>`;
    html += `<div class="tag" style="left:${fx(tag.x)}px;top:${fx(tag.y)}px">${esc(st.tag)}</div>`;
  }
  $("#ov").innerHTML = svg;
  $("#tags").innerHTML = html;
}

// The chapter line: every light as a bar at the chapter that last mentioned it. Unwritten chapters are a flat
// hatched block. The line ends at the reader's chapter because nothing past it is known.
function strip(look) {
  const R = st.now.pos, V = st.view.pos;
  const W = Math.min(900, vw - 36), H = 82, x0 = 6, x1 = W - 6, base = 54;
  const X = (c) => x0 + (R > 1 ? (c - 1) / (R - 1) : 1) * (x1 - x0);
  const stepW = (x1 - x0) / Math.max(1, R - 1), bw = clamp(stepW * 0.72, 1, 3.2);
  let s = `<defs><pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="7" stroke="rgba(226,231,238,.32)" stroke-width="1.2"/></pattern></defs>`;
  s += `<line x1="${x0}" y1="${base}" x2="${x1}" y2="${base}" stroke="rgba(236,228,210,.42)"/>`;
  for (const [a, b] of runsOf(st.now.missing)) {
    const xa = X(a) - stepW / 2, xb = X(b) + stepW / 2, txt = `${a === b ? a : `${a}–${b}`} not written yet`, tw = txt.length * 6.6 + 16;
    const box = `x="${fx(xa)}" y="${base - 10}" width="${fx(xb - xa)}" height="20"`;
    s += `<rect ${box} fill="#1b1f25"/><rect ${box} fill="url(#hatch)" stroke="rgba(226,231,238,.36)"/>`;
    if (xb - xa > tw + 8) s += `<rect x="${fx((xa + xb) / 2 - tw / 2)}" y="${base - 9}" width="${fx(tw)}" height="18" fill="#1b1f25"/><text x="${fx((xa + xb) / 2)}" y="${base + 4.5}" text-anchor="middle">${txt}</text>`;
  }
  const cnt = new Map(), age = new Map();
  for (const n of st.nodes) { const c = n.e.lastSeen; cnt.set(c, (cnt.get(c) ?? 0) + 1); age.set(c, n.age); }
  for (const [c, k] of cnt) {
    const h = Math.min(30, 2 + 3.3 * Math.pow(k, 0.8)), a = age.get(c);
    s += `<rect x="${fx(X(c) - bw / 2)}" y="${fx(base - h)}" width="${fx(bw)}" height="${fx(h)}" fill="rgb(${Math.round(lerp(255, 160, a))},${Math.round(lerp(196, 182, a))},${Math.round(lerp(120, 205, a))})" opacity="${(0.95 - 0.45 * a).toFixed(2)}"/>`;
  }
  s += `<circle cx="${fx(X(R))}" cy="${base}" r="4.6" fill="${V === R ? "#ffd08a" : "#1b1f25"}" stroke="#ffd08a" stroke-width="1.2"/>`;
  s += `<text x="${x0}" y="${base + 21}">deep: chapter 1</text><text x="${x1}" y="${base + 21}" text-anchor="end">${V === R ? `near: chapter ${R}, your place` : `your place: chapter ${R}`}</text>`;
  if (V !== R) s += `<line x1="${fx(X(V))}" y1="16" x2="${fx(X(V))}" y2="${base}" stroke="#ffd08a"/><circle cx="${fx(X(V))}" cy="${base}" r="4.6" fill="#ffd08a"/><text x="${fx(clamp(X(V), 62, W - 62))}" y="11" text-anchor="middle">viewing chapter ${V}</text>`;
  if (look) s += `<path d="M${fx(X(look[0]) - 2)} 21V17H${fx(X(look[1]) + 2)}V21" fill="none" stroke="rgba(236,228,210,.75)"/><text x="${fx(clamp((X(look[0]) + X(look[1])) / 2, 40, W - 40))}" y="11" text-anchor="middle">looking here</text>`;
  if (!PHONE && !look && V === R) s += `<text x="${x1}" y="11" text-anchor="end">each bar: the lights last mentioned in that chapter</text>`;
  $("#strip").innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Lights by the chapter that last mentioned them">${s}</svg>`;
}

const TYPE_ONE = { character: "Character", group: "Group", place: "Place", item: "Item", concept: "Concept", event: "Event" };
const SLOTS = [["status", "Status"], ["role", "Role"], ["location", "Location"], ["affiliation", "Affiliation"], ["sequence", "Sequence"]];
// A light that has arrived opens into its entry: what the view holds for it, nothing else.
function entry(n) {
  const e = n.e, view = st.view;
  const rich = (t) => renderRefs(t, view, (x, label) => `<span class="ref">${esc(label ?? x.name)}</span>`, esc);
  const { pieces, uncovered, through } = synopsisFor(e);
  const ago = view.pos - e.lastSeen;
  const unwritten = view.missing.filter((c) => c > e.lastSeen);
  const when = `${TYPE_ONE[e.type] ?? esc(e.type)}. Last mentioned in chapter ${e.lastSeen}${ago ? `, ${ago} chapter${ago === 1 ? "" : "s"} back` : ""}.${unwritten.length ? ` Chapters ${rangeText(unwritten)} are not in the wiki yet.` : ""}`;
  const slots = SLOTS.filter(([k]) => e.slots.has(k)).slice(0, 3).map(([k, l]) => `<p class="slot"><b>${l}</b>${rich(e.slots.get(k).text)}</p>`).join("");
  const story = pieces.map((p) => `<h3>${p.from === p.to ? `Chapter ${p.from}` : `Chapters ${p.from}–${p.to}`}</h3><p>${rich(p.text)}</p>`).join("");
  const since = uncovered.slice(0, 4).map((f) => `<p>${rich(f.text)}</p>`).join("");
  $("#entry").innerHTML = `<p class="when">${when}</p><h1>${esc(e.name)}</h1>${slots}${story ? `<h2>The story so far</h2>${story}` : ""}${since ? `<h3>${through ? `Since chapter ${through}` : "What the wiki holds"}</h3>${since}` : ""}`;
  $("#entry").hidden = false;
}

const head = (book, h1, p, note) => {
  $("#head").innerHTML = `<p class="book">${esc(book)}</p><h1>${esc(h1)}</h1>${p ? `<p>${esc(p)}</p>` : ""}${note ? `<p class="note">${esc(note)}</p>` : ""}`;
};
const done = () => requestAnimationFrame(() => { document.documentElement.dataset.cwReady = "1"; });

async function main() {
  const m = await wiki.open(SID);
  const pos = position.get(SID);
  if (pos == null) return head(m.title, "No chapter set yet", "Open this book in the plain wiki and enter the last chapter you finished. The fog holds only what you have read.");
  await Promise.all(['400 24px "Libre Caslon Text"', '500 12px "Libre Caslon Text"', 'italic 400 14px "Libre Caslon Text"', '400 16px "Newsreader"', 'italic 400 16px "Newsreader"'].map((f) => document.fonts.load(f))).catch(() => {});
  const now = await wiki.at(pos);
  if (!now.entities.size) return head(m.title, `Chapter ${pos}`, "Nothing is in the wiki yet at your chapter, so the fog is empty.");
  const nowSet = nodesOf(now);
  // The far light this sketch reaches for: the weightiest thing the book has not mentioned for a long while.
  const maxBack = Math.max(...nowSet.nodes.map((n) => n.back));
  const P = nowSet.nodes.filter((n) => n.back >= Math.max(8, 0.3 * maxBack)).sort((a, b) => b.w - a.w || (a.id < b.id ? -1 : 1))[0] ?? null;
  const then = Math.min(60, Math.max(1, Math.round(pos * 0.22)));
  let view = now, set = nowSet;
  if (FRAME === 4 && then < pos) {
    const v = await wiki.at(then); // an earlier chapter of the reader's own: never past their place
    if (v.entities.size) { view = v; set = nodesOf(v); }
  }
  Object.assign(st, { nodes: set.nodes, sc: set.sc, view, now, head: HEAD });
  setCam(0, 0, 0);
  place(st.nodes, [HEAD, ...gapFrames().map((f) => f.label)], st.subMin);
  fillLights();
  U.uPocket.value.set(POCKET.x * DPR, (vh - POCKET.y) * DPR, POCKET.rx * DPR, POCKET.ry * DPR);
  const N = st.nodes.length;
  let look = null;
  if (FRAME === 2) {
    const run = st.sc.runs[0], zs = st.nodes.map((n) => n.Z).sort((a, b) => a - b);
    st.depth = run ? ZN * znOf(run.mid) - 3.9 : zs[Math.floor(zs.length * 0.55)] - 4.4;
    st.subMin = 14;
    const seen = st.nodes.filter((n) => n.Z - st.depth >= 4).map((n) => n.e.lastSeen);
    look = seen.length ? [Math.min(...seen), Math.max(...seen)] : null;
    const gap = now.missing.filter((c) => look && c > look[1]);
    head(m.title, "Looking deep", look ? (PHONE ? `Last mentioned in chapters ${look[0]} to ${look[1]}. The oldest names are coming apart.`
      : `Past the near lights, to what the book last mentioned in chapters ${look[0]} to ${look[1]}. The oldest names are coming apart.`) : "",
      gap.length && !PHONE ? `Chapters ${rangeText(gap)} are not in the wiki yet, so some of these may have come up since.` : "");
  } else if (FRAME === 3 && P) {
    st.pulled = P;
    st.off = PHONE ? { x: 0, y: 0.31 * vh } : { x: 0.21 * vw, y: 0.03 * vh };
    st.head = PHONE ? { x0: 0, y0: 0, x1: vw, y1: 60 } : { x0: 0, y0: 0, x1: 320, y1: 96 };
    setCam(0, st.off.x, st.off.y);
    st.arr = unproj(ANCHOR.x, ANCHOR.y, 4.4);
    head(m.title, `Chapter ${pos}`, "", "");
  } else if (FRAME === 4 && view !== now) {
    st.mark = P ? st.nodes.find((n) => n.id === P.id) ?? null : null;
    st.tag = PHONE ? `Near here; deep by chapter ${pos}` : `Near, at chapter ${view.pos}. By chapter ${pos} it has sunk deep.`;
    head(m.title, `Chapter ${view.pos}`, PHONE ? `The same fog, ${pos - view.pos} chapters before your place: ${N} lights, other ones near.`
      : `The same fog, ${pos - view.pos} chapters before your place. ${N} lights then, and different ones near.`);
  } else {
    st.mark = P;
    st.tag = PHONE ? "Reach for a far light" : "Reach for a far light and it comes to you";
    head(m.title, `Chapter ${pos}`, PHONE ? `All ${N} things you have met hang in the fog. The longer unmentioned, the deeper.`
      : `Everything you have met so far hangs in the fog: ${N} lights, each with its name. The longer since the book last mentioned one, the deeper it has sunk.`);
  }
  pose(st.pulled ? 1 : 0);
  stage();
  strip(look);
  if (st.pulled) entry(st.pulled);
  draw();
  sync();
  window.__fog = { lights: N, names: st.shown, frame: FRAME };
  if (!FRAME) { // live: the fog drifts
    const loop = (t) => { U.uTime.value = t / 1000; draw(); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
}

main().catch((e) => console.error(e)).finally(done);
