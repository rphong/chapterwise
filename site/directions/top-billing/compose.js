// The compositor. A bill is set from a measurement (facts per person inside a stretch of chapters), not
// laid out by hand: each count picks a size, equal counts share a line, and every line is cut to fill the
// measure exactly. Big sizes are wood type (generated, any width); small sizes are metal type
// (Old Standard TT), justified with spacing the way a compositor justifies a line of metal.
import { cut, setLine, tracePath, wordSpace } from "./woodtype.js";

export const FACE = '"Old Standard TT", "Libre Caslon Text", serif';
const EXP = 0.8; // size grows as (facts + 1) ^ EXP
export const capOf = (s0, facts) => s0 * (facts + 1) ** EXP;

let CAP = 0.71; // cap height of the metal face as a share of its font size; measured once fonts load
export function measureFace(ctx) {
  ctx.font = `100px ${FACE}`;
  const m = ctx.measureText("H");
  if (m.actualBoundingBoxAscent > 30) CAP = m.actualBoundingBoxAscent / 100;
}

const upper = (s) => s.toUpperCase().replace(/[’']/g, "'");
const woodable = (s) => /^[A-Z .'\-]+$/.test(s);

// ---------- wood lines ----------
const DAG = 0.36; // room for a dagger after a new name, in cap units
function woodWidth(parts, V, c, style, track = 0) {
  const p = cut(V, c, style);
  let w = 0;
  for (const part of parts) w += setLine(part.text, p, track).width + (part.isNew ? DAG : 0);
  return w + (parts.length - 1) * gapOf(p);
}
const gapOf = (p) => wordSpace(p) * 2.6;

// Cut the wood for one line: the weight and counter that fill `target` (measure / cap height).
function solveC(parts, target, style, V) {
  const w0 = woodWidth(parts, V, 0, style), w1 = woodWidth(parts, V, 1, style);
  let c = (target - w0) / (w1 - w0);
  // one secant correction: the slab length is not quite linear in c
  const wc = woodWidth(parts, V, c, style);
  return c + (target - wc) / (w1 - w0);
}
function fitWood(parts, target, style, V0) {
  let V = V0;
  // A wide cut is a heavier cut, as in a wood type maker's extended faces.
  for (let k = 0; k < 3; k++) {
    const c = solveC(parts, target, style, V);
    const want = Math.min(0.26, V0 * (1 + 0.5 * Math.max(0, c - 0.45)));
    if (Math.abs(want - V) < 0.002) break;
    V = want;
  }
  for (let k = 0; k < 9; k++) {
    const c0 = solveC(parts, target, style, V);
    let c = c0;
    if (c >= 0.42 * V) {
      if (c <= 1.25) return { V, c, track: 0, full: true };
      const p = cut(V, 1.25, style);
      const letters = parts.reduce((n, q) => n + q.text.replace(/ /g, "").length, 0);
      const spare = target - woodWidth(parts, V, 1.25, style);
      const track = Math.min(0.22, spare / Math.max(1, letters - parts.length));
      const full = track * Math.max(1, letters - parts.length) >= spare - 1e-6;
      return { V, c: 1.25, track, full, p };
    }
    V *= 0.88;
    if (V < 0.085) return null;
  }
  return null;
}

// ---------- the bill ----------
// bill: { from, to, title, proof, cast: [entry], groups: [entry], places: [entry], chapters: [{n, title}], reader }
// entry: { id, name, facts, mentions, isNew, aliases: [names] }
// opt: { W, pad, s0, woodMin, compact, sections }
export function compose(bill, opt, ctx) {
  const { W } = opt;
  const pad = opt.pad;
  const M = W - 2 * pad;
  const x0 = pad;
  const items = [];
  const hits = [];
  let y = opt.top ?? pad * 0.9;
  const small = Math.max(13, Math.min(16, M * 0.034));
  const metal = (text, size, o = {}) => ({ kind: "metal", text, size, ...o });
  const ruleItem = (yy, kind = "single", w = M, color = "k") => items.push({ kind: "rule", x: x0 + (M - w) / 2, w, y: yy, style: kind, color });

  // Head: the book, the stretch, the legend.
  ruleItem(y, "oxford");
  y += small * 1.1 + 6;
  const ttl = upper(bill.title);
  items.push(metal(ttl, small * 0.95, { x: x0 + M / 2, y, align: "center", track: 0.32, font: "400" }));
  y += small * 0.9;
  const big = Math.min(M * 0.085, small * 2.3);
  y += big * 1.05;
  const range = `${bill.from} – ${bill.to}`;
  items.push({ kind: "range", lead: bill.proof ? "Proof: chapters " : "Chapters ", text: range, size: big, x: x0 + M / 2, y, color: "r" });
  y += big * 0.55 + small * 0.4;
  const legend = bill.legend;
  y = wrapItalic(items, ctx, legend, x0, M, y + small, small * 0.98, "center") + small * 0.3;
  y += 8;
  ruleItem(y, "single");
  y += opt.s0 * 2.2 + 6;

  // The cast, the groups and the places: each a run of tiers from most to least said.
  const sections = [["cast", bill.cast, null], ["groups", bill.groups, "Groups"], ["places", bill.places, "Places"]];
  let tierIndex = 0;
  for (const [key, list, label] of sections) {
    if (!list.length || (opt.sections && !opt.sections.includes(key))) continue;
    if (label) {
      y += small * 0.6;
      ruleItem(y, "short", M * 0.22);
      y += small * 1.5;
      items.push(metal(label, small * 1.05, { x: x0 + M / 2, y, align: "center", italic: true }));
      y += small * 0.9;
    }
    const tiers = new Map();
    for (const e of list) {
      if (!tiers.has(e.facts)) tiers.set(e.facts, []);
      tiers.get(e.facts).push(e);
    }
    const counts = [...tiers.keys()].sort((a, b) => b - a);
    let first = true;
    for (const k of counts) {
      const names = tiers.get(k).sort((a, b) => b.mentions - a.mentions || a.name.localeCompare(b.name));
      const H = capOf(opt.s0, k) * (key === "cast" ? 1 : 0.86);
      const lead = Math.max(H * 0.46, 8);
      y += first ? H * 0.15 : lead;
      first = false;
      const wood = H >= opt.woodMin && names.every((e) => woodable(upper(e.name)));
      if (wood) {
        const style = tierIndex % 2 === 0 ? "gothic" : "antique";
        const V0 = Math.max(0.12, 0.2 - tierIndex * 0.012) * (style === "antique" ? 0.86 : 1);
        y = setWoodTier(items, hits, names, H, M, x0, y, style, V0, opt, ctx);
      } else {
        y = setMetalTier(items, hits, names, H, M, x0, y, ctx);
      }
      tierIndex++;
    }
    y += small * 0.5;
  }

  // The chapters of this stretch, as a programme.
  if (bill.chapters.length && (!opt.sections || opt.sections.includes("chapters"))) {
    y += small * 0.6;
    ruleItem(y, "short", M * 0.22);
    y += small * 1.5;
    items.push(metal("The chapters", small * 1.05, { x: x0 + M / 2, y, align: "center", italic: true }));
    y += small * 0.6;
    const cols = M > 420 ? 2 : 1;
    const per = Math.ceil(bill.chapters.length / cols);
    const colW = M / cols;
    const ls = small * 1.42;
    bill.chapters.forEach((ch, i) => {
      const col = Math.floor(i / per), row = i % per;
      const yy = y + ls * (row + 1);
      const cx = x0 + col * colW;
      items.push(metal(String(ch.n), small * 0.92, { x: cx + small * 2.3, y: yy, align: "right", font: "700" }));
      items.push(metal(fitText(ctx, ch.title, colW - small * 3.4, small), small, { x: cx + small * 3.0, y: yy, align: "left" }));
    });
    y += ls * per + small * 0.6;
  }

  // Foot.
  y += small * 0.4;
  ruleItem(y, "single");
  y += small * 1.55;
  for (const line of bill.foot) {
    y = wrapItalic(items, ctx, line, x0, M, y, small * 0.92, "center") + small * 1.05;
  }
  y -= small * 0.8;
  y += small * 0.2;
  ruleItem(y, "oxford", M, "k");
  y += pad * 0.9;
  return { items, hits, height: y, W, bill };
}

function setWoodTier(items, hits, names, H, M, x0, y, style, V0, opt, ctx) {
  // Pack names into as few lines as fit, then balance them.
  const parts = names.map((e) => ({ text: upper(e.name), isNew: e.isNew, e }));
  const fits = (ps) => !!fitWood(ps, M / H, style, V0);
  let lines = [];
  let cur = [];
  for (const part of parts) {
    if (cur.length && !fits([...cur, part])) { lines.push(cur); cur = []; }
    cur.push(part);
  }
  if (cur.length) lines.push(cur);
  const cOf = (ps) => { const f = fitWood(ps, M / H, style, V0); return f ? f.c - (f.track ? 0 : 0) + f.track * 4 : null; };
  if (lines.length > 1) lines = balance(parts, lines.length, cOf) ?? lines;
  for (const line of lines) {
    let rows = [line];
    if (!fits(line) && line.length === 1) rows = breakName(line[0], (ps) => fits(ps));
    for (const row of rows) {
      let fit = fitWood(row, M / H, style, V0);
      let size = H;
      while (!fit && size > 8) { size *= 0.94; fit = fitWood(row, M / size, style, V0); }
      if (!fit) continue;
      y += size;
      const p = cut(fit.V, fit.c, style);
      const total = woodWidth(row, fit.V, fit.c, style, fit.track) * size;
      let x = x0 + (M - total) / 2;
      for (const part of row) {
        const L = setLine(part.text, p, fit.track, true);
        items.push({ kind: "wood", glyphs: L.glyphs, p, size, x, y, id: part.e.id, color: "k" });
        hits.push({ id: part.e.id, x: x - 4, y: y - size - 4, w: L.width * size + 8, h: size + 8 });
        x += L.width * size;
        if (part.isNew) {
          items.push({ kind: "dagger", x: x + size * 0.05, y: y - size * 0.52, size: Math.min(size * 0.42, 30), color: "r" });
          x += DAG * size;
        }
        if (part !== row[row.length - 1]) {
          items.push({ kind: "lozenge", x: x + (gapOf(p) * size) / 2, y: y - size * 0.5, r: Math.max(1.6, size * 0.075), color: "k" });
        }
        x += gapOf(p) * size;
      }
      y += Math.max(size * 0.16, 4);
      // A wood name with other names it went by gets them in small italic underneath.
      const named = row.filter((part) => part.e.aliases.length && part.last !== false);
      if (named.length) {
        const txt = named.length === 1 && row.length === 1
          ? `also ${listing(named[0].e.aliases)}`
          : named.map((part) => `${part.e.name}, also ${listing(part.e.aliases)}`).join("; ");
        const fs = Math.max(12.5, Math.min(17, size * 0.19));
        y = wrapItalic(items, ctx, txt, x0, M, y + fs * 1.05, fs, "center") + fs * 0.1;
      }
    }
  }
  return y;
}

// The fewest even lines: try every split of the ordered names into n lines and keep the one whose lines
// need the most alike cut (a compositor's eye: no line much wider or narrower than its neighbours).
function balance(parts, n, cOf) {
  if (n !== 2 && n !== 3) return null;
  let best = null, score = Infinity;
  const judge = (groups) => {
    const cs = groups.map(cOf);
    if (cs.some((c) => c == null)) return;
    const s = Math.max(...cs) - Math.min(...cs);
    if (s < score) { score = s; best = groups; }
  };
  if (n === 2) {
    for (let i = 1; i < parts.length; i++) judge([parts.slice(0, i), parts.slice(i)]);
  } else {
    for (let i = 1; i < parts.length - 1; i++) for (let j = i + 1; j < parts.length; j++) {
      judge([parts.slice(0, i), parts.slice(i, j), parts.slice(j)]);
    }
  }
  return best;
}

// A name too long for one line at its size goes onto two (or three) lines of the same size.
function breakName(part, fits) {
  const words = part.text.split(" ");
  let best = null, score = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = { ...part, text: words.slice(0, i).join(" "), isNew: false, cont: false, last: false };
    const b = { ...part, text: words.slice(i).join(" "), cont: true, last: true };
    const s = Math.abs(a.text.length - b.text.length) + (fits([a]) && fits([b]) ? 0 : 100);
    if (s < score) { score = s; best = [[a], [b]]; }
  }
  return best ?? [[part]];
}

function setMetalTier(items, hits, names, H, M, x0, y, ctx) {
  const fs = H / CAP;
  ctx.font = `400 ${fs}px ${FACE}`;
  const wOf = (t, tr = 0.07) => ctx.measureText(t).width + tr * fs * (t.length - 1);
  const parts = names.map((e) => {
    const text = upper(e.name);
    const dag = e.isNew ? fs * 0.45 : 0;
    let track = 0.07, scale = 1;
    if (wOf(text) + dag > M) track = Math.max(0, 0.07 - (wOf(text) + dag - M) / (fs * Math.max(1, text.length - 1)));
    if (wOf(text, track) + dag > M) scale = M / (wOf(text, track) + dag);
    return { text, e, track, scale, w: (wOf(text, track) + dag) * scale };
  });
  // As few lines as hold the names, then the breaks that make those lines most even; each line centred,
  // names parted by a lozenge, as a compositor sets a run of small names on a bill.
  const gap = fs * 1.5;
  const lineW = (ps) => ps.reduce((a, p) => a + p.w, 0) + gap * (ps.length - 1);
  let n = 0;
  { let used = 0; for (const p of parts) { if (!n || used + gap + p.w > M) { n++; used = p.w; } else used += gap + p.w; } }
  const lines = evenBreaks(parts, n, lineW, M);
  lines.forEach((line, li) => {
    y += H + (li ? H * 0.62 : 0);
    let x = x0 + (M - lineW(line)) / 2;
    line.forEach((p, i) => {
      items.push({ kind: "metal", text: p.text, size: fs * p.scale, x, y, align: "left", track: p.track, id: p.e.id, color: "k" });
      hits.push({ id: p.e.id, x: x - 4, y: y - H - 6, w: p.w + 8, h: H + 12 });
      if (p.e.isNew) items.push({ kind: "dagger", x: x + p.w - fs * 0.38 * p.scale, y: y - H * 0.55, size: fs * 0.62, color: "r" });
      x += p.w;
      if (i < line.length - 1) items.push({ kind: "lozenge", x: x + gap / 2, y: y - H * 0.5, r: Math.max(1.3, H * 0.11), color: "k" });
      x += gap;
    });
  });
  return y + H * 0.2;
}

// Split ordered names into n lines no wider than M, keeping the widest line as narrow as it can be.
function evenBreaks(parts, n, lineW, M) {
  const N = parts.length;
  if (n <= 1) return [parts];
  // best[k][i]: least possible widest line setting the first i names in k lines
  const best = Array.from({ length: n + 1 }, () => new Array(N + 1).fill(Infinity));
  const from = Array.from({ length: n + 1 }, () => new Array(N + 1).fill(-1));
  best[0][0] = 0;
  for (let k = 1; k <= n; k++) {
    for (let i = 1; i <= N; i++) {
      for (let j = k - 1; j < i; j++) {
        if (best[k - 1][j] === Infinity) continue;
        const w = lineW(parts.slice(j, i));
        if (w > M && i - j > 1) continue;
        const v = Math.max(best[k - 1][j], w);
        if (v < best[k][i]) { best[k][i] = v; from[k][i] = j; }
      }
    }
  }
  if (best[n][N] === Infinity) return [parts];
  const out = [];
  let i = N;
  for (let k = n; k >= 1; k--) { const j = from[k][i]; out.unshift(parts.slice(j, i)); i = j; }
  return out;
}

// Shift a set item down by dy (for strips cut from a bill).
export function shifted(items, dy) {
  return items.map((it) => ({ ...it, y: it.y + dy, ring: it.ring ? [it.ring[0], it.ring[1] + dy, it.ring[2], it.ring[3]] : it.ring }));
}

// One line of display type cut to the measure (a heading on the entry card, the question on a blank bill).
export function displayLine(text, size, M, x0, y, style = "gothic", V0 = 0.18, color = "k", id = null) {
  const part = { text: upper(text), isNew: false, e: { id } };
  let fit = fitWood([part], M / size, style, V0);
  let s = size;
  while (!fit && s > 8) { s *= 0.94; fit = fitWood([part], M / s, style, V0); }
  if (!fit) return null;
  const p = cut(fit.V, fit.c, style);
  const L = setLine(part.text, p, fit.track, true);
  const w = L.width * s;
  return { kind: "wood", glyphs: L.glyphs, p, size: s, x: x0 + (M - w) / 2, y: y + s, id, color, width: w };
}

function listing(names) {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

function fitText(ctx, text, w, size) {
  ctx.font = `400 ${size}px ${FACE}`;
  if (ctx.measureText(text).width <= w) return text;
  let t = text;
  while (t.length > 3 && ctx.measureText(`${t}…`).width > w) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

function wrapItalic(items, ctx, text, x0, M, y, size, align) {
  ctx.font = `italic 400 ${size}px ${FACE}`;
  const words = text.split(/\s+/);
  const lines = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (cur && ctx.measureText(t).width > M) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  lines.forEach((line, i) => {
    items.push({ kind: "metal", text: line, size, x: align === "center" ? x0 + M / 2 : x0, y: y + i * size * 1.3, align, italic: true, color: "k" });
  });
  return y + (lines.length - 1) * size * 1.3 + size * 0.45;
}

// ---------- drawing: one layout into the ink canvas, under a transform ----------
// Channels: R black ink, G red ink, B "wood" (big type, which carries grain). Drawn with "lighter".
const INKM = { k: "rgb(255,0,0)", r: "rgb(0,255,0)" };
const INKWM = { k: "rgb(255,0,255)", r: "rgb(0,255,255)" };

const FLAT = { k: "#151417", r: "#b0251c" };
export function paint(ctx, layout, opt = {}) {
  const hold = opt.hold ?? null; // an entity id printed in red wherever it appears
  const INK = opt.flat ? FLAT : INKM, INKW = opt.flat ? FLAT : INKWM;
  for (const it of layout.items) {
    const color = hold && it.id === hold ? "r" : it.color ?? "k";
    if (it.kind === "hand") { hand(ctx, it, INK); continue; }
    if (it.kind === "wood") {
      const path = new Path2D();
      for (const o of it.glyphs) {
        if (o.g) tracePath(path, o.g, it.p, it.x + o.x * it.size, it.y, it.size);
      }
      ctx.fillStyle = INKW[color];
      ctx.fill(path, "nonzero");
      for (const o of it.glyphs) {
        if (o.g) continue;
        ctx.font = `700 ${it.size / CAP}px ${FACE}`;
        ctx.fillText(o.ch, it.x + o.x * it.size, it.y);
      }
    } else if (it.kind === "metal") {
      ctx.fillStyle = INK[color];
      ctx.font = `${it.italic ? "italic " : ""}${it.font ?? "400"} ${it.size}px ${FACE}`;
      ctx.textAlign = it.align ?? "left";
      ctx.textBaseline = "alphabetic";
      if ("letterSpacing" in ctx) ctx.letterSpacing = `${(it.track ?? 0) * it.size}px`;
      let x = it.x;
      if (it.track && ctx.textAlign === "center") x += (it.track * it.size) / 2;
      ctx.fillText(it.text, x, it.y);
      if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
      ctx.textAlign = "left";
    } else if (it.kind === "lozenge") {
      ctx.fillStyle = INK[color];
      ctx.beginPath();
      ctx.moveTo(it.x, it.y - it.r * 1.25); ctx.lineTo(it.x + it.r, it.y); ctx.lineTo(it.x, it.y + it.r * 1.25); ctx.lineTo(it.x - it.r, it.y);
      ctx.closePath();
      ctx.fill();
    } else if (it.kind === "dagger") {
      ctx.fillStyle = INK[it.color];
      dagger(ctx, it.x + it.size * 0.22, it.y - it.size * 0.18, it.size * 0.78);
    } else if (it.kind === "range") {
      ctx.textBaseline = "alphabetic";
      ctx.font = `italic 400 ${it.size * 0.62}px ${FACE}`;
      const lw = ctx.measureText(it.lead).width;
      ctx.font = `700 ${it.size}px ${FACE}`;
      const nw = ctx.measureText(it.text).width;
      const left = it.align === "left" ? it.x : it.x - (lw + nw) / 2;
      ctx.fillStyle = INK.k;
      ctx.font = `italic 400 ${it.size * 0.62}px ${FACE}`;
      ctx.fillText(it.lead, left, it.y);
      ctx.fillStyle = INK[it.color];
      ctx.font = `700 ${it.size}px ${FACE}`;
      ctx.fillText(it.text, left + lw, it.y);
    } else if (it.kind === "rule") {
      ctx.fillStyle = INK[color];
      if (it.style === "oxford") {
        ctx.fillRect(it.x, it.y - 3.2, it.w, 2.6);
        ctx.fillRect(it.x, it.y + 1.2, it.w, 0.8);
      } else if (it.style === "short") {
        ctx.fillRect(it.x, it.y - 0.6, it.w, 1.2);
      } else {
        ctx.fillRect(it.x, it.y - 0.5, it.w, 1);
      }
    }
  }
}

// The dagger that marks a name new to this bill: a plain reference mark, cut here like the wood letters
// (the metal face's own dagger is an ornamented one).
function dagger(ctx, cx, top, h) {
  ctx.beginPath();
  ctx.moveTo(cx - 0.055 * h, top); ctx.lineTo(cx + 0.055 * h, top);
  ctx.lineTo(cx + 0.02 * h, top + h); ctx.lineTo(cx - 0.02 * h, top + h);
  ctx.closePath();
  const yb = top + 0.27 * h;
  ctx.moveTo(cx - 0.25 * h, yb - 0.032 * h); ctx.lineTo(cx + 0.25 * h, yb - 0.032 * h);
  ctx.lineTo(cx + 0.23 * h, yb + 0.042 * h); ctx.lineTo(cx - 0.23 * h, yb + 0.042 * h);
  ctx.closePath();
  ctx.fill("nonzero");
}

// A mark in red pencil (a stroke and a note), for the side-by-side frame.
function hand(ctx, it, INK) {
  ctx.strokeStyle = INK.r;
  ctx.fillStyle = INK.r;
  ctx.lineWidth = it.w ?? 2.2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (it.path) {
    ctx.beginPath();
    it.path.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
  }
  if (it.ring) {
    const [x, y, w, h] = it.ring;
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + h / 2, w / 2 + 7, h / 2 + 6, -0.03, 0.15, Math.PI * 2 + 0.35);
    ctx.stroke();
  }
  if (it.arrow) {
    const [x, y, a] = it.arrow;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a + 2.6) * 13, y + Math.sin(a + 2.6) * 13);
    ctx.lineTo(x, y);
    ctx.lineTo(x + Math.cos(a - 2.6) * 13, y + Math.sin(a - 2.6) * 13);
    ctx.stroke();
  }
  if (it.note) {
    ctx.font = `italic 400 ${it.size}px ${FACE}`;
    ctx.textAlign = it.align ?? "left";
    it.note.split("\n").forEach((line, i) => ctx.fillText(line, it.nx, it.ny + i * it.size * 1.25));
    ctx.textAlign = "left";
  }
}
