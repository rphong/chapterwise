// Fog of Memory, Then and Now: where each light hangs. Pure layout: a reader's view goes in, positions come out.
// Depth is how many covered chapters have passed since the book last mentioned a thing. A stretch the wiki
// has not written costs no depth: it is recorded as a run, to be named in words, never drawn as fog.
import { weight } from "../../core/gate.js";

export const vw = window.innerWidth, vh = window.innerHeight;
export const DPR = Math.min(window.devicePixelRatio || 1, 2);
export const PHONE = vw < 700;
export const FOV = 46, ZN = 6;
export const TAN = Math.tan(((FOV / 2) * Math.PI) / 180);
export const F = vh / 2 / TAN; // CSS px per world unit at distance 1
// Half-size of the corridor's cross-section: it fills the screen at the nearest depth.
export const XC = 0.98 * ZN * TAN * (vw / vh), YC = 0.98 * ZN * TAN;

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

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

// back[c]: covered chapters after c, up to the reader's place. Unwritten chapters add nothing.
export function depthScale(view) {
  const back = new Float32Array(view.pos + 2);
  let b = 0;
  for (let c = view.pos; c >= 1; c--) {
    back[c] = b;
    if (view.byChapter.has(c)) b += 1;
  }
  const covered = [...view.byChapter.keys()].filter((c) => c <= view.pos);
  return { back, maxBack: covered.length ? back[Math.min(...covered)] : 0, latest: covered.length ? Math.max(...covered) : null };
}

// A light's bearing (where it hangs in the corridor's cross-section) from its id; its depth from the book.
export function bearing(id) {
  const th = rnd(id, "a") * Math.PI * 2, rho = Math.sqrt(0.05 + 0.95 * rnd(id, "r"));
  const c = Math.cos(th), s = Math.sin(th);
  const q = rho / lerp(1, Math.max(Math.abs(c), Math.abs(s)), rho); // round near the axis, square at the walls
  return { u: c * q, v: s * q };
}

export function nodesOf(view) {
  const sc = depthScale(view);
  const nodes = [];
  for (const e of view.entities.values()) {
    const w = weight(e);
    const back = sc.back[e.lastSeen] ?? 0;
    const zn = znOf(back);
    const b = bearing(e.id);
    nodes.push({
      e, id: e.id, w, wn: Math.min(1.3, Math.log(1 + w) / Math.log(101)), back, zn, Z: ZN * zn,
      age: 1 - Math.exp(-back / 40), x: b.u * XC, y: b.v * YC, z: -ZN * zn,
    });
  }
  return { nodes, sc };
}
