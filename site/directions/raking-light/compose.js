// Raking Light: setting the view's words onto a sheet. Every word comes from the reader's view (through
// site/core/wiki.js) or is interface copy. A Composer lays out ink, blind (dented) and wet runs as ops for
// paper.js, and records link boxes so names on the sheet can be touched.
import { font } from "./paper.js";
import { REF } from "../../core/gate.js";

const mctx = document.createElement("canvas").getContext("2d");
const widths = new Map();
export function measure(f, s) {
  const key = `${f}|${s}`;
  let w = widths.get(key);
  if (w == null) {
    mctx.font = f;
    w = mctx.measureText(s).width;
    widths.set(key, w);
  }
  return w;
}

// "[[id|label]]" text -> [{ text, id? }]; ids only for things in the reader's view.
export function partsOf(text, view) {
  const out = [];
  let last = 0;
  const s = String(text ?? "");
  for (const m of s.matchAll(REF)) {
    if (m.index > last) out.push({ text: s.slice(last, m.index) });
    const e = view.entities.get(m[1]);
    const label = m[2] ?? (e ? e.name : m[1].replace(/-/g, " "));
    out.push(e ? { text: label, id: e.id } : { text: label });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ text: s.slice(last) });
  return out;
}
export const plain = (parts) => parts.map((p) => p.text).join("");

// Cut parts at a character index (in the joined text) and add an ellipsis.
export function cutParts(parts, at, mark = "…") {
  const out = [];
  let n = 0;
  for (const p of parts) {
    if (n + p.text.length <= at) {
      out.push(p);
      n += p.text.length;
      continue;
    }
    const keep = p.text.slice(0, at - n);
    if (keep) out.push({ ...p, text: keep });
    break;
  }
  const last = out[out.length - 1];
  if (last) last.text = last.text.replace(/[\s,;:]+$/, "");
  out.push({ text: mark });
  return out;
}

