// Murmuration: a concept sketch for Chapterwise (slug wild-signal).
// Every fact the reader may know is one mark in a flock; a called name's sentences fly out and land as its entry.
// All data comes through core/wiki.js. Everything drawn is seeded from fact and entity ids: no clock, no input.
import { Wiki, position } from "../../core/wiki.js";
import { renderRefs, weight, rangeText } from "../../core/gate.js";
import { seriesFromUrl } from "../../core/routes.js";

const qs = new URLSearchParams(location.search);
const sid = seriesFromUrl(location.search, "lotm");
let frame = Math.min(4, Math.max(1, Number.parseInt(qs.get("frame") ?? "1", 10) || 1));

const INK = "#161a20", ACCENT = "#c5341b";
const SERIF = '"Newsreader"', DISPLAY = '"Fraunces"';
const cv = document.getElementById("sky"), ctx = cv.getContext("2d");
let W = 0, H = 0, dpr = 1, phone = false;
let manifest, pos, view, early;

const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const fmt = (n) => n.toLocaleString("en-US");
const listOf = (a) => (a.length <= 1 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);
const plain = (t, v) => renderRefs(t, v, (e, label) => label, (s) => s);
const newestFirst = (a, b) => b.chapter - a.chapter || b.order - a.order;
const font = (px, fam = SERIF, style = "", wt = 400) => `${style} ${wt} ${px}px ${fam}`.trim();
const base = () => ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

// ---------- sprites ----------
const blob = document.createElement("canvas"); blob.width = blob.height = 64;
{ const g = blob.getContext("2d"); const rg = g.createRadialGradient(32, 32, 0, 32, 32, 32); rg.addColorStop(0, "rgba(40,48,60,1)"); rg.addColorStop(0.5, "rgba(40,48,60,0.34)"); rg.addColorStop(1, "rgba(40,48,60,0)"); g.fillStyle = rg; g.fillRect(0, 0, 64, 64); }
const grain = document.createElement("canvas"); grain.width = grain.height = 192;
{ const g = grain.getContext("2d"); const im = g.createImageData(192, 192); const R = rng(7); for (let i = 0; i < im.data.length; i += 4) { const v = 255 - Math.floor(R() * 26); im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; } g.putImageData(im, 0, 0); }

// ---------- drawing helpers ----------
function text(str, x, y, { px = 16, fam = SERIF, style = "", wt = 400, color = INK, align = "left", alpha = 1, halo = false } = {}) {
  base(); ctx.font = font(px, fam, style, wt); ctx.textAlign = align; ctx.textBaseline = "alphabetic";
  if (halo) { ctx.globalAlpha = 0.8; ctx.strokeStyle = "#dcdad6"; ctx.lineWidth = 3.5; ctx.lineJoin = "round"; ctx.strokeText(str, x, y); }
  ctx.globalAlpha = alpha; ctx.fillStyle = color; ctx.fillText(str, x, y);
  const w = ctx.measureText(str).width; ctx.globalAlpha = 1; ctx.textAlign = "left"; return w;
}
function wrap(str, maxW, px, fam = SERIF, style = "", wt = 400) {
  ctx.font = font(px, fam, style, wt);
  const lines = []; let line = "";
  for (const w of String(str).split(/\s+/)) { const t = line ? `${line} ${w}` : w; if (line && ctx.measureText(t).width > maxW) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line); return lines;
}
function wire(x, y, w, a = 0.2) { base(); ctx.globalAlpha = a; ctx.strokeStyle = INK; ctx.lineWidth = 0.75; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.stroke(); ctx.globalAlpha = 1; }
// A landed sentence: roman, wrapped, each line on its wire. Returns its height.
function perch(str, x, y, w, { px, lh, maxLines = 99, wires = true, color = INK, style = "" }) {
  let lines = wrap(str, w, px, SERIF, style);
  if (lines.length > maxLines) {
    lines = lines.slice(0, maxLines); let last = lines[maxLines - 1]; ctx.font = font(px, SERIF, style);
    while (last.includes(" ") && ctx.measureText(`${last} …`).width > w) last = last.slice(0, last.lastIndexOf(" "));
    lines[maxLines - 1] = `${last} …`;
  }
  lines.forEach((ln, i) => { if (wires) wire(x, y + i * lh + Math.round(px * 0.33), w); text(ln, x, y + i * lh, { px, color, style }); });
  return lines.length * lh;
}
function sky() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const g = ctx.createLinearGradient(0, 0, 0, cv.height);
  g.addColorStop(0, "#a9b8c4"); g.addColorStop(0.38, "#cfd3d5"); g.addColorStop(0.72, "#ecdccb"); g.addColorStop(1, "#f6e6cf");
  ctx.fillStyle = g; ctx.fillRect(0, 0, cv.width, cv.height);
  const r = ctx.createRadialGradient(cv.width * 0.2, cv.height * 1.05, 0, cv.width * 0.2, cv.height * 1.05, cv.width * 0.9);
  r.addColorStop(0, "rgba(255,246,228,0.6)"); r.addColorStop(1, "rgba(255,246,228,0)"); ctx.fillStyle = r; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.globalAlpha = 0.5; ctx.globalCompositeOperation = "multiply"; ctx.fillStyle = ctx.createPattern(grain, "repeat"); ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1;
}
function header(line2) {
  const x = phone ? 20 : 72, y = phone ? 30 : 56;
  text(phone ? `${manifest.title}, to chapter ${pos}` : `${manifest.title}, as far as chapter ${pos}`, x, y, { px: phone ? 14 : 17, fam: DISPLAY, wt: 500 });
  if (!line2) return;
  wrap(line2, phone ? W - 40 : 600, phone ? 13 : 15.5, SERIF, "italic").forEach((l, i) => text(l, x, y + (phone ? 19 : 25) + i * (phone ? 17 : 21), { px: phone ? 13 : 15.5, style: "italic", alpha: 0.82 }));
}

