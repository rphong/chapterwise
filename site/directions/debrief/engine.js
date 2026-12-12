// Motion engine for The Debrief. Pure presentation: no data access here.
// Every transition is built from two strings (before, after) and runs on the Web Animations API,
// so a whole sequence can be played live, seeked to a fixed time (key frames) or finished at once
// (reduced motion, skip).

export const BLUE = "#2346d6";
export const INK = "#16181d";
export const EASE = "cubic-bezier(.65,0,.35,1)";
export const OUT = "cubic-bezier(.22,1,.36,1)";

export const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// A set of animations that share one clock.
export class Reel {
  constructor() {
    this.anims = [];
    this.end = 0;
    this.done = [];
  }
  anim(el, keyframes, delay, duration, easing = EASE) {
    const a = el.animate(keyframes, { delay: Math.max(0, delay), duration: Math.max(1, duration), easing, fill: "both" });
    this.anims.push(a);
    this.end = Math.max(this.end, delay + duration);
    return a;
  }
  // A side effect at a time on the same clock (a scroll, a caption line). Runs once, in time order,
  // whether the reel plays, is seeked past it, or is finished early.
  at(t, fn) {
    (this.cues ??= []).push({ t, fn, ran: false });
    this.end = Math.max(this.end, t);
  }
  runCues(upto) {
    for (const c of (this.cues ?? []).sort((a, b) => a.t - b.t)) if (!c.ran && c.t <= upto) { c.ran = true; c.fn(); }
  }
  // Align every animation to the same start, then play.
  start() {
    const t = document.timeline.currentTime;
    for (const a of this.anims) a.startTime = t;
    const ms = this.end;
    this.timer = setTimeout(() => this.finish(), ms + 30);
    this.cueTimers = (this.cues ?? []).map((c) => setTimeout(() => this.runCues(c.t), c.t));
    this.runCues(0);
    return this;
  }
  seek(t) {
    clearTimeout(this.timer);
    for (const id of this.cueTimers ?? []) clearTimeout(id);
    for (const a of this.anims) { a.pause(); a.currentTime = Math.min(t, a.effect.getComputedTiming().endTime); }
    this.seeking = true;
    this.runCues(t);
  }
  // keep: hold every end state (a paused debrief); otherwise end states are handed back to the DOM.
  finish(keep = false) {
    if (this.finished) return;
    this.finished = true;
    clearTimeout(this.timer);
    for (const id of this.cueTimers ?? []) clearTimeout(id);
    this.seeking = true;
    this.runCues(Infinity);
    for (const a of this.anims) { try { a.finish(); } catch { /* infinite or removed */ } }
    for (const fn of this.done) fn();
    if (!keep) for (const a of this.anims) a.cancel();
  }
  cancelAll() {
    for (const a of this.anims) a.cancel();
  }
  onDone(fn) { this.done.push(fn); }
}

