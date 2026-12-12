// The Score, pass 2. The reader's book is a full score that stops at their chapter. On opening, that chapter's
// bar fills the sheet and one part is already lifted off it, with the whole fact under the note that produced
// it. All data comes through core/wiki.js; nothing about the story is written in this file.
import { Wiki, position } from "../../core/wiki.js";
import { renderRefs } from "../../core/gate.js";
import { buildModel, liftedOf, duetOf, partOf, castByKind, KINDS, KIND_MANY, KIND_ONE } from "./model.js";
import { compose } from "./compose.js";
import { BEAT, LEAD, TAIL_SOLO, TAIL_ALL } from "./synth.js";
import * as A from "./audio.js";
import * as E from "./engrave.js";

const { esc, f1, BLUE, INK, SOFT, DEFS } = E;
const SID = "lotm";
const qs = new URLSearchParams(location.search);
const FRAME = qs.has("frame") ? Math.min(4, Math.max(1, Number.parseInt(qs.get("frame"), 10) || 1)) : 0;
const PLAY = qs.get("play");
const STILL = FRAME > 0;
const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
const app = document.getElementById("app");
const W = innerWidth, H = innerHeight, PHONE = W < 700;
let readySet = false;
const ready = () => { if (readySet) return; readySet = true; requestAnimationFrame(() => requestAnimationFrame(() => { document.documentElement.dataset.cwReady = "1"; })); };

const wiki = new Wiki("../../data");
const man = await wiki.open(SID);
const FIRST = man.first_chapter ?? 1, TOTAL = man.last_chapter;
let pos = position.get(SID), M = null;
async function load(n) {
  M = compose(buildModel(await wiki.at(n), man));
  pos = n;
}
const partHref = (id) => `#/e/${encodeURIComponent(id)}`;
const duetHref = (a, b) => `#/duet/${encodeURIComponent(a)}/${encodeURIComponent(b)}`;
const plain = (t) => renderRefs(t, M.view, (e, label) => esc(label), esc);
// A fact as prose: its subject's name links to the part, every other name opens the pair as a duet.
const prose = (t, subj) => renderRefs(t, M.view, (e, label) => (subj && e.id !== subj.id
  ? `<a class="nm" href="${duetHref(subj.id, e.id)}" title="Read together">${esc(label)}</a>`
  : `<a class="nm" href="${partHref(e.id)}">${esc(label)}</a>`), esc);
const barAt = (n) => { let b = null; for (const x of M.bars) if (x.ch <= n) b = x; return b; };
// A name cut to a width at a given font, with an ellipsis; the full name stays in a <title> and on the strip.
const measure = document.createElement("canvas").getContext("2d");
function fit(name, px, font) {
  measure.font = font;
  if (measure.measureText(name).width <= px) return name;
  let s = name;
  while (s.length > 3 && measure.measureText(`${s}…`).width > px) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}
const fmt = (n) => n.toLocaleString("en-US");
const chev = (dir) => `<svg width="14" height="22" viewBox="0 0 14 22" aria-hidden="true"><path d="${dir < 0 ? "M11,2 L3,11 L11,20" : "M3,2 L11,11 L3,20"}" fill="none" stroke="currentColor" stroke-width="2"/></svg>`;
const beatX = (k, n, x0, x1) => x0 + ((k + 0.5) / n) * (x1 - x0);

