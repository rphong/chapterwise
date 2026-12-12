// Raking Light (sketch). The book page is a sheet of laid writing paper: ink is what is true at the
// reader's chapter, and the dents pressed into the paper are what that ink replaced (older slot facts,
// a name the book later replaced, shorter summaries inside a longer one, the facts a summary was written
// from). A lamp rakes across the sheet; drop it low (tilt the phone away) and the dents stand up.
// All story text comes through site/core/wiki.js; staged parts are named in DESIGN.md.
import { Wiki, position } from "../../core/wiki.js";
import { seriesFromUrl, parseRoute, href } from "../../core/routes.js";
import { synopsisFor, weight, rangeText, refIds } from "../../core/gate.js";
import { Sheet, makeSurface, paint, font } from "./paper.js";
import { Composer, partsOf, plain, clause, measure } from "./compose.js";

const params = new URLSearchParams(location.search);
const frame = Number(params.get("frame")) || 0;
const sid = seriesFromUrl(location.search, "lotm");
const wiki = new Wiki("../../data");
const $ = (s) => document.querySelector(s);
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
const fmt = (n) => Number(n).toLocaleString("en-US");
const VW = () => window.innerWidth;
const VH = () => window.innerHeight;
const isPhone = () => VW() < 760;
const dprFor = (w, h) => Math.min(2, window.devicePixelRatio || 1, 4096 / Math.max(w, h));
const SLOTS = ["status", "location", "role", "affiliation", "sequence"];
const TYPE = { character: "Character", group: "Group", place: "Place", item: "Item", concept: "Concept", event: "Event" };

let manifest = null;
let view = null;
let pos = null;
const live = { sheets: [] };

// ---------- what the view replaced ----------
const otherLink = (f, selfId) => refIds(f.text).find((id) => id !== selfId) ?? null;

// The name the book replaced with the current one (the gray-eyed inspector became Dunn Smith at 12).
function replacedName(e) {
  if (!e.nameSince) return null;
  const a = e.aliases.filter((x) => x.chapter < e.nameSince).sort((x, y) => x.chapter - y.chapter)[0];
  return a ? { name: a.name, chapter: a.chapter, since: e.nameSince } : null;
}

// Older facts in the same slot that the current one replaced. A rough rule for the sketch: places by
// place (each older place once, at its first chapter); other slots keep an older fact only if it is from
// a different stretch of the book (25 chapters or more before the next kept one), plus the first value.
function dentsFor(e, k, cur, max = 2) {
  const old = e.facts.filter((f) => f.slot === k && f !== cur).sort((a, b) => b.chapter - a.chapter || b.order - a.order);
  if (!old.length) return [];
  if (k === "location") {
    // an older fact that still names the current place (linked or in words) replaced nothing
    const curVal = otherLink(cur, e.id);
    const curLabel = curVal ? partsOf(cur.text, view).find((p) => p.id === curVal)?.text ?? null : null;
    const stillHere = (f) => (curVal && refIds(f.text).includes(curVal)) || (curLabel && plain(partsOf(f.text, view)).includes(curLabel));
    const seen = new Set([curVal]);
    const out = [];
    for (const f of old.slice().reverse()) {
      const v = otherLink(f, e.id);
      if (!v || seen.has(v) || stillHere(f)) continue;
      seen.add(v);
      out.push({ f, place: v });
    }
    return out.reverse().slice(0, max);
  }
  const out = [];
  let ref = cur.chapter;
  for (const f of old) {
    if (ref - f.chapter >= 25) {
      out.push({ f });
      ref = f.chapter;
    }
  }
  const first = old[old.length - 1];
  if (!out.some((o) => o.f === first) && cur.chapter - first.chapter >= 25) out.push({ f: first });
  return out.length > max ? [...out.slice(0, max - 1), out[out.length - 1]] : out;
}