// Longest common subsequence pairs between two arrays by key.
function lcs(a, b, key = (x) => x) {
  const n = a.length, m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    dp[i][j] = key(a[i]) === key(b[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  }
  const pairs = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (key(a[i]) === key(b[j])) { pairs.push([i, j]); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  return pairs;
}

// Letters of `from` that can travel to letters of `to`: the common subsequence first, then any
// remaining identical letter, nearest by relative position.
export function matchLetters(from, to) {
  const A = [...from], B = [...to];
  const low = (c) => c.toLowerCase();
  const ai = A.map((c, i) => i).filter((i) => A[i].trim());
  const bi = B.map((c, i) => i).filter((i) => B[i].trim());
  const pairs = [];
  const core = lcs(ai.map((i) => low(A[i])), bi.map((i) => low(B[i])));
  for (const [x, y] of core) pairs.push([ai[x], bi[y]]);
  const usedA = new Set(pairs.map((p) => p[0])), usedB = new Set(pairs.map((p) => p[1]));
  for (const j of bi) {
    if (usedB.has(j)) continue;
    let best = -1, bd = Infinity;
    for (const i of ai) {
      if (usedA.has(i) || low(A[i]) !== low(B[j])) continue;
      const d = Math.abs(i / A.length - j / B.length);
      if (d < bd) { bd = d; best = i; }
    }
    if (best >= 0) { pairs.push([best, j]); usedA.add(best); usedB.add(j); }
  }
  return pairs;
}

function letterSpans(text) {
  const frag = document.createDocumentFragment();
  const spans = [];
  for (const c of text) {
    const s = document.createElement("span");
    s.textContent = c;
    frag.append(s);
    spans.push(s);
  }
  return { frag, spans };
}

function rectsOf(host, spans) {
  const h = host.getBoundingClientRect();
  return spans.map((s) => {
    const r = s.getBoundingClientRect();
    return { x: r.left - h.left, y: r.top - h.top, h: r.height };
  });
}

// The signature: a name re-forms as another. Letters both share travel; the rest thin and fall (void)
// or grow in, blue, and settle to ink (new). `from` may be "" (an arrival writes in letter by letter).
// Shrinks the host's type until the longer of the two strings fits on one line (never below `min` px).
export function fitOneLine(host, texts, min = 30) {
  host.style.fontSize = "";
  const probe = document.createElement("span");
  probe.style.whiteSpace = "pre";
  host.textContent = "";
  host.append(probe);
  const avail = host.clientWidth;
  let size = parseFloat(getComputedStyle(host).fontSize);
  let widest = 0;
  for (const t of texts) { probe.textContent = t; widest = Math.max(widest, probe.getBoundingClientRect().width); }
  host.textContent = "";
  if (widest > avail) host.style.fontSize = `${Math.max(min, Math.floor(size * (avail / widest) * 0.98))}px`;
}

// stack: the old text keeps its own line above and stays as an outline contour (what it was called);
// its letters drop out of it into the new name below. Otherwise the name re-forms in place.
export function letterMorph(show, host, from, to, t0, dur, { stack = false } = {}) {
  host.textContent = "";
  const old = letterSpans(from);
  let wasEl = null;
  if (stack && from) {
    wasEl = document.createElement("span");
    wasEl.className = "was";
    wasEl.append(old.frag);
    host.append(wasEl);
  } else host.append(old.frag);
  const fin = letterSpans(to);
  const finalEl = document.createElement("span");
  finalEl.className = "final";
  finalEl.append(fin.frag);
  if (wasEl) host.append(finalEl);
  const ro = rectsOf(host, old.spans);
  const h0 = host.getBoundingClientRect().height;
  if (wasEl) { wasEl.textContent = from; } else { host.textContent = ""; host.append(finalEl); }
  const rn = rectsOf(host, fin.spans);
  const h1 = host.getBoundingClientRect().height;
  const lay = document.createElement("span");
  lay.className = "lay";
  lay.setAttribute("aria-hidden", "true");
  host.append(lay);
  // Positions in em of the host, so the host can swell or shrink while its letters travel.
  const fs = parseFloat(getComputedStyle(host).fontSize) || 16;
  const em = (v) => `${(v / fs).toFixed(4)}em`;
  const put = (c, r) => {
    const s = document.createElement("span");
    s.textContent = c;
    s.style.cssText = `left:${em(r.x)};top:${em(r.y)};height:${em(r.h)};line-height:${em(r.h)}`;
    lay.append(s);
    return s;
  };
  const A = [...from], B = [...to];
  const pairs = matchLetters(from, to);
  const mA = new Map(pairs), mB = new Set(pairs.map((p) => p[1]));
  const travel = [t0 + dur * 0.12, dur * 0.7];
  // A block host keeps the old text's height until the letters land (a two-line name re-forming as one).
  if (!wasEl && from && Math.abs(h1 - h0) > 2 && getComputedStyle(host).display === "block") {
    const fs0 = parseFloat(getComputedStyle(host).fontSize) || 16;
    show.anim(host, [{ height: `${(h0 / fs0).toFixed(3)}em` }, { height: `${(h1 / fs0).toFixed(3)}em` }], travel[0] + travel[1] * 0.4, travel[1] * 0.6, EASE);
  }
  pairs.forEach(([i, j], k) => {
    const dx = rn[j].x - ro[i].x, dy = rn[j].y - ro[i].y;
    const lift = stack ? -6 : -Math.min(18, 4 + Math.abs(dx) * 0.06);
    const path = [
      { transform: "translate(0,0)" },
      { transform: `translate(${em(dx * 0.5)},${em(dy * 0.5 + lift)})`, offset: 0.5 },
      { transform: `translate(${em(dx)},${em(dy)})` },
    ];
    const stagger = (k / Math.max(1, pairs.length)) * dur * 0.08;
    // Chronophotograph: three outline exposures lag behind each travelling letter.
    if (Math.hypot(dx, dy) > 6) {
      for (let g = 1; g <= 3; g++) {
        const ghost = put(B[j], ro[i]);
        ghost.className = "ghost";
        show.anim(ghost, path, travel[0] + stagger + g * 70, travel[1]);
        show.anim(ghost, [{ opacity: 0 }, { opacity: 0.55 - g * 0.13, offset: 0.15 }, { opacity: 0.5 - g * 0.12, offset: 0.8 }, { opacity: 0 }],
          travel[0] + stagger + g * 70, travel[1], "linear");
      }
    }
    if (A[i] === B[j]) {
      show.anim(put(A[i], ro[i]), path, travel[0] + stagger, travel[1]);
    } else {
      const a = put(A[i], ro[i]), b = put(B[j], ro[i]);
      show.anim(a, path, travel[0] + stagger, travel[1]);
      show.anim(b, path, travel[0] + stagger, travel[1]);
      show.anim(a, [{ opacity: 1 }, { opacity: 0 }], travel[0] + travel[1] * 0.3, travel[1] * 0.4, "linear");
      show.anim(b, [{ opacity: 0 }, { opacity: 1 }], travel[0] + travel[1] * 0.3, travel[1] * 0.4, "linear");
    }
  });
  A.forEach((c, i) => {
    if (!c.trim() || mA.has(i)) return;
    show.anim(put(c, ro[i]), [
      { opacity: 1, color: INK, transform: "translateY(0) scale(1,1)" },
      { opacity: 1, color: BLUE, transform: "translateY(0.05em) scale(1,0.8)", offset: 0.35 },
      { opacity: 0, color: BLUE, transform: "translateY(0.45em) scale(0.6,0.2)" },
    ], t0, dur * 0.5, "cubic-bezier(.5,0,.9,.5)");
  });
  B.forEach((c, j) => {
    if (!c.trim() || mB.has(j)) return;
    const s = put(c, rn[j]);
    const spread = from ? 0 : (j / B.length) * dur * 0.45;
    show.anim(s, [
      { opacity: 0, color: BLUE, transform: "translateY(-0.3em) scale(0.25)" },
      { opacity: 1, color: BLUE, transform: "translateY(0) scale(1)", offset: 0.55 },
      { opacity: 1, color: INK, transform: "translateY(0) scale(1)" },
    ], t0 + (from ? dur * 0.4 : 0) + spread, dur * (from ? 0.6 : 0.55), OUT);
  });
  // The fused look only while letters are in flight; crisp, selectable text at rest.
  if (from) {
    show.anim(lay, [{ filter: "none" }, { filter: "url(#goo)", offset: 0.3 }, { filter: "url(#goo)", offset: 0.62 }, { filter: "none" }],
      travel[0], travel[1], "linear");
  }
  // The contour left behind: what it was called, as an outline.
  if (wasEl) show.anim(wasEl, [{ opacity: 0 }, { opacity: 1 }], t0 + dur * 0.1, dur * 0.5, "linear");
  show.anim(lay, [{ visibility: "visible" }, { visibility: "hidden" }], t0 + dur - 1, 2, "linear");
  show.anim(finalEl, [{ visibility: "hidden" }, { visibility: "visible" }], t0 + dur - 1, 2, "linear");
  return finalEl;
}

// Word-level change of one sentence: what holds stays, void words are struck and close up,
// new words open in their place.
const norm = (w) => w.toLowerCase().replace(/[^a-z0-9']+/g, "");
export function wordDiff(show, host, from, to, t0, dur) {
  const A = String(from ?? "").split(/\s+/).filter(Boolean);
  const B = String(to ?? "").split(/\s+/).filter(Boolean);
  const pairs = lcs(A, B, norm);
  const ops = [];
  let i = 0, j = 0;
  for (const [pi, pj] of [...pairs, [A.length, B.length]]) {
    while (i < pi) ops.push({ k: "d", w: A[i++] });
    while (j < pj) ops.push({ k: "i", w: B[j++] });
    if (pi < A.length) { ops.push({ k: "k", w: B[pj] }); i++; j++; }
  }
  host.textContent = "";
  const els = ops.map((op) => {
    const s = document.createElement("span");
    s.className = `w ${op.k}`;
    s.textContent = op.w + " ";
    if (op.k === "d") { const st = document.createElement("i"); st.className = "strike"; s.append(st); }
    host.append(s);
    return s;
  });
  const widths = els.map((s) => s.getBoundingClientRect().width);
  let nd = 0, ni = 0;
  const dels = ops.filter((o) => o.k === "d").length || 1, inss = ops.filter((o) => o.k === "i").length || 1;
  // Strike (0 to 0.3), close up (0.34 to 0.54), then one caret sweep writes the new words (0.56 to 0.9);
  // they stay blue until the end, then settle to ink.
  const end = t0 + dur;
  els.forEach((s, k) => {
    const op = ops[k];
    if (op.k === "d") {
      const st = s.querySelector(".strike");
      const at = t0 + (nd++ / dels) * dur * 0.14;
      show.anim(st, [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], at, dur * 0.16, OUT);
      show.anim(s, [{ width: `${widths[k]}px`, opacity: 1 }, { width: `${widths[k]}px`, opacity: 0.45, offset: 0.35 }, { width: "0px", opacity: 0 }],
        t0 + dur * 0.34, dur * 0.2, EASE);
    } else if (op.k === "i") {
      const at = t0 + dur * 0.5 + (ni++ / inss) * dur * 0.32;
      const total = Math.max(1, end - at);
      const open = Math.min(0.9, (dur * 0.07) / total);
      show.anim(s, [
        { width: "0px", color: BLUE, clipPath: "inset(0 100% 0 0)" },
        { width: `${widths[k]}px`, color: BLUE, clipPath: "inset(0 0% 0 0)", offset: open },
        { width: `${widths[k]}px`, color: BLUE, clipPath: "inset(0 0% 0 0)", offset: Math.max(open, 1 - 220 / total) },
        { width: `${widths[k]}px`, color: INK, clipPath: "inset(0 0% 0 0)" },
      ], at, total, "linear");
    }
  });
  return { ops, deleted: ops.filter((o) => o.k === "d").length, inserted: ops.filter((o) => o.k === "i").length };
}

// A block of text arriving (or leaving): it opens its height, then writes in from the left.
export function writeIn(show, el, t0, dur) {
  const h = el.getBoundingClientRect().height;
  show.anim(el, [
    { height: "0px", opacity: 0, clipPath: "inset(0 100% 0 0)", color: BLUE },
    { height: `${h}px`, opacity: 1, clipPath: "inset(0 100% 0 0)", color: BLUE, offset: 0.3 },
    { height: `${h}px`, opacity: 1, clipPath: "inset(0 0% 0 0)", color: BLUE, offset: 0.75 },
    { height: `${h}px`, opacity: 1, clipPath: "inset(0 0% 0 0)", color: INK },
  ], t0, dur, "linear");
}
export function writeOut(show, el, t0, dur) {
  const h = el.getBoundingClientRect().height;
  show.anim(el, [
    { height: `${h}px`, opacity: 1, clipPath: "inset(0 0% 0 0)" },
    { height: `${h}px`, opacity: 0.6, clipPath: "inset(0 0 0 100%)", offset: 0.6 },
    { height: "0px", opacity: 0, clipPath: "inset(0 0 0 100%)" },
  ], t0, dur, EASE);
}