// ---------- routes ----------
function parse() {
  const raw = location.hash.replace(/^#/, "") || "/";
  const [path, query = ""] = raw.split("?");
  const p = path.split("/").filter(Boolean);
  const q = new URLSearchParams(query);
  if (p[0] === "e" && p[1]) return { name: "part", id: decodeURIComponent(p[1]), story: p[2] === "story", depth: 2 };
  if (p[0] === "duet" && p[1] && p[2]) return { name: "duet", a: decodeURIComponent(p[1]), b: decodeURIComponent(p[2]), depth: 3 };
  if (p[0] === "ch" && /^\d+$/.test(p[1] ?? "")) return { name: "sheet", n: Number(p[1]), v: q.get("v"), k: q.has("k") ? Number(q.get("k")) : null, depth: 1 };
  if (p[0] === "index") return { name: "parts", q: q.get("q") ?? "", depth: 1 };
  return { name: "sheet", n: null, v: null, k: null, depth: 0 };
}

// ---------- pages ----------
let cur = null; // { route, page, ... } of the page on screen
async function go(route, { dir = 0, from = null } = {}) {
  stopTwice();
  const page = document.createElement("div");
  page.className = "page";
  const st = { route, page };
  if (pos == null) onboarding(page, st);
  else if (route.name === "sheet") sheetPage(page, st, route);
  else if (route.name === "part") partPage(page, st, route);
  else if (route.name === "duet") duetPage(page, st, route);
  else partsPage(page, st, route.q);
  const old = cur?.page;
  app.querySelector("#stage").appendChild(page);
  cur = st;
  st.mounted?.();
  if (old) {
    if (RM || STILL || dir === 0) old.remove();
    else {
      // a page turn: the new page slides over from the turning side
      const k = dir > 0 ? 1 : -1;
      page.animate([{ transform: `translateX(${k * 34}%)`, opacity: 0.3 }, { transform: "none", opacity: 1 }], { duration: 380, easing: "cubic-bezier(.2,.75,.2,1)" });
      old.animate([{ transform: "none", opacity: 1 }, { transform: `translateX(${-k * 10}%)`, opacity: 0 }], { duration: 380, easing: "cubic-bezier(.4,0,.6,1)" }).onfinish = () => old.remove();
    }
  }
  if (st.after) st.after(from);
}

// ======================= the sheet: one bar at performance scale, one part lifted =======================
function sheetGeo(bar, endsAt) {
  const n = bar.n;
  let staves = [...bar.staves];
  // A phone page holds at most 11 staves; past that, voices with a single cue share one line.
  let shared = [];
  const cap = PHONE ? 11 : 13;
  if (staves.length > cap) {
    const ones = staves.filter((v) => !bar.full.has(v) && bar.all.get(v) === 1 && v !== bar.lead);
    shared = ones.slice(0, staves.length - cap + 1);
    staves = staves.filter((v) => !shared.includes(v));
  }
  const rows = staves.map((v) => ({ v, cl: E.clefOf(bar.band.get(v)) }));
  if (shared.length) rows.push({ v: null, vs: shared, shared: true });
  const g = { n, rows, shared, endsAt };
  // the reader's chapter lies past this bar, across a stretch not written yet: a band for it after the bar
  g.gapAfter = endsAt > bar.ch ? { from: bar.ch + 1, to: endsAt } : null;
  const band = g.gapAfter ? 30 : 0;
  if (PHONE) {
    g.headH = 64;
    g.stackY = 72; g.stackH = 58;
    g.paperY = 136;
    g.dockY = H - 66;
    g.x0 = 142; g.x1 = W - 20; g.nameR = 126;
    const top = g.paperY + 38;
    const room = Math.max(170, Math.min(300, H - 590 + 250 - band));
    g.rowH = Math.max(20, Math.min(30, room / rows.length));
    g.s = Math.min(3.4, g.rowH / 7.4);
    rows.forEach((r, i) => { r.yb = top + i * g.rowH + g.rowH * 0.5 + 2 * g.s; });
    g.ensTop = top - 6; g.ensBot = top + rows.length * g.rowH + 4;
    g.paperH = g.ensBot - g.paperY + 8;
    g.bandY = g.paperY + g.paperH + 4;
    g.lift = { x0: 14, x1: W - 14, s: 7, nx0: g.x0, nx1: g.x1 };
    g.lift.nameY = g.paperY + g.paperH + band + 30;
    g.lift.yb = g.lift.nameY + 46;
    g.readY = g.lift.yb + 22;
    g.readB = g.dockY - 6;
  } else {
    g.headH = 96;
    g.paperY = 112;
    g.x0 = 920; g.x1 = W - 70; g.nameR = 868;
    const top = g.paperY + 52;
    g.rowH = Math.max(28, Math.min(40, 350 / rows.length));
    g.s = Math.min(6, g.rowH / 6.6);
    rows.forEach((r, i) => { r.yb = top + i * g.rowH + g.rowH * 0.5 + 2 * g.s; });
    g.ensTop = top - 8; g.ensBot = top + rows.length * g.rowH + 6;
    g.paperH = g.ensBot - g.paperY + 10;
    g.left = { x0: 48, x1: 660, y0: g.paperY, y1: g.paperY + g.paperH };
    g.bandY = g.paperY + g.paperH + 4;
    g.lift = { x0: 64, x1: W - 64, s: 9, nx0: 200, nx1: W - 90 };
    g.lift.nameY = g.paperY + g.paperH + band + 44;
    g.lift.yb = g.lift.nameY + 58;
    g.readY = g.lift.yb + 44;
    g.readB = H - 16;
  }
  for (const r of g.rows) r.y = r.yb - 2 * g.s;
  return g;
}

// One staff row of the ensemble: ink (in place) and its impression (lifted). Notes carry data-k for the bite.
function drawRow(o, bar, g, r, lifted) {
  const { s } = g;
  const ink = [], grv = [];
  if (r.shared) {
    const y = r.yb - 2 * s;
    E.line(ink, g.x0 - 8, y, g.x1, y, 0.6, "#8a8170");
    for (const v of r.vs) for (const nt of v.byBar.get(bar.ch) ?? []) E.head(ink, beatX(nt.k, g.n, g.x0, g.x1), y, s, { cue: true, color: "#4a443a", extra: ` data-k="${nt.k}"` });
    E.txt(ink, g.nameR, y + 5, `<tspan font-style="italic">everyone else</tspan> <tspan fill="${SOFT}">${r.vs.length}</tspan>`, `text-anchor="end" font-size="${PHONE ? 14 : 15}"`);
    o.push(`<g class="row shared">${ink.join("")}</g>`);
    return;
  }
  const v = r.v;
  const notes = v.byBar.get(bar.ch) ?? [];
  const enters = v.enterBar === bar.ch;
  const firstX = notes.length ? beatX(notes[0].k, g.n, g.x0, g.x1) : g.x0;
  const sx = enters ? firstX - 3.4 * s : g.x0 - 3.6 * s;
  E.staff(ink, sx, g.x1, r.yb, s, PHONE ? 0.6 : 0.75);
  E.clef(ink, r.cl.c, sx + 0.2 * s, r.yb, s * 0.92, r.cl.oct);
  E.groove(grv, sx, g.x1, r.yb, s);
  for (const nt of notes) {
    const x = beatX(nt.k, g.n, g.x0, g.x1);
    const one = [];
    const at = E.note(one, x, r.yb, s, nt.midi, r.cl, { own: nt.own, open: nt.open });
    ink.push(`<g class="nt" data-k="${nt.k}" data-own="${nt.own ? 1 : 0}" style="transform-origin:${f1(x)}px ${f1(at.y)}px">${one.join("")}</g>`);
    E.pit(grv, x, at.y, s, !nt.own);
    nt.y = at.y; nt.x = x;
  }
  const isL = v === lifted;
  const fs = PHONE ? 15 : 16;
  const label = esc(fit(v.name, g.nameR - (PHONE ? 8 : 690), `italic ${fs}px "Old Standard TT"`));
  E.txt(o, g.nameR, r.yb - 2 * s + 5, `${label}<title>${esc(v.name)}</title>`, `text-anchor="end" font-size="${fs}" font-style="italic" class="rname${isL ? " lifted" : ""}" data-v="${esc(v.id)}"`);
  o.push(`<g class="row${isL ? " up" : ""}" data-v="${esc(v.id)}"><g class="ink">${ink.join("")}</g><g class="grv">${grv.join("")}</g></g>`);
}

// The stems that join each full note to its cues, one per beat.
function drawStems(o, bar, g) {
  for (const b of bar.beats) {
    const ys = [];
    for (const r of g.rows) {
      if (r.shared) { if (r.vs.some((v) => v === b.subj || b.others.includes(v))) ys.push(r.yb - 2 * g.s); continue; }
      const nt = (r.v.byBar.get(bar.ch) ?? []).find((x) => x.k === b.k);
      if (nt) ys.push(nt.y);
    }
    if (ys.length < 2) continue;
    const x = beatX(b.k, g.n, g.x0, g.x1);
    o.push(`<line class="join" data-k="${b.k}" x1="${f1(x)}" y1="${f1(Math.min(...ys))}" x2="${f1(x)}" y2="${f1(Math.max(...ys))}" stroke="#6f6553" stroke-width="${PHONE ? 0.7 : 0.9}" opacity=".55"/>`);
  }
}

// The earlier sheets as two (or more) stacks of inked edges, with a clean cut at every unwritten stretch.
function drawStacks(o, bar, g, upto) {
  const spans = [];
  for (const sp of M.spans) {
    if (sp.type === "gap") { if (sp.from < upto) spans.push({ gap: true, from: sp.from, to: Math.min(sp.to, upto - 1) }); continue; }
    const chs = sp.chs.filter((c) => c < upto);
    if (chs.length) spans.push({ chs });
  }
  while (spans.length && spans[spans.length - 1].gap) spans.pop();
  const bars = spans.reduce((a, s) => a + (s.chs?.length ?? 0), 0);
  if (!bars) return [];
  const cuts = spans.filter((s) => s.gap).length;
  const y0 = g.stackY, h = g.stackH;
  const per = Math.min(0.9, (h - cuts * 20 - 4) / bars);
  let y = y0 + 2;
  const out = [];
  const xl = PHONE ? 92 : g.x0 - 40, xr = PHONE ? W - 10 : g.x1 + 10;
  spans.forEach((sp) => {
    if (sp.gap) {
      E.txt(o, (xl + xr) / 2, y + 15, `${sp.from === sp.to ? sp.from : `${sp.from}–${sp.to}`} not written yet`, `text-anchor="middle" font-size="15" font-style="italic" fill="${SOFT}"`);
      y += 20;
      return;
    }
    // a stack of earlier sheets seen edge-on: paper, with a fine line for every sheet in it
    const top = y, hh = Math.max(4, sp.chs.length * per);
    o.push(`<rect x="${f1(xl)}" y="${f1(top)}" width="${f1(xr - xl)}" height="${f1(hh)}" fill="#f8f4ea" stroke="#cfc4ac" stroke-width=".6"/>`);
    const step = Math.max(1, Math.ceil(1.6 / Math.max(per, 0.01)));
    for (let i = step; i < sp.chs.length; i += step) {
      const yy = top + i * per;
      o.push(`<line x1="${f1(xl + 1)}" y1="${f1(yy)}" x2="${f1(xr - 1)}" y2="${f1(yy)}" stroke="#a89d84" stroke-width=".45" opacity=".55"/>`);
    }
    y = top + hh;
    E.txt(o, xl - 8, (top + y) / 2 + 5, `${sp.chs[0]}–${sp.chs[sp.chs.length - 1]}`, `text-anchor="end" font-size="15" font-style="italic" fill="#3a352c" class="stacklbl" data-from="${sp.chs[0]}" data-to="${sp.chs[sp.chs.length - 1]}"`);
    out.push({ from: sp.chs[0], to: sp.chs[sp.chs.length - 1], y0: top, y1: y });
    y += 2;
  });
  return out;
}

// The earlier music on the desktop's left page: tight systems, interrupted cleanly at every unwritten stretch.
function drawEarlier(o, bar, g) {
  const blocks = [];
  for (const sp of M.spans) {
    if (sp.type === "gap") { if (sp.from < bar.ch) blocks.push({ gap: sp }); continue; }
    const chs = sp.chs.filter((c) => c < bar.ch);
    for (let i = 0; i < chs.length; i += 45) blocks.push({ chs: chs.slice(i, i + 45) });
  }
  while (blocks.length && blocks[blocks.length - 1].gap) blocks.pop();
  if (!blocks.length) { E.txt(o, g.left.x0, g.left.y0 + 40, "This is the first bar: there is no earlier music yet.", `font-size="16" font-style="italic" fill="${SOFT}"`); return; }
  const sysBlocks = blocks.filter((b) => b.chs);
  let last = null;
  const gapH = 30;
  const avail = g.left.y1 - g.left.y0 - (blocks.length - sysBlocks.length) * gapH;
  const sysH = Math.min(150, avail / sysBlocks.length);
  let y = g.left.y0;
  const lx0 = g.left.x0 + 128, lx1 = g.left.x1;
  for (const b of blocks) {
    if (b.gap) {
      E.line(o, g.left.x0, y + 6, lx1, y + 6, 0.7, "#b3a98f");
      E.txt(o, (g.left.x0 + lx1) / 2, y + 22, `${b.gap.from === b.gap.to ? b.gap.from : `${b.gap.from}–${b.gap.to}`} not written yet`, `text-anchor="middle" font-size="14" font-style="italic" fill="${SOFT}"`);
      y += gapH;
      continue;
    }
    const fams = castByKind(M, b.chs, { character: 3, item: 0, group: 1, place: 1, concept: 0, event: 0 });
    const vs = fams.flatMap((f) => f.rows);
    const rest = fams.flatMap((f) => f.rest);
    const rowsN = vs.length + 1;
    const rh = (sysH - 24) / rowsN;
    const s = Math.min(2.4, rh / 6);
    const bw = (lx1 - lx0) / b.chs.length;
    E.txt(o, lx0, y + 11, `${b.chs[0]}`, `font-size="12" font-style="italic" fill="#4a443a"`);
    E.txt(o, lx1, y + 11, `${b.chs[b.chs.length - 1]}`, `text-anchor="end" font-size="12" font-style="italic" fill="#4a443a" class="sysend" data-to="${b.chs[b.chs.length - 1]}"`);
    last = { x0: lx0, y0: y + 14, x1: lx1, y1: y + sysH - 6 };
    vs.forEach((v, i) => {
      const yb = y + 18 + i * rh + rh / 2 + 2 * s;
      const fx = Math.max(lx0, lx0 + (b.chs.findIndex((c) => v.byBar.has(c)) * bw));
      E.staff(o, fx, lx1, yb, s, 0.45);
      E.txt(o, lx0 - 8, yb - 2 * s + 4, esc(v.name.length > 17 ? `${v.name.slice(0, 16).trimEnd()}…` : v.name), `text-anchor="end" font-size="12" font-style="italic"`);
      b.chs.forEach((c, ci) => {
        for (const nt of v.byBar.get(c) ?? []) {
          const x = lx0 + ci * bw + ((nt.k + 0.5) / nt.n) * bw;
          const yy = yb - 2 * s - Math.max(-2.6, Math.min(2.6, (nt.midi - 69) / 5)) * s;
          o.push(`<circle cx="${f1(x)}" cy="${f1(yy)}" r="${f1(nt.own ? s * 0.55 : s * 0.32)}" fill="${nt.own ? INK : "#6d6553"}"/>`);
        }
      });
    });
    const ly = y + 18 + vs.length * rh + rh / 2;
    E.line(o, lx0, ly, lx1, ly, 0.5, "#8a8170");
    E.txt(o, lx0 - 8, ly + 4, `<tspan font-style="italic">everyone else</tspan>`, `text-anchor="end" font-size="12" fill="#4a443a"`);
    b.chs.forEach((c, ci) => {
      const bx = lx0 + (ci + 1) * bw;
      E.line(o, bx, y + 16, bx, ly + 3, 0.35, "#9a917d");
      let cnt = 0;
      for (const v of rest) cnt += v.byBar.get(c)?.length ?? 0;
      if (cnt) o.push(`<rect x="${f1(lx0 + ci * bw + bw * 0.2)}" y="${f1(ly - Math.min(5, cnt * 0.6))}" width="${f1(bw * 0.6)}" height="${f1(Math.min(10, cnt * 1.2))}" fill="#c4baa3"/>`);
      o.push(`<rect class="hit edgehit" data-ch="${c}" x="${f1(lx0 + ci * bw)}" y="${f1(y + 14)}" width="${f1(bw)}" height="${f1(ly - y - 8)}" fill="transparent"><title>bar ${c}</title></rect>`);
    });
    y += sysH;
  }
  return last;
}

function sheetPage(page, st, route) {
  const target = route.n ?? pos;
  const bar = barAt(Math.min(target, pos));
  st.kind = "sheet";
  if (!bar) {
    page.innerHTML = `<div class="col"><div class="sc meta">${esc(man.title)}</div><h1 class="ttl">Nothing is written yet</h1>
      <p class="lede">This wiki has not written any chapter up to chapter ${pos} yet, so the score is still blank.</p>${bookmarkForm(pos)}</div>`;
    return;
  }
  const isCurrent = bar === M.bars[M.bars.length - 1] || bar === barAt(pos);
  const lifted = (route.v && M.voices.get(route.v)?.byBar.has(bar.ch)) ? M.voices.get(route.v) : liftedOf(bar);
  const g = sheetGeo(bar, target);
  st.bar = bar; st.g = g; st.lifted = lifted; st.isCurrent = bar === barAt(pos);
  const o = [];
  // paper, the stacks behind it, the bar itself
  const stacks = PHONE ? drawStacks(o, bar, g, bar.ch) : [];
  if (!PHONE) st.lastSys = drawEarlier(o, bar, g);
  const px = PHONE ? 6 : g.x0 - 250, pw = PHONE ? W - 12 : g.x1 - px + 40;
  o.push(`<rect id="paper" x="${px}" y="${g.paperY}" width="${pw}" height="${f1(g.paperH)}" fill="#fbf8f0" stroke="#e0d6c0" stroke-width=".8"/>`);
  const head = [];
  E.txt(head, px + 14, g.paperY + 24, `<tspan font-weight="700">${bar.ch}</tspan>  <tspan font-style="italic">${esc(bar.title)}</tspan>`, `font-size="${PHONE ? 16 : 18}"`);
  o.push(head.join(""));
  const rowsO = [];
  for (const r of g.rows) drawRow(rowsO, bar, g, r, lifted);
  const stemsO = [];
  drawStems(stemsO, bar, g);
  o.push(`<g id="stems">${stemsO.join("")}</g><g id="ens">${rowsO.join("")}</g>`);
  const sTop = Math.min(...g.rows.map((r) => r.yb - 4 * g.s)), sBot = Math.max(...g.rows.map((r) => r.yb));
  E.finalBar(o, g.x1 + 6, sTop, sBot, g.s);
  // the reader's stop: blue pencil from the chapter number down the final barline (only where the bar is theirs)
  const stopX = g.x1 + 6;
  if (st.isCurrent && !g.gapAfter) E.pencilStop(o, stopX + (PHONE ? 2 : 4), PHONE ? 50 : 64, sBot + 4, ` id="stop"`);
  if (st.isCurrent && g.gapAfter) {
    // the bar ends at its own barline; a clean band says what is missing, and the reader's stop comes after it
    const gy = g.bandY, gx1 = PHONE ? W - 10 : g.x1 + 10;
    const gtxt = `${g.gapAfter.from === g.gapAfter.to ? `Chapter ${g.gapAfter.from} is` : `Chapters ${g.gapAfter.from}–${g.gapAfter.to} are`} not written yet`;
    E.line(o, PHONE ? 16 : g.x0 - 236, gy + 2, gx1 - 14, gy + 2, 0.8, "#b3a98f");
    E.txt(o, gx1 - 18, gy + 21, esc(gtxt), `text-anchor="end" font-size="15" font-style="italic" fill="${SOFT}"`);
    E.pencilStop(o, gx1, PHONE ? 50 : 64, gy + 26, ` id="stop"`);
  }
  const hitH = g.ensBot - g.ensTop;
  const svg = `<svg id="sheet" width="${W}" height="${H}" style="position:absolute;left:0;top:0">${DEFS}${o.join("")}
    <rect id="enshit" x="${PHONE ? 0 : g.x0 - 260}" y="${f1(g.ensTop)}" width="${PHONE ? W : W - g.x0 + 260}" height="${f1(hitH)}" fill="transparent" style="cursor:pointer;touch-action:none"/>
    ${PHONE ? stacks.map((s) => `<rect class="hit edgehit" data-ch="${s.to}" x="0" y="${f1(s.y0 - 4)}" width="${W}" height="${f1(Math.max(14, s.y1 - s.y0 + 8))}" fill="transparent"/>`).join("") : ""}</svg>
    <svg id="pen" width="${W}" height="${H}" style="position:absolute;left:0;top:0;pointer-events:none">${DEFS}<g id="penin"></g></svg>`;
  const headHtml = PHONE
    ? `<div class="hd" style="left:16px;top:10px;right:84px"><div class="ttl" style="font-size:21px;line-height:1.15">${esc(man.title)}</div>
        <div style="font-size:16px;margin-top:2px">${st.isCurrent ? "Read through chapter" : `Bar ${bar.ch}, before your chapter`}</div></div>
       <button class="stopbtn" data-act="bookmark" aria-label="Change your chapter" style="right:6px;top:6px"><span>${pos}</span></button>`
    : `<div class="hd" style="left:56px;top:22px"><div class="ttl" style="font-size:34px;line-height:1.1">${esc(man.title)}</div>
        <div style="font-size:18px;margin-top:4px">${st.isCurrent ? "Read through chapter" : `Bar ${bar.ch}, before your chapter at`} <button class="stopbtn inline" data-act="bookmark" aria-label="Change your chapter"><span>${pos}</span></button>
        <span class="it" style="color:${SOFT};font-size:16px;margin-left:10px">One bar per chapter. Touch a note to read its fact; a name to lift its part.</span></div></div>`;
  const nav = st.isCurrent ? "" : sheetNav(bar);
  page.innerHTML = `${svg}${headHtml}
    ${nav}
    <div id="liftbox" class="liftbox"></div>
    <div id="twicecap" class="twicecap" style="left:${g.lift.x0}px;right:${W - g.lift.x1}px;top:${f1(g.lift.nameY - (PHONE ? 34 : 42))}px">
      <div class="tc1">Everyone in bar ${bar.ch}</div>
      <div class="tc2"><svg width="22" height="16" aria-hidden="true"><ellipse cx="11" cy="8" rx="8.5" ry="6" transform="rotate(-12 11 8)" fill="none" stroke="${BLUE}" stroke-width="1.6"/></svg> <span id="tcname"></span></div></div>
    <div id="read" class="read" style="left:${PHONE ? 16 : 56}px;right:${PHONE ? 16 : 56}px;top:${f1(g.readY)}px;bottom:${f1(PHONE ? H - g.readB : 12)}px"></div>
    ${PHONE ? `<nav id="dock" class="dock" style="top:${g.dockY}px">
       <a class="dk" id="readpart" href="${partHref(lifted.id)}">Read this part</a>
       <button class="dk hear" data-act="twice" aria-label="Hear this part alone, then together"><span class="lbl">Hear alone, then together</span><span id="twicebar" class="twicebar"><i class="a"></i><i class="b"></i></span></button>
       <a class="dk find" href="#/index">Find</a></nav>`
    : `<div id="tools"><div class="find-wrap"><input id="find" class="find" placeholder="Find a part" aria-label="Find a part by name" autocomplete="off"><div id="finds"></div></div>
       <a class="btn" id="readpart" href="${partHref(lifted.id)}">Read this part</a>
       <button class="btn b hear" data-act="twice"><span class="lbl">Hear alone, then together</span><span id="twicebar" class="twicebar"><i class="a"></i><i class="b"></i></span></button>
       <a class="btn ghost" href="#/index">Parts</a></div>`}`;
  st.sel = null;
  liftDraw(st, lifted, 1);
  const k0 = route.k != null ? route.k : null;
  selectNote(st, k0 != null ? { k: k0 } : null);
  setLifted(st, true);
  wireSheet(page, st);
  if (!PHONE) wireFind(page);
  st.mounted = () => drawPen(st);
  st.after = (from) => {
    if (PLAY && !st.played) return;
    if (from === "lift" && !RM && !STILL) liftAnim(st, true);
  };
}
function sheetNav(bar) {
  const i = M.bars.indexOf(bar);
  const prev = M.bars[i - 1], next = M.bars[i + 1];
  const top = PHONE ? 136 + 2 : 112 + 2;
  return `<div class="sheetnav" style="top:${top}px;right:${PHONE ? 8 : 64}px">
    ${prev ? `<a class="btn ghost sq" href="#/ch/${prev.ch}" aria-label="Bar ${prev.ch}">${chev(-1)}</a>` : ""}
    ${next && next.ch <= pos ? `<a class="btn ghost sq" href="#/ch/${next.ch}" aria-label="Bar ${next.ch}">${chev(1)}</a>` : ""}
    <a class="btn ghost" href="#/" style="min-width:44px">${PHONE ? "Yours" : "Back to your chapter"}</a></div>`;
}

// The lifted strip: its own SVG, bowed by b px, so it can peel off and settle back.
function stripSVG(st, v, bow) {
  const { bar, g } = st;
  const L = g.lift;
  const s = L.s;
  const notes = v.byBar.get(bar.ch) ?? [];
  const cl = E.clefOf(bar.band.get(v));
  const top = L.yb - 4 * s - 34, h = 4 * s + 34 + 30;
  const o = [];
  const yb = L.yb - top;
  E.bowedStaff(o, L.x0, L.x1, yb, s, bow, 1);
  E.clef(o, cl.c, L.x0 + 0.4 * s, yb + E.bowAt(L.x0 + 2 * s, L.x0, L.x1, bow), s * 0.92, cl.oct);
  st.stripNotes = [];
  for (const nt of notes) {
    const x = beatX(nt.k, g.n, L.nx0, L.nx1);
    const by = E.bowAt(x, L.x0, L.x1, bow);
    const one = [];
    const at = E.note(one, x, yb + by, s, nt.midi, cl, { own: nt.own, open: nt.open });
    o.push(`<g class="sn" data-k="${nt.k}" style="transform-origin:${f1(x)}px ${f1(at.y)}px">${one.join("")}</g>`);
    st.stripNotes.push({ nt, x, y: at.y + top, own: nt.own });
  }
  E.line(o, L.x1, yb - 4 * s, L.x1, yb, 1.2);
  return { svg: `<svg width="${W}" height="${f1(h)}" style="position:absolute;left:0;top:0;overflow:visible">${DEFS}${o.join("")}</svg>`, top, h };
}
function liftDraw(st, v, bowK = 1) {
  const box = st.page.querySelector("#liftbox");
  const { bar, g } = st;
  const own = (v.byBar.get(bar.ch) ?? []).filter((n) => n.own).length;
  const cues = (v.byBar.get(bar.ch) ?? []).length - own;
  const r = stripSVG(st, v, (PHONE ? 4 : 10) * bowK);
  st.strip = r;
  box.style.top = `${f1(r.top)}px`;
  box.style.height = `${f1(r.h)}px`;
  const L = g.lift;
  const meta = PHONE
    ? `${own ? `${own} fact${own === 1 ? "" : "s"}` : "no fact of its own"}${cues ? `, ${cues} mention${cues === 1 ? "" : "s"}` : ""}`
    : `${own ? `${own} fact${own === 1 ? "" : "s"}` : "no fact of its own"}${cues ? ` and ${cues} mention${cues === 1 ? "" : "s"}` : ""} in bar ${bar.ch}`;
  const nfs = PHONE ? 25 : 34;
  const metaW = PHONE ? 150 : 420;
  const nameTxt = fit(v.name, L.x1 - L.x0 - metaW - 12, `700 ${nfs}px "Old Standard TT"`);
  box.innerHTML = `${r.svg}
    <a class="liftname" href="${partHref(v.id)}" title="${esc(v.name)}" style="left:${L.x0}px;top:${f1(L.nameY - r.top - (PHONE ? 36 : 44))}px;font-size:${nfs}px">${esc(nameTxt)}</a>
    <div class="liftmeta" style="right:${W - L.x1}px;top:${f1(L.nameY - r.top - (PHONE ? 19 : 24))}px;max-width:${metaW}px">${meta}</div>
    <div id="lifthit" style="position:absolute;left:0;right:0;top:0;bottom:0;touch-action:none;cursor:pointer"></div>`;
}

// Which fact is open: a note of the lifted part (default: its latest full note in the bar), or any beat.
function selectNote(st, want) {
  const { bar, lifted } = st;
  const mine = lifted.byBar.get(bar.ch) ?? [];
  let k = want?.k;
  if (k == null) k = ([...mine].reverse().find((n) => n.own) ?? mine[mine.length - 1])?.k ?? 0;
  st.sel = k;
  drawPen(st);
  readFact(st);
}
function drawPen(st, { dip = null } = {}) {
  const pen = st.page.querySelector("#penin");
  if (!pen) return;
  const { bar, g, lifted, sel } = st;
  const o = [];
  const x = beatX(sel, g.n, g.x0, g.x1);
  // the chosen beat in the ensemble: its joining stem in pencil
  const join = st.page.querySelector(`#stems .join[data-k="${sel}"]`);
  st.page.querySelectorAll("#stems .join").forEach((j) => { j.setAttribute("stroke", "#6f6553"); j.setAttribute("opacity", ".55"); });
  if (join) { join.setAttribute("stroke", BLUE); join.setAttribute("opacity", "1"); }
  if (st.lifting) { pen.innerHTML = ""; return; }
  o.push(`<line x1="${f1(x)}" y1="${f1(g.ensTop + 4)}" x2="${f1(x)}" y2="${f1(g.ensBot - 4)}" stroke="${BLUE}" stroke-width="1" opacity=".35"/>`);
  if (st.playX != null) o.push(playhead(st.playX, g));
  if (st.up) {
    const sn = st.stripNotes?.find((n) => n.nt.k === sel);
    if (sn) {
      E.pencilRing(o, sn.x, sn.y, sn.own ? g.lift.s * 1.25 : g.lift.s * 0.95);
      if (PHONE) {
        // the stem reaches down into the words
        const yEnd = g.readY + 12 + (dip ?? 0);
        o.push(`<path d="M${f1(sn.x)},${f1(sn.y + g.lift.s * 1.3)} L${f1(sn.x)},${f1(yEnd)} Q${f1(sn.x)},${f1(yEnd + 8)} ${f1(sn.x - 8)},${f1(yEnd + 8)} L${f1(Math.max(18, sn.x - 30))},${f1(yEnd + 8)}" fill="none" stroke="${BLUE}" stroke-width="1.6" filter="url(#pencil)" stroke-linecap="round"/>`);
      }
    }
  }
  pen.innerHTML = o.join("");
  if (!PHONE) drawColumnsPen(st);
}

// The fact under the note. Phone: one paragraph. Desktop: a column per full note of the part (latest last),
// or the chosen beat's fact when it is not one of them, each reached by a pencil stroke from its note.
function readFact(st) {
  const el = st.page.querySelector("#read");
  if (!el) return;
  const { bar, lifted, sel } = st;
  const beat = bar.beats[sel];
  if (PHONE) {
    el.innerHTML = factBlock(bar, beat, lifted, true);
    return;
  }
  const mine = (lifted.byBar.get(bar.ch) ?? []).filter((n) => n.own).slice(-3);
  const cols = mine.some((n) => n.k === sel) ? mine.map((n) => bar.beats[n.k]) : [beat];
  st.cols = cols;
  const cw = Math.min(420, (W - 112 - (cols.length - 1) * 36) / cols.length);
  el.innerHTML = `<div class="cols">${cols.map((b) => `<div class="colf${b.k === sel ? " on" : ""}" data-k="${b.k}" style="width:${f1(cw)}px">${factBlock(bar, b, lifted, b.k === sel)}</div>`).join("")}</div>`;
}
function factBlock(bar, beat, lifted, full) {
  const subj = beat.subj;
  const who = subj ? `<span class="who sc">${esc(subj.name)}</span>` : "";
  const role = subj === lifted ? "" : lifted && beat.others.includes(lifted) ? ` <span class="it soft">names ${esc(lifted.name)}</span>` : "";
  const pairs = subj ? beat.others.filter((o) => o !== subj) : [];
  const together = full && subj && pairs.length
    ? `<div class="together"><span class="sc soft">Read together</span>${pairs.map((o) => `<a class="chip" href="${duetHref(subj.id, o.id)}">${esc(subj.name)} <i>and</i> ${esc(o.name)}</a>`).join("")}</div>` : "";
  return `<div class="where sc">bar ${bar.ch}, beat ${beat.k + 1} of ${bar.n}</div>
    <div class="fact">${who}${role}<p>${prose(beat.fact.text, subj)}</p></div>${together}`;
}
function drawColumnsPen(st) {
  const pen = st.page.querySelector("#penin");
  if (!pen || !st.up || st.lifting) return;
  const o = [];
  const cols = [...st.page.querySelectorAll(".colf")];
  for (const c of cols) {
    const k = Number(c.dataset.k);
    const sn = st.stripNotes.find((n) => n.nt.k === k);
    if (!sn) continue;
    const r = c.getBoundingClientRect();
    const tx = r.left + 10, ty = r.top - 2;
    o.push(`<path d="M${f1(sn.x)},${f1(sn.y + st.g.lift.s * 1.2)} C${f1(sn.x)},${f1(ty - 26)} ${f1(tx)},${f1(sn.y + 40)} ${f1(tx)},${f1(ty)}" fill="none" stroke="${BLUE}" stroke-width="${k === st.sel ? 1.8 : 1.2}" opacity="${k === st.sel ? 1 : 0.6}" filter="url(#pencil)" stroke-linecap="round"/>`);
  }
  pen.insertAdjacentHTML("beforeend", o.join(""));
}

// Lifted or in place: the ink row and its impression swap; the strip shows or hides.
function setLifted(st, up) {
  st.up = up;
  const cap = st.page.querySelector("#twicecap");
  if (cap) {
    const on = !up && Boolean(playing);
    cap.classList.toggle("on", on);
    if (on) cap.querySelector("#tcname").textContent = `the notes of ${st.lifted.name} you just heard alone`;
  }
  const row = st.page.querySelector(`#ens .row[data-v="${CSS.escape(st.lifted.id)}"]`);
  if (row) row.classList.toggle("up", up);
  const box = st.page.querySelector("#liftbox");
  if (box) box.style.visibility = up ? "visible" : "hidden";
  drawPen(st);
}

// The lift: the strip peels out of its groove (foreshortened, no shadow) and settles above the fact, bowing
// as it comes; putting it back runs the same path the other way and drops it into the grooves.
function liftAnim(st, up, { dur = up ? 720 : 520, done = null } = {}) {
  const box = st.page.querySelector("#liftbox");
  const row = st.g.rows.find((r) => r.v === st.lifted);
  if (!box || !row || RM) { setLifted(st, up); done?.(); return; }
  const L = st.g.lift;
  const sx = (st.g.x1 - st.g.x0) / (L.nx1 - L.nx0), sy = st.g.s / L.s;
  const ox = st.g.x0 - L.nx0 * sx;
  const dy = row.yb - (L.yb - st.strip.top) * sy - st.strip.top;
  const flat = `translate(${f1(ox)}px, ${f1(dy)}px) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
  const shadowUp = "drop-shadow(0 16px 12px rgba(50,35,10,.28))", shadowFlat = "drop-shadow(0 0 0 rgba(50,35,10,0))";
  st.lifting = true;
  drawPen(st);
  const rowEl = st.page.querySelector(`#ens .row[data-v="${CSS.escape(st.lifted.id)}"]`);
  rowEl?.classList.add("up");
  box.style.visibility = "visible";
  box.style.transformOrigin = "0 0";
  const kf = up
    ? [{ transform: flat, filter: shadowFlat, offset: 0 }, { transform: `translate(${f1(ox * 0.4)}px, ${f1(dy * 0.45 - 30)}px) scale(${(sx + (1 - sx) * 0.7).toFixed(3)}, ${(sy + (1 - sy) * 0.6).toFixed(3)})`, filter: "drop-shadow(0 26px 18px rgba(50,35,10,.22))", offset: 0.55 }, { transform: "none", filter: shadowUp, offset: 1 }]
    : [{ transform: "none", filter: shadowUp }, { transform: flat, filter: shadowFlat }];
  const a = box.animate(kf, { duration: dur, easing: up ? "cubic-bezier(.25,.8,.25,1)" : "cubic-bezier(.55,0,.8,.3)", fill: "forwards" });
  // the name and its count are written on the lifted paper only: they fade in as it settles, out as it goes back
  box.querySelectorAll(".liftname, .liftmeta").forEach((el) => el.animate(up
    ? [{ opacity: 0 }, { opacity: 0, offset: 0.55 }, { opacity: 1 }]
    : [{ opacity: 1 }, { opacity: 0, offset: 0.35 }, { opacity: 0 }], { duration: dur, fill: "forwards" }));
  // the bow grows as it rises and lets go as it lands
  const t0 = performance.now();
  const bowTick = () => {
    const t = Math.min(1, (performance.now() - t0) / dur);
    const k = up ? Math.sin(t * Math.PI * 0.5) * (1 + 0.6 * Math.sin(t * Math.PI)) : 1 - t;
    const r = stripSVG(st, st.lifted, (PHONE ? 4 : 10) * k);
    const svg = box.querySelector("svg");
    if (svg) svg.outerHTML = r.svg;
    if (t < 1) requestAnimationFrame(bowTick);
  };
  requestAnimationFrame(bowTick);
  a.onfinish = () => {
    st.lifting = false;
    a.cancel();
    if (up) box.style.filter = shadowUp;
    liftDraw(st, st.lifted, 1);
    setLifted(st, up);
    if (up) box.style.filter = "";
    done?.();
  };
}

// Choose another part to lift: the old strip settles back, the new one rises from its own groove.
function relift(st, v, k = null) {
  if (v === st.lifted) return;
  const swap = () => {
    st.lifted = v;
    st.page.querySelectorAll("#ens .rname").forEach((t) => t.classList.toggle("lifted", t.dataset.v === v.id));
    const rp = st.page.querySelector("#readpart");
    if (rp) rp.setAttribute("href", partHref(v.id));
    liftDraw(st, v, 1);
    const mine = v.byBar.get(st.bar.ch) ?? [];
    st.sel = k ?? ([...mine].reverse().find((n) => n.own) ?? mine[mine.length - 1])?.k ?? 0;
    readFact(st);
    if (RM || STILL) { setLifted(st, true); return; }
    st.page.querySelector(`#ens .row[data-v="${CSS.escape(v.id)}"]`)?.classList.add("up");
    liftAnim(st, true, { dur: 560 });
  };
  if (RM || STILL) { setLifted(st, false); swap(); return; }
  liftAnim(st, false, { dur: 300, done: swap });
}

function wireSheet(page, st) {
  const ens = page.querySelector("#enshit");
  const { g } = st;
  const kAt = (x) => Math.max(0, Math.min(g.n - 1, Math.floor(((x - g.x0) / (g.x1 - g.x0)) * g.n)));
  const rowAt = (y) => {
    let best = null;
    for (const r of g.rows) { const d = Math.abs(y - r.y); if (!best || d < best.d) best = { d, r }; }
    return best?.r ?? null;
  };
  let down = null;
  const pt = (e) => { const r = page.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  ens.addEventListener("pointerdown", (e) => {
    stopTwice();
    const p = pt(e);
    down = { x: p.x, y: p.y, moved: false, names: p.x < g.x0 - 3.6 * g.s - 4 };
    ens.setPointerCapture(e.pointerId);
    if (!down.names) { st.sel = kAt(p.x); st.playX = Math.max(g.x0, Math.min(g.x1, p.x)); drawPen(st); readFact(st); }
    else highlightRow(page, rowAt(p.y));
  });
  ens.addEventListener("pointermove", (e) => {
    if (!down) return;
    const p = pt(e);
    if (Math.abs(p.x - down.x) > 6) down.moved = true;
    if (down.names) { highlightRow(page, rowAt(p.y)); return; }
    const k = kAt(p.x);
    st.playX = Math.max(g.x0, Math.min(g.x1, p.x));
    if (k !== st.sel) { st.sel = k; readFact(st); }
    drawPen(st);
  });
  ens.addEventListener("pointerup", (e) => {
    if (!down) return;
    const p = pt(e);
    highlightRow(page, null);
    if (down.names) { const r = rowAt(p.y); if (r && !r.shared) relift(st, r.v); }
    else { st.playX = null; drawPen(st); }
    down = null;
  });
  ens.addEventListener("pointercancel", () => { down = null; st.playX = null; drawPen(st); highlightRow(page, null); });
  // along the lifted strip: step from note to note of the part
  const lh = page.querySelector("#lifthit");
  let sdown = false;
  const nearest = (x) => {
    let best = null;
    for (const n of st.stripNotes ?? []) { const d = Math.abs(n.x - x); if (!best || d < best.d) best = { d, n }; }
    return best?.n.nt.k;
  };
  const stripPick = (e) => { const k = nearest(pt(e).x); if (k != null && k !== st.sel) { st.sel = k; drawPen(st); readFact(st); } };
  lh?.addEventListener("pointerdown", (e) => { stopTwice(); sdown = true; lh.setPointerCapture(e.pointerId); stripPick(e); });
  lh?.addEventListener("pointermove", (e) => { if (sdown) stripPick(e); });
  lh?.addEventListener("pointerup", () => { sdown = false; });
  page.querySelectorAll(".rname").forEach((t) => t.addEventListener("click", () => relift(st, M.voices.get(t.dataset.v))));
}
function highlightRow(page, r) {
  page.querySelectorAll("#ens .rowhl").forEach((x) => x.remove());
  if (!r) return;
  const g = cur.g;
  page.querySelector("#ens").insertAdjacentHTML("afterbegin", `<rect class="rowhl" x="0" y="${f1(r.yb - 4 * g.s - 4)}" width="${W}" height="${f1(4 * g.s + 8)}" fill="${BLUE}" opacity=".08"/>`);
}

// ======================= hear alone, then together =======================
// Pass 1: the lifted part alone; each of its attacks flexes its note and the fact under it is read.
// Pass 2: the strip drops back into its grooves (on the paper sound), everyone plays, a pencil playhead crosses
// the bar, the fact under it is read, and every note of the part it passes keeps a blue dent.
let playing = null;
function playhead(x, g) {
  return `<path d="M${f1(x)},${f1(g.ensTop - 4)} L${f1(x + 0.7)},${f1(g.ensBot + 2)}" stroke="${BLUE}" stroke-width="2" stroke-linecap="round" opacity=".9"/>`
    + `<path d="M${f1(x - 5)},${f1(g.ensBot + 2)} L${f1(x + 5.7)},${f1(g.ensBot + 2)} L${f1(x + 0.35)},${f1(g.ensBot - 6)} Z" fill="${BLUE}" opacity=".9"/>`;
}
function stopTwice({ relift = true } = {}) {
  if (!playing) return;
  cancelAnimationFrame(playing.raf);
  clearTimeout(playing.timer);
  A.hush();
  const st = playing.st;
  playing = null;
  st.playX = null;
  st.page.querySelector("#twicecap")?.classList.remove("on");
  st.page.querySelectorAll(".dent").forEach((d) => d.remove());
  const tb = st.page.querySelector("#twicebar");
  tb?.classList.remove("on");
  const lbl = tb?.parentElement.querySelector(".lbl");
  if (lbl) lbl.textContent = "Hear alone, then together";
  if (relift && !st.up && !st.lifting) setLifted(st, true);
  else drawPen(st);
}
function startTwice(st, withSound, { frozenAt = null } = {}) {
  if (st.kind !== "sheet") return;
  stopTwice();
  const { bar, lifted, g } = st;
  const lenSolo = LEAD + bar.n * BEAT + TAIL_SOLO, lenAll = LEAD + bar.n * BEAT + TAIL_ALL;
  const T = frozenAt != null ? { clock: () => frozenAt, t0: 0 } : A.twice(bar, lifted, withSound);
  const bar2 = st.page.querySelector("#twicebar");
  bar2?.classList.add("on");
  const mine = new Map((lifted.byBar.get(bar.ch) ?? []).map((n) => [n.k, n]));
  let shown = -1, phase = 0;
  const ensDents = st.page.querySelector("#ens");
  const play = { st, raf: 0, timer: 0 };
  playing = play;
  const still = frozenAt != null || RM;
  const flex = (k) => {
    const el = st.page.querySelector(`#liftbox .sn[data-k="${k}"]`);
    if (el && !still) el.animate([{ transform: "scale(1.5)", opacity: 0.4 }, { transform: "scale(1)", opacity: 1 }], { duration: 220, easing: "cubic-bezier(.2,.8,.2,1)" });
  };
  const drop = lenSolo - 0.16 - 0.26; // the strip lands on the paper sound, 0.16 s before everyone comes in
  const step = () => {
    const t = T.clock() - T.t0;
    if (bar2) {
      bar2.querySelector(".a").style.setProperty("--p", Math.max(0, Math.min(1, t / lenSolo)).toFixed(3));
      bar2.querySelector(".b").style.setProperty("--p", Math.max(0, Math.min(1, (t - lenSolo) / lenAll)).toFixed(3));
      const lbl = bar2.parentElement.querySelector(".lbl");
      const want = t < lenSolo ? "Alone" : "Together";
      if (lbl && lbl.textContent !== want) lbl.textContent = want;
    }
    if (phase === 0 && t < (still ? lenSolo : drop)) {
      const k = Math.floor((t - LEAD) / BEAT);
      if (k >= 0 && k < bar.n && k !== shown) {
        shown = k;
        if (mine.has(k)) {
          flex(k);
          st.sel = k;
          drawPen(st, { dip: mine.get(k).own ? 6 : 2 });
          readFact(st);
        }
      }
    } else if (phase === 0) {
      phase = 1; shown = -1;
      if (!still) liftAnim(st, false, { dur: 260 });
      else setLifted(st, false);
    } else if (t < lenSolo) {
      // between the passes: the strip is landing
    } else if (t < lenSolo + lenAll) {
      const u = (t - lenSolo - LEAD) / BEAT;
      const k = Math.max(0, Math.min(bar.n - 1, Math.floor(u)));
      st.playX = RM ? beatX(k, bar.n, g.x0, g.x1) : g.x0 + (Math.max(0, Math.min(bar.n, u)) / bar.n) * (g.x1 - g.x0);
      if (u >= 0 && k !== shown) {
        for (let j = shown + 1; j <= k; j++) {
          st.page.querySelectorAll(`#ens .row:not(.up) .nt[data-k="${j}"]`).forEach((el) => { if (!still) el.animate([{ transform: "scale(1.35)" }, { transform: "scale(1)" }], { duration: 200 }); });
          const nt = mine.get(j);
          if (nt && ensDents) {
            const o = [];
            E.pencilRing(o, nt.x, nt.y, g.s * (nt.own ? 1.5 : 1.15), "dent");
            ensDents.insertAdjacentHTML("beforeend", o.join(""));
          }
        }
        shown = k;
        st.sel = k;
        readFact(st);
      }
      if (!st.lifting) drawPen(st);
    } else {
      // cut at the double bar; the dents stay a moment, then the part lifts again with its latest fact
      play.raf = 0;
      if (frozenAt != null) return;
      play.timer = setTimeout(() => {
        if (playing !== play) return;
        stopTwice({ relift: false });
        const mineNotes = lifted.byBar.get(bar.ch) ?? [];
        st.sel = ([...mineNotes].reverse().find((n) => n.own) ?? mineNotes[mineNotes.length - 1])?.k ?? 0;
        readFact(st);
        liftAnim(st, true, { dur: 600 });
      }, 900);
      return;
    }
    if (frozenAt == null) play.raf = requestAnimationFrame(step);
  };
  if (frozenAt != null) {
    // a still: run the timeline up to the frozen moment, without motion
    const end = frozenAt;
    for (let t = 0; t <= end; t += BEAT / 2) { T.clock = () => t; step(); }
    T.clock = () => end; step();
    return;
  }
  play.raf = requestAnimationFrame(step);
}

// ======================= advance: the bookmark moves forward =======================
// The blue stop lifts; the sheet the reader had (the old bar, inked) rises and joins the stack of earlier sheets
// (on the desktop it shrinks into the last system of the earlier music); the new bar's beat columns are inked
// one at a time, a voice met in this bar getting its staff exactly where its first note lands; the stop is drawn
// again at the new chapter and the new bar's part lifts.
function ghostSheet(oldBar) {
  const g0 = sheetGeo(oldBar, oldBar.ch);
  const o = [];
  const px = PHONE ? 6 : g0.x0 - 250, pw = PHONE ? W - 12 : g0.x1 - px + 40;
  o.push(`<rect x="${px}" y="${g0.paperY}" width="${pw}" height="${f1(g0.paperH)}" fill="#fbf8f0" stroke="#d9cdb3" stroke-width=".8"/>`);
  E.txt(o, px + 14, g0.paperY + 24, `<tspan font-weight="700">${oldBar.ch}</tspan>  <tspan font-style="italic">${esc(oldBar.title)}</tspan>`, `font-size="${PHONE ? 16 : 18}"`);
  const rows = [], stems = [];
  for (const r of g0.rows) drawRow(rows, oldBar, g0, r, null);
  drawStems(stems, oldBar, g0);
  const sTop = Math.min(...g0.rows.map((r) => r.yb - 4 * g0.s)), sBot = Math.max(...g0.rows.map((r) => r.yb));
  E.finalBar(o, g0.x1 + 6, sTop, sBot, g0.s);
  return { svg: `<svg width="${W}" height="${H}" style="position:absolute;left:0;top:0;overflow:visible">${DEFS}${o.join("")}${stems.join("")}${rows.join("")}</svg>`, g0, px, pw };
}
function advance(st, fromCh, oldBar = M.barOf.get(fromCh)) {
  if (RM || st.kind !== "sheet") return;
  const { page, bar, g } = st;
  const stop = page.querySelector("#stop");
  const paper = page.querySelector("#paper");
  const stems = page.querySelector("#stems");
  const box = page.querySelector("#liftbox");
  setLifted(st, false);
  box.style.visibility = "hidden";
  page.querySelector("#read").style.opacity = "0";
  page.querySelectorAll("#ens .nt, #ens .row.shared [data-k]").forEach((n) => { n.style.opacity = "0"; });
  stems.style.opacity = "0";
  // staves of voices met in this bar wait, undrawn, for their first note
  const entering = g.rows.filter((r) => r.v && r.v.enterBar === bar.ch);
  for (const r of entering) {
    const el = page.querySelector(`#ens .row[data-v="${CSS.escape(r.v.id)}"] .ink`);
    if (el) el.style.clipPath = "inset(0 100% 0 0)";
  }
  const num = page.querySelector(".stopbtn span");
  if (num) num.textContent = String(fromCh);
  // where the old sheet goes: the stack that ends with it (phone), the last earlier system (desktop)
  const prevOf = (c) => { let p = null; for (const x of M.bars) if (x.ch < c) p = x.ch; return p; };
  let lbl = null, lblText = "", dest = null;
  if (oldBar) {
    if (PHONE) {
      lbl = [...page.querySelectorAll(".stacklbl")].find((t) => Number(t.dataset.to) === oldBar.ch);
      if (lbl) {
        lblText = lbl.textContent;
        const from = Number(lbl.dataset.from), pv = prevOf(oldBar.ch);
        lbl.textContent = from < oldBar.ch && pv != null ? `${from}–${pv}` : "";
        const bb = lbl.getBBox();
        dest = { y: bb.y + bb.height / 2 + 3 };
      }
    } else {
      lbl = [...page.querySelectorAll(".sysend")].find((t) => Number(t.dataset.to) === oldBar.ch);
      if (lbl) { lblText = lbl.textContent; lbl.textContent = String(prevOf(oldBar.ch) ?? ""); }
      dest = st.lastSys;
    }
  }
  if (oldBar) {
    const G = ghostSheet(oldBar);
    const ghost = document.createElement("div");
    ghost.className = "ghostsheet";
    ghost.style.cssText = "position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;transform-origin:0 0";
    ghost.innerHTML = G.svg;
    page.appendChild(ghost);
    let to;
    if (PHONE) {
      const y = dest ? dest.y : g.stackY + g.stackH - 4;
      to = `translate(0px, ${f1(y - G.g0.paperY * 0.02)}px) scale(1, .02)`;
    } else if (dest) {
      // fit the old sheet's music into the last system of the earlier music, then let it go
      const sx = (dest.x1 - dest.x0) / G.pw, sy = (dest.y1 - dest.y0) / G.g0.paperH;
      to = `translate(${f1(dest.x0 - G.px * sx)}px, ${f1(dest.y0 - G.g0.paperY * sy)}px) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
    } else to = `translate(0px, ${f1(-g.paperY)}px) scale(1, .02)`;
    ghost.animate([{ transform: "none", opacity: 1, offset: 0 }, { transform: "none", opacity: 1, offset: 0.3 }, { transform: to, opacity: 0.9, offset: 0.92 }, { transform: to, opacity: 0, offset: 1 }],
      { duration: 1000, easing: "cubic-bezier(.55,0,.35,1)", fill: "forwards" }).onfinish = () => {
      ghost.remove();
      if (lbl) { lbl.textContent = lblText; lbl.animate([{ fill: BLUE }, { fill: "#3a352c" }], { duration: 700 }); }
    };
  }
  if (stop) stop.style.opacity = "0";
  stop?.animate([{ opacity: 1, transform: "translateY(0)" }, { opacity: 0, transform: "translateY(-24px)" }], { duration: 300, easing: "ease-in" });
  paper.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 820, fill: "backwards" });
  // the new bar's columns of ink bite into the fresh sheet, one beat at a time
  const t0 = 1150, per = Math.min(120, 1100 / bar.n);
  for (let k = 0; k < bar.n; k++) {
    setTimeout(() => {
      page.querySelectorAll(`#ens [data-k="${k}"]`).forEach((el) => {
        el.style.opacity = "1";
        el.animate([{ transform: "scale(1.9)", opacity: 0, filter: "blur(1.5px)" }, { transform: "scale(1)", opacity: 1, filter: "blur(0)" }], { duration: 260, easing: "cubic-bezier(.2,.9,.25,1)" });
      });
      for (const r of entering) {
        const first = (r.v.byBar.get(bar.ch) ?? [])[0];
        if (first && first.k === k) {
          const el = page.querySelector(`#ens .row[data-v="${CSS.escape(r.v.id)}"] .ink`);
          if (el) el.animate([{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)" }], { duration: 320, easing: "ease-out", fill: "forwards" }).onfinish = () => { el.style.clipPath = ""; };
        }
      }
    }, t0 + k * per);
  }
  const tEnd = t0 + bar.n * per + 200;
  setTimeout(() => {
    stems.style.opacity = "1";
    stems.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 });
    if (num) num.textContent = String(pos);
    if (stop) { stop.style.opacity = "1"; stop.animate([{ opacity: 0, transform: "translateY(-20px)" }, { opacity: 1, transform: "none" }], { duration: 360, easing: "cubic-bezier(.2,.8,.2,1)" }); }
  }, tEnd);
  setTimeout(() => {
    const rd = page.querySelector("#read");
    rd.style.opacity = "1";
    rd.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 });
    liftAnim(st, true, { dur: 640 });
  }, tEnd + 420);
}

