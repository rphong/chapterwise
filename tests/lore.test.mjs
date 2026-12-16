// Lore articles as a reader sees them, from the BUILT fixture files at every chapter: which blocks arrive,
// how the page assembles them (lede, replacements, hidden sections, order), the facts not yet in an
// article, agreement with the Python reference (python -m chapterwise lore-render), and the lore rules
// in findLeaks, each with a planted case it must flag.
// Needs built data: python -m chapterwise build --series data/lotm tests/fixtures/mini --out site/data
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { planFetch, buildView, loreFor, findLeaks, REF } from "../site/core/gate.js";
import { firstSentence } from "../site/atlas/memory.js";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const dataDir = resolve(process.env.CHAPTERWISE_DATA ?? join(root, "site", "data"));
const loreDir = join(here, "fixtures", "mini", "lore");
if (!existsSync(join(dataDir, "mini", "manifest.json"))) {
  throw new Error(`no built data at ${dataDir}; run: python -m chapterwise build --series data/lotm tests/fixtures/mini --out site/data`);
}
const m = JSON.parse(readFileSync(join(dataDir, "mini", "manifest.json"), "utf8"));
const read = (p) => ({ path: p, ...JSON.parse(readFileSync(join(dataDir, "mini", p), "utf8")) });
// The files the browser fetches at pos, exactly as wiki.js plans them.
const files = (pos) => {
  const upto = Math.min(pos, m.extracted_through);
  return upto >= m.first_chapter ? planFetch(m.first_chapter, upto, m.levels).map((p) => read(p.path)) : [];
};
const viewAt = (pos) => buildView(files(pos).flatMap((f) => f.chapters), pos);
const article = (id, pos) => {
  const e = viewAt(pos).entities.get(id);
  return e ? loreFor(e) : null;
};
const ids = (a) => a && {
  lede: a.lede?.id ?? null,
  sections: a.sections.map((s) => [s.key, s.blocks.map((b) => b.id)]),
  pending: a.pending.map((f) => f.id),
};
const source = Object.fromEntries(readdirSync(loreDir).filter((n) => n.endsWith(".json"))
  .map((n) => [n.slice(0, -5), JSON.parse(readFileSync(join(loreDir, n), "utf8"))]));
// The build publishes each block under a neutral id, its section key and a count by from and then file order
// (public_ids in chapterwise/lore.py), and maps replaces the same way: the writer's ids stay in the source files.
const publicIds = (a) => {
  const n = {}, out = {};
  for (const [b] of a.blocks.map((b, i) => [b, i]).sort(([x, i], [y, j]) => x.from - y.from || i - j)) {
    n[b.section] = (n[b.section] ?? 0) + 1;
    out[b.id] = `${b.section}-${n[b.section]}`;
  }
  return out;
};
const published = (a) => {
  const p = publicIds(a);
  return a.blocks.map((b) => ({ ...b, id: p[b.id], ...(b.replaces ? { replaces: b.replaces.map((r) => p[r]) } : {}) }));
};
const pub = publicIds(source.alice);

test("published ids are the section key and a count, and the writer's ids stay in the source", () => {
  assert.deepEqual(pub, { "lede-1": "lede-1", "lede-2": "lede-2", "cover-1": "nature-1", "attack-1": "story-1",
    "attack-0": "story-2", "trade-1": "powers-1", "attack-1b": "story-3", "attack-2": "story-4" });
  assert.deepEqual(publicIds(source.bob), { "lede-1": "lede-1", "duty-1": "story-1" });
});

test("alice at each chapter: the lede switches, replaced blocks go, a section with nothing left hides", () => {
  assert.equal(article("alice", 0), null);
  assert.deepEqual(ids(article("alice", 1)), { lede: "lede-1", sections: [["nature", [pub["cover-1"]]]], pending: [] });
  // order sorts before from: attack-0 (order 5) comes before attack-1 (order 10) though the file lists it after.
  assert.deepEqual(ids(article("alice", 2)), {
    lede: "lede-1", sections: [["nature", [pub["cover-1"]]], ["story", [pub["attack-0"], pub["attack-1"]]]], pending: [],
  });
  // At 3, trade-1 replaces cover-1, so "nature" has nothing left and hides; attack-1b takes attack-1's place;
  // "powers" starts now yet sits before "story", as the file orders them.
  const at3 = {
    lede: "lede-2",
    sections: [["powers", [pub["trade-1"]]], ["story", [pub["attack-0"], pub["attack-1b"], pub["attack-2"]]]],
  };
  assert.deepEqual(ids(article("alice", 3)), { ...at3, pending: [] });
  // The article is written through chapter 3, so chapter 4's fact about her waits outside it.
  assert.deepEqual(ids(article("alice", 4)), { ...at3, pending: ["c0004-02"] });
  assert.equal(article("alice", 4).start, 1);
});

test("bob's article starts after bob does: before it there is none, and his earlier fact counts as in it", () => {
  assert.ok(viewAt(2).entities.has("bob"));
  assert.equal(article("bob", 2), null);
  assert.deepEqual(ids(article("bob", 3)), { lede: "lede-1", sections: [], pending: [] });
  assert.deepEqual(ids(article("bob", 4)), { lede: "lede-1", sections: [["story", ["story-1"]]], pending: [] });
  for (let pos = 1; pos <= 4; pos++) {
    const marked = (viewAt(pos).entities.get("bob")?.facts ?? []).filter((f) => f.lore).map((f) => f.id);
    assert.deepEqual(marked, [], `pos ${pos}`); // a mark before chapter 3 would say an article is coming
  }
});

