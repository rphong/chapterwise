// The Glass: a small typesetter. Sets wiki text (with [[id|label]] links) into a 2D canvas like a book page,
// and keeps a box for every linked word, so the glass knows where each name sits on the staged page.
import { REF } from "../../core/gate.js";

// Text with links -> parts: [{ text, ref, occ }]. Labels resolve against the view exactly as renderRefs does.
export function partsOf(text, view, occBase = 0) {
  const s = String(text);
  const out = [];
  let last = 0;
  let occ = occBase;
  for (const m of s.matchAll(REF)) {
    if (m.index > last) out.push({ text: s.slice(last, m.index), ref: null });
    const e = view.entities.get(m[1]);
    const label = m[2] ?? (e ? e.name : m[1].replace(/-/g, " "));
    out.push({ text: label, ref: e ? m[1] : null, occ: occ++ });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ text: s.slice(last), ref: null });
  return out;
}

// Plain text of a linked string, as the plain site prints it.
export function plainOf(text, view) {
  return partsOf(text, view).map((p) => p.text).join("");
}

// Parts -> chunks separated by spaces; a chunk can hold several parts ("Azik," is a link plus a comma).
function chunksOf(parts) {
  const chunks = [];
  let cur = null;
  for (const part of parts) {
    // a short linked name (three words or fewer) is never broken across lines, so it stays whole under the glass
    const whole = part.ref && part.text.trim().split(/\s+/).length <= 3;
    for (const piece of whole ? [part.text] : part.text.split(/(\s+)/)) {
      if (!piece) continue;
      if (/^\s+$/.test(piece)) { cur = null; continue; }
      if (!cur) { cur = { parts: [] }; chunks.push(cur); }
      cur.parts.push({ text: piece, ref: part.ref, occ: part.occ });
    }
  }
  return chunks;
}

// Break a paragraph into lines (arrays of measured chunks). ctx.font must already be set.
export function breakLines(ctx, parts, width, indent = 0) {
  const space = ctx.measureText(" ").width;
  const chunks = chunksOf(parts);
  for (const c of chunks) {
    c.w = 0;
    for (const p of c.parts) { p.w = ctx.measureText(p.text).width; c.w += p.w; }
  }
  const lines = [];
  let line = [];
  let used = indent;
  for (const c of chunks) {
    const need = line.length ? used + space + c.w : used + c.w;
    if (line.length && need > width) {
      lines.push(line);
      line = [c];
      used = c.w;
    } else {
      line.push(c);
      used = need;
    }
  }
  if (line.length) lines.push(line);
  return lines;
}

// Draw lines[from..] from o.y down while they fit above o.maxY. Returns { bottom, boxes, next }.
// Linked words come back as boxes: { ref, occ, x, y, w, h, base, text, line }.
export function drawLines(ctx, lines, from, o) {
  ctx.font = o.font;
  const space = ctx.measureText(" ").width;
  const boxes = [];
  let y = o.y;
  let i = from;
  for (; i < lines.length; i++) {
    if (o.maxY != null && y + o.lead > o.maxY + 0.5) break;
    const ln = lines[i];
    const indent = i === 0 ? (o.indent ?? 0) : 0;
    const words = ln.reduce((n, c) => n + c.w, 0);
    const last = i === lines.length - 1;
    let gap = space;
    if (o.justify && !last && ln.length > 1) {
      const g = (o.width - indent - words) / (ln.length - 1);
      if (g < space * 2.4) gap = g;
    }
    let x = o.x + indent;
    if (o.align === "center") x = o.x + (o.width - words - space * (ln.length - 1)) / 2;
    const base = y + o.lead * 0.5 + o.size * 0.34;
    for (const c of ln) {
      let px = x;
      for (const p of c.parts) {
        ctx.fillStyle = p.ref && o.refColor ? o.refColor : o.color;
        ctx.fillText(p.text, px, base);
        if (p.ref) boxes.push({ ref: p.ref, occ: p.occ, x: px, y, w: p.w, h: o.lead, base, text: p.text, line: i });
        px += p.w;
      }
      x += c.w + gap;
    }
    y += o.lead;
  }
  return { bottom: y, boxes, next: i };
}

// Set one paragraph in one frame. Returns { bottom, boxes, lines, next }.
export function setParagraph(ctx, parts, o) {
  ctx.font = o.font;
  const lines = breakLines(ctx, parts, o.width, o.indent ?? 0);
  const r = drawLines(ctx, lines, 0, o);
  return { ...r, lines: lines.length };
}

// The box of one linked occurrence (its words joined if they share a line), or null.
export function boxOf(boxes, ref, nth = 0) {
  const occs = [...new Set(boxes.filter((b) => b.ref === ref).map((b) => b.occ))];
  const occ = occs[nth];
  if (occ == null) return null;
  const parts = boxes.filter((b) => b.occ === occ && b.ref === ref);
  const line = parts[0].line;
  const same = parts.filter((b) => b.line === line);
  const x0 = Math.min(...same.map((b) => b.x));
  const x1 = Math.max(...same.map((b) => b.x + b.w));
  return { ref, x: x0, y: same[0].y, w: x1 - x0, h: same[0].h, cx: (x0 + x1) / 2, cy: same[0].y + same[0].h / 2, base: same[0].base, text: same.map((b) => b.text).join(" ") };
}

// Break text into lines whose widths are given per line (for text inside a circle). Returns lines or null.
export function fitLines(ctx, text, font, widths) {
  ctx.font = font;
  const words = String(text).split(/\s+/).filter(Boolean);
  const space = ctx.measureText(" ").width;
  const lines = [];
  let i = 0;
  for (const w of widths) {
    let line = "";
    let used = 0;
    while (i < words.length) {
      const ww = ctx.measureText(words[i]).width;
      const need = line ? used + space + ww : ww;
      if (need > w && line) break;
      if (need > w && !line) return null;
      line = line ? `${line} ${words[i]}` : words[i];
      used = need;
      i++;
    }
    lines.push(line);
    if (i >= words.length) break;
  }
  return i >= words.length ? lines.filter((l, k) => l || k < lines.length - 1) : null;
}
