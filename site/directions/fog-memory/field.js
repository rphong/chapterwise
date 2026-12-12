// Fog of Memory: where each light hangs. Pure layout: a reader's view goes in, positions come out.
// Depth is how long ago the book last mentioned a thing; size is how much the reader has seen of it.
import { weight } from "../../core/gate.js";

export const vw = window.innerWidth, vh = window.innerHeight;
export const DPR = Math.min(window.devicePixelRatio || 1, 2);
export const PHONE = vw < 700;
export const S = Math.min(1.1, Math.max(0.62, vw / 1440)); // type scale
export const SH = Math.min(1, Math.max(0.5, vw / 1440)); // halo scale
export const FOV = 46, ZN = 6, BREAK = 12;
export const TAN = Math.tan(((FOV / 2) * Math.PI) / 180);
export const F = vh / 2 / TAN; // CSS px per world unit at distance 1
// Half-size of the corridor's cross-section: it fills the screen at the nearest depth.
export const XC = 0.98 * ZN * TAN * (vw / vh), YC = 0.98 * ZN * TAN;
export const MINPX = PHONE ? 8 : 6.5; // below this a name is too dissolved to draw
export const BOUNDS = { l: 8, r: 8, t: 8, b: PHONE ? 118 : 112 }; // clear of the chapter line and its words

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const overlap = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

function h32(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13; h = Math.imul(h, 3266489917); h ^= h >>> 16;
  return h >>> 0;
}
// Every "random" choice is a hash of the entity id, so a light keeps its bearing from chapter to chapter.
export const rnd = (id, k) => h32(`${id}#${k}`) / 4294967296;

// [3, 4, 5, 9] -> [[3, 5], [9, 9]]
export function runsOf(list) {
  const out = [];
  for (const n of [...list].sort((a, b) => a - b)) {
    const last = out[out.length - 1];
    if (last && n === last[1] + 1) last[1] = n; else out.push([n, n]);
  }
  return out;
}

// Depth of a step count: near steps are long, far ones crowd together.
export const znOf = (back) => 1 + 0.62 * Math.log(1 + back / 6);

// back[c]: how far back something last seen in chapter c lies for this reader. One step per chapter the
// wiki has written since; a stretch it has not written yet takes one short fixed step and is recorded as
// a run, to be drawn as a labelled break (never as depth, never as fog).
export function depthScale(view) {
  const back = new Float32Array(view.pos + 2);
  const runs = [];
  let b = 0, open = false;
  for (let c = view.pos; c >= 1; c--) {
    back[c] = b;
    if (view.byChapter.has(c)) { b += 1; open = false; }
    else if (!open) { runs.push({ from: c, to: c, mid: b + BREAK / 2 }); b += BREAK; open = true; }
    else runs[runs.length - 1].from = c;
  }
  return { back, runs };
}

export function nodesOf(view) {
  const sc = depthScale(view);
  const nodes = [];
  for (const e of view.entities.values()) {
    const w = weight(e);
    const wn = Math.min(1.3, Math.log(1 + w) / Math.log(101));
    const back = sc.back[e.lastSeen];
    const zn = znOf(back);
    const age = 1 - Math.exp(-back / 40);
    nodes.push({
      e, id: e.id, w, wn, back, zn, Z: ZN * zn, age,
      hW: (0.085 + 0.12 * Math.pow(wn, 1.3)) * S * (1 + (PHONE ? 0.3 : 0.55) * wn * Math.exp(-back / 2)), // name height, world units: the weightiest recent things largest
      ero: Math.pow(clamp((age - 0.6) / 0.36, 0, 1), 1.2), // how much of the name the fog has eaten
      li: -1,
    });
    const last = nodes[nodes.length - 1], cap = ((PHONE ? 34 : 80) * last.Z) / F; // the largest name still fits the screen
    if (last.hW > cap) last.hW = cap;
  }
  return { nodes, sc };
}

const mctx = document.createElement("canvas").getContext("2d");
function split2(name) {
  const words = name.split(" ");
  let best = null;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(" "), b = words.slice(i).join(" ");
    const m = Math.max(a.length, b.length);
    if (!best || m < best.m) best = { m, lines: [a, b] };
  }
  return best ? best.lines : [name];
}

