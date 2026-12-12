// The Score: the reader's book engraved as a full score that stops at their chapter. Data only via core/wiki.js.
import { Wiki, position } from "../../core/wiki.js";
import { renderRefs } from "../../core/gate.js";
import { buildModel, castByKind, castTop, soloChoice, partOf, partItems, SCALE, SHIFT, GAIN, KINDS, KIND_MANY, KIND_ONE, hash } from "./model.js";

const SID = "lotm";
const qs = new URLSearchParams(location.search);
const FRAME = qs.has("frame") ? Math.min(4, Math.max(1, Number.parseInt(qs.get("frame"), 10) || 1)) : 0;
const app = document.getElementById("app");
const ready = () => requestAnimationFrame(() => requestAnimationFrame(() => { document.documentElement.dataset.cwReady = "1"; }));

// ---------- helpers ----------
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const f1 = (n) => Math.round(n * 10) / 10;
const BLUE = "#1f4fd1";
const DEFS = `<defs><filter id="pencil" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="7"/><feDisplacementMap in="SourceGraphic" scale="1.8"/></filter></defs>`;

const wiki = new Wiki("../../data");
const man = await wiki.open(SID);
const pos = position.get(SID);
if (pos == null) {
  app.innerHTML = `<p style="padding:40px;font-size:20px">Set your chapter on the plain site first: the score is written only as far as you have read.</p>`;
  ready();
} else {
  const view = await wiki.at(pos);
  const M = buildModel(view, man);
  await document.fonts.ready;
  start(view, M);
}

