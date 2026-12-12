// Top Billing: the last ten chapters the reader finished, printed as a playbill set from the view.
// Every bill is composed here from data (compose.js), cut in generated wood type (woodtype.js) and
// printed by press.js. All data comes through core/wiki.js.
import { Wiki, position } from "../../core/wiki.js";
import { renderRefs } from "../../core/gate.js";
import { compose, paint, measureFace, displayLine, FACE } from "./compose.js";
import { makePress } from "./press.js";

const SID = "lotm";
const qs = new URLSearchParams(location.search);
const FRAME = qs.has("frame") ? Math.min(4, Math.max(1, Number.parseInt(qs.get("frame"), 10) || 1)) : 0;
const VW = innerWidth, VH = innerHeight, PHONE = VW < 700;
const DPR = Math.min(2, devicePixelRatio || 1);
const CDPR = Math.min(DPR, 4096 / VW, 4096 / VH); // the press canvas, kept within 4096 px a side
const $over = document.getElementById("over");
let $canvas = document.getElementById("press");
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);

const PAPER = [233, 230, 221];
const paperAt = (age) => { // older bills: warmer and a little darker, as paper is
  const [r, g, b] = PAPER;
  return `rgb(${Math.round(r - 6 * age)},${Math.round(g - 12 * age)},${Math.round(b - 26 * age)})`;
};
const CARD = "rgb(238,233,219)";
const LIGHT = [-0.62, -0.55, 0.56];
const rnd = (i) => Math.sin(i * 12.9898 + 4.1) * 0.5; // fixed scatter, the same on every load

let readySet = false;
const ready = () => {
  if (readySet) return;
  readySet = true;
  requestAnimationFrame(() => requestAnimationFrame(() => { document.documentElement.dataset.cwReady = "1"; }));
};

await Promise.all([
  document.fonts.load(`400 20px "Old Standard TT"`),
  document.fonts.load(`italic 400 20px "Old Standard TT"`),
  document.fonts.load(`700 20px "Old Standard TT"`),
]).catch(() => {});
const mctx = document.createElement("canvas").getContext("2d");
measureFace(mctx);

const wiki = new Wiki("../../data");
const man = await wiki.open(SID);
const pos = position.get(SID);

// ---------- the bills: one per ten-chapter stretch of the story pieces in the view ----------
function stretchesOf(view) {
  const spans = new Map();
  for (const e of view.entities.values()) for (const p of e.pieces) spans.set(`${p.from}-${p.to}`, [p.from, p.to]);
  let list = [...spans.values()];
  list = list.filter(([a, b]) => !list.some(([c, d]) => c >= a && d <= b && (c !== a || d !== b)));
  list.sort((x, y) => x[0] - y[0]);
  const lastWritten = view.chapters.length ? view.chapters[view.chapters.length - 1].chapter : 0;
  const end = list.length ? list[list.length - 1][1] : 0;
  if (lastWritten > end) list.push([end + 1, lastWritten, true]);
  const out = [];
  for (const [a, b, proof] of list) {
    const prev = out.length ? out[out.length - 1] : null;
    if (prev && !prev.blank && a > prev.to + 1) out.push({ blank: true, from: prev.to + 1, to: a - 1 });
    out.push({ from: a, to: b, proof: !!proof });
  }
  return out;
}

const viewCache = new Map();
async function viewAt(n) {
  if (!viewCache.has(n)) viewCache.set(n, wiki.at(n));
  return viewCache.get(n);
}

async function billFor(st, mine) {
  const v = await viewAt(st.to);
  const inside = (f) => f.chapter >= st.from && f.chapter <= st.to;
  const pick = (type) => [...v.entities.values()].filter((e) => e.type === type).map((e) => ({
    id: e.id, name: e.name, facts: e.facts.filter(inside).length, mentions: e.mentions.filter(inside).length,
    isNew: e.intro >= st.from, aliases: e.aliases.map((a) => a.name), e,
  })).filter((x) => x.facts + x.mentions > 0);
  const n = st.to - st.from + 1;
  const span = mine
    ? (n === 1 ? "the last chapter you finished" : `the last ${n === 10 ? "ten" : n} chapters you finished`)
    : `chapters ${st.from} to ${st.to}`;
  return {
    ...st, title: man.title, view: v,
    cast: pick("character"), groups: pick("group"), places: pick("place"),
    chapters: v.chapters.filter((c) => c.chapter >= st.from && c.chapter <= st.to).map((c) => ({ n: c.chapter, title: c.title })),
    legend: `Everyone the book named in ${span}, billed by how much it said about them there: the more it said, the larger the type.`,
    foot: ["† Named for the first time in these chapters.",
      mine ? `Every name as it was known at chapter ${st.to}, the last you finished.` : `Every name as it was known at chapter ${st.to}.`],
  };
}

