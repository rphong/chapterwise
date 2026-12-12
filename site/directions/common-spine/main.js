// The Common Spine (sketch). When two character stories cite the same fact, the wiki binds them into one book
// at that fact: the fact is the spine, printed once and flat; each story is a wing. Turn a wing down to read
// that story while the fact stays put; keep your story still and rebind it at another of its sources, and a
// different story rises opposite. All story text comes through site/core/wiki.js. The pairs are real: they
// come from inverting the citation (basis) lists of the pieces in the reader's view. The page turn is staged.
import { Wiki, position } from "../../core/wiki.js";
import { seriesFromUrl } from "../../core/routes.js";
import { synopsisFor, renderRefs, rangeText, weight } from "../../core/gate.js";
import { makeBook, crossSection } from "./book.js";

const qs = new URLSearchParams(location.search);
const fArg = qs.get("frame");
const FRAME = fArg === "first" ? "first" : [1, 2, 3, 4].includes(Number(fArg)) ? Number(fArg) : 0;
const sid = seriesFromUrl(location.search, "lotm");
const W = window.innerWidth;
const H = window.innerHeight;
const PHONE = W < 760;
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
const deg = Math.PI / 180;
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
const fmt = (n) => Number(n).toLocaleString("en-US");
const flatEl = document.querySelector("#flat");
const chromeEl = document.querySelector("#chrome");
const fallbackEl = document.querySelector("#fallback");
const canvas = document.querySelector("#gl");
const C = { ultra: "#1f3be0", deep: "#1530b8", void: "#0a1250", white: "#ffffff", ink: "#0a1250" };
const FONT = '"Newsreader", serif';

const wiki = new Wiki("../../data");
const plainBook = (hash = "") => `../../book.html?series=${encodeURIComponent(sid)}${hash}`;
let manifest = null;
let view = null;

// ---------------------------------------------------------------- the wiki's words
const link = (e, label) => `<a href="${plainBook(`#/e/${encodeURIComponent(e.id)}`)}">${esc(label)}</a>`;
const rich = (t) => renderRefs(t, view, link, esc);
const plain = (t) => renderRefs(t, view, (e, label) => label, (s) => s);
const HONORIFIC = new Set(["miss", "mr", "mr.", "mrs", "mrs.", "ms", "ms.", "sir", "lady", "dr", "dr.", "baronet", "the"]);
function shortName(e) {
  const w = e.name.split(/\s+/);
  return w.length < 2 || HONORIFIC.has(w[0].toLowerCase()) ? e.name : w[0];
}
const poss = (name) => (/s$/i.test(name) ? `${name}'` : `${name}'s`);
const spanOf = (p) => (p.from === p.to ? `${p.from}` : `${p.from}–${p.to}`);
function unwrittenText() {
  const parts = [];
  if (view?.missing.length) parts.push(rangeText(view.missing));
  const pos = view?.pos ?? 0;
  if (manifest && pos > manifest.extracted_through) {
    const a = manifest.extracted_through + 1;
    parts.push(a === pos ? `${a}` : `${a}–${pos}`);
  }
  return parts.length ? `${parts.join(", ")} not written yet` : "";
}

// Invert the citation lists: fact id -> every whole piece in the view that cites it, with its position.
function invert() {
  const inv = new Map();
  for (const e of view.entities.values()) {
    for (const p of synopsisFor(e).pieces) {
      p.basis.forEach((id, i) => {
        if (!view.facts.has(id)) return; // only resolved citations can bind
        if (!inv.has(id)) inv.set(id, []);
        inv.get(id).push({ e, p, at: i + 1, of: p.basis.length });
      });
    }
  }
  return inv;
}
function junction(inv, factId, L, R) {
  const all = inv.get(factId) ?? [];
  return { fact: view.facts.get(factId), L, R, others: all.filter((j) => j.e.type !== "character") };
}
const byWeight = (a, b) => weight(b.e) - weight(a.e) || a.e.name.localeCompare(b.e.name);
// Where the book opens: the first fact, in the newest written chapter first, that two character stories cite.
function opening(inv) {
  for (let i = view.chapters.length - 1; i >= 0; i--) {
    for (const raw of view.chapters[i].facts) {
      const seen = new Set();
      const people = (inv.get(raw.id) ?? []).filter((j) => j.e.type === "character" && !seen.has(j.e.id) && seen.add(j.e.id));
      if (people.length >= 2) {
        people.sort(byWeight);
        return junction(inv, raw.id, people[0], people[1]);
      }
    }
  }
  return null;
}
// Keep one story; the nearest other source in it (earlier first) that a different character story also cites.
function nextBinding(inv, keep, factId, avoid) {
  const basis = keep.p.basis;
  const k = basis.indexOf(factId);
  const order = [];
  for (let i = k - 1; i >= 0; i--) order.push(i);
  for (let i = k + 1; i < basis.length; i++) order.push(i);
  for (const i of order) {
    const id = basis[i];
    const all = inv.get(id) ?? [];
    const partners = all.filter((j) => j.e.type === "character" && j.e.id !== keep.e.id && !avoid.includes(j.e.id));
    if (!partners.length) continue;
    partners.sort(byWeight);
    const self = all.find((j) => j.p === keep.p);
    if (self) return junction(inv, id, self, partners[0]);
  }
  return null;
}
function latestOf(e) {
  return [...e.facts].sort((a, b) => b.chapter - a.chapter || b.order - a.order).slice(0, 2);
}