// ======================= a part: latest facts nearest the thumb, then the story so far =======================
function partPage(page, st, route) {
  st.kind = "part";
  const v = M.voices.get(route.id);
  if (!v || v.first == null) {
    page.innerHTML = `<div class="col"><div class="sc meta">${esc(man.title)}</div><h1 class="ttl">No such part</h1>
      <p class="lede">There is no part by that name in your score up to chapter ${pos}.</p><a class="btn" href="#/index">Find a part</a></div>`;
    return;
  }
  const P = partOf(M, v);
  const story = route.story;
  const aliases = v.e.aliases.slice(0, 3).map((a) => esc(a.name)).join(", ");
  const lastBar = P.tail.length ? P.tail[P.tail.length - 1].ch : v.last;
  const stale = lastBar < pos;
  const latest = P.tail.map((t) => {
    const bar = M.barOf.get(t.ch);
    const one = [];
    const cl = E.clefOf(bar.band.get(v));
    const sw = PHONE ? 70 : 90, s = PHONE ? 5 : 6;
    E.staff(one, 4, sw - 4, 4 * s + 10, s, 0.8);
    E.note(one, sw / 2, 4 * s + 10, s, t.midi, cl, { own: t.own, open: t.open });
    E.pencilRing(one, sw / 2, 4 * s + 10 - (E.posOf(t.midi, cl) * s) / 2, s * 1.25);
    return `<li><a class="mini" href="#/ch/${t.ch}?v=${encodeURIComponent(v.id)}&k=${t.k}" aria-label="Bar ${t.ch}, beat ${t.k + 1}"><svg width="${sw}" height="${4 * s + 24}">${DEFS}${one.join("")}</svg><span>bar ${t.ch}</span></a>
      <div><div class="sc meta">${esc(bar.title)}</div><p class="lyr">${prose(t.fact.text, t.beat.subj)}</p></div></li>`;
  }).join("");
  const syn = P.pieces.map((p) => {
    const ids = new Set(p.basis ?? []);
    const basis = [...M.view.facts.values()].filter((f) => ids.has(f.id));
    const one = [];
    const bw = PHONE ? W - 32 : 560;
    E.line(one, 0, 14, bw, 14, 0.6, "#8a8170");
    const span = Math.max(1, p.to - p.from + 1);
    basis.forEach((f) => {
      const x = 6 + ((f.chapter - p.from + (f.order + 0.5) / Math.max(1, M.barOf.get(f.chapter)?.n ?? 1)) / span) * (bw - 12);
      one.push(`<a href="#/ch/${f.chapter}?v=${encodeURIComponent(v.id)}&k=${f.order}"><ellipse class="bn" cx="${f1(x)}" cy="14" rx="4.2" ry="3" transform="rotate(-22 ${f1(x)} 14)" fill="${f.about === v.id ? INK : "#8a8170"}"/><title>bar ${f.chapter}: ${esc(plain(f.text)).slice(0, 120)}</title></a>`);
    });
    return `<section class="verse"><h4 class="sc">bars ${p.from}–${p.to}</h4><svg class="vscore" width="${bw}" height="28" aria-label="the facts behind this passage">${one.join("")}</svg><p>${prose(p.text, v)}</p></section>`;
  }).join("");
  const looseList = P.loose.length ? `<section class="verse"><h4 class="sc">not in a passage yet</h4>${P.loose.slice(-8).map((f) => `<p><a class="sc soft" href="#/ch/${f.chapter}?v=${encodeURIComponent(v.id)}&k=${f.order}">bar ${f.chapter}</a> ${prose(f.text, v)}</p>`).join("")}</section>` : "";
  const head = `<div class="phead"><div class="sc meta">Part · ${KIND_ONE[v.kind]}${aliases ? ` · also ${aliases}` : ""}</div>
      <h1 class="ttl pname">${esc(v.name)}</h1>
      <div class="it soft">${v.own} fact${v.own === 1 ? "" : "s"} of its own and ${v.cue} mention${v.cue === 1 ? "" : "s"}; enters bar ${v.first}, last heard bar ${v.last}</div>
      <div class="strip">${E.lineStrip(M, v, FIRST, pos, PHONE ? W - 32 : 700, 18, true)}</div></div>`;
  const latestH = `<section class="latest"><div class="sc meta">${stale ? `Its latest phrase ends at bar ${lastBar}; you are at chapter ${pos}` : `Its latest phrase, to bar ${lastBar}`}</div><ol class="tail">${latest}</ol></section>`;
  const storyH = `<section class="story" id="story"><div class="sc meta">The story so far</div>${syn || `<p class="it soft">No passage is written for this part yet; these are its facts so far.</p>`}${looseList}</section>`;
  if (PHONE) {
    page.innerHTML = `<div class="scroll" id="pscroll"><div class="pcol">${head}${story ? storyH : ""}${story ? "" : latestH}</div></div>
      <nav class="dock" style="top:${H - 66}px">
        ${story ? `<a class="dk" href="${partHref(v.id)}">Latest facts</a>` : `<a class="dk" href="${partHref(v.id)}/story">Story so far</a>`}
        <a class="dk" href="#/ch/${v.lastOwn ?? v.last}?v=${encodeURIComponent(v.id)}">Its last bar</a>
        <a class="dk find" href="#/index">Find</a></nav>`;
    st.after = () => { const sc = page.querySelector("#pscroll"); if (sc) sc.scrollTop = sc.scrollHeight; };
  } else {
    page.innerHTML = `<div class="pdesk"><div class="pleft">${head}${latestH}
        <div class="row-btns"><a class="btn" href="#/ch/${v.lastOwn ?? v.last}?v=${encodeURIComponent(v.id)}">Lift it in its last bar</a><a class="btn ghost" href="#/">Back to the score</a></div></div>
      <div class="pright" id="pright">${storyH}</div></div>
      <div id="tools"><div class="find-wrap"><input id="find" class="find" placeholder="Find a part" aria-label="Find a part by name" autocomplete="off"><div id="finds"></div></div><a class="btn ghost" href="#/index">Parts</a></div>`;
    wireFind(page);
    st.after = () => { const sc = page.querySelector("#pright"); if (sc) sc.scrollTop = sc.scrollHeight; };
  }
}

