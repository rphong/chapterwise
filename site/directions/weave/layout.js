// The Weave: data preparation and layout. Pure functions of the reader's view (site/core/gate.js buildView).
// Nothing here downloads anything, and nothing here knows a chapter past the view it is given.
import { refIds, weight } from "../../core/gate.js";

const LINE_TYPES = new Set(["character", "place", "group"]);
const akey = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export const smooth = (t) => t * t * (3 - 2 * t);

// One record per line (a character, place or group), with what the book does with it in every written chapter.
// state per column: 0 not mentioned, 1 mentioned in passing, 2 on the page (named in the chapter's summary).
export function prepare(view) {
  const chapters = view.chapters.map((c) => c.chapter);
  const nC = chapters.length;
  const colOf = new Map(chapters.map((c, i) => [c, i]));
  const sumRefs = chapters.map((c) => new Set(refIds(view.byChapter.get(c).summary)));
  const lines = [];
  const byId = new Map();
  for (const e of view.entities.values()) {
    if (!LINE_TYPES.has(e.type)) continue;
    const first = colOf.get(e.intro);
    if (first == null) continue;
    const own = new Uint16Array(nC), men = new Uint16Array(nC), state = new Uint8Array(nC);
    for (const f of e.facts) own[colOf.get(f.chapter)]++;
    for (const f of e.mentions) men[colOf.get(f.chapter)]++;
    let on = 0, spoken = 0, last = first;
    for (let i = first; i < nC; i++) {
      state[i] = sumRefs[i].has(e.id) ? 2 : own[i] || men[i] || i === first ? 1 : 0;
      if (state[i] === 2) on++;
      if (state[i]) { spoken++; last = i; }
    }
    const born = view.byChapter.get(e.intro).entities.find((x) => x.id === e.id);
    const names = [{ col: first, chapter: e.intro, name: born?.name ?? e.name }];
    for (const f of e.facts) {
      if (f.slot === "name" && f.alias && akey(f.alias) !== akey(names[names.length - 1].name)) {
        names.push({ col: colOf.get(f.chapter), chapter: f.chapter, name: f.alias });
      }
    }
    const marks = e.facts.filter((f) => f.slot === "status")
      .map((f) => ({ col: colOf.get(f.chapter), chapter: f.chapter, text: f.text }));
    const line = { e, id: e.id, k: lines.length, type: e.type, name: e.name, first, last, own, men, state, on, spoken, names, marks, w: weight(e) };
    lines.push(line);
    byId.set(e.id, line);
  }
  // Runs of written chapters; between two runs is a stretch the wiki has not written yet.
  const runs = [];
  for (let i = 0; i < nC; i++) {
    const r = runs[runs.length - 1];
    if (r && chapters[i] === chapters[r.b] + 1) r.b = i; else runs.push({ a: i, b: i });
  }
  // The reference line: the one the book is hardly ever without. It follows the page instead of placing it.
  const hero = lines.reduce((a, b) => (b.spoken > a.spoken ? b : a), lines[0]);
  const prep = { view, chapters, nC, colOf, lines, byId, runs, hero };
  prep.order = laneOrder(prep);
  return prep;
}