// Set a bill to fill a sheet: the base size is solved so the composition fills the height exactly.
function setToSheet(bill, W, H, o = {}) {
  const pad = o.pad ?? Math.max(16, Math.round(W * 0.055));
  const woodMin = o.woodMin ?? 14;
  const tries = o.sections ? [o.sections] : [null, ["cast", "groups", "places"], ["cast", "groups"], ["cast"]];
  let best = null;
  for (const sections of tries) {
    let lo = 1.5, hi = 26;
    best = null;
    for (let i = 0; i < 13; i++) {
      const s0 = (lo + hi) / 2;
      const L = compose(bill, { W, pad, s0, woodMin, sections }, mctx);
      if (L.height <= H) { best = L; lo = s0; } else hi = s0;
    }
    if (best && lo >= (o.minS0 ?? 0)) break;
  }
  return best ?? compose(bill, { W, pad, s0: 1.5, woodMin, sections: ["cast"] }, mctx);
}
function setFree(bill, W, s0, o = {}) {
  const pad = o.pad ?? Math.max(16, Math.round(W * 0.055));
  return compose(bill, { W, pad, s0, woodMin: o.woodMin ?? 15, sections: o.sections }, mctx);
}

// ---------- the scene: paper and ink as three images, printed by the press ----------
const mk = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });
const layersOf = (o) => o.layers ?? (o.layout ? [{ layout: o.layout }] : []);
class Scene {
  constructor(w, h) {
    this.w = w; this.h = h;
    this.s = Math.min(DPR, 4096 / h, 4096 / w);
    const W = Math.round(w * this.s), H = Math.round(h * this.s);
    this.base = mk(W, H); this.ink = mk(W, H); this.imp = mk(W, H);
    this.b = this.base.getContext("2d");
    this.k = this.ink.getContext("2d");
    this.b.scale(this.s, this.s);
    this.k.scale(this.s, this.s);
    this.k.fillStyle = "#000";
    this.k.fillRect(0, 0, w, h);
    this.ops = [];
  }
  table(cx = this.w / 2, cy = this.h * 0.32) {
    const g = this.b;
    g.fillStyle = "#18191c";
    g.fillRect(0, 0, this.w, this.h);
    const R = Math.max(this.w, this.h) * 0.75;
    const r = g.createRadialGradient(cx, cy, 0, cx, cy, R);
    r.addColorStop(0, "rgba(110,92,68,0.55)");
    r.addColorStop(0.55, "rgba(60,52,44,0.25)");
    r.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, this.w, this.h);
    this.pool = [cx, cy, R];
  }
  place(ctx, o) {
    ctx.translate(o.x + o.w / 2, o.y + o.h / 2);
    ctx.rotate(o.rot ?? 0);
    ctx.translate(-o.w / 2, -o.h / 2);
  }
  // A sheet of paper with layouts printed on it.
  // o: { x, y, w, h, rot, paper, layout | layers: [{ layout, dy, clip: [y0, y1] }], hold, clipH }
  sheet(o) {
    const g = this.b, k = this.k;
    const h = o.clipH ?? o.h;
    g.save();
    this.place(g, o);
    g.shadowColor = `rgba(0,0,0,${o.shadow ?? 0.55})`;
    g.shadowBlur = o.blur ?? 24;
    g.shadowOffsetY = o.drop ?? 9;
    g.fillStyle = o.paper ?? paperAt(0);
    g.fillRect(0, 0, o.w, h);
    g.shadowColor = "transparent";
    // the edges a shade darker, where the paper was handled
    const e = g.createLinearGradient(0, 0, o.w, 0);
    e.addColorStop(0, "rgba(80,60,30,0.10)"); e.addColorStop(0.04, "rgba(80,60,30,0)");
    e.addColorStop(0.96, "rgba(80,60,30,0)"); e.addColorStop(1, "rgba(80,60,30,0.10)");
    g.fillStyle = e;
    g.fillRect(0, 0, o.w, h);
    g.restore();
    k.save();
    this.place(k, o);
    k.globalCompositeOperation = "source-over";
    k.fillStyle = "#000";
    k.fillRect(0, 0, o.w, h);
    k.beginPath();
    k.rect(0, 0, o.w, h);
    k.clip();
    k.globalCompositeOperation = "lighter";
    printLayers(k, o, false);
    k.restore();
    this.ops.push(o);
  }
  // Light falls off away from the lamp, on paper and table alike.
  light() {
    const g = this.b;
    const [cx, cy, R] = this.pool;
    const r = g.createRadialGradient(cx, cy, R * 0.1, cx, cy, R);
    r.addColorStop(0, "rgba(255,246,228,1)");
    r.addColorStop(0.7, "rgba(196,190,180,1)");
    r.addColorStop(1, "rgba(150,146,140,1)");
    g.globalCompositeOperation = "multiply";
    g.fillStyle = r;
    g.fillRect(0, 0, this.w, this.h);
    g.globalCompositeOperation = "source-over";
  }
  finish() {
    // The impression's height map: the ink, blurred (down and up again, which every browser can do).
    const q = 3.2;
    const sm = mk(Math.max(1, Math.round(this.ink.width / q)), Math.max(1, Math.round(this.ink.height / q)));
    const sg = sm.getContext("2d");
    sg.imageSmoothingQuality = "high";
    sg.drawImage(this.ink, 0, 0, sm.width, sm.height);
    const ig = this.imp.getContext("2d");
    ig.imageSmoothingQuality = "high";
    ig.drawImage(sm, 0, 0, this.imp.width, this.imp.height);
    return this;
  }
}
function printLayers(ctx, o, flatInk) {
  for (const ly of layersOf(o)) {
    ctx.save();
    if (ly.clip) { ctx.beginPath(); ctx.rect(0, ly.clip[0], o.w, ly.clip[1] - ly.clip[0]); ctx.clip(); }
    ctx.translate(0, ly.dy ?? 0);
    const k = o.w / ly.layout.W;
    ctx.scale(k, k);
    paint(ctx, ly.layout, { hold: o.hold, flat: flatInk });
    ctx.restore();
  }
}