function start(view, M) {
  const rich = (t) => renderRefs(t, view, (e, label) => `<span class="nm">${esc(label)}</span>`, esc);
  const plain = (t) => renderRefs(t, view, (e, label) => esc(label), esc);
  const W = innerWidth, H = innerHeight;
  const PHONE = W < 700;
  const solo = soloChoice(M);

  // ---------- glyphs, drawn in staff spaces (no music font) ----------
  function clef(o, c, x, yb, s) {
    if (c === "G") {
      const P = (a, b) => `${f1(x + a * s)},${f1(yb + b * s)}`;
      o.push(`<path d="M${P(1.5, -1.3)} C${P(0.9, -1.6)} ${P(0.5, -0.7)} ${P(1.2, -0.4)} C${P(2.2, 0)} ${P(2.5, -1.7)} ${P(1.4, -2.05)} C${P(0.1, -2.45)} ${P(-0.3, -0.5)} ${P(0.6, 0.25)} C${P(1.5, 0.95)} ${P(2.7, 0.4)} ${P(2.55, -0.9)} C${P(2.4, -2.3)} ${P(0.95, -3.4)} ${P(1.0, -4.9)} C${P(1.0, -5.9)} ${P(1.75, -6.3)} ${P(1.85, -5.6)} C${P(1.95, -4.7)} ${P(1.05, -4.3)} ${P(1.15, -3.0)} L${P(1.65, 1.8)} C${P(1.75, 2.6)} ${P(0.7, 2.8)} ${P(0.55, 2.15)}" fill="none" stroke="#1c1a16" stroke-width="${f1(Math.max(0.6, s * 0.24))}" stroke-linecap="round"/>`);
      o.push(`<circle cx="${f1(x + 0.62 * s)}" cy="${f1(yb + 2.05 * s)}" r="${f1(s * 0.32)}"/>`);
    } else if (c === "F") {
      const P = (a, b) => `${f1(x + a * s)},${f1(yb + b * s)}`;
      o.push(`<circle cx="${f1(x + 0.45 * s)}" cy="${f1(yb - 3 * s)}" r="${f1(s * 0.42)}"/>`);
      o.push(`<path d="M${P(0.3, -3.2)} C${P(0.5, -4.3)} ${P(2.5, -4.4)} ${P(2.55, -2.8)} C${P(2.6, -1.2)} ${P(1.3, -0.2)} ${P(0.1, 0.5)}" fill="none" stroke="#1c1a16" stroke-width="${f1(Math.max(0.7, s * 0.3))}" stroke-linecap="round"/>`);
      o.push(`<circle cx="${f1(x + 3.15 * s)}" cy="${f1(yb - 3.5 * s)}" r="${f1(s * 0.22)}"/><circle cx="${f1(x + 3.15 * s)}" cy="${f1(yb - 2.5 * s)}" r="${f1(s * 0.22)}"/>`);
    } else {
      o.push(`<rect x="${f1(x + 0.5 * s)}" y="${f1(yb - s)}" width="${f1(s * 0.35)}" height="${f1(2 * s)}"/><rect x="${f1(x + 1.3 * s)}" y="${f1(yb - s)}" width="${f1(s * 0.35)}" height="${f1(2 * s)}"/>`);
    }
  }
  function head(o, x, y, s, hollow, color = "#1c1a16") {
    const rx = 0.64 * s, ry = 0.44 * s;
    if (hollow) o.push(`<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(rx * 0.9)}" ry="${f1(ry * 0.82)}" transform="rotate(-22 ${f1(x)} ${f1(y)})" fill="none" stroke="${color}" stroke-width="${f1(Math.max(0.5, s * 0.17))}"/>`);
    else o.push(`<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(rx)}" ry="${f1(ry)}" transform="rotate(-22 ${f1(x)} ${f1(y)})" fill="${color}"/>`);
  }
  const line = (o, x1, y1, x2, y2, w = 0.7, c = "#2a2722") => o.push(`<line x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}" stroke="${c}" stroke-width="${w}"/>`);
  const txt = (o, x, y, t, a = "") => o.push(`<text x="${f1(x)}" y="${f1(y)}" ${a}>${t}</text>`);
  function pencilRing(o, x, y, r) {
    o.push(`<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(r * 1.15)}" ry="${f1(r)}" transform="rotate(-12 ${f1(x)} ${f1(y)})" fill="none" stroke="${BLUE}" stroke-width="${f1(Math.max(1.1, r * 0.16))}" filter="url(#pencil)" opacity=".9"/>`);
  }
  function multirest(o, x, w, yb, s, n) {
    const ym = yb - 2 * s;
    o.push(`<rect x="${f1(x + w * 0.2)}" y="${f1(ym - 0.45 * s)}" width="${f1(w * 0.6)}" height="${f1(0.9 * s)}"/>`);
    line(o, x + w * 0.2, ym - s, x + w * 0.2, ym + s, 1);
    line(o, x + w * 0.8, ym - s, x + w * 0.8, ym + s, 1);
    txt(o, x + w / 2, yb - 4 * s - 0.9 * s, `${n}`, `text-anchor="middle" font-weight="700" font-size="${f1(s * 2.2)}"`);
  }

  // ---------- rows: who earns a staff ----------
  function rowsFrom(fams, rest) {
    const rows = [];
    for (const f of fams) {
      for (const v of f.rows) if (v) rows.push({ type: v.clef === "X" ? "line" : "staff", v, vs: [v], clef: v.clef, kind: f.kind });
      if (f.rest?.length) rows.push({ type: "line", vs: f.rest, kind: f.kind, shared: true, clef: "X" });
    }
    if (rest?.length) rows.push({ type: "line", vs: rest, kind: "all", shared: true, clef: "X" });
    return rows;
  }
  const firstOf = (row) => Math.min(...row.vs.map((v) => v.first ?? Infinity));
  const rowLabel = (row, max = 99) => {
    const nm = row.v && row.v.name.length > max ? row.v.name.slice(0, Math.floor(max) - 1).trimEnd() + "…" : row.v?.name;
    if (!row.shared) return `${esc(nm)} <tspan font-style="italic" font-weight="700">${row.v.dyn}</tspan>`;
    const what = row.kind === "all" ? "everyone else" : `other ${KIND_MANY[row.kind]}`;
    return `<tspan font-style="italic">${what}</tspan> <tspan fill="#6f685a">${row.vs.length}</tspan>`;
  };

  // ---------- one system of the score ----------
  // cols: [{type:"bar",ch} | {type:"gap",from,to,n}]. Returns geometry and every note's position.
  function system(o, { x0, x1, y, s, cols, rows, gapW = 120, detail = false, barNum = 10, labelSize = 11, notes = null, titles = false }) {
    const bars = cols.filter((c) => c.type === "bar").length;
    const gaps = cols.length - bars;
    const bw = (x1 - x0 - gaps * gapW) / Math.max(1, bars);
    let cx = x0;
    for (const c of cols) { c.x = cx; c.w = c.type === "bar" ? bw : gapW; cx += c.w; }
    const segs = [];
    for (const c of cols) {
      if (c.type === "gap") { segs.push(null); continue; }
      const last = segs[segs.length - 1];
      if (last) last.push(c); else segs.push([c]);
    }
    const padT = detail ? 2.4 * s : 1.5 * s, lineH = detail ? 4.2 * s : 2.6 * s;
    let cur = y + (titles ? 4.5 * s : detail ? 2 * s : 1.2 * s);
    const top0 = cur;
    for (const r of rows) {
      if (r.type === "staff") { r.yt = cur + padT; r.yb = r.yt + 4 * s; cur = r.yb + padT; r.ym = r.yb - 2 * s; }
      else { r.yl = cur + lineH / 2; r.yt = r.yl - s; r.yb = r.yl + s; r.ym = r.yl; cur += lineH; }
    }
    const clefW = (r) => (r.type === "staff" ? 3.6 * s : 2.4 * s);
    let firstStaffTop = Infinity, lastStaffBot = -Infinity;
    for (const r of rows) {
      let labelled = false;
      for (const seg of segs) {
        if (!seg) continue;
        const f = firstOf(r);
        const segEnd = seg[seg.length - 1].ch;
        if (f > segEnd) continue;
        const startCol = f >= seg[0].ch ? seg.find((c) => c.ch >= f) : seg[0];
        const sx = startCol.x, ex = seg[seg.length - 1].x + seg[seg.length - 1].w;
        firstStaffTop = Math.min(firstStaffTop, r.yt); lastStaffBot = Math.max(lastStaffBot, r.yb);
        if (r.type === "staff") for (let i = 0; i < 5; i++) line(o, sx - clefW(r), r.yb - i * s, ex, r.yb - i * s, detail ? 0.9 : 0.55);
        else line(o, sx - clefW(r), r.yl, ex, r.yl, r.shared ? 0.5 : 0.7, r.shared ? "#8a8170" : "#2a2722");
        if (r.type === "staff") clef(o, r.clef, sx - clefW(r) + 0.25 * s, r.yb, s * 0.92);
        else if (!r.shared) clef(o, "X", sx - clefW(r), r.yl, s * 0.8);
        if (!labelled) {
          txt(o, sx - clefW(r) - 4, r.ym + labelSize * 0.35, rowLabel(r, Math.max(6, (sx - clefW(r) - 10) / (labelSize * 0.47) - 4)), `text-anchor="end" font-size="${labelSize}"${r.shared ? ' fill="#4a443a"' : ""}`);
          labelled = true;
        }
        for (const c of seg) {
          if (c.ch < startCol.ch) continue;
          const bx = c.x + c.w;
          if (r.type === "staff") line(o, bx, r.yt, bx, r.yb, detail ? 1 : 0.6);
          else line(o, bx, r.yl - s * 0.8, bx, r.yl + s * 0.8, 0.5, "#8a8170");
          drawNotes(o, r, c, s, detail, notes);
        }
      }
    }
    // the unwritten stretch: an empty, labelled column
    for (const c of cols) {
      if (c.type !== "gap") continue;
      const mx = c.x + c.w / 2, my = (top0 + cur) / 2;
      line(o, c.x + 6, top0, c.x + 6, cur, 0.6, "#b3a98f");
      line(o, c.x + c.w - 6, top0, c.x + c.w - 6, cur, 0.6, "#b3a98f");
      const big = Math.min(26, c.w / 4.6);
      txt(o, mx, my - big * 0.6, `${c.from}–${c.to}`, `text-anchor="middle" class="ttl" font-style="italic" font-size="${f1(big)}"`);
      txt(o, mx, my + big * 0.35, "not written yet", `text-anchor="middle" font-size="${f1(big * 0.52)}" class="sc"`);
      txt(o, mx, my + big * 1.05, `${c.n} chapters this wiki has not filled in`, `text-anchor="middle" font-size="${f1(Math.max(8, big * 0.36))}" fill="#6f685a" font-style="italic"`);
    }
    // bar numbers / chapter titles above the system
    for (const c of cols) {
      if (c.type !== "bar") continue;
      if (titles) {
        const bar = M.barOf.get(c.ch);
        o.push(`<rect x="${f1(c.x + 2)}" y="${f1(y)}" width="${f1(s * 4.4)}" height="${f1(s * 2.6)}" fill="none" stroke="#1c1a16" stroke-width="1.2"/>`);
        txt(o, c.x + 2 + s * 2.2, y + s * 1.95, `${c.ch}`, `text-anchor="middle" font-weight="700" font-size="${f1(s * 1.8)}"`);
        txt(o, c.x + s * 5.4, y + s * 1.95, esc(bar.title), `font-style="italic" font-size="${f1(s * 1.9)}"`);
      } else if (c.ch % barNum === 0 || c === cols.find((k) => k.type === "bar") || c.ch === pos) {
        txt(o, c.x + 1, top0 - 2, `${c.ch}`, `font-size="${f1(Math.max(8, s * 2.6))}" font-style="italic" fill="#4a443a"`);
      }
    }
    const lastCol = cols[cols.length - 1];
    if (lastCol.type === "bar" && lastCol.ch === pos && isFinite(firstStaffTop)) {
      const ex = lastCol.x + lastCol.w;
      line(o, ex - s * 0.9, firstStaffTop, ex - s * 0.9, lastStaffBot, 0.9, "#1c1a16");
      o.push(`<rect x="${f1(ex - s * 0.45)}" y="${f1(firstStaffTop)}" width="${f1(s * 0.6)}" height="${f1(lastStaffBot - firstStaffTop)}"/>`);
    }
    return { cols, rows, top: top0, bottom: cur, h: cur - y, staffTop: firstStaffTop, staffBot: lastStaffBot };
  }

  function drawNotes(o, r, c, s, detail, out) {
    const bar = M.barOf.get(c.ch);
    if (!bar) return;
    const pad = Math.min(c.w * 0.1, 1.2 * s);
    const list = [];
    for (const v of r.vs) for (const nt of v.byBar.get(c.ch) ?? []) list.push({ nt, v });
    const own = [];
    for (const { nt, v } of list) {
      const x = c.x + pad + ((nt.k + 0.5) / nt.n) * (c.w - 2 * pad);
      let y, p = null;
      if (r.type === "staff") { p = SCALE[r.clef].pos[nt.deg]; y = r.yb - (p * s) / 2; }
      else y = r.yl + (r.shared ? (((hash(v.id) % 5) - 2) * 0.35 * s) : 0);
      const sz = nt.own ? s : s * 0.68;
      if (p != null) {
        for (let l = -2; l >= p; l -= 2) line(o, x - 0.95 * sz, r.yb - (l * s) / 2, x + 0.95 * sz, r.yb - (l * s) / 2, 0.8);
        for (let l = 10; l <= p; l += 2) line(o, x - 0.95 * sz, r.yb - (l * s) / 2, x + 0.95 * sz, r.yb - (l * s) / 2, 0.8);
      }
      head(o, x, y, sz, nt.own && nt.open, r.shared ? "#4a443a" : "#1c1a16");
      if (nt.own && r.type === "staff") own.push({ x, y, p, sz });
      else if (detail && !nt.own && r.type === "staff") line(o, x + 0.58 * sz, y, x + 0.58 * sz, y - 2.6 * sz, 0.8);
      out?.push({ ch: c.ch, k: nt.k, own: nt.own, v, x, y, row: r, fact: nt.fact });
    }
    // stems and beams for the voice's own notes in this bar
    if (r.type !== "staff" || !own.length || s < 2.6) return;
    const up = own.reduce((a, b) => a + b.p, 0) / own.length < 4;
    const L = 3.3 * s;
    own.sort((a, b) => a.x - b.x);
    const sx = (n) => (up ? n.x + 0.58 * n.sz : n.x - 0.58 * n.sz);
    if (own.length === 1 || !detail) {
      for (const n of own) line(o, sx(n), n.y, sx(n), up ? n.y - L : n.y + L, detail ? 1 : 0.6);
      return;
    }
    const a = own[0], b = own[own.length - 1];
    let ya = up ? Math.min(...own.map((n) => n.y)) - L : Math.max(...own.map((n) => n.y)) + L;
    let slope = Math.max(-0.12, Math.min(0.12, (b.y - a.y) / Math.max(1, sx(b) - sx(a))));
    const tip = (n) => ya + slope * (sx(n) - sx(a));
    for (const n of own) { // keep every stem at least L/1.4 long
      const need = up ? n.y - L / 1.4 : n.y + L / 1.4;
      if (up && tip(n) > need) ya -= tip(n) - need;
      if (!up && tip(n) < need) ya += need - tip(n);
    }
    for (const n of own) line(o, sx(n), n.y, sx(n), tip(n), 1);
    const bt = 0.48 * s * (up ? 1 : -1);
    o.push(`<polygon points="${f1(sx(a))},${f1(tip(a))} ${f1(sx(b))},${f1(tip(b))} ${f1(sx(b))},${f1(tip(b) + bt)} ${f1(sx(a))},${f1(tip(a) + bt)}"/>`);
  }

  // ---------- the score's systems ----------
  function columnsOf(maxBars) {
    const out = [];
    for (const sp of M.spans) {
      if (sp.type === "gap") { out.push([{ type: "gap", from: sp.from, to: sp.to, n: sp.n }]); continue; }
      for (let i = 0; i < sp.chs.length; i += maxBars) {
        const part = sp.chs.slice(i, i + maxBars);
        if (part.length < maxBars / 3 && i > 0) { out[out.length - 1].push(...part.map((ch) => ({ type: "bar", ch }))); continue; }
        out.push(part.map((ch) => ({ type: "bar", ch })));
      }
    }
    return out;
  }
  function pencilEnd(o, x, y, s, big = true) {
    // the reader's blue pencil at the final barline
    const r = big ? 22 : 15;
    o.push(`<path d="M${f1(x - r * 0.9)},${f1(y - r * 0.2)} C${f1(x - r)},${f1(y - r * 1.3)} ${f1(x + r * 1.2)},${f1(y - r * 1.4)} ${f1(x + r * 1.1)},${f1(y - r * 0.1)} C${f1(x + r)},${f1(y + r * 0.9)} ${f1(x - r * 1.1)},${f1(y + r)} ${f1(x - r * 1.05)},${f1(y - r * 0.45)}" fill="none" stroke="${BLUE}" stroke-width="${big ? 2.2 : 1.6}" filter="url(#pencil)" stroke-linecap="round"/>`);
    txt(o, x, y + r * 0.36, `${pos}`, `text-anchor="middle" font-family="Fraunces" font-style="italic" font-size="${big ? 19 : 14}" fill="${BLUE}" filter="url(#pencil)"`);
  }

  // ========== FRAME 1: the whole score to the reader's chapter ==========
  function scoreDesktop(root, W, H) {
    const o = [];
    const s = 3.45;
    // one system per written run; an unwritten stretch is a labelled band between systems
    const quota = { character: 5, group: 1, place: 1, item: 1, concept: 1, event: 1 };
    let y = 118, keep = null;
    const x0 = 230, x1 = W - 70;
    let last = null;
    for (const sp of M.spans) {
      if (sp.type === "gap") {
        line(o, 56, y + 4, W - 56, y + 4, 0.7, "#b3a98f");
        txt(o, W / 2, y + 30, `<tspan class="ttl" font-style="italic" font-size="24">${sp.from}–${sp.to}</tspan>   <tspan class="sc" font-size="15">not written yet</tspan>   <tspan font-style="italic" font-size="13" fill="#6f685a">${sp.n} chapters this wiki has not filled in</tspan>`, `text-anchor="middle"`);
        line(o, 56, y + 44, W - 56, y + 44, 0.7, "#b3a98f");
        y += 52;
        continue;
      }
      const cols = sp.chs.map((ch) => ({ type: "bar", ch }));
      const fams = castByKind(M, sp.chs, quota, keep);
      keep = fams;
      last = system(o, { x0, x1, y, s, cols, rows: rowsFrom(fams), barNum: 10, labelSize: 12 });
      y += last.h + 14;
    }
    const lc = last.cols[last.cols.length - 1];
    pencilEnd(o, lc.x + lc.w + 30, last.staffTop + 4, s);
    txt(o, lc.x + lc.w + 4, last.staffBot + 16, `of ${M.total}`, `text-anchor="end" font-style="italic" font-size="12" fill="${BLUE}"`);
    const head = `
      <div style="position:absolute;left:56px;top:30px" class="sc"><div style="font-size:13px">Full score</div><div class="it" style="font-variant:normal;letter-spacing:0;color:#6f685a;font-size:14px">as far as you have read</div></div>
      <div style="position:absolute;left:0;right:0;top:22px;text-align:center"><div class="ttl" style="font-size:40px;line-height:1.05">${esc(man.title)}</div>
        <div class="it" style="font-size:15px;margin-top:6px">chapters ${man.first_chapter ?? 1} to ${pos} of ${M.total}, one bar a chapter · ${M.bars.length} bars written</div></div>
      <div style="position:absolute;right:60px;top:34px;text-align:right" class="it">${esc(man.author)}</div>`;
    const legend = `<div style="position:absolute;left:56px;right:56px;bottom:20px;font-size:13.5px;color:#3a352c;display:flex;gap:22px;flex-wrap:wrap;align-items:center">
      <span><b>bar</b> = chapter</span><span><b>note</b> = one fact, in the book's order</span>${legendGlyphs()}
      <span><b>pitch</b> = who else is in the fact</span><span><b>clef</b> = kind of thing</span><span><b><i>pp–ff</i></b> = how much the book has said</span>
      <span style="color:${BLUE}" class="it">blue pencil: you</span></div>`;
    root.innerHTML = head + `<svg width="${W}" height="${H}" style="position:absolute;inset:0">${DEFS}${o.join("")}</svg>` + legend;
  }
  function legendGlyphs() {
    const g = (hollow, sz) => { const o = []; head(o, 9, 8, sz, hollow); return `<svg width="18" height="14" style="display:inline;vertical-align:-2px">${o.join("")}</svg>`; };
    return `<span>${g(false, 6)} a fact about the voice</span><span>${g(true, 6)} a standing fact</span><span>${g(false, 4)} a mention</span>`;
  }

  function scorePhone(root, W, H, { thumb = false } = {}) {
    const o = [];
    const s = 2.05;
    const quota = { character: 4, group: 1, place: 1, item: 0, concept: 0, event: 0 };
    let y = 96, keep = null, last = null;
    const x0 = 92, x1 = W - 12;
    for (const cols of columnsOf(23)) {
      if (cols[0].type === "gap") {
        const g = cols[0];
        line(o, 14, y + 6, W - 14, y + 6, 0.6, "#b3a98f");
        txt(o, W / 2, y + 26, `<tspan class="ttl" font-style="italic" font-size="17">${g.from}–${g.to}</tspan>  <tspan class="sc" font-size="12">not written yet</tspan>`, `text-anchor="middle"`);
        line(o, 14, y + 38, W - 14, y + 38, 0.6, "#b3a98f");
        y += 44;
        continue;
      }
      const chs = cols.map((c) => c.ch);
      const fams = castByKind(M, chs, quota, keep);
      keep = fams;
      last = system(o, { x0, x1, y, s, cols, rows: rowsFrom(fams), barNum: 10, labelSize: 8.2 });
      y += last.h + 8;
    }
    const lc = last.cols[last.cols.length - 1];
    pencilEnd(o, lc.x + lc.w - 18, last.staffTop - 12, s, false);
    const headH = `<div style="position:absolute;left:16px;right:16px;top:14px"><div class="sc" style="font-size:11px">Full score · as far as you have read</div>
      <div class="ttl" style="font-size:25px;line-height:1.1;margin-top:2px">${esc(man.title)}</div>
      <div class="it" style="font-size:12.5px">bars 1–${pos} of ${M.total} · one bar a chapter</div></div>`;
    const foot = `<div style="position:absolute;left:0;right:0;bottom:0;padding:12px 16px 22px;display:flex;gap:10px;background:linear-gradient(transparent,#efe8d8 30%)">
      <button class="btn" data-go="parts" style="flex:1;font-size:16px;background:#1c1a16;color:#f4efe3">Parts</button>
      <button class="btn b" data-go="play" style="flex:1;font-size:16px">▶ last bars</button></div>`;
    root.innerHTML = headH + `<svg width="${W}" height="${H}" style="position:absolute;inset:0">${DEFS}${o.join("")}</svg>` + foot + (thumb ? thumbMark(W * 0.27, H - 44, 1) : "");
  }
  function thumbMark(x, y, n) {
    return `<div style="position:absolute;left:${x - 26}px;top:${y - 26}px;width:52px;height:52px;border-radius:50%;background:rgba(31,79,209,.16);border:2px solid ${BLUE};display:grid;place-items:center;color:${BLUE};font-family:Fraunces;font-style:italic;font-size:20px">${n}</div>`;
  }

  // ========== FRAME 2: the last bars at reading size, playback caught mid-bar ==========
  function lastBars(root, W, H, { k: kAt = null, ch: chAt = null } = {}) {
    const o = [];
    const phone = W < 700;
    const chs = M.bars.slice(phone ? -1 : -3).map((b) => b.ch);
    const endBar = M.barOf.get(chAt ?? chs[chs.length - 1]);
    const k = kAt ?? Math.floor(endBar.n / 2);
    const { fams, rest } = castTop(M, chs, phone ? 5 : 7);
    const rows = rowsFrom(fams, rest);
    const s = phone ? 5.2 : 6.6;
    const notes = [];
    const x0 = phone ? 96 : 220, x1 = W - (phone ? 14 : 70);
    const sys = system(o, { x0, x1, y: phone ? 92 : 112, s, cols: chs.map((ch) => ({ type: "bar", ch })), rows, detail: true, titles: true, labelSize: phone ? 11 : 14, notes });
    const lc = sys.cols.find((c) => c.ch === endBar.ch);
    // playhead
    const pad = Math.min(lc.w * 0.1, 1.2 * s);
    const px = lc.x + pad + ((k + 0.5) / endBar.n) * (lc.w - 2 * pad);
    o.unshift(`<rect x="${f1(px - s * 1.1)}" y="${f1(sys.top)}" width="${f1(s * 2.2)}" height="${f1(sys.bottom - sys.top)}" fill="${BLUE}" opacity=".08"/>`);
    o.push(`<line x1="${f1(px)}" y1="${f1(sys.top - 4)}" x2="${f1(px)}" y2="${f1(sys.bottom)}" stroke="${BLUE}" stroke-width="1.4" filter="url(#pencil)"/>`);
    // the thread of the last beats: each fact's subject note, in the order the book told them
    const seq = [];
    for (const ch of chs) for (const b of M.barOf.get(ch).beats) seq.push(b);
    const at = seq.findIndex((b) => b.ch === endBar.ch && b.k === k);
    const thread = seq.slice(Math.max(0, at - 6), at + 1).map((b) => notes.find((n) => n.ch === b.ch && n.k === b.k && n.own) ?? notes.find((n) => n.ch === b.ch && n.k === b.k)).filter(Boolean);
    if (thread.length > 1) o.push(`<polyline points="${thread.map((n) => `${f1(n.x)},${f1(n.y)}`).join(" ")}" fill="none" stroke="${BLUE}" stroke-width="1.3" stroke-dasharray="1 0" opacity=".55" filter="url(#pencil)"/>`);
    // sounding notes, ringed
    const sounding = notes.filter((n) => n.ch === endBar.ch && n.k === k);
    for (const n of sounding) pencilRing(o, n.x, n.y, s * (n.own ? 1.35 : 1.05));
    const beat = endBar.beats[k];
    const subjNote = sounding.find((n) => n.own) ?? sounding[0];
    const lyY = sys.bottom + (phone ? 18 : 26);
    if (subjNote) o.push(`<path d="M${f1(subjNote.x)},${f1(subjNote.y + s * 1.5)} C${f1(subjNote.x + 4)},${f1((subjNote.y + lyY) / 2)} ${f1(subjNote.x - 10)},${f1(lyY - 20)} ${f1(subjNote.x - 4)},${f1(lyY - 2)}" fill="none" stroke="${BLUE}" stroke-width="1.2" filter="url(#pencil)"/>`);
    const prev = seq.slice(Math.max(0, at - 2), at);
    const who = beat.subj ? `<span class="sc" style="font-style:normal">${esc(beat.subj.name)}</span> — ` : "";
    const lyr = `<div style="position:absolute;left:${phone ? 16 : x0}px;right:${phone ? 16 : 70}px;top:${lyY}px">
      ${prev.map((b) => `<div class="lyr" style="color:#857c69;font-size:${phone ? 13 : 15}px;margin-bottom:4px">${b.subj ? esc(b.subj.name) + " — " : ""}${plain(b.fact.text)}</div>`).join("")}
      <div class="lyr" style="font-size:${phone ? 19 : 25}px;line-height:1.32;margin-top:8px;border-left:3px solid ${BLUE};padding-left:14px">${who}${rich(beat.fact.text)}</div>
      <div class="sc" style="margin-top:10px;font-size:12.5px;color:${BLUE}">bar ${endBar.ch} · beat ${k + 1} of ${endBar.n} · ${sounding.length} voice${sounding.length === 1 ? "" : "s"} sounding</div></div>`;
    const top = `<div style="position:absolute;left:${phone ? 16 : 56}px;top:${phone ? 16 : 26}px;right:${phone ? 16 : 56}px;display:flex;justify-content:space-between;align-items:flex-start">
      <div><div class="sc" style="font-size:12px">The last bars</div><div class="ttl" style="font-size:${phone ? 22 : 30}px">${esc(man.title)}</div></div>
      <div style="text-align:right"><button class="btn b" data-go="play" style="font-size:15px">▶ play</button>
      <div class="it" style="font-size:12px;margin-top:6px;color:#6f685a">one fact a beat · sound starts on touch</div></div></div>`;
    root.innerHTML = top + `<svg width="${W}" height="${H}" style="position:absolute;inset:0">${DEFS}${o.join("")}</svg>` + lyr;
    return { seq, chs };
  }

  // ========== FRAME 3: one voice soloed as a part ==========
  function partLine(o, items, x0, x1, yb, s, numbered) {
    const wOf = (it) => (it.type === "bar" ? 3 + it.notes.length * 1.6 : it.type === "rest" ? 5 : 7);
    const tot = items.reduce((a, it) => a + wOf(it), 0);
    const u = (x1 - x0 - 4 * s) / tot;
    line(o, x0, yb, x0, yb - 4 * s, 1);
    clef(o, "G", x0 + 0.3 * s, yb, s * 0.92);
    let x = x0 + 4 * s;
    const placed = [];
    for (const it of items) {
      const w = wOf(it) * u;
      if (it.type === "gap") {
        txt(o, x + w / 2, yb - 2.6 * s, `${it.from}–${it.to}`, `text-anchor="middle" class="ttl" font-style="italic" font-size="${f1(s * 2.2)}"`);
        txt(o, x + w / 2, yb - 0.4 * s, "not written yet", `text-anchor="middle" class="sc" font-size="${f1(s * 1.5)}"`);
      } else {
        for (let i = 0; i < 5; i++) line(o, x, yb - i * s, x + w, yb - i * s, 0.9);
        if (it.type === "rest") multirest(o, x, w, yb, s, it.n);
        else {
          txt(o, x + 2, yb - 4 * s - 1.2 * s, `${it.ch}`, `font-size="${f1(s * 1.6)}" font-style="italic" fill="#4a443a"`);
          const fake = { x, w, ch: it.ch };
          const r = { type: "staff", vs: [solo], yb, yt: yb - 4 * s, clef: "G" };
          const out = [];
          r.vs = [numbered.v];
          drawNotes(o, r, fake, s, true, out);
          placed.push(...out);
        }
        line(o, x + w, yb - 4 * s, x + w, yb, 1);
      }
      x += w;
    }
    line(o, x1 - 0.9 * s, yb - 4 * s, x1 - 0.9 * s, yb, 0.9);
    o.push(`<rect x="${f1(x1 - 0.45 * s)}" y="${f1(yb - 4 * s)}" width="${f1(0.6 * s)}" height="${f1(4 * s)}"/>`);
    numbered.tail.forEach((t, i) => {
      const n = placed.find((p) => p.fact.id === t.fact.id && p.own);
      if (!n) return;
      pencilRing(o, n.x, n.y, s * 1.3);
      txt(o, n.x, yb - 6.4 * s, `${i + 1}`, `text-anchor="middle" font-family="Fraunces" font-style="italic" font-size="${f1(s * 2.6)}" fill="${BLUE}" filter="url(#pencil)"`);
    });
  }
  function wholeLine(o, v, x0, x1, y, h) {
    // the voice's whole line, chapter by chapter, compressed: one tick per note
    const segs = M.spans;
    const unit = (x1 - x0) / (pos - (man.first_chapter ?? 1) + 1 - M.spans.filter((s) => s.type === "gap").reduce((a, g) => a + g.n, 0) + M.spans.filter((s) => s.type === "gap").length * 14);
    let x = x0;
    for (const sp of segs) {
      if (sp.type === "gap") {
        txt(o, x + unit * 7, y + h * 0.62, "not written", `text-anchor="middle" font-size="9" font-style="italic" fill="#6f685a"`);
        x += unit * 14; continue;
      }
      const from = sp.chs.findIndex((c) => c >= (v.first ?? Infinity));
      if (from >= 0) line(o, x + from * unit, y + h / 2, x + sp.chs.length * unit, y + h / 2, 0.6, "#8a8170");
      for (const ch of sp.chs) {
        const ns = v.byBar.get(ch);
        if (ns) {
          const own = ns.filter((n) => n.own).length;
          o.push(`<rect x="${f1(x)}" y="${f1(y + h / 2 - Math.min(h / 2, 1 + own * 1.4))}" width="${f1(Math.max(0.8, unit * 0.8))}" height="${f1(2 * Math.min(h / 2, 1 + own * 1.4))}" fill="${own ? "#1c1a16" : "#8a8170"}"/>`);
        }
        x += unit;
      }
    }
  }
  function partView(root, W, H, v) {
    const phone = W < 700;
    const P = partOf(M, v);
    const o = [];
    const lx = phone ? 16 : 56, lw = phone ? W - 32 : 760;
    const tailY = phone ? 238 : 300;
    const s = phone ? 5.6 : 7.4;
    partLine(o, P.tailItems, lx, lx + lw, tailY, s, { v, tail: P.tail });
    wholeLine(o, v, lx, lx + lw, phone ? 150 : 186, 16);
    const aliases = v.e.aliases.slice(0, 3).map((a) => esc(a.name)).join(", ");
    const head = `<div style="position:absolute;left:${lx}px;top:${phone ? 14 : 30}px;width:${lw}px">
      <div class="sc" style="font-size:12px">Part · ${KIND_ONE[v.kind]} · ${v.clef === "G" ? "treble" : v.clef === "F" ? "bass" : "line"} clef</div>
      <div style="display:flex;align-items:baseline;gap:14px"><div class="ttl" style="font-size:${phone ? 34 : 56}px;line-height:1.05">${esc(v.name)}</div><div style="font-style:italic;font-weight:700;font-size:${phone ? 22 : 30}px">${v.dyn}</div></div>
      ${aliases ? `<div class="it" style="font-size:13px;color:#6f685a">also ${aliases}</div>` : ""}
      <div class="it" style="font-size:13px;margin-top:2px">enters bar ${v.first} · ${v.own} notes of its own, ${v.cue} cues · last heard bar ${v.last}</div></div>
      <div class="sc" style="position:absolute;left:${lx}px;top:${phone ? 134 : 166}px;font-size:11px;color:#6f685a">the whole line, bars ${man.first_chapter ?? 1}–${pos}</div>
      <div class="sc" style="position:absolute;left:${lx}px;top:${tailY - 8.2 * s - 14}px;font-size:12px">the end of the line</div>`;
    const lyrics = `<ol style="${phone ? "" : `position:absolute;left:${lx}px;width:${lw}px;top:${tailY + 22}px;`}margin:0 0 18px;padding:0;list-style:none">
      ${P.tail.map((t, i) => `<li style="display:flex;gap:12px;margin-bottom:${phone ? 9 : 12}px"><span style="font-family:Fraunces;font-style:italic;color:${BLUE};font-size:${phone ? 20 : 24}px;line-height:1">${i + 1}</span>
        <span class="lyr" style="font-size:${phone ? 15 : 18}px;line-height:1.35"><span class="sc" style="font-style:normal;font-size:12px;color:#6f685a">bar ${t.ch} · ${esc(M.barOf.get(t.ch).title)}</span><br>${rich(t.fact.text)}</span></li>`).join("")}</ol>`;
    // verses: the story so far, each under its own stretch of the line
    const vo = (p) => { const o2 = []; const it = partItems(M, v, Math.max(p.from, v.first ?? p.from), p.to); const ww = phone ? W - 32 : 520; wholeLineRange(o2, v, p.from, p.to, ww); return `<svg width="${ww}" height="14">${o2.join("")}</svg>`; };
    const verses = P.verses.map((vs, i) => `<div class="verse"><h4>verse ${i + 1} · bars ${vs.piece.from}–${vs.piece.to}</h4>${vo(vs.piece)}<p>${rich(vs.piece.text)}</p></div>`).join("");
    const vx = phone ? 16 : 880;
    const vtop = phone ? tailY + 22 : 34;
    const vcol = `<div id="verses" style="position:absolute;left:${vx}px;right:${phone ? 16 : 56}px;top:${vtop}px;bottom:0;overflow:auto;padding-bottom:30px">${phone ? lyrics : ""}
      <div class="sc" style="font-size:13px;margin-bottom:10px">The story so far, in verses</div>${verses || '<p class="it">No verses written for this part yet.</p>'}
      ${P.loose.length ? `<p class="it" style="color:#6f685a">${P.loose.length} later notes are not in a verse yet; the last three are numbered on the line.</p>` : ""}</div>`;
    root.innerHTML = head + `<svg width="${W}" height="${H}" style="position:absolute;inset:0">${DEFS}${o.join("")}</svg>` + (phone ? "" : lyrics) + vcol;
  }
  function wholeLineRange(o, v, from, to, w) {
    const chs = [];
    for (let c = from; c <= to; c++) chs.push(c);
    const u = w / chs.length;
    const fi = Math.max(0, (v.first ?? to + 1) - from);
    if (fi < chs.length) line(o, fi * u, 7, w, 7, 0.6, "#8a8170");
    chs.forEach((ch, i) => {
      if (!M.barOf.has(ch)) { o.push(`<rect x="${f1(i * u)}" y="5" width="${f1(u)}" height="4" fill="#e4dccb"/>`); return; }
      const ns = v.byBar.get(ch);
      if (ns) { const own = ns.filter((n) => n.own).length; const hh = Math.min(6, 1 + own * 1.3); o.push(`<rect x="${f1(i * u + u * 0.1)}" y="${f1(7 - hh)}" width="${f1(Math.max(1, u * 0.8))}" height="${f1(hh * 2)}" fill="${own ? "#1c1a16" : "#8a8170"}"/>`); }
    });
  }

  // ========== FRAME 4: the one-thumb route ==========
  function partsList(root, W, H, { thumbOn = null } = {}) {
    const groups = KINDS.map((kind) => {
      const vs = [...M.voices.values()].filter((v) => v.kind === kind && v.first != null).sort((a, b) => b.last - a.last || b.w - a.w);
      return { kind, vs };
    }).filter((g) => g.vs.length);
    const strip = (v) => { const o = []; wholeLineRange(o, v, man.first_chapter ?? 1, pos, 120); return `<svg width="120" height="14">${o.join("")}</svg>`; };
    const rowsH = (g) => g.vs.slice(0, g.kind === "character" ? 9 : 3).map((v) => `<div class="row" data-v="${esc(v.id)}" style="cursor:pointer">
        <div style="flex:1;min-width:0"><div style="font-size:16.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(v.name)}</div>
        <div class="it" style="font-size:11.5px;color:#6f685a">last bar ${v.last}</div></div>
        <span style="font-style:italic;font-weight:700;width:26px;text-align:right">${v.dyn}</span>${strip(v)}</div>`).join("");
    root.innerHTML = `<div style="position:absolute;left:16px;right:16px;top:14px;bottom:0;overflow:hidden">
      <div class="sc" style="font-size:11px">${esc(man.title)} · to bar ${pos}</div>
      <div class="ttl" style="font-size:28px;margin:2px 0 6px">Parts</div>
      <input class="find" placeholder="find a part by name" aria-label="find a part">
      <div class="it" style="font-size:11.5px;color:#6f685a;margin:6px 0 4px">most recently heard first · strip = bars 1–${pos}, the pale stretch not written yet</div>
      <div id="plist">${groups.map((g) => `<div class="sc" style="margin-top:12px;font-size:12.5px;border-bottom:1.5px solid #1c1a16;padding-bottom:2px">${KIND_MANY[g.kind]} <span style="color:#6f685a">${g.vs.length}</span></div>${rowsH(g)}`).join("")}</div></div>`;
    if (thumbOn) {
      const el = root.querySelector(`[data-v="${thumbOn}"]`);
      if (el) {
        el.style.background = "rgba(31,79,209,.07)";
        const r = el.getBoundingClientRect(), rr = root.getBoundingClientRect();
        const sc = rr.width / W || 1;
        root.insertAdjacentHTML("beforeend", thumbMark((r.left - rr.left) / sc + 110, (r.top - rr.top) / sc + r.height / sc / 2, 2));
      }
    }
    const inp = root.querySelector("input.find");
    inp.addEventListener("input", () => {
      const q = inp.value.trim().toLowerCase();
      root.querySelectorAll("[data-v]").forEach((el) => { el.style.display = !q || M.voices.get(el.dataset.v).name.toLowerCase().includes(q) ? "" : "none"; });
    });
  }
  function route(root, W, H) {
    const pw = 390, ph = 844, sc = Math.min(0.92, (H - 70) / ph);
    const gap = (W - 3 * pw * sc) / 4;
    const labels = ["Tap Parts on the score", `Tap a name: ${esc(solo.name)}`, "Read the end of the line, then the verses"];
    let html = `<div class="sc" style="position:absolute;left:${gap}px;top:18px;font-size:13px">One thumb, two taps: from the score to a character's story so far</div>`;
    for (let i = 0; i < 3; i++) {
      const x = gap + i * (pw * sc + gap), y = 46;
      html += `<div class="frame" style="left:${x}px;top:${y}px;width:${pw * sc}px;height:${ph * sc}px"><div class="phone" id="ph${i}" style="transform:scale(${sc});transform-origin:0 0"></div></div>
        <div style="position:absolute;left:${x}px;top:${y + ph * sc + 6}px;width:${pw * sc}px;text-align:center;font-size:13px"><span style="font-family:Fraunces;font-style:italic;color:${BLUE}">${i + 1}</span> ${labels[i]}</div>`;
    }
    root.innerHTML = html;
    scorePhone(root.querySelector("#ph0"), pw, ph, { thumb: true });
    partsList(root.querySelector("#ph1"), pw, ph, { thumbOn: solo.id });
    partView(root.querySelector("#ph2"), pw, ph, solo);
  }

  // ========== sound (synthesised, only after a touch; never needed to read a frame) ==========
  let ac = null, playing = false;
  function play() {
    if (playing) return;
    ac ??= new (window.AudioContext || window.webkitAudioContext)();
    playing = true;
    const chs = M.bars.slice(PHONE ? -1 : -3).map((b) => b.ch);
    const beats = chs.flatMap((ch) => M.barOf.get(ch).beats);
    const T = 0.42, t0 = ac.currentTime + 0.1;
    beats.forEach((b, i) => {
      const t = t0 + i * T;
      const sound = [b.subj, ...b.others].filter(Boolean);
      sound.forEach((v, j) => {
        const own = j === 0;
        const midi = v.clef === "X" ? null : SCALE[v.clef].midi[(own ? (b.others[0] ?? v) : (b.subj ?? v)).home] + SHIFT[v.kind];
        const g = ac.createGain();
        const amp = GAIN[v.dyn] * (own ? 0.16 : 0.07);
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(amp, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0008, t + (own ? 0.9 : 0.4));
        g.connect(ac.destination);
        const os = ac.createOscillator();
        os.type = midi == null ? "square" : own ? "triangle" : "sine";
        os.frequency.value = midi == null ? 90 : 440 * 2 ** ((midi - 69) / 12);
        os.connect(g); os.start(t); os.stop(t + 1);
      });
      setTimeout(() => { if (cur === "last") lastBars(app, W, H, { k: b.k, ch: b.ch }); }, (t - ac.currentTime) * 1000);
    });
    setTimeout(() => { playing = false; }, beats.length * T * 1000 + 500);
  }

  // ---------- frames and the live page ----------
  let cur = null;
  function show(name, arg) {
    cur = name;
    if (name === "score") (PHONE ? scorePhone : scoreDesktop)(app, W, H);
    else if (name === "last") lastBars(app, W, H, arg ?? {});
    else if (name === "parts") partsList(app, W, H);
    else if (name === "part") partView(app, W, H, arg ?? solo);
    else if (name === "route") route(app, W, H);
    if (name === "part") { const vc = app.querySelector("#verses"); if (vc) vc.scrollTop = PHONE ? 0 : vc.scrollHeight; }
  }
  app.addEventListener("click", (ev) => {
    const go = ev.target.closest("[data-go]")?.dataset.go;
    const vid = ev.target.closest("[data-v]")?.dataset.v;
    if (go === "parts") show("parts");
    else if (go === "play") { if (cur !== "last") show("last"); play(); }
    else if (vid && FRAME === 0) show("part", M.voices.get(vid));
  });
  if (FRAME === 1 || FRAME === 0) show("score");
  else if (FRAME === 2) show("last");
  else if (FRAME === 3) show("part", solo);
  else show(PHONE ? "parts" : "route");
  if (FRAME === 4 && PHONE) {
    const el = app.querySelector(`[data-v="${solo.id}"]`);
    if (el) { el.style.background = "rgba(31,79,209,.07)"; const r = el.getBoundingClientRect(); app.insertAdjacentHTML("beforeend", thumbMark(r.left + 150, r.top + r.height / 2, 2)); }
  }
  ready();
}
