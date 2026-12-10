// Spoiler gate: which data files a reader may fetch, and what they may see once fetched.
// Pure functions, shared by the browser (app.js) and the tests (node --test).

// Plan the aligned block files covering chapters first..pos. Must match chapterwise/build.py.
// Every block ends at or before pos, so no later chapter is ever downloaded.
export function planFetch(first, pos, levels = [100, 10, 1]) {
  const sorted = [...levels].sort((a, b) => b - a);
  if (!sorted.includes(1)) sorted.push(1);
  const plan = [];
  let c = first;
  while (c <= pos) {
    const level = sorted.find((L) => c % L === 0 && c + L - 1 <= pos);
    plan.push({ level, start: c, path: `b${level}/${String(c).padStart(4, "0")}.json` });
    c += level;
  }
  return plan;
}

// Problems with a set of fetched block files for a reader at pos: any chapter after pos (a leak),
// or chapters first..through missing or repeated. Used on real builds and on sabotaged ones.
export function findLeaks(files, pos, first, through) {
  const problems = [];
  const seen = new Map();
  for (const f of files) {
    for (const ch of f.chapters) {
      if (ch.chapter > pos) problems.push(`leak: chapter ${ch.chapter} fetched by a reader at ${pos} (${f.path ?? "?"})`);
      for (const p of ch.synopses ?? []) {
        if (p.to !== ch.chapter || p.to > pos) {
          problems.push(`leak: synopsis piece ${p.about} ${p.from}-${p.to} in chapter ${ch.chapter}, reader at ${pos}`);
        }
      }
      seen.set(ch.chapter, (seen.get(ch.chapter) ?? 0) + 1);
    }
  }
  const upto = Math.min(pos, through);
  for (let c = first; c <= upto; c++) {
    const n = seen.get(c) ?? 0;
    if (n !== 1) problems.push(`coverage: chapter ${c} fetched ${n} times by a reader at ${pos}`);
  }
  return problems;
}

export const REF = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g;

export function refIds(text) {
  return [...String(text).matchAll(REF)].map((m) => m[1]);
}

// Assemble what a reader at pos knows. Chapters after pos are dropped even if present.
export function buildView(chapters, pos) {
  const upto = chapters.filter((c) => c.chapter <= pos).sort((a, b) => a.chapter - b.chapter);
  // Placeholders stand for chapters whose facts are not extracted yet.
  const chs = upto.filter((c) => !c.missing);
  const missing = upto.filter((c) => c.missing).map((c) => c.chapter);
  const entities = new Map();
  const facts = new Map();
  const byChapter = new Map();
  const touch = (e, ch) => {
    e.appearances.add(ch);
    if (ch > e.lastSeen) e.lastSeen = ch;
  };
  for (const ch of chs) {
    byChapter.set(ch.chapter, ch);
    for (const e of ch.entities) {
      entities.set(e.id, {
        ...e, intro: ch.chapter, lastSeen: ch.chapter, aliases: [], facts: [], mentions: [],
        sameAs: [], slots: new Map(), appearances: new Set([ch.chapter]), pieces: [],
      });
    }
    for (const id of refIds(ch.summary)) {
      const e = entities.get(id);
      if (e) touch(e, ch.chapter);
    }
    ch.facts.forEach((f, order) => {
      const fact = { ...f, chapter: ch.chapter, order, correctedBy: null };
      facts.set(f.id, fact);
      const e = entities.get(f.about);
      if (!e) return;
      e.facts.push(fact);
      touch(e, ch.chapter);
      const akey = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      if (f.slot === "name" && f.alias && akey(f.alias) !== akey(e.name)) {
        // The page now goes by the newly revealed name; the name it had becomes an alias.
        e.aliases = e.aliases.filter((a) => akey(a.name) !== akey(f.alias));
        e.aliases.push({ name: e.name, chapter: e.nameSince ?? e.intro });
        e.name = f.alias;
        e.nameSince = ch.chapter;
      } else if (f.alias && akey(f.alias) !== akey(e.name) && !e.aliases.some((a) => akey(a.name) === akey(f.alias))) {
        e.aliases.push({ name: f.alias, chapter: ch.chapter });
      }
      if (f.slot) e.slots.set(f.slot, fact);
      if (f.same_as) {
        const other = entities.get(f.same_as);
        e.sameAs.push({ id: f.same_as, chapter: ch.chapter, fact });
        if (other) other.sameAs.push({ id: f.about, chapter: ch.chapter, fact });
      }
      if (f.corrects && facts.has(f.corrects)) facts.get(f.corrects).correctedBy = fact;
      for (const id of new Set(refIds(f.text))) {
        if (id === f.about) continue;
        const m = entities.get(id);
        if (m) {
          m.mentions.push(fact);
          touch(m, ch.chapter);
        }
      }
    });
  }
  for (const ch of chs) {
    for (const p of ch.synopses ?? []) {
      const e = entities.get(p.about);
      if (e && p.to <= pos) e.pieces.push(p);
    }
  }
  return { pos, chapters: chs, missing, byChapter, entities, facts };
}

// An entity's story so far: the largest synopsis pieces (a long piece replaces the shorter ones inside it),
// in order, plus the entity's own facts that no shown piece covers yet. Mirrors cover() in synopsis.py.
export function synopsisFor(e) {
  const inside = (p, q) => q !== p && q.from <= p.from && p.to <= q.to && (q.from !== p.from || q.to !== p.to);
  const pieces = e.pieces.filter((p) => !e.pieces.some((q) => inside(p, q))).sort((a, b) => a.from - b.from);
  const covered = (c) => pieces.some((p) => p.from <= c && c <= p.to);
  const uncovered = e.facts.filter((f) => !covered(f.chapter));
  const through = pieces.length ? Math.max(...pieces.map((p) => p.to)) : null;
  return { pieces, uncovered, through };
}

// How much a reader has seen of an entity by now: its own facts count double, mentions once.
export function weight(e) {
  return 2 * e.facts.length + e.mentions.length;
}

// [3, 4, 5, 9] -> "3–5, 9"
export function rangeText(numbers) {
  const out = [];
  for (const n of [...numbers].sort((a, b) => a - b)) {
    const last = out[out.length - 1];
    if (last && n === last[1] + 1) last[1] = n;
    else out.push([n, n]);
  }
  return out.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(", ");
}

// Replace [[id|label]] links. link(entity, label) returns markup; esc escapes plain text.
export function renderRefs(text, view, link, esc) {
  let out = "";
  let last = 0;
  for (const m of String(text).matchAll(REF)) {
    out += esc(text.slice(last, m.index));
    const e = view.entities.get(m[1]);
    const label = m[2] ?? (e ? e.name : m[1].replace(/-/g, " "));
    out += e ? link(e, label) : esc(label);
    last = m.index + m[0].length;
  }
  return out + esc(String(text).slice(last));
}
