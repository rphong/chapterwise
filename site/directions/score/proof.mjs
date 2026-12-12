// Offline proof that the lifted part is heard inside the ensemble at the same times and pitches.
//
//   cd C:\Code\chapterwise && node site/directions/score/proof.mjs [chapter=279] [--wav] [--every-voice]
//
// --every-voice repeats the per-note measurement with each voice that has a full note in the bar lifted in turn
// (the reader can lift any of them), and counts how many pass.
//
// Reads the reader's view through site/core/wiki.js exactly as the page does (local files, same gate), composes
// the score with compose.js, renders both passes with synth.js (the code the page plays) and then measures the
// two renders. Nothing below reads the note list to decide a verdict: every number comes from the audio.
//   onset   the time of the steepest energy rise near each solo note, in the solo render and in the ensemble
//   lag     the shift that best aligns the solo's waveform with the ensemble around that note (0 = same time)
//   pitch   the most salient pitch (harmonic sum over every semitone 40..100) in the solo render, and the rank
//           of that same pitch among all candidates in the ensemble render (1 = the loudest pitch there)
//   level   the solo pitch's salience in the ensemble divided by its salience alone (1 = same level)
//   proj    least-squares gain of the solo waveform inside the ensemble window (1 = present, unchanged)
//   tuning  the frequency of the strongest peak within 60 cents of each full note's composed pitch, in the
//           solo render, in cents from the composed pitch (0 = in tune)
// Three controls go through the same path and must fail: the solo a scale step higher, the solo a beat late,
// and (for tuning) the solo played 30 cents sharp.
// It also composes the view one chapter earlier and checks that no earlier note changed.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Wiki } from "../../core/wiki.js";
import { buildModel, liftedOf } from "./model.js";
import { compose, midiOf } from "./compose.js";
import { renderTwice, barEvents, wav, hz, BEAT } from "./synth.js";

const here = dirname(fileURLToPath(import.meta.url));
const site = join(here, "..", "..");
// The page asks the network; here the same requests are answered from the built data folder.
globalThis.fetch = async (url) => {
  const body = readFileSync(join(site, String(url)), "utf8");
  return { ok: true, status: 200, json: async () => JSON.parse(body) };
};

const args = process.argv.slice(2);
const CH = Number.parseInt(args.find((a) => /^\d+$/.test(a)) ?? "279", 10);
const SR = 44100;

async function modelAt(n) {
  const wiki = new Wiki("data");
  const man = await wiki.open("lotm");
  return compose(buildModel(await wiki.at(n), man));
}

// ---- measuring instruments ----
function mag(x, i0, len, f) {
  const w = (2 * Math.PI * f) / SR, c = 2 * Math.cos(w);
  let s1 = 0, s2 = 0;
  for (let n = 0; n < len; n++) {
    const h = 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / (len - 1));
    const s0 = (x[i0 + n] ?? 0) * h + c * s1 - s2;
    s2 = s1; s1 = s0;
  }
  return Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - c * s1 * s2)) / len;
}
function salience(x, i0, len, m) {
  let s = 0;
  for (let h = 1; h <= 8; h++) { const f = h * hz(m); if (f < SR * 0.45) s += mag(x, i0, len, f) * Math.pow(0.85, h - 1); }
  return s;
}
const CANDS = Array.from({ length: 61 }, (_, i) => 40 + i);
function pitchTable(x, i0, len) { return CANDS.map((m) => ({ m, s: salience(x, i0, len, m) })).sort((a, b) => b.s - a.s); }
function onset(x, t) {
  const hop = Math.round(0.001 * SR), win = Math.round(0.004 * SR);
  let best = null, prev = null;
  for (let i = Math.round((t - 0.03) * SR); i <= Math.round((t + 0.03) * SR); i += hop) {
    let e = 0;
    for (let k = 0; k < win; k++) { const v = x[i + k] ?? 0; e += v * v; }
    if (prev != null && (best == null || e - prev > best.d)) best = { d: e - prev, i };
    prev = e;
  }
  if (!best) throw new Error(`no onset window at ${t}`);
  return best.i / SR;
}
// Where the strongest peak near the composed pitch lies, in cents, over a 200 ms window after the attack.
function cents(x, ev) {
  const i0 = Math.round((ev.t + 0.01) * SR), len = Math.round(0.2 * SR), f0 = hz(ev.midi);
  let best = null;
  for (let c = -60; c <= 60; c++) { const v = mag(x, i0, len, f0 * Math.pow(2, c / 1200)); if (!best || v > best.v) best = { c, v }; }
  return best.c;
}
function dot(a, ai, b, bi, len) { let s = 0; for (let n = 0; n < len; n++) s += (a[ai + n] ?? 0) * (b[bi + n] ?? 0); return s; }
function bestLag(S, E, i0, len) {
  let best = null;
  const R = Math.round(0.03 * SR);
  for (let l = -R; l <= R; l += 1) { const c = dot(S, i0, E, i0 + l, len); if (!best || c > best.c) best = { c, l }; }
  return (best.l / SR) * 1000;
}