test("a reader at R receives exactly the blocks with from <= R, as written but for ids, and no written_through", () => {
  for (let pos = 0; pos <= m.last_chapter; pos++) {
    const got = files(pos).flatMap((f) => f.chapters).flatMap((c) => (c.lore ?? []).flatMap((r) => r.blocks.map((b) => [r.about, b])));
    const want = Object.values(source).flatMap((a) => published(a).filter((b) => b.from <= pos).map((b) => [a.about, b]));
    const key = ([a, b]) => `${a}/${b.id}`;
    assert.deepEqual(got.map(key).sort(), want.map(key).sort(), `pos ${pos}`);
    const byKey = new Map(want.map((x) => [key(x), x[1]]));
    for (const x of got) assert.deepEqual(x[1], byKey.get(key(x)), `pos ${pos} ${key(x)}`);
    for (const [, b] of got) assert.match(b.id, new RegExp(`^${b.section}-\\d+$`), `pos ${pos}`);
    assert.ok(!JSON.stringify(files(pos)).includes("written_through"), `pos ${pos}`);
  }
});

// The page's view, printed in the reference's format (render() in chapterwise/lore.py).
const plain = (t) => t.replace(REF, (_, id, label) => label ?? id);
function render(about, pos) {
  const e = viewAt(pos).entities.get(about);
  const a = e ? loreFor(e) : null;
  const lines = [`# ${about} as seen after chapter ${pos}`, ""];
  if (a?.lede) lines.push(plain(a.lede.text), "");
  for (const s of a?.sections ?? []) {
    lines.push(`## ${s.title}`, "");
    for (const b of s.blocks) lines.push(plain(b.text), "");
  }
  const blocks = a?.blocks ?? [];
  const words = blocks.reduce((n, b) => n + plain(b.text).split(/\s+/).filter(Boolean).length, 0);
  lines.push(`(${blocks.length} blocks, ${words} words visible)`);
  return lines.join("\n") + "\n";
}

test("the page agrees with the Python reference for every fixture article at every chapter", () => {
  let compared = 0;
  for (const about of Object.keys(source)) {
    for (let pos = 0; pos <= m.last_chapter; pos++) {
      const r = spawnSync("python", ["-m", "chapterwise", "lore-render", join(loreDir, `${about}.json`), "--at", String(pos)],
        { cwd: root, encoding: "utf8" });
      assert.equal(r.status, 0, `${about} at ${pos}: ${r.error ?? r.stderr}`);
      assert.equal(render(about, pos), r.stdout.replace(/\r\n/g, "\n"), `${about} at ${pos}`);
      compared++;
    }
  }
  assert.equal(compared, Object.keys(source).length * (m.last_chapter + 1));
});

// findLeaks' lore rules on small hand-made files: the clean case passes, each planted case is flagged.
const chapter = (n, lore, facts = []) => ({ chapter: n, title: "", summary: "", entities: [], facts, lore });
const block = (id, from, extra = {}) => ({ id, section: "lede", from, text: "Text.", basis: [], ...extra });
const leaks = (chapters, pos) => findLeaks([{ path: "t", chapters }], pos, 1, 2).filter((p) => p.startsWith("leak:"));

test("findLeaks: clean lore passes", () => {
  const clean = [
    chapter(1, [{ about: "a", sections: [{ key: "s", title: "S", rank: 1 }], blocks: [block("x", 1), block("y", 1, { section: "s" })] }],
      [{ id: "f1", about: "a", text: "", lore: true }]),
    chapter(2, [{ about: "a", blocks: [block("x2", 2, { replaces: ["x"] })] }]),
  ];
  assert.deepEqual(leaks(clean, 2), []);
});

test("findLeaks: a block filed in a chapter other than its own is flagged", () => {
  assert.deepEqual(leaks([chapter(1, [{ about: "a", blocks: [block("x", 2)] }])], 1),
    ["leak: lore block a/x from 2 in chapter 1, reader at 1"]);
});

test("findLeaks: written_through or any other unknown field is flagged", () => {
  const p = leaks([chapter(1, [{ about: "a", written_through: 9, blocks: [block("x", 1, { until: 5 })] }])], 1);
  assert.deepEqual(p, ['leak: lore record field "written_through" for a in chapter 1, reader at 1',
    'leak: lore block field "until" for a in chapter 1, block x, reader at 1']);
});

test("findLeaks: a section that arrives without one of its blocks is flagged", () => {
  const p = leaks([chapter(1, [{ about: "a", sections: [{ key: "later", title: "Later", rank: 2 }], blocks: [block("x", 1)] }])], 1);
  assert.deepEqual(p, ["leak: lore section a/later in chapter 1 arrives without a block"]);
});

test("findLeaks: replacing a block the reader does not have is flagged", () => {
  const p = leaks([chapter(1, [{ about: "a", blocks: [block("x", 1, { replaces: ["from-later"] })] }])], 1);
  assert.deepEqual(p, ["leak: lore block a/x replaces from-later, which the reader does not have"]);
});

test("findLeaks: a fact marked as in an article that has not started is flagged", () => {
  const p = leaks([chapter(1, [], [{ id: "f1", about: "a", text: "", lore: true }]), chapter(2, [{ about: "a", blocks: [block("x", 2)] }])], 2);
  assert.deepEqual(p, ["leak: fact f1 (chapter 1) is marked as in an article that has not started, reader at 2"]);
});

// The lore check warns on a lede whose first sentence runs over 140 characters, measured the way the Atlas
// preview cuts it. Python (chapterwise/lore.py, first_sentence) and the page must find the same sentence.
test("the preview's first sentence matches the shared cases the lore check uses", () => {
  const cases = JSON.parse(readFileSync(join(here, "fixtures", "first-sentence.json"), "utf8"));
  assert.ok(cases.length >= 10);
  for (const c of cases) assert.equal(firstSentence(c.text), c.first, c.text);
});