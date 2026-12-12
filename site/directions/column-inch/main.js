// The Column Inch: the refresher is one page of fixed size. Pull the rule under a name to buy it more of the
// page; a clamped line never moves, and everything else recomposes around it. All words come from the reader's
// view (site/core/wiki.js) or are interface copy. Layout is real (type.js); which line is clamped and which
// rule is pulled are staged per frame (see DESIGN.md).
import { Wiki, position } from "../../core/wiki.js";
import { synopsisFor, rangeText, weight, REF } from "../../core/gate.js";
import { Measure, style, words, setPara } from "./type.js";

const Q = new URLSearchParams(location.search);
const SID = Q.get("series") || position.series() || "lotm";
const RAW = Q.get("frame");
const FRAME = ["1", "2", "3", "4"].includes(RAW) ? Number(RAW) : 0;
const FORCE_FIRST = RAW === "first";
const NS = "http://www.w3.org/2000/svg";
const wiki = new Wiki("../../data");
const fmt = (n) => Number(n).toLocaleString("en-US");
const $ = (s) => document.querySelector(s);
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);

// Staged frames, reader at 279: the clamped line, and which rule is pulled how far.
const SAMPLE_PIN = "c0279-10";
const STAGES = {
  1: { lead: "klein-moretti", stop: 0 },
  2: { lead: "klein-moretti", stop: 1, held: true },
  3: { lead: "klein-moretti", stop: 2 },
  4: { lead: "klein-moretti", stop: 2, sub: "mike-joseph" },
};

let M; // measurer
let view; // the reader's view
let manifest;

function el(tag, attrs = {}, parent = null, text = null) {
  const n = document.createElementNS(NS, tag);
  for (const k in attrs) if (attrs[k] != null) n.setAttribute(k, attrs[k]);
  if (text != null) n.textContent = text;
  if (parent) parent.appendChild(n);
  return n;
}
const ready = () => requestAnimationFrame(() => requestAnimationFrame(() => { document.documentElement.dataset.cwReady = "1"; }));

// ---------- geometry ----------
function geometry() {
  const W = innerWidth;
  const H = innerHeight;
  if (W < 760) {
    const page = { x0: 10, y0: 78, x1: W - 10, y1: H - 66 };
    return {
      phone: true, W, H, vb: [W, H], page,
      cols: [{ x0: page.x0 + 20, x1: page.x1 - 20, kind: "broad" }],
      slip: { x0: page.x0 + 11, x1: page.x1 - 11, y0: page.y0 + 14, pad: 14 },
      clamp: { cx: W / 2, w: 176, h: 40 },
      foldH: 70, bottomPad: 14,
      page2: (f) => ({ x0: page.x0 + 6, y0: page.y1 + 2, x1: page.x1 - 6, y1: page.y1 + 12 }),
    };
  }
  const page = { x0: 40, y0: 84, x1: 960, y1: 832 };
  return {
    phone: false, W: 1440, H: 900, vb: [1440, 900], page,
    cols: [
      { x0: 78, x1: 494, kind: "broad" },
      { x0: 524, x1: 708, kind: "narrow" },
      { x0: 738, x1: 922, kind: "narrow" },
    ],
    slip: { x0: 508, x1: 938, y0: 104, pad: 18 },
    clamp: { cx: 723, w: 206, h: 46 },
    foldH: 0, bottomPad: 26,
    page2: (f) => (f === 4 ? { x0: 960, y0: 84, x1: 1880, y1: 832 } : { x0: 1168, y0: 96, x1: 2088, y1: 844 }),
  };
}

// ---------- type styles ----------
function styles(phone) {
  if (phone) {
    return {
      broad: {
        name: style("pn", { size: 33, weight: 800, lh: 36, track: -0.012 }),
        body: style("pb", { size: 19, lh: 25.5 }),
        date: style("pd", { size: 15.5, italic: true, weight: 600, fill: "var(--soft)" }),
        label: style("pl", { size: 15, italic: true, lh: 22, fill: "var(--soft)" }),
        notch: style("pk", { size: 15.5, italic: true, weight: 650 }),
        nameGap: 7, paraGap: 10, ruleGap: 20, ruleAfter: 26, blockGap: 26, dip: { w: 128, d: 44, stroke: 5 },
      },
      slip: {
        name: style("sn", { size: 24, weight: 700, lh: 28 }),
        body: style("sb", { size: 18, lh: 24 }),
        date: style("sd", { size: 14.5, italic: true, weight: 600, fill: "var(--soft)" }),
        nameGap: 5,
      },
    };
  }
  return {
    broad: {
      name: style("dn", { size: 48, weight: 800, lh: 52, track: -0.015 }),
      body: style("db", { size: 23, lh: 31.5 }),
      date: style("dd", { size: 18, italic: true, weight: 600, fill: "var(--soft)" }),
      label: style("dl", { size: 17.5, italic: true, lh: 25, fill: "var(--soft)" }),
      notch: style("dk", { size: 16.5, italic: true, weight: 650 }),
      nameGap: 8, paraGap: 12, ruleGap: 22, ruleAfter: 30, blockGap: 30, dip: { w: 132, d: 48, stroke: 6 },
    },
    narrow: {
      name: style("nn", { size: 25, weight: 800, lh: 28, track: -0.01 }),
      body: style("nb", { size: 17.5, lh: 23.5 }),
      date: style("nd", { size: 14.5, italic: true, weight: 600, fill: "var(--soft)" }),
      label: style("nl", { size: 14.5, italic: true, lh: 20, fill: "var(--soft)" }),
      notch: style("nk", { size: 14.5, italic: true, weight: 650 }),
      nameGap: 5, paraGap: 8, ruleGap: 16, ruleAfter: 22, blockGap: 24, dip: { w: 96, d: 34, stroke: 4 },
    },
    slip: {
      name: style("sn", { size: 28, weight: 700, lh: 32 }),
      body: style("sb", { size: 20, lh: 27 }),
      date: style("sd", { size: 16, italic: true, weight: 600, fill: "var(--soft)" }),
      nameGap: 6,
    },
  };
}

