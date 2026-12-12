// Lit So Far: the library is a white wall of book titles, each cut open exactly as far as the reader has
// read. Through the open letters you see that book's own leaves; a name takes you through the letters.
// All data comes through core/wiki.js. Frames: ?frame=1 returning, 2 through the d, 3 early reader (12),
// 4 first visit. Without ?frame the page follows the stored chapters and a name tap enters.
import { Wiki, position } from "../../core/wiki.js";
import { renderRefs, synopsisFor, weight } from "../../core/gate.js";
import { layoutTitle, drawGlyph, edgeAt, spans, makeCanvas, paintSpans, cutMasks, maskURL, zoomLayout, inkRuns, FACE } from "./wall.js";

const qs = new URLSearchParams(location.search);
const FRAME = qs.has("frame") ? Math.min(4, Math.max(1, Number.parseInt(qs.get("frame"), 10) || 1)) : 0;
const W = document.documentElement.clientWidth || innerWidth;
const H = innerHeight;
const PHONE = W < 700;
const DPR = Math.min(2, devicePixelRatio || 1);
const CDPR = Math.min(DPR, 4096 / W, 4096 / H);
const MX = PHONE ? 16 : 56;
const STAGED = "Staged depth and entry";
const $scene = document.getElementById("scene");
const $over = document.getElementById("over");
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
const fmt = (n) => Number(n).toLocaleString("en-US");
const FAR = 1e9; // stands for an unbounded coordinate
const INK = "#0c1330";
const EDGE = "#ffc23a";
const AMBER = "#c27a00";

await Promise.all([
  document.fonts.load(`900 120px ${FACE}`),
  document.fonts.load(`400 18px Newsreader`),
  document.fonts.load(`italic 400 18px Newsreader`),
  document.fonts.load(`600 18px Fraunces`),
  document.fonts.load(`700 18px Fraunces`),
  document.fonts.load(`800 18px Fraunces`),
]).catch(() => {});
const mctx = document.createElement("canvas").getContext("2d");

// ---------- data ----------
const wiki = new Wiki("../../data");
const index = await wiki.index();
const books = await Promise.all(index.series.map(async (s) => ({ id: s.id, title: s.title, m: await wiki.manifestOf(s.id) })));
const PRIMARY = books.find((b) => b.id === "lotm") ?? books[0];

function readerPositions() {
  if (FRAME === 3) return { [PRIMARY.id]: 12 }; // staged: an early reader of the first book only
  if (FRAME === 4) return {}; // staged: a first visit
  const out = {};
  for (const b of books) {
    const p = position.get(b.id);
    if (p != null) out[b.id] = p;
  }
  return out;
}

const newest = (facts, n = 2) => [...facts].sort((a, b) => b.chapter - a.chapter || b.order - a.order).slice(0, n);

async function modelOf(b, pos) {
  const total = b.m.last_chapter;
  if (pos == null) return { ...b, total, pos: null };
  const view = await wiki.viewOf(b.id, pos);
  const runs = [];
  for (let c = b.m.first_chapter ?? 1; c <= pos; c++) {
    const kind = view.byChapter.has(c) ? "lit" : "bare";
    const r = runs[runs.length - 1];
    if (r && r.kind === kind) r.b = c;
    else runs.push({ kind, a: c, b: c });
  }
  const written = [...view.byChapter.keys()].filter((c) => c <= pos);
  const last = written.length ? Math.max(...written) : null;
  const rec = last != null ? view.byChapter.get(last) : null;
  // whose stories reach the last written chapter, in the order that chapter lists them
  const cast = [...new Set((rec?.synopses ?? []).map((p) => p.about))].map((id) => view.entities.get(id))
    .filter((e) => e?.type === "character");
  // a name the last chapter revealed
  const fresh = [...view.entities.values()].find((e) => e.type === "character" && e.nameSince === last && e.intro < last);
  const heavy = [...view.entities.values()].filter((e) => e.type === "character" && e.lastSeen === last)
    .sort((a, b) => weight(b) - weight(a))[0];
  const subject = cast[0] ?? fresh ?? heavy;
  return { ...b, total, pos, view, runs, cast, fresh, subject, last };
}

// ---------- words ----------
const nameSpan = (e, label) => `<span class="nm">${esc(label)}</span>`;
const nameLink = (e, label) => `<a href="#/e/${encodeURIComponent(e.id)}" data-id="${esc(e.id)}">${esc(label)}</a>`;
const words = (text, view, link = nameSpan) => renderRefs(text, view, link, esc);
const corr = (f) => (f.correctedBy ? ` <em>(corrected in ${f.correctedBy.chapter})</em>` : "");

// What a stretch of chapters shows through the letters: a near leaf of dated facts and a far leaf of story.
function leavesOf(t, run) {
  const e = t.subject;
  const now = run.a <= t.last && t.last <= run.b;
  const facts = e.facts.filter((f) => f.chapter >= run.a && f.chapter <= run.b);
  let near;
  let label;
  if (now) {
    near = newest(facts, 2);
    label = t.fresh === e ? `${e.name} · ${e.nameSince}` : `${e.name} · Latest`;
  } else {
    const lead = facts.find((f) => f.slot === "role") ?? facts[0];
    near = lead ? [lead, ...facts.filter((f) => f !== lead && f.chapter === lead.chapter).slice(0, 3)] : [];
    label = `${e.name} · from ${run.a}`;
  }
  const pieces = synopsisFor(e).pieces.filter((p) => p.from >= run.a && p.to <= run.b);
  const piece = now ? pieces[pieces.length - 1] : pieces[0];
  let far;
  if (piece) far = { label: `Story ${piece.from}–${piece.to}`, text: piece.text };
  else {
    const a = [...e.aliases].sort((x, y) => x.chapter - y.chapter)[0];
    const f0 = e.facts[0];
    far = { label: `${a?.name ?? e.name} · ${a?.chapter ?? e.intro}`, text: f0?.text ?? "" };
  }
  return { e, now, near, label, far, piece };
}

function nearHTML(t, L, link = nameSpan) {
  const [f1, ...rest] = L.near;
  if (!f1) return `<div class="lbl">${esc(L.label)}</div>`;
  return `<div class="lbl">${esc(L.label)}</div>
    <p class="f1"><span class="ch">${f1.chapter}</span>${words(f1.text, t.view, link)}${corr(f1)}</p>
    ${rest.map((f) => `<p><span class="date">${f.chapter}</span>${words(f.text, t.view, link)}${corr(f)}</p>`).join("")}`;
}
const farHTML = (t, L, link = nameSpan, cut = 0) => {
  let text = L.far.text;
  if (cut) {
    const m = String(text).match(/^.*?[.!?](?=\s|$)/);
    text = m ? m[0] : text;
  }
  return `<div class="lbl">${esc(L.far.label)}</div><p>${words(text, t.view, link)}</p>`;
};

// ---------- the scene ----------
const el = (tag, cls, html) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html != null) n.innerHTML = html;
  return n;
};
function put(node, x, y, w) {
  node.style.left = `${Math.round(x)}px`;
  node.style.top = `${Math.round(y)}px`;
  if (w != null) node.style.width = `${Math.round(w)}px`;
  $over.appendChild(node);
  return node;
}
const box = (n) => n.getBoundingClientRect();
function setMask(node, url) {
  node.style.setProperty("-webkit-mask-image", `url(${url})`);
  node.style.setProperty("mask-image", `url(${url})`);
}

