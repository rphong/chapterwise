import { refIds, weight } from '../../core/gate.js';

export const steps = 48;
export const clamp = x => Math.min(1, Math.max(0, x));
export const ease = x => clamp(x) ** 2 * (3 - 2 * clamp(x));
export const end = n => steps * n;

export function startsFor(view, seed) {
  const intro = view.entities.get(seed).intro;
  return view.chapters.filter(c => c.chapter >= intro).map(c => c.chapter);
}

export function example(view) {
  const last = view.chapters.at(-1).chapter;
  let lo = last;
  while (view.byChapter.has(lo - 1)) lo--;
  const people = [...view.entities.values()];
  const seed = people.find(e => e.id === 'mike-joseph' && e.intro >= lo) ||
    people.filter(e => e.intro <= lo).sort((a, b) => weight(b) - weight(a))[0] || people[0];
  const start = Math.max(lo, seed.intro);
  return { seed: seed.id, starts: [start, Math.min(start + 1, last)] };
}

export function grow(view, seed, start) {
  const entry = view.entities.get(seed);
  if (!entry || entry.intro > start || !view.byChapter.has(start)) throw Error('Choose a written start with this entry');
  const root = { id: seed, chapter: start, index: 0, parent: null };
  const cells = [root], index = new Map([[seed, root]]);
  let stop = start;
  for (let n = start + 1; n <= view.pos && view.byChapter.has(n); n++) {
    const open = cells.length;
    for (const raw of view.byChapter.get(n).facts) {
      const fact = view.facts.get(raw.id);
      if (index.has(fact.about)) continue;
      const link = refIds(fact.text).find(id => index.has(id) && index.get(id).index < open);
      if (!link) continue;
      const child = { id: fact.about, fact, parent: index.get(link), chapter: n, index: cells.length };
      cells.push(child);
      index.set(child.id, child);
    }
    const total = cells.length - open;
    for (let i = open; i < cells.length; i++) {
      const c = cells[i];
      c.begin = end(n - 1) + 3 + Math.round(13 * (i - open) / Math.max(1, total - 1));
      c.split = c.begin + 12;
    }
    stop = n;
  }
  return { seed, start, stop, cells, index };
}

export function ancestry(cell) {
  const path = [];
  for (let c = cell; c?.parent; c = c.parent) path.push(c);
  return path;
}

// Fixed steps in dish coordinates. Each saved sample holds x, y, radius and neck.
export function solver(run, aspect) {
  const { start, stop, cells } = run;
  const states = new Map();
  const count = cells.length;
  const mobile = aspect < .72;
  const size = Math.min(.223, aspect * .326, Math.sqrt(.746 * aspect / count));
  const radius = c => size * (c.index === 0 ? 1.12 : c.index === 1 ? 1.09 : .94 + .1 * Math.sin(c.index * 32.3));
  let live = [{ x: 0, y: 0, r: radius(cells[0]), k: 0 }], tick = end(start);
  const angle = i => i === 1 ? (mobile ? 3.37 : -.55) : i === 2 ? (mobile ? -.26 : 2.35) : i * 2.39996;
  const save = () => {
    const s = new Float32Array(live.length * 4);
    live.forEach(({ x, y, r, k }, i) => {
      const j = i * 4;
      s[j] = x; s[j + 1] = y; s[j + 2] = r; s[j + 3] = k;
    });
    states.set(tick, s);
  };
  save();
  function advance() {
    tick++;
    while (live.length < count && cells[live.length].begin <= tick) {
      const c = cells[live.length], p = live[c.parent.index];
      live.push({ x: p.x, y: p.y, r: 0, k: 1 });
    }
    for (let i = 0; i < live.length; i++) {
      const b = live[i], c = cells[i], age = tick - c.begin;
      const area = i ? ease(age / 23) : 1;
      b.r = Math.sqrt(.38 * b.r * b.r + .62 * radius(c) ** 2 * area);
      if (i && age <= 24) {
        b.k = 1 - ease((age - 9) / 13);
        const p = live[c.parent.index], d = (p.r + b.r) * (.51 + .65 * ease(age / 22));
        const f = (1 - ease((age - 13) / 11)) * .52;
        const dx = Math.cos(angle(i)), dy = Math.sin(angle(i));
        b.x += (p.x + dx * d - b.x) * f;
        b.y += (p.y + dy * d - b.y) * f;
        p.x -= dx * b.r * f * .089;
        p.y -= dy * b.r * f * .089;
        p.r *= 1 - .035 * b.k;
      }
    }
    const span = 2.8 * size, stride = Math.ceil(2 / span) + 4, bins = new Map();
    for (let pass = 0; pass < 4; pass++) {
      bins.clear();
      for (let i = 0; i < live.length; i++) {
        const a = live[i], c = cells[i];
        const key = Math.floor((a.x + 1) / span) + stride * Math.floor((a.y + 1) / span);
        for (let row = -1; row <= 1; row++) for (let col = -1; col <= 1; col++) {
          const peers = bins.get(key + row * stride + col);
          if (!peers) continue;
          for (const j of peers) {
            const b = live[j], dx = a.x - b.x, dy = a.y - b.y;
            const target = (a.r + b.r) * (count <= 4 ? 1.18 : 1.018) *
              (a.k && j === c.parent.index ? 1 - .4 * a.k : 1);
            if (dx * dx + dy * dy >= target * target) continue;
            const d = Math.max(.00001, Math.hypot(dx, dy));
            const push = .47 * (target - d) / d;
            a.x += dx * push; a.y += dy * push;
            b.x -= dx * push; b.y -= dy * push;
            const loss = 1 - .016 * (1 - d / target);
            a.r *= loss; b.r *= loss;
          }
        }
        if (!bins.has(key)) bins.set(key, []);
        bins.get(key).push(i);
        const wall = Math.hypot(a.x / (1 - a.r), a.y / (aspect - a.r));
        if (wall > 1) { a.x /= wall; a.y /= wall; }
      }
    }
  }
  // Checkpoint long runs more sparsely and replay from the previous checkpoint.
  const spacing = Math.ceil(count * ((stop - start) * steps + 1) / 480000);
  function restore(at) {
    tick = Math.max(end(start), at - at % spacing);
    const s = states.get(tick);
    live = cells.slice(0, s.length / 4).map((_, i) => ({
      x: s[i * 4], y: s[i * 4 + 1], r: s[i * 4 + 2], k: s[i * 4 + 3],
    }));
  }
  function sample(t) {
    const at = Math.max(end(start), Math.min(end(stop), Math.round(t)));
    if (!states.has(at) && tick > at) restore(at);
    while (!states.has(at) && tick < at) {
      advance();
      if (!(tick % spacing) || tick === at) save();
    }
    const s = states.get(at);
    return cells.slice(0, s.length / 4).map((cell, i) => ({
      cell, x: s[i * 4], y: s[i * 4 + 1], r: s[i * 4 + 2], k: s[i * 4 + 3],
    }));
  }
  return { sample, aspect };
}