// One row per solo event, measured at the event's composed time. A window where the solo is silent is recorded
// as absent (and fails), never given a default.
function measure(S, E, events) {
  const rows = [];
  for (const ev of events) {
    const row = { beat: ev.k + 1, own: ev.own, t: ev.t, period: 1000 / hz(ev.midi), want: ev.midi };
    const wi = Math.round(ev.t * SR), wl = Math.round(0.15 * SR);
    const ss = dot(S, wi, S, wi, wl);
    row.silent = !(ss > 1e-9);
    if (!row.silent) {
      row.onsetS = (onset(S, ev.t) - ev.t) * 1000;
      row.lag = bestLag(S, E, wi, wl);
      row.proj = dot(S, wi, E, wi, wl) / ss;
      const b = Math.round(BEAT * SR);
      row.projAway = Math.max(dot(S, wi, E, wi - b, wl) / ss, dot(S, wi, E, wi + b, wl) / ss);
      if (ev.own) {
        const i0 = Math.round((ev.t + 0.01) * SR), len = Math.round(0.12 * SR);
        const tS = pitchTable(S, i0, len), tE = pitchTable(E, i0, len);
        row.pitchS = tS[0].m;
        row.rankE = tE.findIndex((x) => x.m === row.pitchS) + 1;
        row.topE = tE[0].m;
        row.level = tE.find((x) => x.m === row.pitchS).s / tS[0].s;
      }
    }
    rows.push(row);
  }
  return rows;
}
const fmt = (x, d = 1) => (x >= 0 ? " " : "") + x.toFixed(d);
const name = (m) => `${["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"][m % 12]}${Math.floor(m / 12) - 1}`;

// Thresholds:
//   a full note is at its time  its solo onset within 10 ms of its beat, and its waveform best aligned with the
//                               ensemble at lag 0.00 ms (searched over +-30 ms)
//   a full note keeps pitch     the pitch detected in the solo render is the loudest pitch in the ensemble
//                               render at that beat, at 0.75 to 1.25 times its solo salience
//   a cue is at its time        its onset in the solo render within 20 ms of its beat (a breath's noise attack)
// A cue is a breath tucked under another voice's attack, in a band that loud company also fills, so one cue's
// presence in the ensemble cannot be measured on its own: its gain there is printed for information only, and
// the cues are covered by the whole-pass alignment and gain below, which every solo sample enters.
function verdict(rows, label) {
  const full = rows.filter((r) => r.own), cues = rows.filter((r) => !r.own);
  const timed = (r) => !r.silent && Math.abs(r.onsetS) <= 10 && Math.abs(r.lag) <= 0.05;
  const pitched = (r) => !r.silent && r.rankE === 1 && Math.abs(r.level - 1) <= 0.25;
  const cued = (r) => !r.silent && Math.abs(r.onsetS) <= 20;
  const a = full.filter(timed).length, c = full.filter(pitched).length, b = cues.filter(cued).length;
  console.log(`${label}: full notes at their time ${a}/${full.length}, at their pitch and the loudest pitch in the ensemble ${c}/${full.length}; cues starting on their beat ${b}/${cues.length}`);
  return a === full.length && c === full.length && b === cues.length && full.length > 0;
}
// The whole pass at once: the shift that best aligns the solo with the ensemble, and the solo's gain inside it.
function whole(S, E) {
  const len = Math.min(S.length, E.length) - Math.round(0.04 * SR);
  const i0 = Math.round(0.04 * SR);
  const ss = dot(S, i0, S, i0, len - i0);
  if (!(ss > 0)) throw new Error("the solo pass is silent");
  return { lag: bestLag(S, E, i0, len - i0), proj: dot(S, i0, E, i0, len - i0) / ss };
}

