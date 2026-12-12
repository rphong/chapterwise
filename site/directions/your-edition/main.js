// Your Edition, round 3: a binding that takes successive impressions. One cloth cover per book; every person,
// place and thing the reader has met is an engraved rosette, cut one stroke per known fact, at a place fixed by
// the chapter it entered. Every story word on screen arrives from the wiki at run time: wiki.viewOf(sid, n) with
// n at or below the reader's chapter (position.get). Nothing here names anything from any book.
import { Wiki, position } from "../../core/wiki.js";
import { renderRefs, weight } from "../../core/gate.js";
import { bookHref, href, parseRoute } from "../../core/routes.js";
import { Foil } from "./foil.js";

const Q = new URLSearchParams(location.search);
const FRAME = Number(Q.get("frame")) || 0;
const PLAY = Q.get("play") || "";
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
const PHONE = () => innerWidth <= 760;
const DPR = Math.min(2, window.devicePixelRatio || 1);
const wiki = new Wiki("../../data");
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (n) => Number(n).toLocaleString("en-US");
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const easeInOut = (x) => { x = clamp(x, 0, 1); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const ub = (arr, v) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] <= v) lo = m + 1; else hi = m; } return lo; };
function hash32(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return (h ^ (h >>> 15)) >>> 0; }
const CLOTHS = [["#12464f", "#e2bd62"], ["#6e1f2a", "#e6c273"], ["#1d3a6b", "#e0c06a"], ["#27492f", "#e3c46c"], ["#3a2a52", "#e0b47a"]];
const KIND = { character: "A person", place: "A place", group: "A group", event: "An event", item: "A thing", concept: "An idea" };
const ranges = (nums) => { const out = []; for (const n of [...nums].sort((a, b) => a - b)) { const l = out[out.length - 1]; if (l && n === l[1] + 1) l[1] = n; else out.push([n, n]); } return out; };
const spanText = ([f, t]) => (f === t ? `Chapter ${f} is` : `Chapters ${f}–${t} are`);

// ---------- The placement law: an invisible coil. A chapter's place depends only on its number and the book's total. ----------
// The coil starts outside a round well at the centre (where the large engraving sits) and is never drawn.
const CW = 1000, CH = 1500, CX = 500, CY = 850, R = 452, R0 = 178, TURNS = 8, PITCH = (R - R0) / TURNS, EXP = 0.5;
function law(total) {
  const rOf = (t) => Math.sqrt(R0 * R0 + (R * R - R0 * R0) * Math.pow(clamp(t, 0, total) / total, EXP));
  const at = (t) => { const r = rOf(t), th = (2 * Math.PI * (r - R0)) / PITCH, a = th - Math.PI / 2; return { x: CX + r * Math.cos(a), y: CY + r * Math.sin(a), r, a }; };
  return { total, rOf, at };
}

// ---------- A rosette: everything about its look comes from its id; its size and strokes from its facts ----------
// Facts are cut in chronological order into concentric bands, inside out. Band j holds sym*(j+1) cuts, so a
// fact never moves once cut, and each new fact is one new stroke at the open end of the outer band.
const U = 3.8; // band pitch on the cover, in cover units
function rosetteOf(id) { const h = hash32(id); return { sym: 5 + (h % 6), style: (h >>> 4) % 4, rot: ((h >>> 8) % 360) * Math.PI / 180 }; }
function bandOf(i, sym) { let j = 0, start = 0; while (i >= start + sym * (j + 1)) { start += sym * (j + 1); j++; } return { j, s: i - start, cap: sym * (j + 1) }; }
const bandsFor = (n, sym) => (n <= 0 ? 0 : bandOf(n - 1, sym).j + 1);
const radiusOf = (n, sym, u = U) => u * (1.25 + bandsFor(n, sym));

function modelOf(book, view, total = book.last) {
  const L = law(total), marks = [];
  for (const ch of view.chapters) {
    const ids = [...new Set(ch.entities.map((e) => e.id))].filter((id) => view.entities.get(id)?.intro === ch.chapter);
    ids.forEach((id, i) => {
      const e = view.entities.get(id), t = ch.chapter - 1 + (i + 0.5) / ids.length, p = L.at(t);
      marks.push({ id, e, name: e.name, type: e.type, intro: ch.chapter, t, x: p.x, y: p.y, ro: rosetteOf(id),
        fch: e.facts.map((f) => f.chapter).sort((a, b) => a - b), seen: [...e.appearances].sort((a, b) => a - b), wt: weight(e) });
    });
  }
  return { book, L, view, marks, byId: new Map(marks.map((m) => [m.id, m])), written: view.chapters.map((c) => c.chapter), missing: new Set(view.missing), pos: view.pos };
}
// facts visible at chapter-time t: whole chapters below t, and within chapter ceil(t) one fact after another
function factsAt(m, t) {
  const c = Math.floor(t + 1e-9), n0 = ub(m.fch, c), f = t - c;
  if (f <= 1e-9) return n0;
  const k = ub(m.fch, c + 1) - n0; return n0 + Math.min(k, Math.floor(f * k + 0.5));
}
const cutTime = (m, i) => { const c = m.fch[i], j = i - ub(m.fch, c - 1), k = ub(m.fch, c) - ub(m.fch, c - 1); return c - 1 + (j + 0.5) / k; };
function lustreAt(model, m, t) {
  const i = ub(m.seen, t + 1e-9); const last = i ? m.seen[i - 1] : m.intro;
  return clamp(1 - (ub(model.written, t + 1e-9) - ub(model.written, last)) / 12, 0, 1);
}
const lastWritten = (model, t) => { const i = ub(model.written, t + 1e-9) - 1; return i >= 0 ? model.written[i] : null; };
// the change to show: the mark that gained most in the reader's last written chapter, preferring one met earlier
function latestChange(model, t) {
  const c = lastWritten(model, t); if (c == null) return null;
  const inC = (m) => ub(m.fch, c) - ub(m.fch, c - 1);
  const live = model.marks.filter((m) => m.intro <= c && inC(m) > 0);
  const old = live.filter((m) => m.intro < c).sort((a, b) => inC(b) - inC(a) || b.wt - a.wt);
  const pick = old[0] ?? live.sort((a, b) => b.wt - a.wt)[0] ?? model.marks.filter((m) => m.intro === c).sort((a, b) => b.wt - a.wt)[0];
  return pick ? { m: pick, c, k: inC(pick) } : null;
}

