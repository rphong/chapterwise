import { Wiki, position } from "../../core/wiki.js";
import { href, parseRoute, seriesFromUrl } from "../../core/routes.js";
import { memory, escape, reading, clamp, ease, mix, related, who } from "./memory.js";
import { search } from "./search.js";
import { world, lightAttributes, network, ties, project, curve, NEAR } from "./field.js";
import { makeCamera } from "./camera.js";
import { makeLabels } from "./labels.js";
import { renderer, bakeGlow } from "./optics.js";
import { theme, applyTheme } from "./theme.js";
import { asked } from "./questions.js";
import { threadBuffer, tipOf, atRest, STRIDE as QSTRIDE } from "./threads.js";
import { firstSentence, plain } from "./memory.js";

applyTheme(theme);
const $ = (id) => document.getElementById(id);
const main = document.querySelector("main"), card = document.querySelector("article"), input = $("query");
const params = new URLSearchParams(location.search), frame = Number(params.get("frame")), play = frame ? null : params.get("play");
// One half of frame 4 (see pair()); it shows the fog, the chapter and the question card, and none of the controls.
const side = frame === 4 ? params.get("side") : null;
if (side) document.documentElement.classList.add("half");
const series = seriesFromUrl(location.search, position.series() || "lotm");
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const reduced = () => motion.matches || params.get("motion") === "reduce";
const timing = params.has("timing"), samples = [];
const still = !!frame;
let wiki = new Wiki("../../data"), book, sky = null, W = null, tieTo = null;
let entry = null, via = null, mode = "facts", asking = false, busy = false, featured = null;
let hits = null, results = [], matchIds = new Set();
let previewId = null, previewBy = null, previewAt = 0;
let draw = null, flatDirty = true;
const cam = makeCamera();
let view = { w: 1, h: 1, phone: false };
// The render list: every light on screen, with where it was and where it goes during a chapter change.
let list = [], index = new Map(), positions = new Map(), labelLights = [];
let boost = new Float32Array(0), target = new Float32Array(0), boostMoving = true;
let morph = null, reveal = 1, revealFrom = 0, rims = null;
let tiesNow = { samples: [], ends: [] };
const now = () => performance.now();
const notice = (s = "") => { $("notice").textContent = s; $("notice").hidden = !s; };
// Pointers reach names through the scene (nearest); this is the keyboard's way in.
const labels = makeLabels($("labels"), { pick: (id) => { const n = sky?.byId.get(id); if (n) pickLight(n, "label"); } });
// The questions: Q is asked(view) for the chapter on screen. Each question's thread is drawn from threadData; qPoints
// keeps a few of its world points for pointing at it. loose: the loose-ends view; looseMix eases towards it.
let Q = null, qIndex = new Map(), qPoints = [], threadData = new Float32Array(0), qMorph = null;
let loose = false, looseMix = 0, previewQ = null, previewQAt = null;
const asks = makeLabels($("asks"), { cls: "ask", prefer: [1, 2, 3, 0], pick: (id) => { const q = qIndex.has(id) && Q.list[qIndex.get(id)]; if (q) focusAsk(q); } });
const openLights = () => new Set(Q ? Q.open.map((q) => q.about) : []);

// ---------- the world and the render list ----------
const kind = (t) => t ? t[0].toUpperCase() + t.slice(1) : "Entry";
function caption(n) { return "Last in " + n.e.lastSeen; }
function buildLights(rows) {
  const data = new Float32Array(rows.length * 12);
  rows.forEach((r, i) => {
    const o = i * 12, p = r.p;
    data[o] = p[0]; data[o + 1] = p[1]; data[o + 2] = p[2];
    data[o + 6] = r.a.size; data[o + 7] = r.a.power; data[o + 8] = r.a.warm; data[o + 9] = r.a.kind;
    data[o + 10] = r.a.phase; data[o + 11] = r.appear;
  });
  return data;
}
function glowSources(rows) {
  return rows.filter((r) => r.appear > 0).map((r) => ({
    p: r.p, warm: r.a.warm, r: 0.15 + 0.24 * r.L.imp + (r.a.kind === 2 ? 0.05 : 0),
    strength: r.a.power * r.appear * (r.a.kind === 2 ? 0.42 : 0.16) * (0.55 + 0.45 * r.a.warm),
  }));
}
function rimSources() {
  // First visit: two rims of light around the question, decoration only, no story nodes.
  const pts = [];
  for (const side of [-1, 1]) for (let i = 0; i <= 220; i++) {
    const f = i / 220, a = side * (0.18 + f * 3.42);
    const x = Math.cos(a) * (view.phone ? 0.62 : 1.5) + 0.16 * Math.sin(a), y = Math.sin(a) * (view.phone ? 1.2 : 0.95) - 0.1 * Math.cos(a);
    const z = 3.4 + 0.8 * Math.cos(a);
    pts.push({ p: [x * z / 3.4, y * z / 3.4, z], s: f, level: Math.sin(f * Math.PI) ** 2 * (0.8 + 0.4 * Math.cos(9 * a)), warm: 0.55 + 0.45 * Math.cos(a) });
  }
  return pts;
}
// ---------- the questions' threads ----------
function threadState(q, t) {
  const m = qMorph?.get(q.id);
  if (!m || t >= 1) return atRest(q);
  // An answered thread first draws back into its light, then the knot tightens; a new one grows out.
  const back = ease(clamp(t / 0.62)), tie = ease(clamp((t - 0.45) / 0.55));
  const grow = m.to.grow < m.from.grow ? mix(m.from.grow, m.to.grow, back) : mix(m.from.grow, m.to.grow, ease(clamp((t - 0.2) / 0.8)));
  return { grow, knot: mix(m.from.knot, m.to.knot, tie) };
}
function rebuildThreads(t = 1) {
  if (!sky || !Q) return;
  const live = (id) => { const i = index.get(id); return i === undefined || list[i].gone ? null : list[i].p; };
  threadData = threadBuffer(Q.list, live, sky.view.pos, (q) => threadState(q, t));
  // A few world points per question, for pointing at it: every fifth sample.
  qPoints = Q.list.map(() => []);
  for (let o = 0; o < threadData.length; o += QSTRIDE * 5) qPoints[threadData[o + 12]]?.push([threadData[o], threadData[o + 1], threadData[o + 2]]);
  if (draw) draw.setThreads(threadData);
  flatDirty = true;
}
function installQuestions(oldQ, morphing) {
  const was = new Map((oldQ?.list ?? []).map((q) => [q.id, atRest(q)]));
  qIndex = new Map(Q.list.map((q, i) => [q.id, i]));
  qMorph = morphing ? new Map(Q.list.map((q) => [q.id, { from: was.get(q.id) ?? { grow: 0, knot: 0 }, to: atRest(q) }])) : null;
  // A question card that is showing follows its question into the new chapter. If the question was answered
  // meanwhile, the card changes when the knot is tied, not before.
  pendingAsk = null;
  if (previewQ) {
    const next = qIndex.has(previewQ.id) ? Q.list[qIndex.get(previewQ.id)] : null;
    if (!next) setAsk(null);
    else if (morphing && next.open !== previewQ.open) pendingAsk = { q: next, by: previewBy };
    else { const by = previewBy, at = previewQAt; previewQ = null; setAsk(next, by, at); }
  }
  asks.clear();
  rebuildThreads(morphing ? 0 : 1);
}
let pendingAsk = null;
function flushAsk() {
  if (!pendingAsk) return;
  const { q, by } = pendingAsk;
  pendingAsk = null; previewQ = null;
  setAsk(q, by, null);
}
function installWorld(old, rewind, oldQ = null) {
  const attrs = lightAttributes(sky, W);
  const rows = attrs.map((a) => {
    const L = W.lights.get(a.id), before = old?.get(a.id);
    return { id: a.id, L, a, p: before ? before.slice() : L.p.slice(), p0: before ?? L.p, p1: L.p, a0: before ? 1 : 0, a1: 1, appear: before ? 1 : 0 };
  });
  if (old && !rewind) {
    for (const [id, p] of old) if (!W.lights.has(id) && oldRows.has(id)) {
      const r = oldRows.get(id);
      rows.push({ ...r, p: p.slice(), p0: p, p1: p, a0: 1, a1: 0, appear: 1, gone: true });
    }
  }
  if (!old || reduced()) for (const r of rows) { r.p = r.p1.slice(); r.appear = r.a1; }
  list = rows;
  index = new Map(rows.map((r, i) => [r.id, i]));
  positions = new Map(rows.map((r) => [r.id, r.p]));
  boost = new Float32Array(rows.length).fill(1);
  target = new Float32Array(rows.length).fill(1);
  boostMoving = true;
  labelLights = rows.filter((r) => !r.gone).map((r) => ({ id: r.id, p: r.p, imp: r.L.imp, reach: r.L.reach, name: r.L.n.e.name, caption: caption(r.L.n), appear: r.appear }));
  cam.setWorld(W.bounds, view.w, view.h, view.phone);
  if (draw) {
    draw.setLights(buildLights(rows));
    draw.setBoost(boost);
    draw.setLines(networkBuffer());
    const sources = glowSources(rows.map((r) => ({ ...r, p: r.p1, appear: r.a1 })));
    if (old?.size && !reduced()) {
      draw.setGlow(bakeGlow(glowSources(rows.map((r) => ({ ...r, p: r.p0, appear: r.a0 }))), glowBounds), false);
      draw.setGlow(bakeGlow(sources, glowBounds), true);
    } else draw.setGlow(bakeGlow(sources, glowBounds), false);
  }
  morph = old && !reduced() ? { t: 0, seconds: 1.45 } : null;
  installQuestions(oldQ, !!morph);
  if (!morph) settle();
}
let oldRows = new Map(), glowBounds = null;
function settle() {
  if (morph) return;
  list = list.filter((r) => !r.gone);
  for (const r of list) { r.p = r.p1.slice(); r.p0 = r.p1; r.a0 = r.appear = 1; }
  index = new Map(list.map((r, i) => [r.id, i]));
  positions = new Map(list.map((r) => [r.id, r.p]));
  labelLights = list.map((r) => ({ id: r.id, p: r.p, imp: r.L.imp, reach: r.L.reach, name: r.L.n.e.name, caption: caption(r.L.n), appear: 1 }));
  const b = new Float32Array(list.length).fill(1);
  boost = b; target = new Float32Array(list.length).fill(1); boostMoving = true;
  oldRows = new Map(list.map((r) => [r.id, r]));
  if (draw) { draw.setLights(buildLights(list)); draw.setBoost(boost); draw.settleGlow(); }
  qMorph = null;
  rebuildThreads(1);
  flushAsk();
  retarget(); rebuildTies();
}
function networkBuffer() {
  const edges = network(sky, W, view.phone ? 150 : 260);
  const data = new Float32Array(edges.length * 24);
  edges.forEach(({ a, b, facts }, i) => {
    const A = W.lights.get(a.id).p, B = W.lights.get(b.id).p;
    const level = 0.05 + 0.05 * Math.min(1, Math.log1p(facts.length) / 3);
    for (const [j, p, warm] of [[0, A, 1 - clamp((A[2] - NEAR) / 3.4)], [1, B, 1 - clamp((B[2] - NEAR) / 3.4)]]) {
      const o = i * 24 + j * 12;
      data[o] = p[0]; data[o + 1] = p[1]; data[o + 2] = p[2];
      data[o + 6] = 0.001; data[o + 7] = level; data[o + 8] = 0.25 + 0.5 * warm; data[o + 9] = 3;
    }
  });
  return data;
}
function rebuildTies() {
  // The chosen light's ties, bright and revealed outwards; the hovered light's ties, faint and at once.
  const parts = [];
  tiesNow = { samples: [], ends: [] };
  if (entry && W?.lights.has(entry.id) && !hits) {
    tiesNow = ties(sky, W, entry, { featured });
    parts.push(...tiesNow.samples.map((s) => ({ ...s, group: 0 })));
  }
  const hv = previewId && sky?.byId.get(previewId);
  if (hv && hv !== entry && W?.lights.has(hv.id)) parts.push(...ties(sky, W, hv, { faint: true }).samples.map((s) => ({ ...s, group: 1 })));
  if (rims && asking) parts.push(...rims.map((r, i) => ({ p: r.p, t: [0, 0, 0], s: r.s, level: r.level, strong: true, near: 0, group: 1, warm: r.warm, rim: true })));
  if (!draw) { flatDirty = true; return; }
  const data = new Float32Array(parts.length * 12);
  const T = theme.scene.threads;
  parts.forEach((s, i) => {
    const o = i * 12;
    data[o] = s.p[0]; data[o + 1] = s.p[1]; data[o + 2] = s.p[2];
    data[o + 3] = s.t[0]; data[o + 4] = s.t[1]; data[o + 5] = s.t[2];
    data[o + 6] = s.rim ? 0.0034 : s.strong ? 0.0034 : 0.0022; data[o + 7] = s.level;
    data[o + 8] = s.warm ?? mix(T.near, T.far, s.near * s.near); data[o + 9] = 1;
    data[o + 10] = s.group ? 0 : s.s; data[o + 11] = s.group;
  });
  draw.setTies(data);
}

