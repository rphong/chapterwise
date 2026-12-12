// The wall: a book title set as letter-shaped holes, cut open exactly as far as the reader has read.
// Pure drawing. No data access here: main.js hands in the title, the chapter count and the runs to cut.
//
// The gauge: every letter (spaces excluded) is an equal cell worth total/letters chapters, and the cut is
// placed by chapter inside that cell, so it can fall through the middle of a stroke. The count runs on
// across line breaks.

export const FACE = "LitTitle";
export const isLetter = (ch) => /[\p{L}\p{N}]/u.test(ch);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// lines: the title broken into lines. box: {x, y, w}. Each line fills w with equal cells, unless maxFs stops it.
export function layoutTitle(ctx, lines, { x, y, w, sy = 1, space = 0.36, fill = 0.62, maxFs = 600, gap = 0, align = "left" }) {
  const glyphs = [];
  const rows = [];
  let top = y;
  let k = 0;
  for (const [li, text] of lines.entries()) {
    const words = text.split(/\s+/).filter(Boolean);
    const letters = words.reduce((n, wd) => n + [...wd].filter(isLetter).length, 0);
    const cells = letters + (words.length - 1) * space;
    const fs = Math.min(maxFs, w / cells / fill);
    const cw = fs * fill;
    ctx.font = `900 ${fs}px ${FACE}`;
    const row = [];
    let cx = x + (align === "center" ? (w - cells * cw) / 2 : 0);
    for (const [wi, wd] of words.entries()) {
      if (wi) cx += space * cw;
      for (const ch of wd) {
        if (!isLetter(ch)) continue;
        const m = ctx.measureText(ch);
        const sx = clamp((cw * 0.97) / m.width, 0.66, 1.25);
        row.push({ ch, k: k++, line: li, x0: cx, cw, fs, sx, sy, adv: m.width,
          asc: m.actualBoundingBoxAscent * sy, desc: m.actualBoundingBoxDescent * sy });
        cx += cw;
      }
    }
    const asc = Math.max(...row.map((g) => g.asc));
    const desc = Math.max(0, ...row.map((g) => g.desc));
    const baseline = top + asc;
    for (const g of row) Object.assign(g, { top, baseline, bottom: baseline + desc });
    rows.push({ top, baseline, bottom: baseline + desc, fs, cw, x: row[0].x0, right: cx, asc, desc });
    glyphs.push(...row);
    top = baseline + desc + (Array.isArray(gap) ? gap[li] ?? 0 : gap);
  }
  const lastGap = Array.isArray(gap) ? gap[lines.length - 1] ?? 0 : gap;
  return { glyphs, rows, n: k, top: y, bottom: top - lastGap };
}