// ---------- sheets ----------
// Slot lines: the current fact in ink, the facts it replaced dented in the rows under it.
function slotBlock(c, e, k, { size, dentSize, max, soft = 64 }) {
  const cur = e.slots.get(k);
  if (!cur) return;
  const parts = clause(partsOf(cur.text, view), soft);
  const placed = c.para(parts, { size, ch: `ch ${cur.chapter}`, chSize: Math.max(12, size * 0.72), lh: 1.36 });
  const dents = dentsFor(e, k, cur, max);
  if (!dents.length) {
    c.gap(size * 0.5);
    return;
  }
  // a replaced place sits in register under the place that replaced it
  let ax = c.x + 14;
  if (k === "location") {
    const v = otherLink(cur, e.id);
    for (const p of placed) {
      const wd = p.line.words.find((w) => w.id === v);
      if (wd) {
        ax = p.x + wd.x;
        break;
      }
    }
  }
  const df = font(dentSize, { weight: 700 });
  c.gap(dentSize * 0.35);
  dents.forEach(({ f, place }, i) => {
    const d = i === 0 ? 1 : 0.78;
    const soft2 = i === 0 ? 1 : 1.5;
    const yb = c.y + dentSize;
    if (place) {
      const pe = view.entities.get(place);
      const label = partsOf(f.text, view).find((p) => p.id === place)?.text ?? pe?.name ?? place;
      const room = c.x + c.width - ax;
      const lines = [{ words: [{ s: label, id: null, w: measure(df, label), x: 0 }], w: measure(df, label) }];
      if (lines[0].w > room) ax = c.x + 14;
      c.lines(lines, df, dentSize, yb, { kind: "blind", d, soft: soft2, x: ax });
    } else {
      const ps = clause(partsOf(f.text, view), 60);
      c.para(ps, { size: dentSize, weight: 700, kind: "blind", d, soft: soft2, one: true, x: c.x + 14, width: c.width - 14 });
    }
    c.margin(`ch ${f.chapter}`, yb, { size: Math.max(11.5, dentSize * 0.86), kind: "blind", d });
    c.y = yb + dentSize * 0.62;
  });
  c.gap(size * 0.55);
}

function bookSheet(c, opts) {
  const v = view;
  const last = v.chapters[v.chapters.length - 1];
  const here = v.byChapter.get(pos);
  const L = opts.layout;
  // left (or only) column: where the story stands
  c.para([{ text: `${manifest.title}, by ${manifest.author}` }], { size: L.small, italic: true });
  c.gap(L.small * 0.6);
  c.para([{ text: `Finished chapter ${pos}` }], { size: L.big, lh: 1.08 });
  if (here) c.para([{ text: here.title }], { size: L.title, italic: true, lh: 1.25 });
  else c.para([{ text: `The latest chapter in the wiki at your place is ${last.chapter}: ${last.title}.` }], { size: L.title * 0.75, italic: true });
  c.gap(L.body * 0.7);
  c.para(partsOf(last.summary, v), { size: L.body, lh: 1.5, maxLines: L.summaryLines });
  if (v.missing.length) {
    c.gap(L.body * 0.5);
    c.para([{ text: `Chapters ${rangeText(v.missing)} are not written in the wiki yet.` }], { size: L.small + 1, italic: true });
  }
  // the person the last chapter is most about, as things stand, with what each line replaced
  const inLast = new Set([...refIds(last.summary), ...last.facts.map((f) => f.about)]);
  const people = [...inLast].map((id) => v.entities.get(id)).filter((e) => e && e.type === "character")
    .sort((a, b) => weight(b) - weight(a));
  const lead = people.find((e) => SLOTS.some((k) => e.slots.has(k))) ?? people[0];
  if (L.split) c.col(1);
  else c.gap(L.body * 1.1);
  if (lead) {
    c.para([{ text: lead.name, id: lead.id }], { size: L.name, lh: 1.2 });
    c.para([{ text: `As things stand at chapter ${pos}` }], { size: L.small + 1, italic: true });
    c.gap(L.body * 0.35);
    for (const k of L.slots) slotBlock(c, lead, k, { size: L.fact, dentSize: L.dent, max: L.maxDents, soft: L.soft });
  }
  const others = people.filter((e) => e !== lead).slice(0, 5);
  if (others.length) {
    c.gap(L.body * 0.2);
    const parts = [{ text: `Also in chapter ${last.chapter}: ` }];
    others.forEach((e, i) => {
      parts.push({ text: e.name, id: e.id });
      parts.push({ text: i < others.length - 1 ? ", " : "." });
    });
    c.para(parts, { size: L.fact, lh: 1.5 });
  }
}

