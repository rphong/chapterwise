// The one place that downloads wiki data. Every front end (the plain site, and each design direction)
// loads data through this module, so the spoiler gate in gate.js holds for all of them.
// tests/gate.test.mjs fails if any other file under site/ calls fetch().
import { planFetch, buildView } from "./gate.js";

export class Wiki {
  // base: URL of the built data folder, relative to the page (e.g. "data" or "../../data").
  constructor(base = "data") {
    this.base = base.replace(/\/$/, "");
    this.cache = new Map();
    this.sid = null;
    this.manifest = null;
  }

  getJSON(path) {
    if (!this.cache.has(path)) {
      const p = fetch(`${this.base}/${path}`).then((r) => {
        if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
        return r.json();
      });
      p.catch(() => this.cache.delete(path));
      this.cache.set(path, p);
    }
    return this.cache.get(path);
  }

  // {series: [{id, title}]}
  index() {
    return this.getJSON("index.json");
  }

  // Load a series' manifest: id, title, author, first_chapter, last_chapter, extracted_through, covered.
  async open(sid) {
    this.manifest = await this.getJSON(`${sid}/manifest.json`);
    this.sid = sid;
    return this.manifest;
  }

  // A series' manifest, without making it the open series (the home page lists several books).
  manifestOf(sid) {
    return this.getJSON(`${sid}/manifest.json`);
  }

  // Everything a reader who has finished chapter `pos` may see. Downloads only blocks ending at or before pos.
  async at(pos) {
    if (!this.manifest) throw new Error("open a series first");
    return this.viewOf(this.sid, pos);
  }

  // Each recap file belongs to one ending chapter. A range may cut through a longer
  // piece in that file, so also check its first chapter before returning it.
  // An optional ending probes one file without dropping longer pieces in it.
  async recap(pos, first = 1, ending) {
    const { sid, manifest } = this;
    if (!manifest) throw new Error("open a series first");
    if (!Number.isInteger(pos) || !Number.isInteger(first) ||
        (ending !== undefined && !Number.isInteger(ending))) throw new TypeError("invalid recap range");
    if (manifest.recap === undefined) return [];
    const last = Math.min(pos, manifest.extracted_through);
    const chapters = manifest.recap.filter((n) => Number.isInteger(n) && first <= n && n <= last &&
      (ending === undefined || n === ending));
    const files = await Promise.all(chapters.map(async (n) => {
      const path = `${sid}/recap/c${String(n).padStart(4, "0")}.json`;
      const file = await this.getJSON(path);
      if (file.chapter !== n || !Array.isArray(file.pieces) ||
          file.pieces.some((p) => p.to !== n || !Number.isInteger(p.from) || p.from < 1 || p.from > n)) {
        throw new Error(`misfiled recap in ${path}`);
      }
      return file.pieces.filter((p) => p.from >= first);
    }));
    return files.flat();
  }

  // The same for any series by id, whichever one is open. Safe to call for several series at once.
  async viewOf(sid, pos) {
    const m = await this.manifestOf(sid);
    const upto = Math.min(pos, m.extracted_through);
    const plan = upto >= m.first_chapter ? planFetch(m.first_chapter, upto, m.levels) : [];
    const files = await Promise.all(plan.map((p) => this.getJSON(`${sid}/${p.path}`)));
    return buildView(files.flatMap((f) => f.chapters), pos);
  }
}

// At each starting chapter take the longest available piece. An earlier rollup
// can overlap a later one, so resume at the first chapter beyond the chosen span.
export function catchUp(pieces) {
  const chosen = [];
  for (const p of [...pieces].sort((a, b) => a.from - b.from || b.to - a.to)) {
    if (!chosen.length || p.from > chosen.at(-1).to) chosen.push(p);
  }
  return chosen;
}

// Reading position, shared by every front end so switching designs keeps your place.
export const position = {
  get(sid) {
    const n = Number.parseInt(localStorage.getItem(`chapterwise:${sid}:pos`) ?? "", 10);
    return Number.isInteger(n) ? n : null;
  },
  set(sid, n) {
    localStorage.setItem(`chapterwise:${sid}:pos`, String(n));
  },
  series() {
    return localStorage.getItem("chapterwise:series");
  },
  setSeries(sid) {
    localStorage.setItem("chapterwise:series", sid);
  },
};
