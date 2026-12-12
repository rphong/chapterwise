// Your Edition: the home page as a library of covers, each struck from exactly what this reader has read.
// Every story word on screen arrives from the wiki at run time: wiki.viewOf(sid, n) with n at or below the
// reader's chapter (position.get). Nothing here names anything from any book.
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
const easeOut = (x) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
const easeInOut = (x) => { x = clamp(x, 0, 1); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const ub = (arr, v) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] <= v) lo = m + 1; else hi = m; } return lo; };
function hash32(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return (h ^ (h >>> 15)) >>> 0; }
const CLOTHS = [["#12464f", "#e2bd62"], ["#6e1f2a", "#e6c273"], ["#1d3a6b", "#e0c06a"], ["#27492f", "#e3c46c"], ["#3a2a52", "#e0b47a"]];
const KIND = { character: "A person", place: "A place", group: "A group", event: "An event", item: "A thing", concept: "An idea" };

// ---------- The growth law. A chapter's place depends only on its number and the book's total. ----------
const CW = 1000, CH = 1500, CX = 500, CY = 838, R = 440, R0 = 22, TURNS = 13, PITCH = (R - R0) / TURNS, EXP = 0.5;
function law(total) {
  const rOf = (t) => Math.sqrt(R0 * R0 + (R * R - R0 * R0) * Math.pow(clamp(t, 0, total) / total, EXP));
  const at = (t) => { const r = rOf(t), th = (2 * Math.PI * (r - R0)) / PITCH, a = th - Math.PI / 2; return { x: CX + r * Math.cos(a), y: CY + r * Math.sin(a), r, a }; };
  const arcOf = (c) => (Math.PI * (rOf(c) ** 2 - rOf(c - 1) ** 2)) / PITCH; // arc length of chapter c's stretch
  return { total, rOf, at, arcOf };
}
const halfLen = (n) => Math.min(0.45 * PITCH, PITCH * (0.15 + (0.3 * Math.log2(1 + n)) / Math.log2(601)));
const ranges = (nums) => { const out = []; for (const n of [...nums].sort((a, b) => a - b)) { const l = out[out.length - 1]; if (l && n === l[1] + 1) l[1] = n; else out.push([n, n]); } return out; };

// A model: every mark of one book at the reader's chapter, each with what it needs to be drawn at any earlier t.
function modelOf(book, view, total = book.last) {
  const L = law(total);
  const marks = [];
  for (const ch of view.chapters) {
    const ids = [...new Set(ch.entities.map((e) => e.id))].filter((id) => view.entities.get(id)?.intro === ch.chapter);
    ids.forEach((id, i) => {
      const e = view.entities.get(id), t = ch.chapter - 1 + (i + 0.5) / ids.length, p = L.at(t);
      marks.push({ id, e, name: e.name, type: e.type, intro: ch.chapter, t, x: p.x, y: p.y, a: p.a,
        w: clamp((L.arcOf(ch.chapter) / ids.length) * 0.62, 1.6, 7),
        fch: e.facts.map((f) => f.chapter).sort((a, b) => a - b), seen: [...e.appearances].sort((a, b) => a - b), wt: weight(e) });
    });
  }
  return { book, L, view, marks, byId: new Map(marks.map((m) => [m.id, m])), written: view.chapters.map((c) => c.chapter),
    missing: new Set(view.missing), pos: view.pos };
}
const factsAt = (m, t) => ub(m.fch, t + 0.5);
function lustreAt(model, m, t) {
  const i = ub(m.seen, t + 0.5); const last = i ? m.seen[i - 1] : m.intro;
  const since = ub(model.written, t + 0.5) - ub(model.written, last);
  return clamp(1 - since / 12, 0, 1);
}

// ---------- The strike: chapter time as a function of elapsed ms ----------
// Forward: the last three written chapters are pressed slowly, one mark after another; everything before them
// is travelled fast (unwritten chapters at a tenth of a written one's time). Backward: one quick lift.
function makeStrike(model, a, b, start) {
  const fwd = b > a, lo = Math.min(a, b), hi = Math.max(a, b);
  const newIn = new Map(); for (const m of model.marks) newIn.set(m.intro, (newIn.get(m.intro) ?? 0) + 1);
  const dur = [], isSlow = [];
  if (REDUCED) for (let c = lo + 1; c <= hi; c++) dur.push(0);
  else if (!fwd) for (let c = lo + 1; c <= hi; c++) dur.push(900 / (hi - lo));
  else {
    const slow = new Set(); for (let c = b; c > a && slow.size < 3; c--) if (!model.missing.has(c)) slow.add(c);
    let W = 0; for (let c = a + 1; c <= b; c++) if (!slow.has(c)) W += model.missing.has(c) ? 0.1 : 1;
    const F = W ? clamp(500 + 9 * W, 700, 2300) : 0;
    for (let c = a + 1; c <= b; c++) {
      isSlow.push(slow.has(c));
      if (slow.has(c)) dur.push(clamp(380 + 260 * (newIn.get(c) ?? 0), 650, 1800));
      else dur.push((F * (model.missing.has(c) ? 0.1 : 1)) / W);
    }
  }
  const cum = [0]; for (const d of dur) cum.push(cum[cum.length - 1] + d);
  const D = cum[cum.length - 1];
  const eOf = (t) => { // forward: when chapter time reaches t
    const x = clamp(t - a, 0, b - a), i = Math.min(Math.floor(x), dur.length - 1);
    return i < 0 ? 0 : cum[i] + dur[i] * (x - i);
  };
  const chapterAt = (e) => {
    if (D === 0) return b;
    if (e >= D) return b; if (e <= 0) return a;
    let i = ub(cum, e) - 1; i = clamp(i, 0, dur.length - 1);
    const f = dur[i] ? (e - cum[i]) / dur[i] : 1;
    return fwd ? a + i + f : a - (i + f);
  };
  // where the slow part begins, for the camera
  let fastD = 0;
  if (fwd) { for (let k = 0; k < dur.length; k++) { if (isSlow[k]) break; fastD = cum[k + 1]; } }
  const per = new Map();
  if (fwd) for (const m of model.marks) {
    if (m.t > b) continue;
    const born = m.t > a ? eOf(m.t) : null;
    const grow = [...new Set(m.fch.filter((c) => c > a && c <= b))].map((c) => eOf(c - 0.5)).filter((e) => born == null || e > born + 1);
    per.set(m.id, { born, grow });
  }
  return { a, b, fwd, D, start, chapterAt, per, fastD };
}
const ss = (e0, e1, x) => { const u = clamp((x - e0) / (e1 - e0), 0, 1); return u * u * (3 - 2 * u); };
// The camera during a strike: close on the loose end while marks are pressed, wide while it travels fast.
function strikeCamera(st, e, L) {
  const t = st.chapterAt(e), tip = L.at(t);
  const close = st.fastD < 300 ? 1 : Math.max(1 - ss(0, 500, e), ss(st.fastD - 700, st.fastD, e));
  const wClose = PHONE() ? 190 : 250, wWide = clamp(2.5 * tip.r + 150, 380, CW);
  const w = Math.exp(Math.log(wWide) + (Math.log(wClose) - Math.log(wWide)) * close);
  const cx = CX + (tip.x - CX) * close, cy = CY + (tip.y - CY) * close;
  return { view: clampView({ x: cx - w / 2, y: cy - viewH(w) / 2, w }), close };
}

