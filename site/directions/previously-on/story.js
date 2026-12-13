import { refIds } from "../../core/gate.js";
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

// Punctuation, links and suffixes differ between prose and facts. Score shared
// words against the other citations in this piece, giving rare words more weight.
const common = new Set(("the and with this that those his her for from had has have was were would could should who whom " +
  "she their them they into then how its but still him which when where why what there out only all about any").split(" "));
const words = text => new Set((text.toLowerCase().match(/[\p{L}\d]{3,}/gu) ?? []).filter(t => !common.has(t)));
function citations(piece, view) {
  const counts = new Map(), names = new Map();
  const rows = piece.basis.map(id => {
    const fact = view.facts.get(id);
    if (!fact || fact.chapter < piece.from || fact.chapter > piece.to) throw Error("Missing recap fact");
    const terms = words(plain(fact, view));
    for (const word of terms) counts.set(word, (counts.get(word) ?? 0) + 1);
    const ids = [fact.about, ...refIds(fact.text)];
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
  return { rows, counts, names };
}

function cast({ rows, counts, names }, text, fraction) {
  const terms = words(text);
  const matches = new Map();
  for (const [id, tokens] of names) matches.set(id, Math.min(2, [...tokens].filter(t => terms.has(t)).length));
  const affinity = id => matches.get(id);
  const ranked = rows.map(({ fact, terms: tokens, ids }, i) => {
    const overlap = [...tokens].reduce((s, t) => s + (terms.has(t) ? 1 / Math.sqrt(counts.get(t)) : 0), 0);
    const distance = Math.abs(fraction - (i + .5) / rows.length);
    const relevance = overlap + 1.4 * Math.max(0, ...ids.map(affinity)) - 2.6 * distance;
    return { fact, ids, relevance, tokens };
  }).sort((a, b) => b.relevance - a.relevance);
  // Only edges stated by a cited fact. Never join two co-mentions to each other.
  const edges = [];
  for (const { ids, fact, relevance, tokens } of ranked) {
    for (const to of ids.slice(1)) {
      const from = fact.about;
      const named = Number(affinity(from) > 0) + Number(affinity(to) > 0);
      // A recurring name by itself is weak evidence. Look for shared words
      // beyond the two names before drawing a second fact from the same block.
      const action = [...tokens].some(t => !names.get(from).has(t) && !names.get(to).has(t) &&
        terms.has(t) && counts.get(t) <= 2);
      edges.push({ from, to, fact, named, action,
        score: relevance + 1.8 * affinity(to) + affinity(from) + named * 1.8 });
    }
  }
  edges.sort((a, b) => b.score - a.score);
  const roles = new Map(), links = [];
  const put = (id, fact) => { if (!roles.has(id) && roles.size < 4) roles.set(id, fact); };
  for (const edge of edges) {
    const { from, to, fact, score } = edge;
    if (links.length && score < edges[0].score - 3.2) break;
    if (links.length && edge.named < 2 && !edge.action && fact !== links[0].fact) continue;
    if (links.length && !affinity(from) && !affinity(to) && fact !== ranked[0].fact) continue;
    if (roles.size + Number(!roles.has(from)) + Number(!roles.has(to)) > 4) continue;
    if (links.some(l => (l.from === from && l.to === to) || (l.from === to && l.to === from))) continue;
    put(from, fact);
    put(to, fact);
    links.push(edge);
    if (links.length === 4) break;
  }
  // A fact about one subject needs no invented neighbour.
  if (!links.length) put(ranked[0].fact.about, ranked[0].fact);
  const ids = [...roles.keys()];
  const degree = id => links.filter(l => l.from === id || l.to === id).length;
  ids.sort((a, b) => degree(b) - degree(a) || affinity(b) - affinity(a));
  // The small screen keeps the centre and two neighbours. Preserve a real edge
  // there even when two separate pairs have equally good name matches.
  if (links.length && ids.length === 4) {
    const pair = links.find(l => l.from === ids[0] || l.to === ids[0]);
    if (pair && (pair.from === ids[3] || pair.to === ids[3])) [ids[1], ids[3]] = [ids[3], ids[1]];
  }
  return { ids, roles, links };
}

export function storyboard(pieces, view) {
  const stops = [];
  // Use whole rollups where they fit, then blocks and notes at partial ends.
  for (const piece of catchUp(pieces)) {
    const chunks = passages(piece.text), basis = citations(piece, view);
    chunks.forEach((text, i) => {
      const fraction = (i + .5) / chunks.length;
      const chapter = piece.from + Math.floor((piece.to - piece.from + 1) * fraction);
      stops.push({ piece, chapter, text, ...cast(basis, text, fraction) });
    });
  }
  return stops;
}