// ---------------------------------------------------------------- geometry (CSS px)
function geometry() {
  if (!PHONE) {
    const top = 84, bottom = H - 24, sw = 380;
    const sx = Math.round((W - sw) / 2);
    return { bar: 64, top, bottom, sw, sx, sr: sx + sw, Ls: 640, pp: [W / 2, (top + bottom) / 2], D: 1150 };
  }
  return { bar: 92, hingeY: 478, apexY: 458, endY: 502, textY: 522, Ls: 430, tuck: 40, pp: [W / 2, 480], D: 860 };
}
const G = geometry();
const DP = {
  raised: { s0: 0, R1: 60, alpha: 54 * deg, straight: 260, R2: 170, gamma: 26 * deg },
  half: { s0: 290, R1: 44, alpha: 58 * deg, straight: 220, R2: 150, gamma: 20 * deg },
  flat: { s0: 480, R1: 26, alpha: 82 * deg, straight: 900 },
};
const PP = {
  raised: { s0: 0, R1: 50, alpha: 46 * deg, straight: 190, R2: 90, gamma: 44 * deg },
  half: { s0: 320, R1: 60, alpha: 55 * deg, straight: 220, R2: 90, gamma: 20 * deg },
  flat: { s0: 370, R1: 24, alpha: 76 * deg, straight: 900 },
  // the other leaf waits at the edge, lying down so its name stays on screen, its top lifting
  tucked: { s0: 300, R1: 30, alpha: 60 * deg, straight: 900 },
};
// Screen position of a leaf point (s along the page from the hinge, h along the hinge) for a pose, using the
// same projection as the WebGL camera; it lets the print be laid out only where the screen will show it.
function projector(fr, pose) {
  const NS = 256;
  const pts = crossSection(fr.Ls, NS, pose);
  const Lh = Math.hypot(fr.H1[0] - fr.H0[0], fr.H1[1] - fr.H0[1]);
  const dx = (fr.H1[0] - fr.H0[0]) / Lh, dy = (fr.H1[1] - fr.H0[1]) / Lh;
  const [px, py] = G.pp;
  return (s, h) => {
    const t = Math.max(0, Math.min(NS, (s / fr.Ls) * NS));
    const j = Math.min(NS - 1, Math.floor(t)), u = t - j;
    const p = pts[j][0] + (pts[j + 1][0] - pts[j][0]) * u;
    const q = pts[j][1] + (pts[j + 1][1] - pts[j][1]) * u;
    const x = fr.H0[0] + dx * h + fr.a[0] * p, y = fr.H0[1] + dy * h + fr.a[1] * p;
    const f = G.D / Math.max(1, G.D - q);
    return [px + (x - px) * f, py + (y - py) * f];
  };
}
// Desktop raised leaf: the text block that stays on screen. Canvas x is Ls - s on the left leaf, s on the right.
const deskBlocks = {};
function deskBlock(side) {
  if (deskBlocks[side]) return deskBlocks[side];
  const fr = frameOf(side, "desk");
  const proj = projector(fr, DP.raised);
  const Lh = G.bottom - G.top;
  let sOut = 60;
  for (let s = 60; s <= fr.Ls; s += 2) {
    const [x] = proj(s, Lh / 2);
    if (x < 22 || x > W - 22) break;
    sOut = s;
  }
  const inner = 44;
  const bw = sOut - inner - 6;
  const x0 = side === "L" ? fr.Ls - sOut + 6 : inner;
  return (deskBlocks[side] = { proj, x0, bw, Lh });
}
// whether a print line (canvas x from xa to xb, baseline y) shows whole on the screen
function deskLineShows(side, xa, xb, y, size) {
  const { proj } = deskBlock(side);
  const Ls = G.Ls;
  const sOuter = side === "L" ? Ls - xa : xb;
  const [, yb] = proj(sOuter, y + size * 0.3);
  const [, yt] = proj(sOuter, y - size * 0.8);
  return yb <= H - 14 && yt >= G.bar + 6;
}
function unit(v) {
  const n = Math.hypot(v[0], v[1]);
  return [v[0] / n, v[1] / n];
}
// The hinge, page direction and texture mapping of one wing. kind: desk | y | active | tucked
function frameOf(side, kind) {
  if (!PHONE) {
    const x = side === "L" ? G.sx : G.sr;
    return {
      H0: [x, G.top], H1: [x, G.bottom], a: [side === "L" ? -1 : 1, 0], Ls: G.Ls,
      uvOf: side === "L" ? (h, s, Lh, Ls) => [(Ls - s) / Ls, 1 - h / Lh] : (h, s, Lh, Ls) => [s / Ls, 1 - h / Lh],
    };
  }
  const uvOf = (h, s, Lh, Ls) => [h / Lh, s / Ls];
  if (kind === "y") {
    const H0 = side === "L" ? [0, G.endY] : [W / 2, G.apexY];
    const H1 = side === "L" ? [W / 2, G.apexY] : [W, G.endY];
    const d = unit([H1[0] - H0[0], H1[1] - H0[1]]);
    return { H0, H1, a: [d[1], -d[0]], Ls: G.Ls, uvOf };
  }
  if (kind === "active") {
    return side === "L"
      ? { H0: [0, G.hingeY], H1: [W - G.tuck, G.hingeY], a: [0, -1], Ls: G.Ls, uvOf }
      : { H0: [G.tuck, G.hingeY], H1: [W, G.hingeY], a: [0, -1], Ls: G.Ls, uvOf };
  }
  return side === "L"
    ? { H0: [0, G.hingeY], H1: [G.tuck, G.hingeY], a: [0, -1], Ls: G.Ls, uvOf }
    : { H0: [W - G.tuck, G.hingeY], H1: [W, G.hingeY], a: [0, -1], Ls: G.Ls, uvOf };
}