// ======================= a duet: only the facts that join two voices, every cut folded and labelled ===========
// Each joining fact sits on its speaker's side with the two notes it joins and the stem between them; between two
// of them the score is folded shut, and each fold says which bars it holds, how many facts, and which stretches
// are not written yet.
function foldHtml(f) {
  if (!f || !f.segs.length) return "";
  const lines = f.segs.map((sg) => sg.type === "gap"
    ? `<span class="nwy">${sg.from === sg.to ? `chapter ${sg.from}` : `chapters ${sg.from}–${sg.to}`} not written yet</span>`
    : `${sg.from === sg.to ? `bar ${sg.from}` : `bars ${sg.from}–${sg.to}`}: ${fmt(sg.facts)} fact${sg.facts === 1 ? "" : "s"} folded away`);
  return `<div class="fold"><svg class="crease" viewBox="0 0 100 14" preserveAspectRatio="none" aria-hidden="true"><path d="M0,3 L50,11 L100,3" fill="none" stroke="#b8ad95" stroke-width="1" vector-effect="non-scaling-stroke"/><path d="M0,1.5 L50,9.5 L100,1.5" fill="none" stroke="#fffdf6" stroke-width="1" vector-effect="non-scaling-stroke"/></svg><span>${lines.join("<br>")}</span></div>`;
}
function duetPage(page, st, route) {
  st.kind = "duet";
  const a = M.voices.get(route.a), b = M.voices.get(route.b);
  if (!a || !b || a === b) {
    page.innerHTML = `<div class="col"><h1 class="ttl">No such pair</h1><p class="lede">One of these two is not in your score up to chapter ${pos}.</p><a class="btn" href="#/">Back to the score</a></div>`;
    return;
  }
  const D = duetOf(M, a, b);
  const items = D.links.map((L, i) => {
    const left = L.beat.subj === a;
    const sw = 58, s = 3.6;
    const o = [];
    const yA = 4 * s + 6, yB = yA + 4 * s + 12;
    const up = left ? [a, yA] : [b, yA], dn = left ? [b, yB] : [a, yB];
    E.staff(o, 2, sw - 2, yA, s, 0.7);
    E.staff(o, 2, sw - 2, yB, s, 0.7);
    const x = sw / 2;
    const ys = [];
    for (const [v, yb] of [up, dn]) {
      const nt = (v.byBar.get(L.bar.ch) ?? []).find((n) => n.k === L.beat.k);
      if (nt) ys.push(E.note(o, x, yb, s, nt.midi, E.clefOf(L.bar.band.get(v)), { own: nt.own, stem: false }).y);
    }
    if (ys.length === 2) o.push(`<path d="M${f1(x)},${f1(ys[0])} L${f1(x + 0.5)},${f1(ys[1])}" stroke="${BLUE}" stroke-width="1.6" filter="url(#pencilU)"/>`);
    return `${foldHtml(D.folds[i])}
      <article class="link ${left ? "l" : "r"}">
        <a class="lbar" href="#/ch/${L.bar.ch}?v=${encodeURIComponent(L.beat.subj.id)}&k=${L.beat.k}" aria-label="Open bar ${L.bar.ch} at this fact">
          <svg width="${sw}" height="${f1(yB + 8)}" aria-hidden="true">${DEFS}${o.join("")}</svg>
          <span><span class="sc">bar</span> ${L.bar.ch}<br><span class="sc soft">beat ${L.beat.k + 1}</span></span></a>
        <div class="ltext"><div class="who sc">${esc(L.beat.subj.name)}</div><p>${prose(L.beat.fact.text, L.beat.subj)}</p></div></article>`;
  }).join("");
  const span = D.links.length
    ? `${D.links.length} fact${D.links.length === 1 ? "" : "s"} join them, from bar ${D.links[0].bar.ch} to bar ${D.links[D.links.length - 1].bar.ch}. A fact sits on the side of the one it is about. Everything else is folded away, and every fold keeps its chapter numbers.`
    : "No fact up to your chapter is about one of them and names the other.";
  page.innerHTML = `<div class="scroll" id="dscroll"><div class="dcol">
      <div class="sc meta">Read together, to chapter ${pos}</div>
      <div class="pair"><a class="pa ttl" href="${partHref(a.id)}" title="${esc(a.name)}">${esc(a.name)}</a>
        <svg class="brace" width="40" height="64" viewBox="0 0 40 64" aria-hidden="true">${DEFS}<ellipse cx="20" cy="9" rx="7.5" ry="5.2" transform="rotate(-22 20 9)" fill="${INK}"/><ellipse cx="20" cy="55" rx="7.5" ry="5.2" transform="rotate(-22 20 55)" fill="${INK}"/><path d="M20,12 L20.6,52" fill="none" stroke="${BLUE}" stroke-width="2.2" stroke-linecap="round" filter="url(#pencilU)"/></svg>
        <a class="pb ttl" href="${partHref(b.id)}" title="${esc(b.name)}">${esc(b.name)}</a></div>
      <div class="it soft dsum">${span}</div>
      ${items}${foldHtml(D.tail)}
      <div class="dend"><span class="sc">your chapter</span> ${pos}</div></div></div>
    ${PHONE ? `<nav class="dock" style="top:${H - 66}px"><a class="dk" href="#/">${chev(-1)}&nbsp;Score</a><a class="dk find" href="#/index">Find</a></nav>`
    : `<div id="tools"><a class="btn ghost" href="#/">${chev(-1)} Back to the score</a></div>`}`;
}

