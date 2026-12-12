import { Wiki, position } from "../../core/wiki.js";
import { href, parseRoute, seriesFromUrl } from "../../core/routes.js";
import { memory, escape, reading, clamp, ease, mix, related, who } from "./memory.js";
import { search } from "./search.js";
import { world, lightAttributes, network, ties, project, curve, NEAR } from "./field.js";
import { makeCamera } from "./camera.js";
import { makeLabels } from "./labels.js";
import { renderer, bakeGlow } from "./optics.js";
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
const LAMP = theme.scene.lamp;
let wiki = new Wiki("../../data"), book, sky = null, W = null;
let entry = null, via = null, mode = "facts", asking = false, busy = false, featured = null;
let hits = null, results = [], matchIds = new Set();
let previewId = null, previewBy = null, previewAt = 0, tapped = 0;
let draw = null, flatDirty = true;
const cam = makeCamera();
let view = { w: 1, h: 1, phone: false };
// The render list: every light on screen, with where it was and where it goes during a chapter change.
let list = [], index = new Map(), positions = new Map(), labelLights = [];
let boost = new Float32Array(0), target = new Float32Array(0), lit = new Float32Array(0), boostMoving = true;
let morph = null, reveal = 1, revealFrom = 0, rims = null;
let tiesNow = { samples: [], ends: [] };
const now = () => performance.now();
const notice = (s = "") => { $("notice").textContent = s; $("notice").hidden = !s; };
// Pointers reach names through the scene (nearest); this is the keyboard's way in.
const labels = makeLabels($("labels"), { pick: (id) => { const n = sky?.byId.get(id); if (n) choose(n); } });

