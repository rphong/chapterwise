// Engraving: SVG strings for staves, clefs, notes, grooves and pencil, drawn by hand in code (no music font).
// Every mark is computed from the model; nothing about the story is written here.
import { staffPos } from "./compose.js";

export const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export const f1 = (n) => Math.round(n * 10) / 10;
export const BLUE = "#1f4fd1";
export const INK = "#1c1a16";
export const SOFT = "#5f5849";
export const DEFS = `<defs>
<filter id="pencil" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7"/><feDisplacementMap in="SourceGraphic" scale="1.6"/></filter>
<filter id="pencilU" filterUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7"/><feDisplacementMap in="SourceGraphic" scale="1.6"/></filter>
<radialGradient id="pit" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#e9e0cc"/><stop offset=".55" stop-color="#f6f1e5"/><stop offset="1" stop-color="#fffdf7"/></radialGradient>
</defs>`;

export const line = (o, x1, y1, x2, y2, w = 0.7, c = INK, extra = "") => o.push(`<line x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}" stroke="${c}" stroke-width="${w}"${extra}/>`);
export const txt = (o, x, y, t, a = "") => o.push(`<text x="${f1(x)}" y="${f1(y)}" ${a}>${t}</text>`);

// Clefs. G and F with five lines; the register a staff is written in comes with its clef (8 above or below).
export function clef(o, c, x, yb, s, oct = 0, color = INK) {
  const P = (a, b) => `${f1(x + a * s)},${f1(yb + b * s)}`;
  if (c === "G") {
    o.push(`<path d="M${P(1.5, -1.3)} C${P(0.9, -1.6)} ${P(0.5, -0.7)} ${P(1.2, -0.4)} C${P(2.2, 0)} ${P(2.5, -1.7)} ${P(1.4, -2.05)} C${P(0.1, -2.45)} ${P(-0.3, -0.5)} ${P(0.6, 0.25)} C${P(1.5, 0.95)} ${P(2.7, 0.4)} ${P(2.55, -0.9)} C${P(2.4, -2.3)} ${P(0.95, -3.4)} ${P(1.0, -4.9)} C${P(1.0, -5.9)} ${P(1.75, -6.3)} ${P(1.85, -5.6)} C${P(1.95, -4.7)} ${P(1.05, -4.3)} ${P(1.15, -3.0)} L${P(1.65, 1.8)} C${P(1.75, 2.6)} ${P(0.7, 2.8)} ${P(0.55, 2.15)}" fill="none" stroke="${color}" stroke-width="${f1(Math.max(0.6, s * 0.24))}" stroke-linecap="round"/>`);
    o.push(`<circle cx="${f1(x + 0.62 * s)}" cy="${f1(yb + 2.05 * s)}" r="${f1(s * 0.32)}" fill="${color}"/>`);
  } else {
    o.push(`<circle cx="${f1(x + 0.45 * s)}" cy="${f1(yb - 3 * s)}" r="${f1(s * 0.42)}" fill="${color}"/>`);
    o.push(`<path d="M${P(0.3, -3.2)} C${P(0.5, -4.3)} ${P(2.5, -4.4)} ${P(2.55, -2.8)} C${P(2.6, -1.2)} ${P(1.3, -0.2)} ${P(0.1, 0.5)}" fill="none" stroke="${color}" stroke-width="${f1(Math.max(0.7, s * 0.3))}" stroke-linecap="round"/>`);
    o.push(`<circle cx="${f1(x + 3.15 * s)}" cy="${f1(yb - 3.5 * s)}" r="${f1(s * 0.22)}" fill="${color}"/><circle cx="${f1(x + 3.15 * s)}" cy="${f1(yb - 2.5 * s)}" r="${f1(s * 0.22)}" fill="${color}"/>`);
  }
  if (oct) txt(o, x + 1.2 * s, oct > 0 ? yb - 7.1 * s : yb + 3.6 * s, "8", `text-anchor="middle" font-size="${f1(Math.max(8, s * 2.2))}" font-style="italic" fill="${color}"`);
}
// Which clef and octave a register is written in, so its notes sit on or near the staff.
export function clefOf(center) {
  if (center >= 79) return { c: "G", oct: 1 };
  if (center >= 60) return { c: "G", oct: 0 };
  if (center >= 48) return { c: "F", oct: 0 };
  return { c: "F", oct: -1 };
}
// Staff position (0 = bottom line) of a note in a given clef and octave.
export const posOf = (midi, cl) => staffPos(midi - 12 * cl.oct, cl.c);