// The first clause of a fact, when the fact runs long: cut at ": " or "; " (or ", and" / ", so" / ", which").
export function clause(parts, soft = 70) {
  const s = plain(parts);
  if (s.length <= soft) return parts;
  const hard = [": ", "; "];
  for (const sep of hard) {
    const i = s.indexOf(sep);
    if (i > 24) return cutParts(parts, i);
  }
  for (const m of s.matchAll(/[a-z0-9)'][.!?] (?=[A-Z])/g)) {
    if (/\b(Mr|Mrs|Ms|Dr|St|Jr|Sr|No)$/.test(s.slice(Math.max(0, m.index - 3), m.index + 1))) continue;
    if (m.index > 40 && m.index + 2 < s.length - 1) return cutParts(parts, m.index + 2, "");
    if (m.index > 40) break;
  }
  for (const sep of [", and ", ", so ", ", which ", ", where ", ", while ", ", but "]) {
    const i = s.indexOf(sep);
    if (i > 34) return cutParts(parts, i);
  }
  return parts;
}

// Boxes of text with widths: a box is everything between two spaces, and may hold several segments
// with different link ids ("Klein" + "'s", "(" + "Miss Bodyguard"). Lines break only between boxes.
function boxesOf(parts, f) {
  const boxes = [];
  let open = false;
  for (const p of parts) {
    for (const b of p.text.split(/(\s+)/)) {
      if (!b) continue;
      if (/^\s+$/.test(b)) {
        open = false;
        continue;
      }
      const seg = { s: b, id: p.id ?? null, w: measure(f, b) };
      if (open && boxes.length) {
        const box = boxes[boxes.length - 1];
        seg.dx = box.w;
        box.segs.push(seg);
        box.w += seg.w;
      } else {
        seg.dx = 0;
        boxes.push({ segs: [seg], w: seg.w });
      }
      open = true;
    }
  }
  return boxes;
}

// Lines of words; each word is one segment with x from the line's start.
export function wrap(parts, f, width, indent = 0) {
  const sp = measure(f, " ");
  const lines = [];
  let line = { words: [], w: 0, indent };
  for (const box of boxesOf(parts, f)) {
    const need = line.words.length ? line.w + sp + box.w : box.w;
    if (line.words.length && line.indent + need > width) {
      lines.push(line);
      line = { words: [], w: 0, indent: 0 };
    }
    const x = line.words.length ? line.w + sp : 0;
    for (const seg of box.segs) line.words.push({ s: seg.s, id: seg.id, w: seg.w, x: x + seg.dx });
    line.w = x + box.w;
  }
  if (line.words.length) lines.push(line);
  return lines;
}

// A line cut short: drop words until an ellipsis fits after the last one.
export function withEllipsis(line, f, width) {
  const ell = measure(f, "…");
  const room = width - (line.indent ?? 0);
  const words = line.words.map((w) => ({ ...w }));
  while (words.length > 1 && words[words.length - 1].x + words[words.length - 1].w + ell > room) words.pop();
  const lw = words[words.length - 1];
  lw.s = lw.s.replace(/[,;:.…]+$/, "");
  lw.w = measure(f, lw.s);
  words.push({ s: "…", id: null, w: ell, x: lw.x + lw.w, space: false });
  return { ...line, words, w: lw.x + lw.w + ell };
}

// One line only: the first line, with an ellipsis if the text ran on.
export function fitLine(parts, f, width) {
  const lines = wrap(parts, f, width);
  if (lines.length <= 1) return lines;
  return [withEllipsis(lines[0], f, width)];
}

export class Composer {
  constructor({ x, y, width, gutter = 34 }) {
    this.x = x;
    this.y = y;
    this.width = width;
    this.gutter = gutter;
    this.ops = [];
    this.links = [];
    this.copy = []; // plain text for screen readers
  }

  // Lay down lines at baseline y. kind: ink | blind | wet.
  lines(lines, f, size, y, { kind = "ink", d = 1, soft = 1, x = this.x, underline = true, lh = size * 1.4 } = {}) {
    let yy = y;
    const placed = [];
    for (const ln of lines) {
      const lx = x + (ln.indent ?? 0);
      let run = null;
      for (const wd of ln.words) {
        this.ops.push({ t: "text", k: kind, font: f, s: wd.s, x: lx + wd.x, y: yy, d, soft });
        if (wd.id && kind !== "blind") {
          if (run && run.id === wd.id) run.x1 = lx + wd.x + wd.w;
          else {
            if (run) this.endRun(run, size, yy, kind, underline);
            run = { id: wd.id, x0: lx + wd.x, x1: lx + wd.x + wd.w };
          }
        } else if (run) {
          this.endRun(run, size, yy, kind, underline);
          run = null;
        }
      }
      if (run) this.endRun(run, size, yy, kind, underline);
      placed.push({ y: yy, x: lx, line: ln });
      yy += lh;
    }
    return placed;
  }

  endRun(run, size, y, kind, underline) {
    if (underline) {
      const th = Math.max(0.9, size * 0.055);
      this.ops.push({ t: "rect", k: kind, x: run.x0, y: y + size * 0.14, w: run.x1 - run.x0, h: th });
    }
    this.links.push({ id: run.id, x: run.x0 - 4, y: y - size * 0.95, w: run.x1 - run.x0 + 8, h: size * 1.45 });
  }

  // Right-aligned chapter number in the gutter.
  margin(text, y, { size = 13, kind = "ink", d = 1, italic = true } = {}) {
    const f = font(size, { italic, weight: kind === "blind" ? 700 : 400 });
    const w = measure(f, text);
    this.ops.push({ t: "text", k: kind, font: f, s: text, x: this.x + this.width + this.gutter - w, y, d, soft: 0.9 });
  }

  // A paragraph: returns the placed lines; advances y.
  para(parts, { size = 17, weight = 400, italic = false, kind = "ink", d = 1, soft = 1, lh = 1.42, maxLines = Infinity, width = this.width, x = this.x, ch = null, chSize = 13, underline = true, one = false } = {}) {
    const f = font(size, { weight, italic });
    let lines = one ? fitLine(parts, f, width) : wrap(parts, f, width);
    if (lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      lines[lines.length - 1] = withEllipsis(lines[lines.length - 1], f, width);
    }
    const y0 = this.y + size;
    const placed = this.lines(lines, f, size, y0, { kind, d, soft, x, underline, lh: size * lh });
    if (ch != null && placed.length) this.margin(String(ch), placed[0].y, { size: chSize, kind, d });
    this.y = y0 + (lines.length - 1) * size * lh + size * (lh - 1) + size * 0.25;
    if (kind !== "blind") this.copy.push(plain(parts));
    return placed;
  }

  gap(px) {
    this.y += px;
  }

  // Ink with a flow of blind rows set in the gaps between its lines (and `extra` rows after it).
  // rows: [{ parts, ch?, d? }] each wrapped at dent size and laid one line per gap, in order.
  inkOverDents(parts, rows, { size = 17, dentSize = 13.5, lhK = 2.25, ch = null, extra = 0, d = 1, weight = 400 } = {}) {
    const f = font(size, { weight });
    const df = font(dentSize, { weight: 700 });
    const lines = wrap(parts, f, this.width);
    const lh = size * lhK;
    const dentLines = [];
    for (const r of rows) {
      const ls = wrap(r.parts, df, this.width);
      ls.forEach((l, i) => dentLines.push({ l, ch: i === 0 ? r.ch : null, d: r.d ?? d }));
    }
    const y0 = this.y + size;
    const placed = this.lines(lines, f, size, y0, { kind: "ink", lh });
    if (ch != null && placed.length) this.margin(String(ch), placed[0].y, { size: 13 });
    const slots = lines.length + extra;
    const used = dentLines.slice(0, slots);
    if (dentLines.length > slots && used.length) {
      const last = used[used.length - 1];
      last.l = withEllipsis(last.l, df, this.width);
    }
    used.forEach((u, i) => {
      const yb = y0 + i * lh + lh * 0.47 + dentSize * 0.05;
      this.lines([u.l], df, dentSize, yb, { kind: "blind", d: u.d, soft: 1 });
      if (u.ch != null) this.margin(String(u.ch), yb, { size: 12, kind: "blind", d: u.d });
    });
    const rowsUsed = Math.max(lines.length, used.length);
    this.y = y0 + (rowsUsed - 1) * lh + lh * 0.5 + size * 0.2;
    this.copy.push(plain(parts));
    return placed;
  }
}
