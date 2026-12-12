// Loose Ends: every question the book has raised is a sentence set at the chapter that raised it.
// Answered ones end with the answer and a full stop; open ones run on into the page's edge, and the edge is
// the end of the reader's chapter. All words come from the reader's view (site/core/wiki.js) or are
// interface copy; questions are staged by rule from that view (see DESIGN.md).
import { Wiki, position } from "../../core/wiki.js";
import { synopsisFor, renderRefs, REF } from "../../core/gate.js";

const Q = new URLSearchParams(location.search);
const SID = Q.get("series") || position.series() || "lotm";
const FRAME = Number.parseInt(Q.get("frame") ?? "", 10) || 0;
const wiki = new Wiki("../../data");
const NS = "http://www.w3.org/2000/svg";
const stage = document.getElementById("stage");
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
const fmt = (n) => n.toLocaleString("en-US");
const INK = "#111317", SOFT = "#454b53", GREY = "#7f868e", SHUT = "#5b6169", HAIR = "#8b9198", EDGE = "#1d3cf0";
const ready = () => requestAnimationFrame(() => requestAnimationFrame(() => { document.documentElement.dataset.cwReady = "1"; }));

function el(tag, attrs = {}, parent = null, text = null) {
  const n = document.createElementNS(NS, tag);
  for (const k in attrs) if (attrs[k] != null) n.setAttribute(k, attrs[k]);
  if (text != null) n.textContent = text;
  if (parent) parent.appendChild(n);
  return n;
}

// ---------- words from the view ----------
const plain = (v, t) => String(t).replace(REF, (_, id, label) => label ?? v.entities.get(id)?.name ?? id.replace(/-/g, " "));
const words = (v, f) => plain(v, f.text).split(/\s+/).filter(Boolean);
const trimEnd = (s) => s.replace(/[\s,;:.]+$/, "");
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const firstClause = (s) => trimEnd(s.split(/[:;]|\.\s/)[0]);

// The name an entity went by at chapter ch (renames only; other aliases are not names in effect).
function nameAt(e, ch) {
  if (!e.nameSince || ch >= e.nameSince) return e.name;
  return (e.aliases.find((a) => a.chapter === e.intro) ?? { name: e.name }).name;
}

// The last unbroken written stretch up to the reader's chapter: only there can the wiki vouch that a
// question is still open, because it has every chapter since the question was raised.
function stretchStart(v) {
  const gaps = v.missing.filter((c) => c <= v.pos);
  return gaps.length ? Math.max(...gaps) + 1 : (v.chapters[0]?.chapter ?? 1);
}

// ---------- staged questions ----------
// (c) hand-picked view facts that record an unknown. Only fact ids and word positions live here: the words
// shown are the fact's own. a/aw pair a question with the later fact that settles it.
// pre: lead with the fact's subject; sub: its opening pronoun becomes the subject; qm: add a question mark.
const PICKED = [
  { r: "c0002-03", w: [10, 20], a: "c0012-03", aw: [15, 23] },
  { r: "c0004-12", w: [18, 25], qm: 1, a: "c0021-01", aw: [26, 34] },
  { r: "c0013-06", where: 1, a: "c0053-08", aw: [3, 10] },
  { r: "c0065-14", w: [11, 18], a: "c0077-05", aw: [6, 13] },
  { r: "c0073-07", w: [2, 9], qm: 1, a: "c0075-05", aw: [0, 9] },
  { r: "c0021-06", w: [24, 29], pre: 1 },
  { r: "c0024-13", w: [0, 11] },
  { r: "c0053-06", w: [20, 28], pre: 1 },
  { r: "c0090-05", w: [24, 33], pre: 1 },
  { r: "c0256-07", w: [31, 39] },
  { r: "c0262-11", w: [2, 22] },
  { r: "c0265-06", w: [22, 32], sub: 1 },
  { r: "c0269-07", w: [0, 19] },
  { r: "c0272-04", w: [22, 28], pre: 1 },
  { r: "c0272-07", w: [24, 30], pre: 1 },
  { r: "c0273-07", w: [4, 12], qm: 1 },
  { r: "c0274-04", w: [0, 14] },
  { r: "c0274-07", w: [18, 29], pre: 1 },
];

