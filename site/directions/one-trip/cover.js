// At most four tapes, so at most sixteen distinct sets of people to cover.
// Process chapters newest first. Keep the shortest, then newest list for each set.
function better(a, b) {
  if (!b || a.length !== b.length) return !b || a.length < b.length;
  const i = a.findIndex((c, j) => c !== b[j]);
  return i >= 0 && a[i] > b[i];
}

export function thread(people) {
  const chapters = new Map();
  const tapes = people.map((person, i) => {
    const holes = new Map();
    for (const fact of person.facts) {
      const c = fact.chapter;
      holes.set(c, fact);
      chapters.set(c, chapters.get(c) | (1 << i));
    }
    if (!holes.size) throw Error("A tape needs at least one fact");
    return { person, holes, latest: Math.max(...holes.keys()) };
  });
  const best = new Map([[0, []]]);
  for (const c of [...chapters.keys()].sort((a, b) => b - a)) {
    for (const [mask, stops] of [...best]) {
      const next = mask | chapters.get(c);
      const candidate = [...stops, c];
      if (better(candidate, best.get(next))) best.set(next, candidate);
    }
  }
  const stops = best.get((1 << tapes.length) - 1);
  for (const t of tapes) {
    t.stop = stops.find(c => t.holes.has(c));
    t.fact = t.holes.get(t.stop);
  }
  return { tapes, stops };
}
