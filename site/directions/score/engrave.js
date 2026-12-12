// Engraving: SVG strings for clefs, notes, staves and systems, drawn by hand in code (no music font).
// Every mark is computed from the model; nothing about the story is written here.
import { SCALE, KIND_MANY, hash } from "./model.js";

let M = null;
export function use(model) { M = model; }

export const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export const f1 = (n) => Math.round(n * 10) / 10;
export const BLUE = "#1f4fd1";
export const INK = "#1c1a16";
export const SOFT = "#5f5849";
export const DEFS = `<defs><filter id="pencil" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="7"/><feDisplacementMap in="SourceGraphic" scale="1.8"/></filter></defs>`;

export function clef(o, c, x, yb, s) {
  const P = (a, b) => `${f1(x + a * s)},${f1(yb + b * s)}`;
  if (c === "G") {
    o.push(`<path d="M${P(1.5, -1.3)} C${P(0.9, -1.6)} ${P(0.5, -0.7)} ${P(1.2, -0.4)} C${P(2.2, 0)} ${P(2.5, -1.7)} ${P(1.4, -2.05)} C${P(0.1, -2.45)} ${P(-0.3, -0.5)} ${P(0.6, 0.25)} C${P(1.5, 0.95)} ${P(2.7, 0.4)} ${P(2.55, -0.9)} C${P(2.4, -2.3)} ${P(0.95, -3.4)} ${P(1.0, -4.9)} C${P(1.0, -5.9)} ${P(1.75, -6.3)} ${P(1.85, -5.6)} C${P(1.95, -4.7)} ${P(1.05, -4.3)} ${P(1.15, -3.0)} L${P(1.65, 1.8)} C${P(1.75, 2.6)} ${P(0.7, 2.8)} ${P(0.55, 2.15)}" fill="none" stroke="${INK}" stroke-width="${f1(Math.max(0.6, s * 0.24))}" stroke-linecap="round"/>`);
    o.push(`<circle cx="${f1(x + 0.62 * s)}" cy="${f1(yb + 2.05 * s)}" r="${f1(s * 0.32)}"/>`);
  } else if (c === "F") {
    o.push(`<circle cx="${f1(x + 0.45 * s)}" cy="${f1(yb - 3 * s)}" r="${f1(s * 0.42)}"/>`);
    o.push(`<path d="M${P(0.3, -3.2)} C${P(0.5, -4.3)} ${P(2.5, -4.4)} ${P(2.55, -2.8)} C${P(2.6, -1.2)} ${P(1.3, -0.2)} ${P(0.1, 0.5)}" fill="none" stroke="${INK}" stroke-width="${f1(Math.max(0.7, s * 0.3))}" stroke-linecap="round"/>`);
    o.push(`<circle cx="${f1(x + 3.15 * s)}" cy="${f1(yb - 3.5 * s)}" r="${f1(s * 0.22)}"/><circle cx="${f1(x + 3.15 * s)}" cy="${f1(yb - 2.5 * s)}" r="${f1(s * 0.22)}"/>`);
  } else {
    o.push(`<rect x="${f1(x + 0.5 * s)}" y="${f1(yb - s)}" width="${f1(s * 0.35)}" height="${f1(2 * s)}"/><rect x="${f1(x + 1.3 * s)}" y="${f1(yb - s)}" width="${f1(s * 0.35)}" height="${f1(2 * s)}"/>`);
  }
}
export function head(o, x, y, s, hollow, color = INK, extra = "") {
  const rx = 0.64 * s, ry = 0.44 * s;
  if (hollow) o.push(`<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(rx * 0.9)}" ry="${f1(ry * 0.82)}" transform="rotate(-22 ${f1(x)} ${f1(y)})" fill="none" stroke="${color}" stroke-width="${f1(Math.max(0.5, s * 0.17))}"${extra}/>`);
  else o.push(`<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(rx)}" ry="${f1(ry)}" transform="rotate(-22 ${f1(x)} ${f1(y)})" fill="${color}"${extra}/>`);
}
export const line = (o, x1, y1, x2, y2, w = 0.7, c = "#2a2722", extra = "") => o.push(`<line x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}" stroke="${c}" stroke-width="${w}"${extra}/>`);
export const txt = (o, x, y, t, a = "") => o.push(`<text x="${f1(x)}" y="${f1(y)}" ${a}>${t}</text>`);
export function pencilRing(o, x, y, r, cls = "") {
  o.push(`<ellipse class="${cls}" cx="${f1(x)}" cy="${f1(y)}" rx="${f1(r * 1.15)}" ry="${f1(r)}" transform="rotate(-12 ${f1(x)} ${f1(y)})" fill="none" stroke="${BLUE}" stroke-width="${f1(Math.max(1.2, r * 0.16))}" filter="url(#pencil)"/>`);
}
export function multirest(o, x, w, yb, s, n) {
  const ym = yb - 2 * s;
  o.push(`<rect x="${f1(x + w * 0.2)}" y="${f1(ym - 0.45 * s)}" width="${f1(w * 0.6)}" height="${f1(0.9 * s)}"/>`);
  line(o, x + w * 0.2, ym - s, x + w * 0.2, ym + s, 1);
  line(o, x + w * 0.8, ym - s, x + w * 0.8, ym + s, 1);
  txt(o, x + w / 2, yb - 5 * s, `${n}`, `text-anchor="middle" font-weight="700" font-size="${f1(s * 2.2)}"`);
}
export function pencilEnd(o, x, y, label, big = true) {
  const r = big ? 22 : 16;
  o.push(`<path d="M${f1(x - r * 0.9)},${f1(y - r * 0.2)} C${f1(x - r)},${f1(y - r * 1.3)} ${f1(x + r * 1.2)},${f1(y - r * 1.4)} ${f1(x + r * 1.1)},${f1(y - r * 0.1)} C${f1(x + r)},${f1(y + r * 0.9)} ${f1(x - r * 1.1)},${f1(y + r)} ${f1(x - r * 1.05)},${f1(y - r * 0.45)}" fill="none" stroke="${BLUE}" stroke-width="${big ? 2.2 : 1.8}" filter="url(#pencil)" stroke-linecap="round"/>`);
  txt(o, x, y + r * 0.36, `${label}`, `text-anchor="middle" font-family="Fraunces" font-style="italic" font-size="${big ? 19 : 15}" fill="${BLUE}" filter="url(#pencil)"`);
}