const SMALL = new Set(["of", "the", "and", "at", "a", "an", "in", "on", "to"]);
const descLike = (n) => /'s\b/.test(n) || n.split(/\s+/).some((w) => /^[a-z]/.test(w) && !SMALL.has(w));
const titled = (n) => /^(Miss|Mr\.|Mrs\.)\s/.test(n);
// How the view writes a word mid-sentence in its own prose (links left out): decides "the gray-eyed
// inspector" against "the Antigonus family notebook".
let CASES = new Map();
function learnCases(v) {
  CASES = new Map();
  for (const f of v.facts.values()) {
    const ws = String(f.text).replace(REF, " ").split(/\s+/).filter(Boolean);
    ws.forEach((w, i) => {
      if (i === 0 || /[.!?:;]$/.test(ws[i - 1])) return;
      const k = w.replace(/[^A-Za-z-]/g, "").toLowerCase();
      if (!k) return;
      const c = CASES.get(k) ?? [0, 0];
      c[/^[a-z]/.test(w) ? 0 : 1]++;
      CASES.set(k, c);
    });
  }
}
function theDesc(n) {
  if (/'s\b/.test(n) || titled(n)) return n;
  const ws = n.split(/\s+/);
  const [lo, up] = CASES.get(ws[0].replace(/[^A-Za-z-]/g, "").toLowerCase()) ?? [0, 0];
  const proper = (ws.length > 1 && /^[A-Z]/.test(ws[1])) || up > lo;
  return `the ${proper ? n : n.charAt(0).toLowerCase() + n.slice(1)}`;
}
const caps = (n) => new Set(n.split(/\s+/).filter((w) => /^[A-Z]/.test(w)).map((w) => w.replace(/'s$/, "")));
const FINAL = /\b(dead|died|dies|assassinated|killed)\b/i;
const HELD = /\b(at large|whereabouts|vanished|missing|has not reached|kidnapped|unknown|taken in)\b/i;
const WHERE = /\b(at large|whereabouts|vanished|missing|has not reached)\b/i;

// The first character the words name, for the "tap a name" route.
function whoIn(v, f, text) {
  const ids = [...String(f.text).matchAll(REF)].map((m) => m[1]);
  for (const id of [f.about, ...ids]) {
    const e = v.entities.get(id);
    if (e && e.type === "character" && text.includes(e.name.split(" ")[0])) return id;
  }
  return f.about;
}

function questionsAt(v) {
  learnCases(v);
  const out = [];
  const pos = v.pos;
  const fresh = stretchStart(v);

  // (a) met under a description, later named.
  for (const e of v.entities.values()) {
    const first = nameAt(e, e.intro);
    const later = [...e.aliases.filter((a) => a.chapter > e.intro), ...(e.nameSince > e.intro ? [{ name: e.name, chapter: e.nameSince }] : [])]
      .filter((a) => a.name.toLowerCase() !== first.toLowerCase())
      .sort((a, b) => a.chapter - b.chapter)[0];
    const isChar = e.type === "character";
    const miss = isChar && titled(first) && later && !/\s/.test(later.name);
    if (!descLike(first) && !miss) continue;
    const raisedBy = e.facts.find((f) => f.chapter === e.intro) ?? e.mentions.find((f) => f.chapter === e.intro);
    if (!raisedBy) continue;
    if (later) {
      if (!isChar && [...caps(later.name)].some((w) => caps(first).has(w))) continue; // a variant of the same name, not an answer
      const by = e.facts.find((f) => f.chapter === later.chapter && (f.alias === later.name || f.slot === "name"))
        ?? e.facts.find((f) => f.chapter === later.chapter);
      out.push({ kind: "who", who: e.id, raise: e.intro, raiseFact: raisedBy.id, answer: later.chapter, answerFact: by?.id,
        q: isChar ? `Who is ${theDesc(first)}?` : `What is ${theDesc(first)} called?`, a: later.name });
    } else if (isChar) {
      const dead = e.facts.some((f) => f.slot === "status" && FINAL.test(plain(v, f.text)));
      const corrected = e.facts.some((f) => f.correctedBy);
      const recent = e.intro >= pos - 9 || e.appearances.size >= 2;
      if (dead || corrected || !recent) continue;
      out.push({ kind: "who", who: e.id, raise: e.intro, raiseFact: raisedBy.id, answer: null, q: `Who is ${theDesc(first)}?` });
    }
  }

  // (b) a status that leaves someone at large, missing or held, until a status settles it.
  for (const e of v.entities.values()) {
    if (e.type !== "character") continue;
    let cur = null;
    for (const f of e.facts.filter((x) => x.slot === "status")) {
      const t = plain(v, f.text);
      const fin = FINAL.test(t);
      const held = !fin && HELD.test(t);
      if (cur) {
        if (held) cur.touch.push(f.chapter);
        else { Object.assign(cur, { answer: f.chapter, answerFact: f.id, a: firstClause(t) }); out.push(cur); cur = null; }
      } else if (held) {
        const nm = nameAt(e, f.chapter);
        const who = descLike(nm) ? theDesc(nm) : nm;
        const lead = `${nm} is `;
        const q = WHERE.test(t) ? `Where is ${who}?`
          : t.startsWith(lead) ? `What happens to ${who}, ${firstClause(t.slice(lead.length))}?` : `What happens to ${who}?`;
        cur = { kind: "status", who: e.id, raise: f.chapter, raiseFact: f.id, answer: null, q, touch: [] };
      }
    }
    if (cur) out.push(cur);
  }

  // (c) the hand-picked unknowns.
  for (const p of PICKED) {
    const f = v.facts.get(p.r);
    if (!f) continue;
    const e = v.entities.get(f.about);
    const ws = words(v, f);
    let q;
    if (p.where) { const nm = nameAt(e, f.chapter); q = `Where is ${descLike(nm) ? theDesc(nm) : nm}?`; }
    else {
      q = trimEnd(ws.slice(p.w[0], p.w[1] + 1).join(" "));
      if (p.sub && /^(He|She|It|They)\b/.test(q)) q = q.replace(/^(He|She|It|They)\b/, nameAt(e, f.chapter));
      q = p.pre ? `${nameAt(e, f.chapter)}: ${q}` : cap(q);
      if (p.qm && !/\?$/.test(q)) q += "?";
    }
    const af = p.a ? v.facts.get(p.a) : null;
    out.push({ kind: "picked", who: whoIn(v, f, q), raise: f.chapter, raiseFact: f.id, q,
      answer: af ? af.chapter : null, answerFact: af?.id, a: af ? cap(trimEnd(words(v, af).slice(p.aw[0], p.aw[1] + 1).join(" "))) : null });
  }

  // one question per person per chapter: the status chain wins over the who-is. Then honesty about the
  // unwritten stretch: open only if raised since it; answered only if no unwritten chapter lies between.
  const seen = new Set(out.filter((x) => x.kind === "status").map((x) => `${x.who}@${x.raise}`));
  const gapBetween = (a, b) => v.missing.some((c) => c > a && c < b);
  const list = out
    .filter((x) => x.kind !== "who" || !seen.has(`${x.who}@${x.raise}`))
    .filter((x) => (x.answer == null ? x.raise >= fresh : !gapBetween(x.raise, x.answer)));
  list.forEach((x, i) => { x.key = `${x.kind}:${x.raiseFact}:${i}`; x.open = x.answer == null; });
  return list;
}

// ---------- the chapter axis ----------
// Each unwritten stretch is a fixed labelled band. The stretch that ends at the reader's chapter gets most of
// the room, and inside it the last chapters before the edge get the most, so the newest questions are
// readable before the edge cuts them.
function makeAxis(v, len, o) {
  const pos = v.pos;
  const written = new Set(v.chapters.map((c) => c.chapter));
  const first = v.chapters[0]?.chapter ?? 1;
  const units = [];
  for (let c = first; c <= pos; c++) {
    if (written.has(c)) units.push({ c });
    else if (units.at(-1)?.gap) units.at(-1).to = c;
    else units.push({ gap: true, from: c, to: c });
  }
  const fresh = stretchStart(v);
  const late = units.filter((u) => !u.gap && u.c >= fresh);
  const early = units.filter((u) => !u.gap && u.c < fresh);
  const nGaps = units.filter((u) => u.gap).length;
  const room = len - nGaps * o.gapLen;
  const wt = (c) => (c >= fresh ? 1 + o.K * Math.exp(-(pos - c) / o.tau) : 1);
  const sum = (us) => us.reduce((s, u) => s + wt(u.c), 0);
  const fLate = late.length && early.length ? o.F : late.length ? 1 : 0;
  const kLate = late.length ? (room * fLate) / sum(late) : 0;
  const kEarly = early.length ? (room * (1 - fLate)) / sum(early) : 0;
  const s = new Map(), e = new Map(), bands = [];
  let t = 0;
  for (const u of units) {
    if (u.gap) {
      bands.push({ from: u.from, to: u.to, t0: t, t1: t + o.gapLen });
      for (let c = u.from; c <= u.to; c++) { s.set(c, t); e.set(c, t + o.gapLen); }
      t += o.gapLen;
    } else {
      const w = wt(u.c) * (u.c >= fresh ? kLate : kEarly);
      s.set(u.c, t); e.set(u.c, t + w); t += w;
    }
  }
  return { start: (c) => s.get(c) ?? 0, end: (c) => e.get(c) ?? len, mid: (c) => ((s.get(c) ?? 0) + (e.get(c) ?? len)) / 2, bands, len, first };
}

// ---------- measuring ----------
const ctx = document.createElement("canvas").getContext("2d");
function measure(text, size, weight = 400, italic = false) {
  ctx.font = `${italic ? "italic " : ""}${weight} ${size}px Newsreader`;
  return ctx.measureText(text).width;
}

// ---------- packing the sentences into rows ----------
const OPEN_END = 1e9; // an open question's row is taken all the way to the edge
// Open questions take one row each in the order they were raised, a staircase down to the newest; answered
// ones fill in to the left wherever they fit, else in rows above. Too many rows: the longest answered go.
function pack(qs, g, ax, s) {
  const items = qs.map((x) => {
    let fsz = (x.open ? g.openSize : g.closedSize) * s;
    let qw = measure(x.q, fsz, x.open ? 500 : 400);
    let t0 = ax.start(x.raise);
    let t1 = OPEN_END;
    if (!x.open) {
      // an answered sentence must never reach the edge, or it would read as cut, that is, open: it starts
      // earlier or sets smaller instead. Its hairline still marks the true chapters.
      const tail = () => 6 + measure(x.a, fsz, 400, true) + measure(".", fsz, 800) + 5 + measure(String(x.answer), fsz * 0.72);
      const room = ax.len - 10;
      let w = qw + tail();
      if (w > room) { fsz *= room / w; qw = measure(x.q, fsz, 400); w = qw + tail(); }
      if (t0 + w > room) t0 = Math.max(0, room - w);
      t1 = Math.max(t0 + w, ax.end(x.answer));
    }
    return { ...x, fsz, qw, t0, t1 };
  });
  const pinned = new Set(g.keep ?? []);
  const maxRows = Math.floor(g.span / (g.rowBase * g.minScale));
  const fits = (row, it) => row.every(([a, b]) => it.t1 + g.pad <= a || b + g.pad <= it.t0);
  let pool = items;
  for (;;) {
    const opens = pool.filter((x) => x.open).sort((a, b) => a.t0 - b.t0);
    const stair = opens.map((x) => [[x.t0, OPEN_END]]);
    const extra = [];
    const closed = pool.filter((x) => !x.open).sort((a, b) => a.t0 - b.t0);
    for (const it of closed) {
      let r = g.shareStair ? stair.findIndex((row) => fits(row, it)) : -1;
      if (r >= 0) { stair[r].push([it.t0, it.t1]); it.row = r; it.top = false; continue; }
      r = extra.findIndex((row) => fits(row, it));
      if (r < 0) { r = extra.length; extra.push([]); }
      extra[r].push([it.t0, it.t1]);
      it.row = r;
      it.top = true;
    }
    opens.forEach((x, i) => { x.row = i; x.top = false; });
    for (const it of pool) if (!it.top) it.row += extra.length;
    const rows = extra.length + stair.length;
    if (rows <= maxRows) return { items: pool, rows };
    const drop = closed.filter((x) => !pinned.has(x.key)).sort((a, b) => (b.t1 - b.t0) - (a.t1 - a.t0))[0];
    if (!drop) return { items: pool, rows };
    pool = pool.filter((x) => x !== drop);
  }
}

// Type grows when there are few questions and shrinks (to a floor) when there are many.
function layout(v, qs, g) {
  const ax = makeAxis(v, g.len, g);
  let s = 1;
  let p = pack(qs, g, ax, s);
  for (let k = 0; k < 6; k++) {
    const want = Math.max(g.minScale, Math.min(g.maxScale, g.span / Math.max(p.rows, 1) / g.rowBase));
    if (Math.abs(want - s) < 0.02) break;
    s = want;
    p = pack(qs, g, ax, s);
  }
  const fit = g.span / Math.max(p.rows, 1) / g.rowBase;
  if (fit < s - 0.01) { s = Math.max(fit, g.minScale); p = pack(qs, g, ax, s); }
  return { ax, ...p, s, RH: Math.min(g.rowBase * s, g.span / Math.max(p.rows, 1)) };
}

// ---------- the page ----------
// vertical=false (desktop): time runs right, rows stack down. vertical=true (phone): time runs down, rows
// are sideways columns, read like book spines.
function drawPage(svg, v, qs, g, opt = {}) {
  const { ax, items, rows, RH } = layout(v, qs, g);
  const V = g.vertical;
  const hl = opt.highlight ?? null;
  const hlItem = items.find((x) => x.key === hl);
  const vis = opt.visible ? Math.max(1, Math.floor(opt.visible / RH)) : rows;
  const shift = hlItem && vis < rows ? Math.max(0, Math.min(rows - vis, hlItem.row - Math.floor(vis * 0.55))) : 0;
  const used = Math.min(vis, rows) * RH;
  const off = opt.visible ? 0 : Math.max(0, (g.span - rows * RH) * 0.3);
  const base = (r) => (V ? g.x0 + off + (r - shift) * RH + RH * 0.3 : g.y0 + off + (r - shift) * RH + RH * 0.7);
  const at = (t, r, up = 0) => (V ? [base(r) + up, g.y0 + t] : [g.x0 + t, base(r) - up]);
  const edge = (V ? g.y0 : g.x0) + ax.len;
  const bottom = V ? g.W : opt.visible ? g.y0 + used + 6 : g.H;
  const top = V ? 0 : g.y0 - 34;

  const defs = el("defs", {}, svg);
  const clip = el("clipPath", { id: "cut" }, defs);
  if (V) el("rect", { x: 0, y: 0, width: g.W, height: edge }, clip);
  else el("rect", { x: 0, y: g.y0 - 8, width: edge, height: bottom - g.y0 + 8 }, clip);
  const glass = el("linearGradient", V ? { id: "glass", x1: 0, y1: 0, x2: 0, y2: 1 } : { id: "glass", x1: 0, y1: 0, x2: 1, y2: 0 }, defs);
  el("stop", { offset: 0, "stop-color": EDGE, "stop-opacity": 0 }, glass);
  el("stop", { offset: 1, "stop-color": EDGE, "stop-opacity": 0.14 }, glass);

  // unwritten stretches: plain labelled bands
  for (const b of ax.bands) {
    if (V) {
      el("rect", { x: 0, y: g.y0 + b.t0, width: g.W, height: b.t1 - b.t0, fill: "rgba(17,19,23,.06)" }, svg);
      el("text", { x: g.W - 8, y: g.y0 + (b.t0 + b.t1) / 2 + 4.5, "text-anchor": "end", "font-size": 13, fill: SOFT, "font-style": "italic" }, svg, `${b.from}–${b.to} not written yet`);
    } else {
      el("rect", { x: g.x0 + b.t0, y: top, width: b.t1 - b.t0, height: bottom - top, fill: "rgba(17,19,23,.06)" }, svg);
      const cx = g.x0 + (b.t0 + b.t1) / 2;
      el("text", { x: cx, y: g.y0 - 21, "text-anchor": "middle", "font-size": 13, fill: SOFT }, svg, `${b.from}–${b.to}`);
      el("text", { x: cx, y: g.y0 - 40, "text-anchor": "middle", "font-size": 13, fill: SOFT, "font-style": "italic" }, svg, "not written yet");
    }
  }

  // ruler: chapter numerals where they fit; the edge carries the reader's own
  const want = [];
  for (let c = ax.first; c < v.pos; c++) {
    if (ax.bands.some((b) => c >= b.from && c <= b.to)) continue;
    if (c === ax.first || c % 10 === 0 || c >= v.pos - 4 || v.missing.includes(c - 1) || v.missing.includes(c + 1)) want.push(c);
  }
  let lastT = -1e9;
  const minGap = V ? 17 : 30;
  for (const c of want) {
    const t = ax.mid(c);
    if (t - lastT < minGap || t > ax.len - (V ? 16 : 34)) continue;
    lastT = t;
    if (V) {
      el("line", { x1: g.x0 - 8, x2: g.x0 - 3, y1: g.y0 + t, y2: g.y0 + t, stroke: GREY }, svg);
      el("text", { x: g.x0 - 10, y: g.y0 + t + 4, "text-anchor": "end", "font-size": 12, fill: GREY }, svg, c);
    } else {
      el("line", { x1: g.x0 + t, x2: g.x0 + t, y1: g.y0 - 16, y2: g.y0 - 9, stroke: GREY }, svg);
      el("text", { x: g.x0 + t, y: g.y0 - 21, "text-anchor": "middle", "font-size": 13, fill: GREY }, svg, c);
    }
  }

  // the questions, cut by the edge
  const layer = el("g", { "clip-path": "url(#cut)" }, svg);
  for (const it of items) {
    if (it.row - shift < -0.5 || it.row - shift > vis - 0.5) continue;
    const mine = hl === it.key;
    const grp = el("g", { class: "q hit", "data-key": it.key, opacity: hl && !mine ? 0.2 : 1 }, layer);
    const [tx, ty] = at(it.t0, it.row);
    const tf = V ? `translate(${tx.toFixed(1)},${ty.toFixed(1)}) rotate(90)` : `translate(${tx.toFixed(1)},${ty.toFixed(1)})`;
    if (it.open) {
      el("text", { transform: tf, "font-size": it.fsz.toFixed(2), "font-weight": 500, fill: mine ? EDGE : INK }, grp, it.q);
      // the sentence runs on as a thread into the edge; the book's later returns to its subject are beads
      const tStart = it.t0 + it.qw + 7;
      if (tStart < ax.len) {
        const up = it.fsz * 0.3;
        const [x1, y1] = at(tStart, it.row, up);
        const [x2, y2] = at(ax.len + 30, it.row, up);
        el("line", { x1, y1, x2, y2, stroke: mine ? EDGE : INK, "stroke-width": mine ? 2 : 1.3 }, grp);
        const e = v.entities.get(it.who);
        const back = [...new Set([...(it.touch ?? []), ...(e ? [...e.appearances] : [])])].filter((c) => c > it.raise && c <= v.pos).sort((a, b) => a - b);
        for (const c of back) {
          const t = ax.mid(c);
          if (t < tStart + 6) continue;
          const [bx, by] = at(t, it.row, up);
          el("circle", { cx: bx, cy: by, r: mine ? 3.4 : 2.6, fill: mine ? EDGE : INK }, grp);
        }
      }
    } else {
      const t = el("text", { transform: tf, "font-size": it.fsz.toFixed(2), fill: mine ? INK : SHUT }, grp);
      el("tspan", {}, t, it.q);
      el("tspan", { dx: 6, "font-style": "italic", fill: mine ? INK : "#2f3439" }, t, it.a);
      el("tspan", { "font-weight": 800, fill: INK }, t, ".");
      el("tspan", { dx: 5, dy: (-it.fsz * 0.3).toFixed(1), "font-size": (it.fsz * 0.72).toFixed(2), fill: mine ? EDGE : GREY }, t, it.answer);
      // a hairline under the sentence measures the span: from the chapter that raised it to the one that answered it
      const [ux1, uy1] = at(ax.start(it.raise), it.row, -4.5);
      const [ux2, uy2] = at(ax.end(it.answer), it.row, -4.5);
      el("line", { x1: ux1, y1: uy1, x2: ux2, y2: uy2, stroke: mine ? EDGE : HAIR, "stroke-width": mine ? 1.8 : 0.9 }, grp);
      el("circle", { cx: ux2, cy: uy2, r: mine ? 3 : 2, fill: mine ? EDGE : HAIR }, grp);
    }
  }

  // the edge: the end of the reader's chapter
  if (V) {
    el("rect", { x: 0, y: edge - 18, width: g.W, height: 18, fill: "url(#glass)" }, svg);
    el("line", { x1: 0, x2: g.W, y1: edge, y2: edge, stroke: EDGE, "stroke-width": 2 }, svg);
  } else {
    el("rect", { x: edge - 20, y: g.y0 - 12, width: 20, height: bottom - g.y0 + 12, fill: "url(#glass)" }, svg);
    el("line", { x1: edge, x2: edge, y1: g.y0 - 12, y2: bottom, stroke: EDGE, "stroke-width": 2 }, svg);
    el("text", { x: edge, y: g.y0 - 21, "text-anchor": "middle", "font-size": 14, fill: EDGE, "font-weight": 700 }, svg, v.pos);
  }
  return { ax, items, edge, RH, rows, vis, used, bottom, at };
}

function edgeLabels(svg, g, pos, d) {
  if (g.vertical) {
    el("text", { x: 16, y: d.edge + 25, "font-size": 16, fill: EDGE, "font-weight": 600 }, svg, `End of chapter ${pos}: you stopped here`);
    el("text", { x: 16, y: d.edge + 47, "font-size": 14.5, fill: SOFT, "font-style": "italic" }, svg, "Cut by this line: still open. Tap one to lift it out.");
  } else {
    el("text", { transform: `translate(${d.edge + 30},${g.y0 - 6}) rotate(90)`, "font-size": 18, fill: EDGE, "font-weight": 600 }, svg, `End of chapter ${pos}: you stopped here`);
    // only when something is open, and only where no unwritten band sits under it
    const nearBand = d.ax.bands.some((b) => b.t1 > d.ax.len - 170);
    if (d.items.some((x) => x.open) && !nearBand) {
      el("text", { x: d.edge - 12, y: g.y0 - 46, "text-anchor": "end", "font-size": 15, fill: EDGE, "font-style": "italic" }, svg, `still open at ${pos}`);
    }
  }
}

// ---------- the pulled-out question and the person (HTML) ----------
const linkTo = (x, label) => `<a class="nm" href="#" data-who="${esc(x.id)}">${esc(label)}</a>`;
const factLi = (v, f, open) => `<li class="${open ? "open" : ""}"><span class="n">${f.chapter}</span><span>${renderRefs(f.text, v, linkTo, esc)}</span></li>`;

function sentenceHTML(it) {
  return it.open
    ? `<p class="sent"><span>${esc(it.q)}</span><span class="thr"></span></p>`
    : `<p class="sent"><span>${esc(it.q)} <span class="ans">${esc(it.a)}</span><b>.</b></span></p>`;
}
function whenHTML(v, it) {
  return it.open
    ? `<p class="when">Raised in chapter ${it.raise}. <b>Still open at ${v.pos}</b>, the end of your chapter.</p>`
    : `<p class="when">Raised in chapter ${it.raise}, answered in chapter ${it.answer}.</p>`;
}
function factsHTML(v, it, compact) {
  const e = v.entities.get(it.who);
  const rf = v.facts.get(it.raiseFact);
  const af = it.answerFact ? v.facts.get(it.answerFact) : null;
  let s = `<h3>What raised it</h3><ol>${factLi(v, rf)}</ol>`;
  if (af) s += `<h3>What answered it</h3><ol>${factLi(v, af)}</ol>`;
  else if (e) {
    const since = e.facts.filter((f) => f.chapter > it.raise && f.id !== it.raiseFact);
    const chs = [...new Set(since.map((f) => f.chapter))];
    if (since.length && compact) s += `<p class="since">The book came back to ${esc(e.name)} in ${chs.length > 1 ? `chapters ${chs.slice(0, -1).join(", ")} and ${chs.at(-1)}` : `chapter ${chs[0]}`}, without answering it.</p>`;
    else if (since.length) s += `<h3>The book came back to ${esc(e.name)} since, without answering</h3><ol>${since.slice(-2).map((f) => factLi(v, f, true)).join("")}</ol>`;
  }
  return s;
}
function personHTML(v, e, qs, withQs) {
  const { pieces } = synopsisFor(e);
  const aka = e.aliases.filter((a) => a.name !== e.name).map((a) => `${esc(a.name)} (from ${a.chapter})`).join(", ");
  const mine = withQs ? (qs ?? []).filter((x) => x.who === e.id).sort((a, b) => a.raise - b.raise) : [];
  return `<h2>${esc(e.name)}</h2>${aka ? `<p class="aka">also ${aka}</p>` : ""}
    ${mine.length ? `<h3>Questions about ${esc(e.name)}</h3><ol>${mine.map((x) => `<li class="${x.open ? "open" : ""}"><span class="n">${x.raise}</span><span>${esc(x.q)}${x.open ? " <i>still open</i>" : ` <i>${esc(x.a)}.</i> (${x.answer})`}</span></li>`).join("")}</ol>` : ""}
    ${pieces.length ? `<div class="story"><h3>Story so far</h3>${pieces.map((p) => `<p class="span">Chapters ${p.from}–${p.to}</p><p>${renderRefs(p.text, v, linkTo, esc)}</p>`).join("")}</div>` : ""}`;
}

// a zoomed strip of chapters for an answered question: it starts on the chapter that raised it, and its full
// stop lands at the end of the chapter that answered it
function stripSVG(it, W, vertical) {
  const a = it.raise - 2, b = it.answer + 2;
  const n = b - a + 1;
  if (vertical) {
    const gut = 34, rh = 36, h = n * rh + 8, fs = 19;
    const y = (c) => 4 + (c - a) * rh;
    let s = `<svg class="strip" width="${W}" height="${h}" viewBox="0 0 ${W} ${h}" role="img" aria-label="Chapters ${a} to ${b}">`;
    for (let c = a; c <= b; c++) {
      const on = c >= it.raise && c <= it.answer;
      s += `<rect x="0" y="${y(c)}" width="${W}" height="${rh - 2}" fill="${on ? "rgba(29,60,240,.06)" : "rgba(17,19,23,.03)"}"/>`;
      s += `<text x="${gut - 8}" y="${y(c) + rh / 2 + 5}" text-anchor="end" font-size="15" fill="${c === it.raise || c === it.answer ? INK : GREY}">${c}</text>`;
    }
    const qy = y(it.raise) + rh / 2 + 6, ay = y(it.answer) + rh - 10;
    s += `<text x="${gut + 6}" y="${qy}" font-size="${fs}" fill="${INK}">${esc(it.q)}</text>`;
    s += `<line x1="${gut + 12}" x2="${gut + 12}" y1="${qy + 8}" y2="${ay - fs}" stroke="${EDGE}" stroke-width="2"/>`;
    s += `<text x="${gut + 6}" y="${ay}" font-size="${fs}" fill="${INK}"><tspan font-style="italic">${esc(it.a)}</tspan><tspan font-weight="800">.</tspan></text>`;
    return `${s}</svg>`;
  }
  const h = 122, cw = W / n, fs = 26;
  const x = (c) => (c - a) * cw;
  let s = `<svg class="strip" width="${W}" height="${h}" viewBox="0 0 ${W} ${h}" role="img" aria-label="Chapters ${a} to ${b}">`;
  for (let c = a; c <= b; c++) {
    const on = c >= it.raise && c <= it.answer;
    s += `<rect x="${x(c) + 1}" y="28" width="${cw - 2}" height="${h - 28}" fill="${on ? "rgba(29,60,240,.06)" : "rgba(17,19,23,.03)"}"/>`;
    s += `<text x="${x(c) + 8}" y="19" font-size="15" fill="${c === it.raise || c === it.answer ? INK : GREY}">${c === it.raise ? `chapter ${c}, raised` : c === it.answer ? `chapter ${c}, answered` : c}</text>`;
  }
  const y = 84, x0 = x(it.raise) + 10, x1 = x(it.answer + 1) - 12;
  const qw = measure(it.q, fs), aw = measure(it.a, fs, 400, true) + measure(".", fs, 800);
  s += `<text x="${x0}" y="${y}" font-size="${fs}" fill="${INK}">${esc(it.q)}</text>`;
  if (x1 - aw - 14 > x0 + qw + 14) s += `<line x1="${x0 + qw + 12}" x2="${x1 - aw - 12}" y1="${y - fs * 0.3}" y2="${y - fs * 0.3}" stroke="${EDGE}" stroke-width="2"/>`;
  s += `<text x="${x1}" y="${y}" font-size="${fs}" text-anchor="end" fill="${INK}"><tspan font-style="italic">${esc(it.a)}</tspan><tspan font-weight="800">.</tspan></text>`;
  return `${s}</svg>`;
}

// ---------- screens ----------
function geometry(W, H, vertical) {
  if (vertical) {
    const x0 = 34, y0 = 152, edgeY = H - 78;
    return { vertical, W, H, x0, y0, len: edgeY - y0, span: W - x0 - 6, gapLen: 30, K: 30, tau: 1.8, F: 0.66,
      openSize: 15.5, closedSize: 12.5, rowBase: 21, minScale: 1, maxScale: 1.6, pad: 10, shareStair: false };
  }
  const x0 = 56, y0 = 196, edgeX = W - 80;
  return { vertical, W, H, x0, y0, len: edgeX - x0, span: H - y0 - 20, gapLen: 96, K: 30, tau: 1.8, F: 0.68,
    openSize: 17, closedSize: 14.5, rowBase: 28, minScale: 0.7, maxScale: 1.6, pad: 16, shareStair: true };
}

function header(m, pos, opts = {}) {
  const hd = document.createElement("div");
  hd.className = `hd${opts.compact ? " compact" : ""}`;
  hd.innerHTML = `<p class="book"><b>${esc(m.title)}</b> &nbsp;to the end of chapter ${pos} of ${fmt(m.last_chapter)}</p>
    <h1>Questions the book has raised</h1>
    ${opts.compact ? "" : `<p class="key"><span><span class="dot"></span><i>Answered</i>: ends with its answer and a full stop</span>
    <span><span class="run"></span><i>Still open</i>: runs on into the end of your chapter</span></p>`}`;
  stage.appendChild(hd);
}

function newSVG(W, H) {
  const svg = el("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}` });
  stage.appendChild(svg);
  return svg;
}

function addPull(html, top) {
  const pull = document.createElement("div");
  pull.className = "pull";
  pull.style.top = `${Math.round(top)}px`;
  pull.innerHTML = `<div class="inner">${html}</div>`;
  stage.appendChild(pull);
  return pull;
}

// Frames: 1 the page; 2 an open question lifted out, with its person; 3 an answered one, measured;
// 4 the same page for a reader at chapter 12.
async function drawFrame(m, pos, frame) {
  const W = innerWidth, H = innerHeight, V = W < 700;
  const v = await wiki.viewOf(SID, frame === 4 ? Math.min(12, pos) : pos);
  const qs = questionsAt(v);
  stage.innerHTML = "";
  const svg = newSVG(W, H);
  const g = geometry(W, H, V);
  let pick = null;
  if (frame === 2) pick = qs.find((x) => x.open && x.raiseFact === "c0272-07") ?? qs.filter((x) => x.open).at(-3) ?? null;
  if (frame === 3) pick = qs.find((x) => x.kind === "who" && x.raise === 10 && x.answer === 12) ?? qs.find((x) => !x.open) ?? null;
  if (!pick) {
    const d = drawPage(svg, v, qs, g);
    edgeLabels(svg, g, v.pos, d);
    header(m, v.pos);
    return { v, qs, g, d };
  }
  g.keep = [pick.key];
  let d, top;
  if (V) {
    g.y0 = 112; g.len = 190; g.maxScale = 1;
    d = drawPage(svg, v, qs, g, { highlight: pick.key });
    top = d.edge + 8;
    header(m, v.pos, { compact: true });
  } else {
    g.maxScale = 1;
    d = drawPage(svg, v, qs, g, { highlight: pick.key, visible: 268 });
    top = d.bottom + 10;
    header(m, v.pos);
    const it = frame === 3 && d.items.find((x) => x.key === pick.key);
    if (it) {
      // a zoom wedge from the sentence's hairline on the page down to the strip of chapters below
      const [hx1, hy] = d.at(d.ax.start(it.raise), it.row, -4.5);
      const [hx2] = d.at(d.ax.end(it.answer), it.row, -4.5);
      const cw = (W - 112) / (it.answer - it.raise + 5);
      const sx1 = 56 + 2 * cw, sx2 = 56 + (it.answer - it.raise + 3) * cw;
      el("polygon", { points: `${hx1},${hy} ${hx2},${hy} ${sx2},${top} ${sx1},${top}`, fill: "rgba(29,60,240,.07)" }, svg);
      el("line", { x1: hx1, y1: hy, x2: sx1, y2: top, stroke: EDGE, "stroke-width": 1, opacity: 0.55 }, svg);
      el("line", { x1: hx2, y1: hy, x2: sx2, y2: top, stroke: EDGE, "stroke-width": 1, opacity: 0.55 }, svg);
    }
  }
  const e = v.entities.get(pick.who);
  let html;
  if (frame === 2) {
    html = `${sentenceHTML(pick)}${whenHTML(v, pick)}<div class="col">${factsHTML(v, pick, V)}</div><div class="col person">${e ? personHTML(v, e, qs, !V) : ""}</div>`;
  } else {
    const rf = v.facts.get(pick.raiseFact), af = pick.answerFact ? v.facts.get(pick.answerFact) : null;
    html = `<div class="wide">${stripSVG(pick, V ? W - 32 : W - 112, V)}</div>${whenHTML(v, pick)}`
      + `<div class="col"><h3>What raised it</h3><ol>${factLi(v, rf)}</ol></div>`
      + `<div class="col">${af ? `<h3>What answered it</h3><ol>${factLi(v, af)}</ol>` : ""}</div>`;
  }
  addPull(html, top).classList.add(frame === 3 ? "closed" : "opened");
  return { v, qs, g, d };
}

// ---------- first visit: the edge asks where you stopped ----------
function firstVisit(m) {
  const W = innerWidth, H = innerHeight, V = W < 700;
  stage.innerHTML = "";
  const svg = newSVG(W, H);
  const hd = document.createElement("div");
  hd.className = "hd";
  hd.innerHTML = `<p class="book"><b>${esc(m.title)}</b> &nbsp;${fmt(m.last_chapter)} chapters</p><h1>Questions the book has raised</h1>
    <p class="key"><span>Each one sits at the chapter that raised it, and the page ends where your reading does.</span></p>`;
  stage.appendChild(hd);
  const ask = document.createElement("div");
  ask.className = "ask";
  ask.innerHTML = `<p class="big">Where did you stop?</p>
    <p>This blue line is the end of the last chapter you finished. Nothing past it is shown, or even loaded.</p>
    <form><input id="ch" type="text" inputmode="numeric" autocomplete="off" aria-label="Last chapter you finished" placeholder="chapter"><button>Set the edge</button></form>
    <p class="small">Questions answered by then end in a full stop; the ones still open run into the line.</p>`;
  stage.appendChild(ask);
  if (V) {
    const y = 330;
    el("rect", { x: 0, y: y - 18, width: W, height: 18, fill: "rgba(29,60,240,.1)" }, svg);
    el("line", { x1: 0, x2: W, y1: y, y2: y, stroke: EDGE, "stroke-width": 2 }, svg);
    el("text", { x: 16, y: 226, "font-size": 13, fill: GREY }, svg, "chapter 1 starts here");
    el("line", { x1: 16, x2: 60, y1: 236, y2: 236, stroke: GREY }, svg);
    Object.assign(ask.style, { left: "16px", right: "16px", top: `${y + 18}px` });
  } else {
    const x = 470;
    el("rect", { x: x - 20, y: 170, width: 20, height: H - 170, fill: "rgba(29,60,240,.1)" }, svg);
    el("line", { x1: x, x2: x, y1: 170, y2: H, stroke: EDGE, "stroke-width": 2 }, svg);
    el("text", { x: 56, y: 186, "font-size": 13, fill: GREY }, svg, "chapter 1");
    el("line", { x1: 56, x2: 56, y1: 192, y2: 200, stroke: GREY }, svg);
    // the two forms, in plain words, so the page reads before any chapter is set
    const t = el("text", { x: 72, y: 268, "font-size": 17, fill: SHUT }, svg);
    el("tspan", {}, t, "An answered question ends with its");
    el("tspan", { dx: 6, "font-style": "italic", fill: INK }, t, "answer");
    el("tspan", { "font-weight": 800, fill: INK }, t, ".");
    el("text", { x: 72, y: 318, "font-size": 17, "font-weight": 500, fill: INK }, svg, "An open one runs on");
    el("line", { x1: 72 + measure("An open one runs on", 17, 500) + 8, x2: x, y1: 313, y2: 313, stroke: INK, "stroke-width": 1.3 }, svg);
    Object.assign(ask.style, { left: `${x + 40}px`, top: "300px" });
  }
  ask.querySelector("form").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const n = Number.parseInt(ask.querySelector("input").value, 10);
    if (!Number.isInteger(n) || n < m.first_chapter || n > m.last_chapter) {
      ask.querySelector(".small").textContent = `A chapter from ${m.first_chapter} to ${fmt(m.last_chapter)}, please.`;
      return;
    }
    position.set(SID, n);
    position.setSeries(SID);
    live(m);
  });
}

// ---------- live: tap a sentence to lift it out, tap a name to open the person, move the edge ----------
async function live(m) {
  const pos = position.get(SID);
  if (pos == null) { firstVisit(m); ready(); return; }
  const { v, qs, g } = await drawFrame(m, pos, 1);
  // move the edge: one chapter either way, or type where you stopped
  const ctl = document.createElement("div");
  ctl.className = "edgectl";
  ctl.innerHTML = `<button data-d="-1" aria-label="Back one chapter">&minus;1</button><button data-d="1" aria-label="On one chapter">+1</button><button data-d="0">Move the edge</button>`;
  Object.assign(ctl.style, g.vertical ? { right: "6px", bottom: "4px", flexDirection: "column", alignItems: "flex-end", gap: "2px" } : { right: "16px", top: "16px" });
  if (g.vertical) ctl.innerHTML = `<button data-d="0">Move</button>`;
  stage.appendChild(ctl);
  ctl.addEventListener("click", (ev) => {
    const b = ev.target.closest("button");
    if (!b) return;
    const d = Number(b.dataset.d);
    if (d) { position.set(SID, Math.max(m.first_chapter, Math.min(m.last_chapter, pos + d))); live(m); return; }
    for (const n of stage.querySelectorAll(".pull")) n.remove();
    const pull = addPull(`<button class="shut">Back to the page</button><div class="col"><p class="big">Where did you stop?</p>
      <form class="move"><input type="text" inputmode="numeric" autocomplete="off" aria-label="Last chapter you finished" value="${pos}"><button>Set the edge</button></form>
      <p class="since">The edge is the end of the last chapter you finished, from ${m.first_chapter} to ${fmt(m.last_chapter)}.</p></div>`, g.vertical ? innerHeight * 0.45 : innerHeight * 0.55);
    pull.querySelector(".shut").addEventListener("click", () => pull.remove());
    pull.querySelector("form").addEventListener("submit", (e2) => {
      e2.preventDefault();
      const n = Number.parseInt(pull.querySelector("input").value, 10);
      if (!Number.isInteger(n) || n < m.first_chapter || n > m.last_chapter) return;
      position.set(SID, n);
      live(m);
    });
  });
  const open = (it, who) => {
    for (const n of stage.querySelectorAll(".pull")) n.remove();
    const e = v.entities.get(who ?? it?.who);
    const html = it
      ? `${it.open ? sentenceHTML(it) : `<div class="wide">${stripSVG(it, g.vertical ? innerWidth - 32 : innerWidth - 112, g.vertical)}</div>`}${whenHTML(v, it)}<div class="col">${factsHTML(v, it, g.vertical)}</div><div class="col person">${e ? personHTML(v, e, qs, true) : ""}</div>`
      : `<div class="col person">${e ? personHTML(v, e, qs, true) : ""}</div>`;
    const pull = addPull(`<button class="shut">Back to the page</button>${html}`, g.vertical ? innerHeight * 0.3 : innerHeight * 0.42);
    pull.style.overflow = "auto";
    pull.querySelector(".shut").addEventListener("click", () => pull.remove());
    pull.addEventListener("click", (ev) => {
      const a = ev.target.closest("a.nm");
      if (!a) return;
      ev.preventDefault();
      if (v.entities.get(a.dataset.who)) open(null, a.dataset.who);
    });
  };
  stage.querySelector("svg").addEventListener("click", (ev) => {
    const q = ev.target.closest(".q");
    const it = q && qs.find((x) => x.key === q.dataset.key);
    if (it) open(it);
  });
  ready();
}

async function main() {
  try {
    await Promise.all(["400 14px Newsreader", "italic 400 14px Newsreader", "500 17px Newsreader", "800 14px Newsreader", "300 40px Newsreader", "600 15px Newsreader"]
      .map((f) => document.fonts.load(f)));
  } catch { /* the serif fallback still reads */ }
  const m = await wiki.open(SID);
  if (!FRAME) return live(m);
  const pos = position.get(SID);
  if (pos == null) { firstVisit(m); ready(); return; }
  await drawFrame(m, pos, FRAME);
  ready();
}

main().catch((err) => {
  stage.innerHTML = `<p style="padding:24px">Could not draw the page: ${esc(err.message)}</p>`;
  document.documentElement.dataset.cwReady = "1";
  console.error(err);
});