// ---------------------------------------------------------------- the leaves' print (textures)
function wrap(ctx, text, max) {
  const out = [];
  let line = "";
  for (const w of text.split(/\s+/)) {
    const t = line ? `${line} ${w}` : w;
    if (ctx.measureText(t).width > max && line) {
      out.push(line);
      line = w;
    } else line = t;
  }
  if (line) out.push(line);
  return out;
}
const nameLines = (e) => {
  const w = e.name.split(/\s+/);
  return w.length > 1 ? [w.slice(0, -1).join(" "), w[w.length - 1]] : [e.name];
};
function fitSize(ctx, lines, max, cap, weightCss = 600) {
  ctx.font = `${weightCss} 100px ${FONT}`;
  const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
  return Math.min(cap, Math.floor((100 * max) / widest));
}
// Desktop leaf: page px w (= Ls, along the sheet) by h (= hinge length). The hinge is at x = w on the left
// leaf and x = 0 on the right one; the far edge runs out of the frame.
function paintDesk(ctx, w, h, side, j, nameSize, layout) {
  ctx.fillStyle = C.ultra;
  ctx.fillRect(0, 0, w, h);
  if (!j) return;
  ctx.fillStyle = C.white;
  ctx.textBaseline = "alphabetic";
  const lines = nameLines(j.e);
  // laid down, or partly down: the page itself is HTML; the lifted fore-edge left here is blank
  if (layout !== "raised") return;
  const { x0, bw } = deskBlock(side);
  ctx.font = `600 ${nameSize}px ${FONT}`;
  let y = 148 + nameSize * 0.8;
  for (const l of lines) {
    ctx.fillText(l, x0, y);
    y += nameSize * 0.9;
  }
  y += 30;
  const label = `${poss(j.e.name)} story, ${spanOf(j.p)}`;
  const lsz = Math.min(26, fitSize(ctx, [label], bw, 26, "italic 400"));
  ctx.font = `italic 400 ${lsz}px ${FONT}`;
  ctx.fillText(label, x0, y);
  y += 52;
  ctx.font = `400 28px ${FONT}`;
  for (const l of wrap(ctx, plain(j.p.text), bw)) {
    if (!deskLineShows(side, x0, x0 + ctx.measureText(l).width, y, 28)) break;
    ctx.fillText(l, x0, y);
    y += 38;
  }
}
// Phone leaf in the Y: page px w (= hinge length) by h (= Ls); the hinge is the bottom edge, y = h.
// The print is drawn taller than it is wide so it reads upright once the rising leaf is foreshortened, and
// it sits low on the leaf, near the spine, where perspective still keeps the whole name on screen.
const PHONE_STRETCH = 1.4;
function paintY(ctx, w, h, side, j, nameSize) {
  ctx.fillStyle = C.ultra;
  ctx.fillRect(0, 0, w, h);
  if (!j) return;
  const lines = nameLines(j.e);
  const st = PHONE_STRETCH;
  const lineH = nameSize * 0.92 * st;
  const lastBase = h - 62;
  ctx.save();
  ctx.fillStyle = C.white;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = side === "L" ? "right" : "left";
  const x = side === "L" ? w - 14 : 14;
  ctx.scale(1, st);
  ctx.font = `600 ${nameSize}px ${FONT}`;
  lines.forEach((l, i) => ctx.fillText(l, x, (lastBase - lineH * (lines.length - 1 - i)) / st));
  ctx.font = `italic 400 15px ${FONT}`;
  ctx.fillText(`story, ${spanOf(j.p)}`, x, (h - 30) / st);
  ctx.restore();
}
// Phone leaf laid down over the screen (frames 2 to 4): only its rising top is drawn here; blank once flat.
function paintActive(ctx, w, h, j, layout) {
  ctx.fillStyle = C.ultra;
  ctx.fillRect(0, 0, w, h);
  if (!j || layout === "flat") return;
  const size = fitSize(ctx, [j.e.name], w - 40, 34);
  ctx.save();
  ctx.scale(1, 1.1);
  ctx.fillStyle = C.white;
  ctx.font = `600 ${size}px ${FONT}`;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(j.e.name, 18, (h - PP.half.s0 - 12) / 1.1);
  ctx.restore();
}
// Phone leaf tucked at the edge: its flat run is HTML (the name runs up it there); only the lifted top is drawn.
function paintTucked(ctx, w, h) {
  ctx.fillStyle = C.ultra;
  ctx.fillRect(0, 0, w, h);
}

// ---------------------------------------------------------------- HTML: bar, spine, pages, handles
function barHTML(first) {
  const m = manifest;
  const gap = first ? "" : unwrittenText();
  const pos = first ? "" : `<label class="pos">Finished <input id="pos" type="number" inputmode="numeric" min="${m.first_chapter}"
      max="${m.last_chapter}" value="${view.pos}" aria-label="Last chapter finished"> of ${fmt(m.last_chapter)}</label>`;
  const find = first ? "" : `<a class="find" href="${plainBook("#/index?type=character")}">Find</a>`;
  const style = `height:${G.bar}px`;
  if (PHONE) {
    return `<header class="bar" style="${style}"><span class="title">${esc(m.title)}</span>${find}
      <div style="flex-basis:100%;display:flex;align-items:center;justify-content:space-between;gap:8px">${pos}<span class="gap">${esc(gap)}</span></div></header>`;
  }
  return `<header class="bar" style="${style}"><span class="title">${esc(m.title)}</span>${pos}<span class="gap">${esc(gap)}</span>${find}</header>`;
}
const box = (x, y, w, h) => `left:${Math.round(x)}px;top:${Math.round(y)}px;width:${Math.round(w)}px;height:${Math.round(h)}px`;