// Who earns a staff: rows from castByKind / castTop.
export function rowsFrom(fams, rest) {
  const rows = [];
  for (const f of fams) {
    for (const v of f.rows) if (v) rows.push({ type: v.clef === "X" ? "line" : "staff", v, vs: [v], clef: v.clef, kind: f.kind });
    if (f.rest?.length) rows.push({ type: "line", vs: f.rest, kind: f.kind, shared: true, clef: "X" });
  }
  if (rest?.length) rows.push({ type: "line", vs: rest, kind: "all", shared: true, clef: "X" });
  return rows;
}
const firstOf = (row) => Math.min(...row.vs.map((v) => v.first ?? 1e9));
function rowLabel(row, max = 99) {
  if (!row.shared) {
    const nm = row.v.name.length > max ? row.v.name.slice(0, Math.max(3, Math.floor(max) - 1)).trimEnd() + "…" : row.v.name;
    return `${esc(nm)} <tspan font-style="italic" font-weight="700">${row.v.dyn}</tspan>`;
  }
  const what = row.kind === "all" ? "everyone else" : `other ${KIND_MANY[row.kind]}`;
  return `<tspan font-style="italic">${what}</tspan> <tspan fill="${SOFT}">${row.vs.length}</tspan>`;
}

// One system. cols: [{type:"bar",ch}]. Returns geometry, every note's position, and x for a chapter.
export function system(o, { x0, x1, y, s, cols, rows, detail = false, barNum = 10, labelSize = 11, notes = null, titles = false, hits = false, timeSig = false, chords = false }) {
  const bw = (x1 - x0) / Math.max(1, cols.length);
  cols.forEach((c, i) => { c.x = x0 + i * bw; c.w = bw; });
  const padT = detail ? 2.4 * s : 1.5 * s, lineH = detail ? 4.2 * s : 2.6 * s;
  let cur = y + (titles ? 4.5 * s : detail ? 2 * s : 1.2 * s);
  const top0 = cur;
  for (const r of rows) {
    if (r.type === "staff") { r.yt = cur + padT; r.yb = r.yt + 4 * s; cur = r.yb + padT; r.ym = r.yb - 2 * s; }
    else { r.yl = cur + lineH / 2; r.yt = r.yl - s; r.yb = r.yl + s; r.ym = r.yl; cur += lineH; }
  }
  const clefW = (r) => (r.type === "staff" ? 3.6 * s : 2.4 * s);
  let staffTop = 1e9, staffBot = -1e9;
  const hitO = [];
  if (hits) for (const c of cols) hitO.push(`<rect class="hit" data-ch="${c.ch}" x="${f1(c.x)}" y="${f1(top0 - 14)}" width="${f1(c.w)}" height="${f1(cur - top0 + 14)}" fill="transparent"/>`);
  const allNotes = [];
  for (const r of rows) {
    const f = firstOf(r);
    const last = cols[cols.length - 1].ch;
    if (f > last) continue;
    const startCol = f >= cols[0].ch ? cols.find((c) => c.ch >= f) : cols[0];
    const sx = startCol.x, ex = x1;
    staffTop = Math.min(staffTop, r.yt); staffBot = Math.max(staffBot, r.yb);
    if (r.type === "staff") for (let i = 0; i < 5; i++) line(o, sx - clefW(r), r.yb - i * s, ex, r.yb - i * s, detail ? 0.9 : 0.55);
    else line(o, sx - clefW(r), r.yl, ex, r.yl, r.shared ? 0.5 : 0.7, r.shared ? "#8a8170" : "#2a2722");
    if (r.type === "staff") clef(o, r.clef, sx - clefW(r) + 0.25 * s, r.yb, s * 0.92);
    else if (!r.shared) clef(o, "X", sx - clefW(r), r.yl, s * 0.8);
    const lx = sx - clefW(r) - 4;
    txt(o, lx, r.ym + labelSize * 0.35, rowLabel(r, Math.max(6, (lx - 6) / (labelSize * 0.47) - 3)), `text-anchor="end" font-size="${labelSize}"${r.shared ? ` fill="#4a443a"` : ""}`);
    if (hits && !r.shared) hitO.push(`<rect class="hit" data-v="${esc(r.v.id)}" x="${f1(Math.max(0, lx - Math.min(lx, r.v.name.length * labelSize * 0.5 + 24)))}" y="${f1(r.ym - Math.max(9, (r.yb - r.yt) / 2 + 3))}" width="${f1(Math.min(lx, r.v.name.length * labelSize * 0.5 + 24) + clefW(r) + 4)}" height="${f1(Math.max(18, r.yb - r.yt + 6))}" fill="transparent"/>`);
    for (const c of cols) {
      if (c.ch < startCol.ch) continue;
      const bx = c.x + c.w;
      if (r.type === "staff") line(o, bx, r.yt, bx, r.yb, detail ? 1 : 0.6);
      else line(o, bx, r.yl - s * 0.8, bx, r.yl + s * 0.8, 0.5, "#8a8170");
      if (timeSig && r.type === "staff") {
        const n = M.barOf.get(c.ch)?.n ?? 0;
        txt(o, c.x + 1.3 * s, r.yb - 2.15 * s, `${n}`, `text-anchor="middle" font-weight="700" font-size="${f1(s * 2.3)}"`);
        txt(o, c.x + 1.3 * s, r.yb + 0.1 * s, "4", `text-anchor="middle" font-weight="700" font-size="${f1(s * 2.3)}"`);
      }
      drawNotes(o, r, c, s, detail, allNotes, timeSig);
    }
  }
  // chords: one fact on several staves at one beat, joined by a stroke
  if (chords) {
    const by = new Map();
    for (const n of allNotes) { if (n.row.shared) continue; const k = `${n.ch}:${n.k}`; if (!by.has(k)) by.set(k, []); by.get(k).push(n); }
    for (const g of by.values()) {
      if (g.length < 2) continue;
      const ys = g.map((n) => n.y);
      // a cross-staff chord: a hairline from the highest head to the lowest, then a short curl at each end
      const x = g[0].x - 0.62 * s, y1 = Math.min(...ys), y2 = Math.max(...ys);
      o.push(`<path d="M${f1(x + 0.5 * s)},${f1(y1 - 0.2 * s)} Q${f1(x)},${f1(y1)} ${f1(x)},${f1(y1 + s)} L${f1(x)},${f1(y2 - s)} Q${f1(x)},${f1(y2)} ${f1(x + 0.5 * s)},${f1(y2 + 0.2 * s)}" fill="none" stroke="#7a705c" stroke-width="${f1(Math.max(0.7, s * 0.11))}" opacity=".7"/>`);
    }
  }
  for (const c of cols) {
    if (titles) {
      const bar = M.barOf.get(c.ch);
      o.push(`<rect x="${f1(c.x + 2)}" y="${f1(y)}" width="${f1(s * 4.4)}" height="${f1(s * 2.6)}" fill="none" stroke="${INK}" stroke-width="1.2"/>`);
      txt(o, c.x + 2 + s * 2.2, y + s * 1.95, `${c.ch}`, `text-anchor="middle" font-weight="700" font-size="${f1(s * 1.8)}"`);
      const room = Math.floor((c.w - s * 6) / (s * 0.95));
      const t = bar.title.length > room ? bar.title.slice(0, Math.max(4, room - 1)) + "…" : bar.title;
      txt(o, c.x + s * 5.4, y + s * 1.95, esc(t), `font-style="italic" font-size="${f1(s * 1.9)}"`);
    } else if (c.ch % barNum === 0 || c === cols[0] || c.ch === M.pos) {
      txt(o, c.x + 1, top0 - 2, `${c.ch}`, `font-size="${f1(Math.max(9, s * 2.6))}" font-style="italic" fill="#4a443a"`);
    }
  }
  const lc = cols[cols.length - 1];
  const final = lc.ch === M.pos && staffTop < 1e8;
  if (final) {
    line(o, x1 - s * 0.9, staffTop, x1 - s * 0.9, staffBot, 0.9, INK);
    o.push(`<rect x="${f1(x1 - s * 0.45)}" y="${f1(staffTop)}" width="${f1(s * 0.6)}" height="${f1(staffBot - staffTop)}"/>`);
  }
  if (notes) notes.push(...allNotes);
  return { cols, rows, top: top0, bottom: cur, h: cur - y, staffTop, staffBot, final, hit: hitO.join(""), x0, x1 };
}