// ---------- An advance: chapter time as a function of elapsed ms. The cover holds still; areas take gold in order. ----------
function makeAdvance(model, a, b, start) {
  const steps = [], written = []; for (let c = a + 1; c <= b; c++) if (!model.missing.has(c)) written.push(c);
  const one = written.length <= 1, d = one ? 1900 : clamp(4200 / Math.max(1, written.length), 22, 700);
  for (let c = a + 1; c <= b; c++) {
    const miss = model.missing.has(c);
    steps.push(REDUCED ? 0 : miss ? (model.missing.has(c - 1) && c - 1 > a ? 0 : 1300) : d);
  }
  const cum = [0]; for (const x of steps) cum.push(cum[cum.length - 1] + x);
  const D = cum[cum.length - 1];
  const eOf = (t) => { const x = clamp(t - a, 0, b - a), i = Math.min(Math.floor(x), steps.length - 1); return i < 0 ? 0 : cum[i] + steps[i] * (x - i); };
  const chapterAt = (e) => {
    if (D === 0 || e >= D) return b; if (e <= 0) return a;
    const i = clamp(ub(cum, e) - 1, 0, steps.length - 1), f = steps[i] ? (e - cum[i]) / steps[i] : 1;
    return a + i + f;
  };
  return { a, b, D, start, eOf, chapterAt, one };
}