function factBlock(J) {
  return `<p class="cites">Both stories cite this, from chapter ${J.fact.chapter}</p>
    <p class="fact">${rich(J.fact.text)}</p>
    ${J.fact.correctedBy ? `<p class="when">Later contradicted (chapter ${J.fact.correctedBy.chapter}): ${rich(J.fact.correctedBy.text)}</p>` : ""}`;
}
function recapLink(J) {
  const o = J.others[0];
  if (!o) return "";
  return `<a class="recap-link" href="${plainBook(`#/e/${encodeURIComponent(o.e.id)}`)}">Also in the ${esc(o.e.type)} recap</a>`;
}
// Row A: one control per side, in the same left/right order as the leaves. Row B: the recap or the rebind.
function controls(S) {
  const { J } = S;
  const sideCtl = (side) => {
    const j = J[side];
    if (S.open === side) {
      return `<div class="seg" role="group" aria-label="${esc(j.e.name)}">
        <button type="button" data-act="latest" class="${S.mode === "latest" ? "on" : ""}">Latest</button>
        <button type="button" data-act="story" class="${S.mode === "story" ? "on" : ""}">Story</button></div>`;
    }
    return `<button type="button" class="handle" data-act="read-${side}">Read ${esc(shortName(j.e))}</button>`;
  };
  const recap = recapLink(J);
  const rebind = S.open && S.mode === "story" && S.next
    ? `<button type="button" class="handle wide" data-act="rebind">Keep ${esc(shortName(J[S.open].e))} · try ${S.next.fact.chapter}</button>` : "";
  return { a: [sideCtl("L"), sideCtl("R")], b: rebind || recap, rebind, recap };
}
function tagsHTML(S) {
  if (!S.tags) return "";
  const { J } = S;
  const tag = (side, x, y) => {
    const j = J[side];
    return `<div class="tag" style="left:${Math.round(x)}px;top:${Math.round(y)}px;transform:translateX(-50%)">
      <b>${j.at} of ${j.of}</b>in ${esc(poss(shortName(j.e)))} story</div>`;
  };
  if (!PHONE) return tag("L", G.sx, G.top + 14) + tag("R", G.sr, G.top + 14);
  return "";
}
function latestHTML(e) {
  return `<div class="latest"><h3>Latest</h3>${latestOf(e).map((f) => `<div class="f"><span class="ch">Chapter ${f.chapter}</span>${rich(f.text)}${f.correctedBy ? `<span class="corr">Later contradicted (chapter ${f.correctedBy.chapter}): ${rich(f.correctedBy.text)}</span>` : ""}</div>`).join("")}</div>`;
}
// The story so far: every shown piece in order, the unwritten stretch said plainly, then uncovered facts.
function storyHTML(e) {
  const { pieces, uncovered, through } = synopsisFor(e);
  const out = [];
  pieces.forEach((p, i) => {
    const prev = pieces[i - 1];
    if (prev && p.from > prev.to + 1) {
      const gap = view.missing.filter((c) => c > prev.to && c < p.from);
      if (gap.length) out.push(`<p class="gapnote">${esc(rangeText(gap))} not written yet</p>`);
    }
    out.push(`<p class="span" ${i === pieces.length - 1 ? 'data-newest="1"' : ""}>Chapters ${spanOf(p)}</p><p class="prose">${rich(p.text)}</p>`);
  });
  if (uncovered.length) {
    out.push(`<p class="span">${uncovered.some((f) => f.chapter < (through ?? 0)) ? "Not yet summarised" : `Since chapter ${through}`}</p>`);
    for (const f of uncovered) out.push(`<p class="prose">${rich(f.text)} <i>(${f.chapter})</i></p>`);
  }
  return out.join("");
}
function sourcesHTML(j, selectedId, tryId, x, y, w) {
  const items = j.p.basis.map((id, i) => {
    const f = view.facts.get(id);
    const shared = (S_inv.get(id) ?? []).some((o) => o.e.type === "character" && o.e.id !== j.e.id);
    const cls = ["src", shared ? "shared" : "", id === selectedId ? "on" : "", id === tryId ? "try" : ""].join(" ");
    return `<button type="button" class="${cls}" title="Source ${i + 1} of ${j.p.basis.length}">${f ? f.chapter : "?"}</button>`;
  }).join("");
  return `<div class="sources" style="left:${Math.round(x)}px;top:${Math.round(y)}px;width:${Math.round(w)}px">${items}</div>`;
}
let S_inv = new Map();

// ---------------------------------------------------------------- states
// S: { J, open: null|"L"|"R", mode, half, next, tags, first }
function stateFor(k, J0, inv) {
  if (k === 1) return { J: J0, open: null, mode: "pair", tags: false };
  const keep = J0.L;
  const n1 = nextBinding(inv, keep, J0.fact.id, [J0.R.e.id]);
  if (k === 2) return { J: J0, open: "L", mode: "latest", half: true, tags: true };
  if (k === 3) return { J: J0, open: "L", mode: "story", tags: true, next: n1 };
  const J1 = n1 ?? J0;
  const n2 = n1 ? nextBinding(inv, J1.L, J1.fact.id, [J1.R.e.id]) : null;
  return { J: J1, open: "L", mode: "story", tags: true, next: n2, partnerOpen: true, prevFact: J0.fact };
}