export function noteX(c, k, n, s, timeSig) {
  const padL = timeSig ? 3.2 * s : Math.min(c.w * 0.1, 1.2 * s);
  const padR = Math.min(c.w * 0.1, 1.2 * s);
  return c.x + padL + ((k + 0.5) / n) * (c.w - padL - padR);
}

export function drawNotes(o, r, c, s, detail, out, timeSig = false) {
  const bar = M.barOf.get(c.ch);
  if (!bar) return;
  const list = [];
  for (const v of r.vs) for (const nt of v.byBar.get(c.ch) ?? []) list.push({ nt, v });
  const own = [];
  for (const { nt, v } of list) {
    const x = noteX(c, nt.k, nt.n, s, timeSig);
    let y, p = null;
    if (r.type === "staff") { p = SCALE[r.clef].pos[nt.deg]; y = r.yb - (p * s) / 2; }
    else y = r.yl + (r.shared ? (((hash(v.id) % 5) - 2) * 0.35 * s) : 0);
    const sz = nt.own ? s : s * 0.68;
    if (p != null) {
      for (let l = -2; l >= p; l -= 2) line(o, x - 0.95 * sz, r.yb - (l * s) / 2, x + 0.95 * sz, r.yb - (l * s) / 2, 0.8);
      for (let l = 10; l <= p; l += 2) line(o, x - 0.95 * sz, r.yb - (l * s) / 2, x + 0.95 * sz, r.yb - (l * s) / 2, 0.8);
    }
    head(o, x, y, sz, nt.own && nt.open, r.shared ? "#4a443a" : INK);
    if (nt.own && r.type === "staff") own.push({ x, y, p, sz });
    else if (detail && !nt.own && r.type === "staff") line(o, x + 0.58 * sz, y, x + 0.58 * sz, y - 2.6 * sz, 0.8);
    out?.push({ ch: c.ch, k: nt.k, own: nt.own, v, x, y, row: r, fact: nt.fact, sz });
  }
  if (r.type !== "staff" || !own.length || s < 2.6) return;
  const up = own.reduce((a, b) => a + b.p, 0) / own.length < 4;
  const L = 3.3 * s;
  own.sort((a, b) => a.x - b.x);
  const sx = (n) => (up ? n.x + 0.58 * n.sz : n.x - 0.58 * n.sz);
  if (own.length === 1 || !detail) {
    for (const n of own) line(o, sx(n), n.y, sx(n), up ? n.y - L : n.y + L, detail ? 1 : 0.6);
    return;
  }
  const a = own[0], b = own[own.length - 1];
  let ya = up ? Math.min(...own.map((n) => n.y)) - L : Math.max(...own.map((n) => n.y)) + L;
  const slope = Math.max(-0.12, Math.min(0.12, (b.y - a.y) / Math.max(1, sx(b) - sx(a))));
  const tip = (n) => ya + slope * (sx(n) - sx(a));
  for (const n of own) {
    const need = up ? n.y - L / 1.4 : n.y + L / 1.4;
    if (up && tip(n) > need) ya -= tip(n) - need;
    if (!up && tip(n) < need) ya += need - tip(n);
  }
  for (const n of own) line(o, sx(n), n.y, sx(n), tip(n), 1);
  const bt = 0.48 * s * (up ? 1 : -1);
  o.push(`<polygon points="${f1(sx(a))},${f1(tip(a))} ${f1(sx(b))},${f1(tip(b))} ${f1(sx(b))},${f1(tip(b) + bt)} ${f1(sx(a))},${f1(tip(a) + bt)}"/>`);
}

