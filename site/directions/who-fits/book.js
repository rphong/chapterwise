import { refIds, renderRefs, synopsisFor, weight, rangeText } from "../../core/gate.js";

export const esc = s => String(s).replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[c]);
export const count = n => n.toLocaleString("en-US");
export const byWeight = (a, b) => weight(b) - weight(a) || a.name.localeCompare(b.name);
const newest = (a, b) => b.chapter - a.chapter || b.order - a.order;

// Keep the names in force on each date, including a name filed later that same day.
export function indexBook(view, manifest) {
  const edges = new Map(), dates = new Map();
  for (const id of view.entities.keys()) edges.set(id, new Map());
  const names = new Map();
  for (const ch of view.chapters) {
    for (const e of ch.entities) names.set(e.id, e);
    for (const f of ch.facts) {
      if (f.slot === "name" && f.alias) names.set(f.about, { id: f.about, name: f.alias });
    }
    dates.set(ch.chapter, { entities: new Map(names) });
  }
  for (const f of view.facts.values()) {
    for (const id of new Set(refIds(f.text))) {
      if (id === f.about || !edges.has(id) || !edges.has(f.about)) continue;
      const left = edges.get(f.about), right = edges.get(id);
      if (!left.has(id)) {
        const pair = [];
        left.set(id, pair);
        right.set(f.about, pair);
      }
      left.get(id).push(f);
    }
  }
  const missing = view.missing.slice();
  for (let c = manifest.extracted_through + 1; c <= view.pos; c++) missing.push(c);
  return { ...view, dates, edges, gaps: rangeText(missing), sorted: [...view.entities.values()].sort(byWeight) };
}

export function examples(v, sid, next) {
  const pairs = sid === "mini" ? [["masked-man", "bob"]] : [
    [next ? "mike-joseph" : "klein-moretti", "backlund-serial-murders"],
    ["khoy-university", "gray-eyed-inspector"]
  ];
  const shared = ([a,b]) => v.edges.has(a) && v.edges.has(b) && matches(v, [a,b]).length;
  for (const p of pairs) if (shared(p)) return p;
  for (const a of v.sorted) {
    for (const m of v.edges.get(a.id).keys()) {
      const b = [...v.edges.get(m).keys()].find(id => id !== a.id);
      if (b) return [a.id, b];
    }
  }
  return [v.sorted.find(e => v.edges.get(e.id).size)?.id, null];
}

export function matches(v, pair) {
  return v.sorted.filter(e => pair.every(id => !id || v.edges.get(id).has(e.id)));
}

// The example picks an edition of each proof, never an answer.
const readings = new Set(["c0270-11", "c0270-09", "c0270-07", "c0270-10", "c0277-10",
  "c0001-03", "c0012-01", "c0002-01", "c0002-03"]);
export function source(v, a, b) {
  const records = v.edges.get(a).get(b);
  return records.find(f => readings.has(f.id)) ?? records.at(-1);
}

function wording(v, text, date, accents) {
  return renderRefs(text, v.dates.get(date), (e, label) => {
    const cls = accents.indexOf(e.id);
    return cls === -1 ? esc(label) : `<b class="mark m${cls}">${esc(label)}</b>`;
  }, esc);
}

export function record(v, f, accents = [], css = "", attach = true) {
  const name = v.dates.get(f.chapter).entities.get(f.about).name;
  let other = "";
  if (attach && f.correctedBy) other += `<div class="correction">Corrected by${record(v, f.correctedBy, [], "", false)}</div>`;
  if (attach && f.corrects) other += `<div class="correction">Corrects${record(v, v.facts.get(f.corrects), [], "", false)}</div>`;
  return `<div class="fact ${css}" data-fact="${esc(f.id)}"><div class="filed"><span>Ch. ${f.chapter}</span> ${esc(name)}</div><p>${wording(v, f.text, f.chapter, accents)}</p>${other}</div>`;
}

export function latest(v, e) {
  const facts = e.facts.length ? e.facts : e.mentions;
  return (e.facts.length ? "" : "<h4>Mentions</h4>") +
    facts.slice().sort(newest).slice(0, 2).map(f => record(v, f)).join("") +
    (facts.length ? "" : `<p>First listed in chapter ${e.intro}.</p>`);
}

export function story(v, e) {
  const { pieces, uncovered } = synopsisFor(e);
  const parts = pieces.map(p => ({
    date: p.to, html: `<div class="piece"><h4>Chapters ${p.from}–${p.to}</h4><p>${wording(v, p.text, p.to, [])}</p></div>`
  }));
  for (const f of e.facts.length ? uncovered : e.mentions) parts.push({ date: f.chapter, html: record(v, f) });
  parts.sort((a,b) => a.date - b.date);
  const last = parts.pop();
  return `${parts.length ? `<details><summary>Earlier</summary>${parts.map(p=>p.html).join("")}</details>` : ""}
    ${!e.facts.length && e.mentions.length ? "<h4>Mentions</h4>" : ""}${last?.html ?? `<p>First listed in chapter ${e.intro}.</p>`}`;
}