// ---------- words from the view ----------
function runsOf(text, st) {
  const out = [];
  let last = 0;
  for (const m of String(text).matchAll(REF)) {
    if (m.index > last) out.push({ text: text.slice(last, m.index), st });
    const e = view.entities.get(m[1]);
    out.push({ text: m[2] ?? (e ? e.name : m[1].replace(/-/g, " ")), st, link: e ? e.id : null });
    last = m.index + m[0].length;
  }
  if (last < String(text).length) out.push({ text: String(text).slice(last), st });
  return out;
}
const TITLES = /^(Miss|Mr\.?|Mrs\.?|Ms\.?|Sir|Lady|Lord|Madam|Ma'am|Dr\.?|The)$/i;
const shortName = (e) => {
  const first = e.name.split(/\s+/)[0];
  return TITLES.test(first) ? e.name : first;
};
const newestFacts = (e, n) => e.facts.slice().sort((a, b) => b.chapter - a.chapter || b.order - a.order).slice(0, n);
const span = (p) => (p.from === p.to ? `${p.from}` : `${p.from}–${p.to}`);

// The page's names: the newest names in the view (seen in the last two written chapters), most present first.
function newestNames(skip) {
  const top = view.chapters.length ? view.chapters[view.chapters.length - 1].chapter : 0;
  return [...view.entities.values()]
    .filter((e) => e.type === "character" && e.facts.length && e.lastSeen >= top - 1 && !skip.has(e.id))
    .sort((a, b) => b.lastSeen - a.lastSeen || weight(b) - weight(a));
}

// A block's parts at a type size: name, then dated facts or a dated story piece.
function partsFor(b, S) {
  const parts = [{ runs: [{ text: b.e.name, st: S.name, link: b.e.id }], st: S.name, gap: S.nameGap, role: "name" }];
  if (b.kind === "story") {
    parts.push({ runs: [{ text: `Story so far · ${span(b.piece)}`, st: S.label }], st: S.label, gap: 6, role: "label" });
    parts.push({ runs: runsOf(b.piece.text, S.body), st: S.body, gap: S.paraGap, role: "piece" });
  } else {
    for (const f of b.facts) {
      parts.push({ runs: [{ text: `Ch ${f.chapter} — `, st: S.date }, ...runsOf(f.text, S.body)], st: S.body, gap: S.paraGap, role: "fact", fact: f });
      if (f.correctedBy) {
        const c = f.correctedBy;
        parts.push({ runs: [{ text: `Contradicted in ch ${c.chapter} — `, st: S.date }, ...runsOf(c.text, S.body)], st: S.body, gap: S.paraGap, role: "fact", fact: c });
      }
    }
  }
  return parts;
}
function factsBlock(e, n, o = {}) {
  return { key: e.id, e, kind: "facts", facts: newestFacts(e, n), ...o };
}
function storyBlock(e, o = {}) {
  const syn = synopsisFor(e);
  const piece = syn.pieces[syn.pieces.length - 1];
  if (!piece) return factsBlock(e, 2, o);
  const earlier = syn.pieces[syn.pieces.length - 2];
  return { key: e.id, e, kind: "story", piece, earlier, ...o };
}

function compose(st) {
  const pinFact = st.pin ? view.facts.get(st.pin) : null;
  const pinE = pinFact ? view.entities.get(pinFact.about) : null;
  const skip = new Set(pinE ? [pinE.id] : []);
  const list = newestNames(skip);
  const lead = view.entities.get(st.lead) ?? list[0];
  const sub = st.sub ? view.entities.get(st.sub) : null;
  const blocks = [];
  if (sub) blocks.push(factsBlock(sub, 2, { rule: `More on ${shortName(sub)}`, pulled: true }));
  if (lead) {
    if (st.stop === 2) {
      const sb = storyBlock(lead, { split: !sub, pulled: !sub, span: !sub && !geo.phone, linkRule: sub ? null : firstLinkedName(lead) });
      if (!sub && sb.earlier) sb.rule = `Earlier, ${span(sb.earlier)}`;
      blocks.push(sb);
    } else {
      blocks.push(factsBlock(lead, st.stop === 1 ? 2 : 1, { rule: `More on ${shortName(lead)}`, pulled: true, held: !!st.held }));
    }
  }
  for (const e of list) if (e.id !== lead?.id && e.id !== sub?.id) blocks.push(factsBlock(e, 1));
  return { pinFact, pinE, blocks };
}
// The first person linked in a name's newest story piece gets a small rule of their own.
function firstLinkedName(e) {
  const piece = synopsisFor(e).pieces.at(-1);
  if (!piece) return null;
  for (const m of piece.text.matchAll(REF)) {
    const x = view.entities.get(m[1]);
    if (x && x.id !== e.id && x.type === "character" && x.facts.length) return x.id;
  }
  return null;
}

// ---------- layout ----------
const rectEx = (x0, y0, x1, y1, pad) => (ya, yb) => (yb > y0 - pad && ya < y1 + pad ? [x0 - pad, x1 + pad] : null);

// A rule with a dip the thumb can take, its label hanging under the dip. hook: the dip sits at the rule's end,
// across the gutter, so the bend pushes type in the next column too.
function makeRule(col, y, S, { hook, held, label, pulled }) {
  const w = S.dip.w;
  const d = S.dip.d * (held ? 1.2 : 1);
  const text = label ? (held ? "Latest" : label) : null;
  const lw = text ? M.w(text, S.notch) : 0;
  const xc = hook ? col.x1 - 4 : col.x0 + 0.63 * (col.x1 - col.x0);
  const xa = xc - w / 2;
  const xb = xc + w / 2;
  // at rest the label hangs under the dip; while held it sits beside the thumb, at the rule
  const side = held ? (!hook && xb + 10 + lw <= col.x1 + 4 ? "right" : "left") : "under";
  const lx = side === "under" ? xc : side === "right" ? xb + 10 : xa - 10;
  const ly0 = side === "under" ? y + d + 5 : y + 7;
  const ly1 = ly0 + S.notch.size * 1.2;
  const lx0 = side === "under" ? lx - lw / 2 : side === "right" ? lx : lx - lw;
  const x1 = hook ? xb : col.x1;
  const k = held ? 0.34 : 0.27;
  const path = `M${col.x0},${y} L${xa},${y} C${xa + w * k},${y} ${xc - w * 0.3},${y + d} ${xc},${y + d} C${xc + w * 0.3},${y + d} ${xb - w * k},${y} ${xb},${y}${hook ? "" : ` L${x1},${y}`}`;
  // sample the dip for the exclusion
  const pts = [];
  const bez = (p0, p1, p2, p3, t) => (1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t * t * p2 + t ** 3 * p3;
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    pts.push([bez(xa, xa + w * k, xc - w * 0.3, xc, t), bez(y, y, y + d, y + d, t)]);
    pts.push([bez(xc, xc + w * 0.3, xb - w * k, xb, t), bez(y + d, y + d, y, y, t)]);
  }
  const pad = 10;
  const ex = (ya, yb) => {
    let lo = Infinity;
    let hi = -Infinity;
    if (!(yb < y - 2 || ya > y + d + pad)) {
      for (const [px, py] of pts) if (py >= ya - pad) { lo = Math.min(lo, px - pad); hi = Math.max(hi, px + pad); }
    }
    if (text && yb > ly0 - pad && ya < ly1 + pad) { lo = Math.min(lo, lx0 - pad); hi = Math.max(hi, lx0 + lw + pad); }
    return lo <= hi ? [lo, hi] : null;
  };
  const bottom = Math.max(y + d, text ? ly1 : 0);
  return { y, d, xa, xb, xc, x0: col.x0, x1, path, ex, label: text, held, hook, stroke: S.dip.stroke, pulled, ly0, ly1, lw, lx, side, nst: S.notch, bottom };
}

// Set a block into a column from line top y. Returns null when it does not fit whole (unless split).
function setBlock(b, col, y, ex, yMax, S, { split = false } = {}) {
  const parts = partsFor(b, S);
  const shape = { x0: col.x0, x1: col.x1, ex };
  const out = { key: b.key, b, col, S, top: y, lines: [] };
  let yy = y;
  for (const [pi, p] of parts.entries()) {
    const ws = words(p.runs, M);
    // a name is set whole: it moves down past an obstacle rather than split around it
    const nameW = ws.reduce((s, w, i) => s + w.w + (i ? ws[i - 1].sp : 0), 0);
    const minW = p.role === "name" ? Math.min(col.x1 - col.x0, nameW + 1) : 56;
    const r = setPara(ws, shape, yy, p.st.lh, yMax, { minW });
    for (const ln of r.lines) Object.assign(ln, { st: p.st, part: pi, role: p.role, key: b.key });
    out.lines.push(...r.lines);
    if (r.next < ws.length) {
      if (!split || out.lines.filter((l) => l.role === "piece").length < 3) return null;
      out.cut = true;
      out.bottom = r.y;
      out.next = r.y;
      return out;
    }
    yy = r.y + p.gap;
  }
  out.bottom = yy - parts[parts.length - 1].gap;
  out.next = out.bottom + S.blockGap;
  if (b.rule) {
    const ry = out.bottom + S.ruleGap;
    const rule = makeRule(col, ry, S, { hook: col.kind === "broad" && !geo.phone, held: b.held, label: b.rule, pulled: b.pulled });
    if (rule.bottom + 8 > yMax) return null;
    out.rule = rule;
    out.next = ry + S.ruleAfter;
  }
  return out;
}

// Flow blocks into pages of columns, first fit, so a page is always full. A block moves whole: if it fits
// nowhere on a page it waits for the next page while later blocks may still fill this one. A pulled story may
// be cut, with a page turn.
function flow(blocks, pages, St, p0 = 0) {
  const placed = [];
  let queue = blocks.slice();
  for (let p = 0; p < pages.length && queue.length; p++) {
    const pg = pages[p];
    const first = p + p0 === 0;
    const fill = pg.cols.map((c) => c.y0);
    let ci = 0;
    const wait = [];
    for (const b of queue) {
      let done = null;
      // a pulled story on a wide page takes two columns' measure, around whatever is clamped there
      if (b.span && first && pg.cols.length > 1 && fill[1] === pg.cols[1].y0) {
        const sc = { ...pg.cols[0], x1: pg.cols[1].x1, span: [0, 1] };
        const r = setBlock(b, sc, fill[0], pg.ex, sc.y1, St[sc.kind]);
        if (r) done = r;
      }
      for (let c = 0; c < pg.cols.length && !done; c++) {
        const col = pg.cols[c];
        const r = setBlock(b, col, fill[c], pg.ex, col.y1, St[col.kind]);
        if (r) { done = r; ci = c; }
      }
      if (!done && b.split && first) {
        const col = pg.cols[ci];
        const r = setBlock(b, col, fill[ci], pg.ex, col.y1, St[col.kind], { split: true });
        if (r) done = r;
      }
      if (done) {
        placed.push({ page: p + p0, ci: done.col.span ? done.col.span[0] : pg.cols.indexOf(done.col), set: done });
        for (const c of done.col.span ?? [pg.cols.indexOf(done.col)]) fill[c] = done.next;
        if (done.rule) pg.ex.push(done.rule.ex);
        if (done.cut) wait.push({ ...b, cont: true });
      } else wait.push(b);
    }
    queue = wait;
  }
  return { placed, rest: queue };
}

// A pull from rest to the first stop is a local trade: every passage keeps its column and its order, the pulled
// one grows in place, and whatever then no longer fits whole in its column leaves for the top of the next page.
function flowKept(blocks, pages, St, prev) {
  const pg = pages[0];
  const fill = pg.cols.map((c) => c.y0);
  const placed = [];
  const leaving = [];
  const byKey = new Map(blocks.map((b) => [b.key, b]));
  const was = prev.placed.filter((q) => q.page === 0).sort((a, b) => a.ci - b.ci || a.set.top - b.set.top);
  for (const q of was) {
    const b = byKey.get(q.set.key);
    if (!b) continue;
    const col = pg.cols[q.ci];
    const r = setBlock(b, col, fill[q.ci], pg.ex, col.y1, St[col.kind]);
    if (r) {
      placed.push({ page: 0, ci: q.ci, set: r });
      fill[q.ci] = r.next;
      if (r.rule) pg.ex.push(r.rule.ex);
    } else leaving.push({ b, ci: q.ci });
  }
  const kept = new Set(was.map((q) => q.set.key));
  const more = flow([...leaving.map((x) => x.b), ...blocks.filter((b) => !kept.has(b.key))], pages.slice(1), St, 1);
  return { placed: [...placed, ...more.placed], rest: more.rest, leaving };
}

let geo;
function pagesFor(G, St, slipBottom, yMax1, f) {
  const slipEx = rectEx(G.slip.x0, G.slip.y0, G.slip.x1, slipBottom, G.slip.pad);
  const p1 = {
    cols: G.cols.map((c) => ({ ...c, y0: G.phone || c.kind !== "broad" ? slipBottom + (G.phone ? 26 : 30) : G.page.y0 + 34, y1: yMax1 })),
    ex: [slipEx],
  };
  const p2g = G.page2(f);
  const dx = p2g.x0 - G.page.x0;
  const p2 = {
    cols: G.cols.map((c) => ({ ...c, x0: c.x0 + dx, x1: c.x1 + dx, y0: p2g.y0 + (G.phone ? 34 : 74), y1: p2g.y1 - G.bottomPad })),
    ex: [],
  };
  return [p1, p2];
}

function layoutState(st, f, P = null) {
  const G = geo;
  const St = styles(G.phone);
  const comp = compose(st);
  const slip = comp.pinFact ? setSlip(comp, G, St) : null;
  const slipBottom = slip ? slip.bottom : G.slip.y0 - 30;
  const full = G.page.y1 - G.bottomPad;
  const pages = pagesFor(G, St, slipBottom, full, f);
  const kept = !!P && !G.phone && st.stop === 1 && P.st.stop === 0 && st.lead === P.st.lead && !st.sub && !P.st.sub;
  const res = kept ? flowKept(comp.blocks, pages, St, P.res) : flow(comp.blocks, pages, St);
  return { st, comp, slip, pages, res, St, f, full, kept };
}
// Lay out again with the page's foot given over to a fold (phone).
function withFold(L) {
  const G = geo;
  const pages = pagesFor(G, L.St, L.slip ? L.slip.bottom : G.slip.y0 - 30, G.page.y1 - G.foldH - 6, L.f);
  return { ...L, pages, res: flow(L.comp.blocks, pages, L.St), folded: true };
}

function setSlip(comp, G, St) {
  const S = St.slip;
  const pad = G.phone ? 14 : 18;
  const col = { x0: G.slip.x0 + pad, x1: G.slip.x1 - pad };
  const top = G.slip.y0 + (G.phone ? 30 : 34);
  const f = comp.pinFact;
  const parts = [
    { runs: [{ text: comp.pinE.name, st: S.name, link: comp.pinE.id }], st: S.name, gap: S.nameGap },
    { runs: [{ text: `Ch ${f.chapter} — `, st: S.date }, ...runsOf(f.text, S.body)], st: S.body, gap: 0 },
  ];
  const lines = [];
  let y = top;
  for (const p of parts) {
    const r = setPara(words(p.runs, M), { x0: col.x0, x1: col.x1, ex: [] }, y, p.st.lh, 9999);
    for (const ln of r.lines) Object.assign(ln, { st: p.st, key: "pin" });
    lines.push(...r.lines);
    y = r.y + p.gap;
  }
  return { lines, bottom: y + (G.phone ? 14 : 18), top: G.slip.y0 };
}

// ---------- drawing ----------
function defs(svg) {
  const d = el("defs", {}, svg);
  const grad = (id, stops, attrs = { x1: 0, y1: 0, x2: 0, y2: 1 }) => {
    const g = el("linearGradient", { id, ...attrs }, d);
    for (const [o, c, a = 1] of stops) el("stop", { offset: o, "stop-color": c, "stop-opacity": a }, g);
  };
  grad("cobalt", [[0, "#5574ff"], [0.18, "#2f52f0"], [0.7, "#1b3bd0"], [1, "#122a9c"]]);
  grad("hinge", [[0, "#8ea2ff"], [0.5, "#2140d6"], [1, "#0f247f"]]);
  grad("foldShade", [[0, "#000", 0], [0.5, "#000", 0.06], [1, "#000", 0.24]]);
  grad("roll", [[0, "#000", 0.04], [0.4, "#fff", 0.45], [0.72, "#000", 0.16], [1, "#000", 0.42]]);
  grad("spine", [[0, "#000", 0], [0.5, "#000", 0.18], [1, "#000", 0]], { x1: 0, y1: 0, x2: 1, y2: 0 });
  grad("curl", [[0, "#ffffff"], [0.45, "#dedbd2"], [1, "#a8a49a"]], { x1: 0, y1: 0, x2: 1, y2: 1 });
  for (const [id, s] of [["blur3", 3], ["blur6", 6], ["blur12", 12]]) {
    const f = el("filter", { id, x: "-30%", y: "-30%", width: "160%", height: "160%" }, d);
    el("feGaussianBlur", { stdDeviation: s }, f);
  }
  const lift = el("filter", { id: "lift", x: "-20%", y: "-20%", width: "140%", height: "160%" }, d);
  el("feDropShadow", { dx: 3, dy: 12, stdDeviation: 7, "flood-color": "#1a1c22", "flood-opacity": 0.32 }, lift);
  // paper grain: seeded noise in a small tile
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const x = c.getContext("2d");
  const img = x.createImageData(128, 128);
  let s = 20261212;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 120 + rnd() * 135;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 26 + rnd() * 30;
  }
  x.putImageData(img, 0, 0);
  const pat = el("pattern", { id: "grain", width: 128, height: 128, patternUnits: "userSpaceOnUse" }, d);
  el("image", { href: c.toDataURL(), width: 128, height: 128 }, pat);
}