// ---------- Drawing. One painter; a palette makes it either the GPU mask or a flat small cover. ----------
// Mask channels: R = foil coverage, B = lustre x coverage, G = blind tooling where no foil, glint where foil.
const MASK = { bg: "#000", comp: "lighter", foil: (l, f) => `rgb(255,${Math.round(255 * f)},${Math.round(255 * l)})`, blind: (v) => `rgb(0,${Math.round(255 * v)},0)` };
const flat = (cloth, foil) => ({ bg: cloth, comp: "source-over", foil: (l) => withAlpha(foil, 0.4 + 0.6 * l), blind: (v) => `rgba(0,0,0,${0.3 * v})` });
function withAlpha(hex, a) { return `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(",")},${a})`; }
function wrapTitle(ctx, title, max) {
  const lines = [""];
  for (const w of String(title).split(/\s+/)) { const t = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${w}` : w; if (ctx.measureText(t).width > max && lines[lines.length - 1]) lines.push(w); else lines[lines.length - 1] = t; }
  return lines;
}
function core(ctx, type, x, y, r) { // the centre of a rosette: an abstract mark of its kind
  ctx.beginPath();
  if (type === "place") ctx.rect(x - r * 0.8, y - r * 0.8, r * 1.6, r * 1.6);
  else if (type === "event") { ctx.moveTo(x, y - r * 1.1); ctx.lineTo(x + r * 1.1, y); ctx.lineTo(x, y + r * 1.1); ctx.lineTo(x - r * 1.1, y); ctx.closePath(); }
  else if (type === "group") { ctx.arc(x - r * 0.5, y, r * 0.5, 0, 7); ctx.moveTo(x + r, y); ctx.arc(x + r * 0.5, y, r * 0.5, 0, 7); }
  else if (type === "item") { ctx.arc(x, y, r, 0, 7); ctx.moveTo(x + r * 0.45, y); ctx.arc(x, y, r * 0.45, 0, 7, true); }
  else if (type === "concept") { ctx.rect(x - r, y - r * 0.28, r * 2, r * 0.56); ctx.rect(x - r * 0.28, y - r, r * 0.56, r * 2); }
  else ctx.arc(x, y, r * 0.9, 0, 7);
  ctx.fill(type === "item" ? "evenodd" : "nonzero");
}
// one rosette. n: cuts visible; fresh: index from which cuts are this chapter's; flashOf(i): glint per cut
function rosette(ctx, pal, m, x, y, u, n, fresh, lus, k, flashOf, whole) {
  const { sym, style, rot } = m.ro, c0 = u * 1.25;
  ctx.fillStyle = pal.foil(Math.max(lus, n > fresh ? 0.9 : 0), whole);
  core(ctx, m.type, x, y, c0 * 0.62);
  if (n <= 0) return;
  const bw = u * 0.62; // the dark interval between bands is the other 38%
  const nb = bandsFor(n, sym), slot = (2 * Math.PI * (c0 + u)) / (sym * 2) * k; // device px per cut, inner band
  const detail = slot > 3.2 && bw * k > 2.2;
  for (let j = 0; j < nb; j++) {
    const ri = c0 + j * u + u * 0.19, ro = ri + bw, cap = sym * (j + 1), first = (sym * j * (j + 1)) / 2;
    const have = Math.min(cap, n - first), st = (style + j) % 4;
    if (!detail) { // whole-cover scale: the band is one solid arc, its fresh end lit
      const mid = (ri + ro) / 2, a0 = rot - Math.PI / 2;
      const seg = (s0, s1, l, f) => { if (s1 <= s0) return; ctx.strokeStyle = pal.foil(l, f); ctx.lineWidth = bw; ctx.lineCap = "butt"; ctx.beginPath(); ctx.arc(x, y, mid, a0 + (2 * Math.PI * s0) / cap, a0 + (2 * Math.PI * s1) / cap); ctx.stroke(); };
      const fs = clamp(fresh - first, 0, have);
      seg(0, fs, lus * 0.7, whole); seg(fs, have, 1, Math.max(0.32, whole, flashOf(first + have - 1)));
      continue;
    }
    for (let s = 0; s < have; s++) {
      const i = first + s, a = rot - Math.PI / 2 + (2 * Math.PI * (s + 0.5)) / cap, half = Math.PI / cap;
      const isNew = i >= fresh, l = isNew ? 1 : lus * 0.7, f = Math.max(isNew ? 0.32 : 0, whole, flashOf(i));
      ctx.strokeStyle = ctx.fillStyle = pal.foil(l, f);
      const cs = Math.cos(a), sn = Math.sin(a), lw = Math.max(bw * (isNew ? 0.3 : 0.2), 1.1 / k);
      ctx.lineWidth = lw; ctx.lineCap = "round";
      ctx.beginPath();
      if (st === 0) { ctx.moveTo(x + cs * ri, y + sn * ri); ctx.lineTo(x + cs * ro, y + sn * ro); ctx.stroke(); }
      else if (st === 1) { // a petal
        const mr = (ri + ro) / 2, w = Math.min(half * mr * 0.8, bw * 0.42);
        ctx.ellipse(x + cs * mr, y + sn * mr, bw / 2, w, a, 0, 2 * Math.PI); ctx.fill();
      } else if (st === 2) { // a chevron tooth
        const p = (rr, aa) => [x + Math.cos(aa) * rr, y + Math.sin(aa) * rr];
        ctx.moveTo(...p(ri, a - half * 0.85)); ctx.lineTo(...p(ro, a)); ctx.lineTo(...p(ri, a + half * 0.85)); ctx.stroke();
      } else { const mr = (ri + ro) / 2; ctx.arc(x + cs * mr, y + sn * mr, Math.min(bw * 0.36, half * mr * 0.7), 0, 2 * Math.PI); ctx.fill(); }
      if (isNew) { // this chapter's cut: a clean incision through the band, standing out past its edge until the next chapter
        const r1 = ro + u * 0.9, w1 = Math.max(bw * 0.42, 1.5 / k), nx = -sn * w1, ny = cs * w1, fl = flashOf(i);
        // the impression around it: the cloth pressed flat in a tight blind halo, deeper while the cut is hot
        ctx.strokeStyle = pal.blind(0.35 + 0.6 * fl); ctx.lineWidth = w1 * (2.6 + 1.4 * fl); ctx.lineCap = "round"; ctx.beginPath();
        ctx.moveTo(x + cs * (ri - u * 0.1), y + sn * (ri - u * 0.1)); ctx.lineTo(x + cs * (r1 + w1), y + sn * (r1 + w1)); ctx.stroke();
        ctx.fillStyle = pal.foil(l, f);
        ctx.beginPath(); ctx.moveTo(x + cs * (ri - u * 0.15) + nx * 0.5, y + sn * (ri - u * 0.15) + ny * 0.5); ctx.lineTo(x + cs * r1 + nx * 0.5, y + sn * r1 + ny * 0.5);
        ctx.lineTo(x + cs * (r1 + w1 * 1.6), y + sn * (r1 + w1 * 1.6)); ctx.lineTo(x + cs * r1 - nx * 0.5, y + sn * r1 - ny * 0.5);
        ctx.lineTo(x + cs * (ri - u * 0.15) - nx * 0.5, y + sn * (ri - u * 0.15) - ny * 0.5); ctx.closePath(); ctx.fill(); // a graver's cut: flat sides, pointed tip
      }
    }
  }
}

// s: { book, model|null, t, e, adv, sel, glintSel } ; view: {x, y, w}; k: device px per cover unit
function paint(ctx, pal, s, view, k, W, H) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = pal.comp;
  ctx.setTransform(k, 0, 0, k, -view.x * k, -view.y * k);
  const px = 1 / k, L = law(s.book.last), t = s.t ?? 0, model = s.model;
  // blind tooling: one frame and the spine
  ctx.strokeStyle = pal.blind(0.8); ctx.lineWidth = Math.max(4, 1.4 * px); ctx.strokeRect(70, 52, 860, 1396);
  ctx.strokeStyle = pal.blind(0.7); ctx.lineWidth = Math.max(5, 1.5 * px); ctx.beginPath(); ctx.moveTo(38, 0); ctx.lineTo(38, CH); ctx.stroke();
  // lettering: a heavier cut so the strokes hold against the weave
  ctx.fillStyle = pal.foil(0.92, 0); ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
  ctx.font = "560 92px Fraunces, Georgia, serif";
  const lines = wrapTitle(ctx, s.book.title, 760);
  lines.forEach((ln, i) => ctx.fillText(ln, CX, 178 + i * 96 - (lines.length - 1) * 20));
  ctx.font = "italic 500 36px Newsreader, Georgia, serif";
  if (s.book.author) ctx.fillText(s.book.author, CX, 186 + lines.length * 96 - (lines.length - 1) * 20);
  ctx.font = "italic 500 42px Fraunces, Georgia, serif";
  ctx.fillText(model && t > 0 ? `the edition of chapter ${Math.floor(t + 1e-6)}` : "not yet begun", CX, 1370);
  ctx.font = "500 25px Fraunces, Georgia, serif";
  ctx.fillText(`of ${fmt(L.total)} chapters`, CX, 1412);
  if (!model || t <= 0) return;
  const adv = s.adv, e = s.e ?? 0;
  const prevW = (() => { const c = lastWritten(model, t); return c == null ? 0 : c - 1; })();
  // unwritten chapters: a clean break in the field and an upright caption in blind, once the reader is past them
  for (const [from, to] of ranges([...model.missing].filter((c) => c <= Math.floor(t)))) {
    const mid = L.at((from - 1 + to) / 2), r = (L.rOf(from - 1) + L.rOf(to)) / 2;
    const y = CY + r + 4, size = clamp((L.rOf(to) - L.rOf(from - 1)) * 0.5, 16, 26);
    ctx.fillStyle = pal.foil(0.55, 0); ctx.font = `560 ${size}px Fraunces, Georgia, serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(`chapters ${from}–${Math.min(to, Math.floor(t))} not written yet`, CX, y);
    void mid;
  }
  // the rosettes, largest first so small ones stay legible on top
  const vis = model.marks.filter((m) => m.t <= t).sort((a, b) => b.fch.length - a.fch.length);
  for (const m of vis) {
    const n = factsAt(m, t), fresh = Math.min(n, ub(m.fch, prevW));
    let whole = 0;
    if (adv && m.t > adv.a) whole = Math.exp(-Math.max(0, e - adv.eOf(m.t)) / 420);
    if (s.sel === m.id) whole = Math.max(whole, 0.55);
    const flashOf = adv ? (i) => (m.fch[i] > adv.a ? Math.exp(-Math.max(0, e - adv.eOf(cutTime(m, i))) / 520) : 0) : () => 0;
    rosette(ctx, pal, m, m.x, m.y, U, n, fresh, lustreAt(model, m, t), k, flashOf, whole);
    if (s.sel === m.id && radiusOf(n, m.ro.sym) * k < 70) { // the chosen mark: one fine lit ring, only while it is small on screen
      ctx.strokeStyle = pal.foil(1, 1); ctx.lineWidth = Math.max(1.2, 1.6 * px);
      ctx.beginPath(); ctx.arc(m.x, m.y, radiusOf(n, m.ro.sym) + Math.max(4, 5 * px), 0, 2 * Math.PI); ctx.stroke();
    }
  }
  if (s.peel) peelSheet(ctx, pal, s.peel, k);
  // the well and its large engraving: the chosen mark again, in detail, without moving the original
  const big = s.sel ? model.byId.get(s.sel) : null;
  if (big && big.t <= t) {
    const n = factsAt(big, t), nb = Math.max(1, bandsFor(n, big.ro.sym)), u = Math.min(30, (R0 - 22) / (1.25 + nb));
    ctx.strokeStyle = pal.blind(0.85); ctx.lineWidth = Math.max(2, 1.2 * px);
    ctx.beginPath(); ctx.arc(CX, CY, R0 - 10, 0, 2 * Math.PI); ctx.stroke();
    const flashOf = adv ? (i) => (big.fch[i] > adv.a ? Math.exp(-Math.max(0, e - adv.eOf(cutTime(big, i))) / 520) : 0) : () => 0;
    rosette(ctx, pal, big, CX, CY, u, n, Math.min(n, ub(big.fch, prevW)), lustreAt(model, big, t), Math.max(k, 6), flashOf, 0);
  }
}

