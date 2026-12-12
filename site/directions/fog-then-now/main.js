// Fog of Memory, Then and Now. Everything you have met is a light in fog, deeper the longer since the book
// last mentioned it. At first light one relationship is already open: a sentence the book wrote, hanging on a
// page of lit mist between two lights at very different depths, dated. Pull the page open and inside it is the
// sky as it stood at that chapter. Touch the near name to read it. All data comes through core/wiki.js.
import { Wiki, position } from "../../core/wiki.js";
import { renderRefs, rangeText, synopsisFor, refIds, weight } from "../../core/gate.js";
import { vw, vh, PHONE, ZN, XC, YC, rnd, clamp, lerp, sstep, znOf, runsOf, nodesOf } from "./field.js";
import { A, B, U, initLights, setLight, lightsDone, initTies, setTie, tiesDone, initBanks, setCam, setTurn, proj, unproj, setRect, setCut, inner, draw, sync, glOK, onGLFail } from "./gfx.js";

const qs = new URLSearchParams(location.search);
const SID = qs.get("series") || position.series() || "lotm";
const FRAME = [1, 2, 3, 4].includes(Number(qs.get("frame"))) ? Number(qs.get("frame")) : 0;
const PLAY = FRAME ? null : qs.get("play");
const PROBE = qs.get("probe");
const RM = matchMedia("(prefers-reduced-motion: reduce)").matches || qs.get("motion") === "reduce";
const $ = (s) => document.querySelector(s);
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
const fx = (n) => (Math.round(n * 10) / 10).toString();
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const SH = clamp(vw / 1440, 0.5, 1), SC = clamp(vw / 1440, 0.62, 1.1);
const RAYS = PHONE ? 1 : 3; // lit rays besides the open one
let wiki = new Wiki("../../data");

const st = {
  m: null, pos: null, view: null, sc: null, nodes: [], byId: new Map(), ties: new Map(),
  open: null, lay: null, k: 0, kAnim: null, cutKey: "", then: null, thenWant: 0,
  sway: { x: 0, y: 0 }, swayT: { x: 0, y: 0 }, lat: 0, latT: 0, entry: null, adv: null, first: false, sample: false,
};

// ---------- the view's own words ----------
const plain = (t, view = st.view) => renderRefs(t, view, (x, label) => esc(label ?? x.name), esc);
const rich = (t, view = st.view) => renderRefs(t, view, (x, label) => `<a class="ref" href="#/e/${esc(x.id)}">${esc(label ?? x.name)}</a>`, esc);
// Who a thing is now, in one line: its current role, else status, location, affiliation; else its latest fact.
const SLOTS = ["role", "status", "location", "affiliation", "sequence"];
function nowLine(e) {
  for (const k of SLOTS) if (e.slots.has(k)) return e.slots.get(k);
  return e.facts[e.facts.length - 1] ?? e.mentions[e.mentions.length - 1] ?? null;
}
// A standing value (a role, a status) is the latest the book has said, so it is "Now"; any other line wears its chapter.
const nowLabel = (e, f) => (SLOTS.some((k) => e.slots.get(k) === f) ? "Now:" : `Chapter ${f.chapter}:`);
const TYPE_ONE = { character: "Character", group: "Group", place: "Place", item: "Item", concept: "Concept", event: "Event" };
const byTime = (x, y) => x.chapter - y.chapter || x.order - y.order;

// ---------- ties: a fact about one entry that names another joins the two ----------
// One edge per subject and mentioned entry, keeping both directions on it; one leaf per distinct fact, in
// chapter and source order. A fact naming two others makes a fork: its tips get no tie to one another.
function tiesOf(view, byId) {
  const m = new Map();
  for (const f of view.facts.values()) {
    if (!byId.has(f.about)) continue;
    for (const id of new Set(refIds(f.text))) {
      if (id === f.about || !byId.has(id)) continue;
      const key = f.about < id ? `${f.about}|${id}` : `${id}|${f.about}`;
      let t = m.get(key);
      if (!t) m.set(key, (t = { key, a: f.about < id ? f.about : id, b: f.about < id ? id : f.about, leaves: [] }));
      t.leaves.push(f);
    }
  }
  for (const t of m.values()) t.leaves.sort(byTime);
  return m;
}
const tieKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

// The opening, by the treatment's rule: the most written-about character active at the bookmark, and that
// character's earliest fact linking exactly one other entry. A fact whose other end lies less than a quarter
// of the sky's depth from the near light is passed over, so the two lights always sit at clearly different
// depths; if every one is that close, the one reaching deepest is used.
function opening(view, sc, byId, ties) {
  const latest = sc.latest;
  if (latest == null) return null;
  let cands = st.nodes.filter((n) => n.e.type === "character" && n.e.lastSeen === latest);
  if (!cands.length) cands = st.nodes.filter((n) => n.e.lastSeen === latest);
  cands.sort((a, b) => b.w - a.w || (a.id < b.id ? -1 : 1));
  const S = cands[0];
  if (!S) return null;
  const single = S.e.facts.slice().sort(byTime).map((f) => ({ f, o: [...new Set(refIds(f.text))].filter((id) => id !== S.id && byId.has(id)) })).filter((x) => x.o.length === 1);
  const gap = Math.max(2, Math.ceil(0.25 * sc.maxBack));
  let pick = single.find((x) => byId.get(x.o[0]).back - S.back >= gap);
  if (!pick && single.length) pick = single.slice().sort((a, b) => byId.get(b.o[0]).back - byId.get(a.o[0]).back || byTime(a.f, b.f))[0];
  if (!pick) return { S, F: null, tie: null, leaves: S.e.facts.length ? [S.e.facts[0]] : [], idx: 0, ends: [] };
  const F = byId.get(pick.o[0]);
  const tie = ties.get(tieKey(S.id, F.id));
  const leaves = tie ? tie.leaves : [pick.f];
  return { S, F, tie, leaves, idx: Math.max(0, leaves.indexOf(pick.f)), ends: moreRays(S, F, ties) };
}
// Beside the open page, the ties that end at other depths: strongest first, each at least an eighth of the
// sky's depth away from the near light, the far light and every ray already chosen.
function moreRays(S, F, ties) {
  const sep = Math.max(1.5, st.sc.maxBack / 8);
  const cand = [];
  for (const t of ties.values()) {
    if (t.a !== S.id && t.b !== S.id) continue;
    const o = st.byId.get(t.a === S.id ? t.b : t.a);
    if (o === F) continue;
    cand.push({ o, t, s: Math.log(1 + t.leaves.length) + 0.3 * o.wn });
  }
  cand.sort((a, b) => b.s - a.s || (a.o.id < b.o.id ? -1 : 1));
  const out = [], depths = [S.back, F ? F.back : -99];
  for (const c of cand) {
    if (out.length >= RAYS) break;
    if (depths.some((d) => Math.abs(c.o.back - d) < sep)) continue;
    out.push(c.o); depths.push(c.o.back);
  }
  return out;
}

