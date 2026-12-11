// The Weave: from a layout to ink. One sample grid shared by every line, so lines are functions of the
// chapter axis and can be drawn as ribbons whose thickness is how present the line is on the page.
import { layout, smooth } from "./layout.js";

export const C = {
  bg: "#11397a", bgDeep: "#0d2f68", ink: "#f5f1e4", cool: "#a9d2ff", accent: "#ffc531", faint: "rgba(245,241,228,0.5)",
};

// o: colW, gapW (px per written chapter, px per unwritten stretch), lane, slot, hold, thick, vertical, ox, oy
export function buildScene(prep, o) {
  const { nC, runs, lines, hero } = prep;
  const L = layout(prep, { lane: o.lane, slot: o.slot, follow: o.follow ?? 1, travel: o.travel });
  const colW = o.colW, gapW = o.gapW, h = (o.hold ?? 0.2) * colW;
  const tc = new Float32Array(nC);
  const gaps = [];
  let x = 0;
  runs.forEach((r, k) => {
    if (k) { gaps.push({ t0: x, t1: x + gapW, before: runs[k - 1].b, after: r.a }); x += gapW; }
    for (let i = r.a; i <= r.b; i++) { tc[i] = x + colW / 2; x += colW; }
  });
  const total = x;
  const runStart = new Uint8Array(nC), runEnd = new Uint8Array(nC);
  for (const r of runs) { runStart[r.a] = 1; runEnd[r.b] = 1; }
  // Samples: a flat stretch at each chapter, then an S-curve to the next. sa/sb/sf say which two columns a
  // sample lies between and how far along; sg marks the unwritten stretch.
  const st = [], sa = [], sb = [], sf = [], sg = [];
  const colStart = new Int32Array(nC);
  const push = (t, a, b, f, g) => { st.push(t); sa.push(a); sb.push(b); sf.push(f); sg.push(g); };
  for (let i = 0; i < nC; i++) {
    colStart[i] = st.length;
    push(runStart[i] ? tc[i] - colW / 2 : tc[i] - h, i, i, 0, 0);
    push(runEnd[i] ? tc[i] + colW / 2 : tc[i] + h, i, i, 0, 0);
    if (i === nC - 1) break;
    const t0 = st[st.length - 1];
    const t1 = runStart[i + 1] ? tc[i + 1] - colW / 2 : tc[i + 1] - h;
    const isGap = runEnd[i] ? 1 : 0;
    const n = Math.max(4, Math.min(56, Math.ceil((t1 - t0) / (isGap ? 4 : 2.2))));
    for (let k = 1; k < n; k++) push(t0 + ((t1 - t0) * k) / n, i, i + 1, k / n, isGap);
  }
  const nS = st.length;
  const segGap = (s) => s > 0 && (sg[s] === 1 || sg[s - 1] === 1);
  const thick = o.thick ?? 1;
  const geom = new Map();
  for (const l of lines) {
    const pos = L.pos.get(l.id);
    const th = new Float32Array(nC);
    let spoken = -1;
    for (let i = l.first; i < nC; i++) {
      if (l.state[i]) spoken = i;
      const age = i - spoken;
      th[i] = thick * (l.state[i] === 2 ? Math.min(4.4, 1.45 + 0.5 * Math.sqrt(l.own[i])) * (l === hero ? 1.35 : 1)
        : l.state[i] === 1 ? 1.0 : age === 1 ? 0.7 : age === 2 ? 0.45 : age === 3 ? 0.25 : 0);
    }
    const s0 = colStart[l.first];
    const n = nS - s0;
    const U = new Float32Array(n), TH = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      const s = s0 + k;
      const f = sf[s] ? smooth(sf[s]) : 0;
      U[k] = pos[sa[s]] + (pos[sb[s]] - pos[sa[s]]) * f;
      TH[k] = sg[s] ? 0 : th[sa[s]] + (th[sb[s]] - th[sa[s]]) * f;
    }
    geom.set(l.id, { s0, n, U, TH, th, pos });
  }
  const P = o.vertical ? (t, u) => [o.ox + u, o.oy + t] : (t, u) => [o.ox + t, o.oy + u];
  let uMin = Infinity, uMax = -Infinity;
  for (let i = 0; i < nC; i++) { uMin = Math.min(uMin, L.span[i * 2]); uMax = Math.max(uMax, L.span[i * 2 + 1]); }
  // Sample range that is on screen (zoomed frames draw a small part of the grid).
  const tLo = o.tLo ?? -Infinity, tHi = o.tHi ?? Infinity;
  let sLo = 0, sHi = nS - 1;
  while (sLo < nS - 1 && st[sLo + 1] < tLo) sLo++;
  while (sHi > 0 && st[sHi - 1] > tHi) sHi--;
  return { prep, o, L, tc, gaps, total, st, sa, sb, sf, sg, nS, colStart, segGap, geom, P, uMin, uMax, sLo, sHi, colW, gapW, h };
}