// ---------- what is lit: boosts per light ----------
function retarget() {
  if (!list.length) return;
  target.fill(1);
  const set = (id, v) => { const i = index.get(id); if (i !== undefined) target[i] = Math.max(target[i] === 1 ? 0 : target[i], v); };
  if (loose) {
    // Only the loose ends: every light without an open question sinks; those with one stand out.
    target.fill(0.16);
    for (const id of openLights()) { const i = index.get(id); if (i !== undefined) target[i] = 1.7; }
  }
  if (previewQ) { const i = index.get(previewQ.about); if (i !== undefined) target[i] = Math.max(target[i], 2.4); }
  if (hits) {
    target.fill(hits.length ? 0.3 : 1);
    hits.forEach((n, i) => set(n.id, i < 6 ? 3 : 2.2));
  }
  if (entry && !hits) {
    set(entry.id, 2.8);
    for (const id of entry.links.keys()) { const i = index.get(id); if (i !== undefined) target[i] = Math.max(target[i], 1.45); }
  }
  const hv = previewId && sky?.byId.get(previewId);
  if (hv) {
    const i = index.get(hv.id);
    if (i !== undefined) target[i] = Math.max(target[i], 2.4);
    for (const id of hv.links.keys()) { const j = index.get(id); if (j !== undefined) target[j] = Math.max(target[j], 1.2); }
  }
  boostMoving = true;
}