// ---------- composition: where the two lights, the page and the names sit ----------
const headBottom = () => Math.ceil($("#head").getBoundingClientRect().bottom);
const footTop = () => { const r = $("#foot").getBoundingClientRect(); return r.height ? Math.floor(r.top) : vh - 14; };
function leafHTML(f, i, n) {
  const view = st.view;
  const first = i === 0 ? (n > 1 ? `the first of ${n} facts joining them` : "the one fact joining them") : `fact ${i + 1} of ${n} joining them`;
  const corr = f.correctedBy ? `<p class="corr"><i>Corrected in chapter ${f.correctedBy.chapter}:</i> ${plain(f.correctedBy.text, view)}</p>` : "";
  return `<p class="dl"><b>Chapter ${f.chapter}</b> <span>${n ? first : ""}</span></p><p class="sent">${plain(f.text, view)}</p>${corr}`;
}
function fillPage(i) {
  const O = st.open, f = O.leaves[i];
  $("#leaf").innerHTML = f ? leafHTML(f, i, O.leaves.length) : "";
  $("#prev").disabled = i <= 0;
  $("#next").disabled = i >= O.leaves.length - 1;
  $("#prev").hidden = $("#next").hidden = O.leaves.length < 2;
  lookLabel();
}
function lookLabel() {
  const f = st.open?.leaves[st.open.idx];
  if (!f) return;
  $("#look").textContent = st.k > 0.04 || st.kAnim?.to > 0 ? `Back to ${st.pos}` : `Look into chapter ${f.chapter}`;
}
// A sentence cut back to its first clause when the phone has room for only a line or two.
function clause(t, max) {
  const s = renderRefs(t, st.view, (x, label) => label ?? x.name, (z) => z);
  if (s.length <= max) return esc(s);
  const head = s.slice(0, max), cut = Math.max(head.lastIndexOf(", "), head.lastIndexOf("; "), head.lastIndexOf(": "));
  return `${esc(cut > 40 ? head.slice(0, cut) : head.slice(0, head.lastIndexOf(" ")))}…`;
}
function nearHTML(S) {
  const e = S.e, nl = nowLine(e), last = e.facts[e.facts.length - 1];
  const latest = !PHONE && last && last !== nl ? `<p class="nowf"><i>Chapter ${last.chapter}:</i> ${plain(last.text)}</p>` : "";
  const now = nl ? (PHONE ? clause(nl.text, 88) : plain(nl.text)) : "";
  return `<button id="nearb" type="button"><span class="nm">${esc(e.name)}</span><span class="ch">${e.lastSeen}</span></button>${nl ? `<p class="now"><i>${nowLabel(e, nl)}</i> ${now}</p>` : ""}${latest}`;
}
function labelHTML(n, sub) { return `<span class="nm">${esc(n.e.name)}</span><span class="ch">${sub}</span>`; }

function compose() {
  const O = st.open;
  const hb = headBottom() + 6, fb = footTop() - 6;
  const page = $("#page"), near = $("#near");
  near.innerHTML = O.S && !O.sample ? nearHTML(O.S) : "";
  // the page is sized for the longest of its leaves, so leafing never moves the type or the lights
  page.style.width = PHONE ? `${vw - 28}px` : `${Math.min(760, Math.round(vw * 0.5))}px`;
  let ph = 0;
  if (O.sample) ph = page.offsetHeight;
  else {
    const n = Math.max(1, O.leaves.length);
    if (!PHONE) { // on a desktop the page hugs its longest line
      let wmax = 0;
      for (let i = 0; i < n; i++) {
        fillPage(i);
        for (const el of $("#leaf").children) {
          const r = document.createRange(); r.selectNodeContents(el);
          for (const q of r.getClientRects()) wmax = Math.max(wmax, q.right - page.getBoundingClientRect().left);
        }
      }
      page.style.width = `${Math.round(clamp(wmax + 20, 460, Math.min(760, vw * 0.5)))}px`;
    }
    for (let i = 0; i < n; i++) { fillPage(i); ph = Math.max(ph, page.offsetHeight); }
    fillPage(O.idx);
  }
  const lay = { hb, fb, ph };
  if (PHONE) {
    near.style.cssText = `right:14px;left:auto;width:${vw - 28}px;text-align:right;`;
    const nh = O.sample ? 0 : near.offsetHeight;
    lay.nearTop = fb - nh;
    lay.tipN = { x: vw - 44, y: lay.nearTop - 26 };
    near.style.top = `${lay.nearTop}px`;
    const top = hb + 78; // high, under the far light: the earlier sky opens below the sentence
    lay.page = { left: 14, top, right: vw - 14, bottom: top + ph };
    lay.tipF = { x: O.sample ? vw * 0.2 : clamp(lastWordX() - 16, 40, vw - 40), y: top - 40 };
    lay.exp = { left: 6, right: vw - 6, top: lay.tipF.y + 24, bottom: lay.tipN.y - 26 };
    lay.slots = [{ x: 46, y: lerp(lay.page.bottom, lay.nearTop, 0.62) }];
  } else {
    const nx = Math.round(vw * 0.085), ny = Math.round(vh * 0.6);
    lay.tipN = { x: nx, y: ny };
    near.style.cssText = `left:${nx - 14}px;top:${ny + 30}px;width:${Math.min(600, Math.round(vw * 0.42))}px;text-align:left;`;
    lay.nearTop = ny + 30;
    lay.tipF = { x: Math.round(vw * 0.925), y: Math.round(vh * 0.34) };
    const pw = page.offsetWidth, cx = lerp(nx, lay.tipF.x, 0.5) + 20;
    const cy = lerp(ny, lay.tipF.y, (cx - nx) / (lay.tipF.x - nx)) + 10;
    const top = clamp(cy - ph / 2, hb + 90, lay.nearTop - 40 - ph);
    lay.page = { left: Math.round(cx - pw / 2), top, right: Math.round(cx + pw / 2), bottom: top + ph };
    lay.exp = { left: nx + 44, right: lay.tipF.x - 150, top: hb + 8, bottom: lay.nearTop - 14 };
    const sy0 = hb + 54, sy1 = Math.max(sy0 + 20, lay.page.top - 46);
    lay.slots = [{ x: vw * 0.3, y: lerp(sy0, sy1, 0.65) }, { x: vw * 0.52, y: lerp(sy0, sy1, 0.15) }, { x: vw * 0.74, y: lerp(sy0, sy1, 0.8) }];
  }
  page.style.left = `${lay.page.left}px`;
  page.style.top = `${lay.page.top}px`;
  st.lay = lay;
  // where the two copies come to rest inside the cut: in the air the cut has opened by half way, clear of the type
  const h = cutRect(0.5), p = lay.page;
  lay.rush = PHONE
    ? { F: { x: vw * 0.24, y: lerp(p.bottom, h.bottom, 0.5), side: "above" }, S: { x: vw * 0.78, y: lerp(p.bottom, h.bottom, 0.58), side: "below" } }
    : { F: { x: lerp(p.right, h.right, 0.5), y: lerp(h.top, p.top, 0.5), side: "left" }, S: { x: lerp(h.left, p.left, 0.45), y: lerp(p.top, p.bottom, 0.35), side: "above" } };
  // the earlier sky is a smaller one, fitted into the air the cut opens (below the page on a phone)
  const o = cutRect(0.62);
  lay.fitB = PHONE ? { left: o.left, right: o.right, top: p.bottom + 8, bottom: o.bottom } : o;
  lay.vpB = { x: (lay.fitB.left + lay.fitB.right) / 2, y: (lay.fitB.top + lay.fitB.bottom) / 2 };
  lay.zoomB = Math.max(0.12, (0.92 * (lay.fitB.bottom - lay.fitB.top)) / vh);
  lay.axB = ((lay.fitB.right - lay.fitB.left) / Math.max(1, lay.fitB.bottom - lay.fitB.top)) / (vw / vh);
  setRect("uText", lay.page);
  const nr = near.getBoundingClientRect();
  setRect("uName", { left: nr.left - 8, top: nr.top - 4, right: nr.right + 8, bottom: nr.bottom + 4 });
  placeFeatured();
}
// The far light hangs over the sentence's last words.
function lastWordX() {
  const s = $("#leaf .sent");
  if (!s) return vw * 0.6;
  const rs = [...(() => { const r = document.createRange(); r.selectNodeContents(s); return r.getClientRects(); })()];
  const last = rs[rs.length - 1];
  return last ? last.right : vw * 0.6;
}
// The two lights of the open relationship, and the ends of the other lit rays, take their places on screen at
// their own depths: only their bearings are chosen, never how deep they hang.
function placeFeatured() {
  const O = st.open, lay = st.lay;
  setCam(A, 0, 0, 0, 1, 0, 0);
  setTurn(A, null, null, 0);
  const put = (n, p) => { if (!n) return; const w = unproj(A, p.x, p.y, n.Z); n.x = w.x; n.y = w.y; n.z = -n.Z; n.pin = p; };
  for (const n of st.nodes) { n.pin = null; }
  put(O.S, lay.tipN);
  put(O.F, lay.tipF);
  O.ends.forEach((n, i) => put(n, lay.slots[i] ?? lay.slots[0]));
  // other lights keep their bearings but stay out of the page and off the near name
  for (const n of st.nodes) {
    if (n.pin) continue;
    const p = proj(A, n.x, n.y, n.z);
    const pad = 16, r = lay.page, nr = $("#near").getBoundingClientRect();
    const inPage = p.sx > r.left - pad && p.sx < r.right + pad && p.sy > r.top - pad && p.sy < r.bottom + pad;
    const inName = p.sx > nr.left - 10 && p.sx < nr.right + 10 && p.sy > nr.top - 10 && p.sy < nr.bottom + 10;
    n.hush = inPage || inName ? 0.25 : 1;
  }
}