function drawSheet(g, p, { shade = 0 } = {}) {
  const w = p.x1 - p.x0;
  const h = p.y1 - p.y0;
  el("rect", { x: p.x0 + 2, y: p.y0 + 10, width: w, height: h, fill: "#0b0c10", opacity: 0.55, filter: "url(#blur12)" }, g);
  el("rect", { x: p.x0, y: p.y0, width: w, height: h, class: "paper" }, g);
  el("rect", { x: p.x0, y: p.y0, width: w, height: h, fill: "url(#grain)", class: "grain" }, g);
  if (shade) el("rect", { x: p.x0, y: p.y0, width: w, height: h, fill: "#000", opacity: shade }, g);
}

function drawLine(g, ln, extra = {}) {
  const base = ln.y + ln.lh * 0.5 + ln.st.size * 0.34;
  const t = el("text", { y: base.toFixed(2), ...extra }, g);
  for (const seg of ln.segs) {
    for (const { wd, x } of seg.words) {
      let first = true;
      for (const fr of wd.frags) {
        const a = { "font-size": fr.st.size, "font-weight": fr.st.weight };
        if (fr.st.italic) a["font-style"] = "italic";
        if (fr.st.track) a["letter-spacing"] = `${fr.st.track}em`;
        if (first) a.x = x.toFixed(2);
        const ts = el("tspan", a, t, fr.t);
        if (!extra.fill) ts.style.fill = fr.st.fill;
        if (fr.link) ts.dataset.link = fr.link;
        first = false;
      }
    }
  }
  return t;
}
const lineRect = (ln) => {
  const xs = ln.segs.flatMap((s) => [s.words[0].x, s.end]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: ln.y, y1: ln.y + ln.lh };
};