// ---------- Drawing. One painter; a palette makes it either the GPU mask or a flat small cover. ----------
// Mask channels: R = foil coverage, B = lustre x coverage, G = blind tooling where no foil, flash where foil.
const MASK = { bg: "#000", comp: "lighter", foil: (l, f) => `rgb(255,${Math.round(255 * f)},${Math.round(255 * l)})`, blind: (v) => `rgb(0,${Math.round(255 * v)},0)` };
const flat = (cloth, foil) => ({ bg: cloth, comp: "source-over", foil: (l) => withAlpha(foil, 0.35 + 0.65 * l), blind: (v) => `rgba(0,0,0,${0.28 * v})` });
function withAlpha(hex, a) { return `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(",")},${a})`; }

function coilPath(ctx, L, t0, t1) {
  if (t1 <= t0) return;
  const r0 = L.rOf(t0), r1 = L.rOf(t1);
  let th = (2 * Math.PI * (r0 - R0)) / PITCH; const th1 = (2 * Math.PI * (r1 - R0)) / PITCH;
  ctx.beginPath();
  let first = true;
  while (true) {
    const r = R0 + (PITCH * th) / (2 * Math.PI), a = th - Math.PI / 2, x = CX + r * Math.cos(a), y = CY + r * Math.sin(a);
    if (first) { ctx.moveTo(x, y); first = false; } else ctx.lineTo(x, y);
    if (th >= th1) break;
    th = Math.min(th1, th + Math.min(0.06, 2.5 / r));
  }
}
function textOnCoil(ctx, L, t0, t1, text, size) { // letters laid along the coil, in reading direction
  ctx.font = `500 ${size}px Fraunces, Georgia, serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  const r0 = L.rOf(t0), r1 = L.rOf(t1);
  let th = (2 * Math.PI * (r0 - R0)) / PITCH + 12 / r0; const th1 = (2 * Math.PI * (r1 - R0)) / PITCH;
  for (const ch of text) {
    const w = ctx.measureText(ch).width, r = R0 + (PITCH * th) / (2 * Math.PI);
    const thc = th + w / 2 / r; if (thc > th1) break;
    const a = thc - Math.PI / 2;
    ctx.save(); ctx.translate(CX + r * Math.cos(a), CY + r * Math.sin(a)); ctx.rotate(a + Math.PI / 2); ctx.fillText(ch, 0, 0); ctx.restore();
    th += (w + size * 0.08) / r;
  }
}
function wrapTitle(ctx, title, max) {
  const lines = [""];
  for (const w of String(title).split(/\s+/)) { const t = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${w}` : w; if (ctx.measureText(t).width > max && lines[lines.length - 1]) lines.push(w); else lines[lines.length - 1] = t; }
  return lines;
}