// ---------- the flock ----------
// x, y in the flock's box (0..1), tube radius as a share of box width, type size in px at zoom 1. Tail first.
const KNOTS = [[0.0, 0.13, 0.01, 0.14], [0.2, 0.07, 0.07, 0.16], [0.42, 0.09, 0.125, 0.19], [0.63, 0.18, 0.12, 0.24],
  [0.8, 0.34, 0.08, 0.4], [0.85, 0.54, 0.075, 0.7], [0.76, 0.75, 0.11, 1.25], [0.55, 0.93, 0.15, 2.2]];
function makeSpine(box, zoom) {
  const P = KNOTS.map(([x, y, r, fs]) => ({ x: box.x + x * box.w, y: box.y + y * box.h, r: r * box.w, fs: fs * zoom }));
  const n = P.length - 1;
  const cr = (a, b, c, d, t) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
  const at = (u) => {
    const s = Math.min(n - 1e-6, Math.max(0, u * n)), i = Math.floor(s), t = s - i;
    const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(n, i + 2)], o = {};
    for (const k of ["x", "y", "r", "fs"]) o[k] = cr(a[k], b[k], c[k], d[k], t);
    return o;
  };
  return (u) => {
    const p = at(u), q = at(Math.min(1, u + 0.004)), q0 = at(Math.max(0, u - 0.004));
    const tx = q.x - q0.x, ty = q.y - q0.y, L = Math.hypot(tx, ty) || 1;
    return { x: p.x, y: p.y, r: Math.max(2, p.r), fs: Math.max(0.08, p.fs), tx: tx / L, ty: ty / L };
  };
}
// Written chapters run tail to head; each unwritten stretch is a break of open sky.
function chapterMap(v) {
  const runs = [];
  for (const c of v.chapters) { const last = runs[runs.length - 1]; if (last && c.chapter === last[1] + 1) last[1] = c.chapter; else runs.push([c.chapter, c.chapter]); }
  const gap = runs.length > 1 ? Math.min(1 / 7, 0.4 / (runs.length - 1)) : 0;
  const wts = runs.map(([a, b], k) => Math.sqrt(b - a + 1) * (1 + 0.35 * k));
  const tot = wts.reduce((s, x) => s + x, 0), free = 1 - gap * (runs.length - 1);
  let u = 0;
  const spans = runs.map(([a, b], k) => { const w = (free * wts[k]) / tot, s = { a, b, u0: u, u1: u + w }; u += w + gap; return s; });
  const spanOf = (ch) => spans.find((s) => ch >= s.a && ch <= s.b) ?? spans[spans.length - 1];
  const uOf = (ch) => { const s = spanOf(ch); return s.u0 + (s.u1 - s.u0) * ((ch - s.a + 0.5) / (s.b - s.a + 1)); };
  return { spans, spanOf, uOf };
}
function flock(v, box, zoom) {
  const spine = makeSpine(box, zoom), map = chapterMap(v), birds = [];
  for (const f of v.facts.values()) {
    const e = v.entities.get(f.about); if (!e) continue;
    const R = rng(hash(f.id)), s = map.spanOf(f.chapter), du = (s.u1 - s.u0) / (s.b - s.a + 1);
    const u = Math.min(1, Math.max(0, map.uOf(f.chapter) + (R() - 0.5) * du * 1.6));
    const c = spine(u);
    const lane = (hash(`lane:${e.id}`) / 4294967296) * Math.PI * 2 + (R() + R() + R() - 1.5) * (0.2 + 1.1 * Math.min(1, e.facts.length / 150));
    const rho = 1 - 0.6 * Math.pow(R(), 1.4), cs = Math.cos(lane), sn = Math.sin(lane), nx = -c.ty, ny = c.tx;
    const x = c.x + (nx * cs + c.tx * sn * 0.42) * c.r * rho, y = c.y + (ny * cs + c.ty * sn * 0.42) * c.r * rho;
    const fs = c.fs * (1 + 0.22 * sn * rho);
    const hx = c.tx + 0.5 * (-nx * sn + c.tx * cs * 0.42), hy = c.ty + 0.5 * (-ny * sn + c.ty * cs * 0.42);
    const str = plain(f.text, v);
    birds.push({ f, e, x, y, fs, r: c.r, ang: Math.atan2(hy, hx) + (R() - 0.5) * 0.22, str, len: Math.max(2.5, str.length * 0.45 * fs) });
  }
  birds.sort((a, b) => a.fs - b.fs);
  return { birds, spine, map, byId: new Map(birds.map((b) => [b.f.id, b])) };
}
function streak(b, hot) {
  const dx = -Math.cos(b.ang), dy = -Math.sin(b.ang);
  base(); ctx.strokeStyle = hot ? ACCENT : INK; ctx.lineCap = "butt"; ctx.beginPath();
  if (b.fs < 1) {
    ctx.globalAlpha = hot ? 1 : 0.62; ctx.lineWidth = hot ? 1.8 : Math.max(0.8, b.fs * 0.6);
    const len = hot ? Math.max(9, b.len) : b.len;
    ctx.moveTo(b.x, b.y); ctx.lineTo(b.x + dx * len, b.y + dy * len);
  } else {
    ctx.globalAlpha = hot ? 1 : 0.7; ctx.lineWidth = Math.max(0.8, b.fs * 0.34) * (hot ? 1.6 : 1);
    const adv = b.fs * 0.45; let o = 0;
    for (const w of b.str.split(" ")) { const L = w.length * adv; ctx.moveTo(b.x + dx * o, b.y + dy * o); ctx.lineTo(b.x + dx * (o + L), b.y + dy * (o + L)); o += L + adv; }
  }
  ctx.stroke(); ctx.globalAlpha = 1;
}
function drawFlock(F, { skip = null, hot = null } = {}) {
  base();
  for (const b of F.birds) { if (skip?.has(b.f.id)) continue; const R = Math.max(8, b.r * 0.34); ctx.globalAlpha = b.fs < 0.34 ? 0.036 : 0.026; ctx.drawImage(blob, b.x - R, b.y - R, R * 2, R * 2); }
  ctx.globalAlpha = 1;
  for (const b of F.birds) if (!skip?.has(b.f.id)) streak(b, hot?.has(b.f.id));
}
function annotate(F, v, headNote = "where you stopped") {
  const px = phone ? 11.5 : 13, o = { px, style: "italic", alpha: 0.72 }, S = F.map.spans;
  const t0 = F.spine(0); text(`chapter ${S[0].a}`, t0.x - 10, t0.y + 4, { ...o, align: "right" });
  for (let k = 0; k + 1 < S.length; k++) {
    const c = F.spine((S[k].u1 + S[k + 1].u0) / 2);
    text(`chapters ${S[k].b + 1}–${S[k + 1].a - 1}`, c.x, c.y - 2, { ...o, align: "center", alpha: 0.9 });
    text("not in the wiki yet", c.x, c.y + px + 2, { ...o, align: "center", alpha: 0.9 });
  }
  const h = F.spine(1), last = S[S.length - 1].b;
  text(`chapter ${last}${headNote ? `, ${headNote}` : ""}`, h.x, h.y + h.r * 0.8 + 18, { ...o, align: "center", halo: true });
}