// Where each word of a linked name sits (for a name's own small rule).
function linkSpans(set, id) {
  const out = [];
  for (const ln of set.lines) {
    for (const seg of ln.segs) {
      let cur = null;
      for (const { wd, x } of seg.words) {
        let fx = x;
        for (const fr of wd.frags) {
          if (fr.link === id) {
            if (!cur) { cur = { x0: fx, x1: fx + fr.w, ln }; out.push(cur); } else cur.x1 = fx + fr.w;
          } else if (cur && fr.t.trim()) cur = null;
          fx += fr.w;
        }
      }
    }
  }
  return out;
}

function drawRule(g, r) {
  el("path", { d: r.path, fill: "none", stroke: "rgba(8,14,60,.28)", "stroke-width": r.stroke + 1, transform: "translate(1.5,4)", filter: "url(#blur3)", "stroke-linecap": "round" }, g);
  el("path", { d: r.path, fill: "none", stroke: "var(--cobalt)", "stroke-width": r.stroke, "stroke-linecap": "round", "stroke-linejoin": "round", class: "rule" }, g);
  el("path", { d: r.path, fill: "none", stroke: "rgba(255,255,255,.35)", "stroke-width": 1.2, transform: `translate(0,${-r.stroke * 0.22})` }, g);
  if (r.label) {
    const anchor = r.side === "under" ? "middle" : r.side === "right" ? "start" : "end";
    const t = el("text", { x: r.lx, y: (r.ly0 + r.nst.size * 0.95).toFixed(1), "text-anchor": anchor, class: "notch-label" }, g, r.label);
    t.setAttribute("font-size", r.nst.size);
  }
  if (r.held) {
    // where the thumb holds the rule down
    const cy = r.y + r.d * 0.7;
    el("circle", { cx: r.xc + 2, cy: cy + 5, r: 25, fill: "#0b1240", opacity: 0.25, filter: "url(#blur6)" }, g);
    el("circle", { cx: r.xc, cy, r: 24, fill: "rgba(36,42,64,.13)", stroke: "rgba(36,42,64,.42)", "stroke-width": 1.5 }, g);
  }
  // the thumb's target
  return el("rect", { x: r.xa - 6, y: r.y - 18, width: r.xb - r.xa + 12, height: r.bottom - r.y + 30, fill: "transparent", class: "grip", role: "button", tabindex: 0, "aria-label": r.label ?? "Pull" }, g);
}