// Place a leaf so that, at depth D behind the wall, it lands on the given screen box at the given type size.
function placeLeaf(node, p, vp, P) {
  const s = P / (P + p.D);
  const w = p.width / s;
  const h = p.height / s;
  const cx = vp.x + (p.left + p.width / 2 - vp.x) / s;
  const cy = vp.y + (p.top + p.height / 2 - vp.y) / s;
  Object.assign(node.style, {
    left: `${cx - w / 2}px`, top: `${cy - h / 2}px`, width: `${w}px`, height: `${h}px`,
    fontSize: `${p.font / s}px`, padding: `${(p.pad ?? 0.7)}em`, lineHeight: p.lh ?? "1.32", overflow: "hidden",
    transform: `translateZ(${-p.D}px) rotateY(${p.rotY ?? 0}deg) rotateX(${p.rotX ?? 0}deg)`,
  });
}

function linesFor(title, primary) {
  const ws = title.split(/\s+/);
  if (!PHONE || !primary || ws.length < 3) return [title];
  return [ws[0], ws.slice(1, -1).join(" "), ws[ws.length - 1]];
}

// The wall box for one title (window = each line fills the measure unless capped).
function titleLayout(t, y, { primary, maxFs, gap = PHONE ? 8 : 0, w = W - 2 * MX, sy = PHONE ? 1.08 : 1.7 } = {}) {
  return layoutTitle(mctx, linesFor(t.title, primary), { x: MX, y, w, sy, maxFs, gap });
}

// The chapter mark at the knife edge: "Finished N of T", numeral on the edge when it fits.
function edgeLabel(t, L, { style = "line", size = PHONE ? 30 : 34 } = {}) {
  const e = edgeAt(L, t.total, t.pos);
  const row = L.rows[e.g.line];
  const node = el("button", "edgeNum", style === "stack"
    ? `<span>Finished</span><br><b>${fmt(t.pos)}</b><br><span>of ${fmt(t.total)}</span>`
    : `<span>Finished </span><b>${fmt(t.pos)}</b><span> of ${fmt(t.total)}</span>`);
  node.type = "button";
  node.dataset.act = "set";
  node.dataset.sid = t.id;
  node.setAttribute("aria-label", `Finished chapter ${t.pos} of ${t.total} in ${t.title}. Change`);
  Object.assign(node.style, { fontSize: `${size}px`, background: "none", border: "0", padding: "4px 2px", cursor: "pointer",
    textAlign: style === "stack" ? "center" : "left", minHeight: "44px", color: INK });
  put(node, 0, 0);
  const r = box(node);
  const num = box(node.querySelector("b"));
  let left = e.x - (num.left - r.left) - num.width / 2;
  left = Math.max(MX - 2, Math.min(W - MX - r.width + 2, left));
  const top = row.top - r.height - (PHONE ? 6 : 10);
  node.style.left = `${Math.round(left)}px`;
  node.style.top = `${Math.round(top)}px`;
  const nb = box(node.querySelector("b"));
  const below = style === "stack" ? box(node).bottom - 2 : nb.bottom + 2;
  return { x: e.x, g: e.g, row, numX: nb.left + nb.width / 2, numBottom: below, node };
}

// The topmost ink of a glyph between two x positions.
function inkTop(g, x0, x1) {
  const R = 2;
  const w = Math.max(1, Math.ceil((x1 - x0) * R));
  const h = Math.ceil((g.bottom - g.top + 20) * R);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.scale(R, R);
  ctx.translate(-x0, -(g.top - 10));
  drawGlyph(ctx, g);
  const px = ctx.getImageData(0, 0, w, h).data;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (px[(j * w + i) * 4 + 3] > 127) return g.top - 10 + j / R;
  return g.baseline;
}

function bracketLabel(t, L, run, { above = false } = {}) {
  const list = spans(L, t.total, run.a, run.b);
  const byLine = new Map();
  for (const s of list) {
    const b = byLine.get(s.g.line) ?? { x0: FAR, x1: -FAR, row: L.rows[s.g.line], ink: FAR };
    b.x0 = Math.min(b.x0, s.x0);
    b.x1 = Math.max(b.x1, s.x1);
    if (above) b.ink = Math.min(b.ink, inkTop(s.g, s.x0, s.x1));
    byLine.set(s.g.line, b);
  }
  const out = [];
  for (const b of byLine.values()) {
    const up = above && b.ink - b.row.top > 34;
    const y = up ? b.ink - 9 : b.row.bottom + (PHONE ? 7 : 10);
    out.push({ ...b, y, up });
  }
  const first = out[0];
  if (first) {
    const lab = put(el("div", "gap", `${run.a}–${run.b} not written yet`), 0, first.y + 3);
    const r = box(lab);
    const cx = Math.max(MX + r.width / 2, Math.min(W - MX - r.width / 2, (first.x0 + first.x1) / 2));
    lab.style.left = `${Math.round(cx - r.width / 2)}px`;
    if (first.up) lab.style.top = `${Math.round(first.y - 3 - r.height)}px`;
    first.label = box(lab);
  }
  return out;
}