// ---------- flight ----------
function polyPath(pts) {
  const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  const len = cum[cum.length - 1], n = pts.length - 1;
  const dir = (i, j) => { const tx = pts[j].x - pts[i].x, ty = pts[j].y - pts[i].y, L = Math.hypot(tx, ty) || 1; return [tx / L, ty / L]; };
  const at = (a) => {
    if (a <= 0) { const [tx, ty] = dir(0, 1); return { x: pts[0].x + tx * a, y: pts[0].y + ty * a, tx, ty }; }
    if (a >= len) { const [tx, ty] = dir(n - 1, n); return { x: pts[n].x + tx * (a - len), y: pts[n].y + ty * (a - len), tx, ty }; }
    let lo = 0, hi = n; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= a) lo = mid; else hi = mid; }
    const t = (a - cum[lo]) / (cum[hi] - cum[lo] || 1), [tx, ty] = dir(lo, hi);
    return { x: pts[lo].x + (pts[hi].x - pts[lo].x) * t, y: pts[lo].y + (pts[hi].y - pts[lo].y) * t, tx, ty };
  };
  return { len, at };
}
// From a mark in the flock, a swoop to the far end of its wire (E), then along the wire to where it will sit (P3).
function flightPath(b, E, P3, bendX, bendY = 0) {
  const d = Math.hypot(E.x - b.x, E.y - b.y);
  const P1 = { x: b.x + Math.cos(b.ang) * d * 0.28, y: b.y + Math.sin(b.ang) * d * 0.28 + d * 0.1 };
  const P2 = { x: E.x + Math.min(bendX, d * 0.45), y: E.y + bendY * Math.min(1, d / 300) };
  const pts = [];
  for (let i = 0; i <= 96; i++) { const t = i / 96, m = 1 - t; pts.push({ x: m * m * m * b.x + 3 * m * m * t * P1.x + 3 * m * t * t * P2.x + t * t * t * E.x, y: m * m * m * b.y + 3 * m * m * t * P1.y + 3 * m * t * t * P2.y + t * t * t * E.y }); }
  const n = Math.max(1, Math.round(Math.hypot(P3.x - E.x, P3.y - E.y) / 10));
  for (let i = 1; i <= n; i++) pts.push({ x: E.x + ((P3.x - E.x) * i) / n, y: E.y + ((P3.y - E.y) * i) / n });
  return polyPath(pts);
}
const advCache = new Map();
function adv(ch) { let w = advCache.get(ch); if (w == null) { ctx.font = font(20, SERIF, "italic"); w = ctx.measureText(ch).width / 20; advCache.set(ch, w); } return w; }
// One sentence in flight: its first letter leads at p along the path, the rest trails back and shrinks with distance.
function ribbon(str, path, p, fs0, fs1, color) {
  let a = path.len * p;
  ctx.fillStyle = color; ctx.strokeStyle = color; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  for (const ch of str) {
    const t = Math.max(0, a / path.len), fs = fs0 + (fs1 - fs0) * Math.pow(t, 1.3), w = adv(ch) * fs, q = path.at(a);
    if (ch !== " ") {
      if (fs >= 4.2 && -q.tx > -0.15) {
        const k = (dpr * fs) / 20; ctx.font = font(20, SERIF, "italic");
        ctx.setTransform(-k * q.tx, -k * q.ty, k * q.ty, -k * q.tx, dpr * q.x, dpr * q.y); ctx.globalAlpha = 1; ctx.fillText(ch, 0, 0);
      } else {
        const q2 = path.at(a - w); base(); ctx.globalAlpha = 0.85; ctx.lineWidth = Math.max(0.8, fs * 0.34); ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q2.x, q2.y); ctx.stroke();
      }
    }
    a -= w; if (a < -80) break;
  }
  ctx.globalAlpha = 1; base();
}