function drawClamp(g, G, slipTop, label) {
  const { cx, w, h } = G.clamp;
  const x0 = cx - w / 2;
  const x1 = cx + w / 2;
  const top = slipTop - h * 0.42;
  const bot = top + h;
  el("rect", { x: x0 + 6, y: top + 10, width: w - 6, height: h - 4, rx: 9, fill: "#0b1236", opacity: 0.42, filter: "url(#blur6)" }, g);
  // wire handle
  const hy = top + 5;
  el("path", { d: `M${x0 + 22},${hy} C${x0 + 16},${hy - 30} ${x1 - 16},${hy - 30} ${x1 - 22},${hy}`, fill: "none", stroke: "#0d1640", "stroke-width": 4.6, "stroke-linecap": "round", opacity: 0.5, transform: "translate(1,3)", filter: "url(#blur3)" }, g);
  el("path", { d: `M${x0 + 22},${hy} C${x0 + 16},${hy - 30} ${x1 - 16},${hy - 30} ${x1 - 22},${hy}`, fill: "none", stroke: "#b9c3d6", "stroke-width": 3.4, "stroke-linecap": "round" }, g);
  el("path", { d: `M${x0 + 22},${hy} C${x0 + 16},${hy - 30} ${x1 - 16},${hy - 30} ${x1 - 22},${hy}`, fill: "none", stroke: "#ffffff", "stroke-width": 1, "stroke-linecap": "round", opacity: 0.7, transform: "translate(-0.6,-0.8)" }, g);
  // jaw plate
  const r = 10;
  el("path", {
    d: `M${x0 + 4},${top + 4} L${x1 - 4},${top + 4} L${x1},${bot - r} Q${x1},${bot} ${x1 - r},${bot} L${x0 + r},${bot} Q${x0},${bot} ${x0},${bot - r} Z`,
    fill: "url(#cobalt)",
  }, g);
  el("rect", { x: x0 + 2, y: top, width: w - 4, height: 11, rx: 5.5, fill: "url(#hinge)" }, g);
  el("line", { x1: x0 + 10, x2: x1 - 10, y1: top + 14.5, y2: top + 14.5, stroke: "rgba(255,255,255,.4)", "stroke-width": 1 }, g);
  el("line", { x1: x0 + 8, x2: x1 - 8, y1: bot - 1.5, y2: bot - 1.5, stroke: "rgba(0,0,30,.35)", "stroke-width": 2 }, g);
  const t = el("text", { x: cx, y: top + h * 0.7, "text-anchor": "middle", class: "clamp-label" }, g, label);
  t.setAttribute("font-size", G.phone ? 12.5 : 13.5);
}

