import { REF, weight } from "../../core/gate.js";

const word = /\p{L}+(?:-\p{L}+)*/gu;
export function tokens(text) {
  return new Set(Array.from(text.matchAll(word), m => m[0].toLowerCase()));
}

export const newest = (a, b) => b.chapter - a.chapter || b.order - a.order;
const byWeight = (a, b) => weight(b) - weight(a) || a.name.localeCompare(b.name);
const bySubject = facts => new Set(facts.map(f => f.about));

export function dictionary(view) {
  const subjects = [...view.entities.values()].sort(byWeight);
  const names = new Map(), former = new Map(), postings = new Map(), copy = new Map();
  const all = [...view.facts.values()];
  // Chapter-end labels, including name changes later in the same chapter.
  const same = name => name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  for (const ch of view.chapters) {
    for (const e of ch.entities) names.set(e.id, e.name);
    for (const f of ch.facts) {
      if (f.slot !== "name" || !f.alias) continue;
      const before = names.get(f.about);
      if (same(before) === same(f.alias)) continue;
      for (const t of tokens(before)) {
        if (!former.has(t)) former.set(t, new Set());
        former.get(t).add(f.about);
      }
      names.set(f.about, f.alias);
    }
    const resolve = (_, id, label) => {
      if (!names.has(id)) throw Error("Reference not in chapter");
      return label ?? names.get(id);
    };
    for (const f of ch.facts) {
      const text = f.text.replace(REF, resolve);
      copy.set(f.id, text);
      for (const t of tokens(text)) {
        if (!postings.has(t)) postings.set(t, new Set());
        postings.get(t).add(f.id);
      }
    }
    for (const p of ch.synopses ?? []) copy.set(p, p.text.replace(REF, resolve));
  }

  const lead = subjects.find(e => e.type === "character" && e.facts.length);
  const source = lead && lead.facts.slice().sort(newest)[0];
  const opening = source ? [...tokens(copy.get(source.id))].filter(t =>
    t.length >= 4 && [...postings.get(t)].some(id =>
      id !== source.id && view.facts.get(id).chapter === source.chapter)) : [];
  const seed = opening.slice(0, 6);
  const preview = lead && seed.find(t => !tokens(lead.name).has(t));

  function search(query) {
    const facts = all.filter(f => query.every(t => postings.get(t)?.has(f.id)));
    const ids = bySubject(facts);
    return { facts, ids };
  }

  function bank(query) {
    const { facts, ids } = search(query);
    const subset = query.length && new Set(facts.map(f => f.id));
    const keys = [];
    for (const [t, list] of postings) {
      if (t.length < 4 || query.includes(t)) continue;
      const hits = subset ? [...list].filter(id => subset.has(id)) : [...list];
      if (!hits.length || hits.length === facts.length) continue;
      const old = former.get(t);
      // A word from the former name of a surviving subject beats a tie by association.
      const about = old && hits.map(id => view.facts.get(id)).find(f => old.has(f.about));
      const owner = about && view.entities.get(about.about);
      keys.push({ t, count: hits.length, old: Boolean(old), own: Boolean(owner),
        score: owner ? weight(owner) : 0 });
    }
    const first = t => {
      const i = seed.indexOf(t);
      return i === -1 ? seed.length : i;
    };
    keys.sort((a, b) => (!query.length && first(a.t) - first(b.t))
      || b.old - a.old || a.count - b.count || b.own - a.own || b.score - a.score
      || b.t.length - a.t.length || a.t.localeCompare(b.t));
    return { keys, facts, ids };
  }
  return { source, preview, subjects, copy, bank, search, postings, seed };
}