export function head(o, x, y, s, { hollow = false, color = INK, extra = "", cue = false } = {}) {
  const rx = 0.64 * s, ry = 0.44 * s;
  if (cue) {
    // a cue: small, with a breath stroke through it
    o.push(`<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(rx * 0.66)}" ry="${f1(ry * 0.66)}" transform="rotate(-22 ${f1(x)} ${f1(y)})" fill="${color}"${extra}/>`);
    o.push(`<line x1="${f1(x - rx * 0.95)}" y1="${f1(y + ry * 0.95)}" x2="${f1(x + rx * 0.95)}" y2="${f1(y - ry * 0.95)}" stroke="${color}" stroke-width="${f1(Math.max(0.5, s * 0.1))}"${extra}/>`);
    return;
  }
  if (hollow) o.push(`<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(rx * 0.9)}" ry="${f1(ry * 0.82)}" transform="rotate(-22 ${f1(x)} ${f1(y)})" fill="none" stroke="${color}" stroke-width="${f1(Math.max(0.5, s * 0.17))}"${extra}/>`);
  else o.push(`<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(rx)}" ry="${f1(ry)}" transform="rotate(-22 ${f1(x)} ${f1(y)})" fill="${color}"${extra}/>`);
}
export function ledgers(o, x, yb, s, p, sz, color = INK) {
  for (let l = -2; l >= p; l -= 2) line(o, x - 0.95 * sz, yb - (l * s) / 2, x + 0.95 * sz, yb - (l * s) / 2, Math.max(0.5, s * 0.16), color);
  for (let l = 10; l <= p; l += 2) line(o, x - 0.95 * sz, yb - (l * s) / 2, x + 0.95 * sz, yb - (l * s) / 2, Math.max(0.5, s * 0.16), color);
}
export function staff(o, x0, x1, yb, s, w = 0.7, color = INK) {
  for (let i = 0; i < 5; i++) line(o, x0, yb - i * s, x1, yb - i * s, w, color);
}
// The impression a lifted line leaves: five pressed grooves and a pit where each notehead was.
export function groove(o, x0, x1, yb, s) {
  for (let i = 0; i < 5; i++) {
    const y = yb - i * s;
    line(o, x0, y - 0.35, x1, y - 0.35, 0.8, "rgba(70,55,30,.20)");
    line(o, x0, y + 0.45, x1, y + 0.45, 0.9, "rgba(255,253,246,.95)");
  }
}
export function pit(o, x, y, s, cue = false) {
  const k = cue ? 0.66 : 1;
  o.push(`<ellipse cx="${f1(x + 0.25)}" cy="${f1(y + 0.35)}" rx="${f1(0.66 * s * k)}" ry="${f1(0.46 * s * k)}" transform="rotate(-22 ${f1(x)} ${f1(y)})" fill="#fffdf7"/>`);
  o.push(`<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(0.62 * s * k)}" ry="${f1(0.42 * s * k)}" transform="rotate(-22 ${f1(x)} ${f1(y)})" fill="url(#pit)" stroke="rgba(70,55,30,.25)" stroke-width=".6"/>`);
}
export function pencilRing(o, x, y, r, cls = "", extra = "") {
  o.push(`<ellipse class="${cls}" cx="${f1(x)}" cy="${f1(y)}" rx="${f1(r * 1.2)}" ry="${f1(r)}" transform="rotate(-12 ${f1(x)} ${f1(y)})" fill="none" stroke="${BLUE}" stroke-width="${f1(Math.max(1.4, r * 0.15))}" filter="url(#pencil)"${extra}/>`);
}
// The reader's stop: two pencil strokes.
export function pencilStop(o, x, y1, y2, extra = "") {
  o.push(`<path d="M${f1(x - 4)},${f1(y1)} L${f1(x - 4.6)},${f1(y2)} M${f1(x + 1)},${f1(y1 + 2)} L${f1(x + 0.6)},${f1(y2 + 1)}" fill="none" stroke="${BLUE}" stroke-width="2.2" stroke-linecap="round" filter="url(#pencil)"${extra}/>`);
}
export function finalBar(o, x, y1, y2, s) {
  line(o, x - s * 0.9, y1, x - s * 0.9, y2, Math.max(0.7, s * 0.18));
  o.push(`<rect x="${f1(x - s * 0.45)}" y="${f1(y1)}" width="${f1(Math.max(1.6, s * 0.55))}" height="${f1(y2 - y1)}" fill="${INK}"/>`);
}

// A note on a staff: head, ledger lines and (for a full note) a stem. Returns the head's position.
export function note(o, x, yb, s, midi, cl, { own = true, open = false, color = INK, stem = true } = {}) {
  const p = posOf(midi, cl);
  const y = yb - (p * s) / 2;
  const sz = own ? s : s * 0.75;
  ledgers(o, x, yb, s, p, sz, color);
  head(o, x, y, sz, { hollow: own && open, color, cue: !own });
  if (stem) {
    const up = p < 4;
    const sx = up ? x + 0.58 * sz : x - 0.58 * sz;
    const len = (own ? 3.3 : 2.6) * s;
    line(o, sx, y, sx, up ? y - len : y + len, Math.max(0.6, s * 0.13), color);
  }
  return { x, y, p };
}

// Bowed staff lines (a strip of paper held at its ends): y offset at x for a bow of b px across x0..x1.
export const bowAt = (x, x0, x1, b) => { const u = (2 * (x - x0)) / (x1 - x0) - 1; return b * (1 - u * u); };
export function bowedStaff(o, x0, x1, yb, s, b, w = 1, color = INK) {
  const xm = (x0 + x1) / 2;
  for (let i = 0; i < 5; i++) {
    const y = yb - i * s;
    o.push(`<path d="M${f1(x0)},${f1(y)} Q${f1(xm)},${f1(y + 2 * b)} ${f1(x1)},${f1(y)}" fill="none" stroke="${color}" stroke-width="${w}"/>`);
  }
}

// A strip of one voice's line over chapters from..to, w px wide: a tick per bar it sounds in.
export function lineStrip(M, v, from, to, w, h = 16, hitBars = false) {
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
  return `<svg width="${f1(w)}" height="${h}" style="display:block;overflow:visible" aria-hidden="true">${o.join("")}</svg>`;
}
