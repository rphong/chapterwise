// Roll Call: the library calls the people of the last chapter you finished, one name at a time, as
// large as the screen allows. Flick a name you know; hold one and its card splits open on a dated
// clue, then its latest facts, and the opened name becomes the heading of the page that arrives.
// All data comes through core/wiki.js. ?frame=1..4 stages the drawing brief's four stills; without it
// the page runs live from the stored chapter (hold, tap and flick work; nothing is saved).
import { Wiki, position } from "../../core/wiki.js";
import { renderRefs, synopsisFor, weight, refIds, rangeText } from "../../core/gate.js";
import { bookHref, href } from "../../core/routes.js";

const qs = new URLSearchParams(location.search);
const FRAME = qs.has("frame") ? Math.min(4, Math.max(1, Number.parseInt(qs.get("frame"), 10) || 1)) : 0;
const W = innerWidth, H = innerHeight, PHONE = W < 700;
const C = {
  apricot: "#f8a866", deep: "#c96f31", under: "#e8915a", ink: "#2b140a", sliver: "#160701",
  milk: "#7b4422", light: "#fff6e8", paper: "#fffaf2",
};
const SVGNS = "http://www.w3.org/2000/svg";
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
const fmt = (n) => Number(n).toLocaleString("en-US");

const stage = document.getElementById("stage");
const ui = document.getElementById("ui");
stage.setAttribute("width", W);
stage.setAttribute("height", H);
stage.setAttribute("viewBox", `0 0 ${W} ${H}`);