// s: { book, model|null, t, e, strike, sel } ; view: {x, y, w}; k: device px per cover unit
function paint(ctx, pal, s, view, k, W, H) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = pal.comp;
  ctx.setTransform(k, 0, 0, k, -view.x * k, -view.y * k);
  const px = 1 / k, L = law(s.book.last), t = s.t ?? 0, model = s.model;
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  // blind tooling: frame, spine, and the coil from the reader's chapter to the book's last
  ctx.strokeStyle = pal.blind(0.9); ctx.lineWidth = Math.max(4, 1.4 * px); ctx.strokeRect(70, 52, 860, 1396);
  ctx.strokeStyle = pal.blind(0.6); ctx.lineWidth = Math.max(1.6, 1 * px); ctx.strokeRect(86, 68, 828, 1364);
  ctx.strokeStyle = pal.blind(0.7); ctx.lineWidth = Math.max(5, 1.5 * px); ctx.beginPath(); ctx.moveTo(38, 0); ctx.lineTo(38, CH); ctx.stroke();
  ctx.strokeStyle = pal.blind(0.75); ctx.lineWidth = Math.max(2.2, 1.1 * px); coilPath(ctx, L, t, L.total); ctx.stroke();
  // lettering
  ctx.fillStyle = pal.foil(0.9, 0); ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
  ctx.font = "300 96px Fraunces, Georgia, serif";
  const lines = wrapTitle(ctx, s.book.title, 740);
  lines.forEach((ln, i) => ctx.fillText(ln, CX, 190 + i * 100 - (lines.length - 1) * 22));
  ctx.font = "italic 400 34px Newsreader, Georgia, serif";
  if (s.book.author) ctx.fillText(s.book.author, CX, 196 + lines.length * 100 - (lines.length - 1) * 22);
  ctx.font = "italic 400 44px Fraunces, Georgia, serif";
  ctx.fillText(model && t > 0 ? `the edition of chapter ${Math.floor(t + 1e-6)}` : "not yet begun", CX, 1356);
  ctx.font = "400 26px Fraunces, Georgia, serif";
  ctx.fillText(`of ${fmt(L.total)} chapters`, CX, 1402);
  if (!model || t <= 0) return;
  // the gilt line: written chapters full, unwritten chapters a thin plain line with its label
  const gilt = (t0, t1, thin) => { ctx.strokeStyle = pal.foil(thin ? 0.45 : 0.62, 0); ctx.lineWidth = Math.max(thin ? 1 : 2.2, (thin ? 0.8 : 1.3) * px); coilPath(ctx, L, t0, t1); ctx.stroke(); };
  let c0 = 0;
  for (let c = 1; c <= Math.ceil(t); c++) {
    const end = c === Math.ceil(t) || model.missing.has(c) !== model.missing.has(c + 1);
    if (end) { gilt(c0, Math.min(c, t), model.missing.has(c)); c0 = c; }
  }
  for (const [from, to] of ranges([...model.missing].filter((c) => c <= Math.ceil(t)))) {
    const shown = Math.min(to, Math.floor(t));
    if (shown < from) continue;
    ctx.fillStyle = pal.foil(0.8, 0);
    textOnCoil(ctx, L, from - 1, Math.min(to, t), `chapters ${from}–${shown} not written yet`, 21);
  }
  // marks
  const st = s.strike, e = s.e ?? 0;
  for (const m of model.marks) {
    if (m.t > t) continue;
    let scale = 1, flash = 0, half = halfLen(factsAt(m, t));
    const p = st?.per.get(m.id);
    if (p) {
      if (p.born != null) { const d = e - p.born; scale = easeOut(d / 240); flash = Math.exp(-Math.max(0, d) / 320); }
      const g = p.grow.filter((x) => x <= e).pop();
      if (g != null) {
        const d = e - g; flash = Math.max(flash, 0.65 * Math.exp(-d / 320));
        if (d < 220) half = halfLen(factsAt(m, st.chapterAt(Math.max(0, g - 30)))) + (half - halfLen(factsAt(m, st.chapterAt(Math.max(0, g - 30))))) * easeOut(d / 220);
      }
    }
    if (s.sel === m.id) flash = Math.max(flash, 0.75);
    if (s.glow?.has(m.id)) flash = Math.max(flash, s.glow.get(m.id));
    half *= scale;
    const lus = lustreAt(model, m, t), ux = Math.cos(m.a), uy = Math.sin(m.a), w = Math.max(m.w, 2.3 * px);
    half = Math.max(half, 4 * px * scale);
    ctx.strokeStyle = ctx.fillStyle = pal.foil(lus, flash);
    ctx.lineWidth = w;
    ctx.lineCap = m.type === "place" ? "butt" : "round";
    if (m.type === "group") { // two thin bars side by side
      const ox = -uy * w * 0.45, oy = ux * w * 0.45; ctx.lineWidth = w * 0.5;
      ctx.beginPath(); for (const sg of [-1, 1]) { ctx.moveTo(m.x - ux * half + sg * ox, m.y - uy * half + sg * oy); ctx.lineTo(m.x + ux * half + sg * ox, m.y + uy * half + sg * oy); } ctx.stroke();
    } else {
      ctx.beginPath(); ctx.moveTo(m.x - ux * half, m.y - uy * half); ctx.lineTo(m.x + ux * half, m.y + uy * half); ctx.stroke();
    }
    const ex = m.x + ux * half, ey = m.y + uy * half, cap = Math.max(w * 0.9, 1.2 * px) * scale;
    if (m.type === "event") { ctx.beginPath(); ctx.moveTo(ex + ux * cap, ey + uy * cap); ctx.lineTo(ex - uy * cap, ey + ux * cap); ctx.lineTo(ex - ux * cap, ey - uy * cap); ctx.lineTo(ex + uy * cap, ey - ux * cap); ctx.closePath(); ctx.fill(); }
    else if (m.type === "item") { ctx.lineWidth = w * 0.45; ctx.beginPath(); ctx.arc(ex + ux * cap, ey + uy * cap, cap, 0, 2 * Math.PI); ctx.stroke(); }
    else if (m.type === "concept") { ctx.lineWidth = w * 0.6; ctx.beginPath(); ctx.moveTo(ex - uy * cap * 1.3, ey + ux * cap * 1.3); ctx.lineTo(ex + uy * cap * 1.3, ey - ux * cap * 1.3); ctx.stroke(); }
    if (s.sel === m.id) { // a lit ring that can be found at any zoom
      ctx.strokeStyle = pal.foil(1, 1); ctx.lineWidth = Math.max(1.4, 2 * px);
      ctx.beginPath(); ctx.arc(m.x, m.y, Math.max(half + 5, 16 * px), 0, 2 * Math.PI); ctx.stroke();
    }
  }
  // the loose end: where this reader stopped
  const tip = L.at(t), hot = st && e < st.D ? 1 : 0;
  ctx.fillStyle = pal.foil(1, hot); ctx.beginPath(); ctx.arc(tip.x, tip.y, Math.max(4.5, 3 * px), 0, 2 * Math.PI); ctx.fill();
}

// ---------- Page state ----------
const S = { books: [], book: null, model: null, t: 0, strike: null, sel: null, view: { x: 0, y: 0, w: CW }, zoom: null,
  light: { x: 330, y: 520 }, tilt: { x: 0, y: 0 }, dev: null, lightMode: "travel", dirty: true, foil: null, mask: null, cssW: 0, cssH: 0, ready: false, frozenE: null };
const views = new Map();
const viewAt = async (sid, n) => { const key = `${sid}@${n}`; if (!views.has(key)) views.set(key, wiki.viewOf(sid, n)); return views.get(key); };
const STRUCK_KEY = (sid) => `chapterwise:your-edition:struck:${sid}`;