// Draw the wall for these titles: masks, interiors with their leaves, cut sides, outlines and edges.
async function drawWall(T, { vp, f, P, onlyRun = null, clipBottom = null }) {
  const groups = [];
  const visible = (s) => s.cx1 > -50 && s.cx0 < W + 50 && s.g.bottom > -50 && s.g.top < H + 50;
  for (const x of T) {
    if (x.t.pos == null) continue;
    if (x.openings) {
      for (const o of x.openings) groups.push({ key: `${x.t.id}:${o.kind}`, canvas: o.canvas, x, kind: o.kind });
      continue;
    }
    const lit = [];
    const bare = [];
    for (const r of x.t.runs) {
      if (onlyRun && r !== onlyRun) continue;
      (r.kind === "lit" ? lit : bare).push(...spans(x.L, x.t.total, r.a, r.b).filter(visible));
    }
    if (lit.length) groups.push({ key: `${x.t.id}:lit`, spans: lit, x, kind: "lit" });
    if (bare.length) groups.push({ key: `${x.t.id}:bare`, spans: bare, x, kind: "bare" });
  }
  // the cut sides of the wall are in shade: the hole is recessed, not a raised letter
  const cut = groups.length ? cutMasks({ W, H, dpr: CDPR, vp, f, groups, sideTop: "#7b859d", sideLow: "#98a1b6" }) : null;
  if (cut && clipBottom != null) {
    for (const c of [...Object.values(cut.views), ...Object.values(cut.shades), cut.side]) {
      const ctx = c.getContext("2d");
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, Math.floor(clipBottom * CDPR), c.width, c.height);
      ctx.restore();
    }
  }
  for (const g of groups) {
    const fits = [];
    const layer = el("div", "interior");
    setMask(layer, await maskURL(cut.views[g.key]));
    const space = el("div", `space ${g.kind === "bare" ? "bare" : g.x.t.id === PRIMARY.id ? "void-lotm" : "void-plain"}`);
    if (g.kind === "lit") {
      space.style.perspective = `${P}px`;
      space.style.perspectiveOrigin = `${vp.x}px ${vp.y}px`;
      if (g.x.glow) {
        space.style.setProperty("--lx", `${g.x.glow.x}px`);
        space.style.setProperty("--ly", `${g.x.glow.y}px`);
      }
      for (const lf of g.x.leaves ?? []) {
        const d = el("div", `leaf ${lf.cls ?? ""}`, lf.html);
        placeLeaf(d, lf.place, vp, P);
        space.appendChild(d);
        if (lf.fit) fits.push([d, lf]);
      }
      if (g.x.glow) {
        const gl = el("div", "glow");
        const r = g.x.glow.r;
        Object.assign(gl.style, { left: `${g.x.glow.x - r}px`, top: `${g.x.glow.y - r}px`, width: `${2 * r}px`, height: `${2 * r}px` });
        space.appendChild(gl);
      }
    }
    layer.appendChild(space);
    const shade = el("div", "shade");
    setMask(shade, await maskURL(cut.shades[g.key]));
    if (g.kind === "bare") shade.style.background = "rgba(20,30,70,.34)";
    layer.appendChild(shade);
    $scene.appendChild(layer);
    for (const [d, lf] of fits) lf.fit(d, lf.place, vp, P);
  }
  if (cut) {
    cut.side.className = "wall";
    $scene.appendChild(cut.side);
  }
  // outlines, bare rims, knife edges, brackets, hangers
  const [lc, lx] = makeCanvas(W, H, CDPR);
  lc.className = "wall";
  for (const x of T) {
    const from = x.t.pos == null ? 0 : x.t.pos;
    const rest = spans(x.L, x.t.total, from + 1, x.t.total).filter(visible);
    lx.strokeStyle = "#76809e";
    lx.lineWidth = 1.25;
    for (const s of rest) {
      lx.save();
      lx.beginPath();
      lx.rect(s.cx0, s.g.top - s.g.fs, s.cx1 - s.cx0, s.g.bottom - s.g.top + 2 * s.g.fs);
      lx.clip();
      lx.lineWidth = 1.25 / Math.sqrt(s.g.sx * s.g.sy);
      drawGlyph(lx, s.g, "stroke");
      lx.restore();
    }
    if (x.t.pos == null) continue;
    for (const r of x.t.runs.filter((r) => r.kind === "bare")) {
      lx.strokeStyle = "#a9b1c6";
      for (const s of spans(x.L, x.t.total, r.a, r.b).filter(visible)) {
        if (x.noRim?.includes(s.g.k)) continue;
        lx.save();
        lx.beginPath();
        lx.rect(s.x0, s.g.top - s.g.fs, s.x1 - s.x0, s.g.bottom - s.g.top + 2 * s.g.fs);
        lx.clip();
        lx.lineWidth = 1 / Math.sqrt(s.g.sx * s.g.sy);
        drawGlyph(lx, s.g, "stroke");
        lx.restore();
      }
    }
    for (const b of x.brackets ?? []) {
      lx.strokeStyle = "#7d86a3";
      lx.lineWidth = 1;
      const tick = b.up ? 6 : -6;
      lx.beginPath();
      lx.moveTo(b.x0 + 0.5, b.y + tick);
      lx.lineTo(b.x0 + 0.5, b.y + 0.5);
      lx.lineTo(b.x1 - 0.5, b.y + 0.5);
      lx.lineTo(b.x1 - 0.5, b.y + tick);
      lx.stroke();
    }
    const ed = x.edge;
    if (ed && ed.x > -20 && ed.x < W + 20) {
      // the fine line: from the mark above, down through the letter (and its counter) to any hanger below
      lx.strokeStyle = AMBER;
      lx.lineWidth = 1.25;
      lx.beginPath();
      const yTop = ed.numBottom ?? ed.row.top - 8;
      const yBot = ed.hang ?? ed.g.bottom + 2;
      if (ed.numX != null && Math.abs(ed.numX - ed.x) > 2) {
        const yb = ed.row.top - 4;
        lx.moveTo(ed.numX, yTop);
        lx.lineTo(ed.numX, yb - 6);
        lx.lineTo(ed.x, yb);
      } else lx.moveTo(ed.x, yTop);
      lx.lineTo(ed.x, ed.g.bottom + 2);
      lx.stroke();
      if (yBot > ed.g.bottom + 4) {
        // a dotted leader on down to the dated text hung from this edge
        lx.setLineDash([2, 4]);
        lx.beginPath();
        lx.moveTo(ed.x, ed.g.bottom + 2);
        lx.lineTo(ed.x, yBot);
        lx.stroke();
        lx.setLineDash([]);
      }
      // the bright knife edge: a blade of light the height of the letter where the opening stops,
      // brightest across the letter's own ink (the cut face), a glow where it crosses the counter
      const y0 = ed.g.top - 3;
      const y1 = ed.g.baseline + 3;
      const glow = lx.createLinearGradient(ed.x - 9, 0, ed.x + 9, 0);
      glow.addColorStop(0, "rgba(255,194,58,0)");
      glow.addColorStop(0.5, "rgba(255,194,58,.55)");
      glow.addColorStop(1, "rgba(255,194,58,0)");
      lx.fillStyle = glow;
      lx.fillRect(ed.x - 9, y0, 18, y1 - y0);
      lx.fillStyle = EDGE;
      lx.fillRect(ed.x - 1.5, y0, 3, y1 - y0);
      const [t, tx] = makeCanvas(W, H, CDPR);
      tx.fillStyle = "#000";
      drawGlyph(tx, ed.g);
      tx.globalCompositeOperation = "source-in";
      tx.fillStyle = EDGE;
      tx.fillRect(ed.x - 3, y0, 6, y1 - y0);
      tx.fillStyle = "#fffbea";
      tx.fillRect(ed.x - 1, y0, 2, y1 - y0);
      lx.save();
      lx.setTransform(1, 0, 0, 1, 0, 0);
      lx.drawImage(t, 0, 0);
      lx.restore();
    }
    if (x.blade) {
      const b = x.blade;
      if (b.from != null) {
        lx.strokeStyle = AMBER;
        lx.lineWidth = 1.25;
        lx.beginPath();
        lx.moveTo(b.fromX ?? b.x, b.from);
        lx.lineTo(b.x, b.y0);
        lx.stroke();
      }
      const glow = lx.createLinearGradient(b.x - 16, 0, b.x + 16, 0);
      glow.addColorStop(0, "rgba(255,194,58,0)");
      glow.addColorStop(0.5, "rgba(255,194,58,.6)");
      glow.addColorStop(1, "rgba(255,194,58,0)");
      lx.fillStyle = glow;
      lx.fillRect(b.x - 16, b.y0, 32, b.y1 - b.y0);
      lx.fillStyle = EDGE;
      lx.fillRect(b.x - 3, b.y0, 6, b.y1 - b.y0);
      lx.fillStyle = "#fffbea";
      lx.fillRect(b.x - 1, b.y0, 2, b.y1 - b.y0);
    }
    for (const hg of x.hangers ?? []) {
      lx.strokeStyle = INK;
      lx.lineWidth = 1.5;
      lx.beginPath();
      for (const [i, p] of hg.entries()) (i ? lx.lineTo(p[0], p[1]) : lx.moveTo(p[0], p[1]));
      lx.stroke();
    }
  }
  $scene.appendChild(lc);
  return cut;
}

