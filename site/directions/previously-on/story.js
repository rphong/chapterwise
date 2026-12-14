import { REF } from "../../core/gate.js";
import { catchUp } from "../../core/wiki.js";
import { plain } from "./memory.js";

// Keep sentence boundaries and the author's wording, even on a narrow screen.
const titles = /\b(?:Mr|Mrs|Ms|Dr|St|Prof|Capt)\.$/;
export function passages(text) {
  const out = [], sentences = [];
  let current = "";
  for (const part of text.trim().split(/(?<=[.!?])\s+(?=[A-Z“‘"0-9])/)) {
    if (sentences.length && titles.test(sentences.at(-1))) sentences[sentences.length - 1] += " " + part;
    else sentences.push(part);
  }
  for (const sentence of sentences) {
    if (current && current.length + sentence.length > 182) {
      out.push(current);
      current = "";
    }
    current += (current ? " " : "") + sentence;
  }
  if (current) out.push(current);
  return out;
}

// Recaps are plain text. Keep offsets in the original spelling, including curly
// apostrophes. Each reader has a separate index so a rewind forgets later names.
const spellings = new WeakMap();
const normalize = text => text.replaceAll("’", "'");
const token = /[\p{L}\p{N}]+/gu;
function addName(index, name, id, rank) {
  name = normalize(name);
  const first = name.match(token)?.[0];
  if (!first || !name.startsWith(first)) return;
  if (!index.has(first)) index.set(first, []);
  index.get(first).push({ name: name.toLowerCase(), id, rank });
}
function namesFor(view) {
  if (spellings.has(view)) return spellings.get(view);
  const index = new Map();
  for (const e of view.entities.values()) {
    addName(index, e.name, e.id, 3);
    for (const alias of e.aliases) addName(index, alias.name, e.id, 2);
    const number = e.name.match(/ (\d+-\d+)$/);
    if (number) addName(index, number[1], e.id, 1);
    const pair = e.name.match(/^(\p{Lu}\p{Ll}{2,}) \p{Lu}\p{Ll}+$/u);
    if (e.type === "character" && pair && !/^(The|Old|Lady|Lord|Prince|King|Queen|Duke|Chief|Elder)$/.test(pair[1])) {
      addName(index, pair[1], e.id, 1);
    }
  }
  spellings.set(view, index);
  return index;
}

function mentionsIn({ view, names, labels, terms }, text) {
  const index = namesFor(view), source = normalize(text), out = [];
  for (const { 0: first, index: start } of source.matchAll(token)) {
    if ((out.length && start < out.at(-1).end) || source[start - 1] === "-") continue;
    let best = -1, found;
    for (const rows of [labels.get(first), index.get(first)]) {
      if (!rows) continue;
      for (const { name, id, rank } of rows) {
        const end = start + name.length;
        if (source.slice(start, end).toLowerCase() !== name || /^[\p{L}\p{N}-]/u.test(source.slice(end))) continue;
        const same = view.entities.get(id).sameAs;
        const related = !names.has(id) && same.find(o => name.split(" ").some(word => names.get(o.id)?.has(word)));
        const ref = related?.id ?? id;
        const local = names.has(ref);
        if (rank === 1 && !local && !terms.has(name)) continue;
        if (name.length === first.length && /^\s+\p{Lu}/u.test(source.slice(end))) continue;
        // Prefer the longest spelling, then a cited entry, then a full name.
        const score = name.length * 8 + Number(local) * 4 + rank;
        if (score > best) {
          best = score;
          found = { start, end, id: ref };
        } else if (score === best && found && ref !== found.id && !same.some(other => other.id === found.id)) {
          found = null;
        }
      }
    }
    if (found) out.push(found);
  }
  return out;
}

// Score shared words against the other citations in this piece, giving rare words more weight.
const common = new Set(("the and with this that those his her for from had has have was were would could should who whom " +
  "she their them they into then how its but still him which when where why what there out only all about any").split(" "));
const words = text => new Set((text.toLowerCase().match(/[\p{L}\d]{3,}/gu) ?? []).filter(t => !common.has(t)));
function citations(piece, view) {
  const counts = new Map(), names = new Map(), labels = new Map();
  const rows = piece.basis.map(id => {
    const fact = view.facts.get(id);
    if (!fact || fact.chapter < piece.from || fact.chapter > piece.to) throw Error("Missing recap fact");
    const terms = words(plain(fact, view));
    for (const word of terms) counts.set(word, (counts.get(word) ?? 0) + 1);
    const ids = [fact.about];
    for (const [, ref, label] of fact.text.matchAll(REF)) {
      ids.push(ref);
      if (!label || !view.entities.has(ref)) continue;
      const descriptive = label.includes(" ") && !/^(the|an?|his|her|their) /i.test(label) &&
        view.entities.get(ref).name.toLowerCase().includes(label.toLowerCase());
      if (/^[\p{Lu}\d]/u.test(label) || descriptive) {
        addName(labels, label, ref, 2);
      }
    }
    if (fact.same_as) ids.push(fact.same_as);
    const known = [...new Set(ids)].filter(id => view.entities.has(id));
    if (known[0] !== fact.about) throw Error("Missing recap subject");
    for (const id of known) {
      if (names.has(id)) continue;
      const e = view.entities.get(id);
      names.set(id, words([e.name, ...e.aliases.map(a => a.name)].join(" ")));
    }
    return { fact, terms, ids: known };
  });
  const terms = new Set(counts.keys());
  for (const tokens of names.values()) for (const token of tokens) terms.add(token);
  return { rows, counts, names, labels, view, terms };
}

function cast(basis, text, fraction) {
  const { rows, counts, names } = basis;
  const terms = words(text);
  const mentions = mentionsIn(basis, text), namedIds = new Set(mentions.map(m => m.id));
  const affinity = id => Number(namedIds.has(id));
  const ranked = rows.map(({ fact, terms: tokens, ids }, i) => {
    const overlap = [...tokens].reduce((s, t) => s + (terms.has(t) ? 1 / Math.sqrt(counts.get(t)) : 0), 0);
    const distance = Math.abs(fraction - (i + .5) / rows.length);
    const relevance = overlap + 1.4 * Number(ids.some(id => namedIds.has(id))) - 2.6 * distance;
    return { fact, ids, relevance, tokens };
  }).sort((a, b) => b.relevance - a.relevance);
  // Only edges stated by a cited fact. Never join two co-mentions to each other.
  const edges = [];
  for (const { ids, fact, relevance, tokens } of ranked) {
    for (const to of ids.slice(1)) {
      const from = fact.about;
      const named = affinity(from) + affinity(to);
      if (namedIds.size ? !named : fact !== ranked[0].fact) continue;
      // An unnamed neighbour needs more support than a recurring name.
      if (named === 1 && fact.same_as !== to && ![...tokens].some(t =>
        !names.get(from).has(t) && !names.get(to).has(t) && terms.has(t) && counts.get(t) <= 2)) continue;
      edges.push({ from, to, fact, named, relevance });
    }
  }
  edges.sort((a, b) => b.named - a.named || b.relevance - a.relevance);
  const roles = new Map(), links = [];
  for (const id of namedIds) {
    const row = ranked.find(r => r.ids.includes(id));
    if (row) roles.set(id, row.fact);
  }
  for (const edge of edges) {
    const { from, to, fact } = edge;
    if (edge.named < 2 && (links.length || namedIds.size >= 3)) break;
    if (links.some(l => (l.from === from && l.to === to) || (l.from === to && l.to === from))) continue;
    if (!roles.has(from)) roles.set(from, fact);
    if (!roles.has(to)) roles.set(to, fact);
    links.push(edge);
    if (links.length === 4) break;
  }
  // A fact about one subject needs no invented neighbour.
  if (!namedIds.size && !links.length) roles.set(ranked[0].fact.about, ranked[0].fact);
  const ids = [...new Set([...namedIds, ...roles.keys()])];
  const degree = id => links.filter(l => l.from === id || l.to === id).length;
  ids.sort((a, b) => affinity(b) - affinity(a) || degree(b) - degree(a));
  return { ids, roles, links, mentions };
}

export function storyboard(pieces, view) {
  const stops = [];
  // Use whole rollups where they fit, then blocks and notes at partial ends.
  for (const piece of catchUp(pieces)) {
    const basis = citations(piece, view);
    const chunks = piece.text.split(/\r?\n\s*\n/).flatMap(paragraph =>
      passages(paragraph).map((text, i) => ({ text, paragraphStart: i === 0 })));
    chunks.forEach(({ text, paragraphStart }, i) => {
      const fraction = (i + .5) / chunks.length;
      // The first passage of a stretch sits at its first chapter and the last at its last,
      // so the chapter at the reading line runs on without a jump between stretches.
      const chapter = piece.from + (chunks.length > 1 ? Math.round((piece.to - piece.from) * i / (chunks.length - 1)) : 0);
      stops.push({ piece, chapter, text, paragraphStart, ...cast(basis, text, fraction) });
    });
  }
  return stops;
}