// ---------------------------------------------------------------- drawing
let book = null;
const wings = { L: null, R: null };
let lastSpecs = null;
const painted = { L: "", R: "" };

function wingTargets(S) {
  const out = {};
  for (const side of ["L", "R"]) {
    const j = S.first ? null : S.J[side];
    let kind, pose;
    if (!PHONE) {
      kind = "desk";
      if (S.first) pose = DP.raised;
      else if (S.open === side) pose = S.half ? DP.half : DP.flat;
      else if (S.partnerOpen && S.open && S.open !== side) pose = DP.flat;
      else pose = DP.raised;
    } else if (S.first || !S.open) {
      kind = "y";
      pose = PP.raised;
    } else if (S.open === side) {
      kind = "active";
      pose = S.half ? PP.half : PP.flat;
    } else {
      kind = "tucked";
      pose = PP.tucked;
    }
    const layout = pose === DP.raised || pose === PP.raised ? "raised"
      : pose === DP.flat || pose === PP.flat ? "flat" : "open";
    out[side] = { ...frameOf(side, kind), kind, pose, j, layout, key: `${kind}:${layout}:${j ? j.e.id : "blank"}` };
  }
  return out;
}

function paintWing(side, t, nameSize) {
  const w = wings[side];
  const Lh = Math.hypot(t.H1[0] - t.H0[0], t.H1[1] - t.H0[1]);
  const key = `${t.key}:${Math.round(Lh)}:${nameSize}`;
  if (painted[side] === key) return;
  painted[side] = key;
  if (t.kind === "desk") w.paint(t.Ls, Lh, 2, (ctx, pw, ph) => paintDesk(ctx, pw, ph, side, t.j, nameSize, t.layout));
  else if (t.kind === "y") w.paint(Lh, t.Ls, 3, (ctx, pw, ph) => paintY(ctx, pw, ph, side, t.j, nameSize));
  else if (t.kind === "active") w.paint(Lh, t.Ls, 3, (ctx, pw, ph) => paintActive(ctx, pw, ph, t.j, t.layout));
  else w.paint(Lh, t.Ls, 3, (ctx, pw, ph) => paintTucked(ctx, pw, ph));
}

function sharedNameSize(targets) {
  const ctx = document.createElement("canvas").getContext("2d");
  const js = ["L", "R"].map((s) => targets[s].j).filter(Boolean);
  if (!js.length) return 0;
  if (!PHONE) return Math.min(...["L", "R"].filter((s) => targets[s].j)
    .map((s) => fitSize(ctx, nameLines(targets[s].j.e), deskBlock(s).bw, 104)));
  const Lh = Math.hypot(W / 2, G.endY - G.apexY);
  return Math.min(...js.map((j) => fitSize(ctx, nameLines(j.e), Lh - 64, 46)));
}

const lerp = (a, b, t) => a + (b - a) * t;
function mixPose(p, q, t) {
  const o = {};
  for (const k of ["s0", "R1", "alpha", "straight", "R2", "gamma"]) o[k] = lerp(p[k] ?? 0, q[k] ?? 0, t);
  o.straight = Math.min(o.straight, 2000);
  return o;
}
function mixSpec(p, q, t) {
  if (!p || p.kind !== q.kind && !(PHONE && p.kind !== "desk")) return q;
  return {
    ...q,
    H0: [lerp(p.H0[0], q.H0[0], t), lerp(p.H0[1], q.H0[1], t)],
    H1: [lerp(p.H1[0], q.H1[0], t), lerp(p.H1[1], q.H1[1], t)],
    a: unit([lerp(p.a[0], q.a[0], t), lerp(p.a[1], q.a[1], t)]),
    pose: mixPose(p.pose, q.pose, t),
  };
}
// one light, straight ahead and a little above the reader, so both leaves are lit alike
const LIGHT = PHONE ? [0, -0.3, 0.95] : [0, 0.3, 0.95];

function drawWings(targets, t = 1, from = null) {
  if (!book?.ok) return false;
  for (const side of ["L", "R"]) {
    const spec = mixSpec(from?.[side], targets[side], t);
    wings[side].set({ ...spec, light: LIGHT, back: [0.07, 0.15, 0.62] });
  }
  return book.render();
}

// The flat fallback: no WebGL, so the raised leaves are flat CSS planes with the same names.
function drawFallback(targets) {
  const parts = [];
  for (const side of ["L", "R"]) {
    const t = targets[side];
    if (t.pose.s0 > 0 && t.kind !== "y" && t.kind !== "tucked") continue;
    if (!PHONE) {
      const x = side === "L" ? 0 : G.sr;
      const w = side === "L" ? G.sx : W - G.sr;
      parts.push(`<div class="fwing" style="${box(x, G.top, w, G.bottom - G.top)}">${t.j ? `<span style="left:${side === "L" ? 40 : 28}px;top:90px;font-size:84px">${nameLines(t.j.e).map(esc).join("<br>")}</span>` : ""}</div>`);
    } else if (t.kind === "y") {
      const clip = side === "L" ? `polygon(0 ${G.endY - G.bar}px, ${W / 2 - 4}px ${G.apexY - G.bar}px, ${W / 2 - 36}px 0, 0 0)`
        : `polygon(${W / 2 + 4}px ${G.apexY - G.bar}px, ${W}px ${G.endY - G.bar}px, ${W}px 0, ${W / 2 + 36}px 0)`;
      parts.push(`<div class="fwing" style="${box(0, G.bar, W, G.endY - G.bar)};clip-path:${clip}">${t.j ? `<span style="${side === "L" ? "right:" + (W / 2 + 22) : "left:" + (W / 2 + 22)}px;top:236px;font-size:34px;line-height:1.05;text-align:${side === "L" ? "right" : "left"}">${nameLines(t.j.e).map(esc).join("<br>")}</span>` : ""}</div>`);
    }
  }
  fallbackEl.innerHTML = parts.join("");
}

