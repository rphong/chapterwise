import { Wiki, position } from "../../core/wiki.js";
import { href, parseRoute, seriesFromUrl } from "../../core/routes.js";
import { memory, escape, reading, clamp, ease, mix, related, who } from "./memory.js";
import { search } from "./search.js";
import { world, lightAttributes, network, ties, project, curve, NEAR } from "./field.js";
import { makeCamera } from "./camera.js";
import { makeLabels } from "./labels.js";
import { renderer, bakeGlow, fogSampler } from "./optics.js";
import { theme, applyTheme } from "./theme.js";

applyTheme(theme);
const $ = (id) => document.getElementById(id);
const main = document.querySelector("main"), card = document.querySelector("article"), input = $("query");
const params = new URLSearchParams(location.search), frame = Number(params.get("frame")), play = frame ? null : params.get("play");
const series = seriesFromUrl(location.search, position.series() || "lotm");
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const reduced = () => motion.matches || params.get("motion") === "reduce";
const timing = params.has("timing"), samples = [];
const still = !!frame;
if (still) document.documentElement.classList.add("still");
if (params.get("motion") === "reduce") document.documentElement.classList.add("reduce");
let wiki = new Wiki("../../data"), book, sky = null, W = null;
let entry = null, via = null, mode = "facts", asking = false, busy = false, featured = null;
let hits = null, results = [], matchIds = new Set();
let previewId = null, previewBy = null, previewAt = 0, previewBox = null;
let draw = null, flatDirty = true;
const cam = makeCamera();
let view = { w: 1, h: 1, phone: false };
// The render list: every light on screen, with where it was and where it goes during a chapter change.
let list = [], index = new Map(), positions = new Map(), labelLights = [];
// Per light: brightness (hover, selection, search) and the accent (the chosen light only), eased together.
let boost = new Float32Array(0), target = new Float32Array(0), accent = new Float32Array(0), accentTo = new Float32Array(0);
let packed = new Float32Array(0), boostMoving = true;
let morph = null, reveal = 1, revealFrom = 0, rims = null;
let tiesNow = { samples: [], ends: [] };
const now = () => performance.now();
const notice = (s = "") => { $("notice").textContent = s; $("notice").hidden = !s; };
// Pointers reach names through the scene (nearest); this is the keyboard's way in.
const labels = makeLabels($("labels"), { pick: (id) => { const n = sky?.byId.get(id); if (n) pickLight(n, "label"); } });
// How much fog stands between the lens and a light: the renderer's own density, sampled on the CPU.
const fogThrough = fogSampler();

// ---------- the chrome: absent at rest, woken by the reader's hand ----------
const chrome = { on: false, timer: 0, over: false };
function setAwake(on) {
  chrome.on = on;
  document.body.classList.toggle("awake", on);
}
function wake(ms) {
  if (still) return;
  clearTimeout(chrome.timer);
  if (!chrome.on) setAwake(true);
  chrome.timer = setTimeout(rest, ms ?? (view.phone ? 4200 : 3200));
}
function rest() {
  if (still) return;
  const focus = document.activeElement;
  const holding = asking || !!hits || focus === input || chrome.over || (focus && focus !== document.body && focus.closest?.(".chrome"));
  if (holding) { chrome.timer = setTimeout(rest, 900); return; }
  setAwake(false);
  // The one-line guide is for first sight only.
  document.body.classList.add("guided");
}

