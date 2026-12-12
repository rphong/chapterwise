// Generated wood type: one skeleton for capitals, cut to any width with the stems kept at their true weight.
// A real type case has a few fixed widths; this one has every width, so each line can be cut to fill the
// measure exactly without stretching a letter. Two cuts from the same skeleton: "gothic" (no serifs) and
// "antique" (slab serifs). Units: cap height 1, x to the right, y up from the baseline.
//
// p = { V: stem weight, T: horizontal weight, c: counter width, style, ov: overshoot }
// The width of every letter is linear in c, so a line is fitted by solving one linear equation.

const PI = Math.PI;
let GEOM = true; // false while only widths are wanted: outlines are skipped
const NONE = [];
const sp = (v, m) => Math.sign(v) * Math.abs(v) ** (2 / m);

// A "round" is a capsule whose ends are superellipse caps: long straight sides when condensed,
// a full superellipse when wide. R = { cx, cy, a, b, ry, m }.
function capPt(R, t, upper) {
  const yc = upper ? R.cy + (R.b - R.ry) : R.cy - (R.b - R.ry);
  return [R.cx + R.a * sp(Math.cos(t), R.m), yc + R.ry * sp(Math.sin(t), R.m)];
}
function arcPts(R, t0, t1, n) {
  if (!GEOM) return NONE;
  const cuts = [t0];
  for (let k = Math.ceil(t0 / PI + 1e-9); k * PI < t1 - 1e-9; k++) cuts.push(k * PI);
  cuts.push(t1);
  const pts = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i], b = cuts[i + 1];
    const upper = Math.sin((a + b) / 2) >= 0;
    const steps = Math.max(3, Math.ceil((n * (b - a)) / PI));
    for (let j = 0; j <= steps; j++) pts.push(capPt(R, a + ((b - a) * j) / steps, upper));
  }
  return pts;
}
function band(R, Ri, t0, t1, n = 36) {
  return arcPts(R, t0, t1, n).concat(arcPts(Ri, t0, t1, n).reverse());
}
const rect = (x0, y0, x1, y1) => (GEOM ? [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] : NONE);