function render(S, from = null) {
  const targets = wingTargets(S);
  const html = [];
  const chrome = [];
  chrome.push(barHTML(!!S.first));
  if (!PHONE) renderDesk(S, targets, html, chrome);
  else renderPhone(S, targets, html, chrome);
  chrome.push(stagedLabel(S));
  flatEl.innerHTML = html.join("");
  chromeEl.innerHTML = chrome.join("");
  // the story opens at its newest passage
  for (const inner of flatEl.querySelectorAll(".page .inner")) {
    const n = inner.querySelector("[data-newest]");
    if (n) inner.scrollTop = n.offsetTop - 4;
  }
  wire(S);
  const nameSize = sharedNameSize(targets);
  let ok = false;
  if (book?.ok) {
    for (const side of ["L", "R"]) paintWing(side, targets[side], nameSize);
    if (from && !REDUCED && FRAME === 0) animate(targets, from);
    else ok = drawWings(targets);
  }
  if (!book?.ok || (!ok && !from)) {
    canvas.style.visibility = "hidden";
    drawFallback(targets);
  } else fallbackEl.innerHTML = "";
  lastSpecs = targets;
  return targets;
}

function stagedLabel(S) {
  const text = S.first ? "Staged leaves, unprinted until a chapter is set" : "Staged page turn";
  return PHONE
    ? `<div class="staged" style="left:0;right:0;top:${H - 19}px;text-align:center">${esc(text)}</div>`
    : `<div class="staged" style="right:${S.first ? 28 : 120}px;top:${G.bar / 2 - 9}px">${esc(text)}</div>`;
}

function renderDesk(S, targets, html, chrome) {
  const { sx, sw, top, bottom } = G;
  const pad = 32;
  if (S.first) {
    html.push(`<section class="spine" style="${box(sx, top, sw, bottom - top)}">
      <form class="ask text" id="ask" style="left:${pad}px;top:${Math.round((bottom - top) * 0.3)}px;width:${sw - 2 * pad}px">
        <label for="ask-n">Last chapter finished?</label>
        <input id="ask-n" type="number" inputmode="numeric" min="${manifest.first_chapter}" max="${manifest.last_chapter}" required autofocus>
        <p class="of">of ${fmt(manifest.last_chapter)}</p>
        <button class="handle" type="submit">Open here</button>
      </form>${spineShade(S)}</section>`);
    return;
  }
  const { a, rebind, recap } = controls(S);
  html.push(`<section class="spine" style="${box(sx, top, sw, bottom - top)}">
    ${spineShade(S)}
    <div class="text" style="left:${pad}px;top:112px;width:${sw - 2 * pad}px">${factBlock(S.J)}
      <div class="handles" style="position:relative;margin-top:30px;grid-template-columns:1fr 1fr">${a.join("")}${rebind}</div>
    </div>
    <div class="text" style="left:${pad}px;bottom:22px;width:${sw - 2 * pad}px;display:flex;justify-content:center">${recap}</div>
  </section>`);
  for (const side of ["L", "R"]) {
    const t = targets[side];
    if (!(t.pose.s0 > 0)) continue;
    const s0 = t.pose.s0;
    const x = side === "L" ? sx - s0 : G.sr;
    const j = S.J[side];
    const mode = S.open === side ? S.mode : "story";
    if (mode === "latest") {
      html.push(`<section class="page" style="${box(x, top, s0, bottom - top)}"><div class="inner" style="padding:118px 26px 24px">
        <h2 style="font-size:46px;margin-bottom:22px">${esc(j.e.name)}</h2>${latestHTML(j.e)}</div></section>`);
    } else {
      const srcW = 64;
      const srcX = side === "L" ? 18 : s0 - 18 - srcW;
      const textL = side === "L" ? srcX + srcW + 26 : 30;
      const textW = s0 - srcW - 18 - 26 - 30;
      html.push(`<section class="page" style="${box(x, top, s0, bottom - top)}">
        <header style="position:absolute;left:${textL}px;top:92px;width:${textW}px"><p class="kind">${S.open === side ? "Reading" : "Opposite"}: story so far</p><h2 style="font-size:48px;white-space:nowrap">${esc(j.e.name)}</h2></header>
        <div class="inner" style="left:${textL}px;top:176px;width:${textW}px;right:auto">${storyHTML(j.e)}<div style="height:420px"></div></div>
        ${sourcesHTML(j, S.J.fact.id, S.open === side && S.next ? S.next.fact.id : null, srcX, 190, srcW)}
      </section>`);
    }
  }
  chrome.push(tagsHTML(S));
}

function spineShade(S) {
  // soft contact shade where a raised leaf leaves the spine
  if (PHONE) return "";
  const parts = [];
  if (S.first || S.open !== "L") parts.push(`<div class="shade" style="left:0;top:0;bottom:0;width:28px;background:linear-gradient(90deg, rgba(10,18,80,.16), rgba(10,18,80,0))"></div>`);
  if (S.first || (S.open !== "R" && !S.partnerOpen)) parts.push(`<div class="shade" style="right:0;top:0;bottom:0;width:28px;background:linear-gradient(270deg, rgba(10,18,80,.16), rgba(10,18,80,0))"></div>`);
  return parts.join("");
}