// ---------- the cut: the open page ----------
// The outline is the hull of the two lights and the page, rounded at the page's corners and sharp at the lights.
// k = 0 holds the sentence; k = 1 opens the cut as far as it goes without swallowing either light.
function cutRect(k) {
  const L = st.lay, p = L.page, e = L.exp, pad = PHONE ? 10 : 16;
  const g = (a, b) => lerp(a, b, k);
  return { left: g(p.left - pad, Math.min(p.left - pad, e.left)), right: g(p.right + pad, Math.max(p.right + pad, e.right)),
    top: g(p.top - pad, Math.min(p.top - pad, e.top)), bottom: g(p.bottom + pad, Math.max(p.bottom + pad, e.bottom)) };
}
// Where the segment from T towards O first enters rectangle r (Liang-Barsky), or null if it misses.
function enter(T, O, r) {
  const dx = O.x - T.x, dy = O.y - T.y;
  let t0 = 0, t1 = 1;
  const clip = (p, q) => {
    if (p === 0) return q >= 0;
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
    return true;
  };
  if (clip(-dx, T.x - r.left) && clip(dx, r.right - T.x) && clip(-dy, T.y - r.top) && clip(dy, r.bottom - T.y) && t0 > 0) return { x: T.x + t0 * dx, y: T.y + t0 * dy };
  return null;
}
// The outline: the page (a rounded rectangle) with a thin wedge running from it to each light, the rest of
// the page seen edge on. As the page turns towards you the rectangle grows and the wedges widen and shorten.
function cutPath(k) {
  const r = cutRect(k), L = st.lay;
  const C = [{ x: r.left, y: r.top }, { x: r.right, y: r.top }, { x: r.right, y: r.bottom }, { x: r.left, y: r.bottom }];
  const len = [r.right - r.left, r.bottom - r.top, r.right - r.left, r.bottom - r.top];
  const R = Math.min(PHONE ? 22 : 34, len[0] / 3, len[1] / 3);
  const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
  const spikes = [];
  for (const [tip, other] of [[L.tipN, L.tipF], [L.tipF, L.tipN]]) {
    if (!tip) continue;
    const dx = tip.x - cx, dy = tip.y - cy, hw = len[0] / 2, hh = len[1] / 2;
    const sx = dx ? hw / Math.abs(dx) : Infinity, sy = dy ? hh / Math.abs(dy) : Infinity;
    if (Math.min(sx, sy) >= 1) continue; // the light is inside the page: no wedge
    // the wedge meets the page where the ray between the two lights does, so the ray runs down its middle
    const hit = other ? enter(tip, other, r) : null;
    const q = hit ?? (sx < sy ? { x: cx + dx * sx, y: cy + dy * sx } : { x: cx + dx * sy, y: cy + dy * sy });
    const e = 0.5;
    let edge, t;
    if (Math.abs(q.y - r.top) < e) { edge = 0; t = (q.x - r.left) / len[0]; }
    else if (Math.abs(q.x - r.right) < e) { edge = 1; t = (q.y - r.top) / len[1]; }
    else if (Math.abs(q.y - r.bottom) < e) { edge = 2; t = (r.right - q.x) / len[0]; }
    else { edge = 3; t = (r.bottom - q.y) / len[1]; }
    const w = Math.min(0.4 * len[edge], lerp(PHONE ? 20 : 26, PHONE ? 44 : 60, k));
    const lo = (R + 3) / len[edge], hi = 1 - lo;
    const tc = clamp(t, lo + w / len[edge], hi - w / len[edge]);
    spikes.push({ edge, t0: clamp(tc - w / len[edge], lo, hi), t1: clamp(tc + w / len[edge], lo, hi), tip });
  }
  const at = (i, t) => ({ x: lerp(C[i].x, C[(i + 1) % 4].x, t), y: lerp(C[i].y, C[(i + 1) % 4].y, t) });
  let d = "";
  for (let i = 0; i < 4; i++) {
    const v = C[i], P = C[(i + 3) % 4], N = C[(i + 1) % 4];
    const lp = Math.hypot(P.x - v.x, P.y - v.y) || 1, ln = Math.hypot(N.x - v.x, N.y - v.y) || 1;
    const a = { x: v.x + (P.x - v.x) * (R / lp), y: v.y + (P.y - v.y) * (R / lp) }, b = { x: v.x + (N.x - v.x) * (R / ln), y: v.y + (N.y - v.y) * (R / ln) };
    d += `${d ? "L" : "M"}${fx(a.x)} ${fx(a.y)}Q${fx(v.x)} ${fx(v.y)} ${fx(b.x)} ${fx(b.y)}`;
    for (const s of spikes.filter((s) => s.edge === i).sort((p, q) => p.t0 - q.t0)) {
      const p0 = at(i, s.t0), p1 = at(i, s.t1);
      d += `L${fx(p0.x)} ${fx(p0.y)}L${fx(s.tip.x)} ${fx(s.tip.y)}L${fx(p1.x)} ${fx(p1.y)}`;
    }
  }
  return d + "Z";
}
// While an entry or Find is open the page, its rays and its names step out of the way.
const quiet = () => !!st.entry || !!st.finding;
// Draw the cut at the current k: the mask every sky samples, the two bright edges, the fallback's clip.
function applyCut(force) {
  if (!st.lay) return;
  const hide = quiet();
  const key = hide ? "hidden" : `${st.k.toFixed(4)}`;
  if (!force && key === st.cutKey) return;
  st.cutKey = key;
  const d = hide ? "" : cutPath(st.k);
  setCut(d);
  $("#edgeG").setAttribute("d", d);
  $("#edgeC").setAttribute("d", d);
  $("#clipP").setAttribute("d", d || "M0 0Z");
  $("#thenNames").style.clipPath = d ? `path("${d}")` : "none";
  // the edge catches the light for an instant as the page starts to turn
  const glint = st.kAnim || st.drag ? sstep(0.0, 0.05, st.k) * (1 - sstep(0.06, 0.28, st.k)) : 0;
  $("#edges").style.setProperty("--g", (0.55 + 2.2 * glint).toFixed(3));
  document.body.classList.toggle("opened", st.k > 0.04);
  st.flatDirty = true;
}

