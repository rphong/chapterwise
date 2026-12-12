import { seed, clamp, mix, related } from "./memory.js";

// One fixed world per chapter. The lens looks down +Z (into the past); y grows downwards, as on the page.
// Depth is fog-lookup's rule (memory.js depth()). Across the plane, each light has a home seeded by its id;
// lighter lights orbit their strongest tie among heavier ones; a short repulsion keeps lights apart. The plane
// widens gently with depth, so from the start view old memories gather towards the vanishing point.
// Nothing here reads the selection, the hover or the search: they can never move a light.
export const NEAR = 2.05;
const SPREAD = 1.86, GAMMA = 0.76, SQUASH = 0.74;
export const spread = (z) => SPREAD * (z / NEAR) ** GAMMA;

export function importance(sky) {
  // Relative to the eighth heaviest light, so a short book still has names worth showing from afar.
  const ref = Math.log1p(Math.max(12, sky.list[Math.min(7, sky.list.length - 1)]?.w ?? 12));
  return (n) => clamp(Math.log1p(n.w) / ref) ** 1.35;
}

export function world(sky) {
  const list = sky.list, imp = importance(sky);
  const uv = new Map();
  const deg = (id) => sky.byId.get(id).links.size;
  list.forEach((n, i) => {
    const a = seed(n.id + ":a") * Math.PI * 2, r = Math.sqrt(seed(n.id + ":r")) * 0.96;
    let p = i === 0 ? [0, 0] : [Math.cos(a) * r, Math.sin(a) * r];
    // Strongest ties among lights already placed (all heavier): facts over the partner's reach.
    const ties = [];
    for (const [id, facts] of n.links) if (uv.has(id)) ties.push([facts.length / Math.sqrt(deg(id)), id]);
    if (ties.length && i) {
      ties.sort((x, y) => y[0] - x[0] || (x[1] < y[1] ? -1 : 1));
      let sx = 0, sy = 0, sw = 0;
      for (const [s, id] of ties.slice(0, 3)) { const q = uv.get(id); sx += q[0] * s; sy += q[1] * s; sw += s; }
      const anchor = [sx / sw, sy / sw];
      if (i < 26) {
        // Hubs keep most of their own ground and lean towards their strongest tie.
        p = [mix(p[0], anchor[0], 0.2), mix(p[1], anchor[1], 0.2)];
      } else {
        // Others settle between their own ground and an orbit around their strongest ties.
        const reach = clamp(0.08 + 0.02 * Math.sqrt(deg(ties[0][1])), 0.08, 0.36);
        const t = seed(n.id + ":o") * Math.PI * 2, o = reach * (0.35 + 0.65 * Math.sqrt(seed(n.id + ":d")));
        // A tie to a light with hundreds of ties says little; a tie to a small circle says a lot.
        const pull = 0.25 + 0.45 * Math.min(1, ties[0][0] * 3);
        p = [mix(p[0], anchor[0] + Math.cos(t) * o, pull), mix(p[1], anchor[1] + Math.sin(t) * o, pull)];
      }
    }
    uv.set(n.id, p);
  });
  // Repulsion on a grid, a few rounds. Named lights claim more room.
  const room = new Map(list.map((n) => [n.id, 0.018 + 0.05 * imp(n)]));
  const cell = 0.07;
  for (let round = 0; round < 5; round++) {
    const grid = new Map();
    const key = (x, y) => (Math.floor(x / cell) + 512) * 4096 + Math.floor(y / cell) + 512;
    for (const n of list) {
      const [x, y] = uv.get(n.id), k = key(x, y);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(n.id);
    }
    const push = new Map();
    for (const n of list) {
      const [x, y] = uv.get(n.id), gx = Math.floor(x / cell), gy = Math.floor(y / cell);
      let dx = 0, dy = 0;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        for (const id of grid.get((gx + i + 512) * 4096 + gy + j + 512) ?? []) {
          if (id === n.id) continue;
          const q = uv.get(id), ex = x - q[0], ey = y - q[1], d = Math.hypot(ex, ey);
          const want = Math.max(room.get(n.id), room.get(id));
          if (d >= want) continue;
          // Ties break by id so the push is the same on every run.
          const f = (want - d) / want * 0.5 * room.get(id) / (room.get(id) + room.get(n.id));
          if (d < 1e-6) { const s = seed(n.id + id) * 6.283; dx += Math.cos(s) * want * 0.3; dy += Math.sin(s) * want * 0.3; }
          else { dx += ex / d * f * want; dy += ey / d * f * want; }
        }
      }
      push.set(n.id, [dx, dy]);
    }
    for (const n of list) { const p = uv.get(n.id), d = push.get(n.id); p[0] += d[0]; p[1] += d[1]; }
  }
  const lights = new Map();
  let xmax = 0.5, ymax = 0.5, zmin = Infinity, zmax = NEAR, umax = 0.3, vmax = 0.2;
  for (const n of list) {
    const [u, v] = uv.get(n.id), s = spread(n.z);
    const p = [u * s, v * s * SQUASH, n.z];
    const i = imp(n);
    lights.set(n.id, { n, p, uv: [u, v], imp: i, reach: 1.5 + 4.4 * i ** 1.25 });
    xmax = Math.max(xmax, Math.abs(p[0])); ymax = Math.max(ymax, Math.abs(p[1]));
    umax = Math.max(umax, Math.abs(u)); vmax = Math.max(vmax, Math.abs(v) * SQUASH);
    zmin = Math.min(zmin, n.z); zmax = Math.max(zmax, n.z);
  }
  if (!list.length) zmin = NEAR;
  return { lights, bounds: { xmax, ymax, zmin, zmax, umax, vmax }, order: list.map((n) => n.id) };
}