// ---------- the world and the render list ----------
const kind = (t) => t ? t[0].toUpperCase() + t.slice(1) : "Entry";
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
  // Each light lights the fog around it; the most mentioned light a wide pool of it.
  return rows.filter((r) => r.appear > 0).map((r) => ({
    p: r.p, warm: r.a.warm, r: 0.17 + 0.3 * r.L.imp + (r.a.kind === 2 ? 0.05 : 0),
    strength: r.a.power * r.appear * (r.a.kind === 2 ? 0.36 : 0.13) * (0.6 + 0.4 * r.a.warm),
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
function sizeBoosts(n) {
  boost = new Float32Array(n).fill(1); target = new Float32Array(n).fill(1);
  accent = new Float32Array(n); accentTo = new Float32Array(n);
  packed = new Float32Array(n * 2);
  boostMoving = true;
}
function uploadBoosts() {
  if (!draw) return;
  for (let i = 0; i < boost.length; i++) { packed[2 * i] = boost[i]; packed[2 * i + 1] = accent[i]; }
  draw.setBoost(packed);
}
function installWorld(old, rewind) {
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
  sizeBoosts(rows.length);
  labelLights = rows.filter((r) => !r.gone).map((r) => ({ id: r.id, p: r.p, imp: r.L.imp, reach: r.L.reach, name: r.L.n.e.name, appear: r.appear }));
  cam.setWorld(W.bounds, view.w, view.h, view.phone);
  if (draw) {
    draw.setLights(buildLights(rows));
    uploadBoosts();
    draw.setLines(networkBuffer());
    const sources = glowSources(rows.map((r) => ({ ...r, p: r.p1, appear: r.a1 })));
    if (old?.size && !reduced()) {
      draw.setGlow(bakeGlow(glowSources(rows.map((r) => ({ ...r, p: r.p0, appear: r.a0 }))), glowBounds), false);
      draw.setGlow(bakeGlow(sources, glowBounds), true);
    } else draw.setGlow(bakeGlow(sources, glowBounds), false);
  }
  morph = old && !reduced() ? { t: 0, seconds: 1.45 } : null;
  if (!morph) settle();
}
let oldRows = new Map(), glowBounds = null;
function settle() {
  if (morph) return;
  list = list.filter((r) => !r.gone);
  for (const r of list) { r.p = r.p1.slice(); r.p0 = r.p1; r.a0 = r.appear = 1; }
  index = new Map(list.map((r, i) => [r.id, i]));
  positions = new Map(list.map((r) => [r.id, r.p]));
  labelLights = list.map((r) => ({ id: r.id, p: r.p, imp: r.L.imp, reach: r.L.reach, name: r.L.n.e.name, appear: 1 }));
  sizeBoosts(list.length);
  oldRows = new Map(list.map((r) => [r.id, r]));
  if (draw) { draw.setLights(buildLights(list)); uploadBoosts(); draw.settleGlow(); }
  retarget(); rebuildTies();
}
function networkBuffer() {
  // The standing network: the strongest ties as faint silver hairlines.
  const edges = network(sky, W, view.phone ? 150 : 260);
  const data = new Float32Array(edges.length * 24);
  edges.forEach(({ a, b, facts }, i) => {
    const A = W.lights.get(a.id).p, B = W.lights.get(b.id).p;
    const level = 0.035 + 0.04 * Math.min(1, Math.log1p(facts.length) / 3);
    for (const [j, p, warm] of [[0, A, 1 - clamp((A[2] - NEAR) / 3.4)], [1, B, 1 - clamp((B[2] - NEAR) / 3.4)]]) {
      const o = i * 24 + j * 12;
      data[o] = p[0]; data[o + 1] = p[1]; data[o + 2] = p[2];
      data[o + 6] = 0.001; data[o + 7] = level; data[o + 8] = 0.25 + 0.5 * warm; data[o + 9] = 3;
    }
  });
  return data;
}
function rebuildTies() {
  // The chosen light's ties, amber and revealed outwards; the hovered light's ties, faint silver and at once.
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
    data[o + 6] = s.rim ? 0.0034 : s.strong ? 0.0034 : 0.0022;
    data[o + 7] = s.level * (s.rim ? 1 : mix(T.near, T.far, s.near * s.near));
    data[o + 8] = s.warm ?? 0.5; data[o + 9] = 1;
    data[o + 10] = s.group ? 0 : s.s; data[o + 11] = s.group;
  });
  draw.setTies(data);
}

// ---------- what is lit: boosts and the accent per light ----------
function retarget() {
  if (!list.length) return;
  target.fill(1); accentTo.fill(0);
  const set = (id, v) => { const i = index.get(id); if (i !== undefined) target[i] = Math.max(target[i] === 1 ? 0 : target[i], v); };
  if (hits) {
    target.fill(hits.length ? 0.3 : 1);
    hits.forEach((n, i) => set(n.id, i < 6 ? 3 : 2.2));
  }
  if (entry && !hits) {
    set(entry.id, 2.8);
    const i = index.get(entry.id); if (i !== undefined) accentTo[i] = 1;
    for (const id of entry.links.keys()) { const j = index.get(id); if (j !== undefined) target[j] = Math.max(target[j], 1.45); }
  }
  const hv = previewId && sky?.byId.get(previewId);
  if (hv) {
    const i = index.get(hv.id);
    if (i !== undefined) target[i] = Math.max(target[i], 2.4);
    for (const id of hv.links.keys()) { const j = index.get(id); if (j !== undefined) target[j] = Math.max(target[j], 1.2); }
  }
  boostMoving = true;
}

// ---------- a raised name: the preview ----------
let previewTimer = 0;
function setPreview(id, by) {
  clearTimeout(previewTimer);
  if (!id && !previewId) return;
  if (id && (asking || busy || !sky)) return;
  if (id === previewId && by === previewBy) return;
  const el = $("preview");
  // Moving from one light to the next: the old name sinks back while the new one rises.
  if (id && previewId && id !== previewId && el.classList.contains("on")) sink(el);
  previewId = id; previewBy = id ? by : null;
  if (!id) { el.classList.remove("on"); el.dataset.id = ""; retarget(); rebuildTies(); return; }
  const n = sky.byId.get(id), e = n.e;
  el.dataset.id = id;
  el.classList.remove("on");
  el.classList.toggle("touch", by === "touch");
  el.setAttribute("aria-label", e.name + ". " + kind(e.type) + ", last mentioned in chapter " + e.lastSeen + (by === "touch" ? ". Open the card." : ""));
  el.innerHTML = '<span class="rise"><strong>' + escape(e.name) + '</strong>' +
    '<span class="last">' + escape(kind(e.type)) + ', last mentioned in chapter ' + e.lastSeen + '</span>' +
    '<span class="who">' + escape(who(sky.view, e)) + '</span>' +
    (by === "touch" ? '<span class="open">Tap again to open</span>' : "") + '</span>';
  // Set at the light's depth: a near light's name is larger than a far one's.
  const q = project(positions.get(id), cam, view.w, view.h);
  const [ph, dk] = theme.type.rise;
  const size = Math.round(clamp((view.phone ? ph : dk) * (2.1 / (q?.[2] ?? 2.1)) ** 0.7, view.phone ? 28 : 36, view.phone ? 50 : 92));
  el.style.setProperty("--rise-size", size + "px");
  el.hidden = false;
  el.style.visibility = "";
  const s = el.querySelector("strong");
  previewBox = { w: el.offsetWidth, h: el.offsetHeight, sx: s.offsetLeft, sy: s.offsetTop, s };
  previewAt = now();
  placePreview();
  void el.offsetWidth;
  el.classList.add("on");
  retarget(); rebuildTies();
}
function sink(el) {
  const g = document.createElement("div");
  g.className = el.className.replace(/\btouch\b/, "") + " ghost";
  g.setAttribute("aria-hidden", "true");
  g.innerHTML = el.innerHTML;
  g.style.cssText = el.style.cssText;
  main.insertBefore(g, el);
  requestAnimationFrame(() => requestAnimationFrame(() => g.classList.remove("on")));
  setTimeout(() => g.remove(), reduced() ? 0 : 560);
}
function schedulePreviewEnd() {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(() => setPreview(null), 160);
}
function placePreview() {
  const el = $("preview");
  if (!previewId || !previewBox) return;
  const p = positions.get(previewId), q = p && project(p, cam, view.w, view.h);
  if (!q || q[2] < 0.3) { el.style.visibility = "hidden"; return; }
  el.style.visibility = "";
  const { w, h } = previewBox, gap = view.phone ? 20 : 24;
  const top = view.phone ? 64 : 76, floor = view.h - (view.phone ? 84 : 96);
  // The name rises out of its light; near the top of the screen it hangs below instead.
  const below = q[1] - gap - h < top;
  let y = below ? q[1] + gap + 4 : q[1] - gap - h;
  y = clamp(y, top, Math.max(top, floor - h));
  const x = clamp(q[0] - w / 2, 12, view.w - w - 12);
  if (below !== el.classList.contains("below")) el.classList.toggle("below", below);
  el.style.transform = `translate3d(${Math.round(x)}px,${Math.round(y)}px,0)`;
  // Lit by its light: the light is the centre of the type's gradient.
  previewBox.s.style.setProperty("--lx", Math.round(q[0] - x - previewBox.sx) + "px");
  previewBox.s.style.setProperty("--ly", Math.round(q[1] - y - previewBox.sy) + "px");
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
  $("read").dataset.mode = mode;
  $("read").innerHTML = title + heading + reading(sky, n, mode, via);
  $("read").scrollTop = 0;
  $("story").textContent = mode === "story" ? "Latest facts" : "Story so far";
  $("ties").hidden = !n.links.size;
  $("ties").textContent = mode === "ties" ? "Latest facts" : n.links.size + (n.links.size === 1 ? " tie" : " ties");
}
function compose() {
  document.body.classList.toggle("selected", !!entry && !hits && !asking);
  document.body.classList.toggle("finding", !!hits);
  document.body.classList.toggle("asking", asking);
  $("ask").hidden = !asking;
  $("cancel").hidden = !sky;
  $("chapter").hidden = asking;
  $("lookup").hidden = asking;
  $("depth").hidden = asking || !sky;
  $("results").hidden = !hits || !input.value.trim();
  $("dismiss").hidden = !hits;
  $("gap").hidden = asking || !sky?.gap;
  if (sky) {
    $("chapter").querySelector("strong").textContent = sky.view.pos;
    $("guide").textContent = sky.list.length + " names, each a light. The longer since the book last mentioned one, the deeper it sits. " +
      (view.phone ? "Drag to look, pinch to go deeper." : "Drag, scroll or W A S D to move.");
    $("gap").textContent = (sky.latest < sky.view.pos ? "Wiki through " + sky.latest + ". " : "") + sky.gap + " not written yet";
    ticks();
  }
  read();
  retarget(); rebuildTies();
}

// ---------- the camera's goals ----------
// The open part of the screen, beside the card or above the subtitle results.
function openBox() {
  const { w, h, phone } = view;
  const top0 = main.getBoundingClientRect().top;
  if (phone) {
    const top = Math.max(70, h * 0.12);
    const bottom = (!card.hidden ? card.getBoundingClientRect().top : hits ? $("lookup").getBoundingClientRect().top : h * 0.8) - top0 - 30;
    return [36, top, w - 50, Math.max(top + 80, bottom)];
  }
  const left = (!card.hidden ? card.getBoundingClientRect().right - main.getBoundingClientRect().left : 0) + 60;
  const bottom = hits ? $("lookup").getBoundingClientRect().top - top0 - 24 : h * 0.8;
  return [Math.max(left, w * 0.08), h * 0.16, w - 110, Math.max(h * 0.16 + 140, bottom)];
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
  // The camera keeps still while the reader types, unless the best match is out of clear view; then it
  // eases just far enough to show that one. The other matches light up where they are.
  if (!hits?.length) return;
  const p = W.lights.get(hits[0].id)?.p;
  if (!p) return;
  const box = openBox(), inner = [box[0] + 30, box[1] + 30, box[2] - 30, box[3] - 30];
  if (inBox(p, inner)) return;
  cam.follow(cam.poseFor(p, (inner[0] + inner[2]) / 2, (inner[1] + inner[3]) / 2, comfort()));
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
  results = text ? search(sky.index, text) : [];
  hits = text ? results.flatMap((r) => r.pages) : [];
  matchIds = new Set(hits.map((n) => n.id));
  // Subtitle lines: the name, the spelling that matched when it differs, and when the book last mentioned them.
  const lines = [];
  for (const { name, pages } of results.slice(0, 40)) for (const n of pages) {
    const e = n.e;
    const note = e.name !== name ? "as " + name : pages.length > 1 ? e.type + ", first in " + e.intro : "";
    lines.push('<button data-id="' + escape(n.id) + '"><strong>' + escape(e.name) + "</strong>" +
      (note ? "<small>" + escape(note) + "</small>" : "") + "<em>last in " + e.lastSeen + "</em></button>");
  }
  $("results").innerHTML = text ? lines.join("") || "<p>No name like that through chapter " + sky.view.pos + ".</p>" : "";
  $("results").scrollTop = 0;
}
function lookup() {
  if (busy || !sky || asking) return;
  notice(); setPreview(null);
  displayResults(); compose();
  frameHits();
  wake();
}
function dismiss() { leaveSearch(); compose(); }
function ask(on) {
  notice(); leaveSearch(); setPreview(null);
  asking = on; $("num").value = sky?.view.pos ?? "";
  if (on) { cam.set(cam.start); rims = rimSources(); }
  compose();
  if (draw && on && !sky) draw.setGlow(bakeGlow(rims.map((r) => ({ p: r.p, r: 0.42, strength: 0.32 * r.level, warm: r.warm })), { xmax: 2.2, ymax: 1.6, zmin: 2.05, zmax: 4.6 }), false);
  if (on && sky) { $("num").focus({ preventScroll: true }); $("num").select(); }
  wake();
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
  for (const id of ["read", "results", "guide", "gap", "ties", "flat"]) $(id).replaceChildren();
  $("chapter").querySelector("strong").textContent = "";
  labels.clear();
  setPreview(null);
  for (const g of main.querySelectorAll(".ghost")) g.remove();
  history.replaceState(null, "", href.recap());
}
async function load(n, save) {
  if (busy) return;
  busy = true;
  notice(); leaveSearch(); setPreview(null);
  $("num").blur();
  const rewind = sky && n < sky.view.pos;
  const selected = entry?.id, last = via?.id;
  const old = sky ? new Map(positions) : null;
  if (rewind) { clearView(); entry = via = null; }
  if (save) position.set(series, n);
  if (rewind) { wiki = new Wiki("../../data"); await wiki.open(series); }
  sky = memory(await wiki.at(n), book);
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
  installWorld(old ?? new Map(), rewind);
  if (!old) route();
  else history.replaceState(null, "", entry ? href.entity(entry.id) : href.recap());
  compose();
  main.style.visibility = "";
  wake();
}

// ---------- the depth line ----------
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
let last = now(), raf = 0;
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
    flatDirty = true;
    if (morph.t >= 1) { morph = null; settle(); }
  }
  // Boosts and the accent ease towards their targets in about 100 ms.
  if (boostMoving && list.length) {
    let calm = true;
    const k = reduced() || still ? 1 : 1 - Math.exp(-dt / 0.07), ka = reduced() || still ? 1 : 1 - Math.exp(-dt / 0.16);
    for (let i = 0; i < boost.length; i++) {
      const d = target[i] - boost[i];
      if (Math.abs(d) > 0.002) { boost[i] += d * k; calm = false; } else boost[i] = target[i];
      const a = accentTo[i] - accent[i];
      if (Math.abs(a) > 0.002) { accent[i] += a * ka; calm = false; } else accent[i] = accentTo[i];
    }
    uploadBoosts();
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
      const m = draw.draw({ cam, w: view.w, h: view.h, time: 0, twinkle: 0, reveal, depthEnd: (W?.bounds.zmax ?? 4.6) + 1.2 });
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
  // The chrome only keeps names away while it is showing.
  if (chrome.on) { add($("title"), 6); add($("chapter"), 4); add($("gap"), 4); add($("now"), 4); add($("depth"), 4); add($("when"), 4); }
  if (chrome.on || hits) add($("lookup"));
  if (!card.hidden) add(card, 8);
  if (previewId && $("preview").style.visibility !== "hidden") add($("preview"), 6);
  if (asking) add($("ask"), 10);
  return out;
}
const sizes = () => {
  const T = theme.type, i = view.phone ? 0 : 1;
  return { name: T.name[i], lead: T.nameLead[i], min: 16 };
};
function placeNames(dt) {
  if (!sky || asking) { labels.update({ lights: [], forced: new Map(), skip: new Set(), obstacles: [], w: view.w, h: view.h, dt, limit: 0, project: () => null, sizes: sizes(), through: () => 1 }); return; }
  const forced = new Map();
  if (hits) hits.slice(0, 8).forEach((n, i) => {
    const spelling = results.find((r) => r.pages.includes(n))?.name;
    forced.set(n.id, { bonus: 40 - i, caption: spelling && spelling !== n.e.name ? spelling : "Last in " + n.e.lastSeen, big: false });
  });
  if (entry && !hits) {
    forced.set(entry.id, { bonus: 60, caption: "Last mentioned in " + entry.e.lastSeen, big: true });
    related(sky, entry).slice(0, view.phone ? 4 : 8).forEach(({ n, f }, i) => forced.set(n.id, { bonus: 8 - i * 0.5, caption: "Linked in " + f.chapter }));
    if (via) forced.set(via.id, { bonus: 20, caption: "Linked in " + (entry.links.get(via.id)?.at(-1)?.chapter ?? via.e.lastSeen) });
    if (featured) forced.set(featured.id, { bonus: 30, caption: "Linked in " + entry.links.get(featured.id)?.at(-1)?.chapter });
  }
  const skip = new Set(previewId ? [previewId] : []);
  labels.update({
    lights: labelLights, forced, skip, obstacles: obstacles(), w: view.w, h: view.h, dt,
    limit: view.phone ? 7 : 12, project: (p) => project(p, cam, view.w, view.h), instant: still || reduced(),
    hot: featured?.id ?? null, sizes: sizes(), through: (p) => fogThrough(cam, p),
    // While searching, only the matches are named.
    only: !!hits?.length,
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
    if (q) svg += '<circle cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="1.1" fill="' + T.accent + '" opacity=".7"/>';
  }
  for (const r of list) {
    const q = xy(r.p);
    if (!q || q[2] < 0.3 || q[0] < -10 || q[0] > w + 10 || q[1] < -10 || q[1] > h + 10) continue;
    const i = index.get(r.id), b = boost[i] ?? 1;
    svg += '<circle cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="' + clamp(r.a.size * h * cam.f / q[2] * 1.6 * Math.sqrt(b), 1, 9).toFixed(1) +
      '" fill="' + (accent[i] > 0.5 ? T.accent : r.a.warm > 0.5 ? T.snow : T.silver) + '" opacity="' + clamp(r.a.power * 0.5 * b * r.appear / Math.sqrt(q[2] / 2)).toFixed(2) + '"/>';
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
  for (const row of list) {
    if (row.gone || row.appear < 0.5) continue;
    if (hits && hits.length && !matchIds.has(row.id)) continue;
    const q = project(row.p, cam, view.w, view.h);
    if (!q || q[2] < 0.3 || q[2] > 9) continue;
    const d = Math.hypot(q[0] - x, q[1] - y);
    if (d < r) { r = d; best = row; }
  }
  return best;
}
function local(e) { const r = main.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
function grabDepth(x, y) { const row = nearest(x, y, 120, false); return row ? clamp(row.p[2] - cam.z, 1.2, 4.5) : 2.6; }
function onScene(e) { return !e.target.closest("button:not(.name),input,article,aside,form,#preview,#depth"); }
const keyDir = {
  ArrowLeft: "left", ArrowRight: "right", ArrowUp: "in", ArrowDown: "out",
  a: "left", d: "right", w: "in", s: "out", r: "up", f: "down", A: "left", D: "right", W: "in", S: "out", R: "up", F: "down",
};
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
  // The tap that raised a name must not also open it: its click lands while the name is still rising.
  $("preview").onclick = () => { const n = sky?.byId.get(previewId); if (n && now() - previewAt > 420) choose(n); };
  $("read").onfocusin = (e) => feature(e.target.closest(".tie"));
  $("read").onpointerover = (e) => { if (e.pointerType === "mouse") feature(e.target.closest(".tie")); };
  $("read").onclick = (e) => {
    const button = e.target.closest("button[data-to]");
    if (button) follow(button.dataset.to);
  };
  $("bar").onclick = (e) => { if (!e.target.closest("button")) input.focus({ preventScroll: true }); };
  input.onfocus = () => { wake(); if (!hits) lookup(); };
  input.onblur = () => { if (hits && !input.value.trim()) setTimeout(() => { if (document.activeElement !== input && hits && !input.value.trim()) dismiss(); }, 120); };
  input.oninput = () => lookup();
  input.onkeydown = (e) => {
    if (e.isComposing) return;
    const first = $("results").querySelector("button");
    if (e.key === "Enter" && hits?.length === 1) choose(hits[0]);
    else if (e.key === "ArrowDown" || e.key === "Enter") first?.focus();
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
  // The reader's hand wakes the chrome: a mouse that moves, a finger that touches, a wheel.
  main.addEventListener("pointermove", (e) => {
    chrome.over = !!e.target.closest?.(".chrome,form");
    if (e.pointerType === "mouse") wake();
  }, true);
  main.addEventListener("pointerdown", () => wake(), true);
  main.addEventListener("focusin", (e) => { if (e.target.closest?.(".chrome,form,article")) wake(); });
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
      // Hover: the nearest light within about 24 px raises its name.
      if (e.pointerType !== "mouse" || busy || !sky || asking) return;
      if (!onScene(e)) return;
      const row = nearest(x, y, 24);
      if (row) setPreview(row.id, "mouse");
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
      // A second tap on the light that is showing its raised name opens the full card.
      const q = positions.get(previewId) && project(positions.get(previewId), cam, view.w, view.h);
      if (q && Math.hypot(q[0] - x, q[1] - y) < 44) return choose(sky.byId.get(previewId));
    }
    const row = nearest(x, y, d.type === "mouse" ? 24 : 30);
    if (row) return pickLight(row.L.n, d.type === "mouse" ? "click" : "tap");
    if (previewId && previewBy === "touch") return setPreview(null);
    if (hits) return dismiss();
  };
  main.onpointerup = end;
  main.onpointercancel = end;
  main.onpointerleave = (e) => {
    chrome.over = false;
    if (e.pointerType === "mouse" && previewBy === "mouse" && !drag) schedulePreviewEnd();
  };
  main.addEventListener("wheel", (e) => {
    if (!sky || asking || busy) return;
    if (e.target.closest("article,#results,form")) return;
    e.preventDefault();
    wake();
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
  addEventListener("keydown", (e) => {
    if (!sky || busy) return;
    if (e.key === "Escape") {
      if (asking) ask(false);
      else if (hits) dismiss();
      else if (previewId) setPreview(null);
      else if (entry) choose(null);
      else notice();
      return;
    }
    if (e.key === "Tab") wake();
    const typing = e.target.closest?.("input,textarea,#read,#results,form") || e.ctrlKey || e.metaKey || e.altKey;
    if (e.key === "/" && !asking && e.target !== input && !e.ctrlKey && !e.metaKey) { e.preventDefault(); wake(); input.focus({ preventScroll: true }); return; }
    if (typing || asking) return;
    // Glide: the keys steer the camera with gentle acceleration; the chrome stays asleep.
    if (keyDir[e.key]) {
      e.preventDefault();
      cam.held.add(keyDir[e.key]);
      if (cam.mode !== "free") cam.stop();
      if (previewBy === "mouse") setPreview(null);
      return;
    }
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
    $("results").style.maxHeight = (v.height * (innerWidth < 760 ? (v.height < 590 ? 0.42 : 0.36) : 0.44)) + "px";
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
function stage() {
  if (!sky) return;
  const n = example();
  // Frame 1 is first sight, with the chrome as it first appears; the others are later moments.
  setAwake(frame === 1 || frame === 3 || (frame === 2 && view.phone));
  if (frame !== 1) document.body.classList.add("guided");
  if (frame === 2) {
    const box = view.phone ? [60, view.h * 0.42, view.w - 60, view.h * 0.66] : [view.w * 0.5, view.h * 0.4, view.w * 0.8, view.h * 0.7];
    const r = inView(box, new Set([sky.first.id]));
    if (r) { setPreview(r.id, view.phone ? "touch" : "mouse"); if (!view.phone) pointAt(r.id); }
  }
  if (frame === 3 && n) {
    const alias = n.e.aliases[0]?.name ?? n.e.name;
    input.value = alias.slice(0, 4);
    lookup();
  }
  if (frame === 4 && n) choose(n, { instant: true });
}
function run() {
  const ticket = demo;
  const after = (ms, f) => setTimeout(() => { if (ticket === demo) f(); }, reduced() ? 0 : ms);
  const n = example();
  if (play === "lookup") {
    // The reader reaches for the subtitle line, types a few letters, chooses, arrives and reads.
    const alias = n.e.aliases[0]?.name ?? n.e.name;
    after(80, () => { wake(); input.focus({ preventScroll: true }); });
    for (const [i, ms] of [220, 420, 640].entries()) after(ms, () => { input.value = alias.slice(0, [2, 4, Math.min(9, alias.length)][i]); lookup(); });
    after(1050, () => choose(n));
  }
  if (play === "rewind") after(295, () => load(Math.min(12, sky.view.pos), false).catch(problem));
  if (play === "explore") {
    if (!view.phone) {
      // W held: a glide into the fog that builds and coasts; then D, a drift to the right.
      after(100, () => cam.held.add("in"));
      after(1150, () => cam.held.add("right"));
      after(1500, () => cam.held.delete("in"));
      after(2050, () => cam.held.delete("right"));
    } else {
      // A thumb drag to the left and up, let go with momentum; then a pinch into the depth.
      const steps = 12, dx = -15, dy = -5;
      for (let i = 0; i < steps; i++) after(100 + i * 28, () => cam.pan(dx, dy, 2.6, now()));
      after(100 + steps * 28, () => cam.release(now()));
      for (let i = 0; i < 4; i++) after(900 + i * 110, () => cam.push(0.42));
    }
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
// A drawn pointer for frames and plays, so a still frame shows where the pointer rests.
function pointAt(id) {
  const el = $("pointer");
  if (!id) { el.hidden = true; return; }
  const q = project(positions.get(id), cam, view.w, view.h);
  if (!q) return;
  el.hidden = false;
  el.style.transform = `translate3d(${q[0] + 5}px,${q[1] + 4}px,0)`;
}
async function init() {
  const fonts = Promise.all(["260 64px Fraunces", "330 20px Fraunces", "italic 380 19px Fraunces", "380 21px Fraunces"].map((f) => document.fonts.load(f)));
  cam.reduced = reduced() || still;
  motion.addEventListener?.("change", () => { cam.reduced = reduced() || still; });
  book = await wiki.open(series);
  $("book").textContent = book.title;
  const saved = position.get(series);
  await fonts;
  resizeViewport(); measure(); bind();
  if (timing) window.fogTimings = samples;
  try { draw = renderer($("air"), fail, params); } catch (e) { fail(e); }
  if (!draw && !$("air").hidden) fail("WebGL2 unavailable");
  if (saved !== null) {
    sky = memory(await wiki.at(saved), book);
    W = world(sky);
    glowBounds = { ...W.bounds };
    installWorld(null, false);
    cam.set(cam.start);
    if (!frame && !play) route(); else compose();
    if (frame) stage();
    // First sight: the chrome shows once, with its guide, then leaves the fog alone.
    else if (!play) wake(5200);
  } else { ask(true); }
  window.fogExplore = window.fogCinema = { cam, info: () => draw?.info(), state: () => ({ entry: entry?.id ?? null, preview: previewId, hits: hits?.length ?? null, pose: cam.pose(), awake: chrome.on }), project: (id) => positions.get(id) && project(positions.get(id), cam, view.w, view.h) };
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
