import { Wiki, position } from "../../core/wiki.js";
import { href, parseRoute, seriesFromUrl } from "../../core/routes.js";
import { memory, escape, reading, clamp, ease, mix, related, who, depth } from "./memory.js";
import { search } from "./search.js";
import { world, lightAttributes, ties, project, curve, NEAR, KINDS, shapeOf } from "./field.js";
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
let wiki = new Wiki("../../data"), book, sky = null, W = null;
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

// ---------- the world and the render list ----------
const kind = (t) => t ? t[0].toUpperCase() + t.slice(1) : "Entry";
// At rest a name carries no caption: depth, the rings and the scale say when it was last mentioned.
function caption() { return ""; }
// How many ties the chosen entry draws, each ending on a labelled mark.
const tieCap = () => (view.phone ? 4 : 8);
// The key's mark for each kind, drawn as the renderer draws it (optics.js mark()).
function glyph(type) {
  const s = shapeOf(type);
  const body = [
    '<circle cx="8" cy="8" r="2.4" class="fill"/><path d="M8 1.5v13M1.5 8h13" class="ray"/>',
    [0, 1, 2, 3, 4, 5].map((i) => { const a = i * Math.PI / 3; return '<circle cx="' + (8 + 5 * Math.cos(a)).toFixed(2) + '" cy="' + (8 + 5 * Math.sin(a)).toFixed(2) + '" r="1.1" class="fill"/>'; }).join("") + '<circle cx="8" cy="8" r="1" class="fill"/>',
    '<rect x="3.6" y="3.6" width="8.8" height="8.8"/>',
    '<circle cx="8" cy="8" r="5"/>',
    '<path d="M8 2.4 13.6 8 8 13.6 2.4 8z"/>',
    '<path d="M8 2.6 13.4 12.4H2.6z" class="fill"/>',
  ][s];
  return '<svg class="mark" viewBox="0 0 16 16" aria-hidden="true">' + body + "</svg>";
}
function buildLights(rows) {
  const data = new Float32Array(rows.length * 12);
  rows.forEach((r, i) => {
    const o = i * 12, p = r.p;
    data[o] = p[0]; data[o + 1] = p[1]; data[o + 2] = p[2];
    data[o + 6] = r.a.size; data[o + 7] = r.a.power; data[o + 8] = r.a.warm; data[o + 9] = r.a.kind;
    data[o + 10] = r.a.shape; data[o + 11] = r.appear;
  });
  return data;
}
function glowSources(rows) {
  return rows.filter((r) => r.appear > 0).map((r) => ({
    p: r.p, warm: r.a.warm, r: 0.15 + 0.24 * r.L.imp + (r.a.kind === 2 ? 0.05 : 0),
    strength: r.a.power * r.appear * (r.a.kind === 2 ? 0.42 : 0.16) * (0.55 + 0.45 * r.a.warm),
  }));
}
// First visit: the chart is blank paper and haze around the question; no decoration, no story nodes.
function rimSources() { return []; }

