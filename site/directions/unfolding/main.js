// The Unfolding: the whole wiki is one sentence; every name in it is a seam that parts the text.
// All story words arrive from the wiki data at run time. Nothing about the story is written here.
import { buildView, synopsisFor, weight, rangeText, REF } from "../../core/gate.js";
import { Wiki, position } from "../../core/wiki.js";

const qs = new URLSearchParams(location.search);
const SID = qs.get("series") || position.series() || "lotm";
const FRAME = [1, 2, 3, 4].includes(Number(qs.get("frame"))) ? Number(qs.get("frame")) : 0;
const wiki = new Wiki("../../data");
const $ = (s) => document.querySelector(s);
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);

const VW = innerWidth, VH = innerHeight;
const PHONE = VW < 700;
const M = PHONE ? 18 : 72;                       // page margin
const TOP = PHONE ? 50 : 64;                      // room for the chrome line
const SIZES = PHONE ? [0, 18, 16.5, 15.5] : [0, 21, 19.5, 18.5];
const WIDTHS = PHONE ? [0, VW - 2 * M - 14, VW - 2 * M - 28, VW - 2 * M - 42] : [0, 940, 880, 830];
const INDENT = PHONE ? 14 : 58;
document.documentElement.style.setProperty("--m", `${M}px`);

// ---------- text into tokens ----------
const ticksOf = (e) => synopsisFor(e).pieces.length;

// Plain words and [[id|label]] seams. Punctuation glued to a link stays glued (lead, tail).
function textTokens(text, view, trail) {
  const out = [];
  text = String(text);
  let last = 0;
  const plain = (s) => { for (const w of s.split(/\s+/)) if (w) out.push({ k: "w", text: w }); };
  for (const m of text.matchAll(REF)) {
    const before = text.slice(last, m.index);
    let lead = "";
    if (before && !/\s$/.test(before)) {
      const cut = before.search(/\S+$/);
      lead = before.slice(cut);
      plain(before.slice(0, cut));
    } else plain(before);
    const e = view.entities.get(m[1]);
    const label = m[2] ?? (e ? e.name : m[1].replace(/-/g, " "));
    let j = m.index + m[0].length, tail = "";
    while (j < text.length && !/\s/.test(text[j]) && !text.startsWith("[[", j)) tail += text[j++];
    if (e && !trail.has(e.id)) out.push({ k: "seam", id: e.id, text: label, lead, tail, ticks: ticksOf(e) });
    else out.push({ k: "w", text: lead + label + tail });
    last = j;
  }
  plain(text.slice(last));
  return out;
}