// Keep the part of a polygon on one side of an axis-aligned line (Sutherland-Hodgman, one plane).
function clip(poly, axis, v, keepAbove) {
  if (!GEOM) return NONE;
  const inside = (q) => (keepAbove ? q[axis] >= v : q[axis] <= v);
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const ia = inside(a), ib = inside(b);
    if (ia) out.push(a);
    if (ia !== ib) {
      const t = (v - a[axis]) / (b[axis] - a[axis]);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

// A straight stroke with horizontal ends, given its centre line and its perpendicular thickness.
function diag(x0, y0, x1, y1, t) {
  const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
  const h = t / Math.max(0.2, Math.sin(Math.atan2(dy, dx)));
  return [[x0 - h / 2, y0], [x0 + h / 2, y0], [x1 + h / 2, y1], [x1 - h / 2, y1]];
}
// A stroke of thickness t along a centre line, extended past both ends so a clip can cut it to shape.
function bar(x0, y0, x1, y1, t, ext = 0.4, ext0 = ext) {
  const L = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / L, uy = (y1 - y0) / L;
  const nx = -uy * t / 2, ny = ux * t / 2;
  const ax = x0 - ux * ext0, ay = y0 - uy * ext0, bx = x1 + ux * ext, by = y1 + uy * ext;
  return [[ax + nx, ay + ny], [bx + nx, by + ny], [bx - nx, by - ny], [ax - nx, ay - ny]];
}
const cut4 = (q, x0, x1, y0, y1) => clip(clip(clip(clip(q, 0, x0, true), 0, x1, false), 1, y0, true), 1, y1, false);
// Horizontal width of a stroke of thickness t running dx across and dy up.
const hw = (t, dx, dy) => t / Math.max(0.2, Math.sin(Math.atan2(Math.abs(dy), Math.abs(dx))));

function round(W, p, cy = 0.5, b = 0.5 + p.ov, cx = W / 2, a = W / 2) {
  return { cx, cy, a, b, ry: Math.min(b, p.rho * a), m: p.m };
}
function inner(R, v, t) {
  return { ...R, a: Math.max(0.004, R.a - v), b: R.b - t, ry: Math.max(0.01, R.ry - t) };
}

// Per letter: body width as stems + counters, and its drawing.
// lt/rt: side shapes for spacing (S straight, R round, D diagonal, O open arm).
// ft: slab-serif feet [x0, x1, y(0|1), extendLeft, extendRight]; bk: beak serifs as rectangles.
function letter(ch, p) {
  const { V, T, c } = p;
  const s = p.s, S = p.S;
  const g = { polys: [], ft: [], bk: [], lt: "S", rt: "S", w: 0 };
  const P = (q) => g.polys.push(q);
  const stemFeet = (x0, x1, top = [1, 1], bot = [1, 1]) => {
    if (top) g.ft.push([x0, x1, 1, top[0], top[1]]);
    if (bot) g.ft.push([x0, x1, 0, bot[0], bot[1]]);
  };
  let W;
  switch (ch) {
    case "H": {
      W = 2 * V + c;
      P(rect(0, 0, V, 1)); P(rect(W - V, 0, W, 1)); P(rect(V * 0.5, 0.52 - T / 2, W - V * 0.5, 0.52 + T / 2));
      stemFeet(0, V); stemFeet(W - V, W);
      break;
    }
    case "I": {
      W = V;
      P(rect(0, 0, V, 1)); stemFeet(0, V);
      break;
    }
    case "E": case "F": case "L": {
      W = ch === "E" ? 1.55 * V + 0.8 * c : ch === "F" ? 1.5 * V + 0.76 * c : 1.42 * V + 0.74 * c;
      P(rect(0, 0, V, 1));
      if (ch !== "L") P(rect(V * 0.5, 1 - T, W, 1));
      const mw = W - 0.07 * c - 0.04 * V;
      if (ch === "E") P(rect(V * 0.5, 0.52 - T / 2, mw, 0.52 + T / 2));
      if (ch === "F") P(rect(V * 0.5, 0.49 - T / 2, mw, 0.49 + T / 2));
      if (ch !== "F") P(rect(V * 0.5, 0, W, T));
      stemFeet(0, V, ch === "L" ? [1, 1] : [1, 0], ch === "F" ? [1, 1] : [1, 0]);
      if (ch !== "L") g.bk.push([W - T * 0.95, 1 - T - s * 1.15, W, 1]);
      if (ch !== "F") g.bk.push([W - T * 0.95, 0, W, T + s * 1.15]);
      if (ch === "E") g.bk.push([mw - T * 0.8, 0.52 - T / 2 - s * 0.55, mw, 0.52 + T / 2 + s * 0.55]);
      if (ch === "F") g.bk.push([mw - T * 0.8, 0.49 - T / 2 - s * 0.55, mw, 0.49 + T / 2 + s * 0.55]);
      g.rt = "O";
      break;
    }
    case "T": {
      W = 1.9 * V + 0.92 * c;
      P(rect(0, 1 - T, W, 1)); P(rect(W / 2 - V / 2, 0, W / 2 + V / 2, 1 - T / 2));
      g.ft.push([W / 2 - V / 2, W / 2 + V / 2, 0, 1, 1]);
      g.bk.push([0, 1 - T - s * 1.15, T * 0.95, 1], [W - T * 0.95, 1 - T - s * 1.15, W, 1]);
      g.lt = g.rt = "O";
      break;
    }
    case "O": case "Q": {
      W = 2 * V + 1.06 * c;
      const R = round(W, p), Ri = inner(R, V, T);
      P(band(R, Ri, -PI / 2, PI / 2)); P(band(R, Ri, PI / 2, (3 * PI) / 2));
      if (ch === "Q") {
        const t = 0.9 * V;
        P(diag(W / 2 + 0.08 * c, 0.3, W - hw(t, 0.3, 0.4) / 2 + 0.02, -0.1, t));
      }
      g.lt = g.rt = "R";
      break;
    }
    case "C": case "G": {
      W = 2 * V + (ch === "C" ? 0.98 : 1.04) * c;
      const R = round(W, p), Ri = inner(R, V, T);
      const capTop = R.cy + (R.b - R.ry);
      const yHi = Math.max(0.5 + 0.17, capTop - 0.04), yLo = 1 - yHi;
      const right = band(R, Ri, -PI / 2, PI / 2);
      P(band(R, Ri, PI / 2, (3 * PI) / 2));
      P(clip(right, 1, yHi, true));
      if (ch === "C") {
        P(clip(right, 1, yLo, false));
        g.bk.push([W - V * 0.85, yLo - 0.005, W, yLo + s * 1.2]);
      } else {
        const yBar = 0.48;
        P(clip(right, 1, yBar, false));
        P(rect(W * 0.5, yBar - T, W, yBar));
      }
      g.bk.push([W - V * 0.85, yHi - s * 1.2, W, yHi + 0.005]);
      g.lt = "R"; g.rt = ch === "C" ? "O" : "R";
      break;
    }
    case "D": {
      W = 2 * V + 1.0 * c;
      const R = round(W, p, 0.5, 0.5), Ri = inner(R, V, T);
      P(rect(0, 0, V, 1)); P(rect(V * 0.5, 1 - T, W / 2 + 0.002, 1)); P(rect(V * 0.5, 0, W / 2 + 0.002, T));
      P(band(R, Ri, -PI / 2, PI / 2));
      stemFeet(0, V, [1, 0], [1, 0]);
      g.rt = "R";
      break;
    }
    case "P": case "R": {
      W = ch === "P" ? 1.9 * V + 0.88 * c : 1.95 * V + 0.94 * c;
      const yP = ch === "P" ? 0.4 : 0.43;
      const Wb = ch === "R" ? W - 0.05 * c : W;
      const b = (1 - yP) / 2;
      const R = round(Wb, p, (1 + yP) / 2, b), Ri = inner(R, V, T);
      P(rect(0, 0, V, 1)); P(rect(V * 0.5, 1 - T, Wb / 2 + 0.002, 1)); P(rect(V * 0.5, yP, Wb / 2 + 0.002, yP + T));
      P(band(R, Ri, -PI / 2, PI / 2));
      stemFeet(0, V, [1, 0], [1, 1]);
      if (ch === "R") {
        const t = 0.95 * V;
        const h = hw(t, W - Wb / 2, yP);
        P(cut4(bar(Wb / 2 - 0.02 * c, yP + T * 0.5, W - h / 2, 0, t), V * 0.5, W, 0, yP + T));
        g.ft.push([W - h, W, 0, 1, 1]);
        g.rt = "D";
      } else g.rt = "R";
      break;
    }
    case "B": {
      W = 1.95 * V + 0.9 * c;
      const yM = 0.53;
      const Wu = W - 0.06 * c - 0.03 * V;
      const Ru = round(Wu, p, (1 + yM - T / 2) / 2, (1 - (yM - T / 2)) / 2), Riu = inner(Ru, V, T);
      const Rl = round(W, p, (yM + T / 2) / 2, (yM + T / 2) / 2), Ril = inner(Rl, V, T);
      P(rect(0, 0, V, 1));
      P(rect(V * 0.5, 1 - T, Wu / 2 + 0.002, 1));
      P(rect(V * 0.5, yM - T / 2, W / 2 + 0.002, yM + T / 2));
      P(rect(V * 0.5, 0, W / 2 + 0.002, T));
      P(band(Ru, Riu, -PI / 2, PI / 2)); P(band(Rl, Ril, -PI / 2, PI / 2));
      stemFeet(0, V, [1, 0], [1, 0]);
      g.rt = "R";
      break;
    }
    case "S": {
      W = 1.9 * V + 0.94 * c;
      const yS = 0.52, ov = p.ov;
      const au = W / 2 - 0.025 * c;
      const Ru = round(W, p, (1 + ov + yS - T / 2) / 2, (1 + ov - (yS - T / 2)) / 2, W / 2, au), Riu = inner(Ru, V, T);
      const Rl = round(W, p, (yS + T / 2 - ov) / 2, (yS + T / 2 + ov) / 2), Ril = inner(Rl, V, T);
      const capTopU = Ru.cy + (Ru.b - Ru.ry);
      const yT1 = Math.max(Ru.cy + 0.03, capTopU - 0.035);
      const capBotL = Rl.cy - (Rl.b - Rl.ry);
      const yT2 = Math.min(Rl.cy - 0.03, capBotL + 0.035);
      P(band(Ru, Riu, PI / 2, (3 * PI) / 2));
      P(clip(band(Ru, Riu, -PI / 2, PI / 2), 1, yT1, true));
      P(band(Rl, Ril, -PI / 2, PI / 2));
      P(clip(band(Rl, Ril, PI / 2, (3 * PI) / 2), 1, yT2, false));
      g.bk.push([W / 2 + au - V * 0.85, yT1 - s * 1.2, W / 2 + au, yT1 + 0.005]);
      g.bk.push([0, yT2 - 0.005, V * 0.85, yT2 + s * 1.2]);
      g.lt = g.rt = "R";
      break;
    }
    case "U": case "J": {
      W = ch === "U" ? 2 * V + 0.98 * c : 1.5 * V + 0.74 * c;
      const R = round(W, p), Ri = inner(R, V, T);
      const ycb = R.cy - (R.b - R.ry);
      P(rect(W - V, ycb - 0.003, W, 1));
      if (ch === "U") {
        P(rect(0, ycb - 0.003, V, 1));
        P(band(R, Ri, PI, 2 * PI));
        stemFeet(0, V, [1, 1], null); stemFeet(W - V, W, [1, 1], null);
      } else {
        const yTJ = Math.min(ycb + 0.05, 0.36);
        P(band(R, Ri, (3 * PI) / 2, 2 * PI));
        P(clip(band(R, Ri, PI / 2, (3 * PI) / 2), 1, yTJ, false));
        g.ft.push([W - V, W, 1, 1, 1]);
        g.bk.push([0, yTJ - 0.005, V * 0.85, yTJ + s * 1.15]);
        g.lt = "O";
      }
      break;
    }
    case "A": case "V": {
      W = 1.9 * V + 1.12 * c;
      const t = 0.95 * V, aw = Math.max(0.02, V * 0.5);
      const ex = W / 2 - aw / 2;
      const h = hw(t, ex, 1);
      const up = ch === "A";
      const y0 = up ? 0 : 1, y1 = up ? 1 : 0;
      P(clip([[0, y0], [h, y0], [ex + h, y1], [ex, y1]], 0, W / 2, false));
      P(clip([[W - h, y0], [W, y0], [W - ex, y1], [W - ex - h, y1]], 0, W / 2, true));
      if (up) {
        const yA = 0.24, xl = ex * yA;
        P(rect(xl + h * 0.5, yA, W - xl - h * 0.5, yA + T));
      }
      g.ft.push([0, h, y0, 1, 1], [W - h, W, y0, 1, 1]);
      g.lt = g.rt = "D";
      break;
    }
    case "W": {
      W = 3.1 * V + 1.85 * c;
      const t = 0.8 * V, aw = Math.max(0.02, V * 0.45);
      const b1 = W * 0.26, b2 = W - b1;
      const h1 = hw(t, b1, 1), h2 = hw(t, W / 2 - b1, 1);
      P(clip([[0, 1], [h1, 1], [b1 - aw / 2 + h1, 0], [b1 - aw / 2, 0]], 0, b1, false));
      P(clip(clip([[W / 2 + aw / 2 - h2, 1], [W / 2 + aw / 2, 1], [b1 + aw / 2, 0], [b1 + aw / 2 - h2, 0]], 0, b1, true), 0, W / 2, false));
      P(clip(clip([[W / 2 - aw / 2, 1], [W / 2 - aw / 2 + h2, 1], [b2 - aw / 2 + h2, 0], [b2 - aw / 2, 0]], 0, W / 2, true), 0, b2, false));
      P(clip([[W - h1, 1], [W, 1], [b2 + aw / 2, 0], [b2 + aw / 2 - h1, 0]], 0, b2, true));
      g.ft.push([0, h1, 1, 1, 1], [W - h1, W, 1, 1, 1]);
      g.lt = g.rt = "D";
      break;
    }
    case "X": {
      W = 1.85 * V + 1.0 * c;
      const t = 0.95 * V, h = hw(t, W, 1);
      P([[0, 0], [h, 0], [W, 1], [W - h, 1]]);
      P([[W - h, 0], [W, 0], [h, 1], [0, 1]]);
      g.ft.push([0, h, 0, 1, 1], [W - h, W, 0, 1, 1], [0, h, 1, 1, 1], [W - h, W, 1, 1, 1]);
      g.lt = g.rt = "D";
      break;
    }
    case "Y": {
      W = 1.9 * V + 1.04 * c;
      const t = 0.92 * V, yJ = 0.44;
      const h = hw(t, W / 2, 1 - yJ);
      P(clip(diag(h / 2, 1, W / 2, yJ - 0.06, t), 0, W / 2, false)); P(clip(diag(W - h / 2, 1, W / 2, yJ - 0.06, t), 0, W / 2, true));
      P(rect(W / 2 - V / 2, 0, W / 2 + V / 2, yJ));
      g.ft.push([W / 2 - V / 2, W / 2 + V / 2, 0, 1, 1], [0, h, 1, 1, 1], [W - h, W, 1, 1, 1]);
      g.lt = g.rt = "D";
      break;
    }
    case "K": {
      W = 1.9 * V + 0.98 * c;
      P(rect(0, 0, V, 1));
      const ta = 0.9 * V, tl = 1.0 * V;
      const ha = hw(ta, W - V, 0.7), hl = hw(tl, W - V, 0.55);
      const yK = 0.3, ax1 = W - ha / 2;
      P(cut4(bar(V * 0.5, yK, ax1, 1, ta), V * 0.5, W, 0, 1));
      const lx = V * 0.5 + 0.3 * (ax1 - V * 0.5), ly = yK + 0.3 * (1 - yK);
      P(cut4(bar(lx, ly, W - hl / 2, 0, tl, 0.4, 0.02), V * 0.5, W, 0, 1));
      stemFeet(0, V);
      g.ft.push([W - ha, W, 1, 1, 1], [W - hl, W, 0, 1, 1]);
      g.rt = "D";
      break;
    }
    case "M": {
      W = 2.6 * V + 1.62 * c;
      const Vs = 0.92 * V, t = 0.8 * V;
      P(rect(0, 0, Vs, 1)); P(rect(W - Vs, 0, W, 1));
      const h = hw(t, W / 2, 1);
      P(clip([[Vs * 0.3, 1], [Vs * 0.3 + h, 1], [W / 2 + h / 2, 0], [W / 2 - h / 2, 0]], 0, W / 2, false));
      P(clip([[W - Vs * 0.3 - h, 1], [W - Vs * 0.3, 1], [W / 2 + h / 2, 0], [W / 2 - h / 2, 0]], 0, W / 2, true));
      stemFeet(0, Vs); stemFeet(W - Vs, W);
      break;
    }
    case "N": {
      W = 1.85 * V + 1.0 * c;
      const Vs = 0.85 * V, t = 1.0 * V;
      P(rect(0, 0, Vs, 1)); P(rect(W - Vs, 0, W, 1));
      const h = hw(t, W, 1);
      P([[0, 1], [h, 1], [W, 0], [W - h, 0]]);
      stemFeet(0, Vs, [1, 0], [1, 1]); stemFeet(W - Vs, W, [1, 1], [0, 1]);
      break;
    }
    case "Z": {
      W = 1.7 * V + 0.88 * c;
      const t = V;
      P(rect(0, 1 - T, W, 1)); P(rect(0, 0, W, T));
      const h = hw(t, W, 1 - T);
      P([[W - h, 1 - T * 0.5], [W, 1 - T * 0.5], [h, T * 0.5], [0, T * 0.5]]);
      g.bk.push([0, 1 - T - s * 1.15, T * 0.95, 1], [W - T * 0.95, 0, W, T + s * 1.15]);
      g.lt = g.rt = "O";
      break;
    }
    default:
      return null;
  }
  g.w = W;
  return g;
}

// Marks the wood case lacks are borrowed from metal type, at the cap height: their widths.
export const BORROWED = { ".": 0.3, "'": 0.24, "-": 0.44, ",": 0.3, "&": 0.8 };

// The cut's parameters for a weight (stem as a share of cap height) and a style.
export function cut(V, c, style = "gothic") {
  const T = style === "antique" ? 0.84 * V : 0.8 * V;
  const w = 2 * V + c; // H width, the face's proportion
  const rho = 1.18;
  const m = 2.15 + Math.max(0, Math.min(0.5, (0.65 - w) * 1.2));
  const s = style === "antique" ? 0.16 * V + 0.018 + 0.04 * Math.min(1, c) : 0;
  const S = style === "antique" ? 0.62 * T + 0.012 : 0;
  return { V, T, c, style, ov: 0.012, rho, m, s, S };
}

const SIDE = { S: 1.0, R: 0.72, D: 0.18, O: 0.3 };
function unit(p) {
  return 0.012 + 0.15 * p.V + 0.2 * p.c;
}
function sideBearing(type, p) {
  const serif = p.style === "antique" && (type === "S" || type === "D") ? p.s * 0.9 : 0;
  return unit(p) * SIDE[type] + serif;
}
export function wordSpace(p) {
  return 0.04 + 0.55 * p.V + 0.42 * p.c + (p.style === "antique" ? p.s : 0);
}

// Lay out a string of capitals at cap height 1: [{ch, x, g}] and the total width (no tracking).
export function setLine(text, p, tracking = 0, geom = false) {
  GEOM = geom;
  const out = [];
  let x = 0;
  for (const ch of text) {
    if (ch === " ") { x += wordSpace(p) + tracking; continue; }
    const g = letter(ch, p);
    if (!g) { out.push({ ch, x: x + 0.04, g: null }); x += (BORROWED[ch] ?? 0.62) + tracking; continue; }
    x += sideBearing(g.lt, p);
    out.push({ ch, x, g });
    x += g.w + sideBearing(g.rt, p) + tracking;
  }
  // The first and last letters align to the measure on their ink, not their side bearings.
  if (out.length) {
    const first = out[0], last = out[out.length - 1];
    const l = first.g ? sideBearing(first.g.lt, p) : 0;
    const r = last.g ? sideBearing(last.g.rt, p) + tracking : 0;
    for (const o of out) o.x -= l;
    x -= l + r;
  }
  GEOM = true;
  return { glyphs: out, width: x };
}

// Width of a line as a function of the counter c, for a weight: w(c) = A + B c (exactly linear).
export function widthModel(text, V, style, tracking = 0) {
  const w0 = setLine(text, cut(V, 0, style), tracking).width;
  const w1 = setLine(text, cut(V, 1, style), tracking).width;
  return { A: w0, B: w1 - w0 };
}

// Append one glyph's outline to a path, in device units: x0, base (baseline y), size (cap height).
export function tracePath(path, g, p, x0, base, size) {
  const polys = g.polys.slice();
  if (p.style === "antique") {
    for (const [a, b, y, l, r] of g.ft) {
      const xa = a - (l ? p.s : 0), xb = b + (r ? p.s : 0);
      polys.push(y === 0 ? rect(xa, -0.002, xb, p.S) : rect(xa, 1 - p.S, xb, 1.002));
    }
    for (const q of g.bk) polys.push(rect(q[0], q[1], q[2], q[3]));
  }
  for (let q of polys) {
    if (q.length < 3) continue;
    let area = 0;
    for (let i = 0; i < q.length; i++) {
      const a = q[i], b = q[(i + 1) % q.length];
      area += a[0] * b[1] - b[0] * a[1];
    }
    if (area < 0) q = q.slice().reverse();
    path.moveTo(x0 + q[0][0] * size, base - q[0][1] * size);
    for (let i = 1; i < q.length; i++) path.lineTo(x0 + q[i][0] * size, base - q[i][1] * size);
    path.closePath();
  }
}