// Story so far: each shown piece in ink, with what it replaced (the shorter pieces inside it, or the
// facts it was written from) dented between its lines; uncovered facts; the unwritten stretch said plainly.
function storyItems(e) {
  const { pieces, uncovered } = synopsisFor(e);
  const items = [
    ...pieces.map((p) => ({ at: p.from, kind: "piece", p })),
    ...uncovered.map((f) => ({ at: f.chapter, kind: "fact", f })),
  ];
  const gaps = [];
  for (const n of view.missing) {
    const g = gaps[gaps.length - 1];
    if (g && n === g[1] + 1) g[1] = n;
    else gaps.push([n, n]);
  }
  for (const [a, b] of gaps) if (e.intro < a) items.push({ at: a, kind: "gap", a, b });
  return items.sort((x, y) => x.at - y.at || (x.kind === "piece" ? -1 : 1));
}

function storyBlock(c, e, L, { maxItems = 99 } = {}) {
  c.para([{ text: "The story so far" }], { size: L.head, italic: true, lh: 1.3 });
  c.gap(L.body * 0.3);
  let n = 0;
  for (const it of storyItems(e)) {
    if (n++ >= maxItems) break;
    if (it.kind === "piece") {
      const p = it.p;
      const inner = e.pieces.filter((q) => q !== p && p.from <= q.from && q.to <= p.to && !(q.from === p.from && q.to === p.to))
        .sort((a, b) => a.from - b.from);
      const rows = inner.length
        ? inner.map((q) => ({ parts: partsOf(q.text, view), ch: `${q.from}–${q.to}`, d: 1 }))
        : (p.basis ?? []).map((id) => view.facts.get(id)).filter(Boolean)
          .map((f) => ({ parts: partsOf(f.text, view), ch: `ch ${f.chapter}`, d: 0.8 }));
      c.inkOverDents(partsOf(p.text, view), rows, { size: L.body, dentSize: L.dent, ch: `${p.from}–${p.to}`, lhK: L.lhK, extra: 0 });
      c.gap(L.body * 0.55);
    } else if (it.kind === "fact") {
      c.para(partsOf(it.f.text, view), { size: L.body, ch: `ch ${it.f.chapter}`, chSize: 13, lh: 1.42 });
      c.gap(L.body * 0.45);
    } else {
      c.para([{ text: `Chapters ${it.a}–${it.b}: not written in the wiki yet.` }], { size: L.body, italic: true });
      c.gap(L.body * 0.45);
    }
    if (c.y > c.limit) break;
  }
}

function personSheet(c, e, L, opts = {}) {
  const old = replacedName(e);
  c.para([{ text: "‹ " }, { text: `Finished chapter ${pos}`, id: "__book" }], { size: L.small + 1, italic: true, underline: false });
  c.gap(L.small * 0.4);
  const nameSize = L.name;
  const placed = c.para([{ text: e.name }], { size: nameSize, lh: 1.08 });
  if (old) {
    const df = font(L.oldName, { weight: 700 });
    const yb = c.y + L.oldName * 0.95;
    c.lines([{ words: [{ s: old.name, id: null, w: measure(df, old.name), x: 0 }], w: 0 }], df, L.oldName, yb, { kind: "blind", d: 1, soft: 1.1, x: placed[0].x + nameSize * 0.06 });
    c.margin(`ch ${old.chapter}`, yb, { size: Math.max(12, L.oldName * 0.5), kind: "blind", d: 1 });
    c.y = yb + L.oldName * 0.45;
  }
  const meta = [`${TYPE[e.type] ?? e.type}`, `first met in chapter ${e.intro}`];
  if (old) meta.push(`named in ${old.since}`);
  meta.push(`last seen in ${e.lastSeen}`);
  c.para([{ text: meta.join(", ") }], { size: L.small + 1, italic: true });
  c.gap(L.body * 0.6);
  // newest facts first, in the darkest ink (or wet, if new since the reader's last visit)
  const shownSlots = new Set(L.slots.map((k) => e.slots.get(k)).filter(Boolean));
  const recent = e.facts.filter((f) => !shownSlots.has(f) || opts.wetSince != null)
    .sort((a, b) => b.chapter - a.chapter || b.order - a.order);
  if (opts.wetSince != null) {
    const wet = recent.filter((f) => f.chapter > opts.wetSince);
    c.para([{ text: `New since your last visit, after chapter ${opts.wetSince}` }], { size: L.head, italic: true, lh: 1.3 });
    c.gap(L.body * 0.25);
    for (const f of wet.slice(0, L.latest)) {
      c.para(clause(partsOf(f.text, view), L.soft + 30), { size: L.body, kind: "wet", ch: `ch ${f.chapter}`, chSize: 13, lh: 1.4 });
      c.gap(L.body * 0.4);
    }
  } else if (L.latest) {
    c.para([{ text: "Latest" }], { size: L.head, italic: true, lh: 1.3 });
    c.gap(L.body * 0.25);
    for (const f of recent.slice(0, L.latest)) {
      c.para(clause(partsOf(f.text, view), L.soft + 30), { size: L.body, ch: `ch ${f.chapter}`, chSize: 13, lh: 1.4 });
      c.gap(L.body * 0.4);
    }
  }
  const held = L.slots.filter((k) => e.slots?.get(k));
  if (held.length) {
    c.gap(L.body * 0.3);
    c.para([{ text: `As things stand at chapter ${pos}` }], { size: L.head, italic: true, lh: 1.3 });
    c.gap(L.body * 0.3);
    for (const k of held) slotBlock(c, e, k, { size: L.fact ?? L.body, dentSize: L.dent, max: L.maxDents, soft: L.soft });
  }
  if (L.split) c.col(1);
  else c.gap(L.body * 0.5);
  if (L.story) storyBlock(c, e, L);
}