// One mark per kind of entry, the way a star atlas keys stars, clusters and nebulae. The order is the key's.
export const KINDS = ["character", "group", "place", "event", "concept", "item"];
export const shapeOf = (type) => Math.max(0, KINDS.indexOf(type));

// The appearance of each light at rest: chapter-dependent only. Boosts for hover, selection and search are
// applied by the renderer on top, as a separate number per light.
export function lightAttributes(sky, w) {
  const out = [];
  for (const id of w.order) {
    const L = w.lights.get(id), n = L.n;
    const named = L.imp > 0.7;
    const power = (0.5 + 0.8 * seed(id + ":power")) * (0.55 + 0.9 * L.imp) * (named ? 1.35 : 1);
    const size = named ? 0.0105 + 0.012 * L.imp : 0.0032 + 0.0085 * seed(id + ":size") ** 2 + 0.004 * L.imp;
    const warm = 1 - clamp((n.z - NEAR) / 3.4);
    out.push({ id, p: L.p, size, power, warm, kind: named ? 2 : 0, shape: shapeOf(n.e.type) });
  }
  return out;
}

// The faint standing network: the strongest ties, drawn as hairlines. Chapter-dependent only.
export function network(sky, w, limit) {
  const edges = sky.edges.filter(({ a, b }) => w.lights.has(a.id) && w.lights.has(b.id))
    .map((e) => ({ ...e, s: e.facts.length * Math.sqrt(w.lights.get(e.a.id).imp * w.lights.get(e.b.id).imp + 0.02) }))
    .sort((x, y) => y.s - x.s || (x.a.id + x.b.id < y.a.id + y.b.id ? -1 : 1));
  const used = new Map(), keep = [];
  for (const e of edges) {
    if ((used.get(e.a) ?? 0) > 5 || (used.get(e.b) ?? 0) > 5) continue;
    used.set(e.a, (used.get(e.a) ?? 0) + 1); used.set(e.b, (used.get(e.b) ?? 0) + 1);
    keep.push(e);
    if (keep.length >= limit) break;
  }
  return keep;
}

// A tie as a curve through the world: a gentle arch out of the straight line, seeded by the tie.
export function curve(A, B, key, samples) {
  const pts = [];
  const dx = B[0] - A[0], dy = B[1] - A[1], dz = B[2] - A[2];
  const len = Math.hypot(dx, dy, dz) || 1;
  // Bend sideways in the plane, perpendicular to the tie, and a little towards the viewer.
  const side = (seed(key) - 0.5) * 0.5 + (seed(key + "s") > 0.5 ? 0.18 : -0.18);
  const px = -dy / (Math.hypot(dx, dy) || 1), py = dx / (Math.hypot(dx, dy) || 1);
  for (let i = 0; i <= samples; i++) {
    const s = i / samples, arch = 4 * s * (1 - s);
    const o = arch * side * Math.min(1.1, len * 0.45);
    pts.push([A[0] + dx * s + px * o, A[1] + dy * s + py * o, A[2] + dz * s - arch * 0.12 * Math.min(1, len)]);
  }
  return pts;
}

// Tie geometry for one light: its `limit` most recent ties (and a featured one) as curves of samples, the
// newest first. `seen` keeps only ties whose far end the reader will see. Positions come from the world only.
export function ties(sky, w, lead, { faint = false, featured = null, limit = Infinity, seen = null } = {}) {
  const L = w.lights.get(lead.id);
  if (!L) return { samples: [], ends: [] };
  const rank = related(sky, lead).filter((r) => w.lights.has(r.n.id) && (r.n === featured || !seen || seen(r.n)))
    .filter((r, i) => i < limit || r.n === featured);
  const samples = [], ends = [];
  const top = faint ? 0 : 8;
  rank.forEach(({ n, f, count }, i) => {
    const B = w.lights.get(n.id).p;
    const key = f.id + "|" + n.id;
    const strong = i < top || n === featured;
    const len = Math.hypot(B[0] - L.p[0], B[1] - L.p[1], B[2] - L.p[2]);
    const steps = Math.max(10, Math.min(strong ? 140 : 48, Math.ceil(len * (strong ? 46 : 22))));
    const pts = curve(L.p, B, key, steps);
    const density = Math.min(1, Math.log1p(count) / 4);
    const level = faint ? 0.3 + 0.2 * density : strong ? (i === 0 ? 1.15 : 0.82) : 0.2 + 0.16 * density;
    for (let j = 1; j < pts.length; j++) {
      const s = j / (pts.length - 1), p = pts[j], q = pts[j - 1];
      const wave = 0.72 + 0.28 * Math.cos(19 * s + seed(key) * 9);
      samples.push({ p, t: [p[0] - q[0], p[1] - q[1], p[2] - q[2]], s, level: level * wave, strong, near: s });
    }
    ends.push({ n, f, strong, path: pts.filter((_, j) => j % 5 === 0) });
  });
  return { samples, ends };
}

// Pinhole projection. cam = {x, y, z, f}; F = f * h pixels per unit at unit distance.
export function project(p, cam, w, h) {
  const d = p[2] - cam.z;
  if (d < 0.05) return null;
  const F = cam.f * h;
  return [w * 0.5 + (p[0] - cam.x) * F / d, h * 0.5 + (p[1] - cam.y) * F / d, d];
}