// ---------- the depth rings: the chart's measured scale ----------
// Up to four round chapters, each at the depth of a light last mentioned in that chapter, so a light at or
// beyond a ring was last mentioned by that chapter. Rounder numbers win inside each depth window.
let rings = [];
const ringRadius = () => theme.scene.rings.radius[view.phone ? 0 : 1];
function ringMarks() {
  if (!sky || !W || !sky.list.length) return [];
  const written = [...sky.view.byChapter.keys()].sort((a, b) => a - b);
  const zOf = (c) => depth(written.filter((k) => k > c).length);
  const pos = sky.view.pos, oldest = written[0] ?? 1, zmax = W.bounds.zmax + 0.05;
  const rank = (c) => (c === oldest ? 4 : c % 100 === 0 ? 5 : c % 50 === 0 ? 4 : c % 10 === 0 ? 2 : 1);
  const cands = [];
  for (let c = Math.floor((pos - 1) / 5) * 5; c > oldest; c -= 5) cands.push({ c, z: zOf(c) });
  cands.push({ c: oldest, z: zOf(oldest) });
  const out = [];
  let last = 2.45;
  while (out.length < 4) {
    const lo = last + 0.3, hi = last + 1.15;
    const pool = cands.filter((m) => m.z >= lo && m.z <= Math.min(hi, zmax)).sort((a, b) => rank(b.c) - rank(a.c) || a.z - b.z);
    const pick = pool[0] ?? cands.filter((m) => m.z > hi && m.z <= zmax).sort((a, b) => a.z - b.z)[0];
    if (!pick) break;
    out.push({ ...pick, angle: -124 });
    last = pick.z;
  }
  return out;
}
function ringParams() {
  const z = new Float32Array(4), a = new Float32Array(4);
  const R = theme.scene.rings, span = Math.max(0.5, (W?.bounds.zmax ?? 4) - 2.05);
  rings.forEach((m, i) => { z[i] = m.z; a[i] = R.strength * mix(1, R.far, clamp((m.z - 2.05) / span)); });
  return { z, a, r: ringRadius() };
}
function installWorld(old, rewind) {
  rings = ringMarks();
  tickFor = "";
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
  rebuildTies(); retarget();
}
// No standing network: a line is drawn only from the entry the reader chose, so every line has a subject.
function networkBuffer() { return new Float32Array(0); }
function rebuildTies() {
  // The chosen light's most recent ties, revealed outwards. Pointing at a light draws none: a hub has hundreds.
  const parts = [];
  tiesNow = { samples: [], ends: [] };
  if (entry && W?.lights.has(entry.id) && !hits) {
    // Only ties whose far end lies in the open part of the screen once the camera has arrived, so every line ends
    // on a mark the reader can see and read; the card lists the rest.
    const dest = cam.mode === "flight" && cam.flight ? cam.flight.poseAt(1) : cam.mode === "spring" && cam.spring ? cam.spring : cam.pose();
    const at = { x: dest.x, y: dest.y, z: dest.z, f: cam.f }, box = openBox();
    if (!view.phone && !card.hidden) box[0] = Math.max(box[0], card.getBoundingClientRect().right - main.getBoundingClientRect().left + 40);
    const seen = (n) => {
      const q = project(W.lights.get(n.id).p, at, view.w, view.h);
      return !!q && q[2] > 0.3 && q[0] > box[0] && q[0] < box[2] && q[1] > box[1] && q[1] < box[3];
    };
    tiesNow = ties(sky, W, entry, { featured, limit: tieCap(), seen });
    parts.push(...tiesNow.samples.map((s) => ({ ...s, group: 0 })));
  }
  if (rims && asking) parts.push(...rims.map((r, i) => ({ p: r.p, t: [0, 0, 0], s: r.s, level: r.level, strong: true, near: 0, group: 1, warm: r.warm, rim: true })));
  if (!draw) { flatDirty = true; return; }
  // Ink ties are drawn as dense dots: the chosen ties close enough to read as a continuous engraved line, the
  // hovered ones as a dotted line.
  const dense = [];
  for (const s of parts) {
    const n = s.rim ? 1 : s.group ? 2 : 4;
    for (let j = n - 1; j >= 1; j--) {
      const f = j / n;
      dense.push({ ...s, p: [s.p[0] - s.t[0] * f, s.p[1] - s.t[1] * f, s.p[2] - s.t[2] * f] });
    }
    dense.push(s);
  }
  parts.length = 0; parts.push(...dense);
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
  if (hits) {
    target.fill(hits.length ? 0.3 : 1);
    hits.forEach((n, i) => set(n.id, i < 6 ? 3 : 2.2));
  }
  if (entry && !hits) {
    set(entry.id, 2.8);
    // Only the far ends of the drawn ties brighten.
    for (const { n } of tiesNow.ends) { const i = index.get(n.id); if (i !== undefined) target[i] = Math.max(target[i], 1.45); }
  }
  const hv = previewId && sky?.byId.get(previewId);
  if (hv) {
    const i = index.get(hv.id);
    if (i !== undefined) target[i] = Math.max(target[i], 2.4);
  }
  boostMoving = true;
}

