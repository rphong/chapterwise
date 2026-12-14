import { clamp, depth, seed, mix, ease } from "./memory.js";
import { project } from "./field.js";

// u: how far the reading line has gone from one passage's centre to the next. A passage keeps the
// chart while the line is on most of it; its lights, ties and names hand over in the middle 40% of
// the way, eased at both ends. The camera follows u itself, so the paper moves with every scroll.
export const handover = u => ease((u - .3) / .4);
// Within a hand-over the leaving passage's lights, ties and names fade out over the first half and the
// arriving passage's fade in over the second, so the chart never shows two casts at once. Lights in
// both passages stay lit and move between their two places.
export const leaving = t => 1 - ease(2 * t), arriving = t => ease(2 * t - 1);

// A framing depends on the passage and the viewport, never the last camera position.
export function framing(stop, world, camera, view) {
  const { w, h, phone } = view;
  if (!stop.ids.length) return { goal: camera.start, cast: new Map() };
  const leader = world.lights.get(stop.ids[0]).p;
  const angle = seed(stop.piece.from + stop.text) * 2 * Math.PI;
  const goal = {
    x: leader[0] * .18 - (phone ? .06 : .48) + Math.sin(angle) * .5,
    y: leader[1] * .16 + (phone ? .28 : 0) + Math.cos(angle) * .32, z: depth(stop.age) - 1.84,
  };
  const cast = new Map(), count = stop.ids.length;
  const spots = count === 1 ? [[.5,.5]] : count === 2 ? [[.29,.33],[.72,.66]]
    : count === 3 ? [[.3,.47],[.71,.17],[.75,.79]]
    : [[.44,.45],[.77,.18],[.79,.79],[.17,.77],[.18,.16],[.87,.48],[.48,.85]];
  const F = camera.f * h;
  stop.ids.forEach((id, i) => {
    const d = i === 0 ? 1.26 : 1.65 + i % 3 * .24;
    const [u, v] = spots[i] ?? [.5 + .44 * Math.sin(i), .5 + .35 * Math.cos(i)];
    const sx = phone ? u : .455 + u * .53;
    const y = Math.cos(angle) < 0 ? 1 - v : v;
    const sy = phone ? .109 + y * .31 : .086 + y * .851;
    cast.set(id, [goal.x + (sx - .5) * w * d / F, goal.y + (sy - .5) * h * d / F, goal.z + d]);
  });
  routeTies(stop, cast, { ...goal, f: camera.f }, view);
  return { goal, cast };
}

const rose = `<defs>
  <radialGradient id="shine">
    <stop stop-color="#fffbea"/><stop offset=".32" stop-color="#ffdf89" stop-opacity=".78"/>
    <stop offset=".66" stop-color="#faca67" stop-opacity=".26"/><stop offset="1" stop-color="#f5c873" stop-opacity="0"/>
  </radialGradient>
  <g id="sunburst">
    <circle r="105" fill="url(#shine)" opacity=".6" stroke="none"/>
    <g stroke="#955916" opacity=".65" stroke-width=".55">
      ${Array.from({ length: 96 }, (_, i) => {
        const distance = i % 4 === 0 ? 58 : 34 + 15 * seed(String(i));
        return `<path d="M0 -30V-${distance}" transform="rotate(${i * 3.75})"/>`;
      }).join("")}
    </g>
    <circle r="48" stroke-width=".45" stroke="#8b5118" stroke-dasharray="2 3" opacity=".62"/>
  </g>
  <g id="rays">
    <path d="M0 -41L3 -8L0 0L-3 -8Z" fill="currentColor"/>
    <path d="M0 -38L0 -3L-2 -8Z" fill="#fcf2cf" stroke="none"/>
    <path d="M0 -25L2 -6L0 0L-2 -6Z" transform="rotate(45)" fill="currentColor"/>
  </g>
  <g id="place">
    <path d="M0 -40L40 0 0 40 -40 0Z" fill="#ffefbd" stroke-width="2"/>
    <path d="M0 -34L34 0 0 34 -34 0Z" stroke-width="1"/>
  </g>
  <g id="event">
    <path d="M-15 -31H15L31 -15V15L15 31H-15L-31 15V-15Z" fill="#fff1c6" stroke-width="1.6"/>
    <path d="M-14 -28H14L28 -14V14L14 28H-14L-28 14V-14Z" stroke-width=".8"/>
  </g>
  <g id="rose">
    <circle r="71" fill="url(#shine)" stroke="none"/>
    <circle r="27" stroke-width=".8" stroke-dasharray=".8 3.44"/>
    <circle r="21" stroke-width=".7"/>
    <circle r="16" stroke-width=".65" fill="#faf1d9"/>
    <use href="#rays"/><use href="#rays" transform="rotate(90)"/>
    <use href="#rays" transform="rotate(180)"/><use href="#rays" transform="rotate(270)"/>
    <circle r="6" fill="#fff9d8" stroke-width="2"/>
    <circle r="2.6" fill="#ab6823" stroke="none"/>
  </g>
</defs>`;

