// The Weave: the whole story so far as one drawing. All data comes through core/wiki.js.
import { synopsisFor, renderRefs } from "../../core/gate.js";
import { Wiki, position } from "../../core/wiki.js";
import { prepare } from "./layout.js";
import { C, buildScene, drawHairlines, drawGapBridges, ribbons, fillRibbons, centreline, typeAlong } from "./scene.js";

const qs = new URLSearchParams(location.search);
const SID = qs.get("series") || "lotm";
const FRAME = Math.min(4, Math.max(1, Number.parseInt(qs.get("frame") ?? "1", 10) || 1));
const W = innerWidth, H = innerHeight, PHONE = W < 700;
const dpr = Math.min(2, devicePixelRatio || 1);
const cv = document.getElementById("c");
const ctx = cv.getContext("2d");
cv.width = W * dpr; cv.height = H * dpr; cv.style.width = `${W}px`; cv.style.height = `${H}px`;
ctx.scale(dpr, dpr);
const ui = document.getElementById("ui");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const add = (html, css) => { const d = document.createElement("div"); d.style.cssText = css; d.innerHTML = html; ui.appendChild(d); return d; };
const ink = (a) => `rgba(245,241,228,${a})`;
const cool = (a) => `rgba(169,210,255,${a})`;
const NUM = (n) => Number(n).toLocaleString("en-US");