// ---------- a two-column composer ----------
class Page extends Composer {
  constructor(cols, top, limit) {
    super({ x: cols[0].x, y: top, width: cols[0].w, gutter: cols[0].g });
    this.cols = cols;
    this.top = top;
    this.limit = limit;
  }
  col(i) {
    const k = this.cols[i];
    this.x = k.x;
    this.width = k.w;
    this.gutter = k.g;
    this.y = k.top ?? this.top;
  }
  // A still ends at the foot of the screen, above the line of interface copy.
  clip() {
    this.ops = this.ops.filter((o) => o.y <= this.limit);
    this.links = this.links.filter((l) => l.y + l.h * 0.7 <= this.limit);
    return this;
  }
}

// ---------- drawing ----------
function renderInto(host, cssW, cssH, ops, light, rect, links = []) {
  const wrap = document.createElement("div");
  wrap.className = "sheet";
  wrap.style.width = `${cssW}px`;
  wrap.style.height = `${cssH}px`;
  const cv = document.createElement("canvas");
  cv.setAttribute("aria-hidden", "true");
  wrap.appendChild(cv);
  host.appendChild(wrap);
  const dpr = dprFor(cssW, cssH);
  const surface = makeSurface(cssW, cssH, dpr);
  paint(surface, ops);
  const sheet = new Sheet(cv, surface);
  sheet.draw(light, rect);
  const layer = document.createElement("div");
  layer.className = "links";
  for (const l of links) {
    const a = document.createElement("a");
    a.href = l.id === "__book" ? href.recap() : href.entity(l.id);
    // a thumb needs 44 px whatever the type size: the touch area grows round the printed name
    const tw = Math.max(44, l.w), th = Math.max(44, l.h);
    a.style.left = `${l.x - (tw - l.w) / 2}px`;
    a.style.top = `${l.y - (th - l.h) / 2}px`;
    a.style.width = `${tw}px`;
    a.style.height = `${th}px`;
    const e = view?.entities.get(l.id);
    a.setAttribute("aria-label", l.id === "__book" ? "Back to the book sheet" : e ? e.name : l.id);
    layer.appendChild(a);
  }
  wrap.appendChild(layer);
  return { wrap, sheet, rect };
}

function setCopy(texts) {
  $("#text").innerHTML = texts.map((t) => `<p>${esc(t)}</p>`).join("");
}

function ui(html) {
  $("#ui").innerHTML = html;
}

// Layouts: sizes in CSS px.
function phoneLayout(extra = {}) {
  return {
    split: false, small: 12.5, big: 31, title: 19, body: 16, fact: 15.5, dent: 13.5, name: 25, head: 15,
    summaryLines: 5, slots: ["status", "location", "role"], maxDents: 2, soft: 64, latest: 2,
    oldName: 24, lhK: 2.4, story: true, ...extra,
  };
}
function deskLayout(extra = {}) {
  return {
    split: true, small: 14, big: 76, title: 28, body: 19, fact: 18.5, dent: 15, name: 34, head: 18,
    summaryLines: 14, slots: ["status", "location", "role", "affiliation", "sequence"], maxDents: 3, soft: 90, latest: 3,
    oldName: 40, lhK: 2.45, story: true, ...extra,
  };
}