// ---------- who is called ----------
function calledEntity(v) {
  const want = qs.get("call"); if (want && v.entities.has(want)) return v.entities.get(want);
  const all = [...v.entities.values()].filter((e) => e.type === "character").sort((a, b) => b.facts.length - a.facts.length);
  return all.slice(1).find((e) => e.lastSeen >= v.pos - 9) ?? all[1] ?? all[0];
}
function metaLine(e) {
  const aka = e.aliases.length ? `Also called ${listOf(e.aliases.map((a) => a.name))}. ` : "";
  return `${aka}First met in chapter ${e.intro}, last seen in chapter ${e.lastSeen}.`;
}

// ---------- frame 1: the call ----------
function frameCall() {
  const L = phone
    ? { box: { x: 12, y: 84, w: 400, h: 280 }, zoom: 0.75, x0: 22, colX: 58, colW: 312, callY: 400, nameY: 450, namePx: 46, metaY: 474, metaPx: 13, metaLh: 17, metaW: 350, px: 15.5, lh: 22, gap: 12, landed: 2, over: 6, bend: 90 }
    : { box: { x: W * 0.46, y: H * 0.05, w: W * 0.56, h: H * 0.7 }, zoom: 1, x0: 104, colX: 104, colW: 540, callY: 168, nameY: 266, namePx: 84, metaY: 300, metaPx: 15.5, metaLh: 21, metaW: 560, px: 18, lh: 26, gap: 12, landed: 3, over: 60, bend: 320 };
  sky();
  const F = flock(view, L.box, L.zoom), e = calledEntity(view), mine = e.facts.slice().sort(newestFirst);
  const landed = Math.min(L.landed, mine.length), flying = Math.min(20, mine.length - landed), rest = mine.length - landed - flying;
  drawFlock(F, { skip: new Set(mine.slice(0, landed + flying).map((f) => f.id)), hot: new Set(mine.map((f) => f.id)) });
  annotate(F, view);
  header(`${fmt(view.facts.size)} sentences are in the air: everything this wiki may tell you so far. Call a name and its sentences land.`);
  text("call a name", L.x0, L.callY - (phone ? 22 : 30), { px: phone ? 12 : 13, style: "italic", alpha: 0.65 });
  const tw = text(e.name.slice(0, 3).toLowerCase(), L.x0, L.callY, { px: phone ? 20 : 26 });
  base(); ctx.fillStyle = ACCENT; ctx.fillRect(L.x0 + tw + 3, L.callY - (phone ? 17 : 22), 1.5, phone ? 21 : 27);
  wire(L.x0, L.callY + 9, phone ? 190 : 300, 0.5);
  text(e.name, L.x0 - (phone ? 1 : 4), L.nameY, { px: L.namePx, fam: DISPLAY });
  let y = L.metaY;
  const counts = `${mine.length} sentences: ${landed} have landed, ${flying} are on their way, ${rest} are still in the flock.`;
  for (const [str, color] of [[metaLine(e), INK], [counts, ACCENT]]) for (const ln of wrap(str, L.metaW, L.metaPx, SERIF, "italic")) { text(ln, L.x0, y, { px: L.metaPx, style: "italic", color, alpha: color === INK ? 0.8 : 1 }); y += L.metaLh; }
  y += phone ? 18 : 28;
  const slots = [];
  for (const f of mine.slice(0, landed + flying)) { const lines = wrap(plain(f.text, view), L.colW, L.px); slots.push({ f, y, lines }); y += lines.length * L.lh + L.gap; }
  slots.slice(0, landed).forEach((s, i) => {
    perch(plain(s.f.text, view), L.colX, s.y, L.colW, { px: L.px, lh: L.lh, color: i === landed - 1 && landed > 1 ? "#6b2418" : INK });
    text(`ch ${s.f.chapter}`, L.colX - 12, s.y, { px: L.px * 0.72, style: "italic", color: ACCENT, align: "right" });
  });
  let off = 0;
  const jobs = slots.slice(landed).map((s, i) => { let ty = s.y; if (ty > H + 30) { ty = H + 30 + off * 30; off++; } return { s, i, ty }; });
  for (const j of jobs) if (j.ty < H) j.s.lines.forEach((_, k) => wire(L.colX, j.ty + k * L.lh + Math.round(L.px * 0.33), L.colW, 0.11));
  for (const j of jobs.slice().reverse()) {
    const b = F.byId.get(j.s.f.id); if (!b) continue;
    const path = flightPath(b, { x: L.colX + L.colW + L.over, y: j.ty }, { x: L.colX, y: j.ty }, L.bend);
    ribbon(plain(j.s.f.text, view), path, 0.94 - j.i * (0.88 / Math.max(1, flying)), Math.max(0.6, b.fs), L.px, ACCENT);
  }
}