// The leaf of foil over one cut, peeled diagonally: the part still down is dull leaf, the flap is folded back
// across a moving crease and catches the side light, and where it has come away the leaf is left with a torn edge.
function clipHalf(poly, d, s0, keepAbove) { // Sutherland-Hodgman against the line dot(q, d) = s0
  const out = [], side = (q) => (keepAbove ? 1 : -1) * (q[0] * d[0] + q[1] * d[1] - s0);
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], sp = side(p), sq = side(q);
    if (sp >= 0) out.push(p);
    if (sp * sq < 0) { const u = sp / (sp - sq); out.push([p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u]); }
  }
  return out;
}
function peelSheet(ctx, pal, pl, k) {
  const { x, y, a, h, p } = pl, c = Math.cos(a), s = Math.sin(a), toW = ([u, v]) => [x + u * c - v * s, y + u * s + v * c];
  const sq = [[-h, -h], [h, -h], [h, h], [-h, h]], d = [Math.SQRT1_2, Math.SQRT1_2], s0 = -h * Math.SQRT2 + 2 * h * Math.SQRT2 * p;
  const fill = (poly, style) => { if (poly.length < 3) return; ctx.fillStyle = style; ctx.beginPath(); poly.map(toW).forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); ctx.closePath(); ctx.fill(); };
  const down = clipHalf(sq, d, s0, true), up = clipHalf(sq, d, s0, false).map(([u, v]) => { const dd = u * d[0] + v * d[1] - s0; return [u - 2 * dd * d[0], v - 2 * dd * d[1]]; });
  fill(down, pal.foil(0.12, 0));
  // the crease: the edge of the leaf still down, torn rather than cut, and bright where it faces the side light
  const ends = down.filter((q) => Math.abs(q[0] * d[0] + q[1] * d[1] - s0) < 1e-6);
  if (p > 0.02 && ends.length === 2) {
    let rnd = pl.seed; const r = () => ((rnd = Math.imul(rnd ^ (rnd >>> 15), 2246822507) >>> 0) / 4294967296);
    ctx.strokeStyle = pal.foil(1, 0.9); ctx.lineWidth = Math.max(0.2, 1.2 / k); ctx.beginPath();
    for (let i = 0, n = 34; i <= n; i++) {
      const f = i / n, u = ends[0][0] + (ends[1][0] - ends[0][0]) * f + d[0] * (r() * 0.5) * h * 0.07, v = ends[0][1] + (ends[1][1] - ends[0][1]) * f + d[1] * (r() * 0.5) * h * 0.07;
      const q = toW([u, v]); if (i) ctx.lineTo(...q); else ctx.moveTo(...q);
    }
    ctx.stroke();
  }
  // contact shadow under the flap's fold, then the flap itself
  if (up.length >= 3) {
    ctx.strokeStyle = pal.blind(0.9); ctx.lineWidth = Math.max(0.6, 2.4 / k); ctx.beginPath();
    if (ends.length === 2) { const off = (q) => toW([q[0] - d[0] * 0.25 * h * 0.08, q[1] - d[1] * 0.25 * h * 0.08]); ctx.moveTo(...off(ends[0])); ctx.lineTo(...off(ends[1])); ctx.stroke(); }
    fill(up, pal.foil(0.95, 0.55));
  }
}

// ---------- Page state ----------
const S = { books: [], book: null, model: null, t: 0, adv: null, sel: null, view: { x: 0, y: 0, w: CW }, zoom: null, inspect: false,
  light: { x: 330, y: 520 }, tilt: { x: 0, y: 0 }, dev: null, lightMode: "travel", dirty: true, foil: null, mask: null, cssW: 0, cssH: 0, ready: false, frozenE: null, chosen: false };
const views = new Map();
const viewAt = (sid, n) => { const key = `${sid}@${n}`; if (!views.has(key)) views.set(key, wiki.viewOf(sid, n)); return views.get(key); };
function forgetAbove(sid, n) { for (const key of [...views.keys()]) { const [id, m] = key.split("@"); if (id === sid && Number(m) > n) views.delete(key); } }
const STRUCK_KEY = (sid) => `chapterwise:your-edition:struck:${sid}`;

function layout() {
  const phone = PHONE();
  const cssW = phone ? 260 : Math.round(clamp(Math.min((innerHeight - 120) / 1.5, innerWidth - 64 - 440 - 64), 300, 620)), cssH = Math.round(cssW * 1.5);
  if (cssW === S.cssW && cssH === S.cssH) return;
  S.cssW = cssW; S.cssH = cssH;
  const cv = $("#gl"); cv.style.width = `${cssW}px`; cv.style.height = `${cssH}px`;
  cv.width = Math.round(cssW * DPR); cv.height = Math.round(cssH * DPR);
  S.mask.width = cv.width; S.mask.height = cv.height;
  $("#coverbox").style.width = `${cssW}px`;
  S.foil?.resize(cv.width, cv.height);
  S.dirty = true;
}
const viewH = (w) => w * (S.cssH / S.cssW);
function clampView(v) { const h = viewH(v.w); return { w: v.w, x: clamp(v.x, Math.min(0, CW - v.w), Math.max(0, CW - v.w)), y: clamp(v.y, Math.min(0, CH - h), Math.max(0, CH - h)) }; }
function zoomTo(cx, cy, w, instant = false, D = 380) {
  const to = clampView({ x: cx - w / 2, y: cy - viewH(w) / 2, w });
  if (instant || REDUCED) { S.view = to; S.zoom = null; } else S.zoom = { from: { ...S.view }, to, start: performance.now(), D };
  S.dirty = true; syncZoomUi(to.w);
}
function syncZoomUi(w) {
  const z = w < CW - 1; $("#whole").hidden = !z && !S.inspect;
  $("#coverbox").classList.toggle("inspect", z || S.inspect);
}