// ---------- the preview card ----------
let previewTimer = 0;
// One sentence of a fact, plain, for a card.
const said = (f) => f ? escape(firstSentence(plain(f, sky.view))) : "";
function askLines(q) {
  const raised = '<span class="last">Raised in chapter ' + q.raised + '</span><span class="who">' + said(q.by) + '</span>';
  if (q.open) return raised;
  const answer = q.answerText ? escape(q.answerText) + "." : said(q.answer);
  return '<span class="last tied">Answered in chapter ' + q.answered + '</span><span class="who">' + answer + '</span>';
}
// The card for a question: hovering or tapping a thread. at: the world point it hangs from.
function setAsk(q, by = "mouse", at = null) {
  clearTimeout(previewTimer);
  if (!q && !previewQ) return;
  if (q && (asking || busy || !sky)) return;
  if (q && previewQ === q && previewBy === by) return;
  if (q && previewId) { previewId = null; }
  previewQ = q; previewQAt = q ? at : null; previewBy = q ? by : null;
  const el = $("preview");
  el.classList.toggle("ask", !!q);
  if (!q) { el.classList.remove("on"); el.dataset.id = ""; retarget(); rebuildTies(); return; }
  const n = sky.byId.get(q.about);
  el.dataset.id = q.about; el.dataset.q = q.id;
  el.classList.toggle("touch", by === "touch");
  el.classList.toggle("tied", !q.open);
  el.innerHTML = '<span class="kind">' + (q.open ? "Still open" : "Tied off") + '</span><strong>' + escape(q.asked) + '</strong>' +
    askLines(q) + (by === "touch" ? '<span class="open">Open the card for ' + escape(n.e.name) + '</span>' : "");
  el.hidden = false;
  previewAt = now();
  placePreview();
  el.classList.add("on");
  retarget(); rebuildTies();
}
function setPreview(id, by) {
  clearTimeout(previewTimer);
  if (!id && !previewId && !previewQ) return;
  if (id && (asking || busy || !sky)) return;
  if (id === previewId && by === previewBy && !previewQ) return;
  if (previewQ) { previewQ = null; previewQAt = null; $("preview").classList.remove("ask", "tied"); }
  previewId = id; previewBy = id ? by : null;
  const el = $("preview");
  if (!id) { el.classList.remove("on"); el.dataset.id = ""; retarget(); rebuildTies(); return; }
  const n = sky.byId.get(id), e = n.e;
  el.dataset.id = id; el.dataset.q = "";
  el.classList.toggle("touch", by === "touch");
  // A light with open questions says so under its line.
  const open = (Q?.byLight.get(id) ?? []).filter((q) => q.open).slice(0, 2);
  el.innerHTML = '<span class="kind">' + escape(kind(e.type)) + '</span><strong>' + escape(e.name) + '</strong>' +
    '<span class="last">Last mentioned in chapter ' + e.lastSeen + '</span>' +
    '<span class="who">' + escape(who(sky.view, e)) + '</span>' +
    open.map((q) => '<span class="q">' + escape(q.asked) + '</span>').join("") +
    (by === "touch" ? '<span class="open">Open the full card</span>' : "");
  el.hidden = false;
  previewAt = now();
  placePreview();
  el.classList.add("on");
  retarget(); rebuildTies();
}
function schedulePreviewEnd() {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(() => setPreview(null), 140);
}
function placePreview() {
  const el = $("preview");
  if (!previewId && !previewQ) return;
  // A question card hangs from a point of its thread (previewQAt) or, when that is null, from its light as it moves.
  const root = positions.get(previewQ ? previewQ.about : previewId);
  const p = previewQ ? previewQAt ?? root : root, q = p && project(p, cam, view.w, view.h);
  if (!q || q[2] < 0.3) { el.style.visibility = "hidden"; return; }
  el.style.visibility = "";
  // It keeps clear of the rest of its thread: on the side away from the light (hung from the thread) or away
  // from the frayed end (hung from the light).
  let left = false, above = false;
  if (previewQ && root) {
    const other = previewQAt ? root : previewQ.open ? tipOf(previewQ, root, sky.view.pos) : null;
    const o = other && project(other, cam, view.w, view.h);
    if (o) { left = o[0] > q[0]; above = o[1] > q[1]; }
  }
  const w = el.offsetWidth, h = el.offsetHeight, gap = 22;
  let x, y;
  if (view.phone) {
    x = clamp(q[0] - w / 2, 12, view.w - w - 12);
    const fitsBelow = q[1] + gap + h < view.h - 90, fitsAbove = q[1] - gap - h > 70;
    y = (above ? !fitsAbove : fitsBelow) ? q[1] + gap : q[1] - gap - h;
    y = clamp(y, 70, view.h - h - 84);
  } else {
    const fitsRight = q[0] + gap + w < view.w - 70, fitsLeft = q[0] - gap - w > 20;
    x = (left ? !fitsLeft : fitsRight) ? q[0] + gap : q[0] - gap - w;
    y = clamp(q[1] - h * 0.42, 80, view.h - h - 96);
  }
  el.style.transform = `translate3d(${Math.round(x)}px,${Math.round(y)}px,0)`;
}

// ---------- reading ----------
function read() {
  const n = entry;
  card.hidden = !n || asking || !!hits;
  if (card.hidden) { $("read").replaceChildren(); return; }
  const { e } = n;
  const alias = e.aliases.length ? '<p class="alias">' + (e.nameSince && e.aliases.length === 1 ? "First known as " : "Also known as ") + e.aliases.map((a) => escape(a.name)).join(", ") + "</p>" : "";
  const title = "<h1>" + escape(e.name) + "</h1>" + alias +
    '<div class="dates"><span>First in chapter <em>' + e.intro + '</em></span><span>Last in chapter <em>' + e.lastSeen + "</em></span></div>";
  const heading = mode === "facts" ? "" : "<h2>" + (mode === "ties" ? "Connections" : "Story so far") + "</h2>";
  // Its questions: open ones first, each with the chapter that raised or answered it.
  const qs = [...(Q?.byLight.get(n.id) ?? [])].sort((a, b) => b.open - a.open || b.raised - a.raised);
  const asksHtml = mode !== "facts" || !qs.length ? "" : '<div class="asks">' + qs.map((q) =>
    '<section class="' + (q.open ? "open" : "tied") + '"><h3>' + (q.open ? "Still open, raised in chapter " + q.raised : "Answered in chapter " + q.answered) +
    '</h3><p>' + escape(q.asked) + (q.open ? "" : " " + (q.answerText ? escape(q.answerText) + "." : said(q.answer))) + '</p></section>').join("") + "</div>";
  $("read").dataset.mode = mode;
  $("read").innerHTML = title + asksHtml + heading + reading(sky, n, mode, via);
  $("read").scrollTop = 0;
  $("story").textContent = mode === "story" ? "Latest facts" : "Story so far";
  $("ties").hidden = !n.links.size;
  $("ties").textContent = mode === "ties" ? "Latest facts" : n.links.size + (n.links.size === 1 ? " tie" : " ties");
}
function compose() {
  if (loose && (asking || hits || entry)) loose = false;
  document.body.classList.toggle("selected", !!entry && !hits && !asking);
  document.body.classList.toggle("finding", !!hits);
  document.body.classList.toggle("asking", asking);
  document.body.classList.toggle("loose", loose);
  $("ask").hidden = !asking;
  $("cancel").hidden = !sky;
  $("chapter").hidden = asking;
  $("lookup").hidden = asking || loose;
  $("depth").hidden = asking || !sky || loose;
  $("results").hidden = $("dismiss").hidden = !hits;
  $("gap").hidden = asking || !sky?.gap;
  $("loose-toggle").hidden = asking || !sky || !!hits || !!entry;
  $("loose").hidden = !loose;
  $("loose-toggle").setAttribute("aria-pressed", String(loose));
  if (sky) {
    $("chapter").querySelector("strong").textContent = sky.view.pos;
    const open = Q?.open.length ?? 0;
    $("guide").textContent = sky.list.length + " lights; older mentions lie deeper. " +
      (open ? "A loose thread is a question the book has not answered yet." : "No question is open at this chapter.");
    $("gap").textContent = (sky.latest < sky.view.pos ? "Wiki through " + sky.latest + ". " : "") + sky.gap + " not written yet";
    $("loose-toggle").querySelector("span").textContent = loose ? "Show every light" : open + (open === 1 ? " loose end" : " loose ends");
    if (loose) listLoose();
    ticks();
  }
  read();
  retarget(); rebuildTies();
}
// The loose-ends view's list: every open question, newest first.
function listLoose() {
  const through = sky.latest ?? sky.view.pos;
  $("loose-head").textContent = Q.open.length ? "Still open at chapter " + through : "Nothing open at chapter " + through;
  $("loose-list").innerHTML = Q.open.map((q) => {
    const name = sky.byId.get(q.about)?.e.name ?? "";
    const own = name && !q.asked.toLowerCase().includes(name.toLowerCase());
    return '<button data-q="' + escape(q.id) + '" data-about="' + escape(q.about) + '" data-raised="' + q.raised + '" data-rule="' + q.rule + '"><em>Ch. ' + q.raised + '</em><strong>' + escape(q.asked) + '</strong>' +
      (own ? '<small>' + escape(name) + '</small>' : "") + '</button>';
  }).join("");
}
function setLoose(on) {
  if (!sky || asking || busy) return;
  if (on) { leaveSearch(); if (entry) { entry = null; history.replaceState(null, "", href.recap()); } }
  setPreview(null); setAsk(null);
  loose = on;
  compose();
  if (on) $("loose-list").scrollTop = 0;
}
// Choosing a question: the camera finds its light, and its card shows where the thread hangs.
function focusAsk(q) {
  if (!q || !sky) return;
  const n = sky.byId.get(q.about), p = W.lights.get(q.about)?.p;
  if (!n || !p) return;
  frameEntry(n, { force: !inBox(p, openBox()) });
  setAsk(q, "pinned", null);
}

