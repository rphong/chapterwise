// The Score: the reader's view turned into bars, beats, voices and notes. Pure data, no DOM.
// Everything here is computed from the view the gate hands over; nothing about the story is written down.
import { refIds, weight, synopsisFor } from "../../core/gate.js";

export const KINDS = ["character", "group", "place", "item", "concept", "event"];
export const KIND_MANY = { character: "characters", group: "groups", place: "places", item: "items", concept: "concepts", event: "events" };
export const KIND_ONE = { character: "character", group: "group", place: "place", item: "item", concept: "concept", event: "event" };
// Clef = kind of thing. G and F staves have five lines; X is the one-line percussion staff.
export const CLEF = { character: "G", item: "G", group: "F", place: "F", concept: "F", event: "X" };
// Ten degrees of one five-note scale per clef: staff position (0 = bottom line, 8 = top line) and MIDI note.
export const SCALE = {
  G: { pos: [-2, -1, 0, 2, 3, 5, 6, 7, 9, 10], midi: [60, 62, 64, 67, 69, 72, 74, 76, 79, 81] },
  F: { pos: [-3, -2, 0, 1, 3, 4, 5, 7, 8, 10], midi: [38, 40, 43, 45, 48, 50, 52, 55, 57, 60] },
  X: { pos: [4, 4, 4, 4, 4, 4, 4, 4, 4, 4], midi: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
};
// Octave shift per kind, for the ear only.
export const SHIFT = { character: 0, item: 12, group: 12, place: 0, concept: 12, event: 0 };

export function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// Loudness = how much the book has said of a voice so far (gate.js weight).
export function dynamic(w) {
  return w >= 200 ? "ff" : w >= 60 ? "f" : w >= 30 ? "mf" : w >= 15 ? "mp" : w >= 6 ? "p" : "pp";
}
export const GAIN = { pp: 0.25, p: 0.38, mp: 0.5, mf: 0.64, f: 0.8, ff: 1 };

export function buildModel(view, man) {
  const voices = new Map();
  for (const e of view.entities.values()) {
    const kind = KINDS.includes(e.type) ? e.type : "concept";
    const w = weight(e);
    voices.set(e.id, {
      id: e.id, e, kind, clef: CLEF[kind], name: e.name, home: hash(e.id) % 10, w, dyn: dynamic(w),
      notes: [], byBar: new Map(), first: null, last: null, own: 0, cue: 0,
    });
  }
  const put = (v, note) => {
    v.notes.push(note);
    if (!v.byBar.has(note.ch)) v.byBar.set(note.ch, []);
    v.byBar.get(note.ch).push(note);
    if (v.first == null) v.first = note.ch;
    v.last = note.ch;
    if (note.own) v.own++; else v.cue++;
  };
  const bars = [];
  const barOf = new Map();
  for (const ch of view.chapters) {
    const n = ch.facts.length;
    const beats = ch.facts.map((raw, k) => {
      const fact = view.facts.get(raw.id) ?? raw;
      const subj = voices.get(raw.about) ?? null;
      const others = [...new Set(refIds(raw.text))].filter((id) => id !== raw.about && voices.has(id)).map((id) => voices.get(id));
      return { ch: ch.chapter, k, n, fact, subj, others };
    });
    const bar = { ch: ch.chapter, title: ch.title, n, beats };
    bars.push(bar);
    barOf.set(ch.chapter, bar);
    for (const b of beats) {
      const base = { ch: b.ch, k: b.k, n: b.n, fact: b.fact, beat: b, open: Boolean(b.fact.slot), fix: Boolean(b.fact.corrects) };
      // Pitch = who else is in the fact; a fact about the voice alone sits on its own home pitch.
      if (b.subj) put(b.subj, { ...base, own: true, deg: (b.others[0] ?? b.subj).home });
      for (const o of b.others) put(o, { ...base, own: false, deg: (b.subj ?? o).home });
    }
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
  const runs = spans.filter((s) => s.type === "bars");
  const lastBar = bars.length ? bars[bars.length - 1].ch : null;
  return { view, man, pos: view.pos, total: man.last_chapter, voices, bars, barOf, spans, runs, lastBar, endsWritten: lastBar === view.pos };
}

// How much a voice sounds inside a set of bars: a note of its own counts double, a mention once.
export function soundIn(v, chs) {
  let s = 0;
  for (const c of chs) for (const n of v.byBar.get(c) ?? []) s += n.own ? 2 : 1;
  return s;
}
const rank = (chs) => (a, b) => b.s - a.s || b.v.w - a.v.w || (a.v.id < b.v.id ? -1 : 1);
const entrance = (chs) => (v) => { for (const c of chs) if (v.byBar.has(c)) return c; return 1e9; };

// "French scoring" by kind: the busiest voices of each kind in these bars get a staff, the rest share one line.
export function castByKind(model, chs, quota, keep = null) {
  const enter = entrance(chs);
  const fams = [];
  for (const kind of KINDS) {
    const all = [...model.voices.values()].filter((v) => v.kind === kind).map((v) => ({ v, s: soundIn(v, chs) })).filter((x) => x.s > 0).sort(rank(chs));
    const q = quota[kind] ?? 0;
    const lead = all.slice(0, q).map((x) => x.v).sort((a, b) => enter(a) - enter(b) || b.w - a.w);
    const rest = all.slice(q).map((x) => x.v);
    // A voice that had a row in the system before keeps it.
    let rows = lead;
    const before = keep?.find((f) => f.kind === kind)?.rows;
    if (before) {
      rows = new Array(Math.max(q, lead.length)).fill(null);
      const free = [];
      for (const v of lead) { const i = before.indexOf(v); if (i >= 0 && i < rows.length) rows[i] = v; else free.push(v); }
      for (let i = 0; i < rows.length && free.length; i++) if (!rows[i]) rows[i] = free.shift();
    }
    if (rows.some(Boolean) || rest.length) fams.push({ kind, rows, rest });
  }
  return fams;
}

// The busiest voices of any kind in these bars, kept in kind order; everything else is one line.
export function castTop(model, chs, k) {
  const enter = entrance(chs);
  const all = [...model.voices.values()].map((v) => ({ v, s: soundIn(v, chs) })).filter((x) => x.s > 0).sort(rank(chs));
  const lead = all.slice(0, k).map((x) => x.v);
  const rest = all.slice(k).map((x) => x.v);
  const fams = KINDS.map((kind) => ({ kind, rows: lead.filter((v) => v.kind === kind).sort((a, b) => enter(a) - enter(b) || b.w - a.w), rest: [] }))
    .filter((f) => f.rows.length);
  return { fams, rest };
}

// The voice a sketch frame solos: the heaviest character heard in the last three bars, the lead aside.
export function soloChoice(model) {
  const tail = model.bars.slice(-3).map((b) => b.ch);
  const cs = [...model.voices.values()].filter((v) => v.kind === "character" && soundIn(v, tail) > 0 && v.own >= 3).sort((a, b) => b.w - a.w);
  return cs[1] ?? cs[0] ?? [...model.voices.values()].sort((a, b) => b.w - a.w)[0] ?? null;
}

// A part: one voice's line cut into bars that sound, rests that are counted, and stretches not written yet.
export function partItems(model, v, from, to) {
  const items = [];
  for (const span of model.spans) {
    if (span.type === "gap") {
      const a = Math.max(span.from, from), b = Math.min(span.to, to);
      if (a <= b && items.length) items.push({ type: "gap", from: a, to: b, n: b - a + 1 });
      continue;
    }
    for (const c of span.chs) {
      if (c < from || c > to) continue;
      const notes = v.byBar.get(c);
      const last = items[items.length - 1];
      if (notes) items.push({ type: "bar", ch: c, notes });
      else if (last && last.type === "rest" && last.to === c - 1) { last.to = c; last.n++; } else items.push({ type: "rest", from: c, to: c, n: 1 });
    }
  }
  while (items.length && items[0].type !== "bar") items.shift();
  return items;
}

export function partOf(model, v) {
  const own = v.notes.filter((n) => n.own);
  const tail = own.slice(-3);
  const syn = synopsisFor(v.e);
  const end = model.pos;
  const tailFrom = tail.length ? tail[0].ch : (v.first ?? end);
  return {
    v, own, tail, tailItems: partItems(model, v, tailFrom, end),
    verses: syn.pieces.map((p) => ({ piece: p, items: partItems(model, v, Math.max(p.from, v.first ?? p.from), p.to) })),
    loose: syn.uncovered, through: syn.through,
  };
}
