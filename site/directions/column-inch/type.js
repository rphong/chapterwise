// The Column Inch: a small typesetter. Every word is measured in the face it will be drawn in (an SVG text
// node, so optical size and kerning match the page), lines are broken ragged into a column's shape minus its
// exclusions (a clamped slip, the dip of a bent rule), and whole passages are flowed column to column and
// page to page. Pure layout: drawing lives in main.js.
const NS = "http://www.w3.org/2000/svg";

export function style(key, o) {
  return { key, family: "Newsreader", weight: 400, italic: false, track: 0, fill: "var(--ink)", ...o };
}

export class Measure {
  constructor() {
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("aria-hidden", "true");
    svg.style.cssText = "position:absolute;left:0;top:0;width:10px;height:10px;overflow:hidden;opacity:0;pointer-events:none";
    this.t = document.createElementNS(NS, "text");
    svg.appendChild(this.t);
    document.body.appendChild(svg);
    this.cache = new Map();
    this.cur = null;
  }
  set(st) {
    if (this.cur === st.key) return;
    const t = this.t;
    t.setAttribute("font-family", st.family);
    t.setAttribute("font-size", st.size);
    t.setAttribute("font-weight", st.weight);
    t.setAttribute("font-style", st.italic ? "italic" : "normal");
    t.setAttribute("letter-spacing", st.track ? `${st.track}em` : "0");
    this.cur = st.key;
  }
  w(text, st) {
    const k = `${st.key}\u0001${text}`;
    let v = this.cache.get(k);
    if (v === undefined) {
      this.set(st);
      this.t.textContent = text;
      v = this.t.getComputedTextLength();
      this.cache.set(k, v);
    }
    return v;
  }
  space(st) {
    return this.w("n n", st) - this.w("nn", st);
  }
}

// runs: [{text, st, link}] -> words; a word is the fragments between two spaces (so "Bodyguard" + "'s" stay
// together even when they come from different runs).
export function words(runs, M) {
  const out = [];
  let cur = null;
  for (const r of runs) {
    for (const p of String(r.text).split(/(\s+)/)) {
      if (p === "") continue;
      if (/^\s+$/.test(p)) { cur = null; continue; }
      if (!cur) { cur = { frags: [], w: 0 }; out.push(cur); }
      const w = M.w(p, r.st);
      cur.frags.push({ t: p, st: r.st, link: r.link ?? null, w });
      cur.w += w;
    }
  }
  for (const wd of out) wd.sp = M.space(wd.frags[wd.frags.length - 1].st);
  return out;
}

// Free intervals of a column for a line band [ya, yb].
export function avail(shape, ya, yb, minW) {
  let iv = [[shape.x0, shape.x1]];
  for (const f of shape.ex) {
    const b = f(ya, yb);
    if (!b) continue;
    const nx = [];
    for (const [a, c] of iv) {
      if (b[1] <= a || b[0] >= c) { nx.push([a, c]); continue; }
      if (b[0] > a) nx.push([a, b[0]]);
      if (b[1] < c) nx.push([b[1], c]);
    }
    iv = nx;
  }
  return iv.filter(([a, c]) => c - a >= minW);
}

// Set words from index i into lines with tops from y; stop before yMax. Lines that the shape blocks entirely
// are skipped. Returns the lines, the next free line top and the index of the first word not set.
export function setPara(ws, shape, y, lh, yMax, { minW = 56, from = 0 } = {}) {
  const lines = [];
  let i = from;
  let guard = 0;
  while (i < ws.length && guard++ < 400) {
    if (y + lh > yMax + 0.5) break;
    const iv = avail(shape, y, y + lh, minW);
    if (!iv.length) { y += Math.max(4, lh / 3); continue; }
    const segs = [];
    for (const [a, c] of iv) {
      const seg = { x0: a, x1: c, words: [] };
      let x = a;
      while (i < ws.length) {
        const wd = ws[i];
        const sp = seg.words.length ? seg.words[seg.words.length - 1].wd.sp : 0;
        if (x + sp + wd.w > c + 0.01) break;
        seg.words.push({ wd, x: x + sp });
        x += sp + wd.w;
        i++;
      }
      seg.end = x;
      if (seg.words.length) segs.push(seg);
      if (i >= ws.length) break;
    }
    if (!segs.length) {
      // a word wider than every interval: force it into the widest one
      const [a, c] = iv.reduce((p, q) => (q[1] - q[0] > p[1] - p[0] ? q : p));
      segs.push({ x0: a, x1: c, words: [{ wd: ws[i], x: a }], end: a + ws[i].w });
      i++;
    }
    lines.push({ y, lh, segs });
    y += lh;
  }
  return { lines, y, next: i };
}

// The text of a line, for identity across two layouts.
export const lineText = (ln) => ln.segs.map((s) => s.words.map((w) => w.wd.frags.map((f) => f.t).join("")).join(" ")).join(" ");