function drawMask(now) {
  const e = S.adv ? (S.frozenE ?? now - S.adv.start) : 0;
  const t = S.adv ? S.adv.chapterAt(e) : S.t;
  if (S.peel) S.peel.p = S.peel.start == null ? 0 : easeInOut((now - S.peel.start) / 2600);
  const s = { book: S.book, model: S.model, t, e, adv: S.adv, sel: S.sel, peel: S.peel };
  if (!S.foil.gl) { const cv = $("#gl"); paint(cv.getContext("2d"), flat(S.book.cloth[0], S.book.cloth[1]), s, S.view, cv.width / S.view.w, cv.width, cv.height); return t; }
  paint(S.mask.getContext("2d"), MASK, s, S.view, S.mask.width / S.view.w, S.mask.width, S.mask.height);
  S.foil.upload(S.mask);
  return t;
}
function tick(now) {
  if (S.zoom) {
    const z = S.zoom, u = easeInOut((now - z.start) / z.D);
    S.view = { x: z.from.x + (z.to.x - z.from.x) * u, y: z.from.y + (z.to.y - z.from.y) * u, w: z.from.w + (z.to.w - z.from.w) * u };
    if (u >= 1) S.zoom = null;
    S.dirty = true;
  }
  if (S.adv && S.frozenE == null) {
    const st = S.adv, e = now - st.start; S.dirty = true;
    gapCaption(st.chapterAt(e));
    if (e >= st.D + 900) { S.adv = null; S.t = st.b; gapCaption(null); S.onAdvanceEnd?.(st); }
  }
  if (S.lightMode === "travel" && !REDUCED && FRAME === 0) {
    const q = now * 0.001;
    S.light = { x: 500 + 420 * Math.sin(q * 0.42), y: 760 + 560 * Math.sin(q * 0.29 + 1.2) };
    if (S.dev) S.light = { x: S.light.x * 0.4 + (500 + S.dev.x * 700) * 0.6, y: S.light.y * 0.4 + (750 + S.dev.y * 900) * 0.6 };
  } else if (S.lightMode === "sweep") {
    const u = clamp((now - S.sweepStart) / 2400, 0, 1), q = easeInOut(u);
    S.light = { x: -120 + 1240 * q, y: 260 + 900 * q };
  }
  if (S.peel && S.peel.start != null && S.peel.p < 1) S.dirty = true;
  if (S.dirty) { S.dirty = false; S.lastT = drawMask(now); }
  const vh = viewH(S.view.w), lx = clamp((S.light.x - (S.view.x + S.view.w / 2)) / (S.view.w / 2), -1, 1), ly = clamp((S.light.y - (S.view.y + vh / 2)) / (vh / 2), -1, 1);
  const kT = REDUCED || FRAME ? 1 : 0.08;
  S.tilt = { x: S.tilt.x + (lx - S.tilt.x) * kT, y: S.tilt.y + (ly - S.tilt.y) * kT };
  if (!REDUCED) $("#coverbox").style.transform = `perspective(1600px) rotateY(${(S.tilt.x * 3).toFixed(2)}deg) rotateX(${(-S.tilt.y * 2.5).toFixed(2)}deg)`;
  S.foil.draw(S.view, vh, S.light, S.book.cloth, S.mask.width / S.view.w, S.tilt);
  if (!S.ready) { S.ready = true; requestAnimationFrame(() => { document.documentElement.dataset.cwReady = "1"; S.onReady?.(); }); }
}
let ticking = false;
function kick() { if (!ticking) { ticking = true; requestAnimationFrame(function loop(n) { tick(n); requestAnimationFrame(loop); }); } }
function gapCaption(t) { // upright, over the still cover, while an advance crosses unwritten chapters
  const el = $("#gap"), M = S.model;
  const c = t == null ? null : Math.ceil(t - 1e-9);
  if (c == null || !M?.missing.has(c)) { el.hidden = true; return; }
  const run = ranges([...M.missing]).find(([f, to]) => c >= f && c <= to);
  el.textContent = `${spanText(run)} not written in the wiki yet`; el.hidden = false;
}