// Quadratic Béziers in space. Sampling before projection gives a different
// apparent bend as the reader moves between the two endpoints.
function pathTo(A, B, bend, xy) {
  const dx = B[0] - A[0], dy = B[1] - A[1];
  let path = "";
  const points = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24, a = 4 * t * (1 - t);
    const point = xy([A[0] + t * dx - a * dy * bend, A[1] + t * dy + a * dx * bend,
      A[2] + t * (B[2] - A[2]) - a * .1]);
    points.push(point);
    if (point && point[2] > .2) path += (path ? "L" : "M") + point[0].toFixed(1) + " " + point[1].toFixed(1);
  }
  return { path, points };
}

// Do segments a-b and c-d cross?
function cut(a, b, c, d) {
  const den = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]);
  if (!den) return false;
  const u = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / den;
  const v = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / den;
  return u > 0 && u < 1 && v > 0 && v < 1;
}

// Pick the bend once, from the resting pose. When the reader pans the arc
// keeps its shape in space, even as the endpoints change apparent distance.
// A tie pays for leaving the chart, passing over another star, running beside
// or across another tie, and a little for the usual place of a name, which
// can move aside. Route every tie, then route each again against all the others.
function routeTies(stop, cast, goal, { w, h, phone }) {
  const xy = p => project(p, goal, w, h);
  const dots = stop.ids.map(id => xy(cast.get(id)));
  const options = stop.links.map(link => {
    const side = seed(link.fact.id) > .5 ? 1 : -1;
    return [.22, -.22, .12, -.12, .35, -.35, .05, .52, -.52].map(amount => {
      const bend = amount * side;
      const middle = pathTo(cast.get(link.from), cast.get(link.to), bend, xy).points.slice(3, -3).filter(Boolean);
      let own = Math.abs(.22 - Math.abs(bend)) * 8;
      for (const [x, y] of middle) {
        if (x < (phone ? 16 : .455 * w) || x > w - 16 || y < 68 || y > h * (phone ? .45 : .95)) own += 30;
        dots.forEach(([sx, sy], i) => {
          const dx = Math.abs(x - sx), dy = y - sy;
          const sign = i && sy < h * (phone ? .2 : .38) ? -1 : 1;
          const gap = i ? (phone ? 24 : 35) : (phone ? 50 : 72);
          const halfWidth = i ? (phone ? 88 : 124) : (phone ? 107 : 218);
          if (dx < halfWidth && dy * sign > gap && dy * sign < gap + (phone ? 65 : 84)) own += phone ? 3 : 1;
          if (dx * dx + dy * dy < gap * gap && ![link.from, link.to].includes(stop.ids[i])) own += 20;
        });
      }
      return { bend, middle, own };
    });
  });
  const against = (option, others) => {
    let cost = option.own;
    for (const other of others) {
      if (!other) continue;
      let crossed = false;
      for (let i = 1; i < option.middle.length; i++) {
        const [x, y] = option.middle[i];
        for (const [u, v] of other.middle) if ((x - u) ** 2 + (y - v) ** 2 < 400) cost += 2;
        if (!crossed) for (let j = 1; j < other.middle.length; j++) {
          if (cut(option.middle[i - 1], option.middle[i], other.middle[j - 1], other.middle[j])) { crossed = true; break; }
        }
      }
      if (crossed) cost += 60;
    }
    return cost;
  };
  const chosen = [];
  for (let round = 0; round < 2; round++) {
    options.forEach((list, k) => {
      const others = chosen.filter((_, j) => j !== k);
      chosen[k] = list.reduce((best, o) => {
        const cost = against(o, others);
        return !best || cost < best.cost ? { ...o, cost } : best;
      }, null);
    });
  }
  stop.links = stop.links.map((link, k) => ({ ...link, bend: chosen[k].bend }));
}

