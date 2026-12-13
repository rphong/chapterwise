import { date, clamp, mix, ease } from "./memory.js";
import { storyboard } from "./story.js";
import { framing, drawCast } from "./chart.js";

const $ = id => document.getElementById(id);
const main = document.querySelector("main");
const icons = {
  playing: '<path d="M7 5h3v14H7zm7 0h3v14h-3z"/>',
  paused: '<path d="M6 3l14 9-14 9z"/>',
  ended: '<path fill="none" d="M4 11a8 8 0 1 1 2 6M4 4v7h7" stroke-width="2"/>',
};

export function makeFlight({ cam, scene, refresh, preview }) {
  let active = null, ticket = 0;
  const ranges = $("ranges"), from = $("from"), to = $("to");
  const coverage = () => scene().book.recap.filter(n => n <= scene().sky.view.pos);
  function open() {
    const available = coverage();
    const last = scene().sky.view.pos, first = available[0];
    preview(null);
    from.min = to.min = first;
    from.max = to.max = last;
    from.value = Math.max(first, last - 49);
    to.value = last;
    $("range-error").textContent = "";
    for (const button of document.querySelectorAll("[data-back]")) {
      const n = Math.max(1, last - Number(button.dataset.back) + 1);
      const start = available.find(c => c >= n);
      button.querySelector("i").textContent = start ? start + "–" + available.at(-1) : "Unavailable";
      button.disabled = !start;
    }
    ranges.showModal();
  }

  function status(state) {
    main.dataset.tour = state;
    const label = { playing: "Pause", paused: "Resume", ended: "Replay" }[state];
    $("play").innerHTML = `<svg viewBox="0 0 24 24">${icons[state]}</svg>${label}`;
    $("play").setAttribute("aria-label", label);
    $("overline").textContent = state === "ended" ? "Caught up" : "Previously On";
  }

  function restore() {
    if (!active) return;
    const { positions, world } = scene();
    for (const id of active.moved) {
      const home = world.lights.get(id).p;
      for (let k = 0; k < 3; k++) positions.get(id)[k] = home[k];
    }
    active.moved.clear();
  }

  function exit(returnHome = true) {
    ticket++;
    if (!active) return;
    preview(null);
    restore();
    const origin = active.origin;
    active = null;
    delete main.dataset.tour;
    $("flight").hidden = true;
    for (const id of ["paths", "passage", "window", "count", "marks"]) $(id).replaceChildren();
    $("veil").style.opacity = 0;
    cam.stop();
    if (returnHome) cam.flyTo(origin);
    refresh();
  }

  function showText() {
    const { stop, i, stops } = active;
    $("window").textContent = date(stop.piece.from, stop.piece.to);
    $("passage").textContent = stop.text;
    $("passage").scrollTop = 0;
    $("count").textContent = (i + 1) + " / " + stops.length;
    $("previous").disabled = i === 0;
    $("next").disabled = i === stops.length - 1;
    $("seek").max = stops.length;
    $("seek").value = i + 1;
    $("seek").setAttribute("aria-valuetext", $("count").textContent + ", " + $("window").textContent);
    $("seek").style.setProperty("--through", (i / Math.max(1, stops.length - 1) * 100) + "%");
  }

  function move(t) {
    const { positions } = scene();
    for (const [id, a, b] of active.travel) {
      const p = positions.get(id);
      for (let k = 0; k < 3; k++) p[k] = mix(a[k], b[k], t);
    }
  }
  function visit(index, { still = false, state = "playing", resume = false } = {}) {
    preview(null);
    const { world, view, positions, sky } = scene();
    const a = active, original = a.stops[index];
    if (!original) return;
    let ids = view.phone ? original.ids.slice(0, 3) : original.ids;
    if (view.phone && original.ids.length > 3) {
      ids = ids.filter(id => original.links.some(l =>
        (l.from === id && ids.includes(l.to)) || (l.to === id && ids.includes(l.from))));
    }
    const stop = { ...original, ids, links: original.links.filter(l => ids.includes(l.from) && ids.includes(l.to)) };
    stop.types = ids.map(id => sky.byId.get(id).e.type);
    stop.age = sky.ages.get(stop.chapter);
    const { goal, cast } = framing(stop, world, cam, view);
    const moved = new Set([...a.moved, ...cast.keys()]);
    const travel = [...moved].map(id => [id, positions.get(id).slice(), cast.get(id) ?? world.lights.get(id).p]);
    const time = still ? 0 : cam.reduced ? .38 : resume ? .92 : 1.6;
    a.outgoing?.layer.remove();
    const outgoing = !still && !resume && !cam.reduced && a.arrived ? a.draw : null;
    if (!outgoing) a.draw?.layer.remove();
    Object.assign(a, { i: index, stop, travel, moved, time, still, elapsed: 0, painted: false, arrived: false,
      outgoing, returning: resume && a.arrived,
      dwell: resume ? a.dwell : 0, duration: 1.8 + stop.text.split(/\s+/).length * .32,
      draw: drawCast($("paths"), stop, positions, cam, view), goal });
    if (still) cam.set(goal);
    else if (!cam.reduced) {
      const start = cam.pose();
      const arc = .38 + Math.min(.55, Math.hypot(goal.x - start.x, goal.y - start.y) * .36);
      cam.fly(u => {
        const t = ease(u), bow = Math.sin(t * Math.PI);
        return { x: mix(start.x, goal.x, t) + bow * (index % 2 ? -.19 : .19),
          y: mix(start.y, goal.y, t) - bow * .12, z: mix(start.z, goal.z, t) - bow * arc };
      }, time);
    } else cam.stop();
    status(state);
    showText();
    refresh();
    paint(0);
  }

  function paint(dt) {
    const a = active;
    if (!a) return;
    const playing = main.dataset.tour === "playing" && !a.still;
    if (playing) a.elapsed += dt;
    const u = a.time ? clamp(a.elapsed / a.time) : 1;
    const fade = cam.reduced && u < 1;
    $("veil").style.opacity = fade ? 1 - Math.abs(2 * u - 1) : 0;
    if (cam.reduced && u >= .5 && !a.painted) { cam.set(a.goal); a.painted = true; }
    const rise = cam.reduced ? Number(u >= .5) : ease((u - .12) / .88);
    if (a.outgoing) {
      const fall = 1 - ease(u / .38);
      if (fall > 0) {
        a.outgoing.layer.style.opacity = fall;
        a.outgoing.paint(fall, fall, true);
      } else {
        a.outgoing.layer.remove();
        a.outgoing = null;
      }
    }
    if (!a.arrived || u < 1) {
      move(rise);
      if (u === 1) a.moved = new Set(a.stop.ids);
    }
    a.arrived = u === 1;
    const ties = a.still ? a.stagedTies : cam.reduced ? rise : ease((a.elapsed - a.time + .12) / 1.28);
    a.draw.paint(a.returning ? 1 : rise, a.returning ? 1 : ties);
    $("labels").style.opacity = a.returning ? 1 : ease((rise - .65) / .35);
    $("passage").style.opacity = a.returning ? 1 : cam.reduced ? ease(u) : ease((u - .12) / .58);
    if (playing && u === 1 && !scene().previewId) {
      a.dwell += dt;
      if (a.dwell >= a.duration) {
        if (a.i + 1 < a.stops.length) visit(a.i + 1);
        else status("ended");
      }
    }
  }

  // Stop at the exact camera pose. Finish lifting the current cast to its
  // world coordinates so inspection is possible even during the first flight.
  function grab() {
    if (!active || main.dataset.tour !== "playing") return;
    const a = active;
    a.elapsed = a.time + 1.3;
    a.still = false;
    a.painted = true;
    cam.stop();
    status("paused");
    paint(0);
  }
  function toggle() {
    if (!active) return;
    if (main.dataset.tour === "playing") grab();
    else if (main.dataset.tour === "ended") visit(0);
    else {
      const goal = active.goal;
      if (Math.hypot(cam.x - goal.x, cam.y - goal.y, cam.z - goal.z) < .001) {
        cam.stop();
        preview(null);
        status("playing");
      } else visit(active.i, { resume: true });
    }
  }
  function jump(i) {
    if (active && active.stops[i]) visit(i);
  }

  async function start(lo, hi, frame = 0) {
    const { wiki, sky, view } = scene();
    if (!Number.isInteger(lo) || !Number.isInteger(hi) || lo > hi || hi > sky.view.pos || lo < 1) {
      $("range-error").textContent = "Check the chapter range.";
      return;
    }
    const request = ++ticket;
    $("range-error").textContent = "Loading…";
    try {
      const pieces = await wiki.recap(hi, lo);
      if (request !== ticket || scene().sky !== sky) return;
      const stops = storyboard(pieces, sky.view);
      if (!stops.length) { $("range-error").textContent = "No recap in this range."; return; }
      if (ranges.open) ranges.close();
      cam.held.clear();
      active = { stops, moved: new Set(), origin: cam.pose(), stagedTies: frame === 2 ? 0 : 1 };
      const boundaries = stops.flatMap(({ piece }, i) => {
        if (i && piece === stops[i - 1].piece) return [];
        const tick = document.createElement("i");
        tick.className = piece.kind;
        tick.style.left = (i / Math.max(1, stops.length - 1) * 100) + "%";
        return tick;
      });
      $("marks").replaceChildren(...boundaries);
      $("flight").hidden = false;
      const block = Math.max(0, stops.findIndex(s => s.piece.kind === "block"));
      const linked = stops.findIndex((s, i) => i > block && s.links.length >= 2);
      const mid = linked < 0 ? block : linked;
      const at = frame === 5 ? stops.length - 1 : frame === 4 ? Math.min(mid + 1, stops.length - 1)
        : frame === 3 ? mid : frame === 2 ? block : 0;
      visit(at, { still: !!frame, state: frame === 5 ? "ended" : "playing" });
      if (frame === 4) {
        grab();
        cam.pan(-view.w * .068, view.h * .055, 1.45, performance.now());
        cam.release(performance.now());
        const id = active.stop.ids[0];
        preview(id, view.phone ? "touch" : "mouse");
      }
    } catch (error) {
      if (request !== ticket) return;
      if (!ranges.open) throw error;
      $("range-error").textContent = "Recap unavailable.";
    }
  }

  function bind() {
    $("begin").onclick = open;
    $("cancel-range").onclick = () => ranges.close();
    ranges.onclose = () => { ticket++; };
    $("span").onsubmit = e => { e.preventDefault(); start(from.valueAsNumber, to.valueAsNumber); };
    for (const b of document.querySelectorAll("[data-back]")) b.onclick = () => {
      const last = scene().sky.view.pos;
      start(Math.max(1, last - Number(b.dataset.back) + 1), last);
    };
    $("leave").onclick = () => exit();
    $("previous").onclick = () => jump(active.i - 1);
    $("next").onclick = () => jump(active.i + 1);
    $("play").onclick = toggle;
    $("seek").oninput = e => jump(e.target.valueAsNumber - 1);
  }

  return { bind, paint, start, toggle, grab, exit, get stop() { return active?.stop; },
    resetRange() {
      for (const el of [from, to]) el.min = el.max = el.value = "";
      for (const el of document.querySelectorAll("[data-back] i")) el.replaceChildren();
      $("seek").max = $("seek").value = 1;
      $("seek").removeAttribute("aria-valuetext");
      $("range-error").replaceChildren();
      $("overline").replaceChildren();
    },
    resize() {
      if (active) visit(active.i, { still: main.dataset.tour !== "playing" || active.still,
        state: main.dataset.tour, resume: true });
    } };
}
