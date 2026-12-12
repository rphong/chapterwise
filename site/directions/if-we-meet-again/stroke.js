// A reader's underline: timed pen samples, and a variable-width ink outline drawn from them.
//
// A sample is [t, u, y, p]: t in ms since touch-down, u the fraction of the underlined span the pen is
// over (below 0 before the first letter, above 1 for the overshoot), y the pen's height below the
// baseline in ems of the text it was drawn under, p pressure 0..1. Storing u and ems, not pixels, lets the
// same gesture replay under any line wrap and at any size, and still look like the same hand.

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mj = (s) => { s = clamp(s); return s * s * s * (10 - 15 * s + 6 * s * s); }; // minimum-jerk profile
const smooth = (a, b, x) => { const s = clamp((x - a) / (b - a)); return s * s * (3 - 2 * s); };

// STAGED: a believable thumb underline, generated from a seeded motor model (no person drew it).
// Touch-down settle, a fast minimum-jerk sweep, a slip where the thumb skids back and down, a re-press,
// a second sweep that overshoots the last letter and flicks up as pressure lifts. Tremor and wander on top.
export function stagedSamples(seed) {
  const R = mulberry32(seed);
  const rr = (a, b) => a + (b - a) * R();
  const wander = [0, 1].map(() => ({ f: rr(1.1, 2.3), a: rr(0.03, 0.05), ph: rr(0, 6.283) }));
  const tremor = [0, 1, 2].map(() => ({ f: rr(7, 12), a: rr(0.005, 0.01), ph: rr(0, 6.283) }));
  const pwav = [0, 1].map(() => ({ f: rr(2, 5), a: rr(0.04, 0.07), ph: rr(0, 6.283) }));
  const t0 = rr(18, 28);
  const uA0 = -rr(0.008, 0.02), uA1 = rr(0.56, 0.61), TA = rr(215, 250);
  const back = rr(0.055, 0.075), TS = rr(42, 56), yS = rr(0.1, 0.14);
  const hold = rr(30, 42);
  const uS = uA1 - back - 0.004;
  const uEnd = 1 + rr(0.06, 0.09), TB = rr(255, 295);
  const T = t0 + TA + TS + hold + TB;
  const at = (t) => {
    let u, ys = 0, p, flick = 0;
    if (t < t0) {
      const s = t / t0; u = uA0 + 0.002 * s; p = 0.12 + 0.5 * smooth(0, 1, s);
    } else if (t < t0 + TA) {
      const s = (t - t0) / TA; u = uA0 + (uA1 - uA0) * mj(s); p = 0.62 + 0.18 * s;
    } else if (t < t0 + TA + TS) {
      const s = (t - t0 - TA) / TS; u = uA1 - back * Math.sin((s * Math.PI) / 2);
      ys = yS * Math.sin((s * Math.PI) / 2); p = 0.8 - 0.45 * Math.sin(s * Math.PI) + 0.05 * s;
    } else if (t < t0 + TA + TS + hold) {
      const s = (t - t0 - TA - TS) / hold; u = uA1 - back - 0.004 * s; ys = yS; p = 0.5 + 0.45 * smooth(0, 1, s);
    } else {
      const s = clamp((t - t0 - TA - TS - hold) / TB); u = uS + (uEnd - uS) * mj(s);
      ys = yS * (1 - 0.55 * mj(s)); flick = -0.2 * Math.pow(smooth(0.68, 1, s), 1.6);
      p = 0.95 * (1 - 0.92 * smooth(0.62, 1, s));
    }
    let y = ys + flick - 0.06 * u + 0.035 * Math.sin(Math.PI * clamp(u));
    for (const w of wander) y += w.a * Math.sin(6.283 * w.f * t / 1000 + w.ph);
    for (const w of tremor) y += w.a * Math.sin(6.283 * w.f * t / 1000 + w.ph);
    for (const w of pwav) p += w.a * Math.sin(6.283 * w.f * t / 1000 + w.ph);
    return [u, y, clamp(p, 0.04, 1)];
  };
  const out = [];
  let t = 0;
  while (t < T) {
    const [u, y, p] = at(t);
    out.push([Math.round(t), +u.toFixed(4), +y.toFixed(3), +p.toFixed(2)]);
    t += 8.33 + rr(-1.2, 1.2); // pointer events at about 120 Hz, never perfectly regular
  }
  const [u, y] = at(T);
  out.push([Math.round(T), +u.toFixed(4), +y.toFixed(3), 0.04]);
  return out;
}

