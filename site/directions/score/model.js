// The Score: the reader's view turned into bars, beats, voices and notes. Pure data, no DOM: Node runs it too
// (proof.mjs). Everything is computed from the view the gate hands over; nothing about the story is written here.
import { refIds, weight, synopsisFor } from "../../core/gate.js";

export const KINDS = ["character", "item", "group", "place", "concept", "event"];
export const KIND_MANY = { character: "characters", group: "groups", place: "places", item: "items", concept: "concepts", event: "events" };
export const KIND_ONE = { character: "character", group: "group", place: "place", item: "item", concept: "concept", event: "event" };

export function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// Loudness marking for how much the book has said of a voice by the reader's chapter (gate.js weight).
export function dynamic(w) {
  return w >= 200 ? "ff" : w >= 60 ? "f" : w >= 30 ? "mf" : w >= 15 ? "mp" : w >= 6 ? "p" : "pp";
}

// Score order inside a bar and the order of the parts: kind, then entrance.
const kindRank = (v) => KINDS.indexOf(v.kind);

export function buildModel(view, man) {
  const voices = new Map();
  for (const e of view.entities.values()) {
    const kind = KINDS.includes(e.type) ? e.type : "concept";
    const w = weight(e);
    voices.set(e.id, {
      id: e.id, e, kind, name: e.name, w, dyn: dynamic(w),
      notes: [], byBar: new Map(), first: null, last: null, lastOwn: null, own: 0, cue: 0, enter: null,
    });
  }
  const bars = [];
  const barOf = new Map();
  // Running weight, counted only up to the bar being built: the composition and the choice of lead read this,
  // never the reader's whole view, so a later chapter cannot change an earlier bar.
  const run = new Map();
  let entrances = 0;
  for (const ch of view.chapters) {
    const n = ch.facts.length;
    const beats = ch.facts.map((raw, k) => {
      const fact = view.facts.get(raw.id) ?? raw;
      const subj = voices.get(raw.about) ?? null;
      const others = [...new Set(refIds(raw.text))].filter((id) => id !== raw.about && voices.has(id)).map((id) => voices.get(id));
      return { ch: ch.chapter, k, n, fact, subj, others };
    });
    const bar = { ch: ch.chapter, title: ch.title, n, beats, prior: new Map(), full: new Map(), all: new Map() };
    for (const b of beats) {
      for (const v of [b.subj, ...b.others]) {
        if (!v) continue;
        if (v.enter == null) { v.enter = entrances++; v.enterBar = ch.chapter; }
        if (!bar.prior.has(v)) bar.prior.set(v, run.get(v) ?? 0);
        bar.all.set(v, (bar.all.get(v) ?? 0) + 1);
      }
      if (b.subj) bar.full.set(b.subj, (bar.full.get(b.subj) ?? 0) + 1);
    }
    // Rank: the lead first (the character with the most full notes; ties: most notes in the bar, then most said
    // so far, then earliest entrance), then every other voice in the same order.
    const order = (a, b) => (bar.full.get(b) ?? 0) - (bar.full.get(a) ?? 0) || bar.all.get(b) - bar.all.get(a)
      || bar.prior.get(b) - bar.prior.get(a) || a.enter - b.enter;
    const sounding = [...bar.all.keys()].sort(order);
    const lead = sounding.find((v) => v.kind === "character" && bar.full.has(v)) ?? sounding.find((v) => bar.full.has(v)) ?? sounding[0] ?? null;
    bar.rank = lead ? [lead, ...sounding.filter((v) => v !== lead)] : [];
    bar.lead = lead;
    bar.staves = [...sounding].sort((a, b) => kindRank(a) - kindRank(b) || a.enter - b.enter);
    for (const b of beats) {
      const base = { ch: b.ch, k: b.k, n: b.n, fact: b.fact, beat: b, open: Boolean(b.fact.slot) };
      if (b.subj) put(b.subj, { ...base, own: true });
      for (const o of b.others) put(o, { ...base, own: false });
      if (b.subj) run.set(b.subj, (run.get(b.subj) ?? 0) + 2);
      for (const o of b.others) run.set(o, (run.get(o) ?? 0) + 1);
    }
    bars.push(bar);
    barOf.set(ch.chapter, bar);
  }
  function put(v, note) {
    v.notes.push(note);
    if (!v.byBar.has(note.ch)) v.byBar.set(note.ch, []);
    v.byBar.get(note.ch).push(note);
    if (v.first == null) v.first = note.ch;
    v.last = note.ch;
    if (note.own) { v.own++; v.lastOwn = note.ch; } else v.cue++;
  }
  // The book up to the reader's chapter as runs of written bars and unwritten stretches.
  const spans = [];
  const first = man.first_chapter ?? 1;
  for (let c = first; c <= view.pos; c++) {
    const written = barOf.has(c);
    const last = spans[spans.length - 1];
    if (written) {
      if (last && last.type === "bars") last.chs.push(c); else spans.push({ type: "bars", chs: [c] });
    } else if (last && last.type === "gap") { last.to = c; last.n++; } else spans.push({ type: "gap", from: c, to: c, n: 1 });
  }
  const lastBar = bars.length ? bars[bars.length - 1].ch : null;
  return { view, man, pos: view.pos, total: man.last_chapter, voices, bars, barOf, spans, lastBar, endsWritten: lastBar === view.pos };
}