function drawSlip(g, G, slip, label) {
  const { x0, x1 } = G.slip;
  el("rect", { x: x0 + 1, y: slip.top + 3, width: x1 - x0, height: slip.bottom - slip.top, fill: "#1a1a1a", opacity: 0.22, filter: "url(#blur3)" }, g);
  el("rect", { x: x0, y: slip.top, width: x1 - x0, height: slip.bottom - slip.top, class: "slip" }, g);
  for (const ln of slip.lines) drawLine(g, ln);
  drawClamp(g, G, slip.top, label);
}

// The page's foot rolling over onto the next page (phone): the passage that pays, before it goes.
function drawFold(g, G, L, out, { undo = null } = {}) {
  const p = G.page;
  const y0 = p.y1 - G.foldH;
  const col = G.cols[0];
  const w = p.x1 - p.x0;
  el("rect", { x: p.x0, y: y0, width: w, height: G.foldH, fill: "url(#foldShade)" }, g);
  el("line", { x1: p.x0, x2: p.x1, y1: y0, y2: y0, stroke: "rgba(0,0,0,.22)", "stroke-width": 1 }, g);
  el("line", { x1: p.x0, x2: p.x1, y1: y0 + 1.2, y2: y0 + 1.2, stroke: "rgba(255,255,255,.8)", "stroke-width": 1.2 }, g);
  const S = L.St.broad;
  const what = out.b.kind === "story" ? span(out.b.piece) : `${out.b.facts[0].chapter}`;
  const label = el("text", { x: col.x0, y: y0 + 22, class: "fold-label" }, g, `${out.b.e.name} · ${what} · next page`);
  label.setAttribute("font-size", 14.5);
  if (undo) {
    const fo = el("foreignObject", { x: col.x0 - 2, y: y0 + 29, width: 220, height: 50 }, g);
    fo.innerHTML = `<button xmlns="http://www.w3.org/1999/xhtml" class="undo" type="button">${esc(undo)}</button>`;
  } else {
    // the outgoing passage's first line, already bending over the edge
    const parts = partsFor(out.b, S);
    const body = parts.find((q) => q.role !== "name" && q.role !== "label") ?? parts[0];
    const r = setPara(words(body.runs, M), { x0: col.x0, x1: col.x1, ex: [] }, 0, body.st.lh, 999);
    const ln = r.lines[0];
    Object.assign(ln, { st: body.st });
    const gg = el("g", { transform: `translate(0,${y0 + 31}) scale(1,0.74)`, opacity: 0.8 }, g);
    drawLine(gg, ln);
  }
  // the rounded edge where the paper turns under
  el("rect", { x: p.x0, y: p.y1 - 12, width: w, height: 12, fill: "url(#roll)" }, g);
}

// A dog-ear at the page's foot: the story runs on overleaf.
function drawTurn(g, G, text) {
  const p = G.page;
  const s = G.phone ? 54 : 64;
  const x = p.x1;
  const y = p.y1;
  el("path", { d: `M${x - s},${y} L${x},${y - s} L${x},${y} Z`, fill: "#26282e" }, g);
  el("path", { d: `M${x - s},${y} L${x},${y - s} L${x - s * 0.84},${y - s * 0.84} Z`, fill: "url(#curl)" }, g);
  el("path", { d: `M${x - s},${y} L${x},${y - s}`, stroke: "rgba(0,0,0,.18)", "stroke-width": 1 }, g);
  const t = el("text", { x: x - s - 12, y: y - 18, "text-anchor": "end", class: "turn-label" }, g, text);
  t.setAttribute("font-size", G.phone ? 14.5 : 16);
}

function drawPlaced(g, placed, page, { skip = null } = {}) {
  const grips = [];
  for (const { page: pg, set } of placed) {
    if (pg !== page || set === skip) continue;
    const bg = el("g", { "data-key": set.key }, g);
    for (const ln of set.lines) drawLine(bg, ln);
    if (set.rule) grips.push([drawRule(bg, set.rule), set]);
  }
  return grips;
}

// ---------- the page ----------
function chrome(G, pos, opts = {}) {
  const missing = view && view.missing.length ? `${rangeText(view.missing)} not written yet` : "";
  const finished = pos == null ? "Set your chapter" : `Finished ${fmt(pos)} of ${fmt(manifest.last_chapter)}`;
  $("#chrome").innerHTML = `<p class="book">${esc(manifest.title)}</p>
    <button class="pos" type="button">${esc(finished)}</button>
    ${missing ? `<p class="gap">${esc(missing)}</p>` : ""}`;
  $("#bar").innerHTML = pos == null ? "" : `<button type="button" class="find">Find a name</button><button type="button" class="story">Story</button>`;
  $("#chrome .pos").addEventListener("click", () => (view ? renderFirst(true) : $("#page input")?.focus()));
}

let live = null; // live state history
function stage(n) {
  return { pin: view.facts.has(SAMPLE_PIN) ? SAMPLE_PIN : null, ...STAGES[n] };
}