function phoneCols(w, h) {
  const x = 22;
  const g = 46;
  return { cols: [{ x, w: w - x - 14 - g, g }], top: 30, limit: h - 96 };
}
function deskCols(w, h, rect, split = 0.47) {
  const inner = rect[2] - rect[0];
  const x0 = rect[0] + inner * 0.07;
  const w0 = inner * (split - 0.07) - 56;
  const x1 = rect[0] + inner * split + 24;
  const w1 = rect[2] - x1 - inner * 0.06 - 60;
  return { cols: [{ x: x0, w: w0, g: 52 }, { x: x1, w: w1, g: 60, top: rect[1] + 70 }], top: rect[1] + 54, limit: h - 76 };
}

const LAMP_LEFT = (w, h) => ({ lamp: [-w * 2.2, h * 0.15], glow: [-w * 0.05, h * 0.3, w * 1.15] });

function frameBook() {
  const w = VW();
  const h = VH();
  const phone = isPhone();
  const rect = phone ? [0, 0, w, h] : [48, 30, w - 48, h + 40];
  const C = phone ? phoneCols(w, h) : deskCols(w, h, rect);
  const c = new Page(C.cols, C.top, C.limit);
  // the dents set as large as the ink they sit under, and the lamp low enough to read them
  const L = phone ? phoneLayout({ dent: 15, maxDents: 2 }) : deskLayout({ dent: 17.5, fact: 19 });
  bookSheet(c, { layout: L });
  c.clip();
  const light = { ...LAMP_LEFT(w, h), elev: 13, fall: 0.45 };
  const r = renderInto($("#sheets"), w, h, c.ops, light, rect, c.links);
  setCopy(c.copy);
  ui(`<p class="key">Ink is what is true at chapter ${pos}. Dents are what it replaced. ${phone ? "Tilt" : "Move the lamp"} to read them.</p>`);
  return [r];
}

function framePerson(id, L, light, opts = {}) {
  const e = view.entities.get(id);
  const w = VW();
  const h = VH();
  const phone = isPhone();
  const rect = phone ? [0, 0, w, h] : [48, 30, w - 48, h + 40];
  const C = phone ? phoneCols(w, h) : deskCols(w, h, rect, opts.split ?? 0.47);
  const c = new Page(C.cols, C.top, C.limit);
  personSheet(c, e, L, opts);
  c.clip();
  const r = renderInto($("#sheets"), w, h, c.ops, { ...LAMP_LEFT(w, h), ...light }, rect, c.links);
  setCopy(c.copy);
  return [r];
}

// Frame 2: the gray-eyed inspector's sheet under a high lamp and a raking one.
function frameTilt() {
  const e = view.entities.get("gray-eyed-inspector");
  const w = VW();
  const h = VH();
  const phone = isPhone();
  const host = $("#sheets");
  const compose = (cw, ch, L) => {
    const C = phone ? phoneCols(cw, ch) : { cols: [{ x: 74, w: cw - 74 - 60 - 64, g: 64 }], top: 92, limit: ch - 100 };
    const c = new Page(C.cols, C.top, C.limit);
    personSheet(c, e, L, {});
    return c.clip();
  };
  if (phone) {
    const L = phoneLayout({ name: 44, oldName: 27, latest: 0, slots: ["role", "sequence"], story: true, body: 16, fact: 16, dent: 14 });
    const c = compose(w, h, L);
    host.classList.add("tipped");
    const r = renderInto(host, w, h, c.ops, { ...LAMP_LEFT(w, h), elev: 8, fall: 0.3 }, [0, 0, w, h], c.links);
    setCopy(c.copy);
    ui(`<p class="key angle"><svg viewBox="0 0 60 22" aria-hidden="true"><line x1="4" y1="18" x2="56" y2="18"/><line x1="56" y1="18" x2="6" y2="11"/></svg>Tipped away from the lamp: light at 8°. The ink goes pale; what it replaced stands up.</p>`);
    return [r];
  }
  const half = Math.floor(w / 2);
  const L = deskLayout({ split: false, name: 64, oldName: 44, latest: 0, slots: ["role", "sequence"], story: true, body: 18, fact: 19, dent: 15, maxDents: 2 });
  const out = [];
  for (const [i, elev] of [[0, 60], [1, 8]]) {
    const c = compose(half, h, L);
    const r = renderInto(host, half, h, c.ops, { lamp: [-half * 2.2, h * 0.15], glow: [-half * 0.05, h * 0.3, half * 1.3], elev, fall: 0.3 }, [26, 26, half - 26, h + 30], c.links);
    out.push(r);
    if (i === 0) setCopy(c.copy);
  }
  host.classList.add("pair");
  ui(`<p class="key l"><svg viewBox="0 0 60 22" aria-hidden="true"><line x1="4" y1="18" x2="56" y2="18"/><line x1="30" y1="18" x2="18" y2="-2"/></svg>Lamp at 60°: the sheet read flat. The ink leads.</p>
      <p class="key r"><svg viewBox="0 0 60 22" aria-hidden="true"><line x1="4" y1="18" x2="56" y2="18"/><line x1="56" y1="18" x2="6" y2="11"/></svg>Lamp at 8°: the same sheet tipped away. The old name rises.</p>`);
  return out;
}