// ---------- the camera's goals ----------
// The open part of the screen, beside the card or the results.
function openBox() {
  const { w, h, phone } = view;
  const header = $("title").getBoundingClientRect().bottom - main.getBoundingClientRect().top;
  if (phone) {
    const top = Math.max(header + 24, h * 0.12);
    const bottom = (!card.hidden ? card.getBoundingClientRect().top : loose ? $("loose").getBoundingClientRect().top : hits ? $("lookup").getBoundingClientRect().top : h * 0.82) - main.getBoundingClientRect().top - 30;
    return [36, top, w - 50, Math.max(top + 80, bottom)];
  }
  const left = (loose ? $("loose").getBoundingClientRect().right - main.getBoundingClientRect().left : !card.hidden || hits ? $("lookup").getBoundingClientRect().right - main.getBoundingClientRect().left : 0) + 70;
  return [Math.max(left, w * 0.08), h * 0.2, w - 110, h * 0.8];
}
const comfort = () => (view.phone ? 1.45 : 1.75);
function inBox(p, box) {
  const q = project(p, cam, view.w, view.h);
  return q && q[2] > 1.05 && q[2] < 3.4 && q[0] > box[0] && q[0] < box[2] && q[1] > box[1] && q[1] < box[3];
}
function frameEntry(n, { along = null, force = false } = {}) {
  const p = W.lights.get(n.id)?.p;
  if (!p) return;
  const box = openBox(), cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2;
  if (!force && inBox(p, box)) return; // Already in clear view: nothing moves.
  const goal = cam.poseFor(p, cx, cy, comfort());
  if (along && !reduced()) {
    const from = cam.pose(), pts = along;
    const T = clamp(0.8 + 0.18 * pts.length / 20, 0.9, 1.5);
    cam.fly((u) => {
      const e = ease(u), i = e * (pts.length - 1), k = Math.floor(i), t = i - k;
      const a = pts[k], b = pts[Math.min(pts.length - 1, k + 1)];
      const at = cam.poseFor([mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)], cx, cy, comfort());
      const blend = ease(Math.min(1, u * 2.4));
      return { x: mix(from.x, at.x, blend), y: mix(from.y, at.y, blend), z: mix(from.z, at.z, blend) - 0.3 * Math.sin(Math.PI * u) };
    }, T);
    return;
  }
  cam.flyTo(goal);
}
function frameHits() {
  if (!hits?.length) return;
  const pts = hits.slice(0, view.phone ? 3 : 5).map((n) => W.lights.get(n.id)?.p).filter(Boolean);
  const box = openBox();
  cam.follow(cam.frame(pts, [box[0] + 30, box[1] + 30, box[2] - 30, box[3] - 30], comfort()));
}

// ---------- choosing, searching ----------
function pickLight(n, how) {
  if (busy || !sky) return;
  if (how === "tap") {
    if (previewId === n.id) return choose(n);
    return setPreview(n.id, "touch");
  }
  choose(n);
}
function choose(n, { along = null, instant = false } = {}) {
  if (busy || !sky) return;
  const previous = entry;
  via = n && n !== previous && previous && n.links.has(previous.id) && !hits ? previous : null;
  entry = n; mode = "facts"; featured = null;
  notice();
  const searching = !!hits;
  leaveSearch();
  setPreview(null);
  history.replaceState(null, "", entry ? href.entity(entry.id) : href.recap());
  compose();
  reveal = 0; revealFrom = now();
  if (n) {
    if (instant) { const box = openBox(); cam.set(cam.poseFor(W.lights.get(n.id).p, (box[0] + box[2]) / 2, (box[1] + box[3]) / 2, comfort())); }
    else frameEntry(n, { along, force: searching });
  }
}
function leaveSearch() {
  hits = null; results = []; matchIds = new Set(); input.value = ""; input.blur();
  $("results").replaceChildren();
  resizeViewport();
}
function displayResults() {
  const text = input.value.trim();
  results = search(sky.index, text);
  hits = text ? results.flatMap((r) => r.pages) : [];
  matchIds = new Set(hits.map((n) => n.id));
  $("results").innerHTML = results.slice(0, 60).map(({ name, pages }) =>
    "<section>" + (pages.length > 1 ? "<p>" + escape(name) + " appears on " + pages.length + " pages</p>" : "") +
    pages.map(({ e, id }) => '<button data-id="' + escape(id) + '"><em>Ch. ' + e.lastSeen + "</em><strong>" + escape(e.name) + "</strong>" +
      (e.name !== name ? "<small>" + escape(name) + "</small>" : pages.length > 1 ? "<small>" + escape(e.type) + ", first in chapter " + e.intro + "</small>" : "") + "</button>").join("") + "</section>"
  ).join("") || "<p>No match through chapter " + sky.view.pos + ".</p>";
  $("results").scrollTop = 0;
}
function lookup() {
  if (busy || !sky || asking) return;
  notice(); setPreview(null);
  displayResults(); compose();
  frameHits();
}
function dismiss() { leaveSearch(); compose(); }
function ask(on) {
  notice(); leaveSearch(); setPreview(null);
  asking = on; $("num").value = sky?.view.pos ?? "";
  if (on) { cam.set(cam.start); rims = rimSources(); }
  compose();
  if (draw && on && !sky) draw.setGlow(bakeGlow(rims.map((r) => ({ p: r.p, r: 0.42, strength: 0.32 * r.level, warm: r.warm })), { xmax: 2.2, ymax: 1.6, zmin: 2.05, zmax: 4.6 }), false);
  if (on && sky) { $("num").focus({ preventScroll: true }); $("num").select(); }
}
function showMode(to) {
  if (!entry || busy) return;
  mode = mode === to ? "facts" : to;
  featured = null;
  read(); rebuildTies();
}
// Reading a tie in the list lights its far end in place; the camera does not move.
function feature(button) {
  if (mode !== "ties" || busy || hits || asking || !button || !entry) return;
  const next = sky.byId.get(button.dataset.to);
  if (!next || next === featured || !entry.links.has(next.id)) return;
  featured = next; rebuildTies(); retarget();
  const i = index.get(next.id); if (i !== undefined) target[i] = Math.max(target[i], 2.3);
}
function follow(id) {
  const n = sky?.byId.get(id);
  if (!n) return;
  const from = entry && W.lights.get(entry.id)?.p, to = W.lights.get(n.id)?.p;
  const tie = entry?.links.get(n.id)?.at(-1);
  const along = from && to && tie ? curve(from, to, tie.id + "|" + n.id, 40) : null;
  choose(n, { along });
}
function route() {
  if (!sky || busy) return;
  const r = parseRoute(location.hash);
  if (r.name === "entity") {
    const n = sky.byId.get(r.id);
    if (n) choose(n, { instant: true });
    else { choose(null); notice("No entry for that name at this chapter."); }
  } else choose(null);
}

// ---------- chapter changes ----------
function clearView() {
  // A rewind removes every word and hit target of the later chapter before anything is drawn.
  main.style.visibility = "hidden";
  for (const id of ["read", "results", "guide", "gap", "ties", "flat", "loose-list"]) $(id).replaceChildren();
  $("chapter").querySelector("strong").textContent = "";
  labels.clear(); asks.clear();
  setPreview(null);
  Q = null; threadData = new Float32Array(0); qPoints = [];
  if (draw) draw.setThreads(threadData);
  history.replaceState(null, "", href.recap());
}
async function load(n, save) {
  if (busy) return;
  busy = true;
  // A question card that is showing stays through the change: its thread may be tied off on the way.
  notice(); leaveSearch(); if (!previewQ) setPreview(null);
  $("num").blur();
  const rewind = sky && n < sky.view.pos;
  const selected = entry?.id, last = via?.id;
  const old = sky ? new Map(positions) : null;
  if (rewind) { clearView(); entry = via = null; }
  if (save) position.set(series, n);
  if (rewind) { wiki = new Wiki("../../data"); await wiki.open(series); }
  const oldQ = rewind ? null : Q;
  sky = memory(await wiki.at(n), book);
  Q = asked(sky.view);
  W = world(sky);
  glowBounds = glowBounds ? {
    xmax: Math.max(glowBounds.xmax, W.bounds.xmax), ymax: Math.max(glowBounds.ymax, W.bounds.ymax),
    zmin: Math.min(glowBounds.zmin, W.bounds.zmin), zmax: Math.max(glowBounds.zmax, W.bounds.zmax),
  } : { ...W.bounds };
  entry = sky.byId.get(selected) ?? null;
  via = entry?.links.has(last) ? sky.byId.get(last) : null;
  if (!entry || (mode === "ties" && !entry.links.size)) mode = "facts";
  asking = false; rims = null;
  busy = false;
  // A first visit fades every light in; a change of chapter moves the survivors.
  installWorld(old ?? new Map(), rewind, oldQ);
  if (!old) route();
  else history.replaceState(null, "", entry ? href.entity(entry.id) : href.recap());
  compose();
  main.style.visibility = "";
}

