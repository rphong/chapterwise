import { seed, mix } from "./memory.js";
import { NEAR } from "./field.js";

// Every question as a thread rooted at its light, fixed in the world: a function of the question and of its
// light's place only. Open: a thread that drifts up and back into the fog and ends in frayed fibres, longer the
// longer it has stayed open. Answered: a short stub tied in a small knot at the light. Nothing here looks at
// later chapters, and an open thread never aims at anything: its direction is seeded by the question's id.
// Sample layout (14 floats): position 3, sway vector 3, radius, level, colour (0 knot .. 1 loose), kind 4,
// place along the thread, sway phase, question index, fibre (0 main, 1 frayed).
export const STRIDE = 14;
const TAU = Math.PI * 2;
const scaleAt = (z) => (Math.max(NEAR, z) / NEAR) ** 0.8;

export function looseLength(q, pos, z) {
  return scaleAt(z) * (0.15 + 0.05 * Math.log1p(Math.max(0, pos - q.raised) / 4));
}

// The un-swayed path of an open thread, s in [0, 1]. grow < 1 draws only the part nearest the light.
function loosePath(q, root, L) {
  const a = (seed(q.id + ":a") - 0.5) * 1.6;            // lean from straight up, up to about 46 degrees
  const along = [Math.sin(a), -Math.cos(a)], side = [Math.cos(a), Math.sin(a)];
  const b1 = (seed(q.id + ":b") - 0.5) * 0.42, b2 = (seed(q.id + ":c") - 0.5) * 0.16;
  return (s) => {
    const bend = b1 * Math.sin(Math.PI * s) + b2 * Math.sin(TAU * s);
    return [root[0] + L * (along[0] * s + side[0] * bend), root[1] + L * (along[1] * s + side[1] * bend), root[2] + L * 0.42 * s];
  };
}
// Where its question is written: the frayed end, still and un-swayed.
export function tipOf(q, root, pos) {
  const L = looseLength(q, pos, root[2]);
  return loosePath(q, root, L)(1);
}

// Samples for one open thread. grow: how much of it exists (a new question grows out, a tied one draws back).
export function looseSamples(out, q, qi, root, pos, grow = 1, level = 1) {
  if (grow <= 0.002) return;
  const L = looseLength(q, pos, root[2]), path = loosePath(q, root, L), k = scaleAt(root[2]);
  const a = (seed(q.id + ":a") - 0.5) * 1.6, sway = [Math.cos(a) * L * 0.075, Math.sin(a) * L * 0.075, 0];
  const phase = seed(q.id + ":p") * TAU;
  const n = Math.round(46 + 70 * Math.min(1, L / 0.45)), s0 = 0.05, fray = 0.72;
  const end = s0 + (1 - s0) * grow;
  const push = (p, rad, lev, s, fibre, sw) => out.push(p[0], p[1], p[2], sw[0], sw[1], sw[2], rad, lev, 1, 4, s, phase, qi, fibre);
  for (let i = 0; i <= n; i++) {
    const s = s0 + (fray - s0) * i / n;
    if (s > end) break;
    push(path(s), k * mix(0.0027, 0.0019, s), level * mix(1, 0.78, s), s, 0, sway);
  }
  // The frayed end: four fibres part and fade.
  for (let f = 0; f < 4; f++) {
    const spread = (f - 1.5) * 0.085 + (seed(q.id + ":f" + f) - 0.5) * 0.05;
    const m = 26;
    for (let i = 1; i <= m; i++) {
      const s = fray + (1 - fray) * i / m;
      if (s > end) break;
      const p = path(s), u = (s - fray) / (1 - fray);
      const off = spread * L * u * u * 1.4;
      const q2 = [p[0] + Math.cos(a) * off, p[1] + Math.sin(a) * off, p[2] + off * 0.3];
      push(q2, k * mix(0.0019, 0.0012, u), level * 0.62 * (1 - u) ** 1.3, s, 1, [sway[0] * (1 + 0.3 * f), sway[1] * (1 + 0.3 * f), 0]);
    }
  }
}

// A tied knot: what is left of the thread once drawn back, a short stub leaning the way the loose thread leaned,
// clear of the light's glare, tied in a small loop with two short cut ends (69 samples). j turns further knots on
// one light.
export function knotSamples(out, q, qi, root, j = 0, show = 1, level = 1) {
  if (show <= 0.002) return;
  const k = scaleAt(root[2]);
  const a = (seed(q.id + ":a") - 0.5) * 1.6 + (j % 2 ? -0.6 : 0.6) * Math.ceil(j / 2);
  const dir = [Math.sin(a), -Math.cos(a)], side = [Math.cos(a), Math.sin(a)];
  const Ls = k * 0.085, rho = k * 0.013, lev = level * show;
  const at = (u, v) => [root[0] + dir[0] * u + side[0] * v, root[1] + dir[1] * u + side[1] * v, root[2] + 0.15 * u];
  const push = (p, rad, l, s) => out.push(p[0], p[1], p[2], 0, 0, 0, rad, l, 0, 4, s, 0, qi, 0);
  // The stub, from just outside the light's core.
  for (let i = 0; i <= 16; i++) { const u = mix(0.28, 1, i / 16) * Ls; push(at(u, 0), k * 0.0024, lev, 0.4 * u / Ls); }
  // The loop: once round, crossing itself where the stub ends.
  for (let i = 1; i <= 36; i++) {
    const t = i / 36 * TAU;
    push(at(Ls + rho * Math.sin(t), rho * (1 - Math.cos(t))), k * 0.0024, lev, 0.6);
  }
  // Two cut ends leaving the crossing.
  for (const turn of [-0.42, 0.42]) {
    for (let i = 1; i <= 8; i++) {
      const u = i / 8, l = k * 0.028 * u;
      push(at(Ls + l * Math.cos(turn), l * Math.sin(turn)), k * 0.002, lev * (1 - 0.55 * u), 0.8);
    }
  }
}

// The whole buffer: open threads and knots for every question whose light is on screen.
// state(q) -> {grow, knot}: 1/0 at rest; during a chapter change the caller blends them.
export const atRest = (q) => ({ grow: q.open ? 1 : 0, knot: q.open ? 0 : 1 });
export function threadBuffer(questions, rootOf, pos, state = atRest) {
  const out = [], knotsAt = new Map();
  questions.forEach((q, qi) => {
    const root = rootOf(q.about);
    if (!root) return;
    const st = state(q);
    if (q.open || st.grow > 0) looseSamples(out, q, qi, root, pos, st.grow, 1);
    if (!q.open) {
      const j = knotsAt.get(q.about) ?? 0;
      knotsAt.set(q.about, j + 1);
      knotSamples(out, q, qi, root, j, st.knot, 1);
    }
  });
  return new Float32Array(out);
}