function drawCast(svg, stop, positions, cam, view) {
  if (!svg.firstChild) svg.innerHTML = rose;
  const layer = document.createElementNS(svg.namespaceURI, "g");
  svg.append(layer);
  layer.innerHTML = stop.links.map((l, i) => `<g class="thread">
    <path class="ground" pathLength="1"/><path class="line" pathLength="1"/>
    <path class="trace" pathLength="1"/>
    <path class="nib" d="M11 0L-7 -5L-3 0L-7 5Z"/>
    <path data-link="${i}" class="pick-line"/></g>`).join("") +
    stop.ids.map((id, i) => {
      const type = stop.types[i];
      const rim = type === "place" || type === "event" ? `<use href="#${type}"/>` : "";
      return `<g class="compass"><use class="burst" href="#sunburst"/>${rim}<use href="#rose"/></g>`;
    }).join("");
  const links = [...layer.querySelectorAll(".thread")], stars = [...layer.querySelectorAll(".compass")];
  const xy = p => project(p, cam, view.w, view.h);
  stars.forEach((el, i) => { el.dataset.id = stop.ids[i]; });
  // Returns the screen points of the drawn ties, so names can keep off them.
  function paint(weights, leads, progress, hot) {
    const drawn = [];
    stars.forEach((el, i) => {
      const id = stop.ids[i], q = xy(positions.get(id));
      const alpha = weights.get(id), lead = leads.get(id);
      el.style.opacity = Math.sqrt(alpha);
      el.firstElementChild.style.opacity = lead;
      el.classList.toggle("hot", id === hot);
      if (!alpha || !q) return;
      const s = (view.phone ? .68 : 1) * (.8 + .3 * lead) * clamp(1.5 / q[2], .55, 1.45);
      el.setAttribute("transform", `translate(${q[0]} ${q[1]}) scale(${s * (.64 + .36 * alpha)})`);
    });
    links.forEach((el, i) => {
      const { from, to, bend } = stop.links[i];
      const { path, points } = pathTo(positions.get(from), positions.get(to), bend, xy);
      const t = progress[i];
      el.style.opacity = clamp(t * 1.6);
      const [ground, line, trace, nib, pick] = el.children;
      for (const p of [ground, line, trace, pick]) p.setAttribute("d", path);
      pick.style.pointerEvents = t >= .5 ? "stroke" : "none";
      el.style.setProperty("--offset", 1 - t);
      trace.style.opacity = clamp((1 - t) * 5);
      if (t > .2) drawn.push(points.slice(2, -2).filter(p => p && p[2] > .3));
      const k = Math.round(14 * t);
      const q = points[k], r = points[k + 1];
      if (!q || !r || q[2] < .3 || !path) { nib.style.opacity = 0; return; }
      const heading = Math.atan2(r[1] - q[1], r[0] - q[0]) * 180 / Math.PI;
      nib.style.opacity = clamp(t * 4);
      nib.setAttribute("transform", `translate(${q[0]} ${q[1]}) rotate(${heading})`);
    });
    return drawn;
  }
  return { layer, paint };
}