function renderPhone(S, targets, html, chrome) {
  const yTop = S.first || !S.open ? G.apexY : G.hingeY;
  const spineBottom = 688;
  const clip = S.first || !S.open
    ? `clip-path:polygon(0 ${G.endY - yTop}px, ${W / 2}px 0, ${W}px ${G.endY - yTop}px, ${W}px 100%, 0 100%)` : "";
  const textTop = G.textY - yTop;
  if (S.first) {
    html.push(`<section class="spine" style="${box(0, yTop, W, spineBottom + 30 - yTop)};${clip}">
      <div class="ask text" style="left:24px;top:${textTop + 2}px;width:${W - 48}px">
        <label for="ask-n">Last chapter finished?</label>
        <input id="ask-n" form="ask" type="number" inputmode="numeric" min="${manifest.first_chapter}" max="${manifest.last_chapter}" required autofocus>
        <p class="of" style="margin-bottom:0">of ${fmt(manifest.last_chapter)}</p>
      </div></section>`);
    chrome.push(`<form id="ask" class="handles" style="${box(16, 742, W - 32, 56)};grid-template-columns:1fr"><button class="handle" type="submit">Open here</button></form>`);
    return;
  }
  const marks = S.tags ? phoneMarks(S, yTop) : "";
  html.push(`<section class="spine" style="${box(0, yTop, W, spineBottom - yTop)};${clip}">
    ${!S.open ? chevronShade() : ""}${marks}
    <div class="text" style="left:20px;top:${textTop}px;width:${W - 40}px">${factBlock(S.J)}</div></section>`);
  const t = targets[S.open ?? "L"];
  if (S.open && t.pose.s0 > 0) {
    const s0 = t.pose.s0;
    const x = S.open === "L" ? 0 : G.tuck;
    const j = S.J[S.open];
    const w = W - G.tuck;
    if (S.mode === "latest") {
      html.push(`<section class="page" style="${box(x, G.hingeY - s0, w, s0)}"><div class="inner" style="padding:14px 18px 10px">${latestHTML(j.e)}</div></section>`);
    } else {
      html.push(`<section class="page" style="${box(x, G.hingeY - s0, w, s0)}">
        <header style="position:absolute;left:18px;right:16px;top:10px"><h2>${esc(j.e.name)}</h2></header>
        <div class="inner" style="top:58px;padding:0 16px 0 18px">${storyHTML(j.e)}<div style="height:300px"></div></div></section>`);
    }
    // the other leaf, waiting at the edge with its name running up it (its handle below does the turning)
    const other = S.J[S.open === "L" ? "R" : "L"];
    const ts0 = PP.tucked.s0;
    html.push(`<section class="page tuck" aria-hidden="true" style="${box(S.open === "L" ? W - G.tuck : 0, G.hingeY - ts0, G.tuck, ts0)}">
      <span>${esc(other.e.name)}</span></section>`);
  }
  const { a, b } = controls(S);
  chrome.push(`<div class="handles" style="${box(14, 700, W - 28, 56)};grid-template-columns:1fr 1fr">${a.join("")}</div>`);
  if (b) chrome.push(`<div class="handles" style="${box(14, 762, W - 28, 52)};grid-template-columns:1fr;justify-items:center">${b}</div>`);
}

// Phone: the soft shade a raised leaf casts where it leaves the spine, along both slopes of the chevron.
function chevronShade() {
  const dy = G.endY - G.apexY;
  const len = Math.hypot(W / 2, dy) + 4;
  const ang = Math.atan2(dy, W / 2) / deg;
  const g = "linear-gradient(180deg, rgba(10,18,80,.20), rgba(10,18,80,0))";
  return `<div class="shade" style="left:${W / 2}px;top:0;width:${len}px;height:26px;transform-origin:0 0;transform:rotate(${(180 - ang).toFixed(2)}deg) scaleY(-1);background:${g}"></div>
    <div class="shade" style="left:${W / 2}px;top:0;width:${len}px;height:26px;transform-origin:0 0;transform:rotate(${ang.toFixed(2)}deg);background:${g}"></div>`;
}
// Phone: the source positions as marks along the crease, and each story's position, on the white leaf.
function phoneMarks(S, yTop) {
  const { J } = S;
  const j = J[S.open ?? "L"];
  const other = J[S.open === "R" ? "L" : "R"];
  const marks = j.p.basis.map((id) => {
    const shared = (S_inv.get(id) ?? []).some((o) => o.e.type === "character" && o.e.id !== j.e.id);
    return `<i class="${id === J.fact.id ? "on" : shared ? "shared" : ""}"></i>`;
  }).join("");
  const y = G.hingeY - yTop;
  return `<div class="ticks" style="left:${S.open === "R" ? G.tuck + 14 : 14}px;top:${y + 6}px;width:${W - G.tuck - 28}px">${marks}</div>
    <p class="mark-l" style="position:absolute;left:20px;top:${y + 16}px;margin:0;font-size:14px;font-style:italic">${esc(poss(shortName(j.e)))} source <b style="font-style:normal">${j.at} of ${j.of}</b></p>
    <p class="mark-r" style="position:absolute;right:20px;top:${y + 16}px;margin:0;font-size:14px;font-style:italic;text-align:right">${esc(poss(shortName(other.e)))} <b style="font-style:normal">${other.at} of ${other.of}</b></p>`;
}