function layout() {
  const phone = PHONE();
  const cssW = phone ? Math.min(innerWidth - 24, 520) : Math.round(Math.min((innerHeight - 56 - 70) / 1.5, (innerWidth - 64 - 420 - 64 - 254))), cssH = Math.round(cssW * 1.5);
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
function syncZoomUi(w) { const z = w < CW - 1; $("#whole").hidden = !z; $("#gl").classList.toggle("zoomed", z); }

function drawMask(now) {
  const e = S.strike ? (S.frozenE ?? now - S.strike.start) : 0;
  const t = S.strike ? S.strike.chapterAt(e) : S.t;
  if (!S.foil.gl) { // no WebGL: the same drawing, flat
    const cv = $("#gl");
    paint(cv.getContext("2d"), flat(S.book.cloth[0], S.book.cloth[1]), { book: S.book, model: S.model, t, e, strike: S.strike, sel: S.sel }, S.view, cv.width / S.view.w, cv.width, cv.height);
    return t;
  }
  // after the pull-back, the marks that grew anywhere on the cover glow once, so the whole chapter is seen
  let glow = null;
  if (S.after) { const d = now - S.after.start; if (d > 1400) S.after = null; else { const v = 0.85 * Math.sin(Math.PI * clamp(d / 1400, 0, 1)); glow = new Map(S.after.ids.map((id) => [id, v])); S.dirty = true; } }
  const ctx = S.mask.getContext("2d");
  paint(ctx, MASK, { book: S.book, model: S.model, t, e, strike: S.strike, sel: S.sel, glow }, S.view, S.mask.width / S.view.w, S.mask.width, S.mask.height);
  S.foil.upload(S.mask);
  return t;
}

function tick(now) {
  if (S.zoom) {
    const z = S.zoom, u = easeOut((now - z.start) / z.D);
    S.view = { x: z.from.x + (z.to.x - z.from.x) * u, y: z.from.y + (z.to.y - z.from.y) * u, w: z.from.w + (z.to.w - z.from.w) * u };
    if (u >= 1) S.zoom = null;
    S.dirty = true;
  }
  if (S.strike) {
    const st = S.strike, e = S.frozenE ?? now - st.start;
    if (st.fwd && e >= 0 && !REDUCED) { const cam = strikeCamera(st, e, S.model.L); S.view = cam.view; S.close = cam.close; S.zoom = null; syncZoomUi(S.view.w); }
    if (S.frozenE == null) {
      S.dirty = true;
      if (e >= st.D + 500) { // hold a moment on the last mark, then pull back to the whole cover
        S.strike = null; S.t = st.b; S.close = 0;
        if (st.fwd && !REDUCED) { zoomTo(CW / 2, CH / 2, CW, false, 1100); S.after = { start: now + 500, ids: addedIn(st.a, st.b).grew.map((g) => g.m.id) }; }
        S.onStrikeEnd?.(st);
      }
    }
  }
  if (S.lightMode === "travel" && !REDUCED && FRAME === 0 && !S.strike) {
    const q = now * 0.001;
    S.light = { x: 500 + 420 * Math.sin(q * 0.42), y: 760 + 560 * Math.sin(q * 0.29 + 1.2) };
    if (S.dev) S.light = { x: S.light.x * 0.4 + (500 + S.dev.x * 700) * 0.6, y: S.light.y * 0.4 + (750 + S.dev.y * 900) * 0.6 };
  } else if (S.lightMode === "sweep") {
    const u = clamp((now - S.sweepStart) / 2400, 0, 1), q = easeInOut(u);
    S.light = { x: -120 + 1240 * q, y: 260 + 900 * q };
  }
  if (S.dirty) { S.dirty = false; S.lastT = drawMask(now); }
  if (S.strike && S.model && S.lightMode !== "pointer") { // while striking, the light is where the foil is being pressed
    const tip = S.model.L.at(S.lastT), k = REDUCED ? 1 : 0.18;
    S.light = { x: S.light.x + (tip.x - S.light.x) * k, y: S.light.y + (tip.y - 70 - S.light.y) * k };
  }
  // the board tilts a few degrees toward the light (shader normals and a CSS turn of the same object)
  const vh = viewH(S.view.w), lx = clamp((S.light.x - (S.view.x + S.view.w / 2)) / (S.view.w / 2), -1, 1), ly = clamp((S.light.y - (S.view.y + vh / 2)) / (vh / 2), -1, 1);
  const kT = REDUCED || FRAME ? 1 : 0.08;
  S.tilt = { x: S.tilt.x + (lx - S.tilt.x) * kT, y: S.tilt.y + (ly - S.tilt.y) * kT };
  if (!REDUCED) $("#coverbox").style.transform = `perspective(1600px) rotateY(${(S.tilt.x * 3).toFixed(2)}deg) rotateX(${(-S.tilt.y * 2.5).toFixed(2)}deg)`;
  S.foil.draw(S.view, vh, S.light, S.book.cloth, S.mask.width / S.view.w, S.tilt);
  placeTags(now);
  placeRail();
  if (!S.ready) { S.ready = true; requestAnimationFrame(() => { document.documentElement.dataset.cwReady = "1"; S.onReady?.(); }); }
}
let ticking = false;
function kick() { if (!ticking) { ticking = true; requestAnimationFrame(function loop(n) { tick(n); requestAnimationFrame(loop); }); } }

// ---------- What a span of chapters added: tags on the cover during a strike, the rail beside it at rest ----------
function addedIn(a, b) {
  const M = S.model; if (!M) return { fresh: [], grew: [] };
  const fresh = M.marks.filter((m) => m.intro > a && m.intro <= b).sort((x, y) => x.t - y.t);
  const grew = M.marks.filter((m) => m.intro <= a && m.fch.some((c) => c > a && c <= b))
    .map((m) => ({ m, k: m.fch.filter((c) => c > a && c <= b).length })).sort((x, y) => y.k - x.k || y.m.wt - x.m.wt);
  return { fresh, grew };
}
const factsWord = (k) => `+${k} ${k === 1 ? "fact" : "facts"}`;
function tagsFor(a, b, _few, st) {
  const { fresh, grew } = addedIn(a, b), per = st?.per;
  const slowFrom = st ? Math.floor(st.chapterAt(st.fastD)) : a;
  const out = [];
  for (const m of fresh) if (m.intro > slowFrom) out.push({ m, label: "new", at: per?.get(m.id)?.born ?? 0 });
  for (const m of fresh.filter((x) => x.intro <= slowFrom).sort((x, y) => y.wt - x.wt).slice(0, 3)) out.push({ m, label: `chapter ${m.intro}`, at: per?.get(m.id)?.born ?? 0, brief: true });
  for (const { m } of grew.filter((g) => g.m.fch.some((c) => c > slowFrom && c <= b)).slice(0, 3)) {
    const k = m.fch.filter((c) => c > slowFrom && c <= b).length;
    out.push({ m, label: factsWord(k), at: per?.get(m.id)?.grow.slice(-1)[0] ?? 0 });
  }
  return out.slice(0, 12);
}
function setTags(list) {
  const box = $("#tags"); box.innerHTML = "";
  S.tags = list.map(({ m, label, at = 0, brief = false }) => {
    const el = document.createElement("button"); el.className = "tag"; el.dataset.id = m.id; el.tabIndex = -1;
    el.innerHTML = `<span>${esc(m.name)}${label ? ` <small>${esc(label)}</small>` : ""}</span>`;
    box.appendChild(el); return { m, el, at, brief, w: 0 };
  });
}
function placeTags(now) {
  if (!S.tags?.length) return;
  const s = S.cssW / S.view.w, st = S.strike, e = st ? (S.frozenE ?? now - st.start) : -1, placed = [];
  for (const g of S.tags) {
    const x = (g.m.x - S.view.x) * s, y = (g.m.y - S.view.y) * s;
    const due = st && e >= g.at && (!g.brief || e <= g.at + 1500);
    if (!g.w) g.w = g.el.offsetWidth;
    const right = g.m.x >= S.view.x + S.view.w / 2 ? x + 12 + g.w < S.cssW - 4 : x - 12 - g.w < 4;
    const left = clamp(right ? x + 12 : x - 12 - g.w, 4, Math.max(4, S.cssW - g.w - 4));
    const box = { l: left, r: left + g.w, t: y - 22, b: y + 22 };
    const inside = x > 4 && x < S.cssW - 4 && y > 30 && y < S.cssH - 30;
    const clash = placed.some((q) => q.l < box.r && box.l < q.r && q.t < box.b && box.t < q.b);
    const show = !!due && inside && !clash;
    if (show) placed.push(box);
    g.el.style.transform = `translate(${Math.round(left)}px, ${Math.round(y - 22)}px)`;
    g.el.classList.toggle("on", show);
  }
}
function setRail(span) {
  const rail = $("#rail");
  S.rail = [];
  if (!span || !S.model) { rail.hidden = true; $("#leaders").innerHTML = ""; return; }
  const [a, b] = span, few = b - a <= 3, { fresh, grew } = addedIn(a, b);
  const items = [...[...fresh].sort((x, y) => y.wt - x.wt).slice(0, few ? 6 : 5).map((m) => ({ m, label: few ? "new" : `chapter ${m.intro}` })),
    ...(few ? grew.slice(0, PHONE() ? 3 : 4).map(({ m, k }) => ({ m, label: factsWord(k) })) : [])].sort((x, y) => x.m.y - y.m.y);
  const head = !few ? `Chapters ${a + 1}–${b} added; the most present:` : b === S.book.pos ? `Chapter ${b}, your last, added:` : `Chapter ${b}, the last written up to your ${S.book.pos}, added:`;
  rail.innerHTML = `<p class="rh">${items.length ? head : `Chapter ${b} added nothing the wiki has written yet.`}</p><ul>${items.map((it) => `<li><button class="ri" data-id="${esc(it.m.id)}"><span class="rn">${esc(it.m.name)}</span> <small>${esc(it.label)}</small></button></li>`).join("")}</ul>`;
  rail.hidden = false;
  S.rail = items.map((it, i) => ({ ...it, el: rail.querySelectorAll(".ri")[i] }));
}
function placeRail() {
  const svg = $("#leaders");
  if (!S.rail?.length || S.strike || !$("#card").hidden) { if (svg.innerHTML) svg.innerHTML = ""; return; }
  const stage = $(".stage").getBoundingClientRect(), cov = $("#coverbox").getBoundingClientRect(), s = cov.width / S.view.w, phone = PHONE();
  let out = "";
  S.rail.forEach((it, i) => {
    const mx = cov.left - stage.left + (it.m.x - S.view.x) * s;
    const my2 = cov.top - stage.top + (it.m.y - S.view.y) * (cov.height / viewH(S.view.w));
    if (mx < cov.left - stage.left || mx > cov.right - stage.left || my2 < cov.top - stage.top || my2 > cov.bottom - stage.top) return;
    const r = it.el.getBoundingClientRect(), ax = r.left - stage.left, ay = r.top - stage.top + r.height / 2;
    // desktop: out of the item's left edge, across the gap, to the mark. Phone: into a lane in the left gutter
    // (upper items on outer lanes, so no lines cross), up to the cover's foot, then to the mark.
    const lane = 22 - 4 * i, foot = cov.bottom - stage.top - 4;
    const pts = phone ? `${ax},${ay} ${lane},${ay} ${lane},${foot} ${mx.toFixed(1)},${my2.toFixed(1)}` : `${ax},${ay} ${cov.right - stage.left + 8},${ay} ${mx.toFixed(1)},${my2.toFixed(1)}`;
    out += `<polyline points="${pts}" class="lh"/><polyline points="${pts}" class="ll"/><circle cx="${mx.toFixed(1)}" cy="${my2.toFixed(1)}" r="5" class="lc"/>`;
  });
  if (svg.innerHTML !== out) svg.innerHTML = out;
}

// ---------- Strike ----------
function strikeTo(a, b, { delay = 0 } = {}) {
  if (!S.model) return;
  S.sel = null; hideCard(); setTags([]); setRail(null);
  const approach = b > a && !REDUCED ? 480 : 0;
  const st = makeStrike(S.model, a, b, performance.now() + delay + approach);
  if (b > a && !REDUCED) { // first the camera goes to the loose end
    const v = strikeCamera(st, 0, S.model.L).view;
    setTimeout(() => zoomTo(v.x + v.w / 2, v.y + viewH(v.w) / 2, v.w, false, approach), delay);
  } else if (S.view.w < CW) zoomTo(CW / 2, CH / 2, CW);
  S.strike = st; S.dirty = true;
  if (b > a) setTags(tagsFor(a, b, true, st));
}

// ---------- Panel ----------
function namesHtml(list) { return list.map((m) => `<button class="nm" data-id="${esc(m.id)}">${esc(m.name)}</button>`).join(", "); }
function summaryOf(a, b, settled) {
  const M = S.model; if (!M || b == null) return "";
  const fresh = M.marks.filter((m) => m.intro > a && m.intro <= b).sort((x, y) => y.wt - x.wt);
  const grew = M.marks.filter((m) => m.intro <= a && m.fch.some((c) => c > a && c <= b)).sort((x, y) => y.wt - x.wt);
  const span = b - a <= 1 ? `Chapter ${b}` : `Chapters ${a + 1}–${b}`;
  const mine = settled ? (b === S.book.pos ? ", your last," : `, the last the wiki has written up to your chapter ${S.book.pos},`) : "";
  const miss = ranges([...M.missing].filter((c) => c > a && c <= b));
  const gap = miss.length ? ` <span class="note">${miss.map(([f, t]) => (f === t ? `Chapter ${f} is` : `Chapters ${f}–${t} are`)).join("; ")} not written yet: a plain stretch of the line.</span>` : "";
  if (!fresh.length && !grew.length) return `${span}${mine} added nothing the wiki has written yet.${gap}`;
  const nNew = fresh.length, few = b - a <= 3;
  let out = `${span}${mine} struck ${nNew ? nNew : "no"} new ${nNew === 1 ? "mark" : "marks"}`;
  if (grew.length) out += ` and ${grew.length} ${grew.length === 1 ? "mark" : "marks"} grew`;
  out += PHONE() ? ", named under the cover" : ", named beside the cover";
  return `${out}.${gap}`;
}
function lastSpan() { // the reader's last written chapter, for the settled summary
  const w = S.model?.written; if (!w?.length) return null;
  const b = S.book.pos; const i = ub(w, b) - 1; if (i < 0) return null;
  return [w[i] - 1, w[i]];
}
function renderPanel(summary) {
  const b = S.book, begun = b.pos != null;
  const others = S.books.filter((x) => x !== b);
  $("#panel").innerHTML = `
    <p class="kick">Your edition of</p><h1>${esc(b.title)}</h1>${b.author ? `<p class="by">by ${esc(b.author)}</p>` : ""}
    <p class="where">${begun ? `Struck through chapter <b>${b.pos}</b> of ${fmt(b.last)}.` : `Not begun. The coil runs to chapter ${fmt(b.last)}; nothing is struck yet.`}</p>
    <div class="strike"><label for="ch">${begun ? "I have now finished chapter" : "Which chapter have you just finished?"}</label>
      <button class="step" data-d="-1" aria-label="One chapter back">−</button>
      <input id="ch" type="number" inputmode="numeric" min="1" max="${b.last}" value="${begun ? b.pos : ""}" placeholder="${begun ? "" : "1"}">
      <button class="step" data-d="1" aria-label="One chapter on">+</button>
      <button class="go" id="go">Strike</button></div>
    <p class="struck" id="struck" aria-live="polite">${summary ?? ""}</p>
    ${S.model && S.model.missing.size ? `<p class="note">${ranges([...S.model.missing]).map(([f, t]) => (f === t ? `Chapter ${f} is` : `Chapters ${f}–${t} are`)).join("; ")} not written in the wiki yet: on the cover, the thin plain stretch of the line.</p>` : ""}
    <a class="enter" href="${esc(bookHref(b.id, "../../"))}">${begun ? "Enter the book" : "Open the book"}</a>
    ${others.length ? `<div class="shelf"><h2>Also on your shelf</h2><ul>${others.map((o) => `<li><button data-book="${esc(o.id)}"><canvas data-cover="${esc(o.id)}"></canvas><span>${esc(o.title)}<br><small>${o.pos != null ? `chapter ${o.pos} of ${fmt(o.last)}` : "not begun"}</small></span></button></li>`).join("")}</ul></div>` : ""}`;
  for (const c of document.querySelectorAll("canvas[data-cover]")) drawShelfCover(c, S.books.find((x) => x.id === c.dataset.cover));
}
async function drawShelfCover(cv, book) {
  const w = PHONE() ? 64 : 72, h = w * 1.5; cv.width = Math.round(w * DPR); cv.height = Math.round(h * DPR); cv.style.width = `${w}px`; cv.style.height = `${h}px`;
  const model = book.pos != null ? modelOf(book, await viewAt(book.id, book.pos)) : null;
  paint(cv.getContext("2d"), flat(book.cloth[0], book.cloth[1]), { book, model, t: book.pos ?? 0 }, { x: 0, y: 0, w: CW }, cv.width / CW, cv.width, cv.height);
}

// ---------- Card ----------
function showCard(m) {
  const e = m.e, v = S.model.view;
  const live = e.facts.filter((f) => !f.correctedBy);
  const latest = live[live.length - 1];
  const line = latest ? renderRefs(latest.text, v, (_, label) => esc(label), esc) : "";
  const aliases = e.aliases.map((x) => x.name).filter(Boolean);
  const card = $("#card");
  card.innerHTML = `<div class="chd"><div><p class="ck">${KIND[e.type] ?? "Met"}, first met in chapter ${e.intro}</p><h2>${esc(e.name)}</h2></div><button id="closecard" aria-label="Close">Close</button></div>
    ${aliases.length ? `<p class="also">Also known as ${aliases.map(esc).join(", ")}</p>` : ""}
    ${line ? `<p class="line">${line}</p>` : ""}
    <div class="legend" aria-label="What the end of a mark means">${Object.keys(KIND).map((k) => `<span class="lg${k === e.type ? " on" : ""}">${glyph(k)}${KIND[k].replace(/^An? /, "")}</span>`).join("")}</div>
    <div class="acts"><a href="${esc(bookHref(S.book.id, "../../") + href.entity(e.id))}">Their story so far</a><span class="meta">${e.facts.length} ${e.facts.length === 1 ? "fact" : "facts"} known; last mentioned in chapter ${e.lastSeen}</span></div>`;
  card.hidden = false;
  $("#closecard").onclick = () => { S.sel = null; S.dirty = true; hideCard(); if (location.hash.startsWith("#/e/")) history.replaceState(null, "", location.pathname + location.search); };
}
function glyph(kind) { // the end shape a mark of this kind carries, drawn as on the cover
  const bar = (cap) => `<line x1="9" y1="24" x2="9" y2="7" stroke-width="3" stroke-linecap="${cap}"/>`;
  const g = { character: bar("round"), place: bar("butt"),
    group: `<line x1="7" y1="24" x2="7" y2="7" stroke-width="1.7"/><line x1="11" y1="24" x2="11" y2="7" stroke-width="1.7"/>`,
    event: `${bar("round")}<path d="M9 1 L12 5 L9 9 L6 5 Z" stroke="none"/>`,
    item: `${bar("round")}<circle cx="9" cy="4.5" r="3" fill="none" stroke-width="1.4"/>`,
    concept: `${bar("round")}<line x1="4.5" y1="6" x2="13.5" y2="6" stroke-width="1.8"/>` }[kind];
  return `<svg viewBox="0 0 18 26" width="14" height="20" aria-hidden="true">${g}</svg>`;
}
function hideCard() { $("#card").hidden = true; }
function select(id, { zoom = true, card = true, instant = false } = {}) {
  const m = S.model?.byId.get(id); if (!m) return false;
  S.sel = id; S.dirty = true;
  const lift = card && PHONE() ? 0.3 : 0.18; // the card covers the lower half on a phone: keep the mark above it
  if (zoom) { const w = PHONE() ? 240 : 280; zoomTo(m.x, m.y + viewH(w) * lift, w, instant); }
  else if (card && PHONE()) zoomTo(m.x, m.y + viewH(S.view.w) * lift, S.view.w, instant);
  if (card) showCard(m); else hideCard();
  return true;
}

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
      else if (q.length >= 3 && low.includes(q)) sc = 0; // inside a word: only once three letters are typed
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
    : `<li class="res" style="cursor:default">No one by that name yet, as far as you have read.</li>`;
  ul.hidden = false;
  return list;
}