let press = null;
let scene = null;
let light = LIGHT;
function show(sc) {
  scene = sc;
  document.body.style.height = `${sc.h}px`;
  $over.style.height = `${sc.h}px`;
  $canvas.width = Math.round(VW * CDPR);
  $canvas.height = Math.round(VH * CDPR);
  if (press === null) press = qs.has("flat") ? false : makePress($canvas) || false;
  if (press && press.load(sc)) {
    draw();
  } else {
    press = false;
    flat(sc);
  }
}
function draw() {
  if (press && scene) press.draw({ scroll: scrollY, light, dpr: CDPR });
}
// Without WebGL the same sheets are printed flat in 2D.
function flat(sc) {
  let c = document.getElementById("flat");
  if (!c) {
    c = document.createElement("canvas");
    c.id = "flat";
    $canvas.replaceWith(c);
    $canvas = c;
  }
  c.style.position = "absolute";
  c.style.height = `${sc.h}px`;
  c.width = sc.base.width; c.height = sc.base.height;
  const g = c.getContext("2d");
  g.drawImage(sc.base, 0, 0);
  g.scale(sc.s, sc.s);
  for (const o of sc.ops) {
    if (!layersOf(o).length) continue;
    g.save();
    sc.place(g, o);
    g.beginPath(); g.rect(0, 0, o.w, o.clipH ?? o.h); g.clip();
    if (!o.overlay) { // the sheet's own paper again, so sheets above cover the ink of sheets below
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(sc.base, 0, 0); g.restore();
    }
    printLayers(g, o, true);
    g.restore();
  }
}
addEventListener("scroll", () => requestAnimationFrame(draw), { passive: true });
if (!FRAME) {
  addEventListener("pointermove", (ev) => {
    if (!press) return;
    light = [-(ev.clientX / VW) * 1.4 + 0.1, -(ev.clientY / VH) * 1.2 + 0.05, 0.56];
    requestAnimationFrame(draw);
  });
}