// ---------- the depth gauge ----------
let tickFor = "";
function depthOf(chapter) { const k = sky.ages.get(chapter); return k === undefined ? null : 2.05 + 1.08 * Math.log1p(k / 3.4); }
function chapterAt(z) {
  const k = Math.max(0, Math.round(3.4 * (Math.exp((z - 2.05) / 1.08) - 1)));
  const chapters = sky.view.chapters;
  return chapters[Math.max(0, chapters.length - 1 - k)]?.chapter ?? chapters[0]?.chapter;
}
function railSpan() { return [NEAR, Math.max(NEAR + 0.5, W.bounds.zmax)]; }
function ticks() {
  if (!sky || !W) return;
  const key = sky.view.pos + ":" + view.h;
  if (key === tickFor) return;
  tickFor = key;
  const rail = $("rail"), H = rail.offsetHeight || 300, [z0, z1] = railSpan();
  // The mark reads "Now" at the top, so the ticks start below it.
  const want = [500, 400, 300, 250, 200, 150, 100, 50, 1].filter((c) => c < sky.view.pos - 8);
  let lastY = 14, html = "";
  for (const c of want) {
    const written = sky.view.chapters.find((ch) => ch.chapter >= c)?.chapter;
    const z = written && depthOf(written);
    if (!z) continue;
    const y = (z - z0) / (z1 - z0) * H;
    if (y - lastY < 26 || y > H + 1) continue;
    lastY = y;
    html += '<span style="top:' + y.toFixed(1) + 'px">' + c + "</span>";
  }
  $("ticks").innerHTML = html;
}
let shownChapter = null;
function gauge() {
  if (!sky || !W) return;
  const [z0, z1] = railSpan(), H = $("rail").offsetHeight || 300;
  const focus = cam.z + 2.05;
  const y = clamp((focus - z0) / (z1 - z0)) * H;
  $("mark").style.transform = `translate3d(0,${y.toFixed(1)}px,0)`;
  const c = cam.z < 0.25 ? null : chapterAt(focus);
  if (c !== shownChapter) {
    shownChapter = c;
    $("when").textContent = c === null ? "Now" : "Around chapter " + c;
  }
  const away = !cam.atStart() && Math.hypot(cam.x - cam.start.x, cam.y - cam.start.y, cam.z - cam.start.z) > 0.12;
  if ($("now").hidden === away) $("now").hidden = !away;
}

// ---------- the frame loop ----------
let last = now(), raf = 0, frameCount = 0;
const shownQ = new Float32Array(20);
function tick() {
  raf = requestAnimationFrame(tick);
  const t = now(), dt = Math.min(0.05, (t - last) / 1000);
  last = t;
  if (!sky && !asking) return;
  const moving = cam.step(dt);
  // Chapter change: lights sink or rise to their new depth, new ones fade in, gone ones fade out.
  if (morph) {
    morph.t = Math.min(1, morph.t + dt / morph.seconds);
    const e = ease(morph.t);
    for (const r of list) {
      for (let k = 0; k < 3; k++) r.p[k] = mix(r.p0[k], r.p1[k], e);
      r.appear = mix(r.a0, r.a1, ease(clamp((morph.t - (r.a1 ? 0.25 : 0)) / 0.75)));
    }
    for (const L of labelLights) L.appear = list[index.get(L.id)]?.appear ?? 1;
    if (draw) { draw.moveLights(buildLights(list)); draw.setGlowMix(e); }
    // Threads hang from their lights, so they travel with them; an answered one draws back and is tied.
    rebuildThreads(morph.t);
    if (pendingAsk && morph.t > 0.62) flushAsk();
    flatDirty = true;
    if (morph.t >= 1) { morph = null; settle(); }
  }
  // The loose-ends view comes up and goes away over about a third of a second.
  const want = loose ? 1 : 0;
  if (looseMix !== want) {
    looseMix = reduced() || still ? want : clamp(looseMix + Math.sign(want - looseMix) * dt / 0.32);
    flatDirty = true;
  }
  // Boosts ease towards their targets in about 100 ms.
  if (boostMoving && list.length) {
    let calm = true;
    const k = reduced() ? 1 : 1 - Math.exp(-dt / 0.07);
    for (let i = 0; i < boost.length; i++) {
      const d = target[i] - boost[i];
      if (Math.abs(d) > 0.002) { boost[i] += d * k; calm = false; } else boost[i] = target[i];
    }
    if (draw) draw.setBoost(boost);
    boostMoving = !calm;
    flatDirty = true;
  }
  if (reveal < 1) { reveal = reduced() ? 1 : clamp((t - revealFrom) / 900); flatDirty = true; }
  if (moving) flatDirty = true;
  placeNames(dt);
  placePreview();
  gauge();
  if (draw) {
    try {
      const lm = ease(looseMix);
      // The threads whose questions are written at their ends, with the opacity of the writing.
      shownQ.fill(-1);
      let n = 0;
      for (const L of asks.pool.values()) {
        if (!L.shown || n >= 10 || !qIndex.has(L.id)) continue;
        shownQ[n * 2] = qIndex.get(L.id); shownQ[n * 2 + 1] = L.alpha; n++;
      }
      const m = draw.draw({
        cam, w: view.w, h: view.h, time: still || reduced() ? 0 : t / 1000, twinkle: reduced() ? 0 : theme.scene.lights.twinkle, reveal, depthEnd: (W?.bounds.zmax ?? 4.6) + 1.2,
        fogDim: lm, looseLevel: 1 + 0.8 * lm, knotLevel: 1 - lm, lineLevel: 1 - 0.8 * lm, hotQ: previewQ ? qIndex.get(previewQ.id) ?? -1 : -1, shownQ,
      });
      if (timing) samples.push({ ...m, moving, dt: dt * 1000 });
    } catch (e) { fail(e); }
  } else if (flatDirty) { flat(); flatDirty = false; }
}
function obstacles() {
  const ox = main.getBoundingClientRect().left, oy = main.getBoundingClientRect().top, out = [];
  const add = (el, pad = 0) => {
    if (!el || el.hidden || !el.offsetWidth) return;
    const r = el.getBoundingClientRect();
    out.push([r.x - ox - pad, r.y - oy - pad, r.width + 2 * pad, r.height + 2 * pad]);
  };
  add($("title"), 6); add($("chapter"), 4); add($("gap"), 4); add($("lookup")); add($("now"), 4); add($("depth"), 4); add($("when"), 4);
  add($("loose-toggle"), 4); add($("loose"), 8);
  if (!card.hidden) add(card, 8);
  if ((previewId || previewQ) && $("preview").style.visibility !== "hidden") add($("preview"), 6);
  if (asking) add($("ask"), 10);
  return out;
}
function placeNames(dt) {
  if (!sky || asking) {
    for (const layer of [labels, asks]) layer.update({ lights: [], forced: new Map(), skip: new Set(), obstacles: [], w: view.w, h: view.h, dt, limit: 0, project: () => null });
    return;
  }
  const forced = new Map();
  if (hits) hits.slice(0, 8).forEach((n, i) => {
    const spelling = results.find((r) => r.pages.includes(n))?.name;
    forced.set(n.id, { bonus: 40 - i, caption: spelling && spelling !== n.e.name ? spelling : "Last in " + n.e.lastSeen, big: i === 0 });
  });
  if (entry && !hits) {
    forced.set(entry.id, { bonus: 60, caption: "Last mentioned in " + entry.e.lastSeen, big: true });
    related(sky, entry).slice(0, view.phone ? 4 : 8).forEach(({ n, f }, i) => forced.set(n.id, { bonus: 8 - i * 0.5, caption: "Linked in " + f.chapter }));
    if (via) forced.set(via.id, { bonus: 20, caption: "Linked in " + (entry.links.get(via.id)?.at(-1)?.chapter ?? via.e.lastSeen) });
    if (featured) forced.set(featured.id, { bonus: 30, caption: "Linked in " + entry.links.get(featured.id)?.at(-1)?.chapter });
  }
  const skip = new Set(previewId ? [previewId] : []);
  const blocks = obstacles(), proj = (p) => project(p, cam, view.w, view.h), instant = still || reduced();
  const lit = loose ? openLights() : null;
  // The few questions written at their frayed ends are placed first: they carry the idea at a glance.
  const said = placeAsks(dt, blocks, proj, instant);
  labels.update({
    lights: lit ? labelLights.filter((L) => lit.has(L.id)) : labelLights, forced, skip, obstacles: [...blocks, ...said], w: view.w, h: view.h, dt,
    limit: view.phone ? (loose ? 6 : 12) : (loose ? 16 : 30), project: proj, instant,
    hot: featured?.id ?? null,
  });
}
// Open questions written at their frayed ends: a few of the nearest at rest, more in the loose-ends view. Names
// make room for them; the one being read in a card is left out.
function placeAsks(dt, blocks, proj, instant) {
  const lights = [];
  if (Q && !hits && !entry) {
    for (const q of Q.open) {
      const i = index.get(q.about);
      if (i === undefined || list[i].gone || (previewQ && previewQ.id === q.id)) continue;
      const r = list[i], fresh = Math.max(0, 1 - (sky.view.pos - q.raised) / 60);
      lights.push({
        id: q.id, p: tipOf(q, r.p, sky.view.pos), imp: 0.45 + 0.35 * r.L.imp + 0.3 * fresh,
        reach: loose ? 7 : 1.55 + 1.9 * r.L.imp + 1.1 * fresh, name: q.asked, caption: "Raised in chapter " + q.raised, appear: r.appear,
      });
    }
  }
  return asks.update({
    lights, forced: new Map(), skip: new Set(), obstacles: blocks, w: view.w, h: view.h, dt,
    limit: view.phone ? (loose ? 5 : 2) : (loose ? 10 : 4), project: proj, instant,
  });
}

