// The questions the book has raised, built from the reader's view and nothing else. Two rules (DESIGN.md):
//  (a) "Who is ...?": a character whose name, for a stretch of chapters, is a description (it has a word in
//      lower case other than a linking word). Raised where that name begins; tied off where the view renames them.
//  (b) "Where is ...?" / "What happens to ...?": a status fact (characters and items) that leaves someone missing,
//      at large, in hiding, unaccounted for or held. The next status that does neither ties it off; a later status
//      in the same family keeps the same question running.
// Everything here is a function of the view: no list of names, facts or chapters is typed in.
import { REF } from "../../core/gate.js";

const LINK = new Set(["of", "the", "de", "van", "von", "du", "la", "le", "al", "and", "da", "di", "del", "der", "den", "bin", "ibn", "y", "zu"]);
const akey = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const split = (name) => String(name).trim().split(/\s+/);
const bare = (w) => w.toLowerCase().replace(/[^a-z]/g, "");
const lowerWord = (w) => /^[a-z]/.test(w) && !LINK.has(bare(w));

// A name that reads as a description: "Gray-eyed inspector", "Girl at the amulet stall".
export const describes = (name) => split(name).some(lowerWord);

// Status families. A settling phrase wins over a raising word in the same fact ("the missing detective is dead").
// Verbs after "have" belong to a plural subject, never the entity itself ("the symptoms have disappeared").
const HELD = /\b(kidnapped|abducted|imprisoned|jailed|captive|in custody|under arrest|arrested|detained|being taken in|taken (?:in|prisoner|captive|hostage)|held (?:captive|prisoner|hostage|in))\b/i;
const WHERE = /(?<!\bhave )\b(missing|vanish(?:ed|es|ing)?|disappear(?:ed|s)?|at large|whereabouts (?:are|is|remain) unknown|in hiding|into hiding|on the run|escapes|escaped|fled|flees|fleeing|wanted)\b/i;
const GONE = /\b(has not (?:reached|arrived|returned|been seen)|have not seen|not been seen|no trace|unaccounted)\b/i;
const SETTLED = /\b(is dead|are dead|has died|is killed|has been (?:killed|rescued|freed|released|found)|is (?:rescued|freed|released|found|alive|back)|returns home|has returned)\b/i;
export function unsettled(text) {
  const t = String(text).replace(REF, (_, id, label) => label ?? id);
  if (SETTLED.test(t)) return null;
  if (WHERE.test(t)) return { family: "where", ask: "Where is " };
  if (GONE.test(t)) return { family: "where", ask: "What happened to " };
  if (HELD.test(t)) return { family: "held", ask: "What happens to " };
  return null;
}

// The names an entity has had, each with the chapter it began and the chapter the next one replaced it. The first
// name is the one the entity was introduced under (its chapter record); each later one comes from a name fact.
export function nameStretches(view, e) {
  const first = view.byChapter.get(e.intro)?.entities.find((x) => x.id === e.id)?.name ?? e.name;
  const out = [];
  let name = first, from = e.intro, by = null;
  for (const f of e.facts) {
    if (f.slot !== "name" || !f.alias || akey(f.alias) === akey(name)) continue;
    out.push({ name, from, by, to: f.chapter, next: f });
    name = f.alias; from = f.chapter; by = f;
  }
  out.push({ name, from, by, to: null, next: null });
  return out;
}
const nameAt = (stretches, chapter) => stretches.findLast((s) => s.from <= chapter)?.name ?? stretches[0].name;

// Words the view writes in lower case: a description's first word is lowered only if the book does so too.
function lowerSet(view) {
  const set = new Set();
  for (const f of view.facts.values()) {
    for (const m of String(f.text).replace(REF, " ").matchAll(/(?:^|[^\p{L}'’-])([a-z][\p{L}'’-]*)/gu)) set.add(m[1]);
  }
  return set;
}
// "Gray-eyed inspector" -> "the gray-eyed inspector"; "Anna's fiancé" stays; "The Apothecary" -> "the Apothecary".
export function phrase(name, lower) {
  const w = split(name);
  if (/^(the|a|an)$/i.test(w[0])) return [w[0].toLowerCase(), ...w.slice(1)].join(" ");
  if (!describes(name)) return name;
  const cut = w.findIndex(lowerWord);
  if (w.slice(0, cut).some((x) => /['’]s$|s['’]$/.test(x))) return name;
  // The first word is lowered when the book writes it in lower case, or when it is a compound like "Gray-eyed".
  if (lower.has(w[0].toLowerCase()) || /^[A-Z][a-z]*-[a-z]/.test(w[0])) w[0] = w[0].toLowerCase();
  return "the " + w.join(" ");
}

// The fact that raised a "who" question: the entity's first own fact in the chapter its name began, else the first
// mention there, else the earliest after.
function raiser(e, from, to) {
  const inside = (f) => f.chapter >= from && (to == null || f.chapter < to);
  const order = (a, b) => a.chapter - b.chapter || a.order - b.order;
  return e.facts.filter((f) => f.chapter === from).sort(order)[0] ?? e.mentions.filter((f) => f.chapter === from).sort(order)[0]
    ?? [...e.facts, ...e.mentions].filter(inside).sort(order)[0] ?? null;
}

export function questionsOf(view) {
  const lower = lowerSet(view), out = [];
  for (const e of view.entities.values()) {
    if (e.type !== "character" && e.type !== "item") continue;
    const names = nameStretches(view, e);
    if (e.type === "character") {
      for (const s of names) {
        if (!describes(s.name)) continue;
        out.push({
          id: `who:${e.id}:${s.from}`, rule: "who", about: e.id, asked: `Who is ${phrase(s.name, lower)}?`,
          raised: s.from, by: s.by ?? raiser(e, s.from, s.to), answered: s.to, answer: s.next,
          answerText: s.next ? `Named ${s.next.alias}` : null, again: [],
        });
      }
    }
    let open = null;
    for (const f of e.facts) {
      if (f.slot !== "status") continue;
      const k = unsettled(f.text);
      if (open && k && k.family === open.family) { open.again.push(f); continue; }
      if (open) { open.answered = f.chapter; open.answer = f; open.answerText = null; out.push(open); open = null; }
      if (k) {
        const name = nameAt(names, f.chapter);
        open = {
          id: `${k.family}:${e.id}:${f.chapter}`, rule: k.family, about: e.id, family: k.family,
          asked: k.ask + phrase(name, lower) + "?", raised: f.chapter, by: f, answered: null, answer: null, again: [],
        };
      }
    }
    if (open) out.push(open);
  }
  // Newest first, then by entity id so the order is the same on every run.
  return out.sort((a, b) => b.raised - a.raised || (a.id < b.id ? -1 : 1));
}

// Group by light. A question is open as of the reader's chapter when nothing in the view has answered it.
export function asked(view) {
  const list = questionsOf(view), byLight = new Map();
  for (const q of list) {
    q.open = q.answered == null;
    if (!byLight.has(q.about)) byLight.set(q.about, []);
    byLight.get(q.about).push(q);
  }
  return { list, open: list.filter((q) => q.open), answered: list.filter((q) => !q.open), byLight };
}