// ---------- hits and DOM ----------
function hitsFor(layout, at, onTap) {
  const k = at.w / layout.W;
  for (const h of layout.hits) {
    const e = layout.bill.view.entities.get(h.id);
    button(e ? e.name : h.id, { x: at.x + h.x * k, y: at.y + h.y * k, w: h.w * k, h: h.h * k }, () => onTap(h.id));
  }
}
function button(label, r, onTap) {
  const b = document.createElement("button");
  b.className = "hit";
  b.type = "button";
  b.setAttribute("aria-label", label);
  Object.assign(b.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
  b.addEventListener("click", onTap);
  $over.append(b);
  return b;
}
function note(html, x, y, o = {}) {
  const t = document.createElement("div");
  t.className = "tab";
  t.innerHTML = html;
  Object.assign(t.style, { left: `${x}px`, top: `${y}px`, color: "#d9d0bf", whiteSpace: "normal", ...o });
  $over.append(t);
  return t;
}
const nameLink = () => (e, label) => `<a class="nm" href="../../book.html?series=${SID}#/e/${encodeURIComponent(e.id)}">${esc(label)}</a>`;
const RED = (s) => `<b style="color:#e0786c;font-style:normal">${s}</b>`;

// ---------- frame 1: the bill of the last ten chapters, the older bills under it ----------
const sheetW = PHONE ? VW - 16 : 600;
const PHONE_S0 = 9.4;
function billLayout(bill) {
  if (!PHONE) return setToSheet(bill, sheetW, VH - 44, { minS0: 6.2 });
  const L = setFree(bill, sheetW, PHONE_S0);
  return L.height > 2000 ? setToSheet(bill, sheetW, 2000) : L;
}

function topBillScene(bills, cur) {
  const top = bills[cur];
  const L = billLayout(top);
  if (PHONE) {
    const y0 = 40;
    const sc = new Scene(VW, Math.max(VH, L.height + y0 + 30));
    sc.table(VW / 2, 120);
    const prev = cur > 0 ? bills[cur - 1] : null;
    if (prev) {
      const Lp = setFree(prev, sheetW, PHONE_S0);
      const rangeY = Lp.items.find((it) => it.kind === "range")?.y ?? 80;
      sc.sheet({ x: 8, y: 31 - rangeY, w: sheetW, h: Math.min(Lp.height, 900), rot: -0.006, paper: paperAt(0.35), layout: Lp, shadow: 0.4 });
    }
    sc.sheet({ x: 8, y: y0, w: sheetW, h: L.height, layout: L, paper: paperAt(0) });
    sc.light();
    return { sc: sc.finish(), L, at: { x: 8, y: y0, w: sheetW }, under: prev ? [prev] : [] };
  }
  const H = VH - 44;
  const x0 = Math.round(VW * 0.5 - sheetW * 0.5 - 170), y0 = 22;
  const sc = new Scene(VW, VH);
  sc.table(x0 + sheetW / 2, VH * 0.3);
  const under = bills.slice(Math.max(0, cur - 2), cur).reverse(); // nearest first
  const places = [];
  for (let i = under.length - 1; i >= 0; i--) {
    const Lu = setToSheet(under[i], sheetW, H, { minS0: 6.2 });
    const o = { x: x0 + 380 + i * 150, y: y0 + 12 + i * 14, w: sheetW, h: H, rot: 0.018 + i * 0.016, paper: paperAt(0.3 + i * 0.25), layout: Lu, shadow: 0.5 };
    sc.sheet(o);
    places[i] = o;
  }
  sc.sheet({ x: x0, y: y0, w: sheetW, h: H, layout: L, paper: paperAt(0) });
  sc.light();
  return { sc: sc.finish(), L, at: { x: x0, y: y0, w: sheetW }, under, places };
}

function frameOne(ctx, cur = ctx.bills.length - 1) {
  const { bills } = ctx;
  $over.innerHTML = "";
  const { sc, L, at, under, places } = topBillScene(bills, cur);
  show(sc);
  scrollTo(0, 0);
  hitsFor(L, at, (id) => openEntry(ctx, cur, id));
  const k = at.w / L.W;
  // The chapter numbers on the reader's own bill: tap them to change the chapter.
  const range = L.items.find((it) => it.kind === "range");
  if (range && cur === bills.length - 1) {
    const rh = Math.max(46, range.size * 1.4 * k);
    button(`Change the last chapter you finished (now ${pos})`, { x: at.x + (range.x - 130) * k, y: at.y + range.y * k - rh * 0.75, w: 260 * k, h: rh }, () => firstVisit(pos));
  }
  // Older bills: tap the one underneath to bring it to the top.
  if (PHONE && under.length) {
    button(`The bill before: chapters ${under[0].from} to ${under[0].to}`, { x: 0, y: 0, w: VW, h: 46 }, () => frameOne(ctx, cur - 1));
    note("earlier ↑", VW - 74, 13, { color: "#3a3631", fontSize: "14px" });
  }
  if (!PHONE) {
    under.forEach((b, i) => {
      const o = places[i];
      button(`Bring up the bill for chapters ${b.from} to ${b.to}`, { x: o.x + (i ? 450 : 300), y: o.y, w: i ? 150 : 150, h: o.h }, () => frameOne(ctx, cur - 1 - i));
    });
  }
  if (cur < bills.length - 1) {
    const back = document.createElement("button");
    back.className = "btn";
    back.type = "button";
    back.textContent = `Back to chapters ${bills[bills.length - 1].from} to ${bills[bills.length - 1].to}`;
    Object.assign(back.style, { position: "fixed", right: "12px", bottom: "12px", background: "#efe9da", boxShadow: "0 3px 12px rgba(0,0,0,.45)" });
    back.addEventListener("click", () => frameOne(ctx));
    $over.append(back);
  }
  ready();
}

// ---------- frame 2: a name tapped; the sheet folds back under that line, the entry printed beneath ----------
function entryScene(bill, id) {
  const L = billLayout(bill);
  const hs = L.hits.filter((h) => h.id === id);
  const hit = hs.length ? hs[hs.length - 1] : L.hits[0];
  const cutS = hit.y + hit.h + 6; // in sheet units
  const cutY = PHONE ? 236 : 300; // where the fold sits on screen
  const R = PHONE ? 26 : 30;
  const x0 = PHONE ? 8 : Math.round(VW / 2 - sheetW / 2);
  const sc = new Scene(VW, Math.max(VH, PHONE ? 1500 : VH + 200));
  sc.table(x0 + sheetW / 2, cutY);
  // The card underneath, then the bill over it down to the fold.
  const cardY = cutY + R * 0.4;
  const cardW = PHONE ? sheetW : Math.min(760, VW - 160);
  const cardX = PHONE ? x0 : Math.round(VW / 2 - cardW / 2);
  const card = { x: cardX, y: cardY, w: cardW, h: sc.h - cardY + 40, paper: CARD, shadow: 0.35, blur: 14, drop: 3 };
  const e = bill.view.entities.get(id);
  const pad = PHONE ? 18 : 40;
  const head = displayLine(e.name, PHONE ? 40 : 58, cardW - 2 * pad, pad, R * 1.25 + 20, "antique", 0.15, "k", id);
  card.layout = { W: cardW, items: head ? [head] : [], hits: [], bill };
  sc.sheet(card);
  sc.sheet({ x: x0, y: cutY - cutS, w: sheetW, h: L.height, clipH: cutS, layout: L, hold: id, paper: paperAt(0) });
  // The fold: the next strip of the bill bends away from the light and back under itself.
  const rows = Math.ceil(R * sc.s);
  const ob = mk(Math.round(sheetW * sc.s), Math.round(L.height * sc.s)), ok = mk(ob.width, ob.height);
  const obg = ob.getContext("2d"), okg = ok.getContext("2d");
  obg.fillStyle = paperAt(0); obg.fillRect(0, 0, ob.width, ob.height);
  okg.fillStyle = "#000"; okg.fillRect(0, 0, ok.width, ok.height);
  okg.scale(sc.s, sc.s); okg.globalCompositeOperation = "lighter";
  paint(okg, L, { hold: id });
  const bctx = sc.b, kctx = sc.k;
  bctx.save(); kctx.save();
  bctx.setTransform(1, 0, 0, 1, 0, 0); kctx.setTransform(1, 0, 0, 1, 0, 0);
  kctx.globalCompositeOperation = "source-over";
  const dx = Math.round(x0 * sc.s), dy = Math.round(cutY * sc.s);
  for (let i = 0; i < rows; i++) {
    const phi = Math.asin(Math.min(1, (i + 0.5) / (R * sc.s)));
    const src = Math.round(cutS * sc.s + R * sc.s * phi);
    if (src >= ob.height) break;
    bctx.drawImage(ob, 0, src, ob.width, 1, dx, dy + i, ob.width, 1);
    kctx.drawImage(ok, 0, src, ok.width, 1, dx, dy + i, ok.width, 1);
    bctx.fillStyle = `rgba(20,16,10,${0.05 + 0.5 * (phi / (Math.PI / 2)) ** 1.6})`;
    bctx.fillRect(dx, dy + i, ob.width, 1);
  }
  bctx.fillStyle = "rgba(0,0,0,0.35)";
  bctx.fillRect(dx, dy + rows, ob.width, Math.round(1.5 * sc.s));
  bctx.restore(); kctx.restore();
  // the shadow the fold throws on the card
  const g = sc.b;
  const sh = g.createLinearGradient(0, cutY + R, 0, cutY + R + 34);
  sh.addColorStop(0, "rgba(0,0,0,0.28)"); sh.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = sh;
  g.fillRect(cardX, cutY + R + 1, cardW, 34);
  sc.light();
  return { sc: sc.finish(), card, e, pad, head };
}

function openEntry(ctx, cur, id) {
  const bill = ctx.bills[cur];
  $over.innerHTML = "";
  const { sc, card, e, pad, head } = entryScene(bill, id);
  show(sc);
  scrollTo(0, 0);
  const inside = (f) => f.chapter >= bill.from && f.chapter <= bill.to;
  const facts = e.facts.filter(inside).slice().reverse();
  const named = e.mentions.filter(inside).length;
  const piece = e.pieces.find((p) => p.from === bill.from && p.to === bill.to);
  const rich = (t) => renderRefs(t, bill.view, nameLink(), esc);
  const div = document.createElement("div");
  div.className = "card";
  const y = card.y + (head ? head.y + 14 : 30);
  Object.assign(div.style, { left: `${card.x + pad}px`, top: `${y}px`, width: `${card.w - 2 * pad}px` });
  const first = e.intro >= bill.from ? `Named for the first time in chapter ${e.intro}.` : `First named in chapter ${e.intro}.`;
  const said = `In chapters ${bill.from} to ${bill.to} the book gave ${facts.length} fact${facts.length === 1 ? "" : "s"} about ${esc(e.name)}`
    + (named ? ` and mentioned the name ${named === 1 ? "once more" : `${named} more times`}.` : ".");
  div.innerHTML = `<p class="meta">${first} ${said} Last seen in chapter ${e.lastSeen}.</p>
    ${facts.length ? `<h3>Latest</h3><ol>${facts.map((f) => `<li><span class="ch">${f.chapter}</span><span>${rich(f.text)}</span></li>`).join("")}</ol>` : ""}
    ${piece ? `<h3>The story, chapters ${bill.from} to ${bill.to}</h3><p>${rich(piece.text)}</p>` : ""}
    <div class="acts"><a class="btn red" href="../../book.html?series=${SID}#/e/${encodeURIComponent(e.id)}">The whole story so far</a>
    <button class="btn" type="button" data-act="back">Back to the bill</button></div>`;
  div.querySelector('[data-act="back"]').addEventListener("click", () => frameOne(ctx, cur));
  $over.append(div);
  ready();
}

// ---------- frame 3: the stack laid out, oldest first, the unwritten stretch as a blank leaf, one name held ----------
function spreadScene(ctx, hold) {
  const { stretches, bills } = ctx;
  const all = stretches.map((st) => (st.blank ? st : bills.find((b) => b.from === st.from)));
  const n = all.length;
  const cols = 7;
  const rowsN = Math.ceil(n / cols);
  const gap = 30, top = 30;
  const h = Math.floor((VH - top - 70 - gap * (rowsN - 1)) / rowsN);
  const w = Math.round(h * 0.667);
  const step = (VW - 2 * gap - w) / (cols - 1);
  const W0 = 360, H0 = Math.round(W0 * (h / w));
  const sc = new Scene(VW, VH);
  sc.table(VW / 2, VH * 0.4);
  const left = Math.round((VW - ((cols - 1) * step + w)) / 2);
  const places = [];
  all.forEach((b, i) => {
    const r = Math.floor(i / cols), c = i % cols;
    const x = left + c * step, y = top + r * (h + gap);
    const age = 1 - i / Math.max(1, n - 1);
    const layout = b.blank ? blankLeaf(b, W0, H0, (step - 8) / w) : setToSheet(b, W0, H0, { woodMin: 12, pad: 16 });
    sc.sheet({ x, y, w, h, rot: rnd(i) * 0.045, paper: paperAt(age * 0.9), layout, hold, shadow: 0.5, blur: 14, drop: 5 });
    places.push({ x, y, w, h, b, layout });
  });
  sc.light();
  return { sc: sc.finish(), places, bottom: top + rowsN * (h + gap) - gap };
}
// The stretch the wiki has not written: a leaf with no names on it, said plainly. `seen` is the share
// of the leaf's width left uncovered by the next sheet, so the words stay in sight.
function blankLeaf(st, W, H, seen = 1) {
  const items = [];
  const x0 = 18, M = W * Math.min(1, seen) - 36;
  items.push({ kind: "rule", x: 18, w: W - 36, y: 26, style: "oxford", color: "k" });
  items.push({ kind: "range", lead: "Chapters ", text: `${st.from} – ${st.to}`, size: 30, x: x0 + M / 2, y: 86, color: "k" });
  let y = H * 0.34;
  for (const word of ["NOT", "WRITTEN", "YET"]) {
    const d = displayLine(word, Math.min(46, M * 0.21), M, x0, y, "antique", 0.11, "k");
    if (d) { items.push(d); y = d.y + 14; }
  }
  y += 24;
  for (const line of ["The wiki has no facts", "for these chapters yet,", "so no bill is printed."]) {
    items.push({ kind: "metal", text: line, size: 19, x: x0 + M / 2, y, align: "center", italic: true, color: "k" });
    y += 25;
  }
  items.push({ kind: "rule", x: 18, w: W - 36, y: H - 26, style: "oxford", color: "k" });
  return { W, items, hits: [], height: H };
}

// On a phone the stack is cut into strips: from every bill, the line that carries the held name, all set
// at one base size so the strips compare, oldest first.
function stripsScene(ctx, hold, room) {
  const { stretches, bills } = ctx;
  const W = VW - 16, x0 = 8, head = 30;
  const build = (s0) => stretches.map((st) => {
    const b = st.blank ? null : bills.find((x) => x.from === st.from);
    if (b) {
      const L = setFree(b, W, s0, { woodMin: 12, sections: ["cast"] });
      const hs = L.hits.filter((x) => x.id === hold);
      if (hs.length) {
        const y0 = Math.min(...hs.map((x) => x.y)) + 2, y1 = Math.max(...hs.map((x) => x.y + x.h)) - 3;
        return { st, L, y0, y1, h: head + (y1 - y0) + 2 };
      }
    }
    return { st, L: null, h: 34 };
  });
  const gap = 5;
  const total = (list) => list.reduce((a, s) => a + s.h + gap, 0);
  let lo = 2, hi = 9, list = build(lo);
  for (let i = 0; i < 7; i++) {
    const mid = (lo + hi) / 2, l = build(mid);
    if (total(l) <= room) { lo = mid; list = l; } else hi = mid;
  }
  const sc = new Scene(VW, VH);
  sc.table(VW / 2, VH * 0.35);
  let y = 10;
  list.forEach((s, i) => {
    const age = 1 - i / Math.max(1, list.length - 1);
    const label = [{ kind: "range", lead: "Chapters ", text: `${s.st.from} – ${s.st.to}`, size: 20, x: 12, y: 23, color: s.st.blank ? "k" : "r", align: "left" }];
    if (!s.L) label.push({ kind: "metal", text: s.st.blank ? "not written yet" : "not named in these chapters", size: 15, x: W - 14, y: 23, align: "right", italic: true, color: "k" });
    const layers = [{ layout: { W, items: label, hits: [] } }];
    if (s.L) layers.push({ layout: s.L, dy: head - s.y0, clip: [head - 2, s.h] });
    sc.sheet({ x: x0 + Math.round(rnd(i) * 4), y, w: W, h: s.h, rot: rnd(i + 3) * 0.006, paper: paperAt(age * 0.9), layers, hold, shadow: 0.45, blur: 8, drop: 3 });
    y += s.h + gap;
  });
  sc.light();
  return { sc: sc.finish(), list, bottom: y };
}

function frameThree(ctx) {
  const { bills } = ctx;
  const hold = pickHeld(bills);
  const e = bills[bills.length - 1].view.entities.get(hold);
  const name = esc(e ? e.name : hold);
  if (PHONE) {
    const { sc, list, bottom } = stripsScene(ctx, hold, VH - 104);
    show(sc);
    const on = list.filter((s) => s.L).length;
    note(`${RED(name)} on every bill so far, oldest first, cut to one scale: the larger the type, the more the book said. On ${on} of ${bills.length} bills.`,
      12, bottom + 4, { width: `${VW - 24}px`, fontSize: "16px", lineHeight: "1.3" });
  } else {
    const { sc, places, bottom } = spreadScene(ctx, hold);
    show(sc);
    const on = places.filter((p) => !p.b.blank && p.layout.hits.some((x) => x.id === hold)).length;
    note(`Every bill so far, oldest first. Held in red: ${RED(name)}, on ${on} of ${bills.length} bills.`, 34, bottom + 14, { fontSize: "16px" });
  }
  ready();
}
// The name held through the stack: staged here as the person second-billed on the bill before this one.
function pickHeld(bills) {
  const prev = bills.length > 1 ? bills[bills.length - 2] : bills[0];
  const ranked = prev.cast.slice().sort((a, b) => b.facts - a.facts || b.mentions - a.mentions);
  return (ranked[1] ?? ranked[0]).id;
}

// ---------- frame 4: two bills side by side, the same person under the name each sheet knew ----------
function frameFour(ctx) {
  const { bills } = ctx;
  const a = bills[0], b = bills[1] ?? bills[0];
  const person = [...b.view.entities.values()].find((e) => e.nameSince && e.nameSince >= b.from && e.nameSince <= b.to && e.intro <= a.to && a.cast.some((c) => c.id === e.id));
  const hold = person ? person.id : a.cast[0].id;
  const gap = PHONE ? 10 : 140;
  const w = PHONE ? Math.floor((VW - 3 * gap) / 2) : 520;
  const H = PHONE ? VH - 150 : VH - 60;
  const W0 = PHONE ? 380 : w, H0 = Math.round(W0 * (H / w));
  const La = setToSheet(a, W0, H0, { minS0: PHONE ? 0 : 6, woodMin: 13 });
  const Lb = setToSheet(b, W0, H0, { minS0: PHONE ? 0 : 6, woodMin: 13 });
  const sc = new Scene(VW, VH);
  const left = Math.round((VW - (2 * w + gap)) / 2);
  const y0 = PHONE ? 20 : 30;
  sc.table(VW / 2, VH * 0.35);
  sc.sheet({ x: left, y: y0, w, h: H, rot: -0.008, paper: paperAt(0.9), layout: La, hold });
  sc.sheet({ x: left + w + gap, y: y0 + 6, w, h: H, rot: 0.006, paper: paperAt(0.8), layout: Lb, hold });
  // Red pencil: a ring round the name on each sheet and a line from one to the other.
  const k = w / W0;
  const ha = La.hits.find((x) => x.id === hold), hb = Lb.hits.find((x) => x.id === hold);
  const gx = left + w + gap / 2; // the middle of the gap between the sheets
  let mid = null;
  if (ha && hb) {
    // From the ring on the first sheet out to its edge, across the gap, into the ring on the second.
    const ax = left + (ha.x + ha.w) * k + 8, ay = y0 + (ha.y + ha.h / 2) * k;
    const bx = left + w + gap + hb.x * k - 10, by = y0 + 6 + (hb.y + hb.h / 2) * k;
    const ex = left + w + (PHONE ? 2 : 14);
    mid = [gx, (ay + by) / 2];
    const path = [[ax, ay], [ex, ay]];
    for (let i = 1; i <= 12; i++) { // an easy S across the gap
      const t = i / 12, u = (1 - Math.cos(Math.PI * t)) / 2;
      path.push([ex + (bx - ex) * t, ay + (by - ay) * u]);
    }
    const pencil = {
      W: VW, hits: [], items: [
        { kind: "hand", ring: [left + ha.x * k, y0 + ha.y * k, ha.w * k, ha.h * k], w: 2 },
        { kind: "hand", ring: [left + w + gap + hb.x * k, y0 + 6 + hb.y * k, hb.w * k, hb.h * k], w: 2.4 },
        { kind: "hand", path, w: 2.2 },
        { kind: "hand", arrow: [bx, by, 0], w: 2.2 },
      ],
    };
    const kk = sc.k;
    kk.save();
    kk.globalCompositeOperation = "lighter";
    paint(kk, pencil, {});
    kk.restore();
    sc.ops.push({ x: 0, y: 0, w: VW, h: VH, layout: pencil, overlay: true });
  }
  sc.light();
  show(sc.finish());
  const e = b.view.entities.get(hold);
  const was = a.cast.find((c) => c.id === hold);
  if (person && e && was) {
    const txt = `${RED(esc(was.name))} on the first bill is ${RED(esc(e.name))} on the second: the same person, named so in chapter ${person.nameSince}.`;
    if (PHONE) note(txt, 12, y0 + H + 18, { width: `${VW - 24}px`, fontSize: "16px", lineHeight: "1.35" });
    else if (mid) note(`the same person,<br>named ${esc(e.name)}<br>in chapter ${person.nameSince}`, gx - 66, mid[1] + 34, { width: "132px", textAlign: "center", fontSize: "15px", lineHeight: "1.35" });
  }
  ready();
}

// ---------- first visit: the bill asks for the chapter ----------
function firstVisit(prefill = null) {
  $over.innerHTML = "";
  const w = PHONE ? VW - 16 : 600, h = PHONE ? VH - 16 : VH - 44;
  const x0 = PHONE ? 8 : Math.round(VW / 2 - w / 2), y0 = PHONE ? 8 : 22;
  const pad = PHONE ? 18 : 40, M = w - 2 * pad;
  const items = [];
  let y = 30;
  items.push({ kind: "rule", x: pad, w: M, y, style: "oxford", color: "k" });
  y += 34;
  items.push({ kind: "metal", text: man.title.toUpperCase(), size: PHONE ? 13 : 15, x: w / 2, y, align: "center", track: 0.3 });
  y += PHONE ? 26 : 34;
  const lines = [["WHICH CHAPTER", "gothic", 0.2], ["DID YOU", "antique", 0.15], ["LAST FINISH", "gothic", 0.18]];
  for (const [t, style, V] of lines) {
    const d = displayLine(t, PHONE ? 74 : 104, M, pad, y, style, V, "k");
    if (d) { items.push(d); y = d.y + (PHONE ? 12 : 16); }
  }
  // The explanation sits at the foot of the sheet; the blank for the number in the space between.
  const fs = PHONE ? 16 : 18;
  const legend = "Give the number and the page prints a bill of the last ten chapters you finished: everyone the book named in them, billed by how much it said about each. Nothing after your chapter is downloaded.";
  mctx.font = `italic 400 ${fs}px ${FACE}`;
  const wrapped = [];
  let cur = "";
  for (const wd of legend.split(" ")) {
    const t = cur ? `${cur} ${wd}` : wd;
    if (cur && mctx.measureText(t).width > M) { wrapped.push(cur); cur = wd; } else cur = t;
  }
  if (cur) wrapped.push(cur);
  let ly = h - 58 - (wrapped.length - 1) * fs * 1.35;
  items.push({ kind: "rule", x: pad + M * 0.4, w: M * 0.2, y: ly - fs * 2, style: "short", color: "k" });
  for (const line of wrapped) { items.push({ kind: "metal", text: line, size: fs, x: w / 2, y: ly, align: "center", italic: true }); ly += fs * 1.35; }
  items.push({ kind: "rule", x: pad, w: M, y: h - 26, style: "oxford", color: "k" });
  const blankTop = y + 10, blankBottom = h - 58 - (wrapped.length - 1) * fs * 1.35 - fs * 3;
  const askY = blankTop + Math.max(0, (blankBottom - blankTop - (PHONE ? 170 : 190)) / 2);
  const layout = { W: w, items, hits: [], height: h };
  const sc = new Scene(VW, VH);
  sc.table(x0 + w / 2, VH * 0.3);
  sc.sheet({ x: x0, y: y0, w, h, layout, paper: paperAt(0) });
  sc.light();
  show(sc.finish());
  scrollTo(0, 0);
  const ask = document.createElement("form");
  ask.className = "ask";
  Object.assign(ask.style, { left: `${x0}px`, top: `${y0 + askY}px`, width: `${w}px` });
  ask.innerHTML = `<label class="sr" for="ch">Last chapter you finished (${man.first_chapter} to ${man.last_chapter})</label>
    <input id="ch" inputmode="numeric" pattern="[0-9]*" placeholder="?" autocomplete="off" value="${prefill ?? ""}">
    <p class="hint">a chapter number, ${man.first_chapter} to ${man.last_chapter}</p>
    <button class="btn" type="submit">Print my bill</button>`;
  ask.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const n = Number.parseInt(ask.querySelector("input").value, 10);
    if (!Number.isInteger(n) || n < man.first_chapter || n > man.last_chapter) return;
    position.set(SID, n);
    position.setSeries(SID);
    location.reload();
  });
  $over.append(ask);
  ready();
}

// ---------- start ----------
try {
  if (pos == null) {
    firstVisit();
  } else {
    const view = await viewAt(pos);
    const stretches = stretchesOf(view);
    const bills = [];
    for (const st of stretches) if (!st.blank) bills.push(await billFor(st, st.to >= pos));
    const ctx = { stretches, bills };
    if (!bills.length) {
      firstVisit(pos);
    } else if (FRAME === 2) {
      const cur = bills.length - 1, top = bills[cur];
      // Staged: the name tapped is fixed for this frame (else the new name the book said most about).
      const want = top.cast.find((c) => c.id === "mike-joseph") ?? top.cast.filter((c) => c.isNew).sort((x, y) => y.facts - x.facts)[0] ?? top.cast[0];
      openEntry(ctx, cur, want.id);
    } else if (FRAME === 3) {
      frameThree(ctx);
    } else if (FRAME === 4) {
      frameFour(ctx);
    } else {
      frameOne(ctx);
    }
  }
} catch (err) {
  console.error(err);
  $over.innerHTML = `<p style="color:#ddd;padding:20px">The bill could not be printed: ${esc(err.message)}</p>`;
  ready();
}