// ---------- frame compositions ----------
function header({ find = true, back = false } = {}) {
  put(el("div", "brand", `Chapterwise <i>your library</i>`), MX, PHONE ? 14 : 28);
  if (find && !PHONE) put(el("button", "btn find", "Find a name"), W - MX - 160, 20, 160);
  if (back) {
    const b = put(el("button", "btn", "Back to the wall"), MX, PHONE ? 46 : 64);
    b.dataset.act = "wall";
  }
}
function stagedTag(x, y) {
  return put(el("div", "staged", STAGED), x, y);
}

function namesBlock(t, list, width) {
  const wrap = el("div", "names");
  wrap.style.display = "flex";
  wrap.style.flexWrap = "wrap";
  wrap.style.gap = "10px";
  for (const e of list) {
    const b = el("button", "name", esc(e.name));
    b.type = "button";
    b.dataset.id = e.id;
    b.dataset.sid = t.id;
    wrap.appendChild(b);
  }
  return wrap;
}

// Frame 1 (and frame 3, the early reader): the wall, every title cut to its reader's chapter.
async function composeWall(models, { early = false } = {}) {
  header();
  const lotm = models.find((t) => t.id === PRIMARY.id);
  const others = models.filter((t) => t !== lotm);
  const T = [];
  const yTitle = PHONE ? 116 : 150;
  const L = titleLayout(lotm, yTitle, { primary: true });
  const mainFs = Math.min(...L.rows.map((r) => r.fs));
  const X = { t: lotm, L, leaves: [] };
  T.push(X);
  let y = L.bottom;
  if (lotm.pos != null) {
    X.edge = edgeLabel(lotm, L, { style: PHONE && !early ? "stack" : "line" });
    X.brackets = lotm.runs.filter((r) => r.kind === "bare").flatMap((r) => bracketLabel(lotm, L, r, { above: PHONE }));
    let labelBottom = Math.max(y, ...X.brackets.filter((b) => !b.up).map((b) => b.label?.bottom ?? b.y));
    if (PHONE) stagedTag(MX, 46);
    else labelBottom = box(stagedTag(MX, labelBottom + 4)).bottom;
    // leaves behind each written stretch
    const P = PHONE ? 700 : 1000;
    for (const run of lotm.runs.filter((r) => r.kind === "lit")) {
      const lv = leavesOf(lotm, run);
      const sp = spans(L, lotm.total, run.a, run.b);
      const bx0 = Math.min(...sp.map((s) => s.x0));
      const bx1 = Math.max(...sp.map((s) => s.x1));
      const row = L.rows[sp[0].g.line];
      const rh = row.bottom - row.top;
      const cw = row.cw;
      const fNear = PHONE ? 20 : 22;
      const nearW = Math.max(cw * 3.2, bx1 - bx0 + cw * 1.6);
      const nearL = lv.now ? bx1 - nearW * 0.62 : bx0 - cw * 0.35;
      X.leaves.push({ cls: "far", html: farHTML(lotm, lv),
        place: { left: nearL - cw * 0.9, top: row.top - rh * 0.5, width: nearW + cw * 2, height: rh * 2.2, D: 260, rotY: lv.now ? 14 : -10, font: PHONE ? 13 : 14 } });
      X.leaves.push({ cls: "near", html: nearHTML(lotm, lv),
        place: { left: nearL, top: row.top + (lv.now ? rh * 0.08 : -rh * 0.04), width: nearW, height: rh * 1.25, D: 70, rotY: lv.now ? -18 : 20, font: fNear, pad: 0.45 } });
      if (lv.now) X.glow = { x: X.edge.x, y: row.top + rh * 0.55, r: rh * 1.3 };
    }
    // the dated text at the cut and the names to enter by
    const lv = leavesOf(lotm, lotm.runs.filter((r) => r.kind === "lit").pop());
    const e = lv.e;
    const f1 = lv.near[0];
    const list = early ? [e] : lotm.cast.slice(0, 3);
    if (PHONE) {
      let yy = labelBottom + (early ? 14 : 12);
      const blockW = W - 2 * MX;
      if (early) {
        const big = el("button", "name big", `${esc(e.name)}<small>since ${e.nameSince ?? e.intro}</small>`);
        big.dataset.id = e.id;
        put(big, MX, yy);
        yy = box(big).bottom + 12;
      }
      const st = put(el("div", "status", `<span class="d8">${f1.chapter}</span>${words(f1.text, lotm.view, nameLink)}${corr(f1)}`), MX, yy, blockW);
      yy = box(st).bottom + 12;
      if (!early) {
        const nb = put(namesBlock(lotm, list, blockW), MX, yy, blockW);
        yy = box(nb).bottom;
      } else {
        const a = [...e.aliases].sort((p, q) => p.chapter - q.chapter)[0];
        if (a) {
          const al = put(el("div", "lede", `Before that: <b>${esc(a.name)}</b> · ${a.chapter}`), MX, yy, blockW);
          yy = box(al).bottom;
        }
      }
      // the plumb line from the cut down to its dated text
      X.edge.hang = st.getBoundingClientRect().top - 6;
      y = yy;
    } else if (early) {
      const colTop = labelBottom + 26;
      const big = el("button", "name big", `${esc(e.name)}<small>since ${e.nameSince ?? e.intro}</small>`);
      big.dataset.id = e.id;
      put(big, MX, colTop);
      const st = put(el("div", "status", `<span class="d8">${f1.chapter}</span>${words(f1.text, lotm.view, nameLink)}${corr(f1)}`), MX, box(big).bottom + 16, 540);
      let yy = box(st).bottom;
      const a = [...e.aliases].sort((p, q) => p.chapter - q.chapter)[0];
      if (a) yy = box(put(el("div", "lede", `Before that: <b>${esc(a.name)}</b> · ${a.chapter}`), MX, yy + 12)).bottom;
      X.edge.hang = colTop - 6;
      const cap = sideView(lotm, L, lv, { x: 660, y: colTop - 6, w: W - MX - 660, h: 300 });
      y = Math.max(yy, box(cap).bottom);
    } else {
      const ex = X.edge.x;
      const signL = Math.min(W - MX - 680, ex + 40);
      const signTop = labelBottom + 34;
      const sign = el("div", "sign");
      sign.innerHTML = `<div class="status"><span class="d8">${f1.chapter}</span>${words(f1.text, lotm.view, nameLink)}${corr(f1)}</div>`;
      sign.appendChild(namesBlock(lotm, list, 560));
      put(sign, signL, signTop, 680);
      const sb = box(sign);
      X.edge.hang = signTop - 16;
      X.hangers = [[[ex, signTop - 16], [signL + 36, signTop - 16], [signL + 36, signTop]], [[signL + sb.width - 36, signTop - 16], [signL + sb.width - 36, signTop]], [[signL + 36, signTop - 16], [signL + sb.width - 36, signTop - 16]]];
      y = sb.bottom;
    }
  } else {
    y = L.bottom;
  }
  // the other books, one row each
  for (const t of others) {
    const yy = y + (PHONE ? 22 : 36);
    const capRoom = t.pos != null ? (PHONE ? 26 : 48) : 0;
    const Lo = titleLayout(t, yy + capRoom, { primary: false, maxFs: PHONE ? 60 : mainFs, w: PHONE ? W - 2 * MX : W - 2 * MX });
    const Xo = { t, L: Lo, leaves: [] };
    T.push(Xo);
    if (t.pos != null) {
      Xo.edge = edgeLabel(t, Lo, { style: "line", size: PHONE ? 20 : 26 });
      const lit = t.runs.filter((r) => r.kind === "lit");
      for (const run of lit) {
        const lv = leavesOf(t, run);
        const sp = spans(Lo, t.total, run.a, run.b);
        const bx0 = Math.min(...sp.map((s) => s.x0));
        const bx1 = Math.max(...sp.map((s) => s.x1));
        const row = Lo.rows[0];
        const rh = row.bottom - row.top;
        Xo.leaves.push({ cls: "plain far", html: farHTML(t, lv), place: { left: bx0 - 30, top: row.top - rh * 0.4, width: bx1 - bx0 + 90, height: rh * 1.9, D: 240, rotY: -8, font: 12 } });
        Xo.leaves.push({ cls: "plain", html: nearHTML(t, lv), place: { left: bx0 - 10, top: row.top, width: bx1 - bx0 + 40, height: rh * 1.1, D: 60, rotY: 16, font: PHONE ? 15 : 18, pad: 0.4 } });
      }
      const lv = leavesOf(t, lit[lit.length - 1]);
      const f1 = lv.near[0];
      const line = el("div", "minirow", `<span class="d8">${f1.chapter}</span><span>${words(f1.text, t.view, nameLink)}</span>`);
      const lb = Lo.bottom + (PHONE ? 8 : 14);
      if (PHONE) put(line, MX, lb, W - 2 * MX);
      else put(line, Math.max(MX, Xo.edge.x + 40), lb, 520);
      Xo.edge.hang = PHONE ? Lo.bottom + 2 : lb + 12;
      if (!PHONE) Xo.hangers = [[[Xo.edge.x, lb + 12], [Math.max(MX, Xo.edge.x + 40) - 8, lb + 12]]];
      y = box(line).bottom;
    } else {
      const set = el("button", "btn", `Set chapter`);
      if (PHONE) put(set, MX, Lo.bottom + 10);
      else put(set, Lo.rows[0].right + 30, Lo.rows[0].baseline - 48);
      y = PHONE ? box(set).bottom : Lo.bottom;
    }
  }
  if (PHONE) {
    const find = put(el("button", "btn find", "Find a name"), MX, H - 16 - 50, W - 2 * MX);
    find.style.minHeight = "50px";
  }
  const vp = PHONE ? { x: W * 0.5, y: 420 } : { x: W * 0.42, y: 470 };
  await drawWall(T, { vp, f: PHONE ? 0.982 : 0.992, P: PHONE ? 700 : 1000 });
}