// ---------- Book switching and load ----------
async function openBook(book, { strikeFrom = null } = {}) {
  S.book = book; S.sel = null; hideCard(); S.strike = null; S.view = { x: 0, y: 0, w: CW }; syncZoomUi(CW);
  position.setSeries(book.id);
  document.documentElement.style.setProperty("--cloth", book.cloth[0]);
  S.model = book.pos != null ? modelOf(book, await viewAt(book.id, book.pos)) : null;
  S.t = book.pos ?? 0; S.dirty = true;
  const span = lastSpan();
  setTags([]); setRail(S.model ? span : null);
  renderPanel(S.model ? (span ? summaryOf(span[0], span[1], true) : "") : "Set the chapter you have just finished and the cover is struck: one gilt line from chapter 1, one mark for each person, place and thing you have met.");
  $("#q").value = ""; renderResults(""); $("#find").hidden = !S.model;
  if (strikeFrom != null && S.model && strikeFrom < book.pos) { S.t = strikeFrom; strikeTo(strikeFrom, book.pos, { delay: 300 }); }
  localStorage.setItem(STRUCK_KEY(book.id), String(book.pos ?? ""));
}
async function setChapter(n) {
  const b = S.book;
  n = clamp(Math.round(n), 1, b.last);
  if (!Number.isFinite(n)) return;
  const old = b.pos ?? 0;
  if (n === old) return;
  position.set(b.id, n); b.pos = n;
  const model = modelOf(b, await viewAt(b.id, n));
  if (n > old) { S.model = model; S.t = old; strikeTo(old, n); }
  else { strikeTo(old, n); S.onStrikeEnd = (st) => { S.model = model; S.dirty = true; finishStrike(st); }; }
  S.onStrikeEnd ??= finishStrike;
  localStorage.setItem(STRUCK_KEY(b.id), String(n));
  const where = document.querySelector(".where"); if (where) where.innerHTML = `Struck through chapter <b>${n}</b> of ${fmt(b.last)}.`;
  if (n < old) setTags([]);
  $("#struck").textContent = n > old ? `Striking ${n - old === 1 ? `chapter ${n}` : `chapters ${old + 1}–${n}`}…` : `Back to chapter ${n}.`;
}
function finishStrike(st) {
  S.onStrikeEnd = finishStrike;
  setTags([]);
  const el = $("#struck");
  if (st.fwd) { setRail([st.a, st.b]); if (el) el.innerHTML = summaryOf(st.a, st.b, false); return; }
  const sp = lastSpan(); setRail(sp); if (el) el.innerHTML = sp ? summaryOf(sp[0], sp[1], true) : "";
}
S.onStrikeEnd = finishStrike;

