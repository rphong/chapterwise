// Product-level leak test: load the BUILT site data with the browser's own planner, for every chapter,
// and prove no file it fetches holds a later chapter. Two sabotaged runs prove the check can fail.
// Needs built data: python -m chapterwise build --series data/lotm tests/fixtures/mini --out site/data
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { planFetch, findLeaks } from "../site/core/gate.js";

const here = dirname(fileURLToPath(import.meta.url));
const dataDir = resolve(process.env.CHAPTERWISE_DATA ?? join(here, "..", "site", "data"));
const indexPath = join(dataDir, "index.json");
if (!existsSync(indexPath)) {
  throw new Error(`no built data at ${dataDir}; run: python -m chapterwise build --series data/lotm tests/fixtures/mini --out site/data`);
}
const index = JSON.parse(readFileSync(indexPath, "utf8"));
const cache = new Map();
const load = (sid, path) => {
  const key = `${sid}/${path}`;
  if (!cache.has(key)) cache.set(key, { path: key, ...JSON.parse(readFileSync(join(dataDir, sid, path), "utf8")) });
  return cache.get(key);
};

for (const { id } of index.series) {
  const m = JSON.parse(readFileSync(join(dataDir, id, "manifest.json"), "utf8"));
  const fetchFor = (pos, planner = planFetch) => {
    const upto = Math.min(pos, m.extracted_through);
    return upto >= m.first_chapter ? planner(m.first_chapter, upto, m.levels).map((p) => load(id, p.path)) : [];
  };

  test(`${id}: no reader position fetches a later chapter`, () => {
    let positions = 0;
    let problems = [];
    for (let pos = m.first_chapter - 1; pos <= m.last_chapter; pos++) {
      problems = problems.concat(findLeaks(fetchFor(pos), pos, m.first_chapter, m.extracted_through));
      positions++;
    }
    assert.deepEqual(problems.slice(0, 5), []);
    assert.equal(positions, m.last_chapter - m.first_chapter + 2);
  });

  test(`${id}: positive control, a planner that reads one chapter ahead is caught`, () => {
    let caught = 0;
    let expected = 0;
    for (let pos = m.first_chapter; pos < m.extracted_through; pos++) {
      expected++;
      const files = fetchFor(pos + 1);
      if (findLeaks(files, pos, m.first_chapter, m.extracted_through).some((p) => p.startsWith("leak:"))) caught++;
    }
    assert.equal(caught, expected, `caught ${caught}/${expected}`);
  });

  test(`${id}: positive control, a later chapter planted in a fetched file is caught`, () => {
    if (m.extracted_through <= m.first_chapter) return;
    const pos = m.first_chapter;
    const files = fetchFor(pos).map((f) => ({ ...f, chapters: [...f.chapters] }));
    const later = load(id, `b1/${String(pos + 1).padStart(4, "0")}.json`).chapters[0];
    files[0].chapters.push(later);
    const problems = findLeaks(files, pos, m.first_chapter, m.extracted_through);
    assert.ok(problems.some((p) => p.startsWith(`leak: chapter ${pos + 1}`)), problems.join("\n"));
  });
}
