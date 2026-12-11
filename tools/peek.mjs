// Print the shape of what a page is given: the reader's view of one book at one chapter.
//
//   node tools/peek.mjs lotm 279                 view keys, one chapter record, the biggest entity
//   node tools/peek.mjs lotm 12 gray-eyed-inspector
//
// It reads site/data through site/core/wiki.js exactly as a page does (same blocks, same gate), so what it
// prints is what your code will receive. A design worker's shortcut for learning the data; not part of the site.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const site = join(dirname(fileURLToPath(import.meta.url)), "..", "site");
const [sid = "lotm", posArg = "279", wanted] = process.argv.slice(2);
const pos = Number.parseInt(posArg, 10);
const asked = [];
globalThis.fetch = async (u) => {
  const rel = String(u).replace(/^.*?data\//, "");
  asked.push(rel);
  try {
    const body = readFileSync(join(site, "data", rel), "utf8");
    return { ok: true, status: 200, json: async () => JSON.parse(body) };
  } catch {
    return { ok: false, status: 404, json: async () => { throw new Error("404"); } };
  }
};
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {}, clear() {} };

const cut = (s, n = 70) => (s.length > n ? `${s.slice(0, n)}...` : s);
function shape(v, depth = 0) {
  if (v instanceof Map) return `Map(${v.size})${v.size && depth < 3 ? ` of ${shape([...v.keys()][0])} => ${shape([...v.values()][0], depth + 1)}` : ""}`;
  if (v instanceof Set) return `Set(${v.size})`;
  if (Array.isArray(v)) return `[${v.length}]${v.length && depth < 3 ? ` of ${shape(v[0], depth + 1)}` : ""}`;
  if (v && typeof v === "object") {
    if (depth > 3) return "{...}";
    return `{ ${Object.entries(v).map(([k, x]) => `${k}: ${shape(x, depth + 1)}`).join(", ")} }`;
  }
  return typeof v === "string" ? JSON.stringify(cut(v, 36)) : String(v);
}
const full = (v) => JSON.stringify(v, (k, x) => (x instanceof Map ? Object.fromEntries(x) : x instanceof Set ? [...x]
  : Array.isArray(x) && x.length > 3 ? [...x.slice(0, 3), `(+${x.length - 3} more)`] : typeof x === "string" ? cut(x, 110) : x), 1);

const { Wiki } = await import(pathToFileURL(join(site, "core", "wiki.js")).href);
const wiki = new Wiki("data");
await wiki.open(sid);
console.log(`manifest of ${sid}:`, shape(await wiki.manifestOf(sid)));
const view = await wiki.at(pos);
console.log(`\nview at chapter ${pos}:`);
for (const [k, v] of Object.entries(view)) console.log(`  ${k}: ${shape(v, 1)}`);
const values = (c) => (c instanceof Map ? [...c.values()] : Array.isArray(c) ? c : Object.values(c ?? {}));
const ents = values(view.entities);
const pick = wanted ? ents.find((e) => e.id === wanted) : ents.slice().sort((a, b) => (b.facts?.length ?? 0) - (a.facts?.length ?? 0))[0];
console.log(`\none entity${pick ? ` (${pick.id})` : ""}:`, pick ? full(pick) : `none with id ${wanted}`);
console.log("\nlast chapter record:", full(view.chapters?.[view.chapters.length - 1]));
console.log(`\nblocks fetched (${asked.length}):`, asked.filter((a) => /\/b\d+\//.test(a)).map((a) => a.replace(`${sid}/`, "")).join(" "));