// A name at px CSS pixels: its lines, its "ch N" line when large enough, and its size in device pixels.
export function labelSpec(n, px, subMin) {
  const fp = Math.max(6, Math.round(px * DPR));
  const wt = fp / DPR < 15 ? 500 : 400;
  const lines = n.e.name.length > 26 ? split2(n.e.name) : [n.e.name];
  mctx.font = `${wt} ${fp}px "Libre Caslon Text"`;
  let tw = 0;
  for (const l of lines) tw = Math.max(tw, mctx.measureText(l).width);
  const sub = px >= subMin || (!PHONE && n.back >= 30 && px >= 11.5) ? `ch ${n.e.lastSeen}` : null;
  const sp = Math.max(Math.round(10.5 * DPR), Math.round(fp * 0.46));
  if (sub) { mctx.font = `italic 400 ${sp}px "Libre Caslon Text"`; tw = Math.max(tw, mctx.measureText(sub).width); }
  const lineH = Math.round(fp * 1.14);
  return { n, px, fp, wt, lines, sub, sp, lineH, tw: Math.ceil(tw), textH: lines.length * lineH + (sub ? Math.round(sp * 1.45) : 0) };
}
export const GAP = (px) => 5 + px * 0.3; // CSS px from a light to the top of its name
export function rectAt(lab, sx, sy) {
  const hw = lab.tw / DPR / 2 + 4 + lab.px * 0.22;
  return { x0: sx - hw, x1: sx + hw, y0: sy - 6 - lab.px * 0.12, y1: sy + GAP(lab.px) + lab.textH / DPR + 3 };
}
export const inBounds = (r) => r.x0 >= BOUNDS.l && r.x1 <= vw - BOUNDS.r && r.y0 >= BOUNDS.t && r.y1 <= vh - BOUNDS.b;
export const hits = (r, rects, own) => rects.some((q) => !(own && q.tag) && overlap(r, q));

// World positions. A light's bearing (angle and radius in the corridor's cross-section) comes from its id;
// its depth from the book. Names are placed largest first and step aside when they would collide.
export function place(nodes, reserved, subMin) {
  const order = nodes.slice().sort((a, b) => b.hW / b.Z - a.hW / a.Z || (a.id < b.id ? -1 : 1));
  const rects = reserved.slice();
  for (const n of order) {
    const px = (n.hW * F) / n.Z;
    const want = px >= MINPX;
    const lab = want ? labelSpec(n, px, subMin) : null;
    const th0 = rnd(n.id, "a") * Math.PI * 2, f0 = rnd(n.id, "r");
    let rmin = lerp(0.52, 0.26, sstep(1.0, 2.4, n.zn));
    let chosen = null, first = null;
    for (let k = 0; k < (want ? 88 : 1); k++) {
      if (k === 44) rmin = 0.12; // a large name that found no room at the rim may hang nearer the axis
      const th = th0 + (k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.14 + (rnd(n.id, `j${k}`) - 0.5) * 0.1);
      const f = k === 0 ? f0 : (f0 + k * 0.381966) % 1;
      const rho = Math.sqrt(rmin * rmin + (1 - rmin * rmin) * f);
      const c = Math.cos(th), s = Math.sin(th);
      const q = rho / lerp(1, Math.max(Math.abs(c), Math.abs(s)), rho); // round near the axis, square at the walls
      const u = c * q, v = s * q;
      if (k === 0) first = { u, v };
      if (!want) { chosen = first; break; }
      const sx = vw / 2 + ((u * XC) / n.Z) * F, sy = vh / 2 - ((v * YC) / n.Z) * F;
      const r = rectAt(lab, sx, sy);
      if (!inBounds(r) || hits(r, rects, false)) continue;
      chosen = { u, v };
      rects.push(r);
      break;
    }
    if (!chosen) chosen = first; // its name did not fit from here: the light alone
    n.x = chosen.u * XC; n.y = chosen.v * YC; n.z = -n.Z;
  }
}
