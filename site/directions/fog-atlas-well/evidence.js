import { REF, refIds } from "../../core/gate.js";
import { escape, firstSentence, plain } from "./memory.js";
import { glyph } from "./marks.js";

// Keep the actor when the line runs towards the reader's choice.
function extract(view, subject, other, f) {
  if (f.correctedBy || view.facts.get(f.id) !== f) return;
  const source = f.about === subject.id ? subject : other;
  const target = source === subject ? other : subject;
  if (source.id !== f.about) return;
  const refs = [...f.text.matchAll(REF)].filter(m => m[1] === target.id);
  if (!refs.length) return;
  const text = plain(f, view);
  const actor = source === subject ? "" : source.e.name + " ";
  const link = refs[0];
  const before = f.text.slice(0, link.index);
  const tip = link[2] ?? target.e.name;
  if (f.id === "c0205-09" && /^As captain of the \[\[[^\]]+\]\] $/.test(before)) {
    const role = text.match(/^As ([^,]+),/);
    if (role && refIds(before).every(id => view.entities.has(id))) {
      return [0, (actor ? source.e.name + ", " : "") + role[1]];
    }
  }
  for (const [id, phrase, rank] of [
    ["c0012-01", /who (questioned) $/, 1],
    ["c0010-12", /then (defers to) his $/, 2],
    ["c0250-04", /(once roused) $/, 3],
  ]) {
    const verb = id === f.id && before.match(phrase);
    if (verb) return [rank, actor + verb[1] + " " + (rank === 2 ? target.e.name : tip)];
  }
  // A complete first sentence can stand on its own if it names both ends.
  const prefix = plain({text: before + link[0]}, view);
  const first = firstSentence(text);
  if (!first.startsWith(prefix) || refIds(f.text).some(id => !view.entities.has(id))) return;
  const clause = first.replace(/\.$/, "");
  const head = source.e.name.split(" ")[0];
  const named = clause.includes(source.e.name) || (source.e.type === "character" &&
    head.length > 3 && clause.split(/[^\p{L}-]+/u).includes(head));
  if (clause.length > 108 || !named) return;
  return [f.slot === "role" || f.slot === "affiliation" ? 4 : 5, clause];
}

function typeFits() {
  const pen = document.createElement("canvas").getContext("2d");
  return (text, width, lines, italic = false) => {
    pen.font = (italic ? "italic" : "500") + " 16px 'EB Garamond', serif";
    let row = "";
    for (const word of text.split(/\s+/)) {
      const next = row ? row + " " + word : word;
      if (pen.measureText(next).width <= width) row = next;
      else {
        if (--lines < 1 || pen.measureText(word).width > width) return false;
        row = word;
      }
    }
    return true;
  };
}

// Reserve the two names and the whole clause before admitting a line.
// The shorter loop has less room. Leave close dates together in the list.
function choose(sky, n, fits) {
  if (!fits(n.e.name, 128, 2)) return [];
  const candidates = [];
  for (const [id, facts] of n.links) {
    const other = sky.byId.get(id);
    if (!other || !fits(other.e.name, 128, 2)) continue;
    const narrow = fits(other.e.name, 90, 2);
    for (const f of facts) {
      const result = extract(sky.view, n, other, f);
      if (!result) continue;
      const [rank, reason] = result;
      if (!fits(reason, 202, 3, true)) continue;
      candidates.push({other, f, rank, reason, narrow, short: fits(reason, 124, 2, true)});
    }
  }
  candidates.sort((a,b) => a.rank - b.rank || b.f.chapter - a.f.chapter || b.f.order - a.f.order);
  if (!candidates.length) return [];
  const first = candidates[0];
  if (!first.narrow || !fits(n.e.name, 96, 2)) return [first];
  for (const second of candidates) {
    if (!second.narrow || first.other === second.other) continue;
    const [a, b] = first.f.chapter > second.f.chapter ? [first, second] : [second, first];
    const dates = scale(n, [a,b]);
    if (a.short && dates.bend(b.f) - dates.bend(a.f) >= 80) return [a, b];
  }
  return [first];
}