function S(tag, attrs = {}, parent = stage) {
  const n = document.createElementNS(SVGNS, tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  parent.appendChild(n);
  return n;
}
function put(html, x, y, o = {}) {
  const n = document.createElement(o.tag ?? "div");
  n.className = `abs ${o.cls ?? ""}`;
  n.innerHTML = html;
  n.style.left = `${x}px`;
  n.style.top = `${y}px`;
  if (o.w != null) n.style.width = `${o.w}px`;
  if (o.h != null) n.style.height = `${o.h}px`;
  if (o.style) n.style.cssText += o.style;
  for (const [k, v] of Object.entries(o.attrs ?? {})) n.setAttribute(k, v);
  (o.parent ?? ui).appendChild(n);
  return n;
}

// ---------- the display face: measured on a canvas, drawn as SVG text ----------
const FACE = "Fraunces", FS = 200;
await Promise.all([
  document.fonts.load(`900 ${FS}px "${FACE}"`),
  document.fonts.load(`400 17px "Newsreader"`),
  document.fonts.load(`italic 400 17px "Newsreader"`),
  document.fonts.load(`600 17px "Newsreader"`),
]).catch(() => {});
const mctx = document.createElement("canvas").getContext("2d");
mctx.font = `900 ${FS}px "${FACE}"`;
let KX = 1; // canvas-to-SVG width correction, measured once below
function ink(text) {
  mctx.font = `900 ${FS}px "${FACE}"`;
  const m = mctx.measureText(text);
  return { left: m.actualBoundingBoxLeft * KX, right: m.actualBoundingBoxRight * KX,
    asc: m.actualBoundingBoxAscent, desc: Math.max(0, m.actualBoundingBoxDescent) };
}
const XH = () => ink("x").asc; // x-height at FS
function scaled(text, sx, sy) {
  const m = ink(text);
  return { text, m, sx, sy, w: (m.left + m.right) * sx, asc: m.asc * sy, desc: m.desc * sy, h: (m.asc + m.desc) * sy, xh: XH() * sy };
}
const inkW = (t) => { const m = ink(t); return m.left + m.right; };
const inkH = (t) => { const m = ink(t); return m.asc + m.desc; };
// One line whose ink is exactly w wide, condensed by c (1 = as drawn).
const fitW = (t, w, c) => { const sx = w / inkW(t); return scaled(t, sx, sx / c); };
// One line whose ink is exactly h tall.
const fitH = (t, h, c) => { const sy = h / inkH(t); return scaled(t, sy * c, sy); };
// Lines each spanning w (a justified stack), one condensation for all, aiming at a total ink height.
function stack(lines, w, target, cMin = 0.42, cMax = 1) {
  const base = lines.map((t) => ({ t, sx: w / inkW(t), m: ink(t) }));
  const sum = base.reduce((n, b) => n + (b.m.asc + b.m.desc) * b.sx, 0);
  const c = Math.min(cMax, Math.max(cMin, sum / target));
  return base.map((b) => scaled(b.t, b.sx, b.sx / c));
}
function drawText(parent, f, x, base, fill = C.ink) {
  const t = S("text", {
    x: 0, y: 0, class: "disp", "font-size": FS, fill,
    transform: `translate(${(x + f.m.left * f.sx).toFixed(2)} ${base.toFixed(2)}) scale(${f.sx.toFixed(5)} ${f.sy.toFixed(5)})`,
  }, parent);
  t.textContent = f.text;
  return t;
}

let defs, uid = 0;
function reset() {
  stage.replaceChildren();
  ui.replaceChildren();
  defs = S("defs");
  defs.innerHTML = `
  <filter id="soft" x="-10%" y="-10%" width="120%" height="130%"><feGaussianBlur stdDeviation="10"/></filter>
  <filter id="soft4" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="5"/></filter>
  <linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a1800" stop-opacity=".42"/><stop offset="1" stop-color="#4a1800" stop-opacity="0"/></linearGradient>
  <linearGradient id="spillUp" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#fff4e2" stop-opacity=".95"/><stop offset=".35" stop-color="#ffd6ac" stop-opacity=".55"/><stop offset="1" stop-color="#ffd6ac" stop-opacity="0"/></linearGradient>
  <linearGradient id="spillDown" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff4e2" stop-opacity=".95"/><stop offset=".35" stop-color="#ffd6ac" stop-opacity=".55"/><stop offset="1" stop-color="#ffd6ac" stop-opacity="0"/></linearGradient>
  <linearGradient id="slit" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe2bd"/><stop offset=".5" stop-color="#fffef9"/><stop offset="1" stop-color="#ffe2bd"/></linearGradient>
  <linearGradient id="flap" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe9d1"/><stop offset=".4" stop-color="#ffcd9c"/><stop offset=".5" stop-color="#eba067"/></linearGradient>
  <linearGradient id="sheetShade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a1200" stop-opacity=".32"/><stop offset="1" stop-color="#3a1200" stop-opacity="0"/></linearGradient>
  <linearGradient id="sheetShadeX" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3a1200" stop-opacity=".34"/><stop offset="1" stop-color="#3a1200" stop-opacity="0"/></linearGradient>
  <radialGradient id="dent" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#4a1a02" stop-opacity=".34"/><stop offset=".5" stop-color="#4a1a02" stop-opacity=".18"/><stop offset=".78" stop-color="#ffe0bd" stop-opacity=".45"/><stop offset="1" stop-color="#ffe0bd" stop-opacity="0"/></radialGradient>`;
}
reset();
{ // the canvas and the SVG must agree on widths, or a fitted name misses its edges
  const p = S("text", { x: 0, y: 0, class: "disp", "font-size": FS, opacity: 0 });
  p.textContent = "Bodyguard Mysteries";
  const svgW = p.getComputedTextLength();
  const cnvW = mctx.measureText("Bodyguard Mysteries").width;
  if (svgW > 0 && cnvW > 0) KX = svgW / cnvW;
  p.remove();
}
function clip(x, y, w, h) {
  const id = `k${++uid}`;
  const cp = S("clipPath", { id, clipPathUnits: "userSpaceOnUse" }, defs);
  S("rect", { x, y, width: w, height: Math.max(0, h) }, cp);
  return `url(#${id})`;
}

// A name card cut straight across at y = cut; the lower piece sits `gap` lower. Lines are placed in the
// closed card's coordinates and belong to the upper piece, the lower piece, or both (cut through).
function card(o) {
  const { x, y, w, h, cut, gap = 0, lines = [], shadow = true, glow = gap < 24, parent = stage } = o;
  const g = S("g", {}, parent);
  if (shadow) S("rect", { x: x + 8, y: y + 16, width: w - 6, height: h + gap - 8, fill: "#120500", opacity: 0.6, filter: "url(#soft)" }, g);
  S("rect", { x, y: cut - 1, width: w, height: gap + 2, fill: gap < 24 ? "url(#slit)" : C.light }, g); // the light behind the cut
  const spill = glow && gap > 0 ? Math.min(40, 16 + gap * 1.6) : 0; // light on the card's surface beside a thin crack, under the ink
  const up = S("g", {}, g);
  S("rect", { x, y, width: w, height: cut - y, fill: C.apricot }, up);
  if (spill) S("rect", { x, y: cut - spill, width: w, height: spill, fill: "url(#spillUp)" }, up);
  const upInk = S("g", { "clip-path": clip(x, y, w, cut - y) }, up);
  for (const L of lines) if (L.piece !== "lower") drawText(upInk, L.f, L.x, L.base, L.fill);
  const low = S("g", { transform: `translate(0 ${gap})` }, g);
  if (gap > 0) { // the lower piece's cut face, seen from just above, with the cut strokes of letters that cross it
    const face = Math.min(7, Math.max(2.5, gap * 0.2));
    S("rect", { x, y: cut - face, width: w, height: face + 1, fill: C.deep }, low);
    const fk = S("g", { "clip-path": clip(x, cut - face, w, face) }, low);
    for (const L of lines) if (L.piece === "both") drawText(fk, L.f, L.x, L.base - face, C.sliver);
  }
  S("rect", { x, y: cut, width: w, height: y + h - cut, fill: C.apricot }, low);
  if (spill) S("rect", { x, y: cut, width: w, height: spill, fill: "url(#spillDown)" }, low);
  const lowInk = S("g", { "clip-path": clip(x, cut, w, y + h - cut) }, low);
  for (const L of lines) if (L.piece !== "upper") drawText(lowInk, L.f, L.x, L.base, L.fill);
  if (gap > 0) S("rect", { x, y: cut, width: w, height: Math.max(2, Math.min(gap * 0.6, 24)), fill: "url(#shade)" }, g);
  return { g, up, low, x, y, w, h, cut, gap, bottom: y + h + gap };
}

// The turned corner of a card: under it, the next card of the call.
function dogEar(cd, size, label) {
  const X = cd.x + cd.w, Y = cd.y + cd.h, g = cd.low;
  S("path", { d: `M${X - size} ${Y}L${X} ${Y}L${X} ${Y - size}Z`, fill: C.under }, g);
  S("path", { d: `M${X - size} ${Y}L${X} ${Y - size}`, stroke: "#8a4317", "stroke-opacity": 0.35, "stroke-width": 1 }, g);
  S("path", { d: `M${X - size + 4} ${Y + 2}L${X + 2} ${Y - size + 4}L${X - size - 6} ${Y - size - 8}Z`, fill: "#3a1200", opacity: 0.4, filter: "url(#soft4)" }, g);
  S("path", { d: `M${X - size} ${Y}L${X} ${Y - size}L${X - size} ${Y - size}Z`, fill: "url(#flap)" }, g);
  const top = Y - size + cd.gap;
  put(label, X - size + 7, top + 7, { tag: "button", cls: "ear", w: size * 0.64, h: size * 0.5, attrs: { "aria-label": label.replace(/<[^>]+>/g, " ") } });
}

// The crack's lip, where a hold begins.
function lip(cd, label, right) {
  const n = put(esc(label), 0, 0, { tag: "button", cls: "lip" });
  const r = n.getBoundingClientRect();
  n.style.left = `${cd.x + cd.w - r.width - right}px`;
  n.style.top = `${cd.cut + cd.gap / 2 - r.height / 2}px`;
  return n;
}

// A dated clue set into the opening: the clue in the display face, its chapter after it.
function clueIn(cd, clue, o = {}) {
  const pad = o.pad ?? 12, left = o.left ?? cd.x + 16, maxW = o.maxW ?? cd.w - 32;
  let hgt = cd.gap - 2 * pad - (o.below ?? 0);
  const dateSize = Math.max(16, hgt * 0.52);
  const dateW = (String(clue.ch).length + 2) * dateSize * 0.6;
  let f = fitH(clue.text, hgt, o.c ?? 0.8);
  if (f.w + dateW > maxW) f = fitW(clue.text, maxW - dateW, o.c ?? 0.8);
  const base = cd.cut + pad + (hgt - f.h) / 2 + f.asc + 2;
  drawText(cd.g, f, left, base);
  const t = S("text", { x: left + f.w + dateSize * 0.45, y: base, fill: C.milk, "font-family": "Newsreader", "font-style": "italic", "font-size": dateSize }, cd.g);
  t.textContent = `· ${clue.ch}`;
  return { base, f };
}

// A pressed thumb, staged.
function dent(x, y, r) {
  S("ellipse", { cx: x, cy: y, rx: r, ry: r * 0.86, fill: "url(#dent)" });
}

// ---------- data ----------
const wiki = new Wiki("../../data");
const idx = await wiki.index();
const TITLE = Object.fromEntries(idx.series.map((s) => [s.id, s.title]));
const MAN = { lotm: await wiki.manifestOf("lotm"), mini: await wiki.manifestOf("mini") };
const stored = { lotm: position.get("lotm"), mini: position.get("mini") };

const lastWritten = (v) => (v.chapters.length ? v.chapters[v.chapters.length - 1].chapter : null);
// The call: the people the last written chapter names. First, the one whose other name is newest (that
// name is the clue a hold gives); else the one the wiki says most about. At 279 the drawing brief
// orders the rest; elsewhere they follow the chapter's own order.
const BRIEF_ORDER = { lotm: { 279: ["klein-moretti", "azik", "jurgen-cooper", "millet-carter"] } };
function callOf(sid, view) {
  const n = lastWritten(view);
  if (n == null) return { n, people: [] };
  const ch = view.byChapter.get(n);
  const ids = [];
  const add = (id) => { const e = view.entities.get(id); if (e && e.type === "character" && !ids.includes(id)) ids.push(id); };
  for (const id of refIds(ch.summary)) add(id);
  for (const f of ch.facts) { add(f.about); for (const id of refIds(f.text)) add(id); }
  const people = ids.map((id) => view.entities.get(id));
  const newest = (e) => Math.max(-1, ...e.aliases.map((a) => a.chapter));
  const first = [...people].sort((a, b) => newest(b) - newest(a) || weight(b) - weight(a))[0];
  let rest = people.filter((e) => e !== first);
  const order = BRIEF_ORDER[sid]?.[view.pos];
  if (order) rest = [...order.map((id) => rest.find((e) => e.id === id)).filter(Boolean), ...rest.filter((e) => !order.includes(e.id))];
  return { n, people: [first, ...rest] };
}
// The smallest dated reminder: the newest other name the book gave this person, else where they were first listed.
function clueOf(e) {
  if (e.aliases.length) {
    const a = [...e.aliases].sort((p, q) => q.chapter - p.chapter)[0];
    return { text: a.name, ch: a.chapter };
  }
  return { text: "First listed", ch: e.intro };
}
const latestOf = (e) => [...e.facts].sort((a, b) => b.chapter - a.chapter || b.order - a.order).slice(0, 2);
const sentences = (t) => String(t).split(/(?<=[.!?])(?<!\b(?:Mr|Mrs|Ms|Dr|St)\.)\s+(?=[A-Z[])/);
const rich = (text, view, sid) => renderRefs(text, view,
  (e, label) => `<a class="nm" href="${esc(bookHref(sid, "../../") + href.entity(e.id))}">${esc(label)}</a>`, esc);
function twoLines(name) {
  const w = name.split(" ");
  if (w.length < 2) return [name];
  let best = 1, bd = Infinity;
  for (let i = 1; i < w.length; i++) {
    const d = Math.abs(w.slice(0, i).join(" ").length - w.slice(i).join(" ").length);
    if (d < bd) { bd = d; best = i; }
  }
  return [w.slice(0, best).join(" "), w.slice(best).join(" ")];
}
function bookInfo(sid, view) {
  const m = MAN[sid];
  return { sid, title: TITLE[sid] ?? m.title, pos: view?.pos ?? null, total: m.last_chapter, missing: view?.missing.length ? rangeText(view.missing) : "" };
}

// ---------- shared pieces of chrome ----------
const finHTML = (b, big = false) => `<label class="fin">Finished <input class="num${big ? " big" : ""}" inputmode="numeric" value="${b.pos}" aria-label="Last chapter finished of ${esc(b.title)}"> of ${fmt(b.total)}</label>`;
function otherChip(o, compact = false) { // the other book: its chapter and its first call, or, unset, its title and a chapter control
  if (!o) return "";
  if (compact) return `<button class="chip" style="min-height:44px;padding:0 14px"><small style="font-size:15px">${esc(o.title)}, ${o.pos} of ${fmt(o.total)}</small></button>`;
  if (o.pos == null) {
    return `<div class="chip" role="group" aria-label="${esc(o.title)}"><span><small>${esc(o.title)}</small>Last finished</span><input class="num" inputmode="numeric" placeholder="" aria-label="Last chapter finished of ${esc(o.title)}"><span>of ${fmt(o.total)}</span></div>`;
  }
  return `<button class="chip"><span><small>${esc(o.title)}, ${o.pos} of ${fmt(o.total)}</small>first call</span>${o.first ? `<span class="nm">${esc(o.first)}</span>` : ""}</button>`;
}
function sheetFacts(e, view, sid, o = {}) {
  return latestOf(e).map((f) => `<article class="fact"><div class="ch">${f.chapter}</div><p>${rich(f.text, view, sid)}${f.correctedBy ? ` <i>Corrected in ${f.correctedBy.chapter}.</i>` : ""}</p><button class="skip">Skip this fact</button></article>`).join("");
}
function storyHTML(e, view, sid, whole) {
  const s = synopsisFor(e);
  const p = s.pieces[s.pieces.length - 1];
  if (!p) return "";
  const text = whole ? p.text : sentences(p.text)[0];
  return `<section class="story"><h3>Story<span>${p.from}–${p.to}${whole ? "" : ", opening"}</span></h3><p>${rich(text, view, sid)}</p></section>`;
}

// ---------- phone ----------
function phoneHead(b, other, y0 = 8) {
  put(`<div class="bk">${esc(b.title)}</div>${other ? otherChip(other, true) : ""}`, 16, y0, { w: W - 32, style: "display:flex;justify-content:space-between;align-items:center;min-height:44px" });
  put(`${finHTML(b)}${b.missing ? `<span class="miss">${esc(b.missing)} not written yet</span>` : ""}`, 16, y0 + 44, { w: W - 32, style: "display:flex;justify-content:space-between;align-items:center" });
  return y0 + 92;
}

function phoneCall({ b, view, call, i = 0, open = false, other, staged = false }) {
  const e = call.people[i];
  const top = phoneHead(b, null);
  put(`Name <b>${i + 1}</b> of ${call.people.length} from ${call.n}`, 16, top, { cls: "lbl" });
  const lines = twoLines(e.name);
  const gutter = open && e.nameSince ? 48 : 0; // the current name's own chapter sits beside it
  const NW = W - 14 - gutter;
  const clue = clueOf(e);
  const gap = open ? 70 : 12;
  const areaTop = top + 30, areaBot = H - 136;
  const fs = stack(lines, NW, Math.min(430, areaBot - areaTop - gap - 20), 0.42, 1);
  const lineGap = 16;
  const blockH = fs.reduce((n, f) => n + f.h, 0) + (fs.length > 1 ? lineGap : 0) + gap;
  let yy = areaTop + Math.max(0, (areaBot - areaTop - blockH) / 2);
  const placed = [];
  let cut;
  if (fs.length > 1) {
    const b1 = yy + fs[0].asc;
    cut = b1 + fs[0].desc + lineGap / 2;
    const b2 = cut + lineGap / 2 + fs[1].asc;
    placed.push({ f: fs[0], x: 7, base: b1, piece: "upper" }, { f: fs[1], x: 7, base: b2, piece: "lower" });
  } else {
    const b1 = yy + fs[0].asc;
    cut = b1 - fs[0].xh / 2;
    placed.push({ f: fs[0], x: 7, base: b1, piece: "both" });
  }
  const cd = card({ x: 0, y: 0, w: W, h: H - gap, cut, gap, lines: placed, shadow: false });
  const lowBase = placed[placed.length - 1].base + gap;
  if (gutter) {
    const t = S("text", { x: W - 10, y: lowBase, fill: C.milk, class: "disp", "font-size": 30, "text-anchor": "end" }, cd.g);
    t.textContent = String(e.nameSince);
  }
  if (open) {
    clueIn(cd, clue, { pad: 14, left: 9, maxW: W - 22 - gutter });
    if (gutter) { // the clue's own chapter in the same margin
      // (clueIn already prints it after the clue; the margin keeps only the name's)
    }
  } else {
    lip(cd, "Hold for a clue", 14);
  }
  dogEar(cd, 124, "Flick if<br>familiar");
  put(otherChip(other), 16, H - 122);
  put(`<button class="btn">Find a name</button>`, 16, H - 62);
  if (staged) {
    const dx = W * 0.62, dy = lowBase - placed[placed.length - 1].f.h * 0.42;
    dent(dx, dy, 38);
    put(`Sample hold · no reading history saved`, 16, lowBase + 16, { cls: "note", w: W * 0.62 });
  }
}

function phoneHeld({ b, view, call, i = 0, other }) {
  const e = call.people[i];
  const clue = clueOf(e);
  // the sheet first, measured; the heading takes the room that is left
  const footH = 66;
  const sheet = put(`<div class="facts">${sheetFacts(e, view, b.sid)}</div><div style="height:12px"></div>${storyHTML(e, view, b.sid, false)}`,
    0, 0, { cls: "sheet tight", w: W, style: "padding:0 0 0 14px;visibility:hidden" });
  sheet.querySelectorAll(".story").forEach((s) => (s.style.paddingRight = "16px"));
  const sheetH = sheet.getBoundingClientRect().height;
  const headTop = phoneHead(b, other);
  const lines = twoLines(e.name);
  const gap = 52;
  const room = H - footH - sheetH - headTop - gap - 30; // ink height the two name lines may take
  const keepW = 58;
  const last = lines[lines.length - 1];
  const base1 = fitW(last, W - 14, 1); // the longer line spans the width; one scale for both lines
  const natural = lines.reduce((n, t) => n + scaled(t, base1.sx, base1.sy).h, 0);
  const c = Math.min(1.2, Math.max(0.55, natural / Math.max(60, room)));
  const fs = lines.map((t) => scaled(t, base1.sx, base1.sx / c));
  const placed = [];
  let cut;
  const b1 = headTop + 4 + fs[0].asc;
  if (fs.length > 1) {
    cut = b1 + fs[0].desc + 6;
    placed.push({ f: fs[0], x: 7 + keepW, base: b1, piece: "upper" }, { f: fs[1], x: 7, base: cut + 6 + fs[1].asc, piece: "lower" });
  } else {
    cut = b1 - fs[0].xh / 2;
    placed.push({ f: fs[0], x: 7, base: b1, piece: "both" });
  }
  const lp = placed[placed.length - 1];
  const bandBot = lp.base + lp.f.desc + gap + 12;
  const cd = card({ x: 0, y: 0, w: W, h: bandBot - gap, cut, gap, lines: placed, shadow: false });
  clueIn(cd, clue, { pad: 11, left: 9, maxW: W - 24 });
  put(`Keep`, 12, placed[0].base - 26, { cls: "lbl", style: "font-size:20px;color:#2b140a" });
  put(`Sample hold ·<br>no reading history saved`, W - 196, placed[0].base - 40, { cls: "note", w: 182, style: "text-align:right;font-size:14px" });
  S("rect", { x: 0, y: bandBot, width: W, height: H - bandBot, fill: C.paper });
  S("rect", { x: 0, y: bandBot, width: W, height: 16, fill: "url(#sheetShade)" });
  sheet.style.top = `${bandBot + 2}px`;
  sheet.style.visibility = "visible";
  sheet.style.background = "transparent";
  put(`<div class="tabs"><div class="seg" role="group" aria-label="Show"><button aria-pressed="true">Latest</button><button aria-pressed="false">Story</button></div><button class="btn">Find a name</button></div>`,
    0, H - footH, { w: W, h: footH, style: `padding:10px 14px 0;background:${C.paper};border-top:1px solid rgba(43,20,10,.18)` });
}

// ---------- desktop ----------
function deskHead(b, other, dark = true) {
  put(`<div style="display:flex;align-items:center;gap:26px"><div class="bk" style="font-size:21px">${esc(b.title)}</div>${b.pos != null ? finHTML(b) : ""}${b.missing ? `<span class="miss" style="font-size:16px">${esc(b.missing)} not written yet</span>` : ""}</div>
    <div style="display:flex;align-items:center;gap:14px">${otherChip(other)}<button class="btn light">Find a name</button></div>`,
  40, 18, { w: W - 80, cls: dark ? "on-table" : "", style: "display:flex;justify-content:space-between;align-items:center;min-height:56px" });
}

function queue(call, i, x, y, w) {
  const rest = call.people.slice(i + 1);
  if (!rest.length) return;
  put(`Then`, x, y, { cls: "lbl on-table", style: "font-size:18px" });
  rest.forEach((e, k) => {
    const cy = y + 36 + k * 102, ch = 84;
    S("rect", { x: x + 6, y: cy + 10, width: w - 4, height: ch, fill: "#120500", opacity: 0.5, filter: "url(#soft4)" });
    S("rect", { x, y: cy, width: w, height: ch, fill: C.apricot, opacity: 1 - k * 0.12 });
    const f = fitW(e.name, w - 32, 0.78);
    const g = f.h > ch - 30 ? fitH(e.name, ch - 30, 0.78) : f;
    drawText(stage, g, x + 16, cy + (ch - g.h) / 2 + g.asc);
  });
}

function deskCall({ b, view, call, i = 0, open = false, other, staged = false }) {
  const e = call.people[i];
  deskHead(b, other);
  const clue = clueOf(e);
  const x = 40, y = 96, w = 1084;
  const facts = open && e.nameSince ? latestOf(e).filter((f) => f.slot === "name").slice(0, 1) : [];
  const gap = open ? (facts.length ? 156 : 96) : 14;
  const dateW = open && e.nameSince ? 86 : 0;
  const lipRoom = open ? 0 : 196; // the lip sits on the crack beyond the last letter, never over it
  const NW = w - 88 - dateW - lipRoom;
  let f = fitW(e.name, NW, open ? 0.46 : 0.4);
  const maxH = open ? 290 : 370;
  if (f.h > maxH) f = scaled(e.name, f.sx, f.sx / (f.sx * (f.m.asc + f.m.desc) / maxH));
  const h = H - 40 - y - gap;
  const mid = y + (h + gap) / 2 + 6;
  const base = mid - (f.h + gap) / 2 + f.asc;
  const cut = base - f.xh * 0.52;
  const cd = card({ x, y, w, h, cut, gap, lines: [{ f, x: x + 44, base, piece: "both" }] });
  put(`Name <b>${i + 1}</b> of ${call.people.length} from ${call.n}`, x + 44, y + 28, { cls: "lbl", style: "font-size:18px" });
  if (dateW) {
    const t = S("text", { x: x + 44 + f.w + 18, y: base + gap, fill: C.milk, class: "disp", "font-size": 44 }, cd.g);
    t.textContent = String(e.nameSince);
  }
  if (open) {
    const below = facts.length ? 52 : 0;
    clueIn(cd, clue, { pad: 18, left: x + 46, maxW: w - 120, below, c: 0.85 });
    if (facts.length) {
      const fct = facts[0];
      put(`<span class="disp" style="font-size:24px;color:${C.milk};margin-right:14px">${fct.chapter}</span>${rich(fct.text, view, b.sid)}`, x + 46, cut + gap - 18 - 44, { w: w - 140, style: "font-size:23px;line-height:1.3;display:flex;align-items:baseline" });
    }
  } else {
    lip(cd, "Hold for a clue", 44);
  }
  dogEar(cd, 150, "Flick if<br>familiar");
  queue(call, i, 1160, 104, 240);
  if (staged) {
    const lb = base + gap;
    dent(x + 44 + f.w * 0.72, lb - f.xh * 0.2, 46);
    put(`Sample hold · no reading history saved`, x + 44, lb + f.desc + 26, { cls: "note", style: "font-size:17px" });
  }
}

function deskHeld({ b, view, call, i = 0, other }) {
  const e = call.people[i];
  deskHead(b, other);
  const clue = clueOf(e);
  // the sheet, under the lifted card
  const sx0 = 560, sy0 = 112, sw = W - 40 - sx0, sh = H - 40 - sy0;
  S("rect", { x: sx0 + 6, y: sy0 + 12, width: sw, height: sh, fill: "#120500", opacity: 0.5, filter: "url(#soft)" });
  S("rect", { x: sx0, y: sy0, width: sw, height: sh, fill: C.paper });
  const textX = sx0 + 96, textW = Math.min(700, sw - 136);
  put(`<div class="lbl" style="font-size:18px;margin:0 0 10px">Latest</div><div class="facts">${sheetFacts(e, view, b.sid)}</div><div style="height:22px"></div>${storyHTML(e, view, b.sid, true)}
    <div class="tabs" style="margin-top:22px"><button class="btn solid">Story so far</button><button class="btn">Next name</button></div>`,
  textX, sy0 + 30, { w: textW, cls: "roomy" });
  // the card, held open at left
  const x = 40, y = 96, w = 560;
  const lines = twoLines(e.name);
  const gap = 92;
  const fs = stack(lines, w - 56, 430, 0.42, 1);
  const top = y + 96;
  const placed = [];
  const b1 = top + fs[0].asc;
  let cut;
  if (fs.length > 1) {
    cut = b1 + fs[0].desc + 10;
    placed.push({ f: fs[0], x: x + 28, base: b1, piece: "upper" }, { f: fs[1], x: x + 28, base: cut + 10 + fs[1].asc, piece: "lower" });
  } else {
    cut = b1 - fs[0].xh / 2;
    placed.push({ f: fs[0], x: x + 28, base: b1, piece: "both" });
  }
  const h = H - 40 - y - gap;
  const cd = card({ x, y, w, h, cut, gap, lines: placed });
  S("rect", { x: x + w, y: sy0, width: 26, height: sh, fill: "url(#sheetShadeX)" });
  clueIn(cd, clue, { pad: 18, left: x + 30, maxW: w - 60, c: 0.85 });
  put(`Keep`, x + 28, y + 30, { cls: "lbl", style: "font-size:24px;color:#2b140a" });
  put(`Sample hold · no reading history saved`, x + 28, y + h + gap - 58, { cls: "note", style: "font-size:17px" });
}

function firstVisit() {
  const books = idx.series.map((s) => ({ sid: s.id, title: TITLE[s.id], total: MAN[s.id].last_chapter }));
  const ask = (bk, big) => `<div class="ask"><span class="q">Last chapter finished?</span><input class="num${big ? " big" : ""}" inputmode="numeric" aria-label="Last chapter finished of ${esc(bk.title)}"><span class="of">of ${fmt(bk.total)}</span><button class="btn solid">Start here</button></div>`;
  if (PHONE) {
    put(`<span class="disp" style="font-size:22px;color:#f3b27e">Chapterwise</span>`, 16, 12);
    const [bk, mini] = books;
    const lines = twoLines(bk.title);
    const fs = stack(lines, W - 14, 300, 0.42, 1);
    const gap = 196, y = 52;
    const b1 = y + 22 + fs[0].asc;
    const cut = b1 + fs[0].desc + 8;
    const placed = [{ f: fs[0], x: 7, base: b1, piece: "upper" }, { f: fs[1], x: 7, base: cut + 8 + fs[1].asc, piece: "lower" }];
    const h = placed[1].base + fs[1].desc + 22 - y;
    const cd = card({ x: 0, y, w: W, h, cut, gap, lines: placed });
    put(`<div class="q" style="font-style:italic;font-size:22px;margin-bottom:4px">Last chapter finished?</div>
      <div style="display:flex;align-items:flex-end;gap:12px"><input class="num big" inputmode="numeric" aria-label="Last chapter finished of ${esc(bk.title)}"><span style="font-size:19px;padding-bottom:12px">of ${fmt(bk.total)}</span></div>
      <button class="btn solid" style="margin-top:14px;min-width:170px">Start here</button>`, 16, cut + 18, { w: W - 32 });
    // the other book, offered below with its own cut, closed; its lip sits beyond its last letter
    const my = cd.bottom + 22, mh = Math.min(150, H - my - 14);
    const mf = fitW(mini.title, W - 28 - 172, 0.62);
    const mbase = my + (mh - 10 - mf.h) / 2 + mf.asc;
    const mc = card({ x: 0, y: my, w: W, h: mh - 10, cut: mbase - mf.xh * 0.5, gap: 10, lines: [{ f: mf, x: 14, base: mbase, piece: "both" }] });
    lip(mc, "Set a chapter", 12);
    return;
  }
  put(`<span class="disp" style="font-size:26px;color:#f3b27e">Chapterwise</span><span class="lbl on-table" style="margin-left:14px;font-size:17px">refreshers that stop where you stopped</span>`, 40, 26);
  let y = 88;
  books.forEach((bk, k) => {
    const w = k === 0 ? W - 80 : 900, gap = k === 0 ? 112 : 100;
    const f = fitW(bk.title, w - 96, 0.62);
    const fh = Math.min(f.h, k === 0 ? 206 : 122);
    const g = f.h > fh ? scaled(bk.title, f.sx, f.sx / (f.sx * (f.m.asc + f.m.desc) / fh)) : f;
    const base = y + 38 + g.asc;
    const cut = base - g.xh * 0.5;
    const cd = card({ x: 40, y, w, h: g.h + 74, cut, gap, lines: [{ f: g, x: 88, base, piece: "both" }] });
    put(ask(bk, k === 0), 90, cut + (gap - 64) / 2, { w: w - 120 });
    y = cd.bottom + 34;
  });
}

// ---------- frames ----------
async function returning() {
  const view = await wiki.viewOf("lotm", stored.lotm);
  const b = bookInfo("lotm", view);
  let other = null;
  if (stored.mini != null) {
    const mv = await wiki.viewOf("mini", stored.mini);
    const mc = callOf("mini", mv);
    other = { ...bookInfo("mini", mv), first: mc.people[0]?.name };
  }
  return { b, view, call: callOf("lotm", view), other };
}

async function early() {
  // The early reader is staged from the reader's own data: chapter 12 is below the stored chapter,
  // so its view is already allowed. The other book is shown unset.
  const n = Math.min(12, stored.lotm);
  const view = await wiki.viewOf("lotm", n);
  return { b: bookInfo("lotm", view), view, call: callOf("lotm", view), other: { ...bookInfo("mini", null), pos: null } };
}

async function draw(frame) {
  reset();
  if (frame === 4 || stored.lotm == null) return firstVisit();
  if (frame === 3 && stored.lotm >= 12) {
    const d = await early();
    return PHONE ? phoneCall({ ...d, open: true, staged: true }) : deskCall({ ...d, open: true, staged: true });
  }
  const d = await returning();
  if (frame === 2) return PHONE ? phoneHeld(d) : deskHeld(d);
  return PHONE ? phoneCall(d) : deskCall(d);
}

// Live, with no frame given: hold opens the clue, holding on brings Latest, a tap skips the clue, a flick
// (or the turned corner) calls the next name. Nothing is stored and nothing is timed for recognition.
async function runLive() {
  const d = await returning();
  if (!d.call.people.length) return draw(4);
  const st = { i: 0, mode: "call", down: false, x0: 0, y0: 0, t: 0, timers: [] };
  const show = () => {
    reset();
    const o = { ...d, i: st.i };
    if (st.mode === "held") return PHONE ? phoneHeld(o) : deskHeld(o);
    return PHONE ? phoneCall({ ...o, open: st.mode === "clue" }) : deskCall({ ...o, open: st.mode === "clue" });
  };
  const next = () => { st.i = (st.i + 1) % d.call.people.length; st.mode = "call"; show(); };
  const stop = () => { st.timers.forEach(clearTimeout); st.timers = []; };
  document.body.style.touchAction = "none";
  show();
  addEventListener("pointerdown", (ev) => {
    const ctl = ev.target.closest("button,input,a,label");
    if (ctl && !ctl.classList.contains("lip")) return;
    st.down = true; st.x0 = ev.clientX; st.y0 = ev.clientY; st.t = performance.now();
    stop();
    if (st.mode === "call") st.timers.push(setTimeout(() => { st.mode = "clue"; show(); }, 200));
    if (st.mode !== "held") st.timers.push(setTimeout(() => { st.mode = "held"; show(); }, 1400));
  });
  addEventListener("pointermove", (ev) => {
    if (!st.down) return;
    if (Math.abs(ev.clientX - st.x0) > 70 || Math.abs(ev.clientY - st.y0) > 90) { st.down = false; stop(); next(); }
  });
  addEventListener("pointerup", () => {
    if (!st.down) return;
    st.down = false; stop();
    if (performance.now() - st.t < 200 && st.mode !== "held") { st.mode = "held"; show(); }
  });
  ui.addEventListener("click", (ev) => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.classList.contains("ear") || b.textContent.trim() === "Next name") return next();
    if (b.classList.contains("skip")) { // this visit's sheet only: the entry and its corrections are untouched
      const art = b.closest(".fact");
      art.dataset.keep = art.innerHTML;
      art.innerHTML = `<div class="ch"></div><p class="note">Skipped for tonight.</p><button class="btn" style="margin:6px 0">Restore</button>`;
    } else if (b.textContent.trim() === "Restore") {
      const art = b.closest(".fact");
      art.innerHTML = art.dataset.keep;
    }
  });
}

if (FRAME || stored.lotm == null) await draw(FRAME || 4);
else await runLive();
const grain = document.getElementById("grain");
{ // a fixed paper grain, the same on every load
  const c = document.createElement("canvas");
  c.width = c.height = 180;
  const g = c.getContext("2d");
  const img = g.createImageData(180, 180);
  let s = 20261212;
  for (let k = 0; k < img.data.length; k += 4) {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    const v = 128 + ((s >>> 8) / 16777216 - 0.5) * 70;
    img.data[k] = img.data[k + 1] = img.data[k + 2] = v;
    img.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  grain.style.backgroundImage = `url(${c.toDataURL()})`;
}
requestAnimationFrame(() => requestAnimationFrame(() => { document.documentElement.dataset.cwReady = "1"; }));