function render(st, prevSt, f) {
  const G = geo;
  const svg = $("#page");
  svg.innerHTML = "";
  svg.setAttribute("viewBox", `0 0 ${G.vb[0]} ${G.vb[1]}`);
  defs(svg);
  const P = prevSt ? layoutState(prevSt, f) : null;
  let L = layoutState(st, f, P);
  const onPage1 = (R) => new Set(R.res.placed.filter((q) => q.page === 0).map((q) => q.set.key));
  // the passage the pull pushed off page 1, if any
  const gone = (A, B) => {
    const now = onPage1(B);
    return A.res.placed.find((q) => q.page === 0 && !now.has(q.set.key))?.set ?? null;
  };
  let out = null;
  if (P) {
    out = gone(P, L);
    if (out && G.phone) {
      L = withFold(L);
      out = gone(P, L) ?? out;
    }
  }
  const cut = L.res.placed.find((q) => q.set.cut);
  if (cut && G.phone && !L.folded) L = withFold(L);

  // in flight (desktop, while the rule is held): the passage whose place was taken, caught whole on its way
  // past the clamp to the next page
  let flying = null;
  const payer = L.kept ? L.res.leaving[0] : null;
  if (payer && st.held) {
    const now = L.res.placed.find((q) => q.page === 1 && q.set.key === payer.b.key);
    const was = P.res.placed.find((q) => q.page === 0 && q.set.key === payer.b.key);
    if (now && was) flying = { now: now.set, was: was.set };
  }
  const undo = st.sub && !st.held ? `Undo ${shortName(view.entities.get(st.sub))}` : null;

  const g = el("g", {}, svg);
  // next page
  const p2 = G.page2(f);
  if (G.phone) {
    drawSheet(g, p2, { shade: 0.1 });
  } else {
    drawSheet(g, { x0: p2.x0, y0: p2.y0, x1: p2.x1, y1: p2.y1 }, { shade: f === 4 ? 0 : 0.06 });
    const pg2 = el("g", { class: "page2" }, g);
    drawPlaced(pg2, L.res.placed, 1, { skip: flying?.now });
    const fol = el("text", { x: p2.x0 + 38, y: p2.y0 + 40, class: "folio" }, g, "Next page");
    fol.setAttribute("font-size", 16);
    if (undo) {
      const fo = el("foreignObject", { x: p2.x0 + 140, y: p2.y0 + 12, width: 220, height: 50 }, g);
      fo.innerHTML = `<button xmlns="http://www.w3.org/1999/xhtml" class="undo" type="button">${esc(undo)}</button>`;
    }
  }
  drawSheet(g, G.page);
  if (!G.phone && f === 4) el("rect", { x: G.page.x1 - 14, y: G.page.y0, width: 28, height: G.page.y1 - G.page.y0, fill: "url(#spine)" }, g);

  const grips = drawPlaced(el("g", { class: "type" }, g), L.res.placed, 0);
  // the name's own small rule inside a story
  for (const { page, set } of L.res.placed) {
    if (page !== 0 || !set.b.linkRule) continue;
    const spans = linkSpans(set, set.b.linkRule);
    const s = spans[0];
    if (!s) continue;
    const base = s.ln.y + s.ln.lh * 0.5 + s.ln.st.size * 0.34;
    const y = base + 5;
    const x1 = s.x1;
    el("path", { d: `M${s.x0},${y} L${x1 - 16},${y} C${x1 - 11},${y} ${x1 - 9},${y + 6} ${x1 - 4},${y + 6} C${x1},${y + 6} ${x1},${y} ${x1 + 2},${y}`, fill: "none", stroke: "var(--cobalt)", "stroke-width": 3, "stroke-linecap": "round", "stroke-linejoin": "round", class: "rule small" }, g);
    const hr = el("rect", { x: s.x0 - 4, y: s.ln.y - 6, width: x1 - s.x0 + 10, height: s.ln.lh + 20, fill: "transparent", class: "grip", role: "button", tabindex: 0, "aria-label": `More on ${shortName(view.entities.get(set.b.linkRule))}` }, g);
    grips.push([hr, { b: { linkPull: set.b.linkRule } }]);
  }
  if (L.kept) drawJumps(g, G, L);
  if (L.slip) drawSlip(g, G, L.slip, "Sample pin · staged reflow");
  if (flying) drawFlying(g, flying);
  // for checking a frame's layout from a test script
  window.__columnInch = L.res.placed.map((q) => ({ key: q.set.key, page: q.page, x0: Math.round(q.set.col.x0), top: Math.round(q.set.lines[0]?.y ?? q.set.top), bottom: Math.round(q.set.rule ? q.set.rule.bottom : q.set.bottom), cut: !!q.set.cut }));
  window.__columnInchLeaving = (L.res.leaving ?? []).map((x) => x.b.key);
  if (out && G.phone) drawFold(g, G, L, out, { undo });
  else if (cut) drawTurn(g, G, `Story continues overleaf`);
  return { L, grips };
}

// Desktop: where a passage gave up its place, a line at the column's foot says where it went.
function drawJumps(g, G, L) {
  const at = new Map();
  for (const { b, ci } of L.res.leaving) {
    const col = L.pages[0].cols[ci];
    if (!at.has(ci)) {
      let y = col.y0;
      for (const q of L.res.placed) {
        if (q.page !== 0 || q.ci !== ci) continue;
        y = Math.max(y, q.set.rule ? Math.max(q.set.rule.bottom + 14, q.set.next) : q.set.bottom + 18);
      }
      at.set(ci, y);
    }
    const y = at.get(ci);
    if (y + 24 > col.y1) continue;
    const what = b.kind === "story" ? span(b.piece) : `${b.facts[0].chapter}`;
    const t = el("text", { x: col.x0, y: y + 18, class: "fold-label" }, g, `${b.e.name} · ${what} · next page`);
    t.setAttribute("font-size", 16.5);
    at.set(ci, y + 28);
  }
}

function rectOf(set) {
  const rs = set.lines.map(lineRect);
  return { x0: Math.min(...rs.map((r) => r.x0)) - 6, x1: Math.max(...rs.map((r) => r.x1)) + 6, y0: Math.min(...rs.map((r) => r.y0)) - 6, y1: Math.max(...rs.map((r) => r.y1)) + 6 };
}

// A whole passage caught on its way to the next page, lifted off the paper as it passes the clamp; the place
// it will take on the next page is held open.
function drawFlying(g, { now, was }) {
  const rn = rectOf(now);
  const rw = rectOf(was);
  el("rect", { x: rn.x0, y: rn.y0, width: rn.x1 - rn.x0, height: rn.y1 - rn.y0, rx: 3, class: "slot" }, g);
  // caught beside the clamp, clear of the page it is leaving, coming down onto the place held for it
  const dx = Math.min(geo.page.x1 + 40, geo.W - 12 - (rw.x1 - rw.x0)) - rw.x0;
  const dy = rn.y0 + 4 - rw.y0;
  const cx = (rw.x0 + rw.x1) / 2;
  const cy = (rw.y0 + rw.y1) / 2;
  const fg = el("g", { transform: `translate(${dx.toFixed(1)},${dy.toFixed(1)}) rotate(-3 ${cx} ${cy})`, filter: "url(#lift)" }, g);
  for (const ln of was.lines) drawLine(fg, ln);
}