// ---------- frame 2: landed, the entry ----------
function frameLanded() {
  const e = calledEntity(view), mine = e.facts.slice().sort(newestFirst), ids = new Set(mine.map((f) => f.id));
  sky();
  const F = flock(view, phone ? { x: 215, y: 40, w: 215, h: 160 } : { x: W - 430, y: 8, w: 440, h: 330 }, phone ? 0.5 : 0.6);
  drawFlock(F, { skip: ids });
  header(phone ? null : `${mine.length} sentences have landed. ${fmt(view.facts.size - mine.length)} are still in the air.`);
  const x0 = phone ? 22 : 104, nameY = phone ? 118 : 184;
  text(e.name, x0 - (phone ? 1 : 4), nameY, { px: phone ? 46 : 84, fam: DISPLAY });
  let y = nameY + (phone ? 24 : 34);
  for (const ln of wrap(metaLine(e), phone ? 250 : 560, phone ? 13 : 15.5, SERIF, "italic")) { text(ln, x0, y, { px: phone ? 13 : 15.5, style: "italic", alpha: 0.8 }); y += phone ? 17 : 21; }
  const top = y + (phone ? 22 : 34);
  const A = phone ? { x: 22, w: 346, px: 15.5, lh: 22 } : { x: 104, w: 410, px: 17, lh: 25 };
  y = top; text(`As things stand at chapter ${pos}`, A.x, y, { px: phone ? 13 : 14.5, style: "italic", alpha: 0.7 }); y += phone ? 26 : 32;
  const NAMES = { status: "Status", location: "Location", role: "Role", affiliation: "Affiliation", sequence: "Sequence" }, shown = new Set();
  for (const key of Object.keys(NAMES)) {
    const f = e.slots.get(key); if (!f) continue; shown.add(f.id);
    text(`${NAMES[key]}, as of chapter ${f.chapter}`, A.x, y, { px: phone ? 12.5 : 13.5, fam: DISPLAY, wt: 500, color: ACCENT }); y += A.lh - 1;
    y += perch(plain(f.text, view), A.x, y, A.w, A) + (phone ? 12 : 18);
  }
  const B = phone ? { x: 58, w: 312, px: 15.5, lh: 22 } : { x: 600, w: 410, px: 17, lh: 25 };
  let yb = phone ? y + 12 : top;
  text("Everything else, newest first", phone ? 22 : B.x, yb, { px: phone ? 13 : 14.5, style: "italic", alpha: 0.7 }); yb += phone ? 26 : 32;
  for (const f of mine) {
    if (shown.has(f.id)) continue; if (yb > H + 10) break;
    text(`ch ${f.chapter}`, B.x - 12, yb, { px: B.px * 0.72, style: "italic", color: ACCENT, align: "right" });
    yb += perch(plain(f.text, view), B.x, yb, B.w, B) + 12;
  }
  if (phone) return;
  const Rx = W - 376, Rw = 320; let yr = 376;
  const circ = e.mentions.slice().sort(newestFirst);
  text("Circling", Rx, yr, { px: 24, fam: DISPLAY }); yr += 26;
  for (const ln of wrap(`${circ.length} sentences about others mention ${e.name}. They stay near, unperched; pull one down to read it.`, Rw, 14, SERIF, "italic")) { text(ln, Rx, yr, { px: 14, style: "italic", alpha: 0.75 }); yr += 19; }
  yr += 26;
  const seen = new Set(); let k = 0;
  for (const f of circ) {
    if (seen.has(f.about) || k >= 3) continue; seen.add(f.about);
    const who = view.entities.get(f.about)?.name ?? "", rot = [-0.035, 0.03, -0.02][k], x = Rx + [0, 16, 6][k];
    let lines = wrap(plain(f.text, view), Rw - 20, 14.5, SERIF, "italic"); if (lines.length > 4) { lines = lines.slice(0, 4); lines[3] += " …"; }
    const c = Math.cos(rot), s = Math.sin(rot);
    ctx.setTransform(dpr * c, dpr * s, -dpr * s, dpr * c, dpr * x, dpr * yr); ctx.textAlign = "left";
    ctx.fillStyle = ACCENT; ctx.font = font(16, DISPLAY, "", 500); ctx.fillText(who, 0, 0);
    const lw = ctx.measureText(who).width; ctx.fillStyle = INK; ctx.globalAlpha = 0.6; ctx.font = font(12.5, SERIF, "italic"); ctx.fillText(`ch ${f.chapter}`, lw + 8, 0);
    ctx.globalAlpha = 0.92; ctx.font = font(14.5, SERIF, "italic"); lines.forEach((ln, i) => ctx.fillText(ln, 0, (i + 1) * 20 + 3));
    ctx.globalAlpha = 1; base(); yr += (lines.length + 1) * 20 + 30; k++;
  }
}