const wiki = new Wiki("../../data");
const manifest = await wiki.open(SID);
const pos = position.get(SID);
if (pos == null) {
  add(`<h1>The Weave</h1><p class="lede">Set the chapter you have finished in the library first; the drawing ends there.</p>`, "left:46px;top:60px");
  document.documentElement.dataset.cwReady = "1";
} else {
  const view = await wiki.at(pos);
  await Promise.all(['italic 12px "Newsreader"', '12px "Newsreader"', '600 12px "Newsreader"', '12px "Fraunces"'].map((f) => document.fonts.load(f)));
  const prep = prepare(view);
  const plain = (t) => renderRefs(t, view, (e, label) => label, (s) => s);
  const lastCh = prep.chapters[prep.nC - 1];

  function drawWeave(sc, { dim = 1, sel = null, halo = 2 } = {}) {
    const lines = prep.lines;
    drawHairlines(ctx, sc, lines, ink(0.36 * dim), 0.6);
    drawGapBridges(ctx, sc, lines, ink(0.34 * dim), 0.7);
    const sorted = lines.slice().sort((a, b) => (a === prep.hero) - (b === prep.hero) || a.on - b.on || a.w - b.w);
    for (const l of sorted) {
      if (l === sel) continue;
      fillRibbons(ctx, ribbons(sc, l), l.type === "character" ? ink(0.96 * dim) : cool(0.96 * dim), C.bg, halo);
    }
    if (sel) {
      drawHairlines(ctx, sc, [sel], C.accent, 1.5);
      drawGapBridges(ctx, sc, [sel], C.accent, 1.5);
      fillRibbons(ctx, ribbons(sc, sel, 1.7), C.accent, C.bg, 3);
    }
  }
  const text = (s, x, y, font, fill, align = "left", halo = true) => {
    ctx.font = font; ctx.textAlign = align; ctx.textBaseline = "middle";
    if (halo) { ctx.strokeStyle = C.bg; ctx.lineWidth = 3.5; ctx.lineJoin = "round"; ctx.strokeText(s, x, y); }
    ctx.fillStyle = fill; ctx.fillText(s, x, y);
  };
  // Chapter axis, the unwritten stretch and the reader's place (horizontal drawings).
  function furniture(sc, { axis = true } = {}) {
    const { P, tc, gaps, total, uMin, uMax, colW } = sc;
    for (const g of gaps) {
      const a = P(g.t0, uMin - 10), b = P(g.t1, uMax + 10);
      const from = prep.chapters[g.before] + 1, to = prep.chapters[g.after] - 1;
      const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2;
      ctx.fillStyle = C.bg; ctx.fillRect(cx - 64, cy - 30, 128, 60);
      text(`Chapters ${from}–${to}`, cx, cy - 10, '600 15px "Newsreader"', C.ink, "center", false);
      text("not written yet", cx, cy + 10, 'italic 15px "Newsreader"', ink(0.85), "center", false);
    }
    if (axis) {
      const y = P(0, uMax + 22)[1];
      for (let i = 0; i < prep.nC; i++) {
        const ch = prep.chapters[i];
        const x = P(tc[i], 0)[0];
        if (x < -20 || x > W + 20) continue;
        const major = ch % 10 === 0 || i === 0 || i === prep.nC - 1 || colW > 40;
        ctx.fillStyle = ink(major ? 0.9 : 0.4); ctx.fillRect(x - 0.5, y, 1, major ? 7 : 4);
        if (major && !(ch % 10 === 0 && i > prep.nC - 5 && i !== prep.nC - 1 && colW < 40)) text(String(ch), x, y + 18, '13px "Newsreader"', i === prep.nC - 1 ? C.accent : ink(0.85), "center", false);
      }
    }
    const e0 = P(total, uMin - 16), e1 = P(total, uMax + 16);
    ctx.fillStyle = C.accent; ctx.fillRect(e0[0], Math.max(0, e0[1]), 1.5, Math.min(H, e1[1]) - Math.max(0, e0[1]));
  }
  const boxes = [];
  const free = (x, y, w, h) => { const b = [x, y, x + w, y + h]; if (boxes.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) return false; boxes.push(b); return true; };
  const endU = (sc, l) => sc.geom.get(l.id).pos[prep.nC - 1];
  const picked = prep.lines.filter((l) => l.names.length > 1 && l !== prep.hero).sort((a, b) => b.w - a.w)[0] ?? prep.lines.filter((l) => l !== prep.hero).sort((a, b) => b.w - a.w)[0];

  if (FRAME === 1 || FRAME === 3) {
    const whole = FRAME === 1;
    let sc;
    if (PHONE) {
      const top = whole ? 200 : 150, gapW = 64;
      const lane = whole ? (W - 36) / prep.lines.length : 0.62, colW = (H - top - 40 - gapW) / prep.nC;
      sc = buildScene(prep, { colW, gapW, lane, slot: lane * 1.7, thick: whole ? 0.75 : 0.6, vertical: true, ox: 0, oy: top });
      sc.o.ox = 16 - sc.uMin;
      drawWeave(sc, { dim: whole ? 1 : 0.3, sel: whole ? null : picked, halo: 1.2 });
      const g = sc.gaps[0];
      if (g) { const y = sc.o.oy + (g.t0 + g.t1) / 2; ctx.fillStyle = C.bg; ctx.fillRect(whole ? W / 2 - 110 : 8, y - 12, whole ? 220 : 150, 24); text(`${prep.chapters[g.before] + 1}–${prep.chapters[g.after] - 1} not written yet`, whole ? W / 2 : 14, y, 'italic 14px "Newsreader"', C.ink, whole ? "center" : "left", false); }
      ctx.fillStyle = C.accent; ctx.fillRect(0, sc.o.oy + sc.total, whole ? W : 170, 1.5);
      text(`chapter ${lastCh}: you are here`, 16, sc.o.oy + sc.total + 16, '600 14px "Newsreader"', C.accent, "left", false);
    } else {
      const left = 46, right = whole ? 200 : 60, gapW = 150;
      const lane = whole ? 3 : 1.75;
      sc = buildScene(prep, { colW: (W - left - right - gapW) / prep.nC, gapW, lane, slot: whole ? 5 : 3.4, thick: whole ? 1 : 0.8, ox: left, oy: 0 });
      const availTop = whole ? 96 : 118, availBot = whole ? H - 62 : H * 0.56;
      sc.o.oy = availTop + (availBot - availTop - (sc.uMax - sc.uMin)) / 2 - sc.uMin;
      drawWeave(sc, { dim: whole ? 1 : 0.3, sel: whole ? null : picked, halo: whole ? 2 : 1.4 });
      furniture(sc);
      if (whole) {
        // Names at the loose ends: who is on the page now first, then the heaviest lines.
        const xe = sc.P(sc.total, 0)[0];
        const cands = prep.lines.slice().sort((a, b) => (b.state[prep.nC - 1] === 2) - (a.state[prep.nC - 1] === 2) || (b.last >= prep.nC - 6) - (a.last >= prep.nC - 6) || b.w - a.w);
        let n = 0;
        for (const l of cands) {
          if (n > 44) break;
          const y = sc.P(0, endU(sc, l))[1];
          const now = l.state[prep.nC - 1] === 2;
          const font = `${now ? "600 " : "italic "}${l === prep.hero ? 15 : 12.5}px "Newsreader"`;
          if (!free(xe + 8, y - 6.5, 190, 13)) continue;
          text(l.name.length > 30 ? `${l.name.slice(0, 28)}…` : l.name, xe + 9, y, font, now ? C.ink : ink(0.72), "left", false); n++;
        }
        // Names where the heaviest early lines begin; a renamed line starts under its first description.
        boxes.push([0, 0, 560, 250]);
        for (const l of prep.lines.filter((x) => x.first < prep.nC - 34).sort((a, b) => b.w - a.w).slice(0, 26)) {
          const g = sc.geom.get(l.id);
          const p = sc.P(sc.st[g.s0], g.U[0]);
          const s = l.names[0].name;
          ctx.font = 'italic 12.5px "Newsreader"';
          const w = ctx.measureText(s).width;
          if (!free(p[0] - w - 8, p[1] - 7, w + 8, 14)) continue;
          text(s, p[0] - 5, p[1], 'italic 12.5px "Newsreader"', C.ink, "right");
          ctx.fillStyle = C.ink; ctx.beginPath(); ctx.arc(p[0], p[1], 2, 0, 7); ctx.fill();
        }
      }
    }
    if (whole) {
      add(`<h1>The story so far,<br>as one drawing</h1><p class="lede">${esc(manifest.title)}, chapters 1 to ${NUM(pos)}. Every line is a person, a place or a group. It begins where the book first names it, runs bold while it is on the page beside whatever shares the page, and thins when the book stops mentioning it. The drawing ends where you stopped reading.</p>`, PHONE ? "left:16px;right:16px;top:14px" : "left:46px;top:28px");
      if (!PHONE) add(`<p class="key"><b>Bold</b> on the page &nbsp; <b style="font-weight:400">fine</b> not mentioned &nbsp; white: people &nbsp; <span style="color:${C.cool}">blue: places and groups</span> &nbsp; <span class="acc">yellow: where you are</span></p>`, `left:46px;bottom:14px`);
    } else {
      // One line chosen: its life left to right, its story so far beside it.
      const e = picked.e, syn = synopsisFor(e);
      const was = picked.names.length > 1 ? ` First called “${esc(picked.names[0].name)}”; named in chapter ${picked.names[1].chapter}.` : "";
      add(`<h1><span class="acc">${esc(e.name)}</span></h1><p class="lede">One line chosen, the rest set back.${was} On the page in ${picked.on} chapters, from ${e.intro} to ${e.lastSeen}.</p>`, PHONE ? "left:182px;right:12px;top:12px" : "left:46px;top:24px");
      const cols = syn.pieces.map((p) => `<section><h2>Chapters ${p.from}–${p.to}</h2><p>${esc(plain(p.text))}</p></section>`);
      if (syn.uncovered.length) cols.push(`<section><h2>Since then</h2>${syn.uncovered.slice(-4).map((f) => `<p>Ch ${f.chapter}. ${esc(plain(f.text))}</p>`).join("")}</section>`);
      add(cols.join(""), PHONE ? "left:182px;right:12px;top:170px;bottom:0;overflow:hidden" : `top:${Math.round(H * 0.6)}px;bottom:0;overflow:hidden`).className = "cols";
    }
  } else {
    // Close views: a stretch of chapters (2) and the loose end at the reader's chapter (4).
    const stretch = FRAME === 2;
    const colW = stretch ? 124 : 62, lane = 17, slot = 19;
    const firstRename = Math.min(...prep.lines.filter((l) => l.names.length > 1).map((l) => l.names[1].col), prep.nC - 1);
    const c0 = stretch ? Math.max(0, firstRename - 2) : prep.nC - 1;
    const sc0 = buildScene(prep, { colW, gapW: 150, lane, slot, thick: 1.5, hold: 0.16, ox: 0, oy: 0 });
    const ox = stretch ? 18 - (sc0.tc[c0] - colW / 2) : (PHONE ? W * 0.5 : W * 0.6) - sc0.total;
    const cols = stretch ? [c0, Math.min(prep.nC - 1, c0 + 10)] : [prep.nC - 1, prep.nC - 1];
    let mid = 0; for (let i = cols[0]; i <= cols[1]; i++) mid += sc0.L.centre[i] / (cols[1] - cols[0] + 1);
    const sc = buildScene(prep, { colW, gapW: 150, lane, slot, thick: 1.5, hold: 0.16, ox, oy: H / 2 + 30 - mid, tLo: -ox - 200, tHi: -ox + W + 200 });
    drawWeave(sc, { halo: 3 });
    furniture(sc, { axis: false });
    const xEnd = sc.P(sc.total, 0)[0];
    for (const l of prep.lines) {
      const cl = centreline(sc, l);
      if (cl.n < 2) continue;
      const yEnd = cl.Y[cl.n - 1];
      const on = l.state[prep.nC - 1] === 2;
      if (stretch) {
        if (cl.X[0] > W || Math.min(cl.Y[0], yEnd) > H + 40 || Math.max(cl.Y[0], yEnd) < -40) continue;
        const fill = l.type === "character" ? C.ink : C.cool;
        const runs = [];
        const visible = l.names.filter((nm, k) => k === 0 || sc.P(sc.tc[nm.col], 0)[0] < W);
        const startName = visible.filter((nm) => sc.P(sc.tc[nm.col], 0)[0] <= 30).pop() ?? visible[0];
        for (const nm of visible.slice(visible.indexOf(startName))) runs.push({ text: nm === startName ? nm.name : `◆ ${nm.name}`, font: '600 14px "Newsreader"', fill: nm === startName ? fill : C.accent, atX: Math.max(22, sc.P(sc.tc[nm.col] - colW * 0.4, 0)[0]), after: 9 });
        const piece = l.e.pieces.filter((p) => p.from <= prep.chapters[cols[1]] && p.to >= prep.chapters[cols[0]]).sort((a, b) => (a.to - a.from) - (b.to - b.from))[0];
        if (piece) runs.splice(1, 0, { text: plain(piece.text), font: 'italic 12.5px "Newsreader"', fill: l.type === "character" ? ink(0.82) : cool(0.85), after: 12 });
        typeAlong(ctx, cl, runs, { lift: 4.5, halo: C.bg, haloWidth: 3 });
      } else if (yEnd > 70 && yEnd < H - 20) {
        const slotFact = l.e.slots.get("status") ?? l.e.slots.get("location") ?? l.e.slots.get("role");
        const note = on ? "" : l.on ? `  last on the page ch ${l.e.lastSeen}` : `  last mentioned ch ${l.e.lastSeen}`;
        text(l.name.length > 34 ? `${l.name.slice(0, 32)}…` : l.name, xEnd + 12, yEnd, `${on ? "600 14px" : "italic 12.5px"} "Newsreader"`, on ? C.ink : ink(0.74), "left", false);
        if (!PHONE) {
          ctx.font = `${on ? "600 14px" : "italic 12.5px"} "Newsreader"`;
          const w = ctx.measureText(l.name.length > 34 ? `${l.name.slice(0, 32)}…` : l.name).width;
          const more = on && slotFact ? plain(slotFact.text) : note;
          text(more.length > 78 ? `${more.slice(0, 76)}…` : more, xEnd + 22 + w, yEnd, '12.5px "Newsreader"', on ? ink(0.8) : ink(0.5), "left", false);
        }
      }
    }
    if (stretch) {
      for (let i = cols[0]; i <= cols[1]; i++) { const x = sc.P(sc.tc[i], 0)[0]; if (x < W) text(`ch ${prep.chapters[i]}`, x, H - 16, '13px "Newsreader"', ink(0.8), "center"); }
      add(`<p class="lede" style="max-width:26em"><b>Chapters ${prep.chapters[cols[0]]} to ${prep.chapters[cols[1]]}, close up.</b> Each line is written in its own story for the stretch. <span class="acc">◆</span> marks the chapter where a description becomes a name.</p>`, `right:${PHONE ? 12 : 30}px;top:14px;left:${PHONE ? 12 : "auto"}px;background:${C.bg};padding:6px 10px`);
    } else {
      add(`<p class="big">You stopped <span class="acc">here</span>.</p><p class="lede">Chapter ${NUM(pos)} of ${NUM(manifest.last_chapter)}. Every line ends loose at the last thing you read. Nothing past this edge has been downloaded, so nothing is drawn. Read on and the lines go on.</p>`, PHONE ? `left:12px;right:12px;top:10px;background:${C.bg}` : `left:46px;top:24px;background:${C.bg};padding:4px 12px 10px 0`);
    }
  }
  document.documentElement.dataset.cwReady = "1";
}