// ---------- first visit: the sheet asks for a chapter ----------
function onboarding() {
  const w = VW();
  const h = VH();
  const phone = isPhone();
  const rect = phone ? [0, 0, w, h] : [48, 30, w - 48, h + 40];
  const colW = phone ? w - 22 - 14 - 46 : Math.min(760, w * 0.5);
  const x = phone ? 22 : rect[0] + (rect[2] - rect[0]) * 0.12;
  const c = new Composer({ x, y: phone ? 40 : 120, width: colW, gutter: 46 });
  c.para([{ text: `${manifest.title}, by ${manifest.author}` }], { size: phone ? 13 : 15, italic: true });
  c.gap(phone ? 16 : 30);
  c.para([{ text: "Which chapter did you last finish?" }], { size: phone ? 32 : 60, lh: 1.12 });
  c.gap(phone ? 26 : 40);
  const lineY = c.y + (phone ? 44 : 64);
  const lineW = phone ? 150 : 220;
  c.ops.push({ t: "rect", k: "blind", x, y: lineY, w: lineW, h: 2.2, d: 1, soft: 1 });
  c.ops.push({ t: "text", k: "ink", font: font(phone ? 18 : 24, { italic: true }), s: `of ${fmt(manifest.last_chapter)}`, x: x + lineW + 14, y: lineY - 4 });
  // below the "Write it" button, which hangs under the ruled line (style.css: form.ask button)
  c.y = lineY + (phone ? 84 : 78);
  c.para([{ text: "The sheet is written to your chapter: ink for what is true by then, dents for what that ink replaced. Nothing after your chapter is on it, in ink or in dents." }], { size: phone ? 16 : 20, lh: 1.5 });
  const r = renderInto($("#sheets"), w, h, c.ops, { ...LAMP_LEFT(w, h), elev: 20, fall: 0.38 }, rect, []);
  const form = document.createElement("form");
  form.className = "ask";
  form.style.left = `${x}px`;
  form.style.top = `${lineY - (phone ? 46 : 66)}px`;
  form.style.width = `${lineW}px`;
  form.innerHTML = `<label class="sr" for="ch">Last chapter finished</label><input id="ch" name="ch" type="number" inputmode="numeric" min="${manifest.first_chapter}" max="${manifest.last_chapter}" placeholder="" autocomplete="off"><button type="submit">Write it</button>`;
  r.wrap.appendChild(form);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const n = Number.parseInt(form.ch.value, 10);
    if (!Number.isInteger(n) || n < manifest.first_chapter || n > manifest.last_chapter) return;
    position.set(sid, n);
    location.hash = href.recap();
    await start();
  });
  setCopy(["Which chapter did you last finish?"]);
  ui("");
  return [r];
}