// ======================= the parts, and find =======================
function partsPage(page, st, q0 = "") {
  st.kind = "parts";
  const groups = KINDS.map((kind) => ({ kind, vs: [...M.voices.values()].filter((v) => v.kind === kind && v.first != null).sort((x, y) => y.last - x.last || y.w - x.w) })).filter((gr) => gr.vs.length);
  const sw = PHONE ? 96 : 300;
  const row = (v) => `<a class="prow" href="${partHref(v.id)}" data-v="${esc(v.id)}" data-n="${esc([v.name, ...v.e.aliases.map((x) => x.name)].join(" | ").toLowerCase())}">
      <div class="pn"><div class="nmx">${esc(v.name)}</div><div class="it meta2">last heard bar ${v.last}</div></div>${E.lineStrip(M, v, FIRST, pos, sw, 16)}</a>`;
  const findBox = `<input class="find big" id="pfind" placeholder="Find a part by name" aria-label="Find a part by name" autocomplete="off" value="${esc(q0)}">`;
  page.innerHTML = `<div class="scroll" id="plist"><div class="col">
    <div class="sc meta">${esc(man.title)} · to chapter ${pos}</div>
    <h1 class="ttl" style="margin:2px 0 6px">Parts</h1>
    ${PHONE ? "" : findBox}
    <div class="it meta2" style="margin:8px 0 2px">Most recently heard first. Each strip is bars ${FIRST}–${pos}; pale stretches are not written yet.</div>
    <div id="nohit" class="it soft" style="display:none;margin-top:14px;font-size:17px">No part by that name in your score.</div>
    ${groups.map((gr) => `<section data-kind="${gr.kind}"><div class="sc ghd">${KIND_MANY[gr.kind]} <span class="soft">${gr.vs.length}</span></div>${gr.vs.slice(0, 40).map(row).join("")}${gr.vs.length > 40 ? `<div class="more">${gr.vs.slice(40).map(row).join("")}</div>` : ""}</section>`).join("")}
  </div></div>
  ${PHONE ? `<div class="findbar" style="top:${H - 70}px"><a class="btn ghost sq" href="#/" aria-label="Back to the score">${chev(-1)}</a>${findBox}</div>` : `<div id="tools"><a class="btn ghost" href="#/">Back to the score</a></div>`}`;
  const inp = page.querySelector("#pfind");
  const filter = () => {
    const q = inp.value.trim().toLowerCase();
    page.querySelectorAll(".more").forEach((m) => { m.style.display = q ? "block" : "none"; });
    let any = false;
    page.querySelectorAll(".prow").forEach((el) => { const on = !q || el.dataset.n.includes(q); el.style.display = on ? "" : "none"; any ||= on; });
    page.querySelectorAll("section").forEach((sec) => { sec.style.display = [...sec.querySelectorAll(".prow")].some((el) => el.style.display !== "none") ? "" : "none"; });
    page.querySelector("#nohit").style.display = any ? "none" : "block";
  };
  inp.addEventListener("input", filter);
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { const f = [...page.querySelectorAll(".prow")].find((el) => el.style.display !== "none"); if (f) location.hash = f.getAttribute("href"); } });
  filter();
  st.after = () => { if (!STILL && !PHONE) inp.focus(); };
}

