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

// The only fields a published lore record, block and section may carry (see publish() in chapterwise/lore.py).
// Anything else, such as written_through, could say how far the article reaches, so it counts as a leak.
const LORE_FIELDS = {
  record: new Set(["about", "sections", "blocks"]),
  block: new Set(["id", "section", "from", "order", "text", "basis", "replaces"]),
  section: new Set(["key", "title", "rank"]),
};

// Problems with a set of fetched block files for a reader at pos: any chapter after pos (a leak),
// or chapters first..through missing or repeated. Used on real builds and on sabotaged ones.
// Lore: every block must sit in the chapter it starts at; a section must arrive with one of its blocks;
// a block may replace only blocks the reader already has; a fact marked as in an article needs that
// article to have started by the fact's chapter.
export function findLeaks(files, pos, first, through) {
  const problems = [];
  const seen = new Map();
  const blocks = []; // [about, block] for every lore block fetched
  const marked = []; // [chapter, fact] for every fact marked "lore": true
  const extra = (kind, obj, where) => {
    for (const k of Object.keys(obj)) {
      if (!LORE_FIELDS[kind].has(k)) problems.push(`leak: lore ${kind} field "${k}" ${where}, reader at ${pos}`);
    }
  };
  for (const f of files) {
    for (const ch of f.chapters) {
      if (ch.chapter > pos) problems.push(`leak: chapter ${ch.chapter} fetched by a reader at ${pos} (${f.path ?? "?"})`);
      for (const p of ch.synopses ?? []) {
        if (p.to !== ch.chapter || p.to > pos) {
          problems.push(`leak: synopsis piece ${p.about} ${p.from}-${p.to} in chapter ${ch.chapter}, reader at ${pos}`);
        }
      }
      for (const rec of ch.lore ?? []) {
        const where = `for ${rec.about} in chapter ${ch.chapter}`;
        extra("record", rec, where);
        for (const b of rec.blocks ?? []) {
          extra("block", b, `${where}, block ${b.id}`);
          if (b.from !== ch.chapter || b.from > pos) {
            problems.push(`leak: lore block ${rec.about}/${b.id} from ${b.from} in chapter ${ch.chapter}, reader at ${pos}`);
          }
          blocks.push([rec.about, b]);
        }
        for (const s of rec.sections ?? []) {
          extra("section", s, `${where}, section ${s.key}`);
          if (!(rec.blocks ?? []).some((b) => b.section === s.key)) {
            problems.push(`leak: lore section ${rec.about}/${s.key} in chapter ${ch.chapter} arrives without a block`);
          }
        }
      }
      for (const fact of ch.facts ?? []) if (fact.lore) marked.push([ch.chapter, fact]);
      seen.set(ch.chapter, (seen.get(ch.chapter) ?? 0) + 1);
    }
  }
  const have = (about, id, before) => blocks.some(([a, b]) => a === about && b.id === id && b.from < before);
  for (const [about, b] of blocks) {
    for (const id of b.replaces ?? []) {
      if (!have(about, id, b.from)) problems.push(`leak: lore block ${about}/${b.id} replaces ${id}, which the reader does not have`);
    }
  }
  for (const [chapter, fact] of marked) {
    if (!blocks.some(([a, b]) => a === fact.about && b.from <= Math.min(chapter, pos))) {
      problems.push(`leak: fact ${fact.id} (chapter ${chapter}) is marked as in an article that has not started, reader at ${pos}`);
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
        lore: { blocks: [], sections: new Map() },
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
    for (const rec of ch.lore ?? []) {
      const e = entities.get(rec.about);
      if (!e) continue;
      for (const b of rec.blocks ?? []) if (b.from <= pos) e.lore.blocks.push(b);
      for (const s of rec.sections ?? []) e.lore.sections.set(s.key, s);
    }
  }
  return { pos, chapters: chs, missing, byChapter, entities, facts };
}

// An entity's lore article as the reader at view.pos may see it, or null when none has started.
// A block hides every block it replaces; the lede is the newest lede left; each section lists its blocks by
// (order, from) and is left out when it has none. Mirrors view() in chapterwise/lore.py.
// pending: the entity's facts from the article's first chapter on that the article does not hold yet.
export function loreFor(e) {
  const reached = e.lore?.blocks ?? [];
  if (!reached.length) return null;
  const gone = new Set(reached.flatMap((b) => b.replaces ?? []));
  const shown = reached.filter((b) => !gone.has(b.id));
  const lede = shown.filter((b) => b.section === "lede").reduce((best, b) => (!best || b.from > best.from ? b : best), null);
  const sections = [...e.lore.sections.values()]
    .sort((a, b) => a.rank - b.rank)
    .map((s) => ({
      key: s.key,
      title: s.title,
      blocks: shown.filter((b) => b.section === s.key).sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.from - b.from),
    }))
    .filter((s) => s.blocks.length);
  const start = Math.min(...reached.map((b) => b.from));
  const pending = e.facts.filter((f) => f.chapter >= start && !f.lore);
  return { lede, sections, blocks: shown, start, pending };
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

function ranges(numbers) {
  const out = [];
  for (const n of [...numbers].sort((a, b) => a - b)) {
    const last = out[out.length - 1];
    if (last && n === last[1] + 1) last[1] = n;
    else out.push([n, n]);
  }
  return out.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`));
}

// [3, 4, 5, 9] -> "3–5, 9"
export function rangeText(numbers) {
  return ranges(numbers).join(", ");
}

// Both the mark and its contents come from the reader's facts. A basis can
// cite other entries, but must never be used to load a missing chapter.
export function renderSources(block, view, factItem) {
  const groups = new Map();
  if (!Number.isInteger(view.pos) || !Number.isInteger(block.from)) return "";
  const through = Math.min(view.pos, block.from);
  for (const id of new Set(block.basis)) {
    const match = /^c(\d{4})-\d+$/.exec(id);
    if (!match) continue;
    const chapter = Number(match[1]);
    if (chapter > through) continue;
    const fact = view.facts.get(id);
    if (fact?.chapter !== chapter) continue;
    if (!groups.has(chapter)) groups.set(chapter, []);
    groups.get(chapter).push(fact);
  }
  if (!groups.size) return "";
  const chapters = [...groups.keys()].sort((a, b) => a - b);
  const numbers = ranges(chapters);
  const label = `Sources for this paragraph, chapter${chapters.length === 1 ? "" : "s"} ${numbers.join(", ")}`;
  const notes = chapters.map((ch) => {
    const facts = groups.get(ch).sort((a, b) => a.order - b.order);
    return `<h3>Chapter ${ch}</h3><ul>${facts.map(factItem).join("")}</ul>`;
  }).join("");
  return `<button type="button" class="source-mark" aria-haspopup="dialog" aria-label="${label}" title="${label}">
    ${numbers.map((n) => `<span>${n}</span>`).join(" ")}
  </button>
  <dialog class="sources" aria-label="Paragraph sources" closedby="any">
    <form method="dialog"><strong>Sources</strong><button>Close</button></form>
    <div tabindex="0" role="region" aria-label="Facts by chapter">${notes}</div>
  </dialog>`;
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