// ---------- without WebGL ----------
function flat() {
  if (!sky && !asking) return;
  const { w, h } = view, xy = (p) => project(p, cam, w, h);
  const T = theme.chrome;
  let svg = "";
  for (const s of tiesNow.samples) {
    if (s.s > reveal) continue;
    const q = xy(s.p);
    if (q) svg += '<circle cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="1.1" fill="' + T.sun + '" opacity=".7"/>';
  }
  for (const r of list) {
    const q = xy(r.p);
    if (!q || q[2] < 0.3 || q[0] < -10 || q[0] > w + 10 || q[1] < -10 || q[1] > h + 10) continue;
    const i = index.get(r.id), b = boost[i] ?? 1;
    svg += '<circle cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="' + clamp(r.a.size * h * cam.f / q[2] * 1.6 * Math.sqrt(b), 1, 9).toFixed(1) +
      '" fill="' + (r.a.warm > 0.5 ? T.sun : T.silver) + '" opacity="' + clamp(r.a.power * 0.5 * b * r.appear / Math.sqrt(q[2] / 2)).toFixed(2) + '"/>';
  }
  $("flat").innerHTML = svg;
}
function fail(reason) {
  draw = null;
  $("air").hidden = true;
  $("flat").removeAttribute("hidden");
  document.documentElement.dataset.flat = "1";
  console.warn("Volume unavailable", String(reason));
  flatDirty = true;
}