// ---- the proof ----
const M = await modelAt(CH);
const bar = M.bars[M.bars.length - 1];
const lifted = liftedOf(bar);
if (!bar || !lifted) throw new Error(`no written bar at or before ${CH}`);
const R = renderTwice(bar, lifted, SR);
const events = barEvents(bar).get(lifted);
const notes = events.filter((e) => e.own);
console.log(`reader at ${CH}; bar ${bar.ch}, ${bar.n} beats, ${bar.rank.length} voices; lifted: ${lifted.name} (${notes.length} full notes, ${events.length - notes.length} cues)`);
console.log(`composed tune: ${notes.map((e) => `beat ${e.k + 1} ${name(e.midi)}`).join(", ")}${notes.length > 1 ? `; intervals ${notes.slice(1).map((e, i) => e.midi - notes[i].midi).join(", ")} semitones` : ""}`);
console.log(`registers: ${bar.rank.map((v) => `${v.name} ${name(bar.band.get(v))}`).join("; ")}`);
console.log(`render: solo ${R.lenSolo.toFixed(2)} s, ensemble ${R.lenAll.toFixed(2)} s at ${SR} Hz; master gain ${R.gain.toFixed(3)} for both passes`);

const rows = measure(R.solo, R.all, events);
console.log("\nbeat  kind  solo onset   lag in ens   proj   solo pitch  rank in ens  loudest in ens  level");
for (const r of rows) {
  if (r.silent) { console.log(`${String(r.beat).padStart(4)}  ${r.own ? "note" : "cue "}  silent`); continue; }
  console.log(`${String(r.beat).padStart(4)}  ${r.own ? "note" : "cue "}  ${fmt(r.onsetS).padStart(7)} ms  ${fmt(r.lag, 2).padStart(7)} ms ${fmt(r.proj, 2).padStart(6)}   ${r.own ? `${name(r.pitchS).padEnd(10)}  ${String(r.rankE).padStart(6)}       ${name(r.topE).padEnd(14)} ${r.level.toFixed(2)}` : `(gain in ensemble, information only)`}`);
}
const pass = verdict(rows, "\nsolo inside ensemble");
const W = whole(R.solo, R.all);
const wholeOk = Math.abs(W.lag) <= 0.05 && Math.abs(W.proj - 1) <= 0.05;
console.log(`whole pass: best alignment of solo in ensemble at ${W.lag.toFixed(2)} ms, solo gain inside the ensemble ${W.proj.toFixed(3)} (1 = present, unchanged)`);
const detected = rows.filter((r) => r.own && !r.silent && r.pitchS === r.want).length;
const tune = notes.map((e) => cents(R.solo, e));
const inTune = tune.filter((c) => Math.abs(c) <= 10).length;
const composedOk = detected === notes.length && inTune === notes.length;
console.log(`pitches detected in the solo render equal the composed pitches: ${detected}/${notes.length}; in tune within 10 cents: ${inTune}/${notes.length} (${tune.map((c) => `${c >= 0 ? "+" : ""}${c}`).join(", ")} cents)`);

