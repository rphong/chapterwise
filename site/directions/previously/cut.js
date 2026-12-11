// The edit: turns a reader's view into a cut list. Pure functions: no DOM, no requests.
// Every word a shot shows is the view's own text (chapter summaries, facts, names, titles).
import { REF, weight } from "../../core/gate.js";

export const sentences = (t) => String(t).replace(/\b(Mr|Mrs|Ms|Dr|St)\. /g, "$1.\u0001")
  .split(/(?<=[.!?])\s+(?=[A-Z\[(])/).map((s) => s.replace(/\u0001/g, " "));

export function cut(view, span = 10) {
  const chapters = view.chapters;
  const last = chapters[chapters.length - 1];
  let lead = null; // the heaviest entity is in nearly every sentence, so it never gets a shot of its own
  for (const e of view.entities.values()) if (!lead || weight(e) > weight(lead)) lead = e;

  const stage = (c) => {
    const fresh = new Set(c.entities.map((e) => e.id));
    const ss = sentences(c.summary).map((text, i, all) => {
      const ids = [...new Set([...text.matchAll(REF)].map((m) => m[1]))];
      const cast = ids.filter((id) => id !== lead.id && view.entities.has(id)).map((id) => view.entities.get(id));
      const score = cast.reduce((n, e) => n + (fresh.has(e.id) ? 2 : 1), 0) + (i === all.length - 1 ? 0.5 : 0);
      return { text, cast, people: cast.filter((e) => e.type === "character"), score };
    });
    const hero = ss.reduce((a, b) => (b.score > a.score ? b : a));
    const named = (e) => c.summary.includes(`[[${e.id}]]`) || c.summary.includes(`[[${e.id}|`);
    const newcomer = c.entities.map((e) => view.entities.get(e.id))
      .filter((e) => e && weight(e) >= 8 && named(e)).sort((a, b) => weight(b) - weight(a))[0] ?? null;
    let pair = null;
    if (hero.people.length >= 2) {
      const top = hero.people.slice().sort((a, b) => weight(b) - weight(a)).slice(0, 2);
      pair = hero.people.filter((e) => top.includes(e));
    }
    return { c, ss, hero, newcomer, pair };
  };

  const film = chapters.filter((c) => c.chapter > last.chapter - span);
  const staged = new Map(chapters.slice(-(span + 8)).map((c) => [c.chapter, stage(c)]));
  const shots = [];
  for (const c of film) {
    const st = staged.get(c.chapter);
    if (st.newcomer) shots.push({ kind: "name", st, dur: 1.8 });
    shots.push({ kind: st.pair ? "pair" : "beat", st, dur: 1 + st.hero.text.split(/\s+/).length * 0.1 });
  }
  shots.push({ kind: "here", st: staged.get(last.chapter), dur: 3 });
  let t = 0;
  for (const s of shots) { s.t = t; t += s.dur; }
  return { lead, film, staged, shots, total: t, from: film[0].chapter, to: last.chapter };
}