// ---------- input ----------
let drag = null;
const pointers = new Map();
function nearest(x, y, radius, byName = true) {
  // A name under the pointer counts as its light.
  const named = byName ? labels.at(x, y, previewId) : null;
  if (named && index.has(named)) {
    const row = list[index.get(named)];
    if (row && !row.gone && !(hits?.length && !matchIds.has(row.id))) return row;
  }
  let best = null, r = radius;
  const lit = loose ? openLights() : null;
  for (const row of list) {
    if (row.gone || row.appear < 0.5) continue;
    if (hits && hits.length && !matchIds.has(row.id)) continue;
    if (lit && !lit.has(row.id)) continue;
    const q = project(row.p, cam, view.w, view.h);
    if (!q || q[2] < 0.3 || q[2] > 9) continue;
    const d = Math.hypot(q[0] - x, q[1] - y);
    if (d < r) { r = d; best = row; }
  }
  return best;
}
// The thread under the pointer: a question written at a frayed end, else the nearest point of a drawn thread
// (not too close to its light, which answers for itself there). Knots count only while they are shown.
function askAt(x, y, radius) {
  if (!Q || hits || asking || entry) return null;
  const written = asks.at(x, y);
  if (written && qIndex.has(written)) { const q = Q.list[qIndex.get(written)]; return { q, p: tipOf(q, positions.get(q.about), sky.view.pos) }; }
  let best = null, r = radius;
  Q.list.forEach((q, qi) => {
    if (loose && !q.open) return;
    const root = positions.get(q.about), c = root && project(root, cam, view.w, view.h);
    if (!c || c[2] < 0.3) return;
    for (const p of qPoints[qi] ?? []) {
      const s = project(p, cam, view.w, view.h);
      if (!s || Math.hypot(s[0] - c[0], s[1] - c[1]) < 9) continue;
      const d = Math.hypot(s[0] - x, s[1] - y);
      if (d < r) { r = d; best = { q, p }; }
    }
  });
  return best;
}
function local(e) { const r = main.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
function grabDepth(x, y) { const row = nearest(x, y, 120, false); return row ? clamp(row.p[2] - cam.z, 1.2, 4.5) : 2.6; }
function onScene(e) { return !e.target.closest("button:not(.name):not(.ask),input,article,aside,form,section,#preview,#depth"); }
function bind() {
  $("chapter").onclick = () => ask(true);
  $("cancel").onclick = () => ask(false);
  $("num").max = book.last_chapter;
  for (const [id, by] of [["minus", -1], ["plus", 1]]) $(id).onclick = () => {
    $("num").value = clamp(Number($("num").value) + by, 1, book.last_chapter);
  };
  $("ask").onsubmit = (e) => {
    e.preventDefault();
    const n = $("num").valueAsNumber;
    if (Number.isInteger(n) && n >= 1 && n <= book.last_chapter) load(n, true).catch(problem);
  };
  $("story").onclick = () => showMode("story");
  $("ties").onclick = () => showMode("ties");
  $("close").onclick = () => choose(null);
  $("now").onclick = backToNow;
  $("preview").onclick = () => { const n = sky?.byId.get(previewId ?? previewQ?.about); if (n) choose(n); };
  $("loose-toggle").onclick = () => setLoose(!loose);
  $("loose-list").onclick = (e) => {
    const b = e.target.closest("button[data-q]");
    if (b && qIndex.has(b.dataset.q)) focusAsk(Q.list[qIndex.get(b.dataset.q)]);
  };
  $("read").onfocusin = (e) => feature(e.target.closest(".tie"));
  $("read").onpointerover = (e) => { if (e.pointerType === "mouse") feature(e.target.closest(".tie")); };
  $("read").onclick = (e) => {
    const button = e.target.closest("button[data-to]");
    if (button) follow(button.dataset.to);
  };
  $("bar").onclick = (e) => { if (!e.target.closest("button")) input.focus({ preventScroll: true }); };
  input.onfocus = () => { if (!hits) lookup(); };
  input.oninput = () => lookup();
  input.onkeydown = (e) => {
    if (e.isComposing) return;
    if (e.key === "Enter" && results[0]?.pages.length === 1) choose(results[0].pages[0]);
    else if (e.key === "ArrowDown" || e.key === "Enter") $("results").querySelector("button")?.focus();
  };
  $("results").onclick = (e) => {
    const button = e.target.closest("button[data-id]");
    if (button) choose(sky.byId.get(button.dataset.id));
  };
  $("results").onkeydown = (e) => {
    if (!["ArrowDown", "ArrowUp"].includes(e.key)) return;
    e.preventDefault();
    const items = [...$("results").querySelectorAll("button")];
    const i = items.indexOf(e.target) + (e.key === "ArrowDown" ? 1 : -1);
    if (i < 0) input.focus(); else items[i]?.focus();
  };
  $("dismiss").onclick = dismiss;
  main.onpointerdown = (e) => {
    if (busy || !sky || asking || !onScene(e)) return;
    const [x, y] = local(e);
    pointers.set(e.pointerId, { x, y });
    main.setPointerCapture(e.pointerId);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      drag = { pinch: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, moved: true, depth: grabDepth((a.x + b.x) / 2, (a.y + b.y) / 2) };
      return;
    }
    if (pointers.size > 2) return;
    drag = { x, y, sx: x, sy: y, moved: false, type: e.pointerType, depth: grabDepth(x, y), t: now() };
    if (cam.mode !== "free" || Math.hypot(cam.vx, cam.vy, cam.vz) > 0.05) { cam.stop(); drag.caught = true; }
  };
  main.onpointermove = (e) => {
    const [x, y] = local(e);
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x, y });
    if (!drag) {
      // Hover: the nearest light within about 24 px brightens and shows its preview.
      if (e.pointerType !== "mouse" || busy || !sky || asking) return;
      if (!onScene(e)) return;
      const row = nearest(x, y, 24);
      if (row) { setPreview(row.id, "mouse"); return; }
      const hit = previewBy === "pinned" ? null : askAt(x, y, 16);
      if (hit) setAsk(hit.q, "mouse", hit.p);
      else if (previewBy === "mouse") schedulePreviewEnd();
      return;
    }
    if (drag.pinch !== undefined && pointers.size >= 2) {
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      cam.pan(mx - drag.mx, my - drag.my, drag.depth, e.timeStamp);
      cam.dolly(Math.log(dist / drag.pinch) * 1.7, e.timeStamp);
      Object.assign(drag, { pinch: dist, mx, my });
      return;
    }
    if (drag.pinch !== undefined) return;
    const dx = x - drag.x, dy = y - drag.y;
    if (!drag.moved && Math.hypot(x - drag.sx, y - drag.sy) < 6) return;
    if (!drag.moved) { drag.moved = true; if (previewBy === "mouse") setPreview(null); }
    cam.pan(dx, dy, drag.depth, e.timeStamp);
    drag.x = x; drag.y = y;
  };
  const end = (e) => {
    pointers.delete(e.pointerId);
    if (!drag) return;
    if (drag.pinch !== undefined) {
      if (pointers.size === 1) { const [a] = [...pointers.values()]; drag = { x: a.x, y: a.y, sx: a.x, sy: a.y, moved: true, depth: drag.depth }; }
      else if (!pointers.size) { cam.release(e.timeStamp); drag = null; }
      return;
    }
    if (pointers.size) return;
    const d = drag;
    drag = null;
    if (d.moved) { cam.release(e.timeStamp); return; }
    if (e.type === "pointercancel" || d.caught) return;
    const [x, y] = local(e);
    if (previewId && previewBy === "touch" && d.type !== "mouse") {
      // A second tap on the light that is showing its preview opens the full card.
      const q = positions.get(previewId) && project(positions.get(previewId), cam, view.w, view.h);
      if (q && Math.hypot(q[0] - x, q[1] - y) < 44) return choose(sky.byId.get(previewId));
    }
    const hit = askAt(x, y, d.type === "mouse" ? 16 : 26);
    // A second tap on the thread whose question is showing opens its light's card.
    if (previewQ && hit?.q === previewQ && d.type !== "mouse") return choose(sky.byId.get(previewQ.about));
    const row = nearest(x, y, d.type === "mouse" ? 24 : 30);
    if (row) return pickLight(row.L.n, d.type === "mouse" ? "click" : "tap");
    if (hit) return d.type === "mouse" ? choose(sky.byId.get(hit.q.about)) : setAsk(hit.q, "touch", hit.p);
    if ((previewId || previewQ) && previewBy !== "mouse") return setPreview(null);
    if (hits) return dismiss();
  };
  main.onpointerup = end;
  main.onpointercancel = end;
  main.onpointerleave = (e) => { if (e.pointerType === "mouse" && previewBy === "mouse" && !drag) schedulePreviewEnd(); };
  main.addEventListener("wheel", (e) => {
    if (!sky || asking || busy) return;
    if (e.target.closest("article,#results,form")) return;
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    if (e.ctrlKey) cam.push(clamp(-e.deltaY * unit * 0.011, -0.6, 0.6));
    else {
      cam.push(clamp(e.deltaY * unit * 0.0021, -0.7, 0.7));
      if (Math.abs(e.deltaX) > 0) cam.nudge(e.deltaX * unit * 0.0016 * (cam.z + 2.6) / 2.6, 0);
    }
    if (previewBy === "mouse") setPreview(null);
  }, { passive: false });
  addEventListener("resize", resize);
  window.visualViewport?.addEventListener("resize", resize);
  window.visualViewport?.addEventListener("scroll", resize);
  addEventListener("hashchange", route);
  const keyDir = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down", a: "left", d: "right", w: "up", s: "down", A: "left", D: "right", W: "up", S: "down" };
  addEventListener("keydown", (e) => {
    if (!sky || busy) return;
    if (e.key === "Escape") {
      if (asking) ask(false);
      else if (hits) dismiss();
      else if (previewId || previewQ) setPreview(null);
      else if (entry) choose(null);
      else if (loose) setLoose(false);
      else notice();
      return;
    }
    const typing = e.target.closest?.("input,textarea,#read,#results,form") || e.ctrlKey || e.metaKey || e.altKey;
    if (e.key === "/" && !asking && e.target !== input && !e.ctrlKey && !e.metaKey) { e.preventDefault(); input.focus({ preventScroll: true }); return; }
    if (typing || asking) return;
    if (keyDir[e.key]) { e.preventDefault(); cam.held.add(keyDir[e.key]); if (cam.mode !== "free") cam.stop(); return; }
    const depthKeys = { PageDown: 0.9, PageUp: -0.9, "+": 0.6, "=": 0.6, "-": -0.6, "_": -0.6 };
    if (depthKeys[e.key] !== undefined) { e.preventDefault(); cam.push(depthKeys[e.key]); return; }
    if (e.key === "Home") { e.preventDefault(); backToNow(); }
  });
  addEventListener("keyup", (e) => { if (keyDir[e.key]) cam.held.delete(keyDir[e.key]); });
  addEventListener("blur", () => cam.held.clear());
  for (const name of ["pointerdown", "keydown", "input", "wheel"]) addEventListener(name, () => demo++, true);
}
function backToNow() { setPreview(null); cam.flyTo(cam.start); }

function resizeViewport() {
  const v = window.visualViewport;
  if (v && v.scale === 1) {
    main.style.top = v.offsetTop + "px";
    main.style.height = v.height + "px";
    $("results").style.maxHeight = (v.height * (innerWidth < 760 ? (v.height < 590 ? 0.45 : 0.385) : 0.63)) + "px";
  }
}
function measure() {
  const w = main.clientWidth, h = main.clientHeight, phone = w < 760;
  const crossed = phone !== view.phone;
  view = { w, h, phone };
  if (crossed) labels.clear();
  if (W) cam.setWorld(W.bounds, w, h, phone); else cam.setWorld({ zmax: 4.6 }, w, h, phone);
  tickFor = "";
}
function resize() {
  resizeViewport();
  const w = main.clientWidth, h = main.clientHeight;
  if (w === view.w && h === view.h) return;
  measure();
  if (sky) ticks();
}