// Keep a shared light on one continuous path. A name present at only one
// end holds its bearing and fades as the eye moves on.
export function transition(svg, a, b, positions, cam, view, sky) {
  const ids = [...new Set([...a.ids, ...b.ids])];
  const links = [...new Set([...a.links, ...b.links])];
  const types = ids.map(id => sky.byId.get(id).e.type);
  const reduced = cam.reduced;
  const draw = drawCast(svg, { ids, links, types }, positions, cam, view);
  const fixed = reduced && a !== b ? drawCast(svg, { ids, links, types }, positions, cam, view) : null;
  const weights = new Map(), leads = new Map();

  // Two different lights may own the same spot in adjacent framings.
  // Open a gap between them in screen space during the handover.
  function separate(t) {
    if (t === 0 || t === 1 || cam.reduced) return;
    const { w, h, phone } = view, F = cam.f * h;
    const dots = ids.map(id => project(positions.get(id), cam, w, h));
    const distance = Math.min(w * (phone ? .33 : .155), h * (phone ? .15 : .25));
    for (let pass = 0; pass < 3; pass++) {
      dots.forEach((p, i) => {
        for (let j = 0; j < i; j++) {
          const q = dots[j], dx = q[0] - p[0], dy = q[1] - p[1];
          const d = Math.hypot(dx, dy);
          if (d >= distance) continue;
          const push = (distance - d) * .55 * Math.sin(Math.PI * t);
          const x = push * (d ? dx / d : .94), y = push * (d ? dy / d : .34);
          p[0] -= x; p[1] -= y; q[0] += x; q[1] += y;
        }
      });
      for (const q of dots) {
        q[0] = clamp(q[0], w * (phone ? .13 : .52), w * (phone ? .87 : .935));
        q[1] = clamp(q[1], h * (phone ? .142 : .16), h * (phone ? .414 : .87));
      }
    }
    dots.forEach(([x, y, d], i) => {
      const p = positions.get(ids[i]);
      p[0] = cam.x + (x - .5 * w) * d / F;
      p[1] = cam.y + (y - .5 * h) * d / F;
    });
  }
  // settle: at rest inside a hand-over, how far the chart has gone on to the nearer passage (toward: 0 or 1).
  function show(u, hot, settle = 0, toward = 0) {
    const raw = handover(u), t = mix(raw, toward, settle), fade = [leaving(t), arriving(t)];
    const goal = reduced ? cam.start : {
      x: mix(a.goal.x, b.goal.x, u), y: mix(a.goal.y, b.goal.y, u), z: mix(a.goal.z, b.goal.z, u),
    };
    cam.set(goal);
    const primary = t < .5 ? a : b;
    const place = (id, fraction) => {
      const left = a.cast.get(id), right = b.cast.get(id);
      const p = positions.get(id);
      for (const [k, axis] of ["x", "y", "z"].entries()) {
        const u = left && left[k] - a.goal[axis], v = right && right[k] - b.goal[axis];
        p[k] = goal[axis] + mix(u ?? v, v ?? u, fraction);
      }
      leads.set(id, mix(Number(a.ids[0] === id), Number(b.ids[0] === id), fraction));
    };
    for (const id of ids) {
      const left = a.cast.has(id), right = b.cast.has(id);
      place(id, t);
      weights.set(id, hot === id || left && right ? 1 : right ? fade[1] : fade[0]);
    }
    let lines = [];
    if (fixed) {
      // Two drawings, each with fixed geometry. Fade the whole drawing,
      // including its complete ties. Keep hit targets on the nearer one.
      for (const [part, fraction, layer] of [[a, 0, draw], [b, 1, fixed]]) {
        const visible = new Map();
        for (const id of ids) {
          place(id, fraction);
          visible.set(id, Number(part.cast.has(id)));
        }
        const drawn = layer.paint(visible, leads, links.map(l => Number(part.links.includes(l))), hot);
        const opacity = fade[fraction];
        layer.layer.style.opacity = opacity;
        if (opacity > .35) lines.push(...drawn);
      }
      for (const id of ids) place(id, Number(primary === b));
    } else {
      separate(t);
      const progress = links.map(l => a.links.includes(l) ? (a === b ? 1 : fade[0]) : fade[1]);
      lines = draw.paint(weights, leads, progress, hot);
    }
    return { ids, links, weights, roles: primary.roles, lead: primary.ids[0], lines, t, raw, fade };
  }
  return { a, b, ids, show, reduced, remove() { draw.layer.remove(); fixed?.layer.remove(); } };
}

// A linked name further down the page can be outside the current field.
export function highlight(svg, id, stop, positions, cam, view) {
  const { w, h, phone } = view;
  const group = document.createElementNS(svg.namespaceURI, "g");
  group.classList.add("spotlight");
  group.dataset.id = id;
  let q = project(positions.get(id), cam, w, h);
  if (!stop.weights.has(id)) {
    const points = stop.ids.map(key => project(positions.get(key), cam, w, h));
    const room = ([x, y]) => Math.min(...points.map(([u, v]) => Math.hypot(u - x, v - y)));
    const options = phone ? [[.5,.18],[.27,.19],[.73,.19],[.28,.38],[.72,.38]]
      : [[.7,.4],[.61,.28],[.84,.32],[.85,.65],[.6,.71]];
    const [x, y] = options.map(([x, y]) => [x*w, y*h]).sort((a,b) => room(b) - room(a))[0];
    const p = positions.get(id), scale = cam.perPixel(1.5);
    p[0] = cam.x + (x - w / 2) * scale;
    p[1] = cam.y + (y - h / 2) * scale;
    p[2] = cam.z + 1.5;
    q = [x, y];

  }
  group.innerHTML = '<use href="#rose"/>' + '<circle r="54" stroke-width="2"/><circle r="58" stroke-dasharray="1 4"/>';
  group.setAttribute("transform", `translate(${q[0]} ${q[1]}) scale(${phone ? .67 : 1})`);
  svg.append(group);
  return group;
}