// Last mentions run along the lip, supporting dates down the section.
// One step in the book has the same height on both threads.
function scale(n, links) {
  const high = Math.max(n.e.lastSeen, ...links.map(l => l.other.e.lastSeen));
  const low = Math.min(...links.map(l => l.f.chapter));
  const depth = c => high === low ? 0 : (high - c) / (high - low);
  return {
    root: e => 69 + Math.round(28 * Math.sqrt(depth(e.lastSeen))),
    bend: f => 150 + Math.round(119 * depth(f.chapter)),
  };
}

// A cut down the wall. The narrow, dark ends of the strokes sit below each lip.
function bank() {
  let cuts = "";
  const f = x => x.toFixed(1);
  for (const [a,b,w,r] of [[74,121,30,18], [121,169,29,17], [169,215,28,25], [215,251,36,42], [251,278,52,70], [278,295,89,157]]) {
    const count = Math.ceil((b - a) / 2.7);
    for (let i = 0; i < count; ++i) {
      const u = i / count;
      const x = w + (r - w) * u - 5 * Math.sin(2.7 * u);
      const y = a + (b - a) * u;
      const d = 13 * (1 - u) + 4 + 2 * Math.sin(y * .35);
      const t = .4 + 1.9 * Math.sin(u * Math.PI);
      const start = f(y + Math.sin(y * .1));
      cuts += `M0,${start} C${f(x*.35)},${f(y-d)} ${f(x-4)},${f(y-6)} ${f(x)},${f(y+4)}` +
        ` C${f(x-6)},${f(y-6+t)} ${f(x*.35)},${f(y-d+t)} 0,${f(y+Math.sin(y*.1)+t*.5)}Z`;
    }
  }
  return `<path d="${cuts}"/><path transform="translate(358 0) scale(-1 1)" d="${cuts}"/>`;
}

const walls = bank();
const left = x => (100 * x / 358).toFixed(4) + "%";
function end(n, x, y, subject = false) {
  const tag = subject ? "span" : "button";
  const key = escape(n.id), e = n.e;
  const dest = subject ? "" : ` data-to="${key}" type="button"`;
  return `<${tag} class="end" data-id="${key}"${dest} style="left:${left(x)};top:${y/3}%">
    <strong>${escape(e.name)}</strong><em>${e.lastSeen}</em>${glyph(e.type)}
  </${tag}>`;
}

export function section(sky, n, fits = typeFits()) {
  const links = choose(sky, n, fits);
  if (!links.length) return "";
  const dates = scale(n, links);
  const single = links.length === 1;
  const y = dates.root(n.e), start = single ? 74 : 54;
  let names = end(n, start, y, true), paths = "", labels = "";
  for (const {other, f, reason} of links) {
    const deep = f === links.at(-1).f;
    const x = single ? 284 : deep ? 306 : 201, otherY = dates.root(other.e);
    const bend = dates.bend(f);
    const path = deep ?
      `M${start},${y} C22,${y + 25} 29,${bend} 80,${bend} H278 C324,${bend} 335,${otherY + 40} ${x},${otherY}` :
      `M54,${y} C70,${y + 15} 35,${bend} 81,${bend} H178 C229,${bend} 197,${otherY + 15} ${x},${otherY}`;
    names += end(other, x, otherY);
    paths += `<path class="thread" data-fact="${escape(f.id)}" data-to="${escape(other.id)}" d="${path}"/>`;
    labels += `<span class="bend${deep ? " deep" : ""}" style="left:${left(deep ? 179 : 130)};top:${bend/3}%">
      <i>${escape(reason)}</i><span>Linked in <em>${f.chapter}</em></span>
    </span>`;
  }
  return `<div class="cut${single ? " single" : ""}">
    <svg class="walls" aria-hidden="true" viewBox="0 0 358 300" preserveAspectRatio="none"><g>${walls}</g>${paths}</svg>
    ${names}${labels}
  </div>`;
}
