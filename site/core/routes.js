// Links between the home page and each book's front end, and the routes inside a book.
// Every front end builds its links here, so giving a book its own theme is a one-line change.

// The page that shows a book, relative to the site root. A book with a theme of its own is listed
// here; every other book opens in the plain wiki.
export const BOOK_PAGES = {
  // lotm: "directions/<slug>/index.html",
};
const PLAIN_BOOK = "book.html";

// root: relative path from the current page to the site root ("./" at the root, "../../" in a direction).
export function bookHref(sid, root = "./") {
  return `${root}${BOOK_PAGES[sid] ?? PLAIN_BOOK}?series=${encodeURIComponent(sid)}`;
}

export function homeHref(root = "./") {
  return `${root}index.html`;
}

// The series a book page should open: ?series= in the URL, else the fallback (a theme's own series).
export function seriesFromUrl(search, fallback = null) {
  return new URLSearchParams(search ?? "").get("series") || fallback;
}

// Routes inside a book, the same in every book theme:
//   #/                 the refresher
//   #/e/<id>           an entity page
//   #/index?type=&q=   an index (type: character, place, event, group, item, concept; none = everything)
//   #/ch/<n>           a chapter page
export function parseRoute(hash) {
  const raw = String(hash ?? "").replace(/^#/, "") || "/";
  const [path, query = ""] = raw.split("?");
  const parts = path.split("/").filter(Boolean);
  const qs = new URLSearchParams(query);
  if (parts[0] === "e" && parts[1]) return { name: "entity", id: decodeURIComponent(parts[1]) };
  if (parts[0] === "ch" && /^\d+$/.test(parts[1] ?? "")) return { name: "chapter", n: Number(parts[1]) };
  if (parts[0] === "index") return { name: "index", type: qs.get("type") ?? "", q: qs.get("q") ?? "" };
  return { name: "recap" };
}

export const href = {
  recap: () => "#/",
  entity: (id) => `#/e/${encodeURIComponent(id)}`,
  chapter: (n) => `#/ch/${n}`,
  index: (type = "", q = "") => {
    const qs = new URLSearchParams({ ...(type ? { type } : {}), ...(q ? { q } : {}) }).toString();
    return qs ? `#/index?${qs}` : "#/index";
  },
};
