// The states every front end is reviewed and gated at. No dependencies: the unit tests import this
// before any browser tooling is installed (tools/capture.mjs needs vite and Playwright; this does not).

// Review states for a book page, per series (the ids are that book's).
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
    // Entity pages that open on a lore article (data/lotm/lore): one at the wiki's last chapter, and one at a
    // chapter where the article's later blocks and the paragraphs that replace older ones must stay hidden.
    // expect: the capture fails if the page shows no such element, so these states cannot quietly turn into
    // plain entity pages.
    { id: "lore", pos: 492, hash: "#/e/city-of-silver", label: "Lore article, reader at ch 492", expect: "p.lede" },
    { id: "lore-mid", pos: 250, hash: "#/e/blond-supplicant", label: "Lore article partway, reader at ch 250", expect: "p.lede" },
  ],
};
// The site root as a reader arrives, with no book in the URL: storage decides what opens.
export const HOME_STATES = [
  { id: "first", positions: {}, label: "First visit: no book started" },
  { id: "early", positions: { lotm: 12 }, label: "One book started (ch 12)" },
  { id: "returning", positions: { lotm: 279, mini: 2 }, label: "Returning reader: ch 279 in one book, ch 2 in another" },
];

// The Atlas: the live page for each kind of reader and the two lore articles, then the five key frames of the
// recap that it stages from ?frame=1..5, as a reader at chapter 492.
const ATLAS_STATES = ["recap", "early", "ahead", "onboarding", "lore", "lore-mid"];
export const ATLAS_FRAMES = [1, 2, 3, 4, 5];

// fe: a front end from frontEnds() in tools/capture.mjs.
export function statesFor(fe) {
  if (fe.kind === "home") return HOME_STATES.map((s) => ({ ...s, url: fe.path }));
  const list = BOOK_STATES[fe.series];
  if (!list) throw new Error(`${fe.slug}: no review states for series ${fe.series}`);
  const all = list.map((s) => ({
    ...s,
    positions: s.pos == null ? {} : { [fe.series]: s.pos },
    url: `${fe.path}?series=${fe.series}${s.hash}`,
  }));
  if (fe.slug !== "atlas") return all;
  const positions = { [fe.series]: 492 };
  const frames = ATLAS_FRAMES.map((k) => ({
    id: `f${k}`, label: `Key frame ${k}`, positions, url: `${fe.path}?series=${fe.series}&frame=${k}`,
  }));
  return [...ATLAS_STATES.map((id) => all.find((s) => s.id === id)), ...frames];
}

// Adds a query string to a review URL, ahead of its hash (tools/filmstrip.mjs: --query "play=advance").
export function withQuery(url, query) {
  if (!query) return url;
  const cut = url.indexOf("#");
  const path = cut < 0 ? url : url.slice(0, cut);
  const hash = cut < 0 ? "" : url.slice(cut);
  return `${path}${path.includes("?") ? "&" : "?"}${query}${hash}`;
}