// A strip of one voice's line over chapters from..to, w px wide: a tick per bar it sounds in.
export function lineStrip(v, from, to, w, h = 16, hitBars = false) {
  const o = [];
  const n = Math.max(1, to - from + 1);
  const u = w / n;
  const mid = h / 2;
  const fi = Math.max(0, (v.first ?? to + 1) - from);
  if (fi < n) line(o, fi * u, mid, w, mid, 0.7, "#8a8170");
  for (let i = 0; i < n; i++) {
    const ch = from + i;
    if (!M.barOf.has(ch)) { o.push(`<rect x="${f1(i * u)}" y="${f1(mid - 2)}" width="${f1(u + 0.3)}" height="4" fill="#e2d9c5"/>`); continue; }
    const ns = v.byBar.get(ch);
    if (!ns) continue;
    const own = ns.filter((x) => x.own).length;
    const hh = Math.min(mid - 1, 1 + own * 1.3);
    o.push(`<rect x="${f1(i * u + u * 0.1)}" y="${f1(mid - hh)}" width="${f1(Math.max(1, u * 0.8))}" height="${f1(hh * 2)}" fill="${own ? INK : "#8a8170"}"/>`);
  }
  if (hitBars) for (let i = 0; i < n; i++) if (v.byBar.has(from + i)) o.push(`<rect class="hit" data-ch="${from + i}" data-focus="${esc(v.id)}" x="${f1(i * u - 3)}" y="0" width="${f1(u + 6)}" height="${h}" fill="transparent"/>`);
  return `<svg width="${f1(w)}" height="${h}" style="display:block;overflow:visible">${o.join("")}</svg>`;
}