// ---------- first visit ----------
function renderFirst(editing = false) {
  const G = geo;
  const svg = $("#page");
  svg.innerHTML = "";
  svg.setAttribute("viewBox", `0 0 ${G.vb[0]} ${G.vb[1]}`);
  defs(svg);
  chrome(G, editing ? position.get(SID) : null);
  const g = el("g", {}, svg);
  drawSheet(g, G.page2(1), { shade: 0.08 });
  drawSheet(g, G.page);
  const St = styles(G.phone);
  // desktop: the slip lies across the gutter between the broad column and the first narrow one
  const x0 = G.phone ? G.slip.x0 : 288;
  const x1 = G.phone ? G.slip.x1 : 788;
  const top = G.phone ? G.slip.y0 : 250;
  const pad = G.phone ? 14 : 26;
  const r = setPara(words([{ text: "Which chapter have you finished?", st: St.broad.name }], M), { x0: x0 + pad, x1: x1 - pad, ex: [] }, top + (G.phone ? 30 : 36), St.broad.name.lh, 9999);
  for (const ln of r.lines) ln.st = St.broad.name;
  const bottom = r.y + (G.phone ? 18 : 24);
  el("rect", { x: x0 + 1, y: top + 3, width: x1 - x0, height: bottom - top, fill: "#1a1a1a", opacity: 0.22, filter: "url(#blur3)" }, g);
  el("rect", { x: x0, y: top, width: x1 - x0, height: bottom - top, class: "slip" }, g);
  for (const ln of r.lines) drawLine(g, ln);
  drawClamp(g, { ...G, clamp: { ...G.clamp, cx: (x0 + x1) / 2 } }, top, "Pinned");
  // the rule, moved down to make room for the number
  const col = G.phone ? G.cols[0] : { x0: x0 + 16, x1: x1 - 16, kind: "broad" };
  const ry = bottom + (G.phone ? 196 : 136);
  const rule = makeRule(col, ry, St.broad, { hook: false, held: false, label: null });
  drawRule(g, rule);
  const fo = el("foreignObject", { x: col.x0, y: bottom + 22, width: col.x1 - col.x0, height: G.phone ? 156 : 100 }, g);
  const last = manifest.last_chapter;
  fo.innerHTML = `<form xmlns="http://www.w3.org/1999/xhtml" class="ask">
    <label class="num"><input type="number" inputmode="numeric" min="1" max="${last}" placeholder="0" aria-label="Last chapter you finished" value="${editing && position.get(SID) ? position.get(SID) : ""}"/><span>of ${esc(fmt(last))}</span></label>
    <button type="submit">Set my page</button></form>`;
  const note = el("text", { x: col.x0, y: ry + 82, class: "note" }, g, "Nothing past your chapter is ever loaded.");
  note.setAttribute("font-size", G.phone ? 15 : 16);
  if (!G.phone) {
    // the gutters part around the one pinned line, and close again below it
    const ya = top - 46;
    const yb = ry + 118;
    for (const [c, xo] of [[G.cols[1], x0 - 26], [G.cols[2], x1 + 26]]) {
      const gx = c.x0 - 15;
      el("path", { d: `M${gx},${G.page.y0 + 34} L${gx},${ya - 40} C${gx},${ya} ${xo},${ya - 10} ${xo},${ya + 30} L${xo},${yb - 30} C${xo},${yb + 10} ${gx},${yb} ${gx},${yb + 40} L${gx},${G.page.y1 - 34}`, fill: "none", class: "guide" }, g);
    }
  }
  fo.querySelector("form").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const n = Number.parseInt(fo.querySelector("input").value, 10);
    if (!Number.isInteger(n) || n < 1 || n > last) return;
    position.set(SID, n);
    position.setSeries(SID);
    location.reload();
  });
}

// ---------- live ----------
function liveRender() {
  const cur = live.stack[live.stack.length - 1];
  const prev = live.stack.length > 1 ? live.stack[live.stack.length - 2] : null;
  const { grips } = render(cur, prev, 0);
  for (const [node, set] of grips) {
    node.addEventListener("click", () => {
      const s = { ...cur, held: false };
      if (set.b.linkPull) live.stack.push({ ...s, sub: set.b.linkPull });
      else if (set.b.key === s.sub) return;
      else live.stack.push({ ...s, lead: set.b.key, stop: Math.min(2, (set.b.key === s.lead ? s.stop : 0) + 1), sub: null });
      liveRender();
    });
  }
  $("#page").querySelectorAll("tspan[data-link]").forEach((n) => n.addEventListener("click", () => {
    const id = n.dataset.link;
    if (id === cur.lead && cur.stop >= 1 && !cur.sub) return;
    live.stack.push({ ...cur, held: false, lead: id, stop: 1, sub: null });
    liveRender();
  }));
  $("#page").querySelectorAll(".undo").forEach((b) => b.addEventListener("click", () => { live.stack.pop(); liveRender(); }));
  $("#bar .story")?.addEventListener("click", () => { live.stack.push({ ...cur, held: false, stop: 2, sub: null }); liveRender(); });
}

async function main() {
  manifest = await wiki.open(SID);
  const pos = FORCE_FIRST ? null : position.get(SID);
  document.title = `${manifest.title} · The Column Inch · Chapterwise`;
  await Promise.all(["400 19px Newsreader", "italic 400 19px Newsreader", "italic 600 15px Newsreader", "800 33px Newsreader", "700 24px Newsreader"].map((f) => document.fonts.load(f)));
  await document.fonts.ready;
  M = new Measure();
  geo = geometry();
  document.body.classList.toggle("phone", geo.phone);
  if (pos == null) { view = null; renderFirst(); return ready(); }
  view = await wiki.at(pos);
  chrome(geo, pos);
  if (FRAME) {
    const st = stage(FRAME);
    const prev = FRAME > 1 ? stage(FRAME - 1) : null;
    if (FRAME === 2) st.held = true;
    if (prev) prev.held = false;
    render(st, prev, FRAME);
  } else {
    live = { stack: [{ pin: view.facts.has(SAMPLE_PIN) ? SAMPLE_PIN : null, lead: STAGES[1].lead, stop: 0 }] };
    liveRender();
  }
  ready();
}

main().catch((err) => {
  console.error(err);
  document.body.insertAdjacentHTML("beforeend", `<p class="err">${esc(err.message)}</p>`);
  ready();
});