// The voice a sheet lifts on opening: the bar's lead.
export const liftedOf = (bar) => bar?.lead ?? null;

// A note of voice v at beat k of a bar.
export const noteAt = (v, ch, k) => (v.byBar.get(ch) ?? []).find((n) => n.k === k) ?? null;

// How much a voice sounds inside a set of bars: a note of its own counts double, a mention once.
export function soundIn(v, chs) {
  let s = 0;
  for (const c of chs) for (const n of v.byBar.get(c) ?? []) s += n.own ? 2 : 1;
  return s;
}

// "French scoring" for the overview of earlier bars: the busiest voices of each kind get a staff.
export function castByKind(model, chs, quota) {
  const fams = [];
  for (const kind of KINDS) {
    const all = [...model.voices.values()].filter((v) => v.kind === kind).map((v) => ({ v, s: soundIn(v, chs) })).filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s || b.v.w - a.v.w || (a.v.id < b.v.id ? -1 : 1));
    const q = quota[kind] ?? 0;
    const rows = all.slice(0, q).map((x) => x.v).sort((a, b) => a.enter - b.enter);
    const rest = all.slice(q).map((x) => x.v);
    if (rows.length || rest.length) fams.push({ kind, rows, rest });
  }
  return fams;
}

// The facts that join two voices: one is the subject and the fact names the other. In order, with what lies
// between consecutive ones (the folds): bars of the score, and stretches not written yet.
export function duetOf(model, a, b) {
  const links = [];
  for (const bar of model.bars) {
    for (const beat of bar.beats) {
      if ((beat.subj === a && beat.others.includes(b)) || (beat.subj === b && beat.others.includes(a))) links.push({ bar, beat });
    }
  }
  const folds = [];
  for (let i = 0; i < links.length; i++) {
    const from = i === 0 ? null : links[i - 1];
    const to = links[i];
    folds.push(between(model, from, to));
  }
  const tail = links.length ? between(model, links[links.length - 1], null) : null;
  return { a, b, links, folds, tail };
}
// What a fold hides between two links (either may be null: the start of the book or the reader's chapter), as
// segments in chapter order: written bars with the number of facts folded away, and stretches not written yet.
function between(model, from, to) {
  const lo = from ? from.bar.ch : (model.man.first_chapter ?? 1);
  const hi = to ? to.bar.ch : model.pos;
  const segs = [];
  let facts = 0;
  for (let c = lo; c <= hi; c++) {
    const bar = model.barOf.get(c);
    const last = segs[segs.length - 1];
    if (!bar) {
      if (last?.type === "gap" && last.to === c - 1) last.to = c; else segs.push({ type: "gap", from: c, to: c });
      continue;
    }
    let n = 0;
    for (const beat of bar.beats) {
      const after = !from || c > from.bar.ch || beat.k > from.beat.k;
      const before = !to || c < to.bar.ch || beat.k < to.beat.k;
      if (after && before) n++;
    }
    if (!n) continue;
    facts += n;
    if (last?.type === "bars" && last.to === c - 1) { last.to = c; last.facts += n; } else segs.push({ type: "bars", from: c, to: c, facts: n });
  }
  return { segs, facts, same: Boolean(from && to && from.bar === to.bar) };
}

// A part to read: the voice's latest phrase (its last three facts, or the facts naming it if it has none) and
// its story so far (synopsis passages, plus facts no passage covers yet).
export function partOf(model, v) {
  const own = v.notes.filter((n) => n.own);
  const tail = (own.length ? own : v.notes).slice(-3);
  const syn = synopsisFor(v.e);
  return { v, own, tail, pieces: syn.pieces, loose: syn.uncovered, through: syn.through };
}