// ---------- frames and plays ----------
let demo = 0;
function example() {
  // Earliest renamed character. Both the query and the destination come from the view.
  return [...sky.byId.values()].find((n) => n.e.type === "character" && n.e.nameSince && n.e.aliases.length) ?? sky.first;
}
// A light in clear view of the start pose, to point at: the most important one inside the box.
function inView(box, not = new Set()) {
  let best = null;
  for (const r of list) {
    if (not.has(r.id)) continue;
    const q = project(r.p, cam, view.w, view.h);
    if (!q || q[0] < box[0] || q[0] > box[2] || q[1] < box[1] || q[1] > box[3]) continue;
    if (!best || r.L.imp > best.L.imp) best = r;
  }
  return best;
}
// The question the tie play and frame 4 show: the first one the book answered by naming someone. From the view.
const exampleOf = (questions) => questions?.answered.filter((q) => q.rule === "who").sort((a, b) => a.answered - b.answered || a.raised - b.raised)[0] ?? null;
// An open question whose frayed end is in clear view: the most important light's, the newest first on a tie.
function askInView(box) {
  let best = null, score = -1;
  for (const q of Q?.open ?? []) {
    const i = index.get(q.about);
    if (i === undefined) continue;
    const tip = tipOf(q, list[i].p, sky.view.pos), a = project(tip, cam, view.w, view.h), b = project(list[i].p, cam, view.w, view.h);
    if (!a || !b || [a, b].some((s) => s[0] < box[0] || s[0] > box[2] || s[1] < box[1] || s[1] > box[3])) continue;
    const s = list[i].L.imp + 0.002 * q.raised;
    if (s > score) { score = s; best = { q, tip }; }
  }
  return best;
}
function stage() {
  if (!sky) return;
  if (frame === 2) {
    const box = view.phone ? [40, view.h * 0.22, view.w - 40, view.h * 0.62] : [view.w * 0.3, view.h * 0.22, view.w * 0.78, view.h * 0.7];
    const hit = askInView(box);
    if (hit) { setAsk(hit.q, view.phone ? "touch" : "mouse", hit.tip); pointAt(hit.tip); }
  }
  if (frame === 3) setLoose(true);
  if (frame === 4 && tieTo && qIndex.has(tieTo.id)) {
    // The example question in this half: still open one chapter before its answer, tied off at it.
    const q = Q.list[qIndex.get(tieTo.id)], p = W.lights.get(q.about).p, box = openBox();
    cam.set(cam.poseFor(p, (box[0] + box[2]) / 2, (box[1] + box[3]) / 2, comfort()));
    // The card hangs from the light, clear of its thread.
    setAsk(q, "mouse", null);
  }
}
function run() {
  const ticket = demo;
  const after = (ms, f) => setTimeout(() => { if (ticket === demo) f(); }, reduced() ? 0 : ms);
  const n = example();
  if (play === "lookup") {
    const alias = n.e.aliases[0]?.name ?? n.e.name;
    for (const [i, ms] of [160, 345, 555].entries()) after(ms, () => { input.value = alias.slice(0, [2, 4, Math.min(9, alias.length)][i]); lookup(); });
    after(960, () => choose(n));
  }
  if (play === "rewind") after(295, () => load(Math.min(12, sky.view.pos), false).catch(problem));
  // One chapter on, the question is answered: its thread draws back into the light and is tied off.
  if (play === "tie" && tieTo) after(300, () => load(tieTo.answered, false).catch(problem));
  if (play === "loose") { after(900, () => setLoose(true)); after(2000, () => setLoose(false)); }
  if (play === "explore") {
    // A drag to the left and up, let go with momentum; then a scroll into the depth and back.
    const steps = 14, dx = view.phone ? -15 : -26, dy = view.phone ? -5 : -7;
    for (let i = 0; i < steps; i++) after(120 + i * 28, () => cam.pan(dx, dy, 2.6, now()));
    after(120 + steps * 28, () => cam.release(now()));
    for (let i = 0; i < 4; i++) after(1250 + i * 110, () => cam.push(0.42));
    for (let i = 0; i < 4; i++) after(2700 + i * 110, () => cam.push(-0.42));
  }
  if (play === "hover") {
    const box = view.phone ? [40, view.h * 0.18, view.w - 40, view.h * 0.7] : [view.w * 0.18, view.h * 0.2, view.w * 0.85, view.h * 0.78];
    const picked = [];
    for (let i = 0; i < 3; i++) { const r = inView(box, new Set([...picked, sky.first.id])); if (r) picked.push(r.id); }
    const how = view.phone ? "touch" : "mouse";
    picked.forEach((id, i) => after(150 + i * 720, () => { pointAt(id); setPreview(id, how); }));
    after(150 + picked.length * 720, () => { pointAt(null); setPreview(null); });
  }
}
// A drawn pointer for the hover play, so a still frame shows where the pointer rests.
function pointAt(id) {
  const el = $("pointer");
  if (!id) { el.hidden = true; return; }
  const q = project(Array.isArray(id) ? id : positions.get(id), cam, view.w, view.h);
  if (!q) return;
  el.hidden = false;
  el.style.transform = `translate3d(${q[0] + 5}px,${q[1] + 4}px,0)`;
}
// Frame 4: the real page twice, side by side (stacked on a phone): a reader one chapter before the example question
// was answered, and a reader at the chapter that answered it. The page itself loads nothing.
function pair() {
  document.body.classList.add("pair");
  const box = document.createElement("div");
  box.id = "pair";
  for (const half of ["before", "after"]) {
    const f = document.createElement("iframe");
    f.title = half === "before" ? "A reader one chapter before the answer" : "A reader at the chapter that answers it";
    f.src = location.pathname + location.search + "&side=" + half + location.hash;
    box.append(f);
  }
  document.body.append(box);
  const ready = () => [...box.children].every((f) => f.contentDocument?.documentElement.dataset.cwReady === "1");
  const wait = () => { if (ready()) document.documentElement.dataset.cwReady = "1"; else setTimeout(wait, 100); };
  wait();
}
async function init() {
  if (frame === 4 && !side) return pair();
  const fonts = Promise.all(["400 32px Newsreader", "italic 400 19px Newsreader"].map((f) => document.fonts.load(f)));
  cam.reduced = reduced();
  motion.addEventListener?.("change", () => { cam.reduced = reduced(); });
  book = await wiki.open(series);
  $("book").textContent = book.title;
  const saved = position.get(series);
  await fonts;
  resizeViewport(); measure(); bind();
  if (timing) window.fogTimings = samples;
  try { draw = renderer($("air"), fail, params); } catch (e) { fail(e); }
  if (!draw && !$("air").hidden) fail("WebGL2 unavailable");
  if (saved !== null) {
    let at = saved;
    // The tie play starts the chapter before the example question was answered; frame 4 shows the chapter that
    // answered it. Both lie before the reader's own chapter, so nothing new is asked for.
    if (play === "tie" || frame === 4) {
      const q = exampleOf(asked(await wiki.at(saved)));
      if (q) { tieTo = q; at = frame === 4 && side === "after" ? q.answered : q.answered - 1; }
    }
    sky = memory(await wiki.at(at), book);
    Q = asked(sky.view);
    W = world(sky);
    glowBounds = { ...W.bounds };
    installWorld(null, false);
    cam.set(cam.start);
    if (!frame && !play) route(); else compose();
    stage();
    if (play === "tie" && tieTo && qIndex.has(tieTo.id)) {
      const q = Q.list[qIndex.get(tieTo.id)], p = W.lights.get(q.about).p, box = openBox();
      cam.set(cam.poseFor(p, (box[0] + box[2]) / 2, (box[1] + box[3]) / 2, comfort()));
      setAsk(q, "mouse", null);
    }
  } else { ask(true); }
  window.fogExplore = { cam, info: () => draw?.info(), state: () => ({ entry: entry?.id ?? null, preview: previewId, hits: hits?.length ?? null, pose: cam.pose() }), project: (id) => positions.get(id) && project(positions.get(id), cam, view.w, view.h) };
  // For questions-check.mjs: what the page draws for each question (samples of loose thread and of knot in the very
  // buffer it hands the renderer) and what its loose-ends list shows.
  window.fogLooseEnds = {
    shown() {
      const counts = (Q?.list ?? []).map(() => ({ loose: 0, knot: 0 }));
      for (let o = 0; o < threadData.length; o += QSTRIDE) { const c = counts[threadData[o + 12]]; if (c) c[threadData[o + 8] > 0.5 ? "loose" : "knot"]++; }
      return {
        pos: sky?.view.pos ?? null, loose,
        questions: (Q?.list ?? []).map((q, i) => ({ id: q.id, about: q.about, rule: q.rule, asked: q.asked, raised: q.raised, answered: q.answered, open: q.open, ...counts[i] })),
        listed: [...document.querySelectorAll("#loose-list button[data-q]")].map((b) => ({ id: b.dataset.q, about: b.dataset.about, raised: Number(b.dataset.raised), rule: b.dataset.rule })),
      };
    },
    setLoose,
  };
  tick();
  requestAnimationFrame(() => requestAnimationFrame(() => {
    document.documentElement.dataset.cwReady = "1";
    if (play && sky) run();
  }));
}
function problem(e) {
  console.error(e); busy = false; main.style.visibility = "";
  notice("Could not open these chapters. Please reload.");
}
init().catch(problem);
