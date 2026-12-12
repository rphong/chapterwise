import { refIds, renderRefs } from "../../core/gate.js";
import { firstSentence, plain } from "./memory.js";

const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const current = f => f && !f.correctedBy;
const sentences = Intl.Segmenter && new Intl.Segmenter("en", { granularity: "sentence" });
const split = s => sentences ? sentences.segment(s) : [{ segment: s }];

function clause(text, e) {
  // Keep the complete sentence when the ordinary preview would cut it short.
  const short = firstSentence(text);
  const sentence = short.endsWith("…") ? [...split(text)][0].segment.trim() : short;
  const prefix = sentence.split(/; (?!but |yet |however |except |instead |though )/i)[0];
  if (prefix.length <= 90) return prefix;
  const lead = prefix.match(/^([^:]{24,90} (?:have|has) [^:]{4,28}): /);
  if (lead) return lead[1];
  const names = [e.name, "The " + e.name];
  for (const name of names) {
    if (sentence.startsWith(name + ", ")) {
      const appositive = sentence.slice(name.length + 2).match(/^((?:an? |the |one of |[^,]+['’]s )[^,]{4,82}), (?:is|was|has|had|kept|[a-z]+ed) /);
      if (appositive) return cap(appositive[1]);
    }
    if (sentence.startsWith(name + " is ")) {
      const phrase = sentence.slice(name.length + 4).match(/^((?:an? |the )[^,;]+?)(?: [a-z]+ed with | who |, (?:an? |and |so )|; )/);
      if (phrase && phrase[1].length >= 12) return cap(phrase[1]);
    }
  }
  return prefix;
}

// A mention may sit in a later sentence. Keep the reference in the extract.
function mention(e, view) {
  const options = [];
  for (const f of e.mentions.filter(current)) {
    const text = renderRefs(f.text, view, (entry, label) =>
      entry === e ? "\u0001" + label : label, s => s);
    for (const { segment } of split(text)) {
      if (!segment.includes("\u0001")) continue;
      const s = segment.replaceAll("\u0001", "").trim();
      if (s.length <= 90) return s;
      options.push(s);
    }
  }
  options.sort((a, b) => a.length - b.length);
  return options[0] ?? e.aliases[0]?.name ?? "";
}

// Keep the reporter and any doubts in a description. Cut a shorter phrase
// only where the fact itself gives a role or identifies the speaker.
export function clue(sky, n) {
  if (sky.byId.get(n.id) !== n) return "";
  const { e } = n;
  const role = e.slots.get("role");
  const name = e.slots.get("name");
  const affiliation = e.slots.get("affiliation");
  if (current(role)) {
    const text = plain(role, sky.view);
    const title = text.match(/^.+? really is an? (.+?) on the /)?.[1]
      ?? text.match(/^In [^,]+, .+? works as an? (.+?) under the name /)?.[1]
      ?? text.match(/^[^,.]+ is an? ([^,.]+? for the [^,.]+?) and a /)?.[1];
    if (title) return cap(title);
    return clause(text, e);
  }
  if (current(name)) {
    const named = plain(name, sky.view).match(/^The (?:\w+-\w+ )?(.+? who .+?) is named /);
    if (named) return "The " + named[1];
    if (e.aliases.length && / gives (his|her) full name, /.test(name.text)) return e.aliases[0].name;
  }
  const first = [affiliation, ...e.facts].find(current);
  if (!first) return mention(e, sky.view);
  const text = plain(first, sky.view);
  const description = text.match(/^The [^,]+, (an? [^,]+?) with [^,]+, /)?.[1]
    ?? text.match(/^The (current [^,]+), /)?.[1]
    ?? text.match(/^[^,]+ is known as (the [^:]+): /)?.[1];
  if (description) return cap(description);
  // A group can be named one fact after its introduction.
  if (e.type === "group") {
    for (const f of e.facts.slice(0, 3).filter(current)) {
      const s = plain(f, sky.view);
      const prefix = "The " + e.name;
      if (!s.startsWith(prefix)) continue;
      const kind = s.slice(prefix.length).match(/^(?:, named by [^,]+,)? (?:is|are) an? ([^.;]+?)(?: whose |[.;])/);
      if (kind) return cap(kind[1]);
    }
  }
  return clause(text, e);
}

const direct = /^(?:is|are|was|were|works|lives|remains|founded|admires|owns|joins|meets|thanks|helps|visits|serves|belongs|attends|calls|invites|runs|knows|hires|hired|attacks|guards|follows|studies|urges|arrives|ends|uses|says|spent|stands|turns|alerts|alerted|welcomes|reaches|returns|retrieves|dies|died|successfully|rules|acknowledges|signs|plans to|has become|has made|used to|needed|publicly claims|already knows)\b/;
const ambiguous = /\b(if|unless|that|whether|but|and|or|when|both|former$|keep the$)\b/i;

// Mark just the referenced endpoint inside the available fact. A match must
// touch those brackets, even in a fact with several references.
function extract(view, f, other, row) {
  const text = renderRefs(f.text, view, (entry, label) =>
    entry.id === other.id ? "[" + label + "]" : label, s => s);
  const subject = view.entities.get(f.about);
  let m;
  switch (f.id) {
    case "c0010-12":
      return text.match(/, then (\w+ to) his \[[^\]]+\]\./)?.[1];
    case "c0012-01":
      return text.match(/ who (\w+) \[[^\]]+\] the day before/)?.[1];
    case "c0205-09":
      m = text.match(/^As ([^,[\]]+ \[[^\]]+\]),/);
      return m?.[1].replace(/[[\]]/g, "");
    case "c0250-04":
      return text.match(/ once (\w+) \[[^\]]+\] and /)?.[1];
    case "c0065-02":
      return text.match(/^The [^,[\]]+' (.+?, brought from) \[[^\]]+\] and /)?.[1];
    case "c0073-03":
      return text.match(/ (is the \w+ of) [^[]+ \[[^\]]+\]\./)?.[1];
    case "c0158-08":
      return text.match(/ at the (\[[^\]]+\] \w+) of /)?.[1].replace(/[[\]]/g, "");
    case "c0209-13":
      m = text.match(/ (\w+ \w+) a few minutes (after) the \[[^\]]+\]\./);
      return m && m[1] + " " + m[2];
    case "c0244-13":
      row.reverse = !row.reverse;
      return text.match(/, \[[^\]]+\] (\w+ for) a friend /)?.[1];
    case "c0270-09":
      row.reverse = !row.reverse;
      m = text.match(/^\[[^\]]+\]'s (\w+) shows that the (\w+ of) /);
      return m && m[1] + " … " + m[2];
    case "c0276-01":
      return text.match(/, (current \w+ of) the \[[^\]]+\]:/)?.[1];
    case "c0279-02":
      m = text.match(/, (a \w+ from) \[[^\]]+\],/);
      if (m) return m[1];
      row.reverse = !row.reverse;
      return text.match(/^\[[^\]]+\] (\w+) the [^,]+, a /)?.[1];
  }
  // For other records admit a complete, short predicate between two
  // explicit names. Leave indirect speech and complex lists in the record.
  const names = [subject.name, "The " + subject.name];
  if (subject.type === "character") names.push(subject.name.split(" ")[0]);
  for (const name of names) {
    if (!text.startsWith(name + " ")) continue;
    const rest = text.slice(name.length + 1);
    m = rest.match(/^([^.[\],:;]{2,34}) \[([^\]]+)\](?:[,.;]| (?:for|in|to|at|on|from|and) )/);
    if (!m || !direct.test(m[1]) || ambiguous.test(m[1])) continue;
    if (rest.includes(", according to ") || m[1] === "is the home") continue;
    if (/\bis (?:a )?\w+ \d+$/.test(m[1]) && other.e.name !== m[2]) continue;
    const owner = m[1].match(/\S+['’]s$/)?.[0];
    if (owner && other.e.name.startsWith(owner + " ")) return m[1].slice(0, -owner.length).trim();
    return m[1];
  }
}

export function evidence(sky, n) {
  if (sky.byId.get(n.id) !== n) return [];
  const rows = [];
  for (const [id, facts] of n.links) {
    const other = sky.byId.get(id);
    if (!other || other === n) continue;
    for (const f of facts) {
      if (!current(f) || sky.view.facts.get(f.id) !== f) continue;
      const reverse = f.about === id;
      if (!reverse && f.about !== n.id) continue;
      const target = reverse ? n : other;
      if (!refIds(f.text).includes(target.id)) continue;
      const row = { n: other, f, reverse };
      row.reason = extract(sky.view, f, target, row);
      if (row.reason && row.reason.length <= 34) rows.push(row);
    }
  }
  rows.sort((a, b) => b.f.chapter - a.f.chapter || b.f.order - a.f.order);
  const inside = rows.filter(r => r.n === n.mate);
  const pair = inside.find(r => r.f.id === "c0012-01") ?? inside[0];
  const outside = rows.filter(r => r.n !== n.mate);
  const next = outside.find(r => !r.reverse && r.f.id === "c0205-09") ?? outside[0];
  const last = pair ? next : outside.find(r => r.n !== next.n);
  return [pair ?? next, last].filter(Boolean);
}