// Samples up to time tCut, the last one interpolated, so a frame can freeze the gesture mid-air.
export function cutAt(samples, tCut) {
  if (tCut == null) return samples;
  const out = [];
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (s[0] <= tCut) { out.push(s); continue; }
    const a = samples[i - 1];
    if (a) {
      const k = (tCut - a[0]) / (s[0] - a[0]);
      out.push([tCut, a[1] + (s[1] - a[1]) * k, a[2] + (s[2] - a[2]) * k, a[3] + (s[3] - a[3]) * k]);
    }
    break;
  }
  return out;
}

// The time just after the slip, when the thumb has swept back past the place it skidded.
export function afterSlip(samples) {
  let maxU = -1, slipU = null;
  for (const s of samples) {
    if (slipU == null && s[1] < maxU - 0.01) slipU = maxU;
    if (slipU != null && s[1] > slipU + 0.12) return s[0];
    maxU = Math.max(maxU, s[1]);
  }
  return samples[samples.length - 1][0];
}

// Place samples on lines of text. runs: [{left, right, base}] in px, one per line, in reading order.
// em: px per em for the wobble and the nib. tail: optional {x, y} where the overshoot should end.
// Returns points {x, y, p, v, line} (v = speed in px/ms).
// A thumb pivots, so each line's pass bows and climbs a little: bow and rise are in ems (render-time only).
export function placeOnRuns(samples, runs, em, tail = null, uMax = Math.max(...samples.map((s) => s[1])), { bow = 0.1, rise = 0.08 } = {}) {
  const widths = runs.map((r) => r.right - r.left);
  const total = widths.reduce((a, b) => a + b, 0);
  const cum = widths.map((_, i) => widths.slice(0, i).reduce((a, b) => a + b, 0));
  // Each line is its own pass of the thumb: a little more or less bow, climb and drop (seeded by line).
  const h = (n) => { const x = Math.sin(n * 12.9898 + 4.1) * 43758.5453; return x - Math.floor(x); };
  const arc = (f, line) => {
    const b = bow * (0.55 + 0.9 * h(line + 1)), r = rise * (-0.4 + 1.8 * h(line + 7)), o = (h(line + 13) - 0.5) * 0.1;
    return (-b * Math.sin(Math.PI * Math.min(1, Math.max(0, f))) - r * f + o) * em;
  };
  const pts = [];
  let reached = 0; // a slip can skid back, but never up onto a line already finished
  for (const [t, u, y, p] of samples) {
    let line = 0;
    if (u <= 1) {
      while (line < runs.length - 1 && u * total > cum[line] + widths[line]) line++;
      line = Math.max(line, reached); reached = line;
      const d = Math.min(widths[line], u * total - cum[line]);
      const f = d / Math.max(1, widths[line]);
      pts.push({ t, x: runs[line].left + d, y: runs[line].base + y * em + arc(f, line), p, line });
    } else {
      const last = runs[runs.length - 1];
      line = runs.length - 1;
      const w = Math.max(1, widths[line]);
      if (tail) {
        const k = (u - 1) / Math.max(1e-6, uMax - 1);
        pts.push({ t, x: last.right + k * (tail.x - last.right), y: last.base + arc(1, line) + k * (tail.y - last.base - arc(1, line)) + y * em, p, line });
      } else {
        const x = last.right + (u - 1) * total;
        pts.push({ t, x, y: last.base + y * em + arc((x - last.left) / w, line), p, line });
      }
    }
  }
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    pts[i].v = Math.hypot(b.x - a.x, b.y - a.y) / Math.max(1, b.t - a.t);
  }
  return pts;
}

// Split where the pen reverses (the slip) or changes line, so overlapping ink can darken where it crosses.
function runsOf(pts) {
  const out = [];
  let cur = [pts[0]], dir = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    if (b.line !== a.line) { out.push(cur); cur = [b]; dir = 0; continue; }
    const dx = b.x - a.x;
    const d = Math.abs(dx) < 0.6 ? dir : Math.sign(dx);
    if (dir && d && d !== dir) { out.push(cur); cur = [a, b]; dir = d; continue; }
    if (d) dir = d;
    cur.push(b);
  }
  out.push(cur);
  return out.filter((r) => r.length > 1);
}

// Catmull-Rom through the samples, dense enough that the outline never shows a facet.
function densify(run, step = 2) {
  const out = [];
  for (let i = 0; i < run.length - 1; i++) {
    const p0 = run[Math.max(0, i - 1)], p1 = run[i], p2 = run[i + 1], p3 = run[Math.min(run.length - 1, i + 2)];
    const n = Math.max(1, Math.ceil(Math.hypot(p2.x - p1.x, p2.y - p1.y) / step));
    for (let k = 0; k < n; k++) {
      const s = k / n, s2 = s * s, s3 = s2 * s;
      const cr = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * s + (2 * a - 5 * b + 4 * c - d) * s2 + (-a + 3 * b - 3 * c + d) * s3);
      out.push({
        x: cr(p0.x, p1.x, p2.x, p3.x), y: cr(p0.y, p1.y, p2.y, p3.y),
        p: p1.p + (p2.p - p1.p) * s, v: p1.v + (p2.v - p1.v) * s,
      });
    }
  }
  const l = run[run.length - 1];
  out.push({ x: l.x, y: l.y, p: l.p, v: l.v });
  return out;
}