// ---------- the present sky ----------
function lookA(n) {
  const O = st.open, role = n === O?.S ? 2 : n === O?.F ? 1.4 : O?.ends.includes(n) ? 1 : 0;
  const hide = st.entry && st.entry.n === n;
  const fade = n.a ?? 1;
  const pk = (0.16 + 0.3 * Math.min(1, n.wn)) * (1 - 0.75 * n.age) * (n.hush ?? 1);
  return {
    haloR: (role === 2 ? 1.9 : 1) * SH, haloPk: hide ? 0 : (role === 2 ? 1.05 : role ? pk * 1.5 + 0.08 : pk) * fade,
    coreR: 0.034 * Math.sqrt(SC) * (role === 2 ? 1.9 : role ? 1.15 : 1), corePk: hide ? 0 : (role ? 1.5 : n.hush ?? 1) * fade, lit: role ? 1 : 0,
  };
}
function writeA() {
  st.nodes.forEach((n, i) => {
    const L = lookA(n);
    setLight(A, i, n.cx ?? n.x, n.cy ?? n.y, n.cz ?? n.z, L.haloR, L.haloPk, L.coreR, L.corePk, n.age, L.lit);
  });
  lightsDone(A);
}
function writeRaysA() {
  const O = st.open;
  const list = O?.S ? [O.F, ...O.ends].filter(Boolean) : [];
  if (!A.ties || A.ties.g.instanceCount !== Math.max(1, list.length)) initTies(A, Math.max(1, list.length));
  const fadeEnds = 1 - sstep(0.04, 0.3, st.k);
  const dim = st.finding ? 0 : st.entry ? 0.25 : 1;
  list.forEach((o, i) => {
    const s = O.S;
    setTie(A, i, s.cx ?? s.x, s.cy ?? s.y, s.cz ?? s.z, o.cx ?? o.x, o.cy ?? o.y, o.cz ?? o.z, (o === O.F ? 1.0 : 0.62 * fadeEnds) * dim * (o.a ?? 1), o.age, 1, o === O.F ? (PHONE ? 1.7 : 1.5) : 1.2);
  });
  if (!list.length) setTie(A, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  tiesDone(A);
}
function useNodes(nodes, sc) {
  st.nodes = nodes; st.sc = sc;
  st.byId = new Map(nodes.map((n) => [n.id, n]));
  st.ties = st.view ? tiesOf(st.view, st.byId) : new Map();
  initLights(A, Math.max(1, nodes.length));
  const zmax = Math.max(ZN, ...nodes.map((n) => n.Z));
  initBanks(A, PHONE ? 14 : 16, zmax + 4, XC, YC, "bank");
}

// ---------- the earlier sky, at the open fact's chapter ----------
async function loadThen(n) {
  st.thenWant = n;
  if (st.then?.n === n) return st.then;
  const view = await wiki.at(n); // n is never above the reader's chapter: an earlier view is always allowed
  if (st.thenWant !== n) return st.then;
  const { nodes, sc } = nodesOf(view);
  for (const x of nodes) x.x *= st.lay?.axB ?? 1; // the smaller sky's corridor has the opened air's shape
  const byId = new Map(nodes.map((x) => [x.id, x]));
  st.then = { n, view, nodes, sc, byId };
  initLights(B, Math.max(1, nodes.length));
  initBanks(B, PHONE ? 8 : 12, Math.max(ZN, ...nodes.map((x) => x.Z)) + 4, XC, YC, "then");
  initTies(B, 1);
  thenNames();
  writeB();
  return st.then;
}
function writeB() {
  const T = st.then, O = st.open, L = st.lay;
  if (!T || !L) return;
  setCam(B, 0, L.vpB.x - vw / 2, L.vpB.y - vh / 2, L.zoomB, st.sway.x * 1.1 + st.lat * 0.018, st.sway.y * 1.1);
  const r = sstep(0.1, 0.5, st.k); // the far light's rush: from a cold speck to a near hot light
  const vis = sstep(0.015, 0.16, st.k); // at rest the page shows only lit mist behind the sentence
  const S2 = O?.S ? T.byId.get(O.S.id) : null, F2 = O?.F ? T.byId.get(O.F.id) : null;
  const place = (n, p, depth) => { const w = unproj(B, p.x, p.y, depth); n.bx = w.x; n.by = w.y; n.bz = w.z; };
  if (S2) place(S2, L.rush.S, ZN + 0.3);
  if (F2) {
    const depth = lerp(Math.max(O.F.Z, ZN + 3), ZN + 0.5, r);
    place(F2, { x: lerp(L.tipF.x, L.rush.F.x, ease(r)), y: lerp(L.tipF.y, L.rush.F.y, ease(r)) }, depth);
    F2.rush = r;
  }
  // the smaller sky is drawn smaller, but the two copies arrive as close and hot as the near light outside
  const zf = 1 / L.zoomB, zs = Math.pow(L.zoomB, -0.75);
  T.nodes.forEach((n, i) => {
    const feat = n === S2 || n === F2;
    const x = feat ? n.bx : n.x, y = feat ? n.by : n.y, z = feat ? n.bz : n.z;
    const age = n === F2 ? lerp(0.95, 0, r) : n === S2 ? 0 : n.age;
    const grow = n === F2 ? lerp(zs, zf, r) : feat ? zf : zs;
    const pk = (feat ? 1.0 : (0.2 + 0.3 * Math.min(1, n.wn)) * (1 - 0.7 * n.age)) * vis;
    setLight(B, i, x, y, z, (feat ? 1.1 : 0.8) * SH * grow, pk, 0.034 * Math.sqrt(SC) * (feat ? 1.7 : 1.15) * grow, (feat ? 1.4 : 1) * vis, age, feat ? 1 : 0);
  });
  lightsDone(B);
  if (S2 && F2) setTie(B, 0, S2.bx, S2.by, S2.bz, F2.bx, F2.by, F2.bz, 0.9 * sstep(0.35, 0.6, st.k), 0, 1, 1.4);
  else setTie(B, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  tiesDone(B);
  st.namesDirty = true;
}

// ---------- names ----------
// Outside: the far end and the other rays' ends, light ink on the dark. Inside the cut: the earlier sky's own
// names for the two, dark ink on the mist, clipped to the cut.
function outerNames() {
  const O = st.open, box = $("#names");
  box.innerHTML = "";
  if (!O?.S) return;
  const list = [O.F, ...O.ends].filter(Boolean);
  for (const n of list) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "lab"; b.dataset.id = n.id;
    b.innerHTML = labelHTML(n, n === O.F ? `last mentioned ${n.e.lastSeen}` : `${n.e.lastSeen}`);
    if (n === O.F) b.classList.add("far");
    box.append(b);
  }
  st.namesDirty = true;
}
function thenNames() {
  const T = st.then, O = st.open, box = $("#thenNames");
  box.innerHTML = "";
  if (!T || !O) return;
  for (const n of [O.F, O.S].filter(Boolean)) {
    const m = T.byId.get(n.id);
    if (!m) continue;
    const el = document.createElement("span");
    el.className = "tlab"; el.dataset.id = n.id; el.dataset.role = n === O.F ? "F" : "S";
    el.innerHTML = `${esc(m.e.name)}<i>${m.e.lastSeen === T.n ? `chapter ${T.n}` : `last mentioned ${m.e.lastSeen}`}</i>`;
    box.append(el);
  }
}
function placeNames() {
  const O = st.open;
  if (!O) return;
  const fadeEnds = 1 - sstep(0.04, 0.3, st.k);
  for (const el of $("#names").children) {
    const n = st.byId.get(el.dataset.id);
    if (!n) continue;
    const p = proj(A, n.cx ?? n.x, n.cy ?? n.y, n.cz ?? n.z);
    const w = el.offsetWidth, right = p.sx < vw * 0.55, far = n === O.F;
    let x = clamp(right ? p.sx + 14 : p.sx - 14 - w, 4, vw - w - 4), y = p.sy - 22;
    if (far && st.lay && !PHONE) {
      // a far light level with the page has its wedge running sideways: its name stacks under it at the
      // screen's edge, in the strip the cut never opens into
      el.classList.add("stack");
      el.style.maxWidth = `${Math.max(120, vw - st.lay.exp.right - 18)}px`;
      x = vw - 10 - el.offsetWidth; y = p.sy + 10;
    } else if (!far) {
      // a ray's end: its name on the side away from the near light, or above it where that side has no room
      const S = O.S && proj(A, O.S.x, O.S.y, O.S.z), away = S && S.sx > p.sx ? p.sx - 14 - w : p.sx + 14;
      if (away >= 4 && away + w <= vw - 4) x = away; else { x = clamp(p.sx - 12, 4, vw - w - 4); y = p.sy - 50; }
    }
    el.style.transform = `translate(${fx(x)}px, ${fx(y)}px)`;
    el.style.opacity = quiet() ? 0 : far ? 1 : fadeEnds * (n.a ?? 1);
    el.style.pointerEvents = (far || fadeEnds > 0.5) && !quiet() ? "auto" : "none";
  }
  const T = st.then;
  const show = sstep(0.22, 0.42, st.k);
  for (const el of $("#thenNames").children) {
    const m = T?.byId.get(el.dataset.id);
    if (!m) continue;
    const p = proj(B, m.bx ?? m.x, m.by ?? m.y, m.bz ?? m.z);
    const w = el.offsetWidth, h = el.offsetHeight, side = st.lay.rush[el.dataset.role]?.side ?? "right";
    const x = side === "left" ? p.sx - 18 - w : side === "right" ? p.sx + 18 : p.sx - w / 2;
    const y = side === "above" ? p.sy - h - 14 : side === "below" ? p.sy + 14 : p.sy - h / 2;
    el.style.transform = `translate(${fx(clamp(x, 4, vw - w - 4))}px, ${fx(y)}px)`;
    // the far light's earlier copy is named only once it has come near; on its way it is a moving speck
    const there = el.dataset.role === "F" ? sstep(0.6, 0.95, m.rush ?? 1) : 1;
    el.style.opacity = (show * there).toFixed(3);
  }
  st.namesDirty = false;
}

// ---------- turning the page ----------
function setK(k) {
  st.k = clamp(k, 0, 1);
  const O = st.open;
  // the present sky turns about the ray the sentence lies on; its two lights, on the axis, hold still
  if (O?.S && O.F) setTurn(A, { x: O.S.x, y: O.S.y, z: O.S.z }, { x: O.F.x, y: O.F.y, z: O.F.z }, 0.95 * sstep(0, 0.75, st.k));
  applyCut();
  writeRaysA();
  writeB();
  lookLabel();
}
function animateK(to, dur) {
  if (RM || !dur) { st.kAnim = null; setK(to); return; }
  st.kAnim = { t0: performance.now(), dur, from: st.k, to };
}
async function openCut(to = PHONE ? 0.62 : 0.66, dur = 1500) {
  const f = st.open?.leaves[st.open.idx];
  if (!f) return;
  await loadThen(f.chapter);
  inner(true);
  animateK(to, dur);
  lookLabel();
}
function leaf(i) {
  const O = st.open;
  if (!O || i < 0 || i >= O.leaves.length || i === O.idx) return;
  O.idx = i;
  fillPage(i);
  if (st.k > 0.04) loadThen(O.leaves[i].chapter).then(() => { thenNames(); writeB(); st.namesDirty = true; });
}

// ---------- the entry: one touch on a name ----------
function latestHTML(e) {
  const facts = e.facts.slice().sort((x, y) => byTime(y, x));
  const ment = e.mentions.slice().sort((x, y) => byTime(y, x));
  const about = (f) => st.view.entities.get(f.about);
  const page = (f) => `On ${esc(about(f)?.name ?? "another")}'s page:`;
  const mrow = (f) => `<p class="m"><b class="d">${f.chapter}</b> <i>${page(f)}</i> ${rich(f.text)}</p>`;
  if (!facts.length) {
    // nothing of its own: what the other entries said of it, each dated, is the whole destination, and each
    // dated sentence is a door into the sky of its chapter
    const rows = ment.map((f) => `<p class="m"><b class="d">${f.chapter}</b> <i>${page(f)}</i> ${rich(f.text)}${f.chapter < st.pos ? ` <button class="door" type="button" data-f="${esc(f.id)}">Look into chapter ${f.chapter}</button>` : ""}</p>`).join("");
    return `<h2>Nothing of its own through chapter ${st.sc.latest}. What other pages say of it, newest first:</h2>${rows}`;
  }
  const rows = facts.slice(0, 3).map((f) => `<p class="f"><b class="d">${f.chapter}</b> ${rich(f.text)}</p>`).join("");
  const lastM = ment[0];
  return `<h2>Latest, newest first</h2>${rows}${lastM ? `<h3>Last mentioned elsewhere</h3>${mrow(lastM)}` : ""}`;
}
function storyHTML(e) {
  const { pieces, uncovered } = synopsisFor(e);
  const items = [...pieces.map((p) => ({ from: p.from, to: p.to, html: `<h3>${p.from === p.to ? `Chapter ${p.from}` : `Chapters ${p.from}–${p.to}`}</h3><p>${rich(p.text)}</p>` })),
    ...uncovered.map((f) => ({ from: f.chapter, to: f.chapter, order: f.order, html: `<p class="f"><b class="d">${f.chapter}</b> ${rich(f.text)}</p>` }))]
    .sort((a, b) => a.from - b.from || (a.order ?? -1) - (b.order ?? -1));
  const runs = runsOf(st.view.missing);
  let out = "", prev = null;
  for (const it of items) {
    if (prev) for (const [a, b] of runs) if (a > prev.to && b < it.from) out += `<p class="gap">Chapters ${a}–${b} are not in the wiki yet.</p>`;
    out += it.html;
    prev = it;
  }
  const tail = runs.filter(([a]) => prev && a > prev.to);
  for (const [a, b] of tail) out += `<p class="gap">Chapters ${a}–${b} are not in the wiki yet.</p>`;
  return out || `<p class="gap">The wiki has no story for it yet.</p>`;
}
function openEntry(n, how = "touch") {
  if (!n) return;
  const e = n.e, el = $("#entry");
  closePanels();
  if (st.k > 0.04) { st.kAnim = null; setK(0); }
  const instant = RM || how === "instant";
  const from = n === st.open?.S ? proj(A, n.cx ?? n.x, n.cy ?? n.y, n.cz ?? n.z) : null;
  st.entry = { n };
  // an entry with no facts of its own has no story to tell: its dated mentions are the whole page
  const solo = !e.facts.length, nl = solo ? null : nowLine(e);
  const span = e.intro === e.lastSeen ? `chapter ${e.intro}` : `chapters ${e.intro}–${e.lastSeen}`;
  el.classList.toggle("solo", solo);
  el.innerHTML = `<div class="cols"><section class="latest">${latestHTML(e)}</section>${solo ? "" : `<section class="story" ${PHONE ? "hidden" : ""}><h2>Story so far</h2>${storyHTML(e)}</section>`}</div>
    <header class="eh"><span class="dot"></span><h1>${esc(e.name)}</h1><p class="id">${TYPE_ONE[e.type] ?? esc(e.type)}.${nl ? ` <span class="nowi">${nowLabel(e, nl)}</span> ${rich(nl.text)}` : ""}</p><p class="when">${solo ? `Mentioned in ${e.mentions.length} fact${e.mentions.length === 1 ? "" : "s"}; last in` : "Last mentioned in"} chapter ${e.lastSeen}${e.lastSeen === st.pos ? ", your latest" : ""}.</p></header>
    <nav class="acts">${PHONE && !solo ? `<button id="storyb" type="button">Story so far <span>${span}</span></button>` : ""}<button id="backb" type="button">Back to the sky</button></nav>`;
  el.style.top = `${headBottom() + (PHONE ? 4 : 12)}px`;
  el.hidden = false;
  document.body.classList.add("reading");
  U.uDimA.value = 0.62; U.uDimB.value = 0.5;
  writeA(); writeRaysA(); applyCut(true);
  $("#backb").onclick = () => closeEntry();
  if ($("#storyb")) $("#storyb").onclick = () => storyMode(true);
  for (const b of el.querySelectorAll(".door")) b.onclick = () => doorTo(n, b.dataset.f);
  const story = el.querySelector(".story");
  if (story && !story.hidden) story.scrollTop = story.scrollHeight; // the latest passage first; scroll up to go back
  const sc = el.querySelector(".cols");
  if (PHONE) sc.scrollTop = sc.scrollHeight;
  // the light becomes the dot beside the heading
  const dot = el.querySelector(".dot");
  if (from && !instant) {
    const r = dot.getBoundingClientRect();
    dot.animate([{ transform: `translate(${fx(from.sx - r.left - r.width / 2)}px, ${fx(from.sy - r.top - r.height / 2)}px) scale(2.2)` }, { transform: "none" }], { duration: 650, easing: "cubic-bezier(.33,1,.68,1)" });
  }
  if (!instant) el.querySelector(".cols").animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 120, fill: "backwards" });
  if (location.hash !== `#/e/${n.id}`) history.replaceState(null, "", `#/e/${n.id}`);
  st.namesDirty = true;
}
function storyMode(on) {
  const el = $("#entry"), s = el.querySelector(".story"), l = el.querySelector(".latest");
  if (!s) return;
  s.hidden = !on; l.hidden = on;
  const b = $("#storyb");
  if (b) { b.innerHTML = on ? "Latest facts" : `Story so far`; b.onclick = () => storyMode(!on); }
  const sc = el.querySelector(".cols");
  sc.scrollTop = sc.scrollHeight;
}
function closeEntry() {
  if (!st.entry) return;
  st.entry = null;
  $("#entry").hidden = true;
  $("#entry").innerHTML = "";
  document.body.classList.remove("reading");
  U.uDimA.value = 0; U.uDimB.value = 0;
  writeA(); writeRaysA(); applyCut(true);
  if (location.hash.startsWith("#/e/")) history.replaceState(null, "", "#/");
  st.namesDirty = true;
}
// A dated mention's door: that relationship becomes the open page, and its chapter's sky opens inside it.
function doorTo(n, fid) {
  const f = st.view.facts.get(fid);
  const S = f && st.byId.get(f.about);
  if (!S) return;
  closeEntry();
  const t = st.ties.get(tieKey(S.id, n.id));
  const leaves = t ? t.leaves : [f];
  const [near, far] = S.back <= n.back ? [S, n] : [n, S]; // the nearer of the two sits under the thumb
  st.open = { S: near, F: far, tie: t, leaves, idx: Math.max(0, leaves.indexOf(f)), ends: moreRays(near, far, st.ties) };
  st.then = null;
  compose(); outerNames(); writeA(); setK(0); st.flatDirty = true;
  openCut();
}