// The early reader's cut, enlarged and seen from the side: the wall slab, then two planes stepping back behind it,
// each carrying its name and chapter.
function sideView(t, L, lv, b) {
  const wrap = el("div", "side3d");
  Object.assign(wrap.style, { width: `${b.w}px`, height: `${b.h}px`, perspective: "1300px", perspectiveOrigin: "22% 45%", pointerEvents: "none" });
  put(wrap, b.x, b.y);
  const sh = Math.round(b.h * 0.9);
  const sw = Math.round(sh * 0.6);
  const rig = el("div");
  Object.assign(rig.style, { position: "absolute", left: `${Math.round(b.w * 0.03)}px`, top: `${Math.round(b.h * 0.03)}px`, width: `${sw}px`, height: `${sh}px`,
    transformStyle: "preserve-3d", transform: "rotateY(-40deg)" });
  wrap.appendChild(rig);
  const plane = (cls, label, z, w, font) => {
    const d = el("div", `leaf ${cls}`, `<div class="lbl">${esc(label)}</div>`);
    Object.assign(d.style, { left: "0", top: `${Math.round(sh * 0.07)}px`, width: `${w}px`, height: `${Math.round(sh * 0.86)}px`,
      transform: `translateZ(${z}px)`, fontSize: `${font}px`, padding: "0.6em 0.7em", lineHeight: "1.2", whiteSpace: "nowrap",
      display: "flex", justifyContent: "flex-end", alignItems: "flex-start" });
    rig.appendChild(d);
  };
  plane("far", lv.far.label, -270, sw + 400, 23);
  plane("near", lv.label, -135, sw + 150, 26);
  // the wall slab: the first letter, enlarged, open only as far as the chapter goes
  const [c, ctx] = makeCanvas(sw, sh, Math.min(2, DPR));
  Object.assign(c.style, { position: "absolute", left: "0", top: "0" });
  ctx.fillStyle = "#fcfdff";
  ctx.fillRect(0, 0, sw, sh);
  const g0 = L.glyphs[0];
  const fs = (sh * 0.8) / (g0.asc / g0.fs || 0.75);
  const g = { ...g0, fs, cw: fs * 0.62, x0: sw * 0.5 - fs * 0.31, baseline: sh * 0.88, top: sh * 0.88 - (g0.asc / g0.fs) * fs, bottom: sh * 0.88, sy: g0.sy, sx: g0.sx };
  const p = (t.pos / t.total) * L.n; // the share of the first letter that is open
  const cutX = g.x0 + Math.min(1, p) * g.cw;
  ctx.save();
  ctx.beginPath();
  ctx.rect(g.x0 - g.cw, 0, cutX - (g.x0 - g.cw), sh);
  ctx.clip();
  const deep = ctx.createLinearGradient(0, g.top, 0, g.bottom);
  deep.addColorStop(0, "#0d2a8f");
  deep.addColorStop(1, "#04103d");
  ctx.fillStyle = deep;
  drawGlyph(ctx, g);
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.rect(cutX, 0, sw - cutX, sh);
  ctx.clip();
  ctx.strokeStyle = "#76809e";
  ctx.lineWidth = 1.5 / Math.sqrt(g.sx * g.sy);
  drawGlyph(ctx, g, "stroke");
  ctx.restore();
  ctx.fillStyle = EDGE;
  ctx.fillRect(cutX - 2, g.top - 10, 4, g.bottom - g.top + 20);
  ctx.strokeStyle = "#c9cfdc";
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, sw - 2, sh - 2);
  rig.appendChild(c);
  // the slab's thickness, seen on its side
  const side = el("div");
  Object.assign(side.style, { position: "absolute", left: `${sw - 9}px`, top: "0", width: "18px", height: `${sh}px`, background: "linear-gradient(90deg,#c3c9d6,#e3e7ef)",
    transform: "rotateY(90deg)" });
  rig.appendChild(side);
  return put(el("div", "staged", `The cut at ${t.pos}, seen from the side · ${STAGED.toLowerCase()}`), b.x + b.w * 0.03, b.y + b.h + 8);
}