// ---------- frame 3: back after a month ----------
function frameBack() {
  sky();
  const F = flock(view, phone ? { x: -6, y: 286, w: 410, h: 250 } : { x: W * 0.37, y: H * 0.06, w: W * 0.63, h: H * 0.52 }, phone ? 0.75 : 1);
  const since = pos - 9, N = phone ? 2 : 5;
  const cells = [...view.entities.values()].map((e) => ({ e, recent: e.facts.filter((f) => f.chapter >= since).sort(newestFirst) })).filter((o) => o.recent.length)
    .sort((a, b) => b.recent.length - a.recent.length || b.e.lastSeen - a.e.lastSeen || weight(b.e) - weight(a.e)).slice(0, N)
    .map((o) => { const brief = o.recent.find((f) => f.slot === "status") ?? o.recent.find((f) => f.slot) ?? o.recent[0]; return { ...o, brief, tails: o.e.facts.slice().sort(newestFirst).filter((f) => f.id !== brief.id).slice(0, 9) }; });
  drawFlock(F, { skip: new Set(cells.flatMap((c) => [c.brief.id, ...c.tails.map((f) => f.id)])) });
  annotate(F, view);
  header(phone ? null : `You stopped here. The sentences from your last ten chapters fly nearest; these ${cells.length} names said the most in them.`);
  const here = view.byChapter.get(pos) ?? view.chapters[view.chapters.length - 1], x0 = phone ? 20 : 72;
  text(`Chapter ${here.chapter}`, x0 - 2, phone ? 84 : 158, { px: phone ? 40 : 64, fam: DISPLAY });
  text(here.title, x0, phone ? 110 : 198, { px: phone ? 19 : 28, fam: DISPLAY, style: "italic" });
  perch(plain(here.summary, view), x0, phone ? 142 : 244, phone ? 350 : 440, { px: phone ? 15 : 16.5, lh: phone ? 21 : 24.5, maxLines: phone ? 5 : 10 });
  const cw = phone ? 346 : 240, nameY0 = phone ? 628 : H - 232;
  cells.forEach((c, j) => {
    const cx = phone ? 22 : 72 + j * 264, ny = phone ? nameY0 + j * 112 : nameY0;
    c.tails.slice().reverse().forEach((f, r) => {
      const i = c.tails.length - 1 - r, b = F.byId.get(f.id); if (!b) return;
      const P3 = { x: cx + 4 + i * 1.2, y: ny - (phone ? 30 : 36) - i * 3 }, E = { x: P3.x + (phone ? 26 : 50), y: P3.y - (phone ? 14 : 22) };
      ribbon(b.str, flightPath(b, E, P3, phone ? 60 : 150, phone ? -40 : -70), 0.95 - i * 0.065, Math.max(0.6, b.fs), phone ? 8 : 9.5, ACCENT);
    });
    text(c.e.name, cx, ny, { px: phone ? 23 : 25, fam: DISPLAY, halo: true });
    text(`${c.recent.length} sentence${c.recent.length === 1 ? "" : "s"} since chapter ${since}`, cx, ny + 19, { px: 12.5, style: "italic", color: ACCENT });
    perch(plain(c.brief.text, view), cx, ny + 44, cw, { px: 15, lh: 21, maxLines: phone ? 3 : 7 });
  });
}

