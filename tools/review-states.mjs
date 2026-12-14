// The states every front end is reviewed and gated at. No dependencies: the unit tests import this
// before any browser tooling is installed (tools/capture.mjs needs vite and Playwright; this does not).

// Review states for a book theme, per series (the ids are that book's).
export const BOOK_STATES = {
  lotm: [
    { id: "recap", pos: 279, hash: "#/", label: "Refresher, reader at ch 279" },
    { id: "character", pos: 279, hash: "#/e/klein-moretti", label: "Major character" },
    { id: "place", pos: 279, hash: "#/e/tingen-city", label: "Place" },
    { id: "event", pos: 279, hash: "#/e/hunt-for-ray-bieber", label: "Event" },
    { id: "index", pos: 279, hash: "#/index?type=character", label: "Characters index" },
    { id: "chapter", pos: 279, hash: "#/ch/75", label: "Chapter page" },
    { id: "early", pos: 12, hash: "#/e/gray-eyed-inspector", label: "Early reader (ch 12): a name just learned" },
    // Coverage is now contiguous from chapter 1, so the old "inside a coverage gap" state (ch 100) tested nothing:
    // the reader who matters is one past the wiki's last chapter, still reading while the wiki catches up.
    { id: "ahead", pos: 493, hash: "#/", label: "Reader ahead of the wiki (ch 493)" },
    { id: "onboarding", pos: null, hash: "#/", label: "First visit to the book, no chapter set" },
  ],
};
export const HOME_STATES = [
  { id: "first", positions: {}, label: "First visit: no book started" },
  { id: "early", positions: { lotm: 12 }, label: "One book started (ch 12)" },
  { id: "returning", positions: { lotm: 279, mini: 2 }, label: "Returning reader: ch 279 in one book, ch 2 in another" },
];

// A concept sketch is judged on four key frames (design/sketch-brief.md).
export const SKETCH_FRAMES = [1, 2, 3, 4];

function allStatesFor(dir) {
  if (dir.kind === "home") return HOME_STATES.map((s) => ({ ...s, url: dir.path }));
  const list = BOOK_STATES[dir.series];
  if (!list) throw new Error(`${dir.slug}: no review states for series ${dir.series}`);
  return list.map((s) => ({
    ...s,
    positions: s.pos == null ? {} : { [dir.series]: s.pos },
    url: `${dir.path}?series=${dir.series}${s.hash}`,
  }));
}

// A study is one screen of a direction, judged cheaply before anyone builds the whole thing.
const STUDY_STATES = { home: ["returning", "first"], book: ["recap", "character"] };
// A sketch is the lowest fidelity: one idea, shown at four key frames the page stages from ?frame=1..4.
// The reader is the returning reader, mid-book, so a frame may show any earlier chapter without a new request.
function sketchStates(dir) {
  let positions;
  let query = "";
  if (dir.kind === "home") {
    positions = HOME_STATES.find((s) => s.id === "returning").positions;
  } else {
    const recap = BOOK_STATES[dir.series]?.find((s) => s.id === "recap");
    if (!recap) throw new Error(`${dir.slug}: no review states for series ${dir.series}`);
    positions = { [dir.series]: recap.pos };
    query = `series=${dir.series}&`;
  }
  return SKETCH_FRAMES.map((k) => ({
    id: `f${k}`, label: `Key frame ${k}`, positions, url: `${dir.path}?${query}frame=${k}`,
  }));
}
// A proof of concept is one concept made to work: the live page for each kind of reader, plus the four key
// frames it keeps from its sketch so the two can be compared.
export const POC_STATES = { home: ["returning", "early", "first"], book: ["recap", "early", "ahead", "onboarding"] };
export function statesFor(dir) {
  if (dir.stage === "sketch") return sketchStates(dir);
  const all = allStatesFor(dir);
  if (dir.slug === "previously-on") {
    const positions = { [dir.series]: 492 };
    const frames = [1, 2, 3, 4, 5].map(k => ({
      id: `f${k}`, label: `Key frame ${k}`, positions, url: `${dir.path}?series=${dir.series}&frame=${k}`,
    }));
    return [...POC_STATES.book.map(id => all.find(s => s.id === id)), ...frames];
  }
  if (dir.stage === "poc") return [...POC_STATES[dir.kind].map((id) => all.find((s) => s.id === id)), ...sketchStates(dir)];
  return dir.stage === "study" ? all.filter((s) => STUDY_STATES[dir.kind].includes(s.id)) : all;
}

// Adds a query string to a review URL, ahead of its hash (tools/filmstrip.mjs: --query "play=advance").
export function withQuery(url, query) {
  if (!query) return url;
  const cut = url.indexOf("#");
  const path = cut < 0 ? url : url.slice(0, cut);
  const hash = cut < 0 ? "" : url.slice(cut);
  return `${path}${path.includes("?") ? "&" : "?"}${query}${hash}`;
}