// Controls: a solo that is not in the ensemble must fail the same measurement.
const step = (m) => { for (let d = 0; d < 60; d++) if (midiOf(d) === m) return midiOf(d + 1); throw new Error(`not in the scale: ${m}`); };
const upEvents = events.map((e) => ({ ...e, midi: step(e.midi) }));
const lateEvents = events.map((e) => ({ ...e, t: e.t + BEAT }));
const ctlUp = renderTwice(bar, lifted, SR, { soloEvents: upEvents });
const ctlLate = renderTwice(bar, lifted, SR, { soloEvents: lateEvents });
const cUp = !verdict(measure(ctlUp.solo, R.all, upEvents), "control, solo a step higher (must fail)");
const cLate = !verdict(measure(ctlLate.solo, R.all, events), "control, solo a beat late (must fail)");
const sharpEvents = events.map((e) => ({ ...e, midi: e.midi + 0.3 }));
const ctlSharp = renderTwice(bar, lifted, SR, { soloEvents: sharpEvents });
const sharpTune = notes.map((e) => cents(ctlSharp.solo, e));
const cSharp = sharpTune.filter((c) => Math.abs(c) <= 10).length < notes.length;
console.log(`control, solo 30 cents sharp (must fail the tuning check): in tune within 10 cents ${sharpTune.filter((c) => Math.abs(c) <= 10).length}/${notes.length} (${sharpTune.map((c) => `${c >= 0 ? "+" : ""}${c}`).join(", ")} cents)`);

// Causality: the score one chapter earlier must agree note for note on every bar it has.
const Mp = await modelAt(bar.ch - 1);
let compared = 0, changed = 0;
for (const v of Mp.voices.values()) {
  const w = M.voices.get(v.id);
  for (const n of v.notes) {
    const m = w?.byBar.get(n.ch)?.find((x) => x.k === n.k && x.own === n.own);
    compared++;
    if (!m || m.midi !== n.midi || m.gain !== n.gain) changed++;
  }
}
console.log(`\nearlier notes unchanged by the new bar: ${compared - changed}/${compared} (views ${bar.ch - 1} and ${CH})`);

const ok = pass && wholeOk && composedOk && cUp && cLate && cSharp && changed === 0 && compared > 0;
console.log(`\nVERDICT: ${ok ? "PASS" : "FAIL"} (solo inside ensemble ${pass && wholeOk ? "yes" : "no"}, composed pitches heard and in tune ${composedOk ? "yes" : "no"}, all three controls failed as they must ${cUp && cLate && cSharp ? "yes" : "no"}, earlier notes unchanged ${changed === 0 ? "yes" : "no"})`);

if (args.includes("--wav")) {
  const all = new Float32Array(R.solo.length + R.all.length);
  all.set(R.solo, 0);
  all.set(R.all, R.solo.length);
  mkdirSync(join(here, "strips"), { recursive: true });
  const file = join(here, "strips", `twice-${CH}.wav`);
  writeFileSync(file, wav(all, SR));
  console.log(`wrote ${file}: ${(all.length / SR).toFixed(2)} s (solo ${R.lenSolo.toFixed(2)} s, then ensemble ${R.lenAll.toFixed(2)} s), ${SR} Hz mono 16-bit`);
}
if (args.includes("--every-voice")) {
  console.log("");
  let passed = 0, tried = 0;
  for (const v of bar.rank) {
    if (!bar.full.has(v)) continue;
    tried++;
    const Rv = renderTwice(bar, v, SR);
    const ev = barEvents(bar).get(v);
    const rv = measure(Rv.solo, Rv.all, ev);
    const p = verdict(rv, `  ${v.name}${v === lifted ? " (lifted on opening)" : ""}`);
    for (const r of rv.filter((x) => x.own)) console.log(`    beat ${r.beat} ${r.silent ? "silent" : `onset ${fmt(r.onsetS)} ms, lag ${fmt(r.lag, 2)} ms, solo pitch ${name(r.pitchS)} (composed ${name(r.want)}), rank in ensemble ${r.rankE}, loudest there ${name(r.topE)}, level ${r.level.toFixed(2)}`}`);
    const Wv = whole(Rv.solo, Rv.all);
    const w = Math.abs(Wv.lag) <= 0.05 && Math.abs(Wv.proj - 1) <= 0.05;
    console.log(`    whole pass ${Wv.lag.toFixed(2)} ms, gain ${Wv.proj.toFixed(3)}; ${p && w ? "pass" : "FAIL"}`);
    if (p && w) passed++;
  }
  console.log(`every voice with a full note in bar ${bar.ch}, lifted in turn: ${passed}/${tried} pass`);
}
process.exitCode = ok ? 0 : 1;