// ---------- The bar: saved chapter, edit, open ----------
function renderBar() {
  const b = S.book, begun = b.pos != null;
  $("#bar").innerHTML = `
    <p class="fin">${begun ? `Finished chapter <b>${b.pos}</b> <span>of ${fmt(b.last)}</span>` : "Not started yet"}</p>
    <div class="edit"><label for="ch" class="vh">Chapter you have finished</label>
      <button class="step" data-d="-1" aria-label="One chapter back">−</button>
      <input id="ch" type="number" inputmode="numeric" min="1" max="${b.last}" value="${begun ? b.pos : ""}" placeholder="${begun ? "" : "1"}">
      <button class="step" data-d="1" aria-label="One chapter on">+</button>
      <button class="go" id="go">Set</button></div>
    <a class="open" href="${esc(bookHref(b.id, "../../"))}">Open the book</a>`;
}
// ---------- The latest change, or the chosen name, in normal flow below the cover ----------
function factLine(m, c) {
  const live = m.e.facts.filter((f) => !f.correctedBy && (c == null ? f.chapter <= S.t : f.chapter === c));
  const f = live[live.length - 1]; return f ? renderRefs(firstSentence(f.text), S.model.view, (_, label) => esc(label), esc) : "";
}
function firstSentence(text) { // one complete sentence: cut at the first full stop followed by a capital, outside any [[link]]
  const re = /[.!?]["'’”)]?\s+(?=[A-Z])/g; let m;
  while ((m = re.exec(text))) {
    const head = text.slice(0, m.index + m[0].trimEnd().length), word = head.split(/\s+/).pop();
    if ((head.match(/\[\[/g) ?? []).length !== (head.match(/\]\]/g) ?? []).length) continue;
    if (/^[A-Z][a-z]{0,2}\.$/.test(word)) continue; // a title such as an abbreviation, not an ending
    return head;
  }
  return text;
}
function renderSlot() {
  const slot = $("#slot"), M = S.model;
  if (!M) { slot.innerHTML = `<p class="sk">Your edition</p><p class="sl">Set the chapter you have just finished. The cover is cut from what you have read, and only that.</p>`; renderDetails(null); return; }
  const m = S.sel ? M.byId.get(S.sel) : null;
  if (!m) { slot.innerHTML = `<p class="sk">Chapter ${lastWritten(M, S.t) ?? S.t}</p><p class="sl">Nothing the wiki has written changed here yet.</p>`; renderDetails(null); return; }
  const lc = S.chosen ? null : latestChange(M, S.t);
  const isChange = lc && lc.m === m;
  const kick = isChange ? `Changed in chapter ${lc.c}${lc.k > 1 ? `: ${lc.k} new cuts` : ": one new cut"}` : `${KIND[m.type] ?? "Met"}, first met in chapter ${m.intro}`;
  const line = factLine(m, isChange ? lc.c : null);
  slot.innerHTML = `<p class="sk">${esc(kick)}</p><h2>${esc(m.name)}</h2>${line ? `<p class="sl">${line}</p>` : ""}<a class="story" href="${esc(bookHref(S.book.id, "../../") + href.entity(m.id))}">Their story so far</a>`;
  renderDetails(m);
}
function renderDetails(m) {
  const M = S.model, d = $("#more");
  if (!M) { d.hidden = true; return; }
  d.hidden = false;
  const vis = M.marks.filter((x) => x.t <= S.t), facts = vis.reduce((a, x) => a + factsAt(x, S.t), 0);
  const al = m ? m.e.aliases.map((x) => x.name).filter(Boolean) : [];
  $("#moreBody").innerHTML = `
    <p>${fmt(vis.length)} rosettes, ${fmt(facts)} cuts: one rosette for each person, place and thing met, one cut for each fact known.</p>
    ${m ? `<p><b>${esc(m.name)}</b>: ${fmt(m.e.facts.length)} ${m.e.facts.length === 1 ? "fact" : "facts"}; last mentioned in chapter ${m.e.lastSeen}.${al.length ? ` Also known as ${al.map(esc).join(", ")}.` : ""}</p>` : ""}
    ${M.missing.size ? `<p>${ranges([...M.missing]).map(spanText).join("; ")} not written in the wiki yet: the clean break in the field.</p>` : ""}
    <div class="key">${Object.keys(KIND).map((k) => `<span>${keySvg(k)}${KIND[k].replace(/^An? /, "")}</span>`).join("")}</div>
    <p class="fine">Bright cuts are the latest chapter's; older cuts dull as the book moves on. The large engraving in the centre repeats the chosen rosette.</p>`;
}
function keySvg(type) {
  const c = document.createElement("canvas"); c.width = c.height = 36;
  const ctx = c.getContext("2d"); ctx.fillStyle = "#8a6f2a"; core(ctx, type, 18, 18, 11);
  return `<img src="${c.toDataURL()}" width="18" height="18" alt="">`;
}

// ---------- Other books: each another binding, opened by the same controls ----------
function renderShelf() {
  const others = S.books.filter((x) => x !== S.book), el = $("#shelf");
  if (!others.length) { el.hidden = true; return; }
  el.hidden = false;
  el.innerHTML = `<h2>Your other bindings</h2><ul>${others.map((o) => `<li><button data-book="${esc(o.id)}"><canvas data-cover="${esc(o.id)}"></canvas><span>${esc(o.title)}<br><small>${o.pos != null ? `finished chapter ${o.pos}` : "not started"}</small></span></button></li>`).join("")}</ul>`;
  for (const c of el.querySelectorAll("canvas[data-cover]")) drawShelfCover(c, S.books.find((x) => x.id === c.dataset.cover));
}
async function drawShelfCover(cv, book) {
  const w = 80, h = 120; cv.width = Math.round(w * DPR); cv.height = Math.round(h * DPR); cv.style.width = `${w}px`; cv.style.height = `${h}px`;
  const model = book.pos != null ? modelOf(book, await viewAt(book.id, book.pos)) : null;
  paint(cv.getContext("2d"), flat(book.cloth[0], book.cloth[1]), { book, model, t: book.pos ?? 0 }, { x: 0, y: 0, w: CW }, cv.width / CW, cv.width, cv.height);
}

function select(id, { zoom = false, instant = false, chosen = true } = {}) {
  const m = S.model?.byId.get(id); if (!m) return false;
  S.sel = id; S.chosen = chosen; S.dirty = true;
  if (zoom) { setInspect(true); zoomTo(m.x, m.y, PHONE() ? 150 : 220, instant); }
  renderSlot();
  return true;
}
function setInspect(on) { S.inspect = on; if (!on) zoomTo(CW / 2, CH / 2, CW); syncZoomUi(on ? Math.min(S.view.w, CW - 2) : CW); }
function restSelection() { const lc = S.model ? latestChange(S.model, S.t) : null; S.sel = lc?.m.id ?? null; S.chosen = false; S.dirty = true; renderSlot(); }

// ---------- Find ----------
function matches(q) {
  q = q.trim().toLowerCase(); if (!q || !S.model) return [];
  const out = [];
  for (const m of S.model.marks) {
    const names = [m.name, ...m.e.aliases.map((a) => a.name)].filter(Boolean);
    let best = -1, hit = null;
    for (const n of names) {
      const low = n.toLowerCase(), primary = n === m.name;
      let sc = -1;
      if (low.startsWith(q)) sc = primary ? 4 : 3;
      else if (low.split(/[\s\-'’]+/).some((w) => w.startsWith(q))) sc = primary ? 2 : 1.5;
      else if (q.length >= 3 && low.includes(q)) sc = 0;
      if (sc > best) { best = sc; hit = n; }
    }
    if (hit) out.push({ m, hit, sc: best });
  }
  return out.sort((x, y) => y.sc - x.sc || y.m.wt - x.m.wt).slice(0, PHONE() ? 4 : 6);
}
function renderResults(q) {
  const list = matches(q), ul = $("#results");
  if (!q.trim()) { ul.hidden = true; ul.innerHTML = ""; return list; }
  const hi = (n) => { const i = n.toLowerCase().indexOf(q.trim().toLowerCase()); return i < 0 ? esc(n) : `${esc(n.slice(0, i))}<mark>${esc(n.slice(i, i + q.trim().length))}</mark>${esc(n.slice(i + q.trim().length))}`; };
  ul.innerHTML = list.length ? list.map((r, i) => `<li><button class="res${i === 0 ? " on" : ""}" data-id="${esc(r.m.id)}"><span>${hi(r.m.name)}${r.hit !== r.m.name ? ` <small>(${hi(r.hit)})</small>` : ""}</span><small>chapter ${r.m.intro}</small></button></li>`).join("")
    : `<li class="res none">No one by that name yet, as far as you have read.</li>`;
  ul.hidden = false;
  return list;
}

// ---------- Book switching, chapters ----------
async function openBook(book, { advanceFrom = null } = {}) {
  S.book = book; S.adv = null; S.inspect = false; S.view = { x: 0, y: 0, w: CW }; syncZoomUi(CW);
  position.setSeries(book.id);
  S.model = book.pos != null ? modelOf(book, await viewAt(book.id, book.pos)) : null;
  S.t = book.pos ?? 0; S.dirty = true;
  renderBar(); restSelection(); renderShelf();
  $("#q").value = ""; renderResults(""); $("#find").hidden = !S.model;
  if (advanceFrom != null && S.model && advanceFrom < book.pos) advance(advanceFrom, book.pos, { delay: 300 });
  localStorage.setItem(STRUCK_KEY(book.id), String(book.pos ?? ""));
}
function advance(a, b, { delay = 0 } = {}) {
  S.t = a; S.sel = null; S.chosen = false;
  S.adv = makeAdvance(S.model, a, b, performance.now() + delay); S.dirty = true;
  $("#slot").innerHTML = `<p class="sk">Cutting ${b - a === 1 ? `chapter ${b}` : `chapters ${a + 1}–${b}`}</p><p class="sl">The cover takes each chapter in order. Open the book whenever you like.</p>`;
}
S.onAdvanceEnd = () => restSelection();
async function setChapter(n) {
  const b = S.book;
  n = clamp(Math.round(n), 1, b.last);
  if (!Number.isFinite(n)) return;
  const old = b.pos ?? 0;
  if (n === old) return;
  position.set(b.id, n); b.pos = n;
  localStorage.setItem(STRUCK_KEY(b.id), String(n));
  if (n < old) { // lowering the bookmark: swap at once to the smaller model; the later art and its data are dropped
    S.adv = null; gapCaption(null); S.model = null; forgetAbove(b.id, n);
    S.model = modelOf(b, await viewAt(b.id, n)); S.t = n; S.dirty = true;
    renderBar(); restSelection(); renderShelf(); return;
  }
  S.model = modelOf(b, await viewAt(b.id, n));
  renderBar(); setInspect(false); advance(old, n);
}

function wire() {
  const cv = $("#gl");
  let down = null;
  const toCover = (ev) => { const r = cv.getBoundingClientRect(); return { x: S.view.x + ((ev.clientX - r.left) / r.width) * S.view.w, y: S.view.y + ((ev.clientY - r.top) / r.height) * viewH(S.view.w), sx: ev.clientX - r.left, sy: ev.clientY - r.top }; };
  cv.addEventListener("pointerdown", (ev) => { down = { x: ev.clientX, y: ev.clientY, v: { ...S.view }, moved: false }; if (S.inspect) try { cv.setPointerCapture(ev.pointerId); } catch {} });
  cv.addEventListener("pointermove", (ev) => {
    if (ev.pointerType === "mouse") { const p = toCover(ev); S.light = { x: p.x, y: p.y }; S.lightMode = "pointer"; }
    if (!down) return;
    const dx = ev.clientX - down.x, dy = ev.clientY - down.y;
    if (Math.hypot(dx, dy) > 8) down.moved = true;
    if (down.moved && S.inspect && S.view.w < CW - 1) { const s = S.view.w / S.cssW; S.view = clampView({ w: S.view.w, x: down.v.x - dx * s, y: down.v.y - dy * s }); S.zoom = null; S.dirty = true; }
  });
  cv.addEventListener("pointercancel", () => { down = null; });
  cv.addEventListener("pointerup", (ev) => {
    const d = down; down = null; if (!d || d.moved || !S.model) return;
    const p = toCover(ev);
    if (!S.inspect) { setInspect(true); zoomTo(p.x, p.y, PHONE() ? 260 : 320); return; }
    const s = S.cssW / S.view.w; let best = null, bd = 24;
    for (const m of S.model.marks) { if (m.t > S.t) continue; const dd = Math.hypot((m.x - S.view.x) * s - p.sx, (m.y - S.view.y) * s - p.sy) - radiusOf(factsAt(m, S.t), m.ro.sym) * s; if (dd < bd) { bd = dd; best = m; } }
    if (best) select(best.id);
  });
  cv.addEventListener("pointerleave", (ev) => { if (ev.pointerType === "mouse") S.lightMode = "travel"; });
  cv.addEventListener("wheel", (ev) => {
    if (!S.inspect && !ev.ctrlKey && PHONE()) return;
    ev.preventDefault(); const p = toCover(ev);
    const w = clamp(S.view.w * Math.pow(1.0018, ev.deltaY), 120, CW), f = w / S.view.w;
    S.inspect = w < CW - 1;
    S.view = clampView({ w, x: p.x - (p.x - S.view.x) * f, y: p.y - (p.y - S.view.y) * f }); S.zoom = null; S.dirty = true; syncZoomUi(w);
  }, { passive: false });
  $("#whole").onclick = () => setInspect(false);
  addEventListener("keydown", (ev) => { if (ev.key === "Escape") { if (S.inspect) setInspect(false); else if (S.chosen) restSelection(); } });
  $("#bar").addEventListener("click", (ev) => {
    const t = ev.target.closest("button"); if (!t) return;
    if (t.dataset.d) { const i = $("#ch"); i.value = clamp((Number(i.value) || S.book.pos || 0) + Number(t.dataset.d), 1, S.book.last); }
    else if (t.id === "go") setChapter(Number($("#ch").value));
  });
  $("#bar").addEventListener("keydown", (ev) => { if (ev.target.id === "ch" && ev.key === "Enter") setChapter(Number(ev.target.value)); });
  $("#shelf").addEventListener("click", (ev) => { const t = ev.target.closest("button[data-book]"); if (t) { openBook(S.books.find((b) => b.id === t.dataset.book)); scrollTo({ top: 0 }); } });
  const q = $("#q");
  q.addEventListener("input", () => { const l = renderResults(q.value); if (l[0]) { S.sel = l[0].m.id; S.dirty = true; } });
  q.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { const l = matches(q.value); if (l[0]) { select(l[0].m.id); $("#results").hidden = true; q.blur(); } } });
  $("#results").addEventListener("click", (ev) => { const b = ev.target.closest("button[data-id]"); if (!b) return; select(b.dataset.id); $("#results").hidden = true; q.value = ""; });
  addEventListener("deviceorientation", (ev) => { if (ev.gamma == null || ev.beta == null) return; S.dev = { x: clamp(ev.gamma / 35, -1, 1), y: clamp((ev.beta - 40) / 35, -1, 1) }; });
  addEventListener("hashchange", route);
  addEventListener("resize", () => { layout(); });
}
function route() { const r = parseRoute(location.hash); if (r.name === "entity") select(r.id, { instant: !S.ready }); }

async function main() {
  S.mask = document.createElement("canvas");
  S.foil = Q.get("flat") === "1" ? { gl: null, upload() {}, draw() {}, resize() {} } : new Foil($("#gl"));
  layout();
  await Promise.all(["560 92px Fraunces", "italic 500 42px Fraunces", "500 25px Fraunces", "italic 500 36px Newsreader"].map((f) => document.fonts.load(f))).catch(() => {});
  const index = await wiki.index();
  for (const s of index.series) {
    const m = await wiki.manifestOf(s.id);
    S.books.push({ id: s.id, title: m.title ?? s.title, author: m.author, last: m.last_chapter, pos: position.get(s.id), cloth: CLOTHS[hash32(s.id) % CLOTHS.length] });
  }
  const saved = position.series();
  const book = S.books.find((b) => b.id === saved && b.pos != null) ?? S.books.find((b) => b.pos != null) ?? S.books.find((b) => b.id === saved) ?? S.books[0];
  const prev = Number.parseInt(localStorage.getItem(STRUCK_KEY(book.id)) ?? "", 10);
  wire();
  const playable = book.pos != null && !FRAME && !PLAY;
  const from = Number.parseInt(Q.get("from") ?? "", 10); // ?from=N: the returning reader's advance, from a given chapter
  const start = Number.isInteger(from) && book.pos != null && from >= 0 && from < book.pos ? from : playable && Number.isInteger(prev) && prev < book.pos ? prev : null;
  await openBook(book, { advanceFrom: start });

  // staged frames and named plays (all at or below the reader's chapter)
  const pos = book.pos;
  const top = S.model ? [...S.model.marks].sort((a, b) => b.wt - a.wt)[0] : null;
  if (FRAME === 1) S.light = { x: 300, y: 560 };
  if (FRAME === 2 && S.model && pos > 12) { advance(12, pos); S.frozenE = S.adv.D * 0.3; S.light = { x: 640, y: 700 }; gapCaption(S.adv.chapterAt(S.frozenE)); }
  if (FRAME === 3 && top) { select(top.id, { zoom: true, instant: true }); S.light = { x: top.x - 40, y: top.y - 60 }; }
  if (FRAME === 4 && top) { const q = top.name.slice(0, 2); $("#q").value = q; const l = renderResults(q); S.sel = l[0]?.m.id ?? null; S.light = { x: 420, y: 640 }; }
  if (PLAY === "strike" && S.model && pos > 12) { S.t = 12; S.onReady = () => advance(12, pos); }
  if ((PLAY === "one" || PLAY === "recut") && S.model && pos > 1) { // the close-up: one mark recut in place, camera locked
    const a = lastWritten(S.model, pos - 1) ?? pos - 1, lc = latestChange(S.model, pos);
    S.t = a; S.sel = lc?.m.id ?? null;
    if (lc) { // frame the rosette's open end, where this chapter's cuts go, with its neighbours around it
      const m = lc.m, i = Math.max(0, ub(m.fch, pos) - 1), { j, s, cap } = bandOf(i, m.ro.sym), a2 = m.ro.rot - Math.PI / 2 + (2 * Math.PI * (s + 0.5)) / cap, r2 = U * (1.25 + j + 0.5);
      S.inspect = true; zoomTo(m.x + Math.cos(a2) * r2 * 0.8, m.y + Math.sin(a2) * r2 * 0.8, PHONE() ? 70 : 120, true);
      renderSlot(); $("#slot .sk").textContent = `Chapter ${a}`;
    }
    S.onAdvanceEnd = () => { S.t = pos; S.sel = lc?.m.id ?? null; S.chosen = false; S.dirty = true; renderSlot(); };
    S.onReady = () => { setTimeout(() => { const keep = S.sel; advance(a, pos); S.sel = keep; }, 500); };
  }
  if (PLAY === "press" && S.model) { // one impression at macro scale: the leaf lifts off a fresh cut; the press is never shown
    const lc = latestChange(S.model, pos);
    if (lc) {
      const m = lc.m, i = ub(m.fch, pos) - 1, { j, s, cap } = bandOf(i, m.ro.sym), a2 = m.ro.rot - Math.PI / 2 + (2 * Math.PI * (s + 0.5)) / cap, r2 = U * (1.25 + j + 0.5);
      const cx = m.x + Math.cos(a2) * r2, cy = m.y + Math.sin(a2) * r2;
      S.sel = m.id; S.inspect = true; zoomTo(cx, cy, PHONE() ? 16 : 26, true);
      S.peel = { x: cx, y: cy, a: a2, h: 8.5, p: 0, start: null, seed: hash32(m.id) };
      S.lightMode = "fixed"; S.light = { x: cx - 60, y: cy + 10 };
      S.onReady = () => { setTimeout(() => { S.peel.start = performance.now(); S.dirty = true; }, 400); };
    }
  }
  if (PLAY === "light") { if (S.model) { S.inspect = true; zoomTo(CX, CY - 40, 620, true); } S.lightMode = "sweep"; S.onReady = () => { S.sweepStart = performance.now(); }; S.sweepStart = performance.now(); }
  if (!FRAME && !PLAY) route();
  if (Q.get("check") === "law" && S.model) { // the placement law, checked on real data; &control=1 fits the scale to the reader and must fail
    const ns = [1, 12, 90, 260].filter((n) => n < pos), control = Q.get("control") === "1";
    let moved = 0, compared = 0, absent = 0, regrown = 0;
    for (const n of ns) {
      const m0 = modelOf(book, await viewAt(book.id, n), control ? n : book.last);
      for (const a of m0.marks) {
        const b = S.model.byId.get(a.id); if (!b) { absent++; continue; } compared++;
        if (Math.hypot(a.x - b.x, a.y - b.y) > 1e-9 || a.ro.sym !== b.ro.sym || a.ro.rot !== b.ro.rot) moved++;
        // every cut made by chapter n sits in the same band and slot later: the earlier facts are a prefix of the later ones
        const na = a.fch.length; if (b.fch.slice(0, na).join() !== a.fch.join()) regrown++;
      }
    }
    const msg = `law check${control ? " (control)" : ""}: ${compared} marks compared between chapters ${ns.join(", ")} and ${pos}; ${moved} moved; ${absent} absent later; ${regrown} with earlier cuts reordered`;
    console.log(msg); $("#slot").innerHTML = `<p class="sl">${esc(msg)}</p>`;
    if (moved || absent || regrown || !compared) throw new Error(msg);
  }
  S.dirty = true;
  kick();
}

main().catch((err) => { console.error(err); const e = $("#err"); e.hidden = false; e.textContent = `Could not draw the edition: ${err.message}`; document.documentElement.dataset.cwReady = "1"; });