// The last sentence of a summary ("Mr." and the like do not end one).
function lastSentence(summary) {
  const parts = String(summary).split(/(?<=[.!?]['"’”)]?)\s+(?=[A-Z[])/);
  const merged = [];
  for (const p of parts) {
    const prev = merged[merged.length - 1];
    if (prev && /\b(Mr|Mrs|Ms|Dr|St|Mt|No)\.$/.test(prev)) merged[merged.length - 1] = `${prev} ${p}`;
    else merged.push(p);
  }
  return merged[merged.length - 1];
}

// The root: where the story stands. Bare first names of entities linked in the same summary are seams too.
function rootTokens(view) {
  const ch = view.chapters[view.chapters.length - 1];
  const toks = textTokens(lastSentence(ch.summary), view, new Set());
  const first = new Map();
  for (const m of String(ch.summary).matchAll(REF)) {
    const e = view.entities.get(m[1]);
    if (!e) continue;
    for (const nm of [e.name, m[2]].filter(Boolean)) {
      const w = nm.split(/\s+/)[0];
      if (/^[A-Z][a-z]{2,}$/.test(w)) first.set(w, first.has(w) && first.get(w) !== e.id ? null : e.id);
    }
  }
  return toks.map((t) => {
    if (t.k !== "w") return t;
    const m = /^([A-Z][a-z]+)((?:['’]s)?[^A-Za-z]*)$/.exec(t.text);
    const id = m && first.get(m[1]);
    if (!id) return t;
    const e = view.entities.get(id);
    return { k: "seam", id, text: m[1], lead: "", tail: m[2], ticks: ticksOf(e) };
  });
}

// What a name holds: where it stands now (latest standing facts), its latest stretch of story,
// and the earlier stretches still folded, as ticks. Gaps in the wiki are said plainly.
function unfoldTokens(e, view, trail) {
  const toks = [];
  const seen = new Set();
  const facts = [...e.slots.values(), e.facts[e.facts.length - 1]].filter(Boolean)
    .filter((f) => !seen.has(f.id) && seen.add(f.id))
    .sort((a, b) => b.chapter - a.chapter || b.order - a.order);
  const syn = synopsisFor(e);
  const nFacts = syn.pieces.length ? 2 : 3;
  facts.slice(0, nFacts).forEach((f, i) => {
    toks.push({ k: "lab", text: i === 0 ? `now, ch. ${f.chapter}` : `ch. ${f.chapter}` });
    toks.push(...textTokens(f.text, view, trail));
  });
  if (syn.pieces.length) {
    const ps = syn.pieces;
    const newest = ps[ps.length - 1];
    toks.push({ k: "lab", red: true, text: `story so far, ch. ${newest.from}–${newest.to}` });
    toks.push(...textTokens(newest.text, view, trail));
    const older = ps.slice(0, -1).reverse();
    if (older.length) {
      toks.push({ k: "lab", text: "folded:" });
      const missing = new Set(view.missing);
      let run = [];
      const flush = () => {
        if (!run.length) return;
        toks.push({ k: "tks", n: run.length });
        toks.push({ k: "lab", text: `${run[run.length - 1].from}–${run[0].to}` });
        run = [];
      };
      older.forEach((p, i) => {
        const newer = i === 0 ? newest : older[i - 1];
        const hole = [];
        for (let c = p.to + 1; c < newer.from; c++) if (missing.has(c)) hole.push(c);
        if (hole.length) { flush(); toks.push({ k: "gap", text: `${rangeText(hole)} not written yet` }); }
        run.push(p);
      });
      flush();
    }
  }
  return toks;
}

// ---------- drawing ----------
function tickHTML(n, size) {
  const w = Math.max(1.4, size * 0.04), s = w * 2.7;
  return `<span class="tk" style="--tkw:${w}px;--tks:${s}px;width:${n * s - (s - w)}px"></span>`;
}

function makeEl(t, size) {
  const s = document.createElement("span");
  s.className = "tok";
  s.style.fontSize = `${size}px`;
  if (t.k === "w") s.textContent = t.text;
  else if (t.k === "seam") {
    s.classList.add("seam");
    s.innerHTML = `${esc(t.lead)}<span class="nm">${esc(t.text)}</span>${esc(t.tail)}${t.ticks ? tickHTML(t.ticks, size) : ""}`;
  } else if (t.k === "lab") { s.classList.add("lab"); if (t.red) s.classList.add("red"); s.textContent = t.text; }
  else if (t.k === "gap") { s.classList.add("gap"); s.textContent = t.text; }
  else if (t.k === "tks") s.innerHTML = tickHTML(t.n, size);
  t.el = s;
  return s;
}

// Greedy line breaking on measured word boxes; a pulled seam parts the block and drops the rest of its line.
function layout(L, x0, y0) {
  const sp = L.size * 0.27;
  const lh = L.size * (L.depth === 0 ? 1.1 : 1.5);
  let x = 0, line = 0;
  for (const t of L.toks) {
    if (x > 0 && x + t.w > L.width) { line++; x = 0; }
    t.line = line; t.lx = x; x += t.w + sp;
  }
  L.x = x0; L.y = y0; L.lh = lh;
  let drop = 0;
  const k = L.pulled ?? -1;
  if (L.child) {
    const Lk = L.toks[k].line;
    const hasTail = L.toks.some((t, i) => i > k && t.line === Lk);
    const gapTop = L.size * (L.depth === 0 ? 0.32 : 0.55), gapBot = L.size * (L.depth === 0 ? 0.42 : 0.7);
    const cy = y0 + (Lk + 1) * lh + gapTop;
    const ch = layout(L.child, x0 + INDENT, cy);
    drop = gapTop + ch + gapBot + (hasTail ? lh : 0);
    L.cy = cy; L.ch = ch; L.gapBot = gapBot;
  }
  L.toks.forEach((t, i) => {
    const dropped = L.child && (t.line > L.toks[k].line || (t.line === L.toks[k].line && i > k));
    t.y = y0 + t.line * lh + (dropped ? drop : 0);
  });
  return (line + 1) * lh + drop;
}

// A path with rounded corners through points.
function rounded(pts, r) {
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], [cx, cy] = pts[i + 1];
    const l1 = Math.hypot(bx - ax, by - ay), l2 = Math.hypot(cx - bx, cy - by);
    const q = Math.min(r, l1 / 2, l2 / 2);
    d += ` L${bx - ((bx - ax) / l1) * q},${by - ((by - ay) / l1) * q} Q${bx},${by} ${bx + ((cx - bx) / l2) * q},${by + ((cy - by) / l2) * q}`;
  }
  const z = pts[pts.length - 1];
  return `${d} L${z[0]},${z[1]}`;
}

function threadFor(L) {
  const s = L.toks[L.pulled];
  const r = L.toks[L.pulled + 1];
  const sx = L.x + s.lx + Math.min(s.w * 0.5, L.size * 1.2), sy = s.y + L.size * 1.02;
  const lx = L.x + INDENT - (PHONE ? 8 : 22);
  const top = L.cy - L.size * 0.16, bot = L.cy + L.ch + L.gapBot * 0.45;
  const pts = [[sx, sy], [sx, top], [lx, top], [lx, bot]];
  if (r) {
    const rx = L.x + r.lx - L.size * 0.22;
    pts.push([rx, bot], [rx, r.y + L.size * 0.78]);
  }
  const w = L.depth === 0 ? (PHONE ? 1.6 : 2.2) : 1.4;
  return `<path d="${rounded(pts, PHONE ? 8 : 16)}" fill="none" stroke="var(--red)" stroke-width="${w}" stroke-linecap="round"/>`
    + `<circle cx="${sx}" cy="${sy}" r="${w * 1.6}" fill="var(--red)"/>`;
}

function chainOf(levels) { const out = []; let L = levels; while (L) { out.push(L); L = L.child; } return out; }

// Fit the root sentence to the screen: the largest size whose lines fit the measure and the height.
function fitRoot(root, maxW, maxH) {
  for (const t of root.toks) t.w100 = t.el.getBoundingClientRect().width;
  let lo = 16, hi = 170;
  for (let it = 0; it < 22; it++) {
    const s = (lo + hi) / 2, sp = s * 0.27;
    let x = 0, lines = 1, ok = true;
    for (const t of root.toks) {
      const w = (t.w100 * s) / 100;
      if (w > maxW) ok = false;
      if (x > 0 && x + w > maxW) { lines++; x = 0; }
      x += w + sp;
    }
    if (ok && lines * s * 1.1 <= maxH) lo = s; else hi = s;
  }
  return Math.floor(lo);
}

function draw(view, pulls, opts) {
  const flow = $("#flow"), band = $("#band");
  flow.innerHTML = ""; band.innerHTML = "";
  const root = { depth: 0, toks: rootTokens(view), size: 100, width: VW - 2 * M };
  // Build the chain of unfoldings from the list of pulls.
  const trail = new Set();
  let L = root;
  pulls.forEach((pick, d) => {
    const idx = typeof pick === "function" ? pick(L.toks, trail) : pick;
    if (idx < 0 || L.toks[idx]?.k !== "seam") return;
    const e = view.entities.get(L.toks[idx].id);
    trail.add(e.id);
    L.pulled = idx;
    L.child = { depth: d + 1, toks: unfoldTokens(e, view, trail), size: SIZES[d + 1], width: Math.min(WIDTHS[d + 1], VW - 2 * M - INDENT * (d + 1)) };
    L = L.child;
  });
  const levels = chainOf(root);
  // Measure every word box at the regular weight, then fix it in place.
  for (const Lv of levels) for (const t of Lv.toks) flow.appendChild(makeEl(t, Lv.size));
  root.size = fitRoot(root, root.width, VH * (PHONE ? 0.56 : 0.54));
  for (const t of root.toks) t.el.style.fontSize = `${root.size}px`;
  if (!PHONE) root.width = Math.min(root.width, VW - 2 * M);
  for (const Lv of levels) for (const t of Lv.toks) t.w = t.el.getBoundingClientRect().width;
  // The root sits where frame 1 put it, so pulling a seam never moves the words above the parting.
  const hRoot = layout({ ...root, child: null, pulled: undefined }, M, 0);
  const y0 = Math.max(TOP + (PHONE ? 30 : 40), Math.round((VH - hRoot) / 2 - VH * 0.04));
  const H = layout(root, M, y0);
  for (const Lv of levels) {
    Lv.toks.forEach((t, i) => {
      t.el.style.left = `${Lv.x + t.lx}px`;
      t.el.style.top = `${t.y}px`;
      if (Lv.child) t.el.classList.add(i === Lv.pulled ? "pulled" : "thin");
      if (Lv.child && i === Lv.pulled) t.el.querySelector(".tk")?.classList.add("open");
      t.el.dataset.depth = Lv.depth; t.el.dataset.i = i;
    });
  }
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.id = "thread"; svg.setAttribute("width", VW); svg.setAttribute("height", H + y0 + 200);
  svg.innerHTML = levels.filter((Lv) => Lv.child).map(threadFor).join("");
  flow.appendChild(svg);

  // Scroll so the deepest unfolding is in view; the parted line of each level above it stays pinned on top.
  const deep = levels[levels.length - 1];
  const parents = levels.slice(0, -1);
  let scroll = 0;
  if (parents.length) {
    const want = deep.y - VH * (PHONE ? 0.3 : 0.34);
    const fits = deep.y + Math.min(deep.toks.length ? (deep.toks[deep.toks.length - 1].y - deep.y) : 0, VH * 0.5) < VH - 40;
    if (levels.length > 2 || (PHONE && !fits)) {
      let by = TOP;
      const pins = [];
      for (const P of parents) {
        const line = P.toks[P.pulled].line;
        const lineToks = P.toks.filter((t, i) => i <= P.pulled && t.line === line);
        pins.push({ P, lineToks, y: by });
        by += P.lh + (P.depth === 0 ? 2 : 4);
      }
      const bandH = by + (PHONE ? 8 : 12);
      scroll = Math.max(0, deep.y - bandH - 6);
      band.style.height = `${bandH}px`;
      let bsvg = "";
      for (const { P, lineToks, y } of pins) {
        for (const t of lineToks) {
          const c = t.el.cloneNode(true);
          c.style.top = `${y}px`;
          band.appendChild(c);
        }
        const s = P.toks[P.pulled];
        const sx = P.x + s.lx + Math.min(s.w * 0.5, P.size * 1.2);
        bsvg += `<path d="M${sx},${y + P.size * 1.02} L${sx},${y + P.lh + 2} L${P.x + INDENT - (PHONE ? 8 : 22)},${y + P.lh + 2} L${P.x + INDENT - (PHONE ? 8 : 22)},${bandH}" fill="none" stroke="var(--red)" stroke-width="1.4"/>`;
      }
      band.insertAdjacentHTML("beforeend", `<svg id="pinthread" width="${VW}" height="${bandH}">${bsvg}</svg>`);
    }
  }
  if (!scroll && parents.length === 1 && !PHONE) {
    // Desktop, one seam pulled: scroll just far enough to see the sentence resume under the unfolding.
    const r = root.toks[root.pulled + 1];
    if (r) {
      const need = r.y + root.lh * 1.15 - (VH - 40);
      const cap = root.toks[root.pulled].y - TOP - 6;
      scroll = Math.max(0, Math.min(need, cap));
    }
  }
  flow.style.transform = `translateY(${-scroll}px)`;
  $("#where").textContent = opts.where;
  $("#depth").textContent = parents.length ? `${parents.length} deep${levels.length > 2 && !PHONE ? " · the lines on top are the way back" : ""}` : "";
  $("#hint").innerHTML = opts.hint ?? "";
  return { root, levels };
}

// ---------- pickers for the staged frames ----------
const firstSeam = (toks) => toks.findIndex((t) => t.k === "seam");
const weightiest = (view, afterLabel) => (toks, trail) => {
  let start = 0;
  if (afterLabel) start = Math.max(0, toks.findIndex((t) => t.k === "lab" && t.red));
  let best = -1, bw = -1;
  toks.forEach((t, i) => {
    if (i < start || t.k !== "seam" || trail.has(t.id)) return;
    const w = weight(view.entities.get(t.id));
    if (w > bw) { bw = w; best = i; }
  });
  return best;
};

// ---------- boot ----------
async function main() {
  const m = await wiki.open(SID);
  const pos = position.get(SID) ?? m.extracted_through;
  const full = await wiki.at(pos);
  await Promise.all(["100", "400", "900"].map((w) => document.fonts.load(`${w} 40px Fraunces`)).concat(document.fonts.load("italic 400 20px Fraunces")));
  const total = m.last_chapter.toLocaleString("en-US");
  const whereAt = (n) => (PHONE ? `read ${n} of ${total}` : `${m.title} · you have read ${n} of ${total} chapters`);
  const hint1 = `The whole wiki is this sentence. Every <span style="text-decoration:underline dashed var(--red)">underlined</span> name is a seam: touch it and the sentence parts. <b>|||</b> stretches of story folded behind a name.`;

  if (FRAME === 4) {
    const v10 = buildView([...full.chapters], 10);
    draw(v10, [], { where: PHONE ? `same page, a reader at 10 of ${total}` : `${m.title} · the same page for a reader at chapter 10 of ${total}`, hint: hint1 });
  } else if (FRAME === 3) {
    draw(full, [firstSeam, weightiest(full, true), weightiest(full, false)], { where: whereAt(pos) });
  } else if (FRAME === 2) {
    draw(full, [firstSeam], { where: whereAt(pos), hint: PHONE ? "" : "Touch the black name to fold it back." });
  } else if (FRAME === 1) {
    draw(full, [], { where: whereAt(pos), hint: hint1 });
  } else {
    // Live: touch a seam to pull it; touch a pulled (black) name to fold everything under it back.
    let pulls = [];
    const go = () => draw(full, pulls, { where: whereAt(pos), hint: pulls.length ? "" : hint1 });
    go();
    document.addEventListener("click", (ev) => {
      const s = ev.target.closest(".seam");
      if (!s || !s.dataset.depth) return;
      const d = Number(s.dataset.depth), i = Number(s.dataset.i);
      if (s.classList.contains("pulled")) pulls = pulls.slice(0, d);
      else pulls = [...pulls.slice(0, d), i];
      go();
    });
  }
  requestAnimationFrame(() => requestAnimationFrame(() => { document.documentElement.dataset.cwReady = "1"; }));
}
main();