// Frame 4: a first visit. Every title an intact outline; the question sits in the wall between the lines.
async function composeFirst(models) {
  header();
  const lotm = models.find((t) => t.id === PRIMARY.id);
  const others = models.filter((t) => t !== lotm);
  const T = [];
  if (PHONE) {
    const askH = 262;
    const L = titleLayout(lotm, 70, { primary: true, gap: [askH, 8, 0] });
    T.push({ t: lotm, L });
    const r1 = L.rows[0];
    const ask = el("div", "ask", `<div class="q">Last chapter you finished?</div>
      <div class="wheel" aria-hidden="true"><div>&nbsp;</div><div class="on">–</div><div>1</div></div>
      <button class="btn solid" data-act="open" data-sid="${esc(lotm.id)}">Open to here</button>`);
    put(ask, MX, r1.bottom + 14, W - 2 * MX);
    let y = L.bottom;
    for (const t of others) {
      const Lo = titleLayout(t, y + 30, { primary: false, maxFs: 60 });
      T.push({ t, L: Lo });
      const set = put(el("button", "btn", `Last chapter finished? Set`), MX, Lo.bottom + 12);
      y = box(set).bottom;
    }
    put(el("button", "btn find", "Find a name"), MX, H - 16 - 50, W - 2 * MX).style.minHeight = "50px";
  } else {
    put(el("div", "lede", "Each title opens as far as you have read, and no further."), MX, 104);
    const L = titleLayout(lotm, 190, { primary: true });
    T.push({ t: lotm, L });
    const mainFs = Math.min(...L.rows.map((r) => r.fs));
    const slot = (t, Lr) => {
      const row = Lr.rows[Lr.rows.length - 1];
      const s = el("div", "slot", `<span class="lede">Last chapter you finished?</span><input inputmode="numeric" placeholder="–" aria-label="Last chapter you finished in ${esc(t.title)}"><span class="lede">of ${fmt(t.total)}</span><button class="btn solid" data-act="open" data-sid="${esc(t.id)}">Open to here</button>`);
      put(s, MX, row.baseline + 14);
      return box(s).bottom;
    };
    let y = slot(lotm, L);
    for (const t of others) {
      const Lo = titleLayout(t, y + 70, { primary: false, maxFs: mainFs });
      T.push({ t, L: Lo });
      y = slot(t, Lo);
    }
  }
  await drawWall(T, { vp: { x: W / 2, y: H / 2 }, f: 0.98, P: 1000 });
}

// The opening a pushed letter leaves: each row of the glyph from its first ink to the knife edge. The counter
// goes in with the push, so the whole bowl up to the cut is open. Points in page coordinates.
function bowlOpening(g, xCut, yMid) {
  const R = PHONE ? 10 : 14;
  const x0 = g.x0 - g.cw * 0.5;
  const xEnd = g.x0 + g.cw * 1.5;
  const y0 = g.top - 4;
  const y1 = g.bottom + 4;
  const w = Math.max(1, Math.ceil((xEnd - x0) * R));
  const h = Math.ceil((y1 - y0) * R);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.scale(R, R);
  ctx.translate(-x0, -y0);
  ctx.fillStyle = "#000";
  drawGlyph(ctx, g);
  const px = ctx.getImageData(0, 0, w, h).data;
  const cutI = Math.floor((xCut - x0) * R);
  const rows = [];
  for (let j = 0; j < h; j++) {
    let a = -1;
    let b = -1;
    let past = false;
    for (let i = 0; i < w; i++) {
      if (px[(j * w + i) * 4 + 3] <= 127) continue;
      if (i >= cutI) { past = true; break; }
      if (a < 0) a = i;
      b = i;
    }
    if (a < 0) { rows.push(null); continue; }
    const l = x0 + a / R;
    // the letter goes on past the cut in this row: the opening runs to the knife edge (the counter goes too)
    const r = past ? xCut : Math.min(xCut, x0 + (b + 1) / R);
    rows.push(r - l < 3 ? null : [l, r]);
  }
  const m = Math.max(0, Math.min(h - 1, Math.round((yMid - y0) * R)));
  let top = m;
  let bot = m;
  while (top > 0 && rows[top - 1]) top--;
  while (bot < h - 1 && rows[bot + 1]) bot++;
  const raw = [];
  for (let j = top; j <= bot; j++) raw.push({ y: y0 + (j + 0.5) / R, l: rows[j][0], r: rows[j][1] });
  // smooth the sampled outline so the zoom does not show the sampling steps
  const k = 3;
  return raw.map((p, i) => {
    let sl = 0;
    let sr = 0;
    let n = 0;
    for (let d = -k; d <= k; d++) {
      const q = raw[Math.max(0, Math.min(raw.length - 1, i + d))];
      sl += q.l;
      sr += q.r;
      n++;
    }
    return { y: p.y, l: sl / n, r: Math.min(xCut, sr / n) };
  });
}

// Frame 2: one tap on a name. The wall comes close and the letter at the knife edge gives way: its bowl, open up
// to the edge, fills the screen, and the two leaves that showed through it now face the reader. Staged as one
// still at one magnification.
// Text that follows the curve: a float whose shape keeps every line inside the visible opening.
// leftAt(y) gives the leftmost x a line at screen height y may use.
function wrapFloat(place, P, leftAt) {
  const s = P / (P + place.D);
  const pad = (place.pad ?? 0.7) * place.font;
  const cl = place.left + pad;
  const ct = place.top + pad;
  const wc = (place.width - 2 * pad) / s;
  const hc = (place.height - 2 * pad) / s;
  const pts = [];
  let maxI = 0;
  for (let yl = 0; yl <= hc + 2; yl += 3) {
    const i = Math.min(wc, Math.max(0, (leftAt(ct + yl * s) - cl) / s));
    pts.push(`${i.toFixed(1)}px ${yl.toFixed(1)}px`);
    maxI = Math.max(maxI, i);
  }
  const f = el("div", "wrap");
  Object.assign(f.style, { float: "left", width: `${maxI.toFixed(1)}px`, height: `${hc.toFixed(1)}px`,
    shapeOutside: `polygon(0px 0px, ${pts.join(", ")}, 0px ${hc.toFixed(1)}px)` });
  return f;
}
// Fit a leaf's text whole: wrap it to the curve, and step the type down only if it would not fit.
const fitFlow = (leftAt, sizes) => (node, place, vp, P) => {
  for (const font of sizes) {
    const p = { ...place, font };
    placeLeaf(node, p, vp, P);
    node.querySelector(":scope > .wrap")?.remove();
    if (leftAt) {
      node.prepend(wrapFloat(p, P, leftAt));
      dropLabel(node, p, P, leftAt);
    }
    if (node.scrollHeight <= node.clientHeight + 1) return;
  }
};
// The leaf's heading stays on one line: it starts at the first height where the curve leaves it room.
function dropLabel(node, p, P, leftAt) {
  const lbl = node.querySelector(":scope > .lbl");
  if (!lbl) return;
  lbl.style.marginTop = "0px";
  const s = P / (P + p.D);
  const pad = (p.pad ?? 0.7) * p.font;
  const cl = p.left + pad;
  const ct = p.top + pad;
  const cr = p.left + p.width - pad;
  const r = document.createRange();
  r.selectNodeContents(lbl);
  const need = r.getBoundingClientRect().width + 4;
  const lh = Number(p.lh ?? 1.32) * p.font;
  for (let y = ct; y < ct + p.height; y += 2) {
    let worst = cl;
    for (let k = 0; k <= 4; k++) worst = Math.max(worst, leftAt(y + (lh * k) / 4));
    if (cr - worst >= need) {
      lbl.style.marginTop = `${((y - ct) / s).toFixed(1)}px`;
      return;
    }
  }
}