// ======================= a reader with no chapter yet: the blank score =======================
function onboarding(page, st) {
  st.kind = "onboarding";
  const o = [];
  const x0 = PHONE ? 96 : 250, x1 = W - (PHONE ? 30 : 250);
  const s = PHONE ? 4.2 : 6.2;
  let y = PHONE ? 186 : 196;
  const rows = KINDS.map((kind) => ({ kind, clef: kind === "event" ? "X" : ["character", "item"].includes(kind) ? "G" : "F" }));
  const geo = [];
  for (const r of rows) {
    if (r.clef === "X") { const yl = y + 2.2 * s; geo.push({ ...r, yt: yl - s, yb: yl + s, yl }); y += 4.6 * s; }
    else { const yt = y + 1.6 * s, yb = yt + 4 * s; geo.push({ ...r, yt, yb }); y = yb + 1.6 * s; }
  }
  const nb = PHONE ? 6 : 12;
  const bw = (x1 - x0) / nb;
  for (const gg of geo) {
    if (gg.clef === "X") { E.line(o, x0 - 2.4 * s, gg.yl, x1, gg.yl, 0.9); o.push(`<rect x="${f1(x0 - 2 * s)}" y="${f1(gg.yl - s)}" width="${f1(s * 0.35)}" height="${f1(2 * s)}"/><rect x="${f1(x0 - 1.2 * s)}" y="${f1(gg.yl - s)}" width="${f1(s * 0.35)}" height="${f1(2 * s)}"/>`); }
    else { E.staff(o, x0 - 3.6 * s, x1, gg.yb, s, 0.9); E.clef(o, gg.clef, x0 - 3.4 * s, gg.yb, s * 0.92); }
    const ym = gg.clef === "X" ? gg.yl : gg.yb - 2 * s;
    E.txt(o, x0 - 3.6 * s - (PHONE ? 14 : 20), ym + 5, `<tspan font-style="italic">${KIND_MANY[gg.kind]}</tspan>`, `text-anchor="end" font-size="${PHONE ? 14 : 16}"`);
    for (let b = 1; b < nb; b++) E.line(o, x0 + b * bw, gg.yt, x0 + b * bw, gg.yb, 0.7, "#9a917d");
  }
  const top = geo[0].yt, bot = geo[geo.length - 1].yb;
  o.push(`<rect x="${f1(x0 - 3.6 * s - (PHONE ? 6 : 8))}" y="${f1(top)}" width="${PHONE ? 3 : 4}" height="${f1(bot - top)}"/>`);
  E.finalBar(o, x1, top, bot, s);
  const cy = top - (PHONE ? 26 : 34);
  o.push(`<ellipse cx="${f1(x1 - 4)}" cy="${f1(cy)}" rx="${PHONE ? 22 : 30}" ry="${PHONE ? 16 : 22}" fill="none" stroke="${BLUE}" stroke-width="2" stroke-dasharray="5 5" filter="url(#pencil)"/>`);
  E.txt(o, x1 - 4, cy + (PHONE ? 7 : 9), "?", `text-anchor="middle" font-style="italic" font-size="${PHONE ? 22 : 28}" fill="${BLUE}"`);
  E.txt(o, x1 - (PHONE ? 34 : 46), cy + 5, "your chapter", `text-anchor="end" font-style="italic" font-size="${PHONE ? 15 : 17}" fill="${BLUE}"`);
  E.txt(o, x0 + 2, top - 8, "1", `font-size="${PHONE ? 13 : 14}" font-style="italic" fill="#4a443a"`);
  const lx = PHONE ? 16 : 56;
  page.innerHTML = `<svg width="${W}" height="${H}" style="position:absolute;left:0;top:0">${DEFS}${o.join("")}</svg>
    <div class="hd" style="left:${lx}px;right:${PHONE ? 16 : 56}px;top:${PHONE ? 14 : 24}px">
      <div class="sc" style="font-size:13px">Full score · ${esc(man.title)}</div>
      <h1 class="ttl" style="font-weight:400;font-size:${PHONE ? 30 : 42}px;margin:2px 0 6px;line-height:1.1">Your score is blank.</h1>
      <p style="font-size:${PHONE ? 16 : 18}px;max-width:44em;margin:0">One bar per chapter, written only as far as you have read: everyone and everything you have met gets a line, every fact a note.${PHONE ? "" : " Nothing after your chapter is downloaded."}</p></div>
    <div class="hd" style="left:${PHONE ? 16 : x0}px;right:${PHONE ? 16 : 250}px;top:${f1(bot + (PHONE ? 22 : 34))}px">${bookmarkForm(1)}</div>`;
}

