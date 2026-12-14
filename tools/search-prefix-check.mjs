// The Atlas's name search (site/atlas/search.js): every name or alias, and every later word of one, must come
// first for its shortest prefix that no other name shares. --broken reverses the results; the run must then fail.
//   node tools/search-prefix-check.mjs [--broken]
import assert from "node:assert/strict";
import { Wiki } from "../site/core/wiki.js";

const args = process.argv;
const flag = args[2];
if (!(args.length === 2 || (args.length === 3 && flag === "--broken"))) {
  console.error("Usage: node tools/search-prefix-check.mjs [--broken]");
  process.exit(2);
}

// Keep peek's local transport and discard its example output.
const print = console.log;
try {
  process.argv = [...args.slice(0, 2), "lotm", "12"];
  console.log = () => {};
  await import("./peek.mjs");
} finally {
  process.argv = args;
  console.log = print;
}

const { search: live } = await import("../site/atlas/search.js");
const { memory } = await import("../site/atlas/memory.js");
const search = flag === "--broken" ? (index, q) => live(index, q).toReversed() : live;

function fold(name) {
  return name.toLowerCase().replace(/['‘’]/gu, "").replace(/[-‐‑\s]+/gu, " ").trim();
}

function* prefixes(text, min) {
  let prefix = "", length = 0;
  for (const letter of text) {
    prefix += letter;
    if (++length >= min && /[\p{L}\p{Nd}]/u.test(letter)) yield prefix;
  }
}

function cases(view) {
  const names = new Map(), words = new Map(), tests = [];
  function add(id, name, text, kind, owners, min, test) {
    const candidates = [...prefixes(text, min)];
    for (const prefix of candidates) {
      if (!owners.has(prefix)) owners.set(prefix, new Set());
      owners.get(prefix).add(id);
    }
    if (test) tests.push({ id, name, kind, owners, candidates });
  }
  for (const [id, entry] of view.entities) {
    assert.equal(entry.id, id);
    assert(Array.isArray(entry.aliases));
    for (const { name } of [entry, ...entry.aliases]) {
      assert(typeof name === "string" && name.trim());
      const folded = fold(name);
      add(id, name, folded, "name", names, 2, true);
      // First words compete with later words but get no word test.
      const parts = folded.match(/\p{L}+/gu) ?? [];
      parts.forEach((word, i) => {
        if ([...word].length >= 3) add(id, name, word, "word", words, 3, i > 0);
      });
    }
  }
  return tests;
}

function rank(index, prefix, view) {
  const results = search(index, prefix);
  assert(Array.isArray(results));
  if (!results.length) return { ids: new Set(), label: "(no result)" };
  const { name, pages } = results[0];
  assert(typeof name === "string" && name.trim());
  assert(Array.isArray(pages) && pages.length);
  const ids = new Set(pages.map(page => page.id));
  for (const id of ids) assert(view.entities.has(id));
  return { ids, label: `${JSON.stringify(name)} [${[...ids].join(", ")}]` };
}

const failures = [];
for (const chapter of [12, 278, 279]) {
  const wiki = new Wiki("data");
  const book = await wiki.open("lotm");
  const view = await wiki.at(chapter);
  assert.equal(view.pos, chapter);
  assert(view.entities.size && view.byChapter.has(chapter));
  const tests = cases(view);
  const { index } = memory(view, book);
  for (const kind of ["name", "word"]) {
    let tested = 0, passes = 0, fails = 0, joint = 0, skipped = 0;
    for (const test of tests) {
      if (test.kind !== kind) continue;
      const { id, name, owners, candidates } = test;
      const prefix = candidates.find(p => owners.get(p).size === 1);
      if (prefix === undefined) {
        skipped++;
        continue;
      }
      tested++;
      const { ids, label } = rank(index, prefix, view);
      if (!ids.has(id)) {
        fails++;
        failures.push(`chapter ${chapter} ${kind} ${JSON.stringify(prefix)} expected ${JSON.stringify(name)} [${id}] first ${label}`);
      } else if (ids.size > 1) joint++;
      else passes++;
    }
    assert(tested > 0 && tested === passes + fails + joint);
    console.log(`chapter ${chapter} ${kind} tested=${tested} passes=${passes} fails=${fails} joint-first=${joint} no unique prefix=${skipped}`);
  }
}
for (const failure of failures.slice(0, 20)) console.log(failure);
if (failures.length) process.exitCode = 1;
