// Which recorded network requests leak data past the reader's chapter.
// Block files are data/<sid>/b<L>/<start>.json and hold chapters start .. start + L - 1
// (see planFetch in site/core/gate.js). Anything else under data/ (index.json, manifest.json)
// carries no chapter content.

export function blockEnd(url, sid) {
  const m = new URL(url, "http://x/").pathname.match(new RegExp(`/data/${sid}/b(\\d+)/(\\d+)\\.json$`));
  if (!m) return null;
  return Number(m[2]) + Number(m[1]) - 1;
}

// pos null = no chapter set: no block at all may be fetched.
export function leaksIn(urls, pos, sid) {
  const limit = pos ?? 0;
  const out = [];
  for (const u of urls) {
    const end = blockEnd(u, sid);
    if (end != null && end > limit) out.push(`${new URL(u, "http://x/").pathname} ends at ch ${end} > ${pos ?? "none"}`);
    // a block request for another series is not this reader's; still refuse it if it carries chapters
    else if (end == null && /\/data\/[^/]+\/b\d+\/\d+\.json$/.test(new URL(u, "http://x/").pathname)
             && !new URL(u, "http://x/").pathname.includes(`/data/${sid}/`)) {
      out.push(`${new URL(u, "http://x/").pathname} is another series' block`);
    }
  }
  return out;
}
