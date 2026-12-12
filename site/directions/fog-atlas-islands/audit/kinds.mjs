// Counts for the audit's two open questions, read through site/core/wiki.js only.
//   node C:\Code\chapterwise\site\directions\fog-atlas-islands\audit\kinds.mjs [chapter]
// Kinds of entry in the reader's view, how many of each are "named" (labelled from afar), how the ties split by
// the kinds they join, and how many facts carry each tie. Nothing is written; it prints.
import { Wiki } from "../../../core/wiki.js";
import { memory } from "../memory.js";
import { world } from "../field.js";

const args = process.argv, print = console.log;
const pos = Number(args[2] ?? 279);
try {
  // peek's local transport, as check.mjs uses it; its own output is silenced.
  process.argv = [...args.slice(0, 2), "lotm", "12"];
  console.log = () => {};
  await import("../../../../tools/peek.mjs");
} finally { console.log = print; process.argv = args; }

const wiki = new Wiki("data"), book = await wiki.open("lotm"), v = await wiki.at(pos);
const sky = memory(v, book), W = world(sky);
const byKind = new Map();
for (const n of sky.list) {
  const k = n.e.type ?? "(none)", L = W.lights.get(n.id);
  const row = byKind.get(k) ?? { all: 0, named: 0, major: 0, recent: 0, linked: 0 };
  row.all++;
  if (L.imp > 0.7) row.named++;
  if (L.imp >= 0.92) row.major++;
  if (n.back <= 10) row.recent++;
  if (n.links.size) row.linked++;
  byKind.set(k, row);
}
print(`chapter ${pos}: ${sky.list.length} entries`);
for (const [k, r] of [...byKind].sort((a, b) => b[1].all - a[1].all))
  print(`  ${k.padEnd(12)} ${String(r.all).padStart(4)} entries; named from afar (imp>0.7) ${r.named}; major ${r.major}; last mentioned in the last 10 chapters ${r.recent}; with a tie ${r.linked}`);
// Ties by the pair of kinds they join, and by how many facts carry them.
const pairs = new Map(), weights = [];
for (const { a, b, facts } of sky.edges) {
  const key = [a.e.type, b.e.type].sort().join("-");
  const p = pairs.get(key) ?? { n: 0, facts: 0 };
  p.n++; p.facts += facts.length; pairs.set(key, p);
  weights.push(facts.length);
}
print(`ties: ${sky.edges.length}`);
for (const [k, p] of [...pairs].sort((a, b) => b[1].n - a[1].n)) print(`  ${k.padEnd(24)} ${String(p.n).padStart(5)} ties, ${p.facts} facts`);
weights.sort((a, b) => b - a);
const at = (q) => weights[Math.floor(q * (weights.length - 1))];
print(`facts per tie: max ${weights[0]}, p90 ${at(0.1)}, median ${at(0.5)}; ties carried by one fact: ${weights.filter((x) => x === 1).length} of ${weights.length}`);
const deg = sky.list.map((n) => n.links.size).sort((a, b) => b - a);
print(`ties per entry: max ${deg[0]}, median ${deg[deg.length >> 1]}; entries with 20+ ties: ${deg.filter((d) => d >= 20).length}`);