// Frame 2: one tap on a name. The wall comes close and the letter at the knife edge gives way: its bowl, open up
// to the edge, fills the screen, and the two leaves that showed through it now face the reader. The part of the
// letter that belongs to the unwritten stretch stays bare. Staged as one still at one magnification.
async function composeEntered(models, id) {
  const lotm = models.find((t) => t.id === PRIMARY.id);
  const e = lotm.view.entities.get(id) ?? lotm.subject;
  const L0 = titleLayout(lotm, PHONE ? 116 : 150, { primary: true });
  const nowRun = lotm.runs.filter((r) => r.kind === "lit").pop();
  const edge = edgeAt(L0, lotm.total, lotm.pos);
  const g = edge.g;
  const pts = bowlOpening(g, edge.x, g.baseline - g.asc * 0.3);
  const bx0 = Math.min(...pts.map((p) => p.l));
  const bx1 = edge.x;
  const by0 = pts[0].y;
  const by1 = pts[pts.length - 1].y;
  const strip = PHONE ? H - 84 : H - 112;
  const area = PHONE ? { x0: 8, x1: W - 8, y0: 82, y1: strip - 66 } : { x0: 200, x1: 1130, y0: 22, y1: strip };
  const z = PHONE
    ? Math.min((area.x1 - area.x0) / (bx1 - bx0), (area.y1 - area.y0) / (by1 - by0))
    : (area.x1 - area.x0) / (bx1 - bx0);
  const right = PHONE ? (W + (bx1 - bx0) * z) / 2 : area.x1;
  const q = { x: bx1, y: by0 };
  const s = { x: right, y: area.y0 };
  const X = (x) => s.x + (x - q.x) * z;
  const Y = (y) => s.y + (y - q.y) * z;
  const L = zoomLayout(L0, q, s, z);
  const doorTop = Y(by0);
  const doorBot = Math.min(Y(by1), strip);
  const vp = { x: (X(bx0) + X(bx1)) / 2, y: (doorTop + doorBot) / 2 };
  const f = PHONE ? 0.95 : 0.965;
  // The letter's cell splits by run exactly as on the wall: each run that reaches into this letter gets its
  // share of the opening (clip wide at the cell's own edges).
  const outline = (ctx) => {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(X(p.l), Y(p.y)) : ctx.moveTo(X(p.l), Y(p.y))));
    for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(X(pts[i].r), Y(pts[i].y));
    ctx.closePath();
  };
  const openings = [];
  let split = -FAR;
  for (const kind of ["bare", "lit"]) {
    const [c, ctx] = makeCanvas(W, H, CDPR);
    ctx.fillStyle = "#fff";
    let any = false;
    for (const r of lotm.runs.filter((r) => r.kind === kind && r.a <= lotm.pos)) {
      for (const sp of spans(L0, lotm.total, r.a, Math.min(r.b, lotm.pos))) {
        if (sp.g.k === g.k) {
          if (kind === "lit" && r !== nowRun) continue;
          ctx.save();
          ctx.beginPath();
          ctx.rect(X(sp.cx0), 0, X(sp.cx1) - X(sp.cx0), H);
          ctx.clip();
          outline(ctx);
          ctx.fill();
          ctx.restore();
          any = true;
          if (kind === "bare") split = Math.max(split, X(sp.x1));
        }
      }
    }
    if (any) openings.push({ kind, canvas: c });
  }
  // the visible inside: the back face of the opening, as seen through the wall
  const inner = pts.map((p) => ({ y: vp.y + f * (Y(p.y) - vp.y), l: vp.x + f * (X(p.l) - vp.x), r: vp.x + f * (X(p.r) - vp.x) }));
  const innerTop = inner[0].y;
  const innerBot = Math.min(inner[inner.length - 1].y, strip);
  const innerRight = vp.x + f * (X(bx1) - vp.x);
  const leftAt = (y) => {
    if (y < innerTop + 4 || y > innerBot - 4) return FAR;
    let i = 0;
    while (i < inner.length - 1 && inner[i + 1].y < y) i++;
    return Math.max(inner[i].l, inner[Math.min(inner.length - 1, i + 1)].l, split) + (PHONE ? 9 : 14);
  };
  const inside = (ya, yb) => {
    let l = -FAR;
    for (const p of inner) if (p.y >= ya && p.y <= yb) l = Math.max(l, p.l);
    return { l: Math.max(l, split), r: innerRight };
  };
  const lv = leavesOf({ ...lotm, subject: e }, nowRun);
  const Xw = { t: lotm, L, leaves: [], openings, noRim: L.glyphs.map((q2) => q2.k) };
  const P = 900;
  if (PHONE) {
    // the curve of the letter runs down the left of both leaves; the type follows it
    const h = innerBot - innerTop;
    const lx = X(bx0) - 24;
    const w = innerRight - 6 - lx;
    const nA = innerTop + 6;
    const nB = innerTop + h * 0.64;
    Xw.leaves.push({ cls: "near flow", html: nearHTML(lotm, lv, nameLink), place: { left: lx, top: nA, width: w, height: nB - nA, D: 20, font: 15.5, pad: 0.6, lh: "1.38" }, fit: fitFlow(leftAt, [15.5, 15, 14.5, 14]) });
    Xw.leaves.push({ cls: "far flow", html: farHTML(lotm, lv, nameLink, 1), place: { left: lx, top: nB + 6, width: w, height: innerBot - 2 - nB - 6, D: 150, font: 15, pad: 0.6, lh: "1.36" }, fit: fitFlow(leftAt, [15, 14.5, 14, 13.5]) });
  } else {
    // the far leaf stands back by the knife edge, the near one in front and lower, where the bowl is widest
    const farW = 440;
    const farL = innerRight - farW - 26;
    const nearTop = 466;
    const nb = inside(nearTop, strip - 14);
    const nearL = nb.l + 30;
    const nearW = Math.min(540, farL + 150 - nearL);
    Xw.leaves.push({ cls: "far", html: farHTML(lotm, lv, nameLink), place: { left: farL, top: 96, width: farW, height: 456, D: 160, font: 16.5, pad: 1.1, lh: "1.48" }, fit: fitFlow(leftAt, [16.5, 16, 15.5]) });
    Xw.leaves.push({ cls: "near", html: nearHTML(lotm, lv, nameLink), place: { left: nearL, top: nearTop, width: nearW, height: strip - 14 - nearTop, D: 20, font: 17.5, pad: 1.05, lh: "1.42" }, fit: fitFlow(null, [17.5, 17, 16.5, 16]) });
  }
  Xw.glow = { x: X(bx1), y: (doorTop + doorBot) / 2, r: PHONE ? 300 : 480 };
  Xw.blade = { x: X(bx1), y0: Math.max(0, doorTop + 6), y1: doorBot };
  // the chapter mark rides the blade, and stays editable
  const mark = edgeLabel(lotm, L0, { style: PHONE ? "stack" : "line", size: PHONE ? 28 : 32 });
  const mr = box(mark.node);
  const nb2 = box(mark.node.querySelector("b"));
  const mLeft = PHONE ? Math.max(MX - 2, Math.min(W - MX - mr.width + 2, X(bx1) - (nb2.left - mr.left) - nb2.width / 2)) : X(bx1) + 18;
  const mTop = PHONE ? Math.max(2, doorTop - mr.height - 4) : 26;
  mark.node.style.left = `${Math.round(mLeft)}px`;
  mark.node.style.top = `${Math.round(mTop)}px`;
  mark.node.style.background = "var(--wall)";
  const nb3 = box(mark.node.querySelector("b"));
  if (PHONE) Object.assign(Xw.blade, { from: box(mark.node).bottom - 2, fromX: nb3.left + nb3.width / 2 });
  else Object.assign(Xw.blade, { from: nb3.bottom + 2, fromX: nb3.left + nb3.width / 2 });
  await drawWall([Xw], { vp, f, P, clipBottom: strip });
  // the unwritten stretch, where it shows in this letter: a fine bracket along it, the label set on its edge
  let bareNote = null;
  const gapRun = lotm.runs.find((r) => r.kind === "bare" && r.b === nowRun.a - 1);
  if (split > -FAR && gapRun) {
    const rows = pts.filter((p) => X(p.l) < split - 2 && Y(p.y) < strip - 4);
    if (rows.length > 20 && X(bx0) > 26) {
      const y0 = Y(rows[0].y);
      const y1 = Y(rows[rows.length - 1].y);
      const bxl = X(bx0) - 8;
      const [bc, bctx] = makeCanvas(W, H, CDPR);
      bc.className = "wall";
      bctx.strokeStyle = "#7d86a3";
      bctx.lineWidth = 1;
      bctx.beginPath();
      bctx.moveTo(bxl + 5, y0 + 0.5);
      bctx.lineTo(bxl + 0.5, y0 + 0.5);
      bctx.lineTo(bxl + 0.5, y1 - 0.5);
      bctx.lineTo(bxl + 5, y1 - 0.5);
      bctx.stroke();
      $scene.appendChild(bc);
      const lab = put(el("div", "gap vert", `${gapRun.a}–${gapRun.b} not written yet`), 0, 0);
      lab.style.left = `${Math.round(bxl - 13 - lab.offsetWidth / 2)}px`;
      lab.style.top = `${Math.round((y0 + y1) / 2 - lab.offsetHeight / 2)}px`;
      bareNote = lab;
    }
  }
  // the rest of the library stays on the wall below the opening
  const others = models.filter((t) => t !== lotm);
  const band = el("div");
  Object.assign(band.style, { position: "fixed", left: "0", top: `${strip}px`, width: `${W}px`, height: `${H - strip}px`, background: "var(--wall)", boxShadow: "0 -1px 0 #c9cfdc", zIndex: "1" });
  $scene.appendChild(band);
  const T2 = [];
  let x = MX;
  for (const t of others) {
    const Lo = layoutTitle(mctx, [t.title], { x, y: strip + (PHONE ? 20 : 26), w: PHONE ? 190 : 330, sy: PHONE ? 1.08 : 1.3 });
    T2.push({ t, L: Lo, leaves: [] });
    const cap = put(el("div", "lede", `${esc(t.title)}, ${t.pos ?? "–"} of ${fmt(t.total)}`), x + (PHONE ? 200 : 350), strip + (PHONE ? 30 : 46));
    x = box(cap).right + 40;
  }
  const keep = $scene.children.length;
  await drawWall(T2, { vp: { x: W / 2, y: strip }, f: 0.985, P: 1000 });
  for (const n of [...$scene.children].slice(keep)) n.style.zIndex = "2";
  put(el("section", "sr", `<h2>${esc(lv.label)}</h2>${nearHTML(lotm, lv, nameLink).replace(/^<div class="lbl">.*?<\/div>/s, "")}<h2>${esc(lv.far.label)}</h2><p>${words(lv.far.text, lotm.view, nameLink)}</p>`), 0, 0);
  // controls: back to the wall under the title's name; Latest and Story beside Find
  const back = put(el("button", "btn", `<span aria-hidden="true">‹</span> ${esc(lotm.title)}`), MX, PHONE ? 8 : 24);
  back.dataset.act = "wall";
  back.setAttribute("aria-label", `Back to the wall: ${lotm.title}`);
  const storyLabel = `Story ${lv.piece ? `${lv.piece.from}–${lv.piece.to}` : ""}`.trim();
  if (PHONE) {
    stagedTag(MX + 4, 60);
    const y = strip - 58;
    const k1 = put(el("button", "btn solid", "Latest"), MX, y);
    const k2 = put(el("button", "btn", storyLabel), box(k1).right + 8, y);
    k2.dataset.act = "story";
    const k3 = put(el("button", "btn find", "Find"), box(k2).right + 8, y);
    k3.style.width = `${Math.round(W - MX - box(k2).right - 8)}px`;
  } else {
    stagedTag(MX, 82);
    if (!bareNote && gapRun) put(el("div", "gap note", `<i class="sw"></i>${gapRun.a}–${gapRun.b} not written yet`), MX, 108);
    const y = strip + 32;
    const k3 = put(el("button", "btn find", "Find a name"), 0, y);
    const k2 = put(el("button", "btn", storyLabel), 0, y);
    k2.dataset.act = "story";
    const k1 = put(el("button", "btn solid", "Latest"), 0, y);
    let xr = W - MX;
    for (const k of [k3, k2, k1]) {
      xr -= box(k).width;
      k.style.left = `${Math.round(xr)}px`;
      xr -= 10;
    }
  }
}