// ---------- frame 4: the same sky at an earlier chapter ----------
function frameEarlier() {
  sky();
  const F = flock(early, phone ? { x: 0, y: 250, w: 400, h: 330 } : { x: W * 0.4, y: H * 0.12, w: W * 0.56, h: H * 0.6 }, phone ? 1.1 : 1.5);
  drawFlock(F); annotate(F, early, "");
  header(null);
  const x0 = phone ? 20 : 72;
  text(`Chapter ${early.pos}`, x0 - 3, phone ? 104 : 240, { px: phone ? 60 : 112, fam: DISPLAY });
  let y = phone ? 138 : 292;
  const lines = [`${fmt(early.facts.size)} sentences were in the air, about ${early.entities.size} names.`,
    "Drag the bookmark back and the flock thins to what you knew then, under the names you knew then.",
    `Forward stops at chapter ${pos}: nothing after it was ever downloaded.`];
  lines.forEach((str, i) => { for (const ln of wrap(str, phone ? 350 : 400, i ? (phone ? 14 : 16) : (phone ? 16 : 20), SERIF, i ? "italic" : "")) { text(ln, x0, y, { px: i ? (phone ? 14 : 16) : (phone ? 16 : 20), style: i ? "italic" : "", alpha: i ? 0.8 : 1 }); y += i ? (phone ? 19 : 22) : (phone ? 22 : 27); } y += 6; });
  const boxes = [{ x: 0, y: 0, w: phone ? W : 500, h: y + 6 }], hit = (p, q) => p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;
  const px = phone ? 12.5 : 15;
  for (const e of [...early.entities.values()].sort((a, b) => weight(b) - weight(a)).slice(0, phone ? 9 : 18)) {
    const bs = F.birds.filter((b) => b.e === e); if (!bs.length) continue;
    const cx = bs.reduce((s, b) => s + b.x, 0) / bs.length, cy = bs.reduce((s, b) => s + b.y, 0) / bs.length;
    ctx.font = font(px, DISPLAY, "", 500); const w = ctx.measureText(e.name).width;
    for (const [ox, oy] of [[10, -8], [10, 16], [-10 - w, -8], [-10 - w, 16], [-w / 2, -18], [-w / 2, 26]]) {
      const r = { x: cx + ox - 3, y: cy + oy - px, w: w + 6, h: px + 6 };
      if (r.x < 8 || r.x + r.w > W - 8 || r.y < 8 || r.y + r.h > H - 130 || boxes.some((q) => hit(q, r))) continue;
      boxes.push(r); base(); ctx.fillStyle = ACCENT; ctx.beginPath(); ctx.arc(cx, cy, 2.2, 0, 7); ctx.fill();
      text(e.name, cx + ox, cy + oy, { px, fam: DISPLAY, wt: 500, halo: true }); break;
    }
  }
  // the scrubber: chapter 1 to the bookmark, and no further
  const sx0 = phone ? 24 : 72, sx1 = W - sx0, sy = H - (phone ? 96 : 92), S = chapterMap(view).spans, first = S[0].a;
  const X = (c) => sx0 + (sx1 - sx0) * ((c - first) / Math.max(1, pos - first)), o = { px: phone ? 11.5 : 13, style: "italic", alpha: 0.8 };
  base(); ctx.strokeStyle = INK;
  S.forEach((s, k) => {
    ctx.globalAlpha = 0.9; ctx.lineWidth = 1.6; ctx.setLineDash([]); ctx.beginPath(); ctx.moveTo(X(s.a), sy); ctx.lineTo(X(s.b), sy); ctx.stroke();
    if (k + 1 < S.length) { ctx.globalAlpha = 0.4; ctx.lineWidth = 1; ctx.setLineDash([2, 5]); ctx.beginPath(); ctx.moveTo(X(s.b), sy); ctx.lineTo(X(S[k + 1].a), sy); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
      text(`chapters ${s.b + 1}–${S[k + 1].a - 1}: not in the wiki yet`, (X(s.b) + X(S[k + 1].a)) / 2, sy - 12, { ...o, align: "center" }); base(); ctx.strokeStyle = INK; }
  });
  ctx.globalAlpha = 1; ctx.setLineDash([]);
  text(`${first}`, sx0, sy + 22, o); text(`${pos}, your bookmark`, sx1, sy + 22, { ...o, align: "right" });
  base(); ctx.fillStyle = INK; ctx.fillRect(sx1 - 1, sy - 8, 2, 16);
  ctx.fillStyle = ACCENT; ctx.beginPath(); ctx.arc(X(early.pos), sy, 8, 0, 7); ctx.fill();
  text(`${early.pos}`, X(early.pos), sy - 16, { px: phone ? 16 : 19, fam: DISPLAY, wt: 500, color: ACCENT, align: "center" });
}