// ---------------------------------------------------------------- interaction (live only)
let live = null; // { inv, S }
function wire(S) {
  const posInput = document.querySelector("#pos");
  posInput?.addEventListener("change", () => {
    const n = Number.parseInt(posInput.value, 10);
    if (!Number.isInteger(n) || n < manifest.first_chapter || n > manifest.last_chapter) return;
    position.set(sid, n);
    // a rewind starts from nothing: a fresh page, a fresh view, no later text kept anywhere
    location.href = `${location.pathname}?series=${encodeURIComponent(sid)}`;
  });
  const ask = document.querySelector("#ask");
  ask?.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const n = Number.parseInt(document.querySelector("#ask-n").value, 10);
    if (!Number.isInteger(n) || n < manifest.first_chapter || n > manifest.last_chapter) return;
    position.set(sid, n);
    location.href = `${location.pathname}?series=${encodeURIComponent(sid)}`;
  });
  for (const el of document.querySelectorAll("[data-act]")) {
    el.addEventListener("click", () => act(el.dataset.act));
  }
}
function act(what) {
  if (!live) {
    // a staged frame becomes the live page on the first touch
    if (!view) return;
    live = { inv: S_inv, S: currentS };
  }
  const S = live.S;
  let next = null;
  if (what === "read-L" || what === "read-R") {
    const side = what.slice(-1);
    next = { J: S.J, open: side, mode: "latest", tags: true };
  } else if (what === "latest" || what === "story") {
    next = { ...S, mode: what, half: false };
    if (what === "story") next.next = nextBinding(live.inv, S.J[S.open], S.J.fact.id, [S.J[S.open === "L" ? "R" : "L"].e.id]);
  } else if (what === "rebind" && S.next) {
    const J1 = S.open === "L" ? S.next : { ...S.next, L: S.next.R, R: S.next.L };
    const keep = J1[S.open];
    const other = J1[S.open === "L" ? "R" : "L"];
    next = { J: J1, open: S.open, mode: "story", tags: true, partnerOpen: !PHONE, next: nextBinding(live.inv, keep, J1.fact.id, [other.e.id]) };
  }
  if (!next) return;
  const keepScroll = flatEl.querySelector(".page .inner")?.scrollTop;
  live.S = next;
  currentS = next;
  render(next, lastSpecs);
  if (what === "rebind" && keepScroll != null) {
    const inner = flatEl.querySelector(".page .inner");
    if (inner) inner.scrollTop = keepScroll;
  }
}
let anim = 0;
function animate(targets, from) {
  cancelAnimationFrame(anim);
  const t0 = performance.now();
  const dur = 720;
  const pages = [...flatEl.querySelectorAll(".page")];
  const step = (now) => {
    const t = Math.min(1, (now - t0) / dur);
    const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    drawWings(targets, e, from);
    for (const p of pages) p.style.opacity = String(Math.min(1, e * 1.6));
    if (t < 1) anim = requestAnimationFrame(step);
  };
  anim = requestAnimationFrame(step);
}

// ---------------------------------------------------------------- start
let currentS = null;
async function fontsReady() {
  await Promise.all([
    document.fonts.load(`600 100px ${FONT}`),
    document.fonts.load(`400 30px ${FONT}`),
    document.fonts.load(`italic 400 26px ${FONT}`),
  ]).catch(() => {});
  await document.fonts.ready;
}

function ready() {
  requestAnimationFrame(() => requestAnimationFrame(() => {
    document.documentElement.dataset.cwReady = "1";
  }));
}

async function main() {
  await fontsReady();
  manifest = await wiki.open(sid);
  document.title = `${manifest.title} · The Common Spine · Chapterwise`;
  book = makeBook(canvas, W, H);
  if (book.ok) {
    book.setCamera(G.pp[0], G.pp[1], G.D);
    wings.L = book.wing();
    wings.R = book.wing();
    book.onLost = () => {
      canvas.style.visibility = "hidden";
      if (lastSpecs) drawFallback(lastSpecs);
    };
  } else {
    console.warn("common-spine: drawing the flat book,", book.error);
  }
  const pos = position.get(sid);
  const staged = FRAME !== 0;
  if (FRAME === "first" || (!staged && pos == null)) {
    currentS = { first: true };
    render(currentS);
    ready();
    return;
  }
  // Staged frames are the reader at the stored chapter (the capture sets 279); live uses the same position.
  view = await wiki.at(pos ?? manifest.first_chapter);
  S_inv = invert();
  const J0 = opening(S_inv);
  if (!J0) {
    flatEl.innerHTML = `<section class="spine" style="${box(PHONE ? 0 : G.sx, PHONE ? G.hingeY : G.top, PHONE ? W : G.sw, PHONE ? 220 : G.bottom - G.top)}">
      <div class="text" style="left:24px;top:40px;right:24px"><p class="fact">No two character stories here cite the same fact by chapter ${view.pos}. <a href="${plainBook("#/")}">Open the plain refresher</a>.</p></div></section>`;
    chromeEl.innerHTML = barHTML(false);
    canvas.style.visibility = "hidden";
    ready();
    return;
  }
  currentS = staged ? stateFor(FRAME, J0, S_inv) : stateFor(1, J0, S_inv);
  if (!staged) live = { inv: S_inv, S: currentS };
  render(currentS);
  ready();
}

main().catch((err) => {
  console.error(err);
  flatEl.innerHTML = `<p style="padding:24px">The book could not open: ${esc(err.message)}</p>`;
  document.documentElement.dataset.cwReady = "1";
});
