// Which recorded network requests leak data past the reader's chapter.
// Block files are data/<series>/b<L>/<start>.json and hold chapters start .. start + L - 1
// (see planFetch in site/core/gate.js). Anything else under data/ (index.json, manifest.json)
// carries no chapter content. Lore articles travel only inside block files, so a request for
// anything under data/<series>/lore/ is flagged: such a file would not be split by chapter.

const path = (url) => new URL(url, "http://x/").pathname;

// {sid, end} for a block file, else null.
export function blockInfo(url) {
  const m = path(url).match(/\/data\/([^/]+)\/b(\d+)\/(\d+)\.json$/);
  if (!m) return null;
  return { sid: m[1], end: Number(m[3]) + Number(m[2]) - 1 };
}

// positions: {seriesId: finished chapter}. A series with no chapter set may have no block fetched at all,
// so a home page can show "where you left off" for started books and nothing for the rest.
export function leaksIn(urls, positions) {
  const out = [];
  for (const u of urls) {
    if (/\/data\/[^/]+\/lore\//.test(path(u))) {
      out.push(`${path(u)} is a lore file; lore may only arrive inside block files`);
      continue;
    }
    const b = blockInfo(u);
    if (!b) continue;
    const pos = positions[b.sid] ?? null;
    if (b.end > (pos ?? 0)) {
      out.push(`${path(u)} holds ${b.sid} up to ch ${b.end}; the reader is at ${pos == null ? "no chapter" : `ch ${pos}`}`);
    }
  }
  return out;
}