// ======================= the bookmark =======================
function bookmarkForm(n) {
  return `<form class="bmf" data-form="bookmark"><label style="font-size:18px">Last chapter you finished <span class="it soft">(of ${TOTAL})</span></label>
    <div class="bmrow"><button type="button" class="btn sq" data-step="-1" aria-label="One chapter back">−</button>
    <input name="n" type="number" inputmode="numeric" min="${FIRST}" max="${TOTAL}" value="${n}" class="num-in" aria-label="Chapter">
    <button type="button" class="btn sq" data-step="1" aria-label="One chapter on">+</button>
    <button class="btn dark" type="submit">Engrave to here</button></div>
    <input name="r" type="range" min="${FIRST}" max="${TOTAL}" value="${n}" aria-label="Chapter slider" style="width:100%;margin-top:14px"></form>`;
}
function openBookmark() {
  closeSheet();
  const d = document.createElement("div");
  d.id = "sheetdlg";
  d.innerHTML = `<div class="sheet-in"><div class="sc" style="font-size:13px">Move your bookmark</div><p class="it" style="margin:4px 0 12px;font-size:16px">Forward, the new bars are engraved onto a fresh sheet; back, the later bars are taken away and the sound stops.</p>${bookmarkForm(pos)}<button class="btn ghost" data-act="close" style="margin-top:12px">Cancel</button></div>`;
  document.body.appendChild(d);
}
function closeSheet() { document.getElementById("sheetdlg")?.remove(); }
async function setPos(n) {
  if (!Number.isInteger(n) || n < FIRST || n > TOTAL) return;
  const old = pos;
  stopTwice();
  A.hush();
  position.set(SID, n);
  closeSheet();
  const oldBar = M ? barAt(old ?? 0) : null;
  await load(n);
  if (location.hash && location.hash !== "#/") { history.replaceState(null, "", "#/"); }
  await go({ name: "sheet", n: null, v: null, k: null, depth: 0 }, { dir: 0 });
  const nb = barAt(n);
  if (old != null && n > old && oldBar && nb && nb.ch > oldBar.ch) advance(cur, old, oldBar);
}