// ---------- find and the chapter ----------
function finding(on) {
  if (!!st.finding === on) return;
  st.finding = on;
  document.body.classList.toggle("finding", on);
  if (on && st.k > 0.04) { st.kAnim = null; setK(0); }
  applyCut(true); writeRaysA(); st.namesDirty = true; st.flatDirty = true;
}
function closePanels() {
  $("#find").hidden = true;
  finding(false);
  if (!st.first) $("#chapter").hidden = true; // on a first visit the question lives on the page itself
  $("#chap").setAttribute("aria-expanded", "false");
}
function openFind(open) {
  const el = $("#find");
  closePanels();
  el.hidden = !open;
  if (open) { finding(true); $("#q").value = ""; results(""); $("#q").focus({ preventScroll: true }); }
}
// A ray's name: that relationship becomes the open page, at the last fact the two share. The open ray's own
// far name leads on to its entry.
function rayTo(end) {
  const O = st.open, t = O?.S && st.ties.get(tieKey(O.S.id, end.id));
  if (!t || end === O.F || O.sample) { openEntry(end); return; }
  const [near, far] = O.S.back <= end.back ? [O.S, end] : [end, O.S];
  st.open = { S: near, F: far, tie: t, leaves: t.leaves, idx: t.leaves.length - 1, ends: moreRays(near, far, st.ties) };
  st.then = null; st.kAnim = null;
  compose(); outerNames(); writeA(); setK(0); st.flatDirty = true;
}
function results(q) {
  const t = q.trim().toLowerCase();
  const all = st.nodes.filter((n) => n.e);
  let hit;
  if (!t) {
    const S = st.open?.S;
    hit = [S, ...all.filter((n) => n !== S).sort((a, b) => b.w - a.w || (a.id < b.id ? -1 : 1))].filter(Boolean).slice(0, 8);
  } else {
    hit = all.map((n) => {
      const names = [n.e.name, ...(n.e.aliases ?? []).filter((a) => a && typeof a === "object" && (a.chapter ?? 0) <= st.pos).map((a) => a.name)];
      let s = -1;
      for (const nm of names) { const l = nm.toLowerCase(); const i = l.indexOf(t); if (i >= 0) s = Math.max(s, (i === 0 ? 2 : l.includes(" " + t) ? 1 : 0) + (nm === n.e.name ? 0.5 : 0)); }
      return { n, s };
    }).filter((x) => x.s >= 0).sort((a, b) => b.s - a.s || b.n.w - a.n.w).slice(0, 8).map((x) => x.n);
  }
  $("#res").innerHTML = hit.map((n) => {
    const nl = nowLine(n.e);
    return `<li><button type="button" data-id="${esc(n.id)}"><span class="nm">${esc(n.e.name)}</span>${nl ? `<span class="br">${plain(nl.text)}</span>` : ""}<span class="mt">Last mentioned in chapter ${n.e.lastSeen}</span></button></li>`;
  }).join("") || `<li class="none">No name you have met matches.</li>`;
}
function openChapter(open) {
  const el = $("#chapter");
  if (st.first) { $("#cnum").focus({ preventScroll: true }); return; }
  closePanels();
  el.hidden = !open;
  $("#chap").setAttribute("aria-expanded", String(open));
  if (open) { const v = st.pos ?? 1; $("#cnum").value = v; $("#crange").value = v; }
}
function header() {
  const R = st.pos;
  if (R == null) { $("#chap").innerHTML = "Set your chapter"; $("#lede").textContent = "Everything you have met in the book hangs here as a light in the fog, deeper the longer since the book last mentioned it, and every sentence that joined two of them can be opened onto the sky of its own chapter. The sky is drawn only from what you have read."; return; }
  const latest = st.sc?.latest;
  const inGap = latest != null && latest < R;
  $("#chap").innerHTML = `Read through <b>${R}</b>${inGap ? ` <span class="sub">wiki through ${latest}</span>` : ""}`;
  const n = st.nodes.length;
  const gl = glOK() ? "" : " The fog cannot be drawn on this device: this is a plain sketch of it.";
  $("#lede").textContent = !st.view ? "" : !n ? "Nothing is in the wiki yet at your chapter, so the sky is empty." : `${n} lights. Older mentions lie deeper.${gl}`;
  const runs = runsOf(st.view?.missing ?? []);
  $("#gapnote").textContent = runs.length ? `${runs.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(", ")} not in the wiki yet` : "";
}