// Every line as a hairline, in one path. Flat stretches are a single segment.
export function drawHairlines(ctx, sc, lines, style, width, skip) {
  const { st, geom, P, segGap, sLo, sHi } = sc;
  ctx.beginPath();
  for (const l of lines) {
    if (skip && skip(l)) continue;
    const g = geom.get(l.id);
    const a = Math.max(g.s0, sLo), b = sHi;
    let pen = false;
    for (let s = a; s <= b; s++) {
      const k = s - g.s0;
      if (s > a && segGap(s)) { pen = false; if (!sc.sg[s]) { const p = P(st[s], g.U[k]); ctx.moveTo(p[0], p[1]); pen = true; } continue; }
      if (pen && s < b && k > 0 && g.U[k - 1] === g.U[k] && g.U[k + 1] === g.U[k] && !segGap(s + 1)) continue;
      const p = P(st[s], g.U[k]);
      if (pen) ctx.lineTo(p[0], p[1]); else { ctx.moveTo(p[0], p[1]); pen = true; }
    }
  }
  ctx.strokeStyle = style; ctx.lineWidth = width; ctx.stroke();
}

// Across a stretch the wiki has not written, a line is only known to continue: a dotted hairline.
export function drawGapBridges(ctx, sc, lines, style, width, skip) {
  const { st, geom, P, sg, sLo, sHi } = sc;
  ctx.beginPath();
  for (const l of lines) {
    if (skip && skip(l)) continue;
    const g = geom.get(l.id);
    let pen = false;
    for (let s = Math.max(g.s0 + 1, sLo); s <= sHi; s++) {
      const inGap = sg[s] === 1 || sg[s - 1] === 1;
      if (!inGap) { pen = false; continue; }
      if (!pen) { const q = P(st[s - 1], g.U[s - 1 - g.s0]); ctx.moveTo(q[0], q[1]); pen = true; }
      const p = P(st[s], g.U[s - g.s0]);
      ctx.lineTo(p[0], p[1]);
    }
  }
  ctx.save();
  ctx.setLineDash([1.1, 3.3]); ctx.strokeStyle = style; ctx.lineWidth = width; ctx.stroke();
  ctx.restore();
}

// A line's inked parts: closed outlines whose thickness follows how present the line is. Steep travel is
// drawn finer than its nominal weight, so a long way to the page reads as a fine stroke and a stay as a bold one.
export function ribbons(sc, l, scale = 1) {
  const { st, geom, P, sLo, sHi } = sc;
  const g = geom.get(l.id);
  const out = [];
  let top = [], bot = [];
  const flush = () => { if (top.length > 1) out.push(top.concat(bot.reverse())); top = []; bot = []; };
  const a = Math.max(g.s0, sLo), b = sHi;
  for (let s = a; s <= b; s++) {
    const k = s - g.s0;
    const th = g.TH[k] * scale;
    if (th < 0.06) { flush(); continue; }
    const k0 = Math.max(0, k - 1), k1 = Math.min(g.n - 1, k + 1);
    const dt = st[g.s0 + k1] - st[g.s0 + k0];
    const du = dt > 0 ? (g.U[k1] - g.U[k0]) / dt : 0;
    const half = 0.5 * th * Math.min(Math.sqrt(1 + du * du), 3.4);
    top.push(P(st[s], g.U[k] - half)); bot.push(P(st[s], g.U[k] + half));
  }
  flush();
  return out;
}