function wire() {
  const cv = $("#gl");
  let down = null;
  const toCover = (ev) => { const r = cv.getBoundingClientRect(); return { x: S.view.x + ((ev.clientX - r.left) / r.width) * S.view.w, y: S.view.y + ((ev.clientY - r.top) / r.height) * viewH(S.view.w), sx: ev.clientX - r.left, sy: ev.clientY - r.top }; };
  cv.addEventListener("pointerdown", (ev) => { down = { x: ev.clientX, y: ev.clientY, v: { ...S.view }, moved: false }; try { cv.setPointerCapture(ev.pointerId); } catch {} });
  cv.addEventListener("pointermove", (ev) => {
    if (ev.pointerType === "mouse") { const p = toCover(ev); S.light = { x: p.x, y: p.y }; S.lightMode = "pointer"; }
    if (!down) return;
    const dx = ev.clientX - down.x, dy = ev.clientY - down.y;
    if (Math.hypot(dx, dy) > 8) down.moved = true;
    if (down.moved && S.view.w < CW - 1) { const s = S.view.w / S.cssW; S.view = clampView({ w: S.view.w, x: down.v.x - dx * s, y: down.v.y - dy * s }); S.zoom = null; S.dirty = true; }
  });
  cv.addEventListener("pointerup", (ev) => {
    const d = down; down = null; if (!d || d.moved) return;
    const p = toCover(ev);
    if (S.view.w >= CW - 1) { zoomTo(p.x, p.y, PHONE() ? 250 : 300); return; }
    if (!S.model) return;
    const s = S.cssW / S.view.w; let best = null, bd = 26;
    for (const m of S.model.marks) { if (m.t > S.t) continue; const dd = Math.hypot((m.x - S.view.x) * s - p.sx, (m.y - S.view.y) * s - p.sy); if (dd < bd) { bd = dd; best = m; } }
    if (best) select(best.id, { zoom: false }); else { S.sel = null; S.dirty = true; hideCard(); }
  });
  cv.addEventListener("pointerleave", (ev) => { if (ev.pointerType === "mouse") S.lightMode = "travel"; });
  cv.addEventListener("wheel", (ev) => {
    ev.preventDefault(); const p = toCover(ev);
    const w = clamp(S.view.w * Math.pow(1.0018, ev.deltaY), 160, CW), f = w / S.view.w;
    S.view = clampView({ w, x: p.x - (p.x - S.view.x) * f, y: p.y - (p.y - S.view.y) * f }); S.zoom = null; S.dirty = true; syncZoomUi(w);
  }, { passive: false });
  $("#rail").addEventListener("click", (ev) => { const b = ev.target.closest(".ri"); if (b) select(b.dataset.id); });
  $("#tags").addEventListener("click", (ev) => { const b = ev.target.closest(".tag"); if (b) select(b.dataset.id); });
  $("#whole").onclick = () => { zoomTo(CW / 2, CH / 2, CW); hideCard(); };
  addEventListener("keydown", (ev) => { if (ev.key === "Escape") { if (!$("#card").hidden) { hideCard(); S.sel = null; S.dirty = true; } else zoomTo(CW / 2, CH / 2, CW); } });
  $("#panel").addEventListener("click", (ev) => {
    const t = ev.target.closest("button"); if (!t) return;
    if (t.dataset.d) { const i = $("#ch"); i.value = clamp((Number(i.value) || S.book.pos || 0) + Number(t.dataset.d), 1, S.book.last); }
    else if (t.id === "go") setChapter(Number($("#ch").value));
    else if (t.dataset.id) { select(t.dataset.id); if (PHONE()) $("#coverbox").scrollIntoView({ behavior: REDUCED ? "auto" : "smooth", block: "start" }); }
    else if (t.dataset.book) { openBook(S.books.find((b) => b.id === t.dataset.book)); scrollTo({ top: 0 }); }
  });
  $("#panel").addEventListener("keydown", (ev) => { if (ev.target.id === "ch" && ev.key === "Enter") setChapter(Number(ev.target.value)); });
  const q = $("#q");
  q.addEventListener("input", () => { const l = renderResults(q.value); S.sel = l[0]?.m.id ?? null; S.dirty = true; });
  q.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { const l = matches(q.value); if (l[0]) { select(l[0].m.id); $("#results").hidden = true; q.blur(); } } });
  $("#results").addEventListener("click", (ev) => { const b = ev.target.closest("button[data-id]"); if (!b) return; select(b.dataset.id); $("#results").hidden = true; q.value = ""; });
  addEventListener("deviceorientation", (ev) => { if (ev.gamma == null || ev.beta == null) return; S.dev = { x: clamp(ev.gamma / 35, -1, 1), y: clamp((ev.beta - 40) / 35, -1, 1) }; });
  addEventListener("hashchange", route);
  addEventListener("resize", () => { layout(); });
}
function route() { const r = parseRoute(location.hash); if (r.name === "entity") select(r.id, { instant: !S.ready }); }

