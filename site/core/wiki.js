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

  // The same for any series by id, whichever one is open. Safe to call for several series at once.
  async viewOf(sid, pos) {
    const m = await this.manifestOf(sid);
    const upto = Math.min(pos, m.extracted_through);
    const plan = upto >= m.first_chapter ? planFetch(m.first_chapter, upto, m.levels) : [];
    const files = await Promise.all(plan.map((p) => this.getJSON(`${sid}/${p.path}`)));
    return buildView(files.flatMap((f) => f.chapters), pos);
  }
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