// Lane order. The cost of an order is how far lines have to leave their lanes to meet on the page: for every
// chapter, the distance (in lanes) from each line on the page to the middle line of that page. Lines that
// are only mentioned count a little. Start from reciprocal averaging, then improve by moving single lines.
function laneOrder({ lines, nC, hero }) {
  const n = lines.length;
  const W1 = 0.3;
  const P2 = [], P1 = [];
  for (let i = 0; i < nC; i++) {
    const a = [], b = [];
    for (const l of lines) {
      if (l === hero || l.first > i) continue;
      if (l.state[i] === 2) a.push(l.k); else if (l.state[i] === 1) b.push(l.k);
    }
    P2.push(Int32Array.from(a)); P1.push(Int32Array.from(b));
  }
  const rank = new Float64Array(n);
  const tmp = new Float64Array(64);
  const centre = new Float64Array(nC);
  const centres = () => {
    for (let i = 0; i < nC; i++) {
      const src = P2[i].length ? P2[i] : P1[i];
      const m = Math.min(src.length, 64);
      if (!m) { centre[i] = NaN; continue; }
      for (let j = 0; j < m; j++) tmp[j] = rank[src[j]];
      const s = tmp.subarray(0, m).sort();
      centre[i] = m % 2 ? s[m >> 1] : (s[m / 2 - 1] + s[m / 2]) / 2;
    }
  };
  const cost = () => {
    centres();
    let J = 0;
    for (let i = 0; i < nC; i++) {
      const c = centre[i];
      if (c !== c) continue;
      const a = P2[i], b = P1[i];
      for (let j = 0; j < a.length; j++) J += Math.abs(rank[a[j]] - c);
      for (let j = 0; j < b.length; j++) J += W1 * Math.abs(rank[b[j]] - c);
    }
    return J;
  };
  let order = lines.filter((l) => l !== hero).sort((a, b) => a.first - b.first || a.k - b.k).map((l) => l.k);
  const setRanks = (o) => { for (let r = 0; r < o.length; r++) rank[o[r]] = r; };
  setRanks(order);
  let best = order, bestJ = cost();
  for (let t = 0; t < 50; t++) {
    centres();
    const target = new Float64Array(n);
    for (const k of order) {
      const l = lines[k];
      let sum = 0, tot = 0;
      for (let i = l.first; i < nC; i++) {
        const c = centre[i];
        if (c !== c || !l.state[i]) continue;
        const w = l.state[i] === 2 ? 1 : W1;
        sum += c * w; tot += w;
      }
      target[k] = tot ? 0.85 * (sum / tot) + 0.15 * rank[k] : rank[k];
    }
    order = order.slice().sort((a, b) => target[a] - target[b] || rank[a] - rank[b]);
    setRanks(order);
    const J = cost();
    if (J < bestJ) { bestJ = J; best = order; }
  }
  order = best.slice();
  setRanks(order);
  // Single-line moves, heaviest lines first; each move is kept only if the total gets smaller.
  const heavy = lines.filter((l) => l !== hero).sort((a, b) => b.on - a.on || b.spoken - a.spoken).map((l) => l.k);
  const tryMoves = (ks, win) => {
    for (const k of ks) {
      const from = order.indexOf(k);
      let to = from, J = bestJ;
      const lo = Math.max(0, from - win), hi = Math.min(order.length - 1, from + win);
      for (let p = lo; p <= hi; p++) {
        if (p === from) continue;
        // ranks after moving k from `from` to `p`
        if (p > from) { for (let r = from; r < p; r++) rank[order[r + 1]] = r; } else { for (let r = from; r > p; r--) rank[order[r - 1]] = r; }
        rank[k] = p;
        const j = cost();
        if (j < J - 1e-9) { J = j; to = p; }
        setRanksRange(order, Math.min(from, p), Math.max(from, p));
      }
      if (to !== from) { order.splice(from, 1); order.splice(to, 0, k); setRanks(order); bestJ = J; }
    }
  };
  const setRanksRange = (o, a, b) => { for (let r = a; r <= b; r++) rank[o[r]] = r; };
  tryMoves(heavy.slice(0, 70), n);
  tryMoves(heavy, 16);
  tryMoves(heavy.slice(0, 70), n);
  tryMoves(heavy, 16);
  // The reference line rests in the middle of the pages it has been on.
  centres();
  const cs = [...centre].filter((c) => c === c).sort((a, b) => a - b);
  const at = cs.length ? Math.round(cs[cs.length >> 1]) : order.length >> 1;
  const out = order.map((k) => lines[k]);
  out.splice(Math.min(out.length, Math.max(0, at)), 0, hero);
  out.cost = bestJ;
  return out;
}

// Positions for every line at every written chapter, in pixels along the lane axis. 0 is the reference
// line's own lane. Only lines the book has introduced by a chapter take up lanes in it, so the drawing
// widens as the cast grows. opts: lane (px between resting lanes), slot (px between lines on the page),
// follow (how quickly the page moves to its lines), travel(line) -> 0..1 (level of detail by importance).
export function layout(prep, opts = {}) {
  const { nC, lines, order, hero } = prep;
  const lane = opts.lane ?? 3, slot = opts.slot ?? 5;
  const travel = opts.travel ?? (() => 1);
  const follow = opts.follow ?? 1;
  const pos = new Map(lines.map((l) => [l.id, new Float32Array(nC)]));
  const rest = new Map(lines.map((l) => [l.id, new Float32Array(nC)]));
  const centre = new Float32Array(nC);
  const span = new Float32Array(nC * 2);
  const page = [];
  const stats = { trips: 0, travelPx: 0, members: 0 };
  const lastOn = new Map(); // line id -> { col, u } of its last time on the page
  let c0 = 0;
  for (let i = 0; i < nC; i++) {
    const alive = order.filter((l) => l.first <= i);
    const h = alive.indexOf(hero);
    const base = h >= 0 ? h : (alive.length - 1) / 2;
    alive.forEach((l, k) => { rest.get(l.id)[i] = (k - base) * lane; });
    span[i * 2] = (0 - base) * lane; span[i * 2 + 1] = (alive.length - 1 - base) * lane;
    const members = alive.filter((l) => l.state[i] === 2);
    // Where the page is: the weighted median lane of the lines on it, leaving out the reference line.
    const others = members.filter((l) => l !== hero).map((l) => ({ u: rest.get(l.id)[i], w: 1 + l.own[i] })).sort((a, b) => a.u - b.u);
    let target = i ? centre[i - 1] : 0;
    if (others.length) {
      const total = others.reduce((s, o) => s + o.w, 0);
      let acc = 0;
      for (const o of others) { acc += o.w; if (acc >= total / 2) { target = o.u; break; } }
    }
    c0 = i ? c0 + follow * (target - c0) : target;
    centre[i] = c0;
    page.push(members);
    members.forEach((l, k) => {
      const r = rest.get(l.id)[i];
      const u = r + ((c0 + (k - (members.length - 1) / 2) * slot) - r) * travel(l);
      pos.get(l.id)[i] = u;
      const prev = lastOn.get(l.id);
      if (!prev || prev.col !== i - 1) stats.trips++;
      stats.travelPx += Math.abs(u - r); stats.members++;
      lastOn.set(l.id, { col: i, u });
    });
    for (const l of alive) {
      if (l.state[i] === 2) continue;
      const r = rest.get(l.id)[i];
      const prev = lastOn.get(l.id);
      const age = prev ? i - prev.col : 99;
      const g = age === 1 ? 0.3 : age === 2 ? 0.08 : 0;
      pos.get(l.id)[i] = g ? r + (prev.u - r) * g : r;
    }
  }
  return { pos, rest, centre, span, page, stats, lane, slot };
}