async function main() {
  S.mask = document.createElement("canvas");
  S.foil = Q.get("flat") === "1" ? { gl: null, upload() {}, draw() {}, resize() {} } : new Foil($("#gl")); // ?flat=1: as if WebGL were missing
  layout();
  $("#hint").textContent = PHONE() ? "Tap the cover to look closer; tap a mark for its name." : "The light follows your pointer. Click the cover to look closer, scroll to zoom, click a mark for its name.";
  await Promise.all(["300 96px Fraunces", "italic 400 44px Fraunces", "400 26px Fraunces", "500 15px Fraunces", "italic 400 34px Newsreader"].map((f) => document.fonts.load(f))).catch(() => {});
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
  const from = Number.parseInt(Q.get("from") ?? "", 10); // ?from=N: the returning-reader strike, from a given chapter
  const start = Number.isInteger(from) && book.pos != null && from >= 0 && from < book.pos ? from : playable && Number.isInteger(prev) && prev < book.pos ? prev : null;
  await openBook(book, { strikeFrom: start });

  // staged frames and named plays (all at or below the reader's chapter)
  const pos = book.pos;
  const top = S.model ? [...S.model.marks].sort((a, b) => b.wt - a.wt)[0] : null;
  if (FRAME === 1) S.light = { x: 300, y: 560 };
  if (FRAME === 2 && S.model && pos > 12) { S.strike = makeStrike(S.model, 12, pos, 0); S.frozenE = S.strike.D * 0.3; S.light = { x: 640, y: 700 }; setTags([]); setRail(null); $("#struck").textContent = `Striking chapters 13–${pos}…`; }
  if (FRAME === 3 && top) { select(top.id, { instant: true }); S.light = { x: top.x - 40, y: top.y - 60 }; }
  if (FRAME === 4 && top) { const q = top.name.slice(0, 2); $("#q").value = q; const l = renderResults(q); S.sel = l[0]?.m.id ?? null; S.light = { x: 420, y: 640 }; }
  if (PLAY === "strike" && S.model && pos > 12) { S.t = 12; setTags([]); $("#struck").textContent = `Striking chapters 13–${pos}…`; S.onReady = () => strikeTo(12, pos, { zoom: false }); }
  if (PLAY === "one" && S.model && pos > 1) { S.t = pos - 1; setTags([]); $("#struck").textContent = `Striking chapter ${pos}…`; S.onReady = () => strikeTo(pos - 1, pos); }
  if (PLAY === "light") { setTags([]); if (S.model) zoomTo(CX, CY - 40, 620, true); S.lightMode = "sweep"; S.onReady = () => { S.sweepStart = performance.now(); }; S.sweepStart = performance.now(); }
  if (!FRAME && !PLAY) route();
  if (Q.get("check") === "law" && S.model) { // the growth law, checked on real data; &control=1 fits the scale to the reader and must fail
    const ns = [1, 12, 90, 260].filter((n) => n < pos), control = Q.get("control") === "1";
    let moved = 0, compared = 0, absent = 0;
    for (const n of ns) {
      const m0 = modelOf(book, await viewAt(book.id, n), control ? n : book.last);
      for (const a of m0.marks) { const b = S.model.byId.get(a.id); if (!b) { absent++; continue; } compared++; if (Math.hypot(a.x - b.x, a.y - b.y) > 1e-9 || Math.abs(a.w - b.w) > 1e-9) moved++; }
    }
    const msg = `law check${control ? " (control)" : ""}: ${compared} marks compared between chapters ${ns.join(", ")} and ${pos}; ${moved} moved; ${absent} absent later`;
    console.log(msg); $("#hint").textContent = msg;
    if (moved || absent || !compared) throw new Error(msg);
  }
  S.dirty = true;
  kick();
}

main().catch((err) => { console.error(err); const e = $("#err"); e.hidden = false; e.textContent = `Could not draw the edition: ${err.message}`; document.documentElement.dataset.cwReady = "1"; });