// ---------- the preview card ----------
let previewTimer = 0;
function setPreview(id, by) {
  clearTimeout(previewTimer);
  if (!id && !previewId) return;
  if (id && (asking || busy || !sky)) return;
  if (id === previewId && by === previewBy) return;
  previewId = id; previewBy = id ? by : null;
  const el = $("preview"), lead = $("leader");
  if (!id) { el.classList.remove("on"); lead.classList.remove("on", "drawn"); el.dataset.id = ""; rebuildTies(); retarget(); return; }
  const n = sky.byId.get(id), e = n.e;
  el.dataset.id = id;
  el.classList.toggle("touch", by === "touch");
  el.innerHTML = '<strong>' + escape(e.name) + '</strong>' +
    '<span class="last">' + glyph(e.type) + '<span class="kind">' + escape(kind(e.type)) + '</span>, last mentioned in chapter ' + e.lastSeen + '</span>' +
    '<span class="who">' + escape(who(sky.view, e)) + '</span>' +
    (by === "touch" ? '<span class="open">Open entry</span>' : "");
  el.hidden = false;
  previewAt = now();
  side = null;
  // The leader draws itself from the star to the label, then the label appears.
  lead.classList.remove("drawn");
  lead.classList.add("on");
  placePreview();
  void lead.getBoundingClientRect();
  lead.classList.add("drawn");
  el.classList.add("on");
  rebuildTies(); retarget();
}
function schedulePreviewEnd() {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(() => setPreview(null), 140);
}
// The annotation: a small circle round the star, a hairline leader out at 45 degrees, a short shoulder, and the
// label beside it. The side is chosen once per annotation (up-right first) and kept while it still fits.
let side = null;
function placePreview() {
  const el = $("preview"), lead = $("leader");
  if (!previewId) return;
  const p = positions.get(previewId), q = p && project(p, cam, view.w, view.h);
  if (!q || q[2] < 0.3) { el.style.visibility = lead.style.visibility = "hidden"; return; }
  el.style.visibility = lead.style.visibility = "";
  const w = el.offsetWidth, h = el.offsetHeight, reach = view.phone ? 30 : 42, shoulder = 16, ring = 10;
  const top = $("title").getBoundingClientRect().bottom - main.getBoundingClientRect().top + 8;
  const bottom = view.h - (view.phone ? 150 : 96);
  // Diagonal sides end in a shoulder beside the label; straight up or down (first on a phone) end at its edge.
  const place = ([sx, sy]) => {
    if (!sx) {
      const ey = q[1] + sy * (reach + 8), x = clamp(q[0] - w / 2, 10, view.w - w - 10), y = sy < 0 ? ey - h : ey;
      return { ex: q[0], ey, x, y, fits: y > top && y + h < bottom && q[0] > x + 8 && q[0] < x + w - 8 };
    }
    const ex = q[0] + sx * reach, ey = q[1] + sy * reach, kx = ex + sx * shoulder;
    const x = sx > 0 ? kx + 6 : kx - 6 - w, y = ey - 17;
    return { ex, ey, kx, x, y, fits: x > 10 && x + w < view.w - 10 && y > top && y + h < bottom };
  };
  const sides = view.phone ? [[0, -1], [0, 1], [1, -1], [-1, -1], [1, 1], [-1, 1]] : [[1, -1], [-1, -1], [1, 1], [-1, 1], [0, -1], [0, 1]];
  let at = side && place(side);
  if (!at?.fits) {
    side = sides.find((s) => place(s).fits) ?? sides[0];
    at = place(side);
  }
  let { x, y } = at;
  x = clamp(x, 10, view.w - w - 10); y = clamp(y, Math.min(top, bottom - h), bottom - h);
  el.style.left = Math.round(x) + "px"; el.style.top = Math.round(y) + "px";
  const len = Math.hypot(side[0], side[1]), ux = side[0] / len, uy = side[1] / len;
  const sx = q[0] + ux * ring, sy = q[1] + uy * ring;
  const ky = at.ey + (y - at.y);
  lead.querySelector("circle").setAttribute("cx", q[0].toFixed(1));
  lead.querySelector("circle").setAttribute("cy", q[1].toFixed(1));
  lead.querySelector("path").setAttribute("d", side[0]
    ? `M${sx.toFixed(1)} ${sy.toFixed(1)}L${at.ex.toFixed(1)} ${ky.toFixed(1)}H${(side[0] > 0 ? x - 4 : x + w + 4).toFixed(1)}`
    : `M${sx.toFixed(1)} ${sy.toFixed(1)}V${(side[1] < 0 ? y + h + 3 : y - 3).toFixed(1)}`);
}

// ---------- reading ----------
function read() {
  const n = entry;
  card.hidden = !n || asking || !!hits;
  if (card.hidden) { $("read").replaceChildren(); return; }
  const { e } = n;
  const alias = e.aliases.length ? '<p class="alias">' + (e.nameSince && e.aliases.length === 1 ? "First known as " : "Also known as ") + e.aliases.map((a) => escape(a.name)).join(", ") + "</p>" : "";
  const title = "<h1>" + escape(e.name) + "</h1>" + alias +
    '<div class="dates"><span class="kind">' + glyph(e.type) + escape(kind(e.type)) + '</span><span>First in chapter <em>' + e.intro + '</em></span><span>Last in chapter <em>' + e.lastSeen + "</em></span></div>";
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
  $("scale").hidden = asking || !sky;
  $("results").hidden = $("dismiss").hidden = !hits;
  $("gap").hidden = asking || !sky?.gap;
  if (sky) {
    $("chapter").querySelector("strong").textContent = sky.view.pos;
    // The key: the mark of each kind in the reader's view, in the key's fixed order. Depth is keyed by the
    // rings and the scale.
    const present = KINDS.filter((k) => sky.list.some((n) => n.e.type === k));
    if ($("key").dataset.kinds !== present.join()) {
      $("key").dataset.kinds = present.join();
      $("key").innerHTML = present.map((k) => "<li>" + glyph(k) + "<span>" + kind(k) + "</span></li>").join("");
    }
    $("gap").textContent = (sky.latest < sky.view.pos ? "Wiki through " + sky.latest + ". " : "") + sky.gap + " not written yet";
    ticks();
  }
  read();
  rebuildTies(); retarget();
}