// ---------- the bookmark ----------
// Lowering it shuts the cut and drops everything later at once, then draws from the lower view; no reverse
// flight. Raising it holds the old sky for a breath, brings the names mentioned again forward through the
// mist, lets the rest fall back one layer per newly covered chapter, and lets new lights in once readable.
async function setBookmark(n, { save = true } = {}) {
  if (st.adv) return;
  const lowering = st.pos != null && n < st.pos;
  if (st.entry) closeEntry();
  st.kAnim = null; setK(0); inner(false);
  if (save) position.set(SID, n);
  if (st.first) {
    st.first = false;
    document.body.classList.remove("first");
    const form = $("#chapter");
    form.hidden = true;
    document.body.append(form); // the question leaves the page; the page takes its first sentence
    $("#page").classList.remove("ask");
    $("#ctl").hidden = false;
  }
  if (lowering || st.sample) {
    wiki = new Wiki("../../data"); // a fresh cache: nothing fetched for the higher bookmark is kept
    await wiki.open(SID);
    st.then = null;
  }
  const old = st.sample ? new Map() : new Map(st.nodes.map((m) => [m.id, m]));
  const fromPos = st.pos;
  st.pos = n;
  const view = await wiki.at(n);
  st.view = view;
  const { nodes, sc } = nodesOf(view);
  st.sample = false;
  useNodes(nodes, sc);
  st.open = opening(view, sc, st.byId, st.ties);
  header();
  compose();
  outerNames();
  st.then = null;
  const raise = !lowering && fromPos != null && old.size && !RM;
  if (raise) {
    const steps = Math.max(0, [...view.byChapter.keys()].filter((c) => c > fromPos && c <= n).length);
    for (const m of nodes) {
      const o = old.get(m.id);
      m.from = o ? { x: m.x, y: m.y, z: -(o.Z ?? m.Z) } : null;
      m.again = !!o && o.e.lastSeen !== m.e.lastSeen;
      m.a = o ? 1 : 0;
      m.cx = m.x; m.cy = m.y; m.cz = m.from ? m.from.z : m.z;
    }
    st.adv = { t0: performance.now(), steps, dur: 2600 };
  } else for (const m of nodes) { m.a = 1; m.cx = m.cy = m.cz = undefined; }
  writeA(); writeRaysA();
  setK(0); applyCut(true);
  st.flatDirty = true; st.namesDirty = true;
}
function advStep(now) {
  const a = st.adv, t = (now - a.t0) / a.dur;
  const hold = 0.16; // one breath
  for (const m of st.nodes) {
    if (!m.from) { m.a = sstep(0.72, 0.95, t); m.cz = m.z; continue; }
    if (t < hold) { m.cz = m.from.z; continue; }
    const u = (t - hold) / (1 - hold);
    if (m.again) m.cz = lerp(m.from.z, m.z, easeOut(clamp(u / 0.45, 0, 1))); // straight towards you
    else { // back one layer per newly covered chapter, a step at a time
      const s = a.steps || 1, k = clamp(u / 0.8, 0, 1) * s, i = Math.floor(k), f = sstep(0, 1, k - i);
      m.cz = lerp(m.from.z, m.z, clamp((i + f) / s, 0, 1));
    }
  }
  writeA(); writeRaysA();
  st.namesDirty = true; st.flatDirty = true;
  if (t >= 1) {
    st.adv = null;
    for (const m of st.nodes) { m.a = 1; m.cx = m.cy = m.cz = undefined; delete m.from; }
    writeA(); writeRaysA();
  }
}