// ---------- run ----------
function draw() {
  W = innerWidth; H = innerHeight; dpr = Math.min(2, devicePixelRatio || 1); phone = W < 700;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  [frameCall, frameLanded, frameBack, frameEarlier][frame - 1]();
}
async function main() {
  const wiki = new Wiki("../../data");
  manifest = await wiki.open(sid);
  pos = position.get(sid);
  if (pos == null) {
    const m = document.getElementById("msg"); m.hidden = false; m.textContent = "No bookmark yet: set your chapter in the plain wiki first.";
    document.documentElement.dataset.cwReady = "1"; return;
  }
  view = await wiki.at(pos);
  early = frame === 4 || !qs.has("frame") ? await wiki.viewOf(sid, Math.min(12, pos)) : null;
  await Promise.all([`400 20px ${SERIF}`, `italic 400 20px ${SERIF}`, `400 40px ${DISPLAY}`, `500 40px ${DISPLAY}`, `italic 400 40px ${DISPLAY}`].map((f) => document.fonts.load(f).catch(() => null)));
  draw();
  if (!qs.has("frame")) {
    addEventListener("keydown", (ev) => { const n = Number(ev.key); if (n >= 1 && n <= 4) { frame = n; draw(); } });
    addEventListener("resize", draw);
  }
  requestAnimationFrame(() => { document.documentElement.dataset.cwReady = "1"; });
}
main();
