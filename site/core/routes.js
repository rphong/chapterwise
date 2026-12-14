// The series a page opens and the routes inside a book, shared by the Atlas (site/index.html) and the plain
// book wiki (site/book.html).

// The series a page should open: ?series= in the URL, else the fallback (null when there is none).
export function seriesFromUrl(search, fallback = null) {
  return new URLSearchParams(search ?? "").get("series") || fallback;
}

// Routes inside a book, the same on both pages:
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