// ---------- without WebGL: both skies as SVG ----------
function drawFlat() {
  st.flatDirty = false;
  if (glOK()) return;
  const dot = (p, r, fill, op) => `<circle cx="${fx(p.sx)}" cy="${fx(p.sy)}" r="${fx(r)}" fill="${fill}" opacity="${op.toFixed(2)}"/>`;
  let a = "", b = "", rays = "";
  const O = st.open;
  for (const n of st.nodes) {
    if (st.entry?.n === n) continue;
    const p = proj(A, n.cx ?? n.x, n.cy ?? n.y, n.cz ?? n.z);
    if (p.d < 1 || p.sx < -20 || p.sx > vw + 20 || p.sy < -20 || p.sy > vh + 20) continue;
    const near = clamp(1 - (p.d - ZN) / 14, 0, 1), feat = n === O?.S ? 2 : n === O?.F || O?.ends.includes(n) ? 1 : 0;
    const r = feat === 2 ? 9 : 1.1 + 3.2 * near + (feat ? 1.5 : 0);
    const warm = Math.round(lerp(170, 255, near)), op = (feat ? 1 : 0.35 + 0.6 * near) * (n.hush ?? 1) * (n.a ?? 1) * (st.entry ? 0.4 : 1);
    a += dot(p, r, `rgb(255,${warm},${Math.round(lerp(210, 150, near))})`, op);
  }
  const line = (p, q, stroke, w) => `<line x1="${fx(p.sx)}" y1="${fx(p.sy)}" x2="${fx(q.sx)}" y2="${fx(q.sy)}" stroke="${stroke}" stroke-width="${w}"/>`;
  let top = "";
  if (O?.S) for (const o of [O.F, ...O.ends].filter(Boolean)) {
    const p = proj(A, O.S.x, O.S.y, O.S.z), q = proj(A, o.cx ?? o.x, o.cy ?? o.y, o.cz ?? o.z);
    // the closed page's ray runs inside its wedge, over the edge-on paper; once the cut opens, the earlier sky
    // covers it inside the cut and it shows only outside, as the fog draws it
    if (o === O.F) { const l = line(p, q, "rgba(255,214,150,0.85)", 1.6); if (st.k < 0.04) top = l; else rays += l; }
    else rays += line(p, q, `rgba(255,214,150,${(0.45 * (1 - sstep(0.04, 0.3, st.k))).toFixed(3)})`, 1.4);
  }
  const T = st.then;
  if (T && st.k > 0.01) {
    for (const n of T.nodes) {
      const p = proj(B, n.bx ?? n.x, n.by ?? n.y, n.bz ?? n.z);
      if (p.d < 1) continue;
      const near = clamp(1 - (p.d - ZN) / 14, 0, 1), feat = O && (n.id === O.S?.id || n.id === O.F?.id);
      const hot = n.id === O?.F?.id ? n.rush ?? 1 : 1;
      b += dot(p, feat ? 5 + 6 * hot : 1.3 + 3 * near, feat ? `rgb(${Math.round(lerp(90, 226, hot))},${Math.round(lerp(100, 120, hot))},${Math.round(lerp(120, 30, hot))})` : "rgb(150,110,70)", feat ? 1 : 0.35 + 0.5 * near);
    }
    // the same join, as it stood at its own chapter
    const S2 = O && T.byId.get(O.S?.id), F2 = O && T.byId.get(O.F?.id);
    if (S2 && F2) b = line(proj(B, S2.bx ?? S2.x, S2.by ?? S2.y, S2.bz ?? S2.z), proj(B, F2.bx ?? F2.x, F2.by ?? F2.y, F2.bz ?? F2.z), "rgba(150,82,30,0.8)", 1.6) + b;
  }
  $("#flatA").innerHTML = rays + a;
  $("#flatB").innerHTML = b;
  $("#flatR").innerHTML = top;
}

// ---------- the sample sky of a first visit (no data) ----------
function sampleSky() {
  const out = [];
  for (let i = 0; i < (PHONE ? 70 : 120); i++) {
    const id = `sample-${i}`, back = Math.pow(rnd(id, "b"), 1.6) * 90, zn = znOf(back);
    const th = rnd(id, "a") * Math.PI * 2, rho = Math.sqrt(0.06 + 0.94 * rnd(id, "r"));
    const c = Math.cos(th), s = Math.sin(th), q = rho / lerp(1, Math.max(Math.abs(c), Math.abs(s)), rho);
    out.push({ e: { name: "", type: "", lastSeen: 0, facts: [], mentions: [] }, id, w: 1, wn: 0.15 + 0.75 * Math.pow(rnd(id, "w"), 3), back, zn, Z: ZN * zn, age: 1 - Math.exp(-back / 40), x: c * q * XC, y: s * q * YC, z: -ZN * zn });
  }
  return out;
}

// ---------- input ----------
function bindInput() {
  const page = $("#page");
  page.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button, a, input") || st.adv) return;
    st.drag = { x: e.clientX, y: e.clientY, k0: st.k, t: performance.now(), moved: false, sideways: false };
    st.kAnim = null;
    try { page.setPointerCapture(e.pointerId); } catch { /* synthetic pointers have no capture */ }
  });
  page.addEventListener("pointermove", (e) => {
    const d = st.drag;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) > 6) { d.moved = true; d.sideways = Math.abs(dx) > Math.abs(dy) * 1.4 && st.k < 0.04; }
    if (!d.moved || d.sideways) return;
    if (st.k < 0.001 && dy > 0 && !st.then) openCutLoad();
    setK(d.k0 + dy / ((PHONE ? 0.34 : 0.4) * vh)); // pull down to open, up to close; the type never moves
    st.latT = clamp(dx, -60, 60); // a little sideways: the two skies slide apart in depth
  });
  const end = (e) => {
    const d = st.drag;
    if (!d) return;
    st.drag = null; st.latT = 0;
    const dx = e.clientX - d.x;
    if (d.sideways && Math.abs(dx) > 36) leaf(st.open.idx + (dx < 0 ? 1 : -1));
    else if (!d.moved && performance.now() - d.t < 450) (st.k > 0.04 ? animateK(0, 700) : openCut());
    applyCut(true);
  };
  page.addEventListener("pointerup", end);
  page.addEventListener("pointercancel", end);
  page.addEventListener("wheel", (e) => { e.preventDefault(); if (st.k < 0.001 && e.deltaY > 0 && !st.then) openCutLoad(); st.kAnim = null; setK(st.k + clamp(e.deltaY, -100, 100) * 0.0016); }, { passive: false });
  $("#look").onclick = () => (st.k > 0.04 ? animateK(0, 800) : openCut());
  $("#prev").onclick = () => leaf(st.open.idx - 1);
  $("#next").onclick = () => leaf(st.open.idx + 1);
  $("#near").addEventListener("click", (e) => { if (e.target.closest("#nearb")) openEntry(st.open.S); });
  $("#names").addEventListener("click", (e) => { const b = e.target.closest("button.lab"); const n = b && st.byId.get(b.dataset.id); if (n) rayTo(n); });
  addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse" || FRAME || RM) return;
    st.swayT = { x: (e.clientX / vw - 0.5) * 0.5, y: -(e.clientY / vh - 0.5) * 0.3 };
  });
  addEventListener("keydown", (e) => {
    if (e.target.closest?.("input")) { if (e.key === "Escape") closePanels(); return; }
    if (e.key === "Escape") { if (st.entry) closeEntry(); else if (st.k > 0.04) animateK(0, 700); closePanels(); }
    else if (e.key === "/") { e.preventDefault(); openFind(true); }
    else if (!st.entry && st.open && (e.key === "ArrowLeft" || e.key === "ArrowRight")) leaf(st.open.idx + (e.key === "ArrowRight" ? 1 : -1));
  });
  $("#chap").onclick = () => openChapter($("#chapter").hidden);
  $("#findb").onclick = () => openFind($("#find").hidden);
  $("#q").oninput = (e) => results(e.target.value);
  $("#q").onkeydown = (e) => { if (e.key === "Enter") $("#res button")?.click(); };
  $("#res").onclick = (e) => { const b = e.target.closest("button[data-id]"); if (b) openEntry(st.byId.get(b.dataset.id)); };
  const total = st.m.last_chapter ?? 9999;
  for (const id of ["#crange", "#cnum", "#crange2", "#cnum2"]) if ($(id)) $(id).max = total;
  $("#ctotal").textContent = `of ${total}`;
  $("#crange").oninput = (e) => { $("#cnum").value = e.target.value; };
  $("#cminus").onclick = () => { $("#cnum").value = Math.max(1, Number($("#cnum").value) - 1); $("#crange").value = $("#cnum").value; };
  $("#cplus").onclick = () => { $("#cnum").value = Math.min(total, Number($("#cnum").value) + 1); $("#crange").value = $("#cnum").value; };
  $("#chapter").onsubmit = (e) => {
    e.preventDefault();
    const v = clamp(Math.round(Number($("#cnum").value)), 1, total);
    if (!Number.isFinite(v)) return;
    closePanels();
    if (v !== st.pos) setBookmark(v);
  };
  addEventListener("hashchange", () => {
    const m = location.hash.match(/^#\/e\/([^/?#]+)/);
    if (m) { const n = st.byId.get(decodeURIComponent(m[1])); if (n && st.entry?.n !== n) openEntry(n); }
    else if (st.entry) closeEntry();
  });
}
function openCutLoad() {
  const f = st.open?.leaves[st.open.idx];
  if (f) loadThen(f.chapter).then(() => { inner(true); writeB(); applyCut(true); });
}

