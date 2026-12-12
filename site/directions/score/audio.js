// The orchestra: every line its own synthesised instrument (Web Audio only: no files, no requests).
// Kind of thing gives the timbre, the model's pitch gives the note, the dynamic gives the loudness,
// the staff's place in the score gives its place in the stereo field.
import { SCALE, SHIFT, GAIN } from "./model.js";

let ac = null, bus = null;
const live = new Set();

export function audioReady() { return ac && ac.state === "running"; }

// Must be called from a touch or click; returns false if the browser has no Web Audio.
export function wake() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  if (!ac) {
    ac = new AC();
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 3;
    const master = ac.createGain(); master.gain.value = 0.9;
    // a short generated room: decaying noise, 1.8 s, mono
    const len = Math.floor(ac.sampleRate * 1.8);
    const ir = ac.createBuffer(1, len, ac.sampleRate);
    const d = ir.getChannelData(0);
    let seed = 12345;
    for (let i = 0; i < len; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; d[i] = ((seed / 0x7fffffff) * 2 - 1) * Math.pow(1 - i / len, 3); }
    const verb = ac.createConvolver(); verb.buffer = ir;
    const wet = ac.createGain(); wet.gain.value = 0.22;
    bus = ac.createGain();
    bus.connect(master); bus.connect(verb); verb.connect(wet); wet.connect(master);
    master.connect(comp); comp.connect(ac.destination);
  }
  if (ac.state === "suspended") ac.resume();
  return true;
}
export const now = () => (ac ? ac.currentTime : performance.now() / 1000);

const hz = (m) => 440 * 2 ** ((m - 69) / 12);
function env(g, t, a, peak, dec) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
}
function osc(type, f, t, end, dest, detune = 0) {
  const o = ac.createOscillator();
  o.type = type; o.frequency.value = f; o.detune.value = detune;
  o.connect(dest); o.start(t); o.stop(end);
  live.add(o); o.onended = () => live.delete(o);
  return o;
}

// One note: v (voice), pitch degree, own fact or a mention, start time, pan -1..1.
export function note(v, deg, own, t, pan = 0) {
  if (!ac || ac.state !== "running") return;
  const amp = GAIN[v.dyn] * (own ? 0.2 : 0.08);
  const midi = v.clef === "X" ? 0 : SCALE[v.clef].midi[deg] + SHIFT[v.kind];
  const f = hz(midi);
  const p = ac.createStereoPanner ? ac.createStereoPanner() : null;
  if (p) { p.pan.value = Math.max(-0.9, Math.min(0.9, pan)); p.connect(bus); }
  const out = p ?? bus;
  const g = ac.createGain(); g.connect(out);
  const len = own ? 1 : 0.35;
  switch (v.kind) {
    case "character": { // bowed: two detuned triangles, soft attack
      const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 2600; lp.connect(g);
      env(g, t, own ? 0.05 : 0.01, amp, len * 1.1);
      osc("triangle", f, t, t + len * 1.3 + 0.1, lp, -6); osc("triangle", f, t, t + len * 1.3 + 0.1, lp, 6);
      break;
    }
    case "group": { // brass: filtered saw with a filter swell
      const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.Q.value = 2; lp.connect(g);
      lp.frequency.setValueAtTime(300, t); lp.frequency.exponentialRampToValueAtTime(1600, t + 0.08); lp.frequency.exponentialRampToValueAtTime(500, t + len);
      env(g, t, 0.04, amp * 0.8, len);
      osc("sawtooth", f, t, t + len + 0.1, lp);
      break;
    }
    case "place": { // organ flute: fundamental and octave, slow attack
      env(g, t, 0.09, amp, len * 1.4);
      osc("sine", f, t, t + len * 1.6 + 0.1, g); const g2 = ac.createGain(); g2.gain.value = 0.3; g2.connect(g); osc("sine", f * 2, t, t + len * 1.6 + 0.1, g2);
      break;
    }
    case "item": { // bell: inharmonic partial, long ring
      env(g, t, 0.003, amp * 0.9, 1.6);
      osc("sine", f * 2, t, t + 1.8, g); const g2 = ac.createGain(); g2.gain.value = 0.35; g2.connect(g); osc("sine", f * 5.52, t, t + 1.8, g2);
      break;
    }
    case "concept": { // reed: soft square through a low filter
      const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 1100; lp.connect(g);
      env(g, t, 0.04, amp * 0.7, len);
      osc("square", f, t, t + len + 0.1, lp);
      break;
    }
    default: { // event: a drum, a pitched thump and a short noise
      env(g, t, 0.002, amp * 1.4, 0.3);
      const o = osc("sine", 110, t, t + 0.4, g); o.frequency.exponentialRampToValueAtTime(48, t + 0.3);
    }
  }
}

// The held chord on the final barline: every voice of the last beat, low and long.
export function cadence(vs, t) {
  if (!ac || ac.state !== "running") return;
  vs.slice(0, 6).forEach((v, i) => {
    if (v.clef === "X") return;
    const g = ac.createGain(); g.connect(bus);
    env(g, t, 0.3, GAIN[v.dyn] * 0.08, 3.2);
    osc("triangle", hz(SCALE[v.clef].midi[v.home] + SHIFT[v.kind]), t, t + 3.6, g, (i - 2) * 3);
  });
}

export function hush() {
  for (const o of live) { try { o.stop(); } catch { /* already stopped */ } }
  live.clear();
}
