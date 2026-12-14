import { catchUp } from "../../core/wiki.js";

const plans = new WeakMap();

// The manifest lists file endings. The publisher includes a note at each
// start, but only the file tells us which longer pieces end there too.
export function planRange(manifest, lo, hi) {
  if (!Number.isInteger(lo) || !Number.isInteger(hi) || lo < 1 || hi < lo) throw RangeError("Invalid range");
  const ends = new Set(manifest.recap?.filter(n => Number.isInteger(n) && lo <= n &&
    n <= hi && n <= manifest.extracted_through));
  const slots = [];
  for (let from = lo; from <= hi;) {
    let to = from, kind = "note";
    if (!ends.has(from)) {
      while (to < hi && !ends.has(to + 1)) to++;
      // A rollup can extend beyond the last published note into a hole.
      kind = from === lo || to === hi ? "gap" : "candidate";
    } else if (ends.has(from + 49) && (from % 50 === 1 || (from % 10 === 1 && hi - from < 59))) {
      to += 49;
      kind = "rollup";
    } else if (from % 10 === 1 && ends.has(from + 9)) {
      to += 9;
      kind = "block";
    }
    const slot = { from, to, kind };
    const previous = slots.at(-1);
    plans.set(slot, { ends, lo, hi, previous: previous?.kind === "gap" ? null : previous });
    slots.push(slot);
    from = to + 1;
  }
  return slots;
}

// A piece can cross an estimated boundary. Give it to the slot where it
// starts and carry the next unread chapter forward, even on a jump.
async function fill(wiki, slot, signal) {
  const { ends, lo, hi, previous } = plans.get(slot);
  const read = to => {
    signal?.throwIfAborted();
    return wiki.recap(hi, lo, to);
  };
  const estimate = ends.has(slot.to) ? await read(slot.to) : [];
  let next = slot.from;
  if (previous) {
    // On a jump into the final notes, the remaining files alone can rule
    // out an earlier piece extending into this slot.
    let check = true;
    if (slot.kind === "note" && hi - next < 9 && !plans.get(previous).pending) {
      const tail = await Promise.all([...ends].filter(n => n > next).map(read));
      check = [estimate, ...tail].some(file => file.some(p => p.from < next));
    }
    if (check) next = (await resolve(wiki, previous, signal)).next;
  }
  signal?.throwIfAborted();
  const pieces = [];
  while (next <= slot.to) {
    const options = [];
    if (ends.has(next)) {
      // Try the nearest files first when the reader cuts into a block.
      // At an overview a match saves all the shorter requests.
      const partial = slot.kind === "note";
      for (const width of partial ? [1, 10, 50] : [50, 10, 1]) {
        const end = next + width - 1;
        if (!ends.has(end)) continue;
        const file = end === slot.to ? estimate : await read(end);
        options.push(...file.filter(p => p.from === next));
        if (!partial && options.length) break;
      }
    }
    const [pick] = catchUp(options);
    if (pick) {
      pieces.push(pick);
      next = pick.to + 1;
    } else {
      if (pieces.at(-1)?.kind === "gap") pieces.at(-1).to = next;
      else pieces.push({ from: next, to: next, kind: "gap" });
      next++;
    }
  }
  return { pieces, next };
}

function resolve(wiki, slot, signal) {
  const plan = plans.get(slot);
  return plan.pending ??= fill(wiki, slot, signal);
}

export async function loadStretch(wiki, slot, signal) {
  return (await resolve(wiki, slot, signal)).pieces;
}