// ---------- live: the lamp follows the pointer, or the phone's tilt ----------
function liveLight(results) {
  live.sheets = results;
  let raf = 0;
  const state = { x: -VW() * 0.4, y: VH() * 0.2, elev: 20 };
  const redraw = () => {
    raf = 0;
    for (const r of live.sheets) {
      const w = r.wrap.clientWidth;
      const h = r.wrap.clientHeight;
      r.sheet.draw({ lamp: [state.x, state.y], glow: [state.x, state.y, Math.max(w, h) * 1.1], elev: state.elev, fall: 0.34 }, r.rect);
    }
  };
  const ask = () => { if (!raf) raf = requestAnimationFrame(redraw); };
  window.onpointermove = (ev) => {
    if (ev.pointerType === "touch") return;
    // the lamp stands off the sheet's left edge; the pointer sets its direction and how low it is
    const w = VW();
    state.x = -w * 0.8;
    state.y = ev.clientY + (ev.clientY - VH() / 2) * 2;
    state.elev = 6 + 64 * Math.min(1, Math.max(0, ev.clientX / w));
    ask();
  };
  const tilt = (ev) => {
    if (ev.beta == null) return;
    const g = Math.max(-45, Math.min(45, ev.gamma ?? 0));
    state.x = g >= 0 ? -VW() * 0.8 : VW() * 1.8;
    state.y = VH() * 0.2;
    state.elev = Math.max(6, 62 - Math.abs(g) * 1.25);
    ask();
  };
  if (typeof DeviceOrientationEvent !== "undefined" && "ontouchstart" in window) {
    const btn = document.createElement("button");
    btn.className = "motion";
    btn.textContent = "Use tilt";
    btn.addEventListener("click", async () => {
      try {
        if (typeof DeviceOrientationEvent.requestPermission === "function") await DeviceOrientationEvent.requestPermission();
        window.addEventListener("deviceorientation", tilt);
        btn.remove();
      } catch { btn.textContent = "Tilt not allowed"; }
    });
    $("#ui").appendChild(btn);
  }
}

async function liveRoute() {
  $("#sheets").innerHTML = "";
  $("#sheets").className = "";
  const route = parseRoute(location.hash);
  const w = VW();
  const phone = isPhone();
  let results;
  if (route.name === "entity" && view.entities.get(route.id)) {
    const L = phone ? phoneLayout() : deskLayout();
    results = framePerson(route.id, L, { elev: 24, fall: 0.36 });
    ui(`<p class="key">Ink is what is true at chapter ${pos}. Dents are what it replaced. ${phone ? "Tilt" : "Move the lamp"} to read them.</p>`);
  } else {
    results = frameBook();
  }
  if (w) liveLight(results);
}

async function start() {
  manifest = await wiki.open(sid);
  document.title = `${manifest.title} · Raking Light · Chapterwise`;
  // frames are staged for a reader at chapter 279, but always at the chapter this reader has stored
  pos = position.get(sid);
  $("#sheets").innerHTML = "";
  $("#sheets").className = "";
  if (pos == null) {
    onboarding();
    return;
  }
  view = await wiki.at(pos);
  if (!view.chapters.length) {
    onboarding();
    return;
  }
  const phone = isPhone();
  const has = (id) => view.entities.has(id);
  if (frame === 1 || (frame && !has("gray-eyed-inspector")) || (frame === 4 && !has("klein-moretti"))) frameBook();
  else if (frame === 2) frameTilt();
  else if (frame === 3) {
    const L = phone ? phoneLayout({ slots: [], latest: 1, name: 38, oldName: 24, body: 16, dent: 13 })
      : deskLayout({ slots: ["role", "sequence", "affiliation"], latest: 2, name: 56, oldName: 34, body: 17.5, fact: 17.5, dent: 14, split: true });
    // read flat: the lamp higher, so the ink leads and the dents stay quiet between its lines
    framePerson("gray-eyed-inspector", L, { elev: 34, fall: 0.36 }, { split: 0.44 });
    ui(`<p class="key">Read flat: latest first, the story so far below, and what each line replaced pressed between its lines.</p>`);
  } else if (frame === 4) {
    const L = phone ? phoneLayout({ slots: ["location", "role"], latest: 5, name: 30, oldName: 22, story: false })
      : deskLayout({ slots: ["location", "role", "affiliation", "sequence"], latest: 5, name: 46, body: 18, split: true });
    framePerson("klein-moretti", L, { elev: phone ? 30 : 30, fall: 0.34 }, { wetSince: 276, split: 0.5 });
    ui(`<p class="key">Staged: your last visit was after chapter 276. What is new since is still wet, and shines.</p>`);
  } else {
    await liveRoute();
    window.onhashchange = liveRoute;
  }
}

async function boot() {
  try {
    await Promise.all([
      document.fonts.load(font(20)),
      document.fonts.load(font(20, { italic: true })),
      document.fonts.load(font(20, { weight: 700 })),
    ]);
  } catch { /* fonts fall back */ }
  await start();
  requestAnimationFrame(() => requestAnimationFrame(() => { document.documentElement.dataset.cwReady = "1"; }));
}

boot();
