import { REF, rangeText } from "../../core/gate.js";

export const escape = value => String(value).replace(/[&<>"']/g, c =>
  ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[c]);
const word = /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu;
export const keys = s => [...s.matchAll(word)].map(m => m[0].toLowerCase().replaceAll("’", "'"));
export const dateOrder = (a,b) => a.chapter - b.chapter || a.order - b.order;

// Replay only the name changes inside this view. A later alias must never
// change the spelling of an earlier match, including in synopsis links.
export function indexView(view, first) {
  const names = new Map(), rows = new Map(), byWord = new Map();
  const name = (id, when) => names.get(id)?.findLast(n => n.since <= when)?.label;
  function resolve(text, when, links = false) {
    let out = "", cursor = 0;
    const plain = s => links ? escape(s) : s;
    for (const m of text.matchAll(REF)) {
      const known = name(m[1], when), label = m[2] ?? known ?? "…";
      out += plain(text.slice(cursor, m.index));
      out += links && known ? `<a href="#/e/${encodeURIComponent(m[1])}">${escape(label)}</a>` : plain(label);
      cursor = m.index + m[0].length;
    }
    return out + plain(text.slice(cursor));
  }
  for (const c of view.chapters) {
    for (const e of c.entities) names.set(e.id, [{since:c.chapter, label:e.name}]);
    for (const f of c.facts) {
      if (f.slot === "name" && f.alias) names.get(f.about)?.push({since:c.chapter, label:f.alias});
    }
    for (const f of c.facts) {
      const text = resolve(f.text, c.chapter);
      const row = {fact:view.facts.get(f.id), text, tokens:[]};
      rows.set(f.id, row);
      for (const m of text.matchAll(word)) {
        const key = keys(m[0])[0], i = row.tokens.length;
        const token = {value:m[0], key, start:m.index, end:m.index + m[0].length, i, row};
        row.tokens.push(token);
        if (!byWord.has(key)) byWord.set(key, []);
        byWord.get(key).push(token);
      }
    }
  }

  // Positional postings allow arbitrary phrase length without generating
  // every substring. Keep the precise tap even on a repeated word in a fact.
  function matches(sequence, owner = null, tap = null) {
    const facts = new Map();
    for (const t of byWord.get(sequence[0]) ?? []) {
      const {id, about} = t.row.fact;
      if (owner && about !== owner) continue;
      if (!sequence.every((k,j) => t.row.tokens[t.i+j]?.key === k)) continue;
      if (!facts.has(id) || t === tap) facts.set(id, t);
    }
    return [...facts.values()];
  }
  const paired = new Set();
  for (const [k, postings] of byWord) {
    const distinct = new Set(postings.map(t => t.row.fact));
    if (distinct.size === 2 && new Set([...distinct].map(f => f.chapter)).size === 2) paired.add(k);
  }
  function cut(t, length = 1, all = paired.has(t.key), other = null) {
    const owner = t.row.fact.about;
    const tokens = t.row.tokens.slice(t.i,t.i+length);
    const phrase = t.row.text.slice(t.start,tokens.at(-1).end);
    const uses = matches(tokens.map(w => w.key), all ? null : owner, t);
    const i = uses.indexOf(t);
    const second = uses.find(u => u === other && u !== t) ?? (uses.length > 1 ? uses[(i+uses.length-1)%uses.length] : null);
    const pair = [t, second].filter(Boolean);
    const strike = all && uses.length === 2 && second.row.fact.chapter !== t.row.fact.chapter;
    const [a,b] = pair.map(u => u.row.fact.chapter).sort((a,b)=>a-b);
    const steps = strike ? view.chapters.map(c => c.chapter).filter(n => n>a && n<=b) : [];
    const missing = strike ? gaps(view,a+1,b) : [];
    return {pair, owner, all, length, uses, phrase, steps, missing, strike};
  }
  return {rows, name, resolve, matches, paired, cut, gap:rangeText(gaps(view, first, view.pos))};
}

function gaps(v, a, b) {
  const absent = [];
  for (let i=a;i<=b;i++) if (!v.byChapter.has(i)) absent.push(i);
  return absent;
}

// The script chooses words, never dates, counts or invented text.
export function opening(index, entity) {
  const {rows, matches, cut} = index;
  const special = matches(keys("Minsk Street"), entity.id);
  if (special.length >= 2) return cut(special.at(-1), 2, false);
  const own = (entity.facts.length ? entity.facts : entity.mentions).map(f => rows.get(f.id));
  let best, score = -1;
  for (const row of own.slice(-12).reverse()) {
    for (const t of row.tokens) {
      for (const n of [2,1]) {
        const seq = row.tokens.slice(t.i,t.i+n).map(w => w.key);
        const count = matches(seq, row.fact.about).length;
        const value = (count > 1 ? 100 : 0) + Math.min(16,seq.join(" ").length) + (n === 2 ? 3 : 0);
        if (value > score) { best = [t,seq.length]; score = value; }
      }
    }
  }
  return best && cut(...best, false);
}