// The end of one voice's line as a part: bars it sounds in, counted rests, stretches not written yet.
export function partLine(o, items, v, tail, x0, x1, yb, s) {
  const wOf = (it) => (it.type === "bar" ? 3 + it.notes.length * 1.6 : it.type === "rest" ? 5 : 7);
  const tot = items.reduce((a, it) => a + wOf(it), 0) || 1;
  const u = (x1 - x0 - 4 * s) / tot;
  const hit = [];
  line(o, x0, yb, x0, yb - 4 * s, 1);
  clef(o, v.clef === "X" ? "G" : v.clef, x0 + 0.3 * s, yb, s * 0.92);
  let x = x0 + 4 * s;
  const placed = [];
  for (const it of items) {
    const w = wOf(it) * u;
    if (it.type === "gap") {
      txt(o, x + w / 2, yb - 2.6 * s, `${it.from}–${it.to}`, `text-anchor="middle" class="ttl" font-style="italic" font-size="${f1(s * 2.2)}"`);
      txt(o, x + w / 2, yb - 0.4 * s, "not written yet", `text-anchor="middle" class="sc" font-size="${f1(s * 1.6)}"`);
    } else {
      for (let i = 0; i < 5; i++) line(o, x, yb - i * s, x + w, yb - i * s, 0.9);
      if (it.type === "rest") multirest(o, x, w, yb, s, it.n);
      else {
        txt(o, x + 2, yb - 5.2 * s, `${it.ch}`, `font-size="${f1(s * 1.7)}" font-style="italic" fill="#4a443a"`);
        const r = { type: "staff", vs: [v], yb, yt: yb - 4 * s, clef: v.clef === "X" ? "G" : v.clef };
        const out = [];
        drawNotes(o, r, { x, w, ch: it.ch }, s, true, out);
        placed.push(...out);
        hit.push(`<rect class="hit" style="pointer-events:all" data-ch="${it.ch}" data-focus="${esc(v.id)}" x="${f1(x)}" y="${f1(yb - 7 * s)}" width="${f1(w)}" height="${f1(10 * s)}" fill="transparent"/>`);
      }
      line(o, x + w, yb - 4 * s, x + w, yb, 1);
    }
    x += w;
  }
  if (items.length && M.pos === M.lastBar && items[items.length - 1].type !== "gap") {
    line(o, x1 - 0.9 * s, yb - 4 * s, x1 - 0.9 * s, yb, 0.9);
    o.push(`<rect x="${f1(x1 - 0.45 * s)}" y="${f1(yb - 4 * s)}" width="${f1(0.6 * s)}" height="${f1(4 * s)}"/>`);
  }
  tail.forEach((t, i) => {
    const n = placed.find((p) => p.fact.id === t.fact.id && p.own);
    if (!n) return;
    pencilRing(o, n.x, n.y, s * 1.3);
    txt(o, n.x, yb - 6.6 * s, `${i + 1}`, `text-anchor="middle" font-family="Fraunces" font-style="italic" font-size="${f1(s * 2.6)}" fill="${BLUE}"`);
  });
  o.push(hit.join(""));
}