// ---------- run ----------
async function render(state) {
  $scene.textContent = "";
  $over.textContent = "";
  const pos = state.positions;
  const models = await Promise.all(books.map((b) => modelOf(b, pos[b.id] ?? null)));
  const any = models.some((t) => t.pos != null);
  if (!any) await composeFirst(models);
  else if (state.enter) await composeEntered(models, state.enter);
  else await composeWall(models, { early: state.early });
}

const positions = readerPositions();
const state = { positions, early: FRAME === 3, enter: null };
if (FRAME === 2) {
  // the name a reader would tap: the first of the three at the cut
  const t = await modelOf(PRIMARY, positions[PRIMARY.id]);
  state.enter = t.cast[0]?.id ?? t.subject?.id;
}
await render(state);
requestAnimationFrame(() => requestAnimationFrame(() => { document.documentElement.dataset.cwReady = "1"; }));

if (!FRAME) {
  $over.addEventListener("click", async (ev) => {
    const b = ev.target.closest("[data-id],[data-act]");
    if (!b) return;
    ev.preventDefault();
    if (b.dataset.act === "open") {
      const sid = b.dataset.sid;
      const inp = b.parentElement.querySelector("input");
      const n = Number.parseInt(inp?.value ?? "", 10);
      if (Number.isInteger(n) && n > 0) {
        position.set(sid, n);
        location.reload();
      } else inp?.focus();
      return;
    }
    if (b.dataset.act === "set") {
      const sid = b.dataset.sid;
      const cur = b.querySelector("b")?.textContent.replace(/[^0-9]/g, "") ?? "";
      const slot = el("span", "slot", `<span class="lede">Finished</span><input inputmode="numeric" aria-label="Last chapter you finished" value="${esc(cur)}">`);
      Object.assign(slot.style, { position: "absolute", left: b.style.left, top: b.style.top, background: "var(--wall)" });
      b.replaceWith(slot);
      const inp = slot.querySelector("input");
      inp.focus();
      inp.select();
      inp.addEventListener("keydown", (k) => {
        if (k.key !== "Enter") return;
        const n = Number.parseInt(inp.value, 10);
        if (Number.isInteger(n) && n > 0) {
          position.set(sid, n);
          location.reload();
        }
      });
      return;
    }
    if (b.dataset.act === "wall") return render({ ...state, enter: null });
    if (b.dataset.id) return render({ ...state, enter: b.dataset.id });
  });
}
