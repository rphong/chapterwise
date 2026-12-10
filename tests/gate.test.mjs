// Client-side gate: the fetch planner and the view a reader sees at each chapter.
// Run: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { planFetch, buildView, findLeaks, renderRefs, rangeText } from "../site/gate.js";

const here = dirname(fileURLToPath(import.meta.url));
const miniDir = join(here, "fixtures", "mini", "chapters");
const mini = readdirSync(miniDir).sort().map((f) => JSON.parse(readFileSync(join(miniDir, f), "utf8")));

test("planFetch covers first..pos exactly, with aligned blocks that end by pos", () => {
  let checked = 0;
  for (const first of [1, 7, 250]) {
    for (let pos = first; pos <= first + 450; pos++) {
      const plan = planFetch(first, pos);
      let next = first;
      for (const b of plan) {
        assert.equal(b.start, next, `gap or overlap at ${b.start} (first ${first}, pos ${pos})`);
        assert.equal(b.start % b.level, 0, `unaligned block ${b.path}`);
        assert.ok(b.start + b.level - 1 <= pos, `block ${b.path} runs past ${pos}`);
        next = b.start + b.level;
      }
      assert.equal(next, pos + 1);
      checked++;
    }
  }
  assert.equal(checked, 3 * 451);
});

test("planFetch stays small", () => {
  // From 250: at most 5 tens to reach 300, 11 hundreds (300-1399), then at most 9 tens and 9 singles = 34.
  const worst = Math.max(...Array.from({ length: 1183 }, (_, i) => planFetch(250, 250 + i).length));
  assert.ok(worst <= 34, `worst case ${worst} files`);
});

test("findLeaks flags a later chapter and a missing one (positive controls)", () => {
  const files = [{ path: "x", chapters: [{ chapter: 1 }, { chapter: 3 }] }];
  const problems = findLeaks(files, 2, 1, 4);
  assert.ok(problems.some((p) => p.startsWith("leak: chapter 3")));
  assert.ok(problems.some((p) => p.startsWith("coverage: chapter 2 fetched 0")));
  assert.deepEqual(findLeaks([{ chapters: [{ chapter: 1 }, { chapter: 2 }] }], 2, 1, 4), []);
});

test("entities do not exist before they are introduced", () => {
  assert.equal(buildView(mini, 1).entities.has("bob"), false);
  assert.equal(buildView(mini, 3).entities.has("carol"), false);
  assert.equal(buildView(mini, 4).entities.has("carol"), true);
});

test("buildView drops chapters after pos even if they were passed in", () => {
  const v = buildView(mini, 2);
  assert.deepEqual(v.chapters.map((c) => c.chapter), [1, 2]);
  assert.equal(v.facts.has("c0003-01"), false);
});

test("slots show the latest value revealed by pos", () => {
  const alice = (pos) => buildView(mini, pos).entities.get("alice");
  assert.equal(alice(2).slots.get("location").id, "c0001-02");
  assert.equal(alice(3).slots.get("location").id, "c0003-03");
  assert.equal(alice(3).slots.get("status").text, "Alice is alive and well.");
  assert.equal(alice(4).slots.get("status").text, "Alice is killed by [[carol]].");
});

test("a disguise stays separate until the reveal chapter", () => {
  assert.deepEqual(buildView(mini, 2).entities.get("bob").sameAs, []);
  const v3 = buildView(mini, 3);
  assert.deepEqual(v3.entities.get("bob").sameAs.map((s) => [s.id, s.chapter]), [["masked-man", 3]]);
  assert.deepEqual(v3.entities.get("masked-man").sameAs.map((s) => s.id), ["bob"]);
});

test("corrections apply only from the correcting chapter on", () => {
  assert.equal(buildView(mini, 2).facts.get("c0001-03").correctedBy, null);
  assert.equal(buildView(mini, 3).facts.get("c0001-03").correctedBy.id, "c0003-02");
});

test("aliases appear only once revealed", () => {
  assert.deepEqual(buildView(mini, 2).entities.get("alice").aliases, []);
  assert.deepEqual(buildView(mini, 3).entities.get("alice").aliases, [{ name: "Al", chapter: 3 }]);
});

test("mentions and last-seen follow links in other entities' facts", () => {
  const v = buildView(mini, 4);
  const bob = v.entities.get("bob");
  assert.ok(bob.mentions.some((f) => f.id === "c0004-03"));
  assert.equal(bob.lastSeen, 4);
  assert.equal(buildView(mini, 2).entities.get("tower").lastSeen, 2);
});

test("renderRefs links known entities and escapes text", () => {
  const v = buildView(mini, 2);
  const esc = (s) => s.replace(/</g, "&lt;");
  const out = renderRefs("<b> [[bob]] and [[tower|the tower]]", v, (e, l) => `<a ${e.id}>${l}</a>`, esc);
  assert.equal(out, "&lt;b> <a bob>Bob</a> and <a tower>the tower</a>");
});

test("placeholders for unextracted chapters are listed as missing, not shown", () => {
  const stub = (n) => ({ chapter: n, missing: true, title: "", summary: "", entities: [], facts: [] });
  const v = buildView([stub(5), ...mini, stub(6)], 6);
  assert.deepEqual(v.chapters.map((c) => c.chapter), [1, 2, 3, 4]);
  assert.deepEqual(v.missing, [5, 6]);
  assert.equal(v.byChapter.has(5), false);
});

test("rangeText collapses runs", () => {
  assert.equal(rangeText([9, 1, 2, 3, 5]), "1–3, 5, 9");
  assert.equal(rangeText([]), "");
});
