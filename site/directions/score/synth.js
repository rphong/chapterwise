// Sound, computed sample by sample in plain JS: no DOM, no network, no Web Audio. The page wraps these buffers
// in AudioBuffers and plays them on one clock; proof.mjs renders the same code in Node and measures it.
//
// A bar is heard twice: the lifted part alone, then every part summed. Each part is rendered once into its own
// buffer; pass 2 is the plain sum of those buffers; one master gain, fixed from both passes before either
// plays, scales them both, so a part is never louder alone than it is in company.
import { hash } from "./model.js";

export const BEAT = 0.25;      // one fact
export const LEAD = 0.12;      // silence before the first beat of a pass
export const TAIL_SOLO = 0.55; // the part rings on; then its staff snaps back into the page
export const TAIL_ALL = 0.32;  // the ensemble is cut at the double bar
const RING = 1.2;              // longest render of any one note
export const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

function rng(seed) {
  let s = (seed >>> 0) || 0x9e3779b9;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return (s / 4294967296) * 2 - 1; };
}
const edge = (n, len, a, b) => (n < a ? n / a : n > len - b ? Math.max(0, (len - n) / b) : 1);

// Character: a plucked string (Karplus-Strong). The string starts in a plucked shape (a triangle whose apex is
// the plucking point) with a little noise, so the fundamental is strong and the note is clear. The loop is
// tuned exactly: N samples of delay, half a sample in the two-point average, and the rest in a first-order
// allpass, so a high note is not pulled sharp by rounding (it was, by up to half a semitone, before this).
function pluck(out, i0, sr, f, amp, seed, bright, damp) {
  const P = sr / f;
  const N = Math.max(2, Math.floor(P - 0.6));
  const d = P - 0.5 - N, C = (1 - d) / (1 + d);
  const T60 = 0.95;
  const rho = Math.min(0.9999, Math.pow(0.001, 1 / (f * T60)) / Math.max(0.5, Math.cos((Math.PI * f) / sr)));
  const buf = new Float32Array(N);
  const r = rng(seed);
  const p = 0.14 + 0.16 * bright;
  let lp = 0, mean = 0, pk = 0;
  for (let k = 0; k < N; k++) {
    const u = k / N;
    lp += 0.3 * (r() - lp);
    buf[k] = (u < p ? u / p : (1 - u) / (1 - p)) + 0.12 * lp;
    mean += buf[k];
  }
  mean /= N;
  for (let k = 0; k < N; k++) { buf[k] -= mean; pk = Math.max(pk, Math.abs(buf[k])); }
  for (let k = 0; k < N; k++) buf[k] /= pk || 1;
  const len = Math.min(out.length - i0, Math.floor((damp ? damp + 0.08 : RING) * sr));
  const fi = Math.floor(0.002 * sr), fo = Math.floor(0.08 * sr);
  let idx = 0, prev = 0, ax = 0, ay = 0;
  for (let n = 0; n < len; n++) {
    const x0 = buf[idx];
    out[i0 + n] += amp * edge(n, len, fi, fo) * x0;
    const lp = rho * 0.5 * (x0 + prev);
    prev = x0;
    const ap = C * lp + ax - C * ay;
    ax = lp; ay = ap;
    buf[idx] = ap;
    idx = idx + 1 === N ? 0 : idx + 1;
  }
}
// Item: a struck bar, inharmonic partials that die high-first.
const BAR = [[1, 1, 0.4], [2.76, 0.42, 0.2], [5.4, 0.22, 0.11], [8.93, 0.1, 0.06]];
function bell(out, i0, sr, f, amp, damp) {
  const len = Math.min(out.length - i0, Math.floor((damp ? damp + 0.08 : RING) * sr));
  const fi = Math.floor(0.0015 * sr), fo = Math.floor(0.08 * sr);
  for (const [ratio, a, dec] of BAR) {
    if (f * ratio > sr * 0.45) continue;
    const w = (2 * Math.PI * f * ratio) / sr, k = Math.exp(-1 / (dec * sr));
    let e = amp * a * 0.75;
    for (let n = 0; n < len; n++) { out[i0 + n] += e * edge(n, len, fi, fo) * Math.sin(w * n); e *= k; }
  }
}
// Place: a flute, tongued: a quick attack with a puff of breath at the start.
function flute(out, i0, sr, f, amp, hold, seed) {
  const rel = 0.14, att = 0.006;
  const len = Math.min(out.length - i0, Math.floor((hold + rel) * sr));
  const w = (2 * Math.PI * f) / sr, r = rng(seed);
  let nz = 0;
  for (let n = 0; n < len; n++) {
    const t = n / sr;
    const e = t < att ? t / att : t < hold ? 1 : Math.max(0, 1 - (t - hold) / rel);
    nz += 0.09 * (r() - nz);
    const x = Math.sin(w * n) + 0.28 * Math.sin(2 * w * n) + 0.07 * Math.sin(3 * w * n) + nz * (t < 0.07 ? 1.4 : 0.3);
    out[i0 + n] += amp * 0.75 * e * x;
  }
}
// Group: brass, a bright edge that closes after the attack. Concept: a reed, odd harmonics only.
function horn(out, i0, sr, f, amp, hold, odd) {
  const rel = 0.1;
  const len = Math.min(out.length - i0, Math.floor((hold + rel) * sr));
  const w = (2 * Math.PI * f) / sr;
  const H = Math.max(1, Math.min(odd ? 9 : 10, Math.floor((sr * 0.45) / f)));
  let y = 0;
  for (let n = 0; n < len; n++) {
    const t = n / sr;
    const e = t < 0.03 ? t / 0.03 : t < hold ? 1 - (0.2 * (t - 0.03)) / hold : 0.8 * Math.max(0, 1 - (t - hold) / rel);
    let x = 0;
    for (let h = 1; h <= H; h += odd ? 2 : 1) x += Math.sin(w * h * n) / h;
    const fc = odd ? 1500 : 450 + 2300 * Math.exp(-t / 0.12) * Math.min(1, t / 0.02);
    y += (1 - Math.exp((-2 * Math.PI * fc) / sr)) * (x - y);
    out[i0 + n] += amp * 0.6 * e * y;
  }
}
// Event: a tuned drum.
function drum(out, i0, sr, f, amp, seed, damp) {
  const len = Math.min(out.length - i0, Math.floor((damp ? Math.min(0.6, damp + 0.08) : 0.6) * sr));
  const r = rng(seed);
  let ph = 0, nz = 0;
  for (let n = 0; n < len; n++) {
    const t = n / sr;
    ph += (2 * Math.PI * f * (1 + 0.6 * Math.exp(-t / 0.03))) / sr;
    nz += 0.3 * (r() - nz);
    out[i0 + n] += amp * (Math.sin(ph) * Math.exp(-t / 0.2) + 0.6 * nz * Math.exp(-t / 0.012)) * edge(n, len, 8, 400);
  }
}
// A cue: a short breathy attack, noise band-passed at the voice's pitch, with a trace of the pitch itself.
function breath(out, i0, sr, f, amp, seed) {
  const len = Math.min(out.length - i0, Math.floor(0.17 * sr));
  const r = rng(seed);
  const w0 = (2 * Math.PI * Math.min(f, sr * 0.4)) / sr, Q = 5;
  const al = Math.sin(w0) / (2 * Q), a0 = 1 + al, a1 = -2 * Math.cos(w0), a2 = 1 - al;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  const w = (2 * Math.PI * f) / sr;
  for (let n = 0; n < len; n++) {
    const t = n / sr;
    const x = r();
    const y = (al * x - al * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    const e = (t < 0.004 ? t / 0.004 : Math.exp(-(t - 0.004) / 0.045)) * edge(n, len, 1, 200);
    out[i0 + n] += amp * e * (2.2 * y + 0.18 * Math.sin(w * n));
  }
}
// Paper laid on paper: the lifted staff dropping back into its grooves. Not a note; never in the ensemble.
function paper(out, i0, sr, amp) {
  const len = Math.min(out.length - i0, Math.floor(0.09 * sr));
  const r = rng(77);
  let lp = 0, prev = 0;
  for (let n = 0; n < len; n++) {
    const t = n / sr;
    const x = r();
    lp += 0.5 * (x - lp);
    const hp = lp - prev; prev = lp;
    out[i0 + n] += amp * hp * (t < 0.002 ? t / 0.002 : Math.exp(-(t - 0.002) / 0.016));
  }
}

// A small room: four damped combs and two allpasses (mono). Linear, so the room of a sum is the sum of rooms.
export function room(x, sr, wet = 0.2) {
  const sc = sr / 44100;
  const combs = [1557, 1617, 1491, 1422].map((d) => ({ b: new Float32Array(Math.round(d * sc)), i: 0, f: 0 }));
  const aps = [556, 441].map((d) => ({ b: new Float32Array(Math.round(d * sc)), i: 0 }));
  const y = new Float32Array(x.length);
  for (let n = 0; n < x.length; n++) {
    const inp = x[n] * 0.06;
    let s = 0;
    for (const c of combs) {
      const o = c.b[c.i];
      c.f = o * 0.72 + c.f * 0.28;
      c.b[c.i] = inp + c.f * 0.8;
      c.i = c.i + 1 === c.b.length ? 0 : c.i + 1;
      s += o;
    }
    for (const a of aps) {
      const bo = a.b[a.i];
      const o = -s + bo;
      a.b[a.i] = s + bo * 0.5;
      a.i = a.i + 1 === a.b.length ? 0 : a.i + 1;
      s = o;
    }
    y[n] = x[n] + wet * s;
  }
  return y;
}

// The events of one bar, per voice: a full note at its fact's beat, a cue at every beat whose fact names it.
// Notes, pitches and times are the composition's and never change. Only the articulation makes room for the
// part being heard (the lifted part; the bar's lead when none is named): its notes ring, every other note is
// damped after a beat and a half and in any case ends before that part's next attack, so each of its notes
// starts alone, like a section that plays shorter under a solo.
export function barEvents(bar, featured = bar.lead) {
  const parts = new Map();
  const leadBeats = (featured?.byBar.get(bar.ch) ?? []).filter((n) => n.own).map((n) => n.k);
  for (const v of bar.rank) parts.set(v, []);
  for (const v of bar.rank) {
    const notes = v.byBar.get(bar.ch) ?? [];
    notes.forEach((n, i) => {
      const t = LEAD + n.k * BEAT;
      const next = notes.slice(i + 1).find((m) => m.own);
      let hold = Math.min(2 * BEAT, Math.max(1.2 * BEAT, next ? (next.k - n.k) * BEAT : 1.6 * BEAT));
      let damp = 0;
      if (v !== featured) {
        const nl = leadBeats.find((k) => k > n.k);
        const room = nl == null ? Infinity : (nl - n.k) * BEAT;
        hold = Math.max(0.06, Math.min(hold, room - 0.16));
        damp = Math.max(0.05, Math.min(1.5 * BEAT, room - 0.09));
      }
      parts.get(v).push({ t, k: n.k, own: n.own, midi: n.midi, gain: n.gain, kind: v.kind, hold, damp, seed: hash(`${v.id}:${bar.ch}:${n.k}`), bright: (hash(v.id) % 100) / 100 });
    });
  }
  return parts;
}

export function renderEvents(events, sr, len) {
  const out = new Float32Array(len);
  for (const ev of events) {
    const i0 = Math.round(ev.t * sr);
    if (i0 >= len) continue;
    const f = hz(ev.midi);
    if (!ev.own) { breath(out, i0, sr, f, 0.34 * ev.gain, ev.seed); continue; }
    const a = ev.gain;
    switch (ev.kind) {
      case "character": pluck(out, i0, sr, f, 0.62 * a, ev.seed, 0.25 + 0.45 * ev.bright, ev.damp); break;
      case "item": bell(out, i0, sr, f, 0.55 * a, ev.damp); break;
      case "place": flute(out, i0, sr, f, 0.42 * a, ev.hold, ev.seed); break;
      case "group": horn(out, i0, sr, f, 0.5 * a, ev.hold, false); break;
      case "concept": horn(out, i0, sr, f, 0.5 * a, ev.hold, true); break;
      default: drum(out, i0, sr, f, 0.7 * a, ev.seed, ev.damp);
    }
  }
  return out;
}

const peak = (x) => { let p = 0; for (let i = 0; i < x.length; i++) p = Math.max(p, Math.abs(x[i])); return p; };
function fadeTo(x, len, fade) {
  const y = x.slice(0, len);
  const f = Math.min(fade, len);
  for (let i = 0; i < f; i++) y[len - 1 - i] *= i / f;
  return y;
}

// Both passes of one bar for one lifted voice: { solo, all } at sample rate sr, plus the timing the page uses.
// soloEvents (proof.mjs only) renders a deliberately wrong solo through the same path, as a control.
export function renderTwice(bar, lifted, sr, { soloEvents = null } = {}) {
  const parts = barEvents(bar, lifted);
  const ringLen = Math.ceil((LEAD + bar.n * BEAT + RING) * sr);
  const buffers = new Map();
  for (const [v, evs] of parts) buffers.set(v, renderEvents(evs, sr, ringLen));
  const sum = new Float32Array(ringLen);
  for (const b of buffers.values()) for (let i = 0; i < ringLen; i++) sum[i] += b[i];
  const soloDry = soloEvents ? renderEvents(soloEvents, sr, ringLen) : buffers.get(lifted) ?? new Float32Array(ringLen);
  const lenSolo = Math.ceil((LEAD + bar.n * BEAT + TAIL_SOLO) * sr);
  const lenAll = Math.ceil((LEAD + bar.n * BEAT + TAIL_ALL) * sr);
  const solo = fadeTo(room(soloDry, sr), lenSolo, Math.floor(0.06 * sr));
  const all = fadeTo(room(sum, sr), lenAll, Math.floor(0.04 * sr));
  // Headroom is set once, from both passes, before either is heard.
  const g = 0.85 / Math.max(1e-6, peak(solo), peak(all));
  for (let i = 0; i < solo.length; i++) solo[i] *= g;
  for (let i = 0; i < all.length; i++) all[i] *= g;
  // The staff drops back into the page as the solo ends: a dry touch of paper, added after the gain.
  paper(solo, Math.floor((LEAD + bar.n * BEAT + TAIL_SOLO - 0.16) * sr), sr, 0.09);
  return { solo, all, gain: g, sr, parts, beats: bar.beats.map((b) => LEAD + b.k * BEAT), lenSolo: solo.length / sr, lenAll: all.length / sr };
}

// 16-bit PCM mono WAV bytes (for proof.mjs; the page never writes files).
export function wav(samples, sr) {
  const n = samples.length;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); str(8, "WAVE"); str(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true);
  v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
  return new Uint8Array(buf);
}