export function fillRibbons(ctx, polys, fill, halo, haloWidth = 2) {
  if (!polys.length) return;
  ctx.beginPath();
  for (const poly of polys) {
    ctx.moveTo(poly[0][0], poly[0][1]);
    for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i][0], poly[i][1]);
    ctx.closePath();
  }
  if (halo) { ctx.strokeStyle = halo; ctx.lineWidth = haloWidth; ctx.lineJoin = "round"; ctx.stroke(); }
  ctx.fillStyle = fill; ctx.fill();
}

// The centre line of a line on screen, for setting type along it. Returns x, y and cumulative length.
export function centreline(sc, l, fromCol = null) {
  const { st, geom, P, sLo, sHi, colStart } = sc;
  const g = geom.get(l.id);
  const a = Math.max(g.s0, sLo, fromCol == null ? 0 : colStart[fromCol]), b = sHi;
  const n = Math.max(0, b - a + 1);
  const X = new Float32Array(n), Y = new Float32Array(n), D = new Float32Array(n);
  for (let s = a; s <= b; s++) {
    const p = P(st[s], g.U[s - g.s0]);
    X[s - a] = p[0]; Y[s - a] = p[1];
    if (s > a) D[s - a] = D[s - a - 1] + Math.hypot(X[s - a] - X[s - a - 1], Y[s - a] - Y[s - a - 1]);
  }
  return { X, Y, D, n, a };
}

// Point and direction at a distance along a centre line.
export function along(cl, d) {
  const { X, Y, D, n } = cl;
  if (n < 2) return null;
  if (d <= 0) return { x: X[0] + d, y: Y[0], ang: 0 };
  if (d >= D[n - 1]) return { x: X[n - 1] + (d - D[n - 1]), y: Y[n - 1], ang: 0 };
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (D[m] <= d) lo = m; else hi = m; }
  const f = (d - D[lo]) / Math.max(1e-6, D[hi] - D[lo]);
  return { x: X[lo] + (X[hi] - X[lo]) * f, y: Y[lo] + (Y[hi] - Y[lo]) * f, ang: Math.atan2(Y[hi] - Y[lo], X[hi] - X[lo]) };
}

// Distance along a centre line at which it reaches screen x (lines run left to right when horizontal).
export function distanceAtX(cl, x) {
  const { X, D, n } = cl;
  if (!n || x <= X[0]) return 0;
  if (x >= X[n - 1]) return D[n - 1];
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (X[m] <= x) lo = m; else hi = m; }
  return D[lo] + ((x - X[lo]) / Math.max(1e-6, X[hi] - X[lo])) * (D[hi] - D[lo]);
}

// Set words along a centre line, each word a rigid unit turned to the line's direction where it sits.
// runs: [{ text, font, fill, atX? (do not start before this screen x) }]. lift: px above the line.
export function typeAlong(ctx, cl, runs, o = {}) {
  const lift = o.lift ?? 4, endX = o.endX ?? Infinity, halo = o.halo ?? null;
  let d = o.start ?? 0;
  let clipped = false;
  for (const run of runs) {
    if (run.atX != null) d = Math.max(d, distanceAtX(cl, run.atX));
    ctx.font = run.font;
    const space = ctx.measureText(" ").width;
    const words = String(run.text).split(/\s+/).filter(Boolean);
    for (let i = 0; i < words.length; i++) {
      const w = ctx.measureText(words[i]).width;
      const p = along(cl, d + w / 2);
      if (!p) return d;
      if (p.x + w / 2 > endX) { clipped = true; break; }
      ctx.save();
      ctx.translate(p.x, p.y); ctx.rotate(p.ang);
      ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
      if (halo) { ctx.strokeStyle = halo; ctx.lineWidth = o.haloWidth ?? 3; ctx.lineJoin = "round"; ctx.strokeText(words[i], 0, -lift); }
      ctx.fillStyle = run.fill; ctx.fillText(words[i], 0, -lift);
      ctx.restore();
      d += w + space;
    }
    if (clipped) break;
    d += run.after ?? 6;
  }
  return d;
}
