// Playback: the buffers synth.js computed, played on one Web Audio clock. No oscillators, no files, no requests.
import { renderTwice } from "./synth.js";

let ac = null, master = null;
const live = new Set();

export const audioOn = () => Boolean(ac && ac.state === "running");

// Must be called from a touch or click; false if the browser has no Web Audio.
export function wake() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  if (!ac) {
    ac = new AC();
    master = ac.createGain();
    master.connect(ac.destination);
  }
  if (ac.state === "suspended") ac.resume();
  return true;
}

function play(samples, sr, at) {
  const b = ac.createBuffer(1, samples.length, sr);
  b.getChannelData(0).set(samples);
  const src = ac.createBufferSource();
  src.buffer = b;
  src.connect(master);
  src.start(at);
  live.add(src);
  src.onended = () => live.delete(src);
}

// Both passes of a bar for the lifted voice. Renders at the device's rate, schedules pass 1 then pass 2 on the
// same clock, and returns the timing for the page (clock in seconds; t0 = start of pass 1). Without sound the
// page still runs the same timeline on its own clock.
export function twice(bar, lifted, withSound) {
  const sound = withSound && wake() && ac;
  const sr = sound ? ac.sampleRate : 44100;
  const R = sound ? renderTwice(bar, lifted, sr) : null;
  const clock = () => (sound && ac.state === "running" ? ac.currentTime : performance.now() / 1000);
  const t0 = clock() + 0.1;
  if (R) {
    master.gain.cancelScheduledValues(0);
    master.gain.setValueAtTime(1, ac.currentTime);
    play(R.solo, sr, t0);
    play(R.all, sr, t0 + R.lenSolo);
  }
  return { clock, t0, R };
}

// Silence now, reverb tail included (the room is inside the buffers, so stopping them stops it).
export function hush() {
  for (const s of live) { try { s.stop(); } catch { /* already stopped */ } }
  live.clear();
}