// ---------- the camera's goals ----------
// The open part of the screen, beside the card or the results.
function openBox() {
  const { w, h, phone } = view;
  const header = $("title").getBoundingClientRect().bottom - main.getBoundingClientRect().top;
  if (phone) {
    const top = Math.max(header + 24, h * 0.12);
    const below = !card.hidden ? card : hits ? $("lookup") : $("scale").hidden ? null : $("scale");
    const bottom = (below ? below.getBoundingClientRect().top : h * 0.8) - main.getBoundingClientRect().top - 30;
    return [36, top, w - 50, Math.max(top + 80, bottom)];
  }
  const left = (!card.hidden || hits ? $("lookup").getBoundingClientRect().right - main.getBoundingClientRect().left : 0) + 70;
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
// Where the reader was before a lookup or an entry moved the camera. Closing goes back there, unless the
// reader moved the view in the meantime.
// The names on show then come back too: names a selection brought in are dropped, now and when the flight ends.
let returnTo = null, movedSince = false, restNames = null, settleNames = null;
function holdReturn() {
  if (returnTo) return;
  returnTo = cam.mode === "flight" && cam.flight ? cam.flight.poseAt(1) : cam.mode === "spring" && cam.spring ? { ...cam.spring } : cam.pose();
  // Still flying back from the last one: the names to come back to are that view's, not the ones in passing.
  restNames = settleNames ?? labels.showing();
  settleNames = null;
  movedSince = false;
}
function goBack() {
  const to = returnTo, names = restNames;
  returnTo = restNames = null;
  if (!to || movedSince) return;
  labels.restore(names);
  if (Math.hypot(cam.x - to.x, cam.y - to.y, cam.z - to.z) > 0.01) { cam.flyTo(to); settleNames = names; }
}
function userMoved() { movedSince = true; }
function choose(n, { along = null, instant = false } = {}) {
  if (busy || !sky) return;
  if (n && !instant) holdReturn();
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
    // The camera's destination is known now: choose the ties again for what will be in view there.
    rebuildTies(); retarget();
  } else if (previous || searching) goBack();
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
  // Set like an atlas index: the spelling, dot leaders, the chapter of last mention; an alias points on with
  // "see" to the name the entry goes by now.
  $("results").innerHTML = results.slice(0, 60).map(({ name, pages }) =>
    pages.map(({ e, id }) => '<button data-id="' + escape(id) + '"><span class="entry"><strong>' + escape(name) + "</strong>" +
      (e.name !== name ? ' <i>see</i> <span class="see">' + escape(e.name) + "</span>" : pages.length > 1 ? ' <i>' + escape(e.type) + ", from chapter " + e.intro + "</i>" : "") +
      '</span><span class="leaders" aria-hidden="true"></span><em>' + e.lastSeen + "</em></button>").join("")
  ).join("") || "<p>No name like that through chapter " + sky.view.pos + ".</p>";
  $("results").scrollTop = 0;
}
function lookup() {
  if (busy || !sky || asking) return;
  notice(); setPreview(null);
  holdReturn();
  displayResults(); compose();
  frameHits();
}
function dismiss() { leaveSearch(); compose(); if (!entry) goBack(); }
function ask(on) {
  notice(); leaveSearch(); setPreview(null);
  asking = on; $("num").value = sky?.view.pos ?? "";
  if (on) { cam.set(cam.start); rims = rimSources(); returnTo = restNames = settleNames = null; }
  compose();
  if (draw && on && !sky) draw.setGlow(bakeGlow(rims.map((r) => ({ p: r.p, r: 0.42, strength: 0.32 * r.level, warm: r.warm })), { xmax: 2.2, ymax: 1.6, zmin: 2.05, zmax: 4.6 }), false);
  if (on && sky) { $("num").focus({ preventScroll: true }); $("num").select(); }
}
function showMode(to) {
  if (!entry || busy) return;
  mode = mode === to ? "facts" : to;
  featured = null;
  read(); rebuildTies(); retarget();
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
  for (const id of ["read", "results", "key", "gap", "ties", "flat", "ticks", "segments", "at"]) $(id).replaceChildren();
  $("key").dataset.kinds = "";
  for (const el of ringEls) { el.textContent = ""; el.style.visibility = "hidden"; }
  rings = [];
  $("chapter").querySelector("strong").textContent = "";
  labels.clear();
  setPreview(null);
  history.replaceState(null, "", href.recap());
}
async function load(n, save) {
  if (busy) return;
  busy = true;
  returnTo = restNames = settleNames = null;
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

// ---------- the depth gauge ----------
let tickFor = "";
function depthOf(chapter) { const k = sky.ages.get(chapter); return k === undefined ? null : 2.05 + 1.08 * Math.log1p(k / 3.4); }
function chapterAt(z) {
  const k = Math.max(0, Math.round(3.4 * (Math.exp((z - 2.05) / 1.08) - 1)));
  const chapters = sky.view.chapters;
  return chapters[Math.max(0, chapters.length - 1 - k)]?.chapter ?? chapters[0]?.chapter;
}
// The scale bar: depth in chapters, linear in the world's depth, so the chapters fall on it like a slide rule's
// log scale. Divisions alternate ink and paper between the rings; the mark is where the eye is looking.
function railSpan() { return [NEAR, Math.max(NEAR + 0.5, W.bounds.zmax)]; }
const along = (z) => { const [z0, z1] = railSpan(); return clamp((z - z0) / (z1 - z0)); };
let rulerWidth = 1;
function ticks() {
  if (!sky || !W) return;
  const key = sky.view.pos + ":" + view.w + ":" + rings.map((r) => r.c).join();
  if (key === tickFor) return;
  tickFor = key;
  rulerWidth = $("ruler").offsetWidth || 1;
  const oldest = [...sky.view.byChapter.keys()].reduce((a, b) => Math.min(a, b), sky.view.pos);
  const marks = [{ c: sky.view.pos, z: NEAR }, ...rings];
  if (W.bounds.zmax - (marks.at(-1).z) > 0.12) marks.push({ c: oldest, z: W.bounds.zmax });
  let seg = "", tick = "", lastX = -99;
  marks.forEach((m, i) => {
    const x = along(m.z);
    if (i < marks.length - 1) seg += '<b class="' + (i % 2 ? "open" : "fill") + '" style="left:' + (x * 100).toFixed(2) + "%;width:" + ((along(marks[i + 1].z) - x) * 100).toFixed(2) + '%"></b>';
    const px = x * rulerWidth;
    if (px - lastX < 34 && i !== marks.length - 1) return;
    if (px - lastX < 34) tick = tick.replace(/<span[^>]*>[^<]*<\/span>$/, "");
    lastX = px;
    tick += '<span style="left:' + (x * 100).toFixed(2) + '%">' + m.c + "</span>";
  });
  $("segments").innerHTML = seg;
  $("ticks").innerHTML = tick;
}
let shownChapter;
function gauge() {
  if (!sky || !W) return;
  const focus = cam.z + 2.05;
  const mx = (along(focus) * rulerWidth).toFixed(1);
  $("mark").style.transform = `translate3d(${mx}px,0,0)`;
  // The chapter the eye is looking back to rides on the mark; at now the mark sits on the reader's chapter.
  $("at").style.transform = `translate3d(${mx}px,0,0)`;
  const home = cam.z < 0.25;
  const c = home ? null : chapterAt(focus);
  if (c !== shownChapter) {
    shownChapter = c;
    $("at").textContent = c === null ? "" : c;
    $("ruler").setAttribute("aria-valuetext", c === null ? "Now, chapter " + sky.view.pos : "About chapter " + c);
  }
  // The dot in the Now circle is the view's place across the chart: centred at the start, on the rim at an edge.
  const L = cam.limits(), dot = $("now").querySelector(".dot");
  const dx = 12 + 5.2 * clamp(cam.x / L.bx, -1, 1), dy = 12 + 5.2 * clamp(cam.y / L.by, -1, 1);
  if (dot.dataset.at !== dx.toFixed(1) + dy.toFixed(1)) {
    dot.dataset.at = dx.toFixed(1) + dy.toFixed(1);
    dot.setAttribute("cx", dx.toFixed(2)); dot.setAttribute("cy", dy.toFixed(2));
  }
  const away = Math.hypot(cam.x - cam.start.x, cam.y - cam.start.y, cam.z - cam.start.z) > 0.12;
  $("now").classList.toggle("here", !away);
}
function glide(z) { userMoved(); const L = cam.limits(); cam.follow({ x: cam.x, y: cam.y, z: clamp(z, L.zmin, L.zmax) }); }
// - and +: one ring nearer to now, or one ring further back.
function stepRing(dir) {
  if (!sky || !W || busy || asking) return;
  setPreview(null);
  const focus = (cam.mode === "spring" && cam.spring ? cam.spring.z : cam.z) + 2.05;
  const stops = [NEAR, ...rings.map((r) => r.z), W.bounds.zmax].filter((z, i, a) => i === 0 || z - a[i - 1] > 0.05);
  // The phone starts a little before the near plane, so "deeper" counts from whichever is further.
  const goal = dir > 0 ? stops.find((z) => z > Math.max(focus, NEAR) + 0.06) ?? stops.at(-1) : [...stops].reverse().find((z) => z < focus - 0.06) ?? NEAR;
  if (goal <= NEAR + 1e-6) backToNow();
  else glide(goal - 2.05);
}
function rulerAt(e) {
  const r = $("ruler").getBoundingClientRect(), [z0, z1] = railSpan();
  glide(z0 + clamp((e.clientX - r.left) / Math.max(1, r.width)) * (z1 - z0) - 2.05);
}

// ---------- the ring labels: "last mentioned by 270" on the shallowest ring ahead, "by 250" on the rest ----------
const ringEls = [];
let ringBoxes = [];
function placeRings() {
  ringBoxes = [];
  const root = $("rings");
  while (ringEls.length < rings.length) { const el = document.createElement("span"); el.className = "ring"; root.append(el); ringEls.push(el); }
  let first = true;
  const header = $("title").getBoundingClientRect().bottom - main.getBoundingClientRect().top + 6;
  const blocked = [obstacleOf($("scale"), 6), obstacleOf($("lookup"), 6), obstacleOf($("chapter"), 6), !card.hidden && obstacleOf(card, 10)].filter(Boolean);
  // An open annotation hides the legends it covers rather than moving them: the chart stays put.
  const note = $("preview").classList.contains("on") ? obstacleOf($("preview"), 2) : null;
  ringEls.forEach((el, i) => {
    const m = rings[i], d = m ? m.z - cam.z : -1;
    if (!m || !sky || asking || d < 0.3) { el.style.visibility = "hidden"; return; }
    // The first legend actually on screen carries the phrase; the others are bare chapter numbers.
    const text = first ? "Last mentioned by " + m.c : String(m.c);
    if (el.textContent !== text) { el.textContent = text; el.dataset.w = ""; }
    if (!el.dataset.w) { el.dataset.w = el.offsetWidth; el.dataset.h = el.offsetHeight; }
    const w = Number(el.dataset.w), h = Number(el.dataset.h);
    const F = cam.f * view.h / d, cx = view.w / 2 - cam.x * F, cy = view.h / 2 - cam.y * F, rad = ringRadius() * F;
    let spot = null;
    // Upper left first, so the legends line up along one radius like the figures on a scale.
    for (const a of [m.angle, -124, -112, -136, -100, -148, -88, -160, 180, -60, 124, 60]) {
      const t = a * Math.PI / 180, x = cx + Math.cos(t) * rad - w / 2, y = cy + Math.sin(t) * rad - h / 2;
      const box = [x, y, w, h];
      if (x < 8 || x + w > view.w - 8 || y < header || y + h > view.h - 8) continue;
      if (blocked.some((o) => overlap(box, o, 4)) || ringBoxes.some((o) => overlap(box, o, 6))) continue;
      spot = box; m.angle = a; break;
    }
    if (!spot) { el.style.visibility = "hidden"; return; }
    first = false;
    ringBoxes.push(spot);
    el.style.visibility = "visible";
    el.style.opacity = (note && overlap(spot, note, 0) ? 0 : smoothstepJs(0.3, 0.8, d)).toFixed(3);
    el.style.transform = `translate3d(${Math.round(spot[0])}px,${Math.round(spot[1])}px,0)`;
  });
}
const smoothstepJs = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const overlap = (a, b, pad) => a[0] < b[0] + b[2] + pad && a[0] + a[2] + pad > b[0] && a[1] < b[1] + b[3] + pad && a[1] + a[3] + pad > b[1];
function obstacleOf(el, pad = 0) {
  if (!el || el.hidden || !el.offsetWidth) return null;
  const r = el.getBoundingClientRect(), m = main.getBoundingClientRect();
  return [r.x - m.left - pad, r.y - m.top - pad, r.width + 2 * pad, r.height + 2 * pad];
}

// ---------- the frame loop ----------
let last = now(), raf = 0, frameCount = 0;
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
  placeRings();
  if (settleNames && cam.mode === "free") { if (!movedSince) labels.restore(settleNames); settleNames = null; }
  placeNames(dt);
  placePreview();
  gauge();
  if (draw) {
    try {
      const m = draw.draw({ cam, w: view.w, h: view.h, time: 0, twinkle: 0, reveal, rings: asking ? null : ringParams(), depthEnd: (W?.bounds.zmax ?? 4.6) + 1.2 });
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
  add($("title"), 6); add($("chapter"), 4); add($("gap"), 4); add($("lookup")); add($("scale"), 6);
  for (const b of ringBoxes) out.push([b[0] - 4, b[1] - 2, b[2] + 8, b[3] + 4]);
  // Names keep clear of the card, so the names at the ends of the chosen ties find room beside it.
  if (!card.hidden) add(card, 8);
  if (asking) add($("ask"), 10);
  return out;
}
// The annotation lies over the chart only while the pointer rests: names under it are hidden where they stand,
// so the chart is the same picture again when it goes.
function covers() {
  const out = [], m = main.getBoundingClientRect();
  const add = (el, pad) => { const r = el.getBoundingClientRect(); out.push([r.x - m.left - pad, r.y - m.top - pad, r.width + 2 * pad, r.height + 2 * pad]); };
  if (previewId && $("preview").style.visibility !== "hidden") add($("preview"), 6);
  return out;
}
function placeNames(dt) {
  if (!sky || asking) { labels.update({ lights: [], forced: new Map(), skip: new Set(), obstacles: [], w: view.w, h: view.h, dt, limit: 0, project: () => null }); return; }
  const forced = new Map();
  // Captions only where they add something: the spelling a search matched, when it is not the entry's name.
  if (hits) hits.slice(0, 8).forEach((n, i) => {
    const spelling = results.find((r) => r.pages.includes(n))?.name;
    forced.set(n.id, { bonus: 40 - i, caption: spelling && spelling !== n.e.name ? spelling : "", big: i === 0 });
  });
  if (entry && !hits) {
    forced.set(entry.id, { bonus: 60, caption: "", big: true });
    tiesNow.ends.forEach(({ n }, i) => forced.set(n.id, { bonus: 8 - i * 0.5, caption: "" }));
    if (via) forced.set(via.id, { bonus: 20, caption: "" });
    if (featured) forced.set(featured.id, { bonus: 30, caption: "" });
  }
  labels.update({
    lights: labelLights, forced, skip: new Set(), hide: new Set(previewId ? [previewId] : []), covers: covers(),
    obstacles: obstacles(), w: view.w, h: view.h, dt,
    limit: view.phone ? 12 : 30, project: (p) => project(p, cam, view.w, view.h), instant: still || reduced(),
    hot: featured?.id ?? null,
  });
}

// ---------- without WebGL ----------
function flat() {
  if (!sky && !asking) return;
  const { w, h } = view, xy = (p) => project(p, cam, w, h);
  const T = theme.chrome;
  let svg = "";
  // The rings, as plain circles on the paper.
  for (const m of asking ? [] : rings) {
    const d = m.z - cam.z;
    if (d < 0.3) continue;
    const F = cam.f * h / d;
    svg += '<circle cx="' + (w / 2 - cam.x * F).toFixed(1) + '" cy="' + (h / 2 - cam.y * F).toFixed(1) + '" r="' + (ringRadius() * F).toFixed(1) + '" fill="none" stroke="' + T.inkFaint + '" stroke-width="1" opacity=".5"/>';
  }
  for (const s of tiesNow.samples) {
    if (s.s > reveal) continue;
    const q = xy(s.p);
    if (q) svg += '<circle cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="1.1" fill="' + T.blue + '" opacity=".8"/>';
  }
  for (const r of list) {
    const q = xy(r.p);
    if (!q || q[2] < 0.3 || q[0] < -10 || q[0] > w + 10 || q[1] < -10 || q[1] > h + 10) continue;
    const i = index.get(r.id), b = boost[i] ?? 1;
    const size = clamp(r.a.size * h * cam.f / q[2] * 1.2 * Math.sqrt(b), 1, 7);
    svg += flatMark(r.a.shape, q[0], q[1], size, b > 2.5 ? T.blue : T.ink, clamp(r.a.power * 0.6 * b * r.appear / Math.sqrt(q[2] / 2), 0.15, 1));
  }
  $("flat").innerHTML = svg;
}
// The key's marks without WebGL, as SVG (the same construction as optics.js mark()).
function flatMark(s, x, y, size, ink, op) {
  const f = (v) => v.toFixed(1), o = ' opacity="' + op.toFixed(2) + '"';
  if (!s) return '<circle cx="' + f(x) + '" cy="' + f(y) + '" r="' + f(size) + '" fill="' + ink + '"' + o + "/>";
  const R = clamp(size * 1.25 + 1.6, 3, 6);
  const line = ' fill="none" stroke="' + ink + '" stroke-width="1"' + o;
  if (s === 1) return [0, 1, 2, 3, 4, 5].map((k) => '<circle cx="' + f(x + R * Math.cos(k * Math.PI / 3)) + '" cy="' + f(y + R * Math.sin(k * Math.PI / 3)) + '" r="1.1" fill="' + ink + '"' + o + "/>").join("") +
    '<circle cx="' + f(x) + '" cy="' + f(y) + '" r="1" fill="' + ink + '"' + o + "/>";
  if (s === 2) return '<rect x="' + f(x - R * 0.82) + '" y="' + f(y - R * 0.82) + '" width="' + f(R * 1.64) + '" height="' + f(R * 1.64) + '"' + line + "/>";
  if (s === 3) return '<circle cx="' + f(x) + '" cy="' + f(y) + '" r="' + f(R) + '"' + line + "/>";
  if (s === 4) return '<path d="M' + f(x) + " " + f(y - R * 1.1) + "L" + f(x + R * 1.1) + " " + f(y) + "L" + f(x) + " " + f(y + R * 1.1) + "L" + f(x - R * 1.1) + " " + f(y) + 'Z"' + line + "/>";
  return '<path d="M' + f(x) + " " + f(y - R * 0.95) + "L" + f(x + R * 1.07) + " " + f(y + R * 0.92) + "L" + f(x - R * 1.07) + " " + f(y + R * 0.92) + 'Z" fill="' + ink + '"' + o + "/>";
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
function nearest(x, y, radius, byName = true, keep = previewId) {
  // A name under the pointer counts as its light. keep: the hovered light still owns the spot of its hidden
  // name, so the hover does not flicker; a tap passes null, since the finger can only aim at what it sees.
  const named = byName ? labels.at(x, y, keep) : null;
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
function onScene(e) { return !e.target.closest("button:not(.name),input,article,aside,form,#preview,#scale"); }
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
  $("deeper").onclick = () => stepRing(1);
  $("shallower").onclick = () => stepRing(-1);
  // The scale bar: press or drag along it to travel to that depth.
  let ruling = null;
  $("ruler").onpointerdown = (e) => {
    if (!sky || busy || asking) return;
    ruling = e.pointerId;
    $("ruler").setPointerCapture(e.pointerId);
    setPreview(null);
    rulerAt(e);
  };
  $("ruler").onpointermove = (e) => { if (ruling === e.pointerId) rulerAt(e); };
  $("ruler").onpointerup = $("ruler").onpointercancel = (e) => { if (ruling === e.pointerId) ruling = null; };
  $("ruler").onkeydown = (e) => {
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (step) { e.preventDefault(); stepRing(step); }
  };
  $("preview").onclick = () => { const n = sky?.byId.get(previewId); if (n) choose(n); };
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
      if (row) setPreview(row.id, "mouse");
      else if (previewBy === "mouse") schedulePreviewEnd();
      return;
    }
    if (drag.pinch !== undefined && pointers.size >= 2) {
      userMoved();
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
    if (!drag.moved) { drag.moved = true; userMoved(); if (previewBy === "mouse") setPreview(null); }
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
      // A second tap on the light that is showing its preview opens the full card, but only when that light is
      // the nearest one to the finger: a tap on a neighbour previews the neighbour.
      const q = positions.get(previewId) && project(positions.get(previewId), cam, view.w, view.h);
      const near = nearest(x, y, 30, true, null);
      if (q && Math.hypot(q[0] - x, q[1] - y) < 44 && (!near || near.id === previewId)) return choose(sky.byId.get(previewId));
    }
    const row = d.type === "mouse" ? nearest(x, y, 24) : nearest(x, y, 30, true, null);
    if (row) return pickLight(row.L.n, d.type === "mouse" ? "click" : "tap");
    if (previewId && previewBy === "touch") return setPreview(null);
    if (hits) return dismiss();
  };
  main.onpointerup = end;
  main.onpointercancel = end;
  main.onpointerleave = (e) => { if (e.pointerType === "mouse" && previewBy === "mouse" && !drag) schedulePreviewEnd(); };
  main.addEventListener("wheel", (e) => {
    if (!sky || asking || busy) return;
    if (e.target.closest("article,#results,form")) return;
    e.preventDefault();
    userMoved();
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
      else if (previewId) setPreview(null);
      else if (entry) choose(null);
      else notice();
      return;
    }
    const typing = e.target.closest?.("input,textarea,#read,#results,form,#ruler") || e.ctrlKey || e.metaKey || e.altKey;
    if (e.key === "/" && !asking && e.target !== input && !e.ctrlKey && !e.metaKey) { e.preventDefault(); input.focus({ preventScroll: true }); return; }
    if (typing || asking) return;
    if (keyDir[e.key] || e.key === "PageDown" || e.key === "PageUp" || e.key === "Home") userMoved();
    if (keyDir[e.key]) { e.preventDefault(); cam.held.add(keyDir[e.key]); if (cam.mode !== "free") cam.stop(); return; }
    // + and - step a ring, like the buttons on the scale bar; the page keys glide.
    const ringKeys = { "+": 1, "=": 1, "-": -1, "_": -1 };
    if (ringKeys[e.key] !== undefined) { e.preventDefault(); stepRing(ringKeys[e.key]); return; }
    const depthKeys = { PageDown: 0.9, PageUp: -0.9 };
    if (depthKeys[e.key] !== undefined) { e.preventDefault(); cam.push(depthKeys[e.key]); return; }
    if (e.key === "Home") { e.preventDefault(); backToNow(); }
  });
  addEventListener("keyup", (e) => { if (keyDir[e.key]) cam.held.delete(keyDir[e.key]); });
  addEventListener("blur", () => cam.held.clear());
  for (const name of ["pointerdown", "keydown", "input", "wheel"]) addEventListener(name, () => demo++, true);
}
function backToNow() { userMoved(); setPreview(null); cam.flyTo(cam.start); }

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
// A light in clear view of the start pose, to point at: the most important one inside the box that no more
// important light crowds (so the drawn annotation cannot be mistaken for a neighbour's).
function inView(box, not = new Set(), room = 64) {
  const seen = list.map((o) => [o, project(o.p, cam, view.w, view.h)]).filter(([, q]) => q);
  let best = null;
  for (const [r, q] of seen) {
    if (not.has(r.id) || q[0] < box[0] || q[0] > box[2] || q[1] < box[1] || q[1] > box[3]) continue;
    if (seen.some(([o, p]) => o !== r && o.L.imp >= r.L.imp && Math.hypot(p[0] - q[0], p[1] - q[1]) < room)) continue;
    if (!best || r.L.imp > best.L.imp) best = r;
  }
  return best;
}
function stage() {
  if (!sky) return;
  const n = example();
  if (frame === 2) {
    const box = view.phone ? [60, view.h * 0.3, view.w - 60, view.h * 0.55] : [view.w * 0.52, view.h * 0.3, view.w * 0.8, view.h * 0.62];
    const r = inView(box, new Set([sky.first.id]));
    if (r) { setPreview(r.id, view.phone ? "touch" : "mouse"); if (!view.phone) pointAt(r.id); }
  }
  if (frame === 3 && n) {
    // A few letters of the example's earlier name, typed into the index; the camera frames the matches at once.
    input.value = (n.e.aliases[0]?.name ?? n.e.name).slice(0, 4);
    lookup();
    if (cam.mode === "spring" && cam.spring) cam.set(cam.spring);
  }
  if (frame === 4 && n) { choose(n, { instant: true }); reveal = 1; }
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
    // A drag to the left and up, let go with momentum; then + on the scale bar twice (one ring further back
    // each time), and the Now mark to come back.
    const steps = 14, dx = view.phone ? -15 : -26, dy = view.phone ? -5 : -7;
    for (let i = 0; i < steps; i++) after(120 + i * 28, () => cam.pan(dx, dy, 2.6, now()));
    after(120 + steps * 28, () => cam.release(now()));
    after(1300, () => $("deeper").click());
    after(2500, () => $("deeper").click());
    after(3900, () => $("now").click());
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
  const q = project(positions.get(id), cam, view.w, view.h);
  if (!q) return;
  el.hidden = false;
  el.style.transform = `translate3d(${q[0] + 5}px,${q[1] + 4}px,0)`;
}
async function init() {
  const fonts = Promise.all(["400 32px 'EB Garamond'", "italic 400 19px 'EB Garamond'"].map((f) => document.fonts.load(f)));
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
  window.fogExplore = { cam, info: () => draw?.info(), state: () => ({ entry: entry?.id ?? null, preview: previewId, hits: hits?.length ?? null, pose: cam.pose(), ties: tiesNow.ends.length, tieEnds: tiesNow.ends.map((t) => t.n.id) }), project: (id) => positions.get(id) && project(positions.get(id), cam, view.w, view.h) };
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