// One filled outline per run: left edge forward, round cap, right edge back, round cap.
function outline(pts, nib) {
  const n = pts.length;
  const w = pts.map((q) => nib * (0.18 + 0.95 * q.p) * (1 - 0.42 * clamp(q.v / 4)));
  for (let k = 0; k < 2; k++) for (let i = 1; i < n - 1; i++) w[i] = (w[i - 1] + 2 * w[i] + w[i + 1]) / 4;
  const L = [], Rt = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 2)], b = pts[Math.min(n - 1, i + 2)];
    let tx = b.x - a.x, ty = b.y - a.y;
    const len = Math.hypot(tx, ty) || 1; tx /= len; ty /= len;
    const h = w[i] / 2;
    L.push([pts[i].x - ty * h, pts[i].y + tx * h]);
    Rt.push([pts[i].x + ty * h, pts[i].y - tx * h]);
  }
  const cap = (c, from, rad, steps = 8) => {
    const out = [];
    for (let k = 1; k < steps; k++) {
      const ang = from - (Math.PI * k) / steps; // sweep round the far side of the nib
      out.push([c.x + Math.cos(ang) * rad, c.y + Math.sin(ang) * rad]);
    }
    return out;
  };
  const ang = (p, q) => Math.atan2(q[1] - p.y, q[0] - p.x);
  const end = pts[n - 1], start = pts[0];
  const endCap = cap(end, ang(end, L[n - 1]), w[n - 1] / 2);
  const startCap = cap(start, ang(start, Rt[0]), w[0] / 2);
  const ring = [...L, ...endCap, ...Rt.slice().reverse(), ...startCap];
  return `M${ring.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join("L")}Z`;
}

// SVG markup for a stroke: one <path> per run, multiplied so a doubled-back pass reads darker.
export function strokeMarkup(pts, nib, cls = "ink") {
  if (pts.length < 2) return "";
  return runsOf(pts).map((r) => `<path class="${cls}" d="${outline(densify(r), nib)}"/>`).join("");
}

// The defs every stroke uses: a felt-tip edge (slight displacement) and the ink colour.
// Streaks run along the stroke (fast passes leave drier ink), and the edge is slightly ragged.
export const INK_DEFS = `<defs><filter id="felt" x="-5%" y="-40%" width="110%" height="180%">
<feTurbulence type="fractalNoise" baseFrequency="0.006 0.22" numOctaves="2" seed="3" result="s"/>
<feColorMatrix in="s" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -2.2 0 0 0 2.15" result="a"/>
<feComposite in="SourceGraphic" in2="a" operator="in" result="ink"/>
<feTurbulence type="fractalNoise" baseFrequency="0.5" numOctaves="2" seed="7" result="n"/>
<feDisplacementMap in="ink" in2="n" scale="2.4" xChannelSelector="R" yChannelSelector="G"/>
</filter></defs>`;

// Line boxes of a DOM Range, merged per visual line, relative to an origin element.
export function lineRuns(range, origin, drop = 0.08) {
  const o = origin.getBoundingClientRect();
  const rects = [...range.getClientRects()].filter((r) => r.width > 0.5);
  const lines = [];
  for (const r of rects) {
    const l = lines.find((x) => Math.abs(x.top - r.top) < r.height * 0.5);
    if (l) { l.left = Math.min(l.left, r.left); l.right = Math.max(l.right, r.right); l.bottom = Math.max(l.bottom, r.bottom); }
    else lines.push({ top: r.top, left: r.left, right: r.right, bottom: r.bottom, h: r.height });
  }
  lines.sort((a, b) => a.top - b.top);
  return lines.map((l) => ({ left: l.left - o.left, right: l.right - o.left, base: l.bottom - o.top - l.h * drop }));
}

// A Range over characters [start, end) of an element's text.
export function rangeOf(el, start, end) {
  const range = document.createRange();
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let pos = 0, set = false;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const len = n.nodeValue.length;
    if (!set && start <= pos + len) { range.setStart(n, start - pos); set = true; }
    if (set && end <= pos + len) { range.setEnd(n, end - pos); return range; }
    pos += len;
  }
  range.setEndAfter(el.lastChild);
  return range;
}