// ---------- find (desktop header) ----------
function wireFind(page) {
  const f = page.querySelector("#find");
  if (!f) return;
  const box = page.querySelector("#finds");
  const list = () => {
    const q = f.value.trim().toLowerCase();
    if (!q) { box.innerHTML = ""; return []; }
    const hits = [...M.voices.values()].filter((v) => v.first != null && [v.name, ...v.e.aliases.map((a) => a.name)].some((x) => x.toLowerCase().includes(q))).sort((a, b) => b.w - a.w).slice(0, 8);
    box.innerHTML = hits.map((v) => `<a href="${partHref(v.id)}"><span>${esc(v.name)}</span><span class="it soft">${KIND_ONE[v.kind]}, bar ${v.last}</span></a>`).join("") || `<div class="it soft" style="padding:8px 12px">No part by that name in your score.</div>`;
    return hits;
  };
  f.addEventListener("input", list);
  f.addEventListener("keydown", (e) => { if (e.key === "Enter") { const h = list(); if (h[0]) location.hash = partHref(h[0].id); } if (e.key === "Escape") { f.value = ""; box.innerHTML = ""; } });
}

// ---------- events ----------
document.addEventListener("click", (ev) => {
  const t = ev.target;
  const act = t.closest?.("[data-act]")?.dataset.act;
  if (act === "bookmark") { openBookmark(); return; }
  if (act === "close") { closeSheet(); return; }
  if (act === "twice") { if (cur?.kind === "sheet") { if (playing) stopTwice(); else startTwice(cur, true); } return; }
  const step = t.closest?.("[data-step]");
  if (step) { const f = step.closest("form"); const n = Math.max(FIRST, Math.min(TOTAL, Number(f.n.value) + Number(step.dataset.step))); f.n.value = n; f.r.value = n; return; }
  const hit = t.closest?.(".hit");
  if (hit?.dataset.ch) location.hash = `#/ch/${hit.dataset.ch}${hit.dataset.focus ? `?v=${encodeURIComponent(hit.dataset.focus)}` : ""}`;
});
document.addEventListener("keydown", (ev) => {
  if (cur?.kind !== "sheet" || ev.target.closest?.("input")) return;
  if (ev.key === "ArrowRight" || ev.key === "ArrowLeft") {
    stopTwice();
    cur.sel = Math.max(0, Math.min(cur.bar.n - 1, cur.sel + (ev.key === "ArrowRight" ? 1 : -1)));
    drawPen(cur); readFact(cur);
    ev.preventDefault();
  }
});
document.addEventListener("input", (ev) => {
  const f = ev.target.closest?.("form[data-form=bookmark]");
  if (!f) return;
  if (ev.target.name === "r") f.n.value = ev.target.value;
  if (ev.target.name === "n") f.r.value = ev.target.value;
});
document.addEventListener("submit", (ev) => {
  const f = ev.target.closest?.("form[data-form=bookmark]");
  if (!f) return;
  ev.preventDefault();
  setPos(Number.parseInt(f.n.value, 10));
});
let lastDepth = 0;
addEventListener("hashchange", async () => {
  const r = parse();
  const dir = r.depth > lastDepth ? 1 : r.depth < lastDepth ? -1 : 1;
  lastDepth = r.depth;
  await go(r, { dir });
});

// ---------- start ----------
app.innerHTML = `<main id="stage"></main>`;
await document.fonts.ready;
if (pos != null) await load(pos);
let first = parse();
if (FRAME === 1 || FRAME === 2 || PLAY) first = { name: "sheet", n: null, v: null, k: null, depth: 0 };
if (FRAME === 3 && M) {
  // the frame's pair: the lifted voice of your bar and the partner it shares the most joining facts with
  const bar = barAt(pos);
  const v = liftedOf(bar);
  let best = null;
  for (const w of M.voices.values()) {
    if (w === v) continue;
    const n = duetOf(M, v, w).links.length;
    if (n && (!best || n > best.n)) best = { w, n };
  }
  if (best) first = { name: "duet", a: v.id, b: best.w.id, depth: 3 };
}
if (FRAME === 4 && M) first = { name: "parts", q: barAt(pos)?.rank?.[1]?.name.slice(0, 3) ?? "", depth: 1 };
lastDepth = first.depth;
await go(first);
if (FRAME === 2 && cur.kind === "sheet") {
  // the second pass caught at its sixth beat: everyone sounding, the part's notes dented in blue
  const lenSolo = LEAD + cur.bar.n * BEAT + TAIL_SOLO;
  startTwice(cur, false, { frozenAt: lenSolo + LEAD + Math.min(cur.bar.n - 1, 5) * BEAT + BEAT * 0.6 });
}
if (FRAME === 4 && cur.kind === "parts") {
  const v = barAt(pos)?.rank?.[1];
  if (v) cur.page.querySelector(`.prow[data-v="${CSS.escape(v.id)}"]`)?.classList.add("touched");
}
ready();
if (PLAY && cur.kind === "sheet") {
  cur.played = true;
  if (PLAY === "lift") {
    setLifted(cur, false);
    setTimeout(() => liftAnim(cur, true), 100);
    setTimeout(() => liftAnim(cur, false), 1500);
  } else if (PLAY === "twice") {
    setTimeout(() => startTwice(cur, false), 60);
  } else if (PLAY === "advance") {
    const bar = barAt(pos);
    const prev = M.bars[M.bars.indexOf(bar) - 1];
    if (prev) advance(cur, prev.ch, prev);
  }
}
