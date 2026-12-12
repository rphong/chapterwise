// The music: a pitch for every note, composed a bar at a time from the view. Pure, no DOM; Node runs it too.
//
// Rules (the treatment's first version): each voice gets a short recurring interval pattern at its entrance and
// carries its last pitch forward; one pulse; small steps preferred; in each bar the sounding voices are spread
// over separate registers by rank, the lead in the middle; a lead with exactly three full notes tries a rising
// fourth and a falling step first; a phrase that runs out of notes stays unfinished. Every input is causal
// (this bar and the ones before it), so a later chapter never changes an earlier note.
import { hash } from "./model.js";

// A minor pentatonic: every pitch is a natural (A C D E G), so no accidentals are ever engraved.
const PC = [0, 3, 5, 7, 10];
export const midiOf = (d) => 21 + 12 * Math.floor(d / 5) + PC[((d % 5) + 5) % 5];
const mod5 = (d) => ((d % 5) + 5) % 5;

// Register centres by rank in a bar (MIDI): the lead in the middle, then an octave below and above, then
// further out, and only last the near ones. Nobody but the lead is ever given the lead's register.
export const BANDS = [69, 57, 81, 50, 88, 45, 76, 62];
const bandOf = (r) => (r === 0 ? BANDS[0] : BANDS[1 + ((r - 1) % (BANDS.length - 1))]);
const REACH = 9; // semitones a phrase may stray from its centre before an interval is turned over
// Interval patterns in scale steps, handed out in order of entrance. The signature below is not among them.
export const LIB = [[-1, -1, 2], [1, 1, -1], [-2, 1], [1, -2, 1], [3, -1, -1], [-1, 2, -2], [2, 1, -2], [-1, 1, -2]];
export const SIGNATURE = [2, -1]; // up a fourth, down a step

export function compose(model) {
  const st = new Map(); // voice id -> { pc, pat, last }
  for (const bar of model.bars) {
    const phrase = new Map();
    for (const b of bar.beats) if (b.subj) { if (!phrase.has(b.subj)) phrase.set(b.subj, []); phrase.get(b.subj).push(b); }
    bar.band = new Map();
    // The lead's full notes, once composed: no other part may double one of them (same pitch class, any octave)
    // while either note still rings, or the tune would fuse with its double and stop standing out.
    const leadNotes = [];
    const clash = (d, k) => leadNotes.some((x) => x.k >= k - 1 && x.k <= k + 3 && mod5(x.d) === mod5(d));
    bar.rank.forEach((v, r) => {
      let s = st.get(v.id);
      if (!s) { s = { pc: hash(v.id) % 5, pat: LIB[v.enter % LIB.length], last: null }; st.set(v.id, s); }
      const center = bandOf(r);
      bar.band.set(v, center);
      const full = phrase.get(v) ?? [];
      const sign = r === 0 && full.length === 3;
      const steps = sign ? SIGNATURE : s.pat;
      let pc = s.last == null ? s.pc : mod5(s.last);
      // From C the signature's leap would be a third: start one step away instead, whichever is nearer in pitch.
      if (sign && pc === 1) pc = 2;
      // The phrase relative to its first note, then the octave that puts its middle nearest the register centre.
      const rel = [0];
      for (let i = 1; i < full.length; i++) rel.push(rel[i - 1] + steps[(i - 1) % steps.length]);
      let best = null;
      for (let o = 0; o < 10; o++) {
        const d0 = pc + 5 * o;
        const mean = rel.reduce((a, x) => a + midiOf(d0 + x), 0) / rel.length;
        const cost = Math.abs(mean - center);
        if (!best || cost < best.cost) best = { d0, cost };
      }
      // Walk the phrase, turning over any interval that would carry it out of its register, and moving a note
      // one step (towards the register's centre first) where it would double the lead.
      const degs = [];
      const avoid = (d, k) => {
        if (r === 0 || !clash(d, k)) return d;
        const towards = midiOf(d) <= center ? [1, -1] : [-1, 1];
        for (const s of towards) if (!clash(d + s, k)) return d + s;
        return d;
      };
      for (let i = 0; i < full.length; i++) {
        let d = best.d0;
        if (i > 0) {
          const step = steps[(i - 1) % steps.length];
          d = degs[i - 1] + step;
          if (Math.abs(midiOf(d) - center) > REACH) d = degs[i - 1] - step;
        }
        degs.push(avoid(d, full[i].k));
      }
      if (r === 0) full.forEach((b, i) => leadNotes.push({ k: b.k, d: degs[i] }));
      const gain = 0.55 + 0.45 * Math.min(1, Math.log1p(bar.prior.get(v) ?? 0) / Math.log1p(150));
      // Full notes take the phrase in order; a cue sounds the voice's current pitch at its beat.
      const notes = v.byBar.get(bar.ch) ?? [];
      let cur = degs.length ? degs[0] : best.d0, fi = 0;
      for (const n of notes) {
        if (n.own) { cur = degs[fi++]; }
        n.deg = cur; n.midi = midiOf(cur); n.gain = gain; n.center = center; n.sign = sign && n.own;
      }
      if (full.length) s.last = degs[degs.length - 1];
    });
  }
  return model;
}

// Staff position of a natural MIDI note: 0 = bottom line; treble bottom line E4, bass bottom line G2.
const NAME = { 0: 0, 2: 1, 4: 2, 5: 3, 7: 4, 9: 5, 11: 6 };
export function staffPos(midi, clef) {
  const pc = midi % 12;
  const dn = (Math.floor(midi / 12) - 1) * 7 + (NAME[pc] ?? NAME[pc - 1]);
  return clef === "G" ? dn - 30 : dn - 18;
}
export const clefFor = (center) => (center >= 60 ? "G" : "F");
