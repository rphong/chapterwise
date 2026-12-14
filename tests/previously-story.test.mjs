import { test } from "node:test";
import assert from "node:assert/strict";
import { buildView } from "../site/core/gate.js";
import { storyboard } from "../site/atlas/story.js";
import { handover, leaving, arriving } from "../site/atlas/chart.js";

const chapter = {
  chapter: 1,
  entities: [
    { id: "a", type: "character", name: "Alice Baker" },
    { id: "b", type: "character", name: "Bob" },
    { id: "hill", type: "place", name: "Hill" },
    { id: "tower", type: "place", name: "Hill Tower" },
    { id: "bell", type: "item", name: "Alice's bell" },
    { id: "fall", type: "event", name: "The last day" },
  ],
  facts: [
    { id: "one", about: "a", alias: "Al", text: "Al and [[b]] reach [[tower]]." },
    { id: "two", about: "b", text: "Bob sees the [[bell]] at [[tower]]." },
    { id: "three", about: "fall", text: "The last day ends." },
  ],
};
const view = buildView([chapter], 1);
const story = (text, basis, v = view) => storyboard([{ text, from: 1, to: 1, basis }], v)[0];
const labels = row => row.mentions.map(({ start, end, id }) => [row.text.slice(start, end), id]);

test("recap links preserve UTF-16 offsets, spelling, repeats and the longest name", () => {
  const row = story("𝄞 Bob rang Alice’s bell at Hill Tower. Alice heard it. The last day was quiet for Al.", ["one", "two", "three"]);
  assert.deepEqual(labels(row), [
    ["Bob", "b"], ["Alice’s bell", "bell"], ["Hill Tower", "tower"], ["Alice", "a"], ["The last day", "fall"], ["Al", "a"],
  ]);
  assert.deepEqual(new Set(row.ids), new Set(["a", "b", "tower", "bell", "fall"]));
  assert.deepEqual([...row.roles.keys()].sort(), [...row.ids].sort());
  assert.deepEqual(row.links.map(l => l.from + "/" + l.to).sort(), ["a/b", "a/tower", "b/bell", "b/tower"]);
});

test("the chart leaves co-mentions unconnected and avoids partial words", () => {
  const row = story("Bob joins Alice at Hill Tower. Bobby and hill-top are different.", ["one"]);
  assert.deepEqual(labels(row), [["Bob", "b"], ["Alice", "a"], ["Hill Tower", "tower"]]);
  assert.deepEqual(row.links.map(l => [l.from, l.to]), [["a", "b"], ["a", "tower"]]);
  assert.deepEqual(story("It ends.", ["three"]).ids, ["fall"]);
});

test("a later alias is absent on rewind and a shared spelling needs a clear source", () => {
  const later = buildView([chapter, {
    chapter: 2, entities: [{ id: "other", type: "character", name: "Bob" }],
    facts: [{ id: "four", about: "a", text: "Alice is called Blue.", alias: "Blue" }],
  }], 2);
  const text = "Bob thanked Blue.";
  assert.deepEqual(labels(story(text, ["one"], later)), [["Bob", "b"], ["Blue", "a"]]);
  assert.deepEqual(labels(story(text, ["three"], later)), [["Blue", "a"]]);
  assert.deepEqual(labels(story(text, ["one"])), [["Bob", "b"]]);
});

test("a stretch's passages run from its first chapter to its last", () => {
  const sentence = "Bob rang the bell at Hill Tower and waited there for a long while before anyone came.";
  const text = Array.from({ length: 6 }, () => sentence).join(" ");
  const rows = storyboard([{ text, from: 1, to: 50, basis: ["one", "two"] }], view);
  assert.ok(rows.length >= 3, `expected several passages, got ${rows.length}`);
  const chapters = rows.map(r => r.chapter);
  assert.equal(chapters[0], 1);
  assert.equal(chapters.at(-1), 50);
  assert.ok(chapters.every((c, i) => i === 0 || c > chapters[i - 1]), chapters.join(","));
  assert.deepEqual(storyboard([{ text: sentence, from: 1, to: 10, basis: ["one"] }], view).map(r => r.chapter), [1]);
});

test("a passage holds the chart for most of its way and hands over in the middle", () => {
  for (const u of [0, .1, .2, .3]) assert.equal(handover(u), 0);
  for (const u of [.7, .8, .9, 1]) assert.equal(handover(u), 1);
  assert.equal(handover(.5), .5);
  const steps = Array.from({ length: 101 }, (_, i) => handover(i / 100));
  assert.ok(steps.every((t, i) => i === 0 || t >= steps[i - 1]), "never turns back");
  for (let i = 0; i <= 100; i++) assert.ok(Math.abs(steps[i] + steps[100 - i] - 1) < 1e-12, "symmetric about the middle");
});

test("the leaving cast is gone before the arriving cast shows", () => {
  assert.deepEqual([leaving(0), arriving(0)], [1, 0]);
  assert.deepEqual([leaving(.5), arriving(.5)], [0, 0]);
  assert.deepEqual([leaving(1), arriving(1)], [0, 1]);
  for (let i = 0; i <= 100; i++) assert.equal(leaving(i / 100) * arriving(i / 100), 0, `both shown at ${i / 100}`);
});

test("blank lines between paragraphs survive even when the sentences fit one anchor", () => {
  const text = "Bob rang the bell.\n\nAlice heard it.";
  const rows = storyboard([{ text, from: 1, to: 1, basis: ["one", "two"] }], view);
  assert.deepEqual(rows.map(r => r.paragraphStart), [true, true]);
  assert.equal(rows.map(r => r.text).join("\n\n"), text);
  assert.deepEqual(rows.map(labels), [[["Bob", "b"]], [["Alice", "a"]]]);
});