export function drawGlyph(ctx, g, mode = "fill") {
  ctx.save();
  ctx.translate(g.x0 + g.cw / 2, g.baseline);
  ctx.scale(g.sx, g.sy);
  ctx.font = `900 ${g.fs}px ${FACE}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  if (mode === "fill") ctx.fillText(g.ch, 0, 0);
  else ctx.strokeText(g.ch, 0, 0);
  ctx.restore();
}

// Where the end of chapter c falls: the glyph and the x inside its cell.
export function edgeAt(L, total, c) {
  const p = clamp((c / total) * L.n, 0, L.n);
  const k = Math.min(L.n - 1, Math.floor(p));
  const g = L.glyphs[k];
  return { g, p, x: g.x0 + (p - k) * g.cw };
}

// Chapters a..b as clip pieces, one per letter they touch. At a cell's own edge the clip opens wide,
// so serifs that hang past the cell are kept whole; inside the cell the clip is exact.
export function spans(L, total, a, b) {
  const p0 = ((a - 1) / total) * L.n;
  const p1 = (b / total) * L.n;
  const out = [];
  for (const g of L.glyphs) {
    const s = Math.max(p0, g.k);
    const e = Math.min(p1, g.k + 1);
    if (e <= s) continue;
    const x0 = g.x0 + (s - g.k) * g.cw;
    const x1 = g.x0 + (e - g.k) * g.cw;
    out.push({ g, x0, x1, cx0: s === g.k ? x0 - g.cw : x0, cx1: e === g.k + 1 ? x1 + g.cw : x1 });
  }
  return out;
}

// The rest of the title past chapter c, for the hollow outline.
export function after(L, total, c) {
  return spans(L, total, c + 1, total);
}

export function makeCanvas(W, H, dpr) {
  const c = document.createElement("canvas");
  c.width = Math.round(W * dpr);
  c.height = Math.round(H * dpr);
  c.style.width = `${W}px`;
  c.style.height = `${H}px`;
  const ctx = c.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return [c, ctx];
}

// Paint the given pieces; `about`/`f` shrink them toward the eye's vanishing point (the back face of the wall).
export function paintSpans(ctx, list, about = null, f = 1) {
  for (const s of list) {
    ctx.save();
    if (about) {
      ctx.translate(about.x, about.y);
      ctx.scale(f, f);
      ctx.translate(-about.x, -about.y);
    }
    const pad = s.g.fs;
    ctx.beginPath();
    ctx.rect(s.cx0, s.g.top - pad, s.cx1 - s.cx0, s.g.bottom - s.g.top + 2 * pad);
    ctx.clip();
    drawGlyph(ctx, s.g);
    ctx.restore();
  }
}

// Masks for one scene. groups: [{key, spans}]. A wall of thickness t seen from an eye at distance d:
// the back face of every hole is the front face shrunk toward vp by f = d / (d + t).
// Returns, per group, the view through the holes (front AND back) as a canvas; plus the cut sides of
// the wall (front minus back) painted, and an inner-shadow mask per group.
export function cutMasks({ W, H, dpr, vp, f, groups, sideTop = "#dfe3ec", sideLow = "#aeb6c8" }) {
  // each group's front face: its glyph pieces, or an opening already drawn (g.canvas)
  const fronts = groups.map((g) => {
    if (g.canvas) return g.canvas;
    const [c, ctx] = makeCanvas(W, H, dpr);
    ctx.fillStyle = "#fff";
    paintSpans(ctx, g.spans);
    return c;
  });
  const [back, bctx] = makeCanvas(W, H, dpr);
  bctx.translate(vp.x, vp.y);
  bctx.scale(f, f);
  bctx.translate(-vp.x, -vp.y);
  for (const c of fronts) bctx.drawImage(c, 0, 0, W, H);
  const views = {};
  const shades = {};
  const [front, fctx] = makeCanvas(W, H, dpr);
  fctx.setTransform(1, 0, 0, 1, 0, 0);
  for (const [i, g] of groups.entries()) {
    const [c, ctx] = makeCanvas(W, H, dpr);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(fronts[i], 0, 0);
    fctx.drawImage(fronts[i], 0, 0);
    ctx.globalCompositeOperation = "destination-in";
    ctx.drawImage(back, 0, 0);
    views[g.key] = c;
    // inner shadow: strongest under the top edge of each hole, as if lit from above the wall
    const [s, sctx] = makeCanvas(W, H, dpr);
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.fillStyle = "#fff";
    sctx.fillRect(0, 0, s.width, s.height);
    sctx.globalCompositeOperation = "destination-out";
    sctx.filter = `blur(${Math.round(5 * dpr)}px)`;
    sctx.drawImage(c, 0, Math.round(5 * dpr));
    shades[g.key] = s;
  }
  // the cut sides: front minus back, shaded top to bottom
  const [side, sdx] = makeCanvas(W, H, dpr);
  sdx.setTransform(1, 0, 0, 1, 0, 0);
  sdx.drawImage(front, 0, 0);
  sdx.globalCompositeOperation = "destination-out";
  sdx.drawImage(back, 0, 0);
  sdx.globalCompositeOperation = "source-in";
  const grad = sdx.createLinearGradient(0, 0, 0, side.height);
  grad.addColorStop(0, sideTop);
  grad.addColorStop(1, sideLow);
  sdx.fillStyle = grad;
  sdx.fillRect(0, 0, side.width, side.height);
  return { views, shades, side, front };
}

// The same layout seen from closer: every glyph scaled by z about q, with q landing on s.
export function zoomLayout(L, q, s, z) {
  const X = (x) => s.x + (x - q.x) * z;
  const Y = (y) => s.y + (y - q.y) * z;
  const glyphs = L.glyphs.map((g) => ({ ...g, x0: X(g.x0), cw: g.cw * z, fs: g.fs * z,
    top: Y(g.top), baseline: Y(g.baseline), bottom: Y(g.bottom), asc: g.asc * z, desc: g.desc * z }));
  return { ...L, glyphs, rows: L.rows.map((r) => ({ ...r, top: Y(r.top), baseline: Y(r.baseline), bottom: Y(r.bottom) })) };
}

// Measure one glyph's ink along a horizontal line: the runs of ink between xa and xb, in page px.
export function inkRuns(g, y, xa, xb) {
  const pad = 4;
  const w = Math.ceil(xb - xa) + 2 * pad;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = 3;
  const ctx = c.getContext("2d");
  ctx.translate(pad - xa, 1 - y);
  ctx.fillStyle = "#000";
  drawGlyph(ctx, g);
  const px = ctx.getImageData(0, 1, w, 1).data;
  const runs = [];
  let start = null;
  for (let i = 0; i < w; i++) {
    const on = px[i * 4 + 3] > 127;
    if (on && start == null) start = i;
    if (!on && start != null) { runs.push([xa - pad + start, xa - pad + i]); start = null; }
  }
  if (start != null) runs.push([xa - pad + start, xa - pad + w]);
  return runs;
}

// A data URL for CSS masks, decoded before use so the frame is settled when it is shown.
export async function maskURL(canvas) {
  const url = canvas.toDataURL("image/png");
  const img = new Image();
  img.src = url;
  try { await img.decode(); } catch { /* still usable */ }
  return url;
}
