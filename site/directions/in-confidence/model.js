// In Confidence: the staged rules. The wiki does not record who in the story was shown what, so these rules
// stand in for that record. They read only the reader's view (site/core/wiki.js), nothing else. See DESIGN.md.
import { refIds, weight } from "../../core/gate.js";

const REF = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g;
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Every name the reader's view has for an entity: its current name, then the names attached since, by chapter.
export function namesOf(e) {
  return [e.name, ...e.aliases.map((a) => a.name)];
}
export function stackOf(e) {
  const first = e.nameSince ?? e.intro;
  const rows = [{ name: e.name, chapter: first }, ...e.aliases.map((a) => ({ name: a.name, chapter: a.chapter }))];
  return rows.sort((a, b) => (a.name === e.name ? -1 : b.name === e.name ? 1 : a.chapter - b.chapter));
}

// A written-out name: whole words, case-sensitive except a leading "The" ("the Fool" names The Fool).
const reCache = new Map();
export function nameRe(n) {
  let r = reCache.get(n);
  if (!r) {
    const body = n.startsWith("The ") ? `[Tt]he ${escRe(n.slice(4))}` : escRe(n);
    r = new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, "gu");
    reCache.set(n, r);
  }
  r.lastIndex = 0;
  return r;
}
const probeOf = (n) => (n.startsWith("The ") ? n.slice(1) : n);
// The text with its links blanked, so written-out names are only found outside links.
const bare = (t) => String(t).replace(REF, (m) => " ".repeat(m.length));

// Rule 1. A text names someone if it is about them, links them, or writes out one of their names.
export function buildIndex(view) {
  const ents = [...view.entities.values()].map((e) => ({ e, names: namesOf(e).filter((n) => n.length >= 3) }));
  const named = new Map();
  for (const f of view.facts.values()) {
    const ids = new Set([f.about, ...refIds(f.text)]);
    const b = bare(f.text);
    for (const { e, names } of ents) {
      if (ids.has(e.id)) continue;
      for (const n of names) {
        if (b.includes(probeOf(n)) && nameRe(n).test(b)) { ids.add(e.id); break; }
      }
    }
    named.set(f.id, ids);
  }
  const newestFirst = [...view.facts.values()].sort((a, b) => b.chapter - a.chapter || b.order - a.order);
  return { view, named, newestFirst };
}

// Every line on someone's page: each fact that names them, newest first.
export function linesOf(idx, e) {
  return idx.newestFirst.filter((f) => idx.named.get(f.id).has(e.id));
}

// Rule 2 (the concept's own first version): the lines a knower keeps are the facts whose text names both.
export function shared(idx, a, b) {
  return linesOf(idx, a).filter((f) => idx.named.get(f.id).has(b.id));
}

// The names a fact uses for someone. The words on the page beat the wiki's link labels: a label is only
// counted when the fact writes out none of their names. Labels are matched to the name they shorten.
export function namesUsed(f, e) {
  const b = bare(f.text);
  const written = namesOf(e).filter((n) => b.includes(probeOf(n)) && nameRe(n).test(b));
  if (written.length) return written;
  const out = [];
  for (const m of String(f.text).matchAll(REF)) {
    if (m[1] !== e.id || !m[2]) continue;
    const label = m[2].trim();
    const hit = namesOf(e).find((n) => n.toLowerCase() === label.toLowerCase())
      ?? namesOf(e).find((n) => n.toLowerCase().startsWith(`${label.toLowerCase()} `));
    if (hit) out.push(hit);
  }
  return [...new Set(out)];
}

// Rule 3. The names a knower uses for someone: their names written in pages about the knower.
// Returns [{name, chapter}] in the order of the subject's stack, chapter = first page that uses it.
export function namesFor(idx, subject, knower) {
  const first = new Map();
  for (const f of knower.facts) {
    if (!idx.named.get(f.id)?.has(subject.id)) continue;
    for (const n of namesUsed(f, subject)) if (!first.has(n) || f.chapter < first.get(n)) first.set(n, f.chapter);
  }
  return stackOf(subject).filter((r) => first.has(r.name)).map((r) => ({ name: r.name, chapter: first.get(r.name) }));
}

// Rule 4. Knowers: characters and groups with shared pages, most shared first; the subject's own other
// identities (sameAs) are the subject, not knowers.
export function knowersOf(idx, subject) {
  const self = new Set([subject.id, ...subject.sameAs.map((s) => s.id)]);
  const count = new Map();
  const last = new Map();
  for (const f of linesOf(idx, subject)) {
    for (const id of idx.named.get(f.id)) {
      if (self.has(id)) continue;
      const k = idx.view.entities.get(id);
      if (!k || (k.type !== "character" && k.type !== "group")) continue;
      count.set(id, (count.get(id) ?? 0) + 1);
      if (!last.has(id)) last.set(id, f.chapter);
    }
  }
  return [...count].map(([id, n]) => ({ k: idx.view.entities.get(id), n, last: last.get(id) }))
    .sort((a, b) => b.n - a.n || b.last - a.last || a.k.name.localeCompare(b.k.name));
}

// The page opens on the heaviest character.
export function heaviest(view) {
  return [...view.entities.values()].filter((e) => e.type === "character")
    .sort((a, b) => weight(b) - weight(a) || a.name.localeCompare(b.name))[0] ?? null;
}

// The knower the frames feature: the character with the most shared pages whose own pages call the subject
// by a name other than the subject's current one; else the character with the most shared pages.
export function featured(idx, subject, knowers) {
  const people = knowers.filter((x) => x.k.type === "character");
  const named = people.find((x) => namesFor(idx, subject, x.k).some((r) => r.name !== subject.name));
  return named ?? people[0] ?? knowers[0] ?? null;
}

// An abstract colour per id (a hash into a fixed set of inks), never an emblem.
const INKS = [
  [214, 72, 34], [338, 68, 36], [160, 70, 24], [268, 52, 38], [190, 80, 26],
  [4, 66, 40], [236, 58, 40], [300, 48, 34], [136, 48, 26], [176, 64, 22],
];
const inkFrom = ([hue, s, l]) => ({
  hue, deep: `hsl(${hue} ${s}% ${l}%)`, mid: `hsl(${hue} ${s - 10}% ${l + 22}%)`,
  pale: `hsl(${hue} ${Math.round(s * 0.55)}% 93%)`, wash: `hsl(${hue} ${Math.round(s * 0.5)}% 88%)`,
});
const hashOf = (id) => {
  let h = 2166136261;
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h;
};
export function inkOf(id) {
  return inkFrom(INKS[hashOf(id) % INKS.length]);
}
// Inks for everyone on one screen: each id's own ink, moved to the next free one if a neighbour has it.
export function inksFor(ids) {
  const used = new Set();
  const out = new Map();
  for (const id of ids) {
    let i = hashOf(id) % INKS.length;
    for (let n = 0; n < INKS.length && used.has(i); n++) i = (i + 1) % INKS.length;
    used.add(i);
    out.set(id, inkFrom(INKS[i]));
  }
  return out;
}
