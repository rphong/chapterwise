// Motion and text-diff engine for The Debrief. Pure presentation: no data access here.

export const BLUE = "#2346d6";
export const INK = "#16181d";
export const INK2 = "#474c57";
export const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// A change is a set of tracks that all span the same duration D, so the whole change can be played,
// played in reverse (scrubbing back is the same motion run backwards), seeked or finished.
export class Reel {
  constructor(D) {
    this.D = D;
    this.anims = [];
    this.done = [];
  }
  // frames: keyframes with offsets in [0, 1] of D; per-frame `easing` shapes the segment after it.
  track(el, frames) {
    const a = el.animate(frames, { duration: this.D, fill: "both", easing: "linear" });
    a.pause();
    this.anims.push(a);
    return a;
  }
  play(reverse = false) {
    for (const a of this.anims) {
      a.effect.updateTiming({ direction: reverse ? "reverse" : "normal" });
      a.currentTime = 0;
      a.play();
    }
    this.timer = setTimeout(() => this.finish(), this.D + 40);
    return this;
  }
  seek(t) {
    clearTimeout(this.timer);
    for (const a of this.anims) { a.pause(); a.currentTime = Math.min(t, this.D); }
  }
  finish() {
    if (this.finished) return;
    this.finished = true;
    clearTimeout(this.timer);
    for (const fn of this.done) fn();
    for (const a of this.anims) a.cancel();
  }
  onDone(fn) { this.done.push(fn); }
}

// A window [a, b] of a track, as offsets: value v0 before a, v1 after b.
export function span(prop, v0, v1, a, b, easing = "cubic-bezier(.65,0,.35,1)") {
  const out = [{ [prop]: v0, offset: 0 }];
  if (a > 0) out.push({ [prop]: v0, offset: a, easing });
  else out[0].easing = easing;
  out.push({ [prop]: v1, offset: Math.min(1, b) });
  if (b < 1) out.push({ [prop]: v1, offset: 1 });
  return out;
}
// Several properties over the same window.
export function spans(props, a, b, easing = "cubic-bezier(.65,0,.35,1)") {
  const v0 = {}, v1 = {};
  for (const [k, [x, y]] of Object.entries(props)) { v0[k] = x; v1[k] = y; }
  const out = [{ ...v0, offset: 0 }];
  if (a > 0) out.push({ ...v0, offset: a, easing });
  else out[0].easing = easing;
  out.push({ ...v1, offset: Math.min(1, b) });
  if (b < 1) out.push({ ...v1, offset: 1 });
  return out;
}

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

const norm = (w) => w.toLowerCase().replace(/[^a-z0-9']+/g, "");
// Word diff of two sentences, coalesced into clauses: a run of two or fewer kept words between changes is
// treated as part of the changed clause, so a strike covers one clause instead of scattered words.
// Returns { old: [{t, d}], new: [{t, i}] } where d / i mark struck and inserted words.
export function clauseDiff(from, to) {
  const A = String(from ?? "").split(/\s+/).filter(Boolean);
  const B = String(to ?? "").split(/\s+/).filter(Boolean);
  const pairs = lcs(A, B, norm);
  const keepA = new Array(A.length).fill(false), keepB = new Array(B.length).fill(false);
  for (const [i, j] of pairs) { keepA[i] = true; keepB[j] = true; }
  // Coalesce short kept runs that sit between changes, on both sides together (by pair index).
  let k = 0;
  while (k < pairs.length) {
    let e = k;
    while (e + 1 < pairs.length && pairs[e + 1][0] === pairs[e][0] + 1 && pairs[e + 1][1] === pairs[e][1] + 1) e++;
    const len = e - k + 1;
    const [i0, j0] = pairs[k], [i1, j1] = pairs[e];
    const changedBefore = i0 > 0 && !keepA[i0 - 1] || j0 > 0 && !keepB[j0 - 1];
    const changedAfter = i1 + 1 < A.length && !keepA[i1 + 1] || j1 + 1 < B.length && !keepB[j1 + 1];
    const hasBefore = i0 > 0 || j0 > 0, hasAfter = i1 + 1 < A.length || j1 + 1 < B.length;
    if (len <= 2 && changedBefore && changedAfter && hasBefore && hasAfter) {
      for (let q = k; q <= e; q++) { keepA[pairs[q][0]] = false; keepB[pairs[q][1]] = false; }
    }
    k = e + 1;
  }
  return {
    old: A.map((t, i) => ({ t, d: !keepA[i] })),
    new: B.map((t, j) => ({ t, i: !keepB[j] })),
    changed: keepA.some((x) => !x) || keepB.some((x) => !x),
  };
}

// The first complete sentence of a wiki text, keeping [[links]] intact.
export function firstSentence(text) {
  const s = String(text ?? "");
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    if (s.startsWith("[[", i)) { depth++; i++; continue; }
    if (s.startsWith("]]", i)) { depth = Math.max(0, depth - 1); i++; continue; }
    if (!depth && /[.!?]/.test(s[i]) && (i + 1 === s.length || /\s/.test(s[i + 1])) && i > 24
      && !/(^|\s)(Mr|Mrs|Ms|Dr|St|No)$/.test(s.slice(Math.max(0, i - 4), i))) return s.slice(0, i + 1);
  }
  return s;
}