// ---------- the lamp ----------
// The reader's own light. Desktop: it hangs at the pointer (resting at the centre until the pointer arrives) and
// follows it with a short lag, as if carried. Phone: it hangs at a fixed point above the resting thumb, and the
// fog is dragged past it; while the card or the results cover that point it waits over the open part of the
// screen. It lights the fog only inside its pool (optics.js), brightens the lights inside, names them, and the
// light nearest its centre shows its card. `live` turns on at the reader's first move: nothing previews before.
const lamp = { x: NaN, y: NaN, tx: 0, ty: 0, held: false, live: false, power: 1, r: 120, rim: 200, moved: true, hx: NaN, hy: NaN };
function lampRadius() { return LAMP.radius[view.phone ? 1 : 0] * cam.f * view.h / LAMP.depth; }
function lampAnchor() {
  // Before the pointer arrives the lamp rests a little right of and below the centre, off the crowded middle.
  if (!view.phone) return lamp.held ? [lamp.tx, lamp.ty] : [view.w * 0.63, view.h * 0.6];
  if (!card.hidden || hits) { const b = openBox(); return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; }
  // On the phone it hangs a little below the middle, just above the resting thumb (and off the crowded centre).
  return [view.w * 0.5, view.h * 0.58];
}
function stepLamp(dt) {
  const [ax, ay] = lampAnchor();
  if (!Number.isFinite(lamp.x) || reduced() || still) { lamp.x = ax; lamp.y = ay; }
  else {
    const k = 1 - Math.exp(-dt / (view.phone ? 0.16 : 0.045));
    lamp.x += (ax - lamp.x) * k; lamp.y += (ay - lamp.y) * k;
    if (Math.hypot(ax - lamp.x, ay - lamp.y) < 0.3) { lamp.x = ax; lamp.y = ay; }
  }
  lamp.r = lampRadius(); lamp.rim = lamp.r * 1.8;
  // While a card is open on the phone the lamp waits, turned low, over the chosen light.
  lamp.power = asking || !sky ? 0 : view.phone && !card.hidden ? 0.4 : 1;
  if (lamp.x !== lamp.hx || lamp.y !== lamp.hy) { lamp.moved = true; lamp.hx = lamp.x; lamp.hy = lamp.y; }
}
// What the lamp reaches: per light, 1 at the centre of the pool, 0 at its edge. Recomputed when the lamp or the
// camera moves. The light nearest the centre (within half the pool) shows its card once the reader has moved.
function lightPool() {
  if (!list.length) return;
  const r = lamp.r, inner = r * 0.55;
  // On the phone the calling card hangs just below the lamp (placePreview): only a light above its top edge,
  // where the reader can see it, may be shown in it.
  const floor = view.phone ? lamp.y + 24 : Infinity;
  let best = null, bd = Infinity, current = null, cd = Infinity, cdist = Infinity;
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    lit[i] = 0;
    if (row.gone || row.appear < 0.5 || lamp.power <= 0) continue;
    const q = project(row.p, cam, view.w, view.h);
    if (!q || q[2] < 0.3 || q[2] > 9) continue;
    const d = Math.hypot(q[0] - lamp.x, q[1] - lamp.y);
    if (d >= r) continue;
    const t = 1 - d / r;
    lit[i] = t * t * (3 - 2 * t);
    if (hits?.length && !matchIds.has(row.id)) continue;
    // Brighter and nearer lights win a close call.
    const score = d - 10 * row.L.imp;
    if (d < inner && q[1] < floor && score < bd) { bd = score; best = row; }
    if (row.id === previewId) { current = row; cd = score; cdist = q[1] < floor ? d : Infinity; }
  }
  boostMoving = true;
  if (!lamp.live || busy || asking || (view.phone && !card.hidden)) return;
  // Hysteresis: the card on show keeps its place until another light is clearly nearer the centre.
  if (current && previewBy === "lamp" && current !== best && cdist < inner && cd < bd + 14) return;
  if (best) setPreview(best.id, "lamp");
  else if (previewId && previewBy === "lamp") setPreview(null);
}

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
  // Each light's gaslight pool in the fog: wide for the most mentioned, warm when recent, dim and cold when old.
  const P = theme.scene.lights.pool;
  return rows.filter((r) => r.appear > 0).map((r) => ({
    p: r.p, warm: r.a.warm, r: P[0] + P[1] * r.L.imp + (r.a.kind === 2 ? 0.08 : 0),
    strength: r.a.power * r.appear * (r.a.kind === 2 ? 0.25 : 0.055) * (0.2 + 0.8 * r.a.warm),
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
// Gas-lamp amber only for the recent; the old turn cold gray quickly (theme.scene.lights.warmth).
const warmth = (linear) => linear ** theme.scene.lights.warmth;
function installWorld(old, rewind) {
  const attrs = lightAttributes(sky, W).map((a) => ({ ...a, warm: warmth(a.warm) }));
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
  lit = new Float32Array(rows.length);
  boostMoving = true; lamp.moved = true;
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
  boost = new Float32Array(list.length).fill(1);
  target = new Float32Array(list.length).fill(1);
  lit = new Float32Array(list.length);
  boostMoving = true; lamp.moved = true;
  oldRows = new Map(list.map((r) => [r.id, r]));
  if (draw) { draw.setLights(buildLights(list)); draw.setBoost(boost); draw.settleGlow(); }
  retarget(); rebuildTies();
}
function networkBuffer() {
  const edges = network(sky, W, view.phone ? 150 : 260);
  const data = new Float32Array(edges.length * 24);
  edges.forEach(({ a, b, facts }, i) => {
    const A = W.lights.get(a.id).p, B = W.lights.get(b.id).p;
    const level = 0.04 + 0.04 * Math.min(1, Math.log1p(facts.length) / 3);
    for (const [j, p, warm] of [[0, A, warmth(1 - clamp((A[2] - NEAR) / 3.4))], [1, B, warmth(1 - clamp((B[2] - NEAR) / 3.4))]]) {
      const o = i * 24 + j * 12;
      data[o] = p[0]; data[o + 1] = p[1]; data[o + 2] = p[2];
      data[o + 6] = 0.001; data[o + 7] = level; data[o + 8] = 0.3 + 0.6 * warm; data[o + 9] = 3;
    }
  });
  return data;
}
function rebuildTies() {
  // The chosen light's ties, bright and revealed outwards; the previewed light's ties, faint and at once.
  const parts = [];
  tiesNow = { samples: [], ends: [] };
  if (entry && W?.lights.has(entry.id) && !hits) {
    tiesNow = ties(sky, W, entry, { featured });
    parts.push(...tiesNow.samples.map((s) => ({ ...s, group: 0 })));
  }
  const hv = previewId && sky?.byId.get(previewId);
  if (hv && hv !== entry && W?.lights.has(hv.id)) parts.push(...ties(sky, W, hv, { faint: true }).samples.map((s) => ({ ...s, group: 1 })));
  if (rims && asking) parts.push(...rims.map((r) => ({ p: r.p, t: [0, 0, 0], s: r.s, level: r.level, strong: true, near: 0, group: 1, warm: r.warm, rim: true })));
  if (!draw) { flatDirty = true; return; }
  const data = new Float32Array(parts.length * 12);
  const T = theme.scene.threads;
  parts.forEach((s, i) => {
    const o = i * 12;
    data[o] = s.p[0]; data[o + 1] = s.p[1]; data[o + 2] = s.p[2];
    data[o + 3] = s.t[0]; data[o + 4] = s.t[1]; data[o + 5] = s.t[2];
    // Chosen ties are gilt filaments: thicker and brighter than the faint ones a preview shows.
    data[o + 6] = s.rim ? 0.0034 : s.strong ? 0.0046 : s.group ? 0.0024 : 0.003; data[o + 7] = s.level * (s.strong && !s.group ? 1.25 : 1);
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
  if (hits) {
    target.fill(hits.length ? 0.3 : 1);
    hits.forEach((n, i) => set(n.id, i < 6 ? 3 : 2.2));
  }
  if (entry && !hits) {
    set(entry.id, 2.25);
    for (const id of entry.links.keys()) { const i = index.get(id); if (i !== undefined) target[i] = Math.max(target[i], 1.45); }
  }
  const hv = previewId && sky?.byId.get(previewId);
  if (hv) {
    const i = index.get(hv.id);
    if (i !== undefined) target[i] = Math.max(target[i], 1.9);
    for (const id of hv.links.keys()) { const j = index.get(id); if (j !== undefined) target[j] = Math.max(target[j], 1.2); }
  }
  boostMoving = true;
}

// ---------- the preview: a calling card beside the light ----------
function setPreview(id, by) {
  if (!id && !previewId) return;
  if (id && (asking || busy || !sky)) return;
  if (id === previewId && by === previewBy) return;
  previewId = id; previewBy = id ? by : null;
  const el = $("preview");
  if (!id) { el.classList.remove("on"); el.dataset.id = ""; retarget(); rebuildTies(); return; }
  const n = sky.byId.get(id), e = n.e;
  el.dataset.id = id;
  el.classList.toggle("touch", view.phone);
  el.innerHTML = '<span class="kind">' + escape(kind(e.type)) + '</span><strong>' + escape(e.name) + '</strong>' +
    '<span class="last">Last mentioned in chapter ' + e.lastSeen + '</span>' +
    '<span class="who">' + escape(who(sky.view, e)) + '</span>' +
    (view.phone ? '<span class="open">Open the card</span>' : "");
  el.hidden = false;
  previewAt = now();
  placePreview();
  el.classList.add("on");
  retarget(); rebuildTies();
}
function placePreview() {
  const el = $("preview");
  if (!previewId) return;
  const p = positions.get(previewId), q = p && project(p, cam, view.w, view.h);
  if (!q || q[2] < 0.3) { el.style.visibility = "hidden"; return; }
  el.style.visibility = "";
  const w = el.offsetWidth, h = el.offsetHeight, gap = 24;
  let x, y;
  if (view.phone) {
    // Below the lamp, inside the thumb's reach; the lamp does not move, so neither does the card. Never higher
    // than just under the flame, so the light it shows (always above lamp.y + 24, see lightPool) stays in sight.
    x = clamp(lamp.x - w / 2, 12, view.w - w - 12);
    y = Math.max(lamp.y + 30, clamp(lamp.y + lamp.r * 0.62, 70, view.h - h - ($("now").hidden ? 84 : 132)));
  } else {
    x = q[0] + gap + w < view.w - 90 ? q[0] + gap : q[0] - gap - w;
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
  const title = '<p class="kind">' + escape(kind(e.type)) + "</p><h1>" + escape(e.name) + "</h1>" + alias +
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
  $("results").hidden = $("dismiss").hidden = !hits;
  $("gap").hidden = asking || !sky?.gap;
  if (sky) {
    $("chapter").querySelector("strong").textContent = sky.view.pos;
    $("guide").textContent = sky.list.length + " lights. Older mentions lie deeper. " +
      (view.phone ? "Drag the fog past the lamp." : "Carry the lamp to read a name; scroll to go deeper.");
    $("gap").textContent = (sky.latest < sky.view.pos ? "Wiki through " + sky.latest + ". " : "") + sky.gap + " not written yet";
    ticks();
  }
  read();
  retarget(); rebuildTies();
  lamp.moved = true;
}

// ---------- the camera's goals ----------
// The open part of the screen, beside the card or the results.
function openBox() {
  const { w, h, phone } = view;
  const header = $("title").getBoundingClientRect().bottom - main.getBoundingClientRect().top;
  if (phone) {
    const top = Math.max(header + 24, h * 0.12);
    const bottom = (!card.hidden ? card.getBoundingClientRect().top : hits ? $("lookup").getBoundingClientRect().top : h * 0.82) - main.getBoundingClientRect().top - 30;
    return [36, top, w - 62, Math.max(top + 80, bottom)];
  }
  const left = (!card.hidden || hits ? $("lookup").getBoundingClientRect().right - main.getBoundingClientRect().left : 0) + 70;
  return [Math.max(left, w * 0.08), h * 0.2, w - 130, h * 0.8];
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
  const goal = cam.frame(pts, [box[0] + 30, box[1] + 30, box[2] - 30, box[3] - 30], comfort());
  if (still) cam.set(goal); else cam.follow(goal);
}
// Phone: a tap on a light glides the fog until that light hangs in the lamp. Its card then shows by itself.
function bring(row) {
  const q = project(row.p, cam, view.w, view.h);
  if (!q) return;
  const d = clamp(q[2], 1.1, 3.2);
  lamp.live = true;
  cam.flyTo(cam.poseFor(row.p, lamp.x, lamp.y, d), reduced() ? 0 : clamp(0.38 + Math.hypot(q[0] - lamp.x, q[1] - lamp.y) / 1400, 0.4, 0.75));
}

// ---------- choosing, searching ----------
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
    else frameEntry(n, { along, force: searching || view.phone });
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
  for (const id of ["read", "results", "guide", "gap", "ties", "flat"]) $(id).replaceChildren();
  $("chapter").querySelector("strong").textContent = "";
  labels.clear();
  setPreview(null);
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
}

// ---------- the depth gauge: brass on iron, in chapters ----------
// The slider reads the chapter at the lamp's depth. Drag it (or click a mark) and the camera and the lamp sink
// together; scroll does the same from anywhere.
let tickFor = "";
function depthOf(chapter) { const k = sky.ages.get(chapter); return k === undefined ? null : 2.05 + 1.08 * Math.log1p(k / 3.4); }
function chapterAt(z) {
  const k = Math.max(0, Math.round(3.4 * (Math.exp((z - 2.05) / 1.08) - 1)));
  const chapters = sky.view.chapters;
  return chapters[Math.max(0, chapters.length - 1 - k)]?.chapter ?? chapters[0]?.chapter;
}
function railSpan() { return [NEAR, Math.max(NEAR + 0.5, W.bounds.zmax)]; }
function railHeight() { return $("rail").offsetHeight || 300; }
function ticks() {
  if (!sky || !W) return;
  const key = sky.view.pos + ":" + view.h + ":" + view.phone;
  if (key === tickFor) return;
  tickFor = key;
  const H = railHeight(), [z0, z1] = railSpan();
  // The slider reads "Now" at the top, so the marks start below it.
  const want = [500, 400, 300, 250, 200, 150, 100, 50, 1].filter((c) => c < sky.view.pos - 8);
  let lastY = view.phone ? 30 : 22, html = "";
  for (const c of want) {
    const written = sky.view.chapters.find((ch) => ch.chapter >= c)?.chapter;
    const z = written && depthOf(written);
    if (!z) continue;
    const y = (z - z0) / (z1 - z0) * H;
    if (y - lastY < (view.phone ? 34 : 28) || y > H + 1) continue;
    lastY = y;
    html += '<button type="button" tabindex="-1" data-z="' + z.toFixed(4) + '" style="top:' + y.toFixed(1) + 'px">' + c + "</button>";
  }
  $("ticks").innerHTML = html;
}
let shownChapter = null;
function gauge() {
  if (!sky || !W) return;
  const [z0, z1] = railSpan(), H = railHeight();
  const focus = cam.z + LAMP.depth;
  const y = clamp((focus - z0) / (z1 - z0)) * H;
  $("mark").style.transform = `translate3d(0,${y.toFixed(1)}px,0)`;
  const c = cam.z < 0.25 ? null : chapterAt(focus);
  if (c !== shownChapter) {
    shownChapter = c;
    $("when").textContent = c === null ? "" : "Ch. " + c;
    $("depth").setAttribute("aria-valuetext", c === null ? "Now" : "Around chapter " + c);
  }
  const away = !cam.atStart() && Math.hypot(cam.x - cam.start.x, cam.y - cam.start.y, cam.z - cam.start.z) > 0.12;
  if ($("now").hidden === away) $("now").hidden = !away;
}
function depthFromRail(clientY) {
  const r = $("rail").getBoundingClientRect(), [z0, z1] = railSpan();
  const f = clamp((clientY - r.top) / Math.max(1, r.height));
  return z0 + f * (z1 - z0) - LAMP.depth;
}
function sinkTo(z, glide) {
  const L = cam.limits();
  z = clamp(z, Math.max(L.zmin, cam.start.z), L.zmax);
  lamp.live = true;
  if (glide && !reduced()) cam.follow({ x: cam.x, y: cam.y, z });
  else { const p = cam.pose(); cam.set({ ...p, z }); }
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
  stepLamp(dt);
  if (lamp.moved || moving || morph) { lightPool(); lamp.moved = false; flatDirty = true; }
  // Boosts ease towards their targets in about 100 ms; the lamp adds its own light to what it reaches.
  if (boostMoving && list.length) {
    let calm = true;
    const k = reduced() || still ? 1 : 1 - Math.exp(-dt / 0.07);
    for (let i = 0; i < boost.length; i++) {
      const base = target[i], goal = base < 1 ? base * (1 + 0.4 * lit[i]) : Math.max(base, 1 + 0.45 * lit[i]);
      const d = goal - boost[i];
      if (Math.abs(d) > 0.002) { boost[i] += d * k; calm = false; } else boost[i] = goal;
    }
    if (draw) draw.setBoost(boost);
    boostMoving = !calm;
    flatDirty = true;
  }
  if (reveal < 1) { reveal = reduced() || still ? 1 : clamp((t - revealFrom) / 900); flatDirty = true; }
  if (moving) flatDirty = true;
  placeNames(dt);
  placePreview();
  gauge();
  if (draw) {
    try {
      const m = draw.draw({
        cam, w: view.w, h: view.h, time: 0, twinkle: 0, reveal, depthEnd: (W?.bounds.zmax ?? 4.6) + 1.2,
        lamp: { x: lamp.x, y: lamp.y, rim: lamp.rim, power: lamp.power },
      });
      if (timing) samples.push({ ...m, moving, dt: dt * 1000, t });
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
  add($("title"), 6); add($("chapter"), 4); add($("gap"), 4); add($("lookup")); add($("now"), 4); add($("depth"), 2);
  if (!card.hidden) add(card, 8);
  if (previewId && $("preview").style.visibility !== "hidden") add($("preview"), 6);
  if (asking) add($("ask"), 10);
  return out;
}
function placeNames(dt) {
  if (!sky || asking) { labels.update({ lights: [], forced: new Map(), skip: new Set(), obstacles: [], w: view.w, h: view.h, dt, limit: 0, project: () => null }); return; }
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
  labels.update({
    lights: labelLights, forced, skip, obstacles: obstacles(), w: view.w, h: view.h, dt,
    limit: view.phone ? 12 : 30, project: (p) => project(p, cam, view.w, view.h), instant: still || reduced(),
    hot: featured?.id ?? null, lamp: lamp.power > 0 ? { x: lamp.x, y: lamp.y, r: lamp.r } : null,
  });
}

// ---------- without WebGL ----------
function flat() {
  if (!sky && !asking) return;
  const { w, h } = view, xy = (p) => project(p, cam, w, h);
  const T = theme.chrome;
  let svg = '<defs><radialGradient id="pool"><stop offset="0" stop-color="' + T.sun + '" stop-opacity=".34"/><stop offset="1" stop-color="' + T.sun + '" stop-opacity="0"/></radialGradient></defs>';
  if (lamp.power > 0 && Number.isFinite(lamp.x)) svg += '<circle cx="' + lamp.x.toFixed(1) + '" cy="' + lamp.y.toFixed(1) + '" r="' + lamp.rim.toFixed(1) + '" fill="url(#pool)"/>';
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
  if (lamp.power > 0 && Number.isFinite(lamp.x)) svg += '<circle cx="' + lamp.x.toFixed(1) + '" cy="' + lamp.y.toFixed(1) + '" r="3.5" fill="' + T.snow + '"/>';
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
let drag = null, gaugeDrag = null;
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
// The phone's calling card hangs where the thumb drags: a drag that starts on it still moves the fog (a tap opens it).
function onScene(e) {
  if (e.target.closest("#preview")) return e.pointerType !== "mouse";
  return !e.target.closest("button:not(.name),input,article,aside,form,#depth");
}
// Desktop: the pointer carries the lamp wherever it is over the fog.
function holdLamp(x, y) {
  if (view.phone) return;
  if (!lamp.held) document.body.classList.add("lamp-held");
  lamp.held = true; lamp.live = true; lamp.tx = x; lamp.ty = y;
}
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
  $("top").onclick = backToNow;
  // Keyboard (and any click a touch tap might still raise after the drag handler opened the card).
  $("preview").onclick = () => { if (now() - tapped < 600) return; const n = sky?.byId.get(previewId); if (n) choose(n); };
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
  // The gauge: press anywhere on it to sink to that depth, drag to keep sinking or rising.
  const gaugeEl = $("depth");
  gaugeEl.onpointerdown = (e) => {
    if (busy || !sky || asking) return;
    e.preventDefault(); e.stopPropagation();
    gaugeEl.setPointerCapture(e.pointerId);
    const tick = e.target.closest("#ticks button");
    gaugeDrag = { id: e.pointerId, y: e.clientY, moved: false };
    cam.stop();
    sinkTo(tick ? Number(tick.dataset.z) - LAMP.depth : depthFromRail(e.clientY), true);
    gaugeEl.classList.add("held");
  };
  gaugeEl.onpointermove = (e) => {
    if (!gaugeDrag || e.pointerId !== gaugeDrag.id) return;
    if (!gaugeDrag.moved && Math.abs(e.clientY - gaugeDrag.y) < 3) return;
    gaugeDrag.moved = true;
    sinkTo(depthFromRail(e.clientY), false);
  };
  const gaugeEnd = (e) => { if (gaugeDrag && e.pointerId === gaugeDrag.id) { gaugeDrag = null; gaugeEl.classList.remove("held"); } };
  gaugeEl.onpointerup = gaugeEnd; gaugeEl.onpointercancel = gaugeEnd;
  gaugeEl.onkeydown = (e) => {
    const step = { ArrowDown: 0.35, ArrowUp: -0.35, PageDown: 0.9, PageUp: -0.9 }[e.key];
    if (step === undefined) return;
    e.preventDefault(); e.stopPropagation(); lamp.live = true; cam.push(step);
  };
  main.onpointerdown = (e) => {
    if (busy || !sky || asking || !onScene(e)) return;
    const [x, y] = local(e);
    pointers.set(e.pointerId, { x, y });
    main.setPointerCapture(e.pointerId);
    if (e.pointerType === "mouse") holdLamp(x, y);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      drag = { pinch: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, moved: true, depth: LAMP.depth };
      return;
    }
    if (pointers.size > 2) return;
    // The fog moves with the hand at the lamp's depth, so a lamp carried in a drag stays over the same fog.
    drag = { x, y, sx: x, sy: y, moved: false, type: e.pointerType, depth: LAMP.depth, t: now(), card: !!e.target.closest("#preview") };
    if (cam.mode !== "free" || Math.hypot(cam.vx, cam.vy, cam.vz) > 0.05) { cam.stop(); drag.caught = true; }
  };
  main.onpointermove = (e) => {
    const [x, y] = local(e);
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x, y });
    if (e.pointerType === "mouse" && (drag || onScene(e)) && sky && !asking) holdLamp(x, y);
    if (!drag) return;
    if (drag.pinch !== undefined && pointers.size >= 2) {
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      cam.pan(mx - drag.mx, my - drag.my, drag.depth, e.timeStamp);
      cam.dolly(Math.log(dist / drag.pinch) * 1.7, e.timeStamp);
      Object.assign(drag, { pinch: dist, mx, my });
      lamp.live = true;
      return;
    }
    if (drag.pinch !== undefined) return;
    const dx = x - drag.x, dy = y - drag.y;
    if (!drag.moved && Math.hypot(x - drag.sx, y - drag.sy) < 6) return;
    drag.moved = true;
    lamp.live = true;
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
    if (e.type === "pointercancel") return;
    // Touch: a tap on the calling card opens it, even while the fog was still drifting (the tap stopped it).
    if (d.card && d.type !== "mouse") {
      const shown = previewId && sky.byId.get(previewId);
      if (shown) { tapped = now(); return choose(shown); }
    }
    if (d.caught) return;
    const [x, y] = local(e);
    if (d.type === "mouse") {
      // A click opens the light (or name) right under the pointer; otherwise whatever the lamp is showing.
      const row = nearest(x, y, 24);
      if (row) return choose(row.L.n);
      const shown = previewId && sky.byId.get(previewId);
      if (shown) return choose(shown);
      if (hits) return dismiss();
      return;
    }
    // Touch: a tap on the light in the lamp opens it; a tap on another light brings it into the lamp.
    const row = nearest(x, y, 30);
    if (row && row.id === previewId) return choose(row.L.n);
    if (row) return bring(row);
    if (hits) return dismiss();
  };
  main.onpointerup = end;
  main.onpointercancel = end;
  main.addEventListener("wheel", (e) => {
    if (!sky || asking || busy) return;
    if (e.target.closest("article,#results,form")) return;
    e.preventDefault();
    lamp.live = true;
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    if (e.ctrlKey) cam.push(clamp(-e.deltaY * unit * 0.011, -0.6, 0.6));
    else {
      cam.push(clamp(e.deltaY * unit * 0.0021, -0.7, 0.7));
      if (Math.abs(e.deltaX) > 0) cam.nudge(e.deltaX * unit * 0.0016 * (cam.z + 2.6) / 2.6, 0);
    }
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
      else if (previewId) setPreview(null);
      else if (entry) choose(null);
      else notice();
      return;
    }
    const typing = e.target.closest?.("input,textarea,#read,#results,form,#depth") || e.ctrlKey || e.metaKey || e.altKey;
    if (e.key === "/" && !asking && e.target !== input && !e.ctrlKey && !e.metaKey) { e.preventDefault(); input.focus({ preventScroll: true }); return; }
    if (typing || asking) return;
    if (keyDir[e.key]) { e.preventDefault(); lamp.live = true; cam.held.add(keyDir[e.key]); if (cam.mode !== "free") cam.stop(); return; }
    const depthKeys = { PageDown: 0.9, PageUp: -0.9, "+": 0.6, "=": 0.6, "-": -0.6, "_": -0.6 };
    if (depthKeys[e.key] !== undefined) { e.preventDefault(); lamp.live = true; cam.push(depthKeys[e.key]); return; }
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
  document.body.classList.toggle("phone", phone);
  if (crossed) labels.clear();
  if (W) cam.setWorld(W.bounds, w, h, phone); else cam.setWorld({ zmax: 4.6 }, w, h, phone);
  tickFor = "";
  lamp.moved = true;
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
// Hold the lamp (desktop) or bring the fog (phone) so that the given light shows its card.
function lampOn(row, { glide = false } = {}) {
  const q = project(row.p, cam, view.w, view.h);
  if (!q) return;
  if (view.phone) {
    if (glide) return bring(row);
    lamp.live = true;
    const [ax, ay] = lampAnchor();
    cam.set(cam.poseFor(row.p, ax, ay, q[2]));
  } else holdLamp(q[0] + 4, q[1] + 6);
  lamp.moved = true;
}
function stage() {
  if (!sky) return;
  const n = example();
  if (frame === 2) {
    const box = view.phone ? [60, view.h * 0.22, view.w - 60, view.h * 0.5] : [view.w * 0.52, view.h * 0.3, view.w * 0.8, view.h * 0.62];
    const r = inView(box, new Set([sky.first.id]));
    if (r) lampOn(r);
  }
  if (frame === 3) {
    const alias = n.e.aliases[0]?.name ?? n.e.name;
    input.value = alias.slice(0, Math.min(4, alias.length));
    lookup();
  }
  if (frame === 4 && n) choose(n, { instant: true });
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
  if (play === "explore") {
    if (view.phone) {
      // A thumb drags the fog up and to the left past the lamp and lets go; then the gauge sinks the lamp.
      const steps = 14, dx = -9, dy = -12;
      for (let i = 0; i < steps; i++) after(100 + i * 30, () => { lamp.live = true; cam.pan(dx, dy, LAMP.depth, now()); });
      after(100 + steps * 30, () => cam.release(now()));
      for (let i = 0; i < 8; i++) after(1500 + i * 60, () => sinkTo(cam.z + 0.11, false));
    } else {
      // The lamp is carried across the fog from where it rests to two lights in turn; then the hand holds the
      // button and carries the lamp and the view together; then a scroll sinks both.
      const box = [view.w * 0.2, view.h * 0.22, view.w * 0.82, view.h * 0.75];
      const a = inView(box, new Set([sky.first.id])), b = a && inView(box, new Set([sky.first.id, a.id]));
      const path = [[view.w / 2, view.h / 2]];
      for (const r of [a, b]) if (r) { const q = project(r.p, cam, view.w, view.h); path.push([q[0] + 6, q[1] + 5]); }
      let t0 = 80;
      for (let k = 1; k < path.length; k++) {
        const [x0, y0] = path[k - 1], [x1, y1] = path[k];
        for (let i = 1; i <= 8; i++) after(t0 + i * 40, () => holdLamp(mix(x0, x1, ease(i / 8)), mix(y0, y1, ease(i / 8))));
        t0 += 8 * 40 + 380;
      }
      const end = path.at(-1), steps = 12, dx = -18, dy = -6;
      for (let i = 0; i < steps; i++) after(t0 + i * 30, () => { holdLamp(end[0] + dx * (i + 1), end[1] + dy * (i + 1)); cam.pan(dx, dy, LAMP.depth, now()); });
      after(t0 + steps * 30, () => cam.release(now()));
      for (let i = 0; i < 4; i++) after(t0 + 900 + i * 110, () => { lamp.live = true; cam.push(0.4); });
    }
  }
}
async function init() {
  const fonts = Promise.all(["400 32px 'Old Standard TT'", "italic 400 19px 'Old Standard TT'", "700 20px 'Old Standard TT'"].map((f) => document.fonts.load(f)));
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
    sky = memory(await wiki.at(saved), book);
    W = world(sky);
    glowBounds = { ...W.bounds };
    installWorld(null, false);
    cam.set(cam.start);
    if (!frame && !play) route(); else compose();
    stage();
  } else { ask(true); }
  // The page's own report, read by stability.mjs (the name is kept from fog-explore so the meter needs no change).
  window.fogExplore = {
    cam, info: () => draw?.info(),
    state: () => ({ entry: entry?.id ?? null, preview: previewId, hits: hits?.length ?? null, pose: cam.pose() }),
    project: (id) => positions.get(id) && project(positions.get(id), cam, view.w, view.h),
    lamp: () => ({ x: lamp.x, y: lamp.y, r: lamp.r, rim: lamp.rim, power: lamp.power }),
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