// ---------- the frame loop ----------
let lastT = performance.now(), frameN = 0;
function tick(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  if (!RM && !st.entry) U.uTime.value = now / 1000;
  if (st.kAnim) {
    const a = st.kAnim, t = clamp((now - a.t0) / a.dur, 0, 1);
    setK(lerp(a.from, a.to, a.curve ? a.curve(t) : ease(t)));
    if (t >= 1) { st.kAnim = null; applyCut(true); lookLabel(); }
  }
  if (st.adv) advStep(now);
  const kx = 1 - Math.exp(-dt * 3);
  const sx = st.sway.x + (st.swayT.x - st.sway.x) * kx, sy = st.sway.y + (st.swayT.y - st.sway.y) * kx;
  const lat = st.lat + (st.latT - st.lat) * (1 - Math.exp(-dt * 6));
  if (Math.abs(sx - st.sway.x) + Math.abs(sy - st.sway.y) + Math.abs(lat - st.lat) > 1e-4) {
    // only the earlier sky's eye travels: the present holds its two lights on the page's tips
    st.sway = { x: sx, y: sy }; st.lat = lat;
    writeB();
    st.namesDirty = true; st.flatDirty = true;
  }
  if (st.namesDirty) placeNames();
  if (st.flatDirty) drawFlat();
  // a resting sky drifts at half rate: every other frame is enough for fog that moves this slowly
  const busy = st.kAnim || st.adv || st.drag || st.namesDirty;
  if (busy || (frameN++ & 1) === 0) draw();
  requestAnimationFrame(tick);
}

// ---------- start ----------
const done = () => requestAnimationFrame(() => { document.documentElement.dataset.cwReady = "1"; });
async function main() {
  const m = await wiki.open(SID);
  st.m = m;
  $("#book").textContent = m.title;
  const saved = position.get(SID);
  await Promise.all(['400 24px "Libre Caslon Text"', 'italic 400 16px "Libre Caslon Text"', '400 16px "Newsreader"', 'italic 400 16px "Newsreader"'].map((f) => document.fonts.load(f))).catch(() => {});
  bindInput();
  onGLFail(() => { document.body.classList.add("flat"); if (st.nodes.length) { header(); drawFlat(); } });
  setCam(A, 0, 0, 0, 1, 0, 0);
  if (saved == null) return firstVisit();
  // ?play=advance starts a few covered chapters back and moves the bookmark to the saved place (not saved)
  let start = saved;
  if (PLAY === "advance") {
    const v = await wiki.at(saved);
    const cov = [...v.byChapter.keys()].filter((c) => c <= saved).sort((a, b) => b - a);
    start = cov[Math.min(cov.length - 1, 10)] ?? saved;
  }
  st.pos = start;
  st.view = await wiki.at(start);
  const set = nodesOf(st.view);
  useNodes(set.nodes, set.sc);
  st.open = opening(st.view, set.sc, st.byId, st.ties);
  header();
  if (st.open) { compose(); outerNames(); }
  writeA(); writeRaysA();
  inner(true);
  setK(0);
  applyCut(true);
  if (FRAME === 2 && st.open) { await loadThen(st.open.leaves[st.open.idx].chapter); inner(true); setK(0.5); st.latT = st.lat = 0; }
  const hm = location.hash.match(/^#\/e\/([^/?#]+)/);
  if (FRAME === 3 && st.open) openEntry(st.open.S, "instant");
  else if (FRAME === 4) openFind(true);
  else if (hm && !FRAME && !PLAY) {
    const n = st.byId.get(decodeURIComponent(hm[1]));
    if (n) openEntry(n, "instant"); else note(`That page is not part of what you have read by chapter ${st.pos}.`);
  }
  if (PROBE === "quiet") {
    // a page with mentions and no facts of its own: the opening's far end if it is one, else the most mentioned
    const q = st.open?.F && !st.open.F.e.facts.length ? st.open.F : st.nodes.filter((n) => !n.e.facts.length && n.e.mentions.length).sort((a, b) => b.e.mentions.length - a.e.mentions.length || (a.id < b.id ? -1 : 1))[0];
    if (q) openEntry(q, "instant");
  }
  placeNames(); drawFlat();
  draw(); sync();
  if (qs.has("debug")) window.__fog = { lights: st.nodes.length, open: st.open && { S: st.open.S?.id, F: st.open.F?.id, leaf: st.open.leaves[st.open.idx]?.id, ends: st.open.ends.map((n) => n.id) }, gl: glOK(), rm: RM };
  if (!FRAME) requestAnimationFrame(tick);
  if (PLAY) requestAnimationFrame(() => requestAnimationFrame(() => play(saved, start)));
}
function play(saved, start) {
  if (PLAY === "turn" && st.open) {
    // the pull that opens the cut, about four seconds: a slow take-up, the edge's glint, the widening, then a
    // small sideways movement that slides the two skies apart
    const f = st.open.leaves[st.open.idx];
    loadThen(f.chapter).then(() => {
      inner(true);
      // 0.5 s of take-up (the edge's glint), then an even widening with a soft landing; the rush rides on it
      st.kAnim = { t0: performance.now(), dur: 3100, from: 0, to: 0.62, curve: (t) => (t < 0.16 ? 0.08 * sstep(0, 0.16, t) : lerp(0.08, 1, sstep(0, 1, (t - 0.16) / 0.84))) };
      setTimeout(() => { st.latT = 44; setTimeout(() => { st.latT = -30; setTimeout(() => { st.latT = 0; }, 420); }, 420); }, 3100);
    });
  } else if (PLAY === "advance" && start !== saved) setTimeout(() => setBookmark(saved, { save: false }), 300);
}
function firstVisit() {
  // No chapter yet, so no story data at all. The page itself asks: two anonymous lights from a fixed seed, the
  // question on the lit mist between them, standing for nothing.
  st.first = true; st.sample = true;
  document.body.classList.add("first");
  const nodes = sampleSky();
  st.view = null;
  useNodes(nodes, { maxBack: 90, latest: null, back: [] });
  const S = nodes.slice().sort((a, b) => a.back - b.back)[0], F = nodes.slice().sort((a, b) => b.back - a.back)[0];
  st.open = { S, F, tie: null, leaves: [], idx: 0, ends: [], sample: true };
  header();
  const form = $("#chapter");
  $("#leaf").innerHTML = "";
  $("#page").classList.add("ask");
  $("#leaf").append(form);
  form.hidden = false;
  $("#ctl").hidden = true;
  compose();
  writeA(); writeRaysA();
  inner(false); setK(0); applyCut(true);
  placeNames(); drawFlat();
  draw(); sync();
  if (!FRAME) requestAnimationFrame(tick);
}
function note(t) { const el = $("#note"); el.textContent = t; el.hidden = !t; }

main().catch((e) => { console.error(e); note("Something went wrong drawing the fog."); }).finally(done);
