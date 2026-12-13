import { clamp, depth, seed } from "./memory.js";
import { project } from "./field.js";

// The chart stays in world coordinates. A handful of lights leave their resting
// positions during a passage. Dragging moves the eye, including relative to these lights.
export function framing(stop, world, camera, view) {
  const { w, h, phone } = view;
  const leader = world.lights.get(stop.ids[0]).p;
  const angle = seed(stop.piece.from + stop.text) * 2 * Math.PI;
  const z = depth(Math.max(0, stop.age)) - 1.84;
  const { bx, by } = camera.limits();
  const goal = {
    x: clamp(leader[0] * .25 - (phone ? .12 : .56) + Math.sin(angle) * .76, -bx * .85, bx * .85),
    y: clamp(leader[1] * .2 + (phone ? .22 : 0) + Math.cos(angle) * .42, -by * .85, by * .85), z,
  };
  const cast = new Map();
  const sign = Math.cos(angle) > 0 ? 1 : -1;
  const spots = phone
    ? [[.37, .295], [.67, .18], [.69, .467]]
    : [[.61, .47], [.81, .245], [.815, .735], [.48, .715]];
  if (stop.ids.length === 2) {
    spots[0] = phone ? [.34, .23] : [.53, .38];
    spots[1] = phone ? [.65, .47] : [.79, .61];
  }
  if (stop.ids.length === 1) spots[0] = phone ? [.5,.32] : [.65,.5];
  if (stop.ids.length === 4) {
    // The upper and lower right positions are neighbours. Avoid drawing a
    // diagonal through the lead star if swapping the lower two will do.
    const joined = (a, b) => stop.links.some(({ from, to }) =>
      (from === stop.ids[a] && to === stop.ids[b]) || (to === stop.ids[a] && from === stop.ids[b]));
    if (joined(1, 3) && !joined(1, 2)) [spots[2], spots[3]] = [spots[3], spots[2]];
  }
  const F = camera.f * h;
  stop.ids.forEach((id, i) => {
    const d = [1.12, 1.88, 1.47, 2.35][i];
    const [x, y] = spots[i];
    const sx = phone && sign < 0 ? 1 - x : x;
    const sy = !phone && sign < 0 ? 1 - y : y;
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

// Pick the bend once, from the resting pose. When the reader pans the arc
// keeps its shape in space, even as the endpoints change apparent distance.
function routeTies(stop, cast, goal, { w, h, phone }) {
  const xy = p => project(p, goal, w, h);
  const dots = stop.ids.map(id => xy(cast.get(id)));
  const used = [];
  stop.links = stop.links.map(link => {
    let best, cost = Infinity;
    const side = seed(link.fact.id) > .5 ? 1 : -1;
    for (const amount of [.22, -.22, .12, -.12, .35, -.35, .05, .52, -.52]) {
      const bend = amount * side;
      const { points } = pathTo(cast.get(link.from), cast.get(link.to), bend, xy);
      const middle = points.slice(3, -3);
      let penalty = Math.abs(.22 - Math.abs(bend)) * 8;
      for (const [x, y] of middle) {
        if (x < (phone ? 16 : .38 * w) || x > w - 16 || y < 68 || y > h * (phone ? .57 : .95)) penalty += 30;
        dots.forEach(([sx, sy], i) => {
          const dx = Math.abs(x - sx), dy = y - sy;
          const sign = i && sy < h * (phone ? .2 : .38) ? -1 : 1;
          const gap = i ? (phone ? 24 : 35) : (phone ? 50 : 72);
          const halfWidth = i ? (phone ? 88 : 124) : (phone ? 107 : 218);
          if (dx < halfWidth && dy * sign > gap && dy * sign < gap + (phone ? 65 : 84)) penalty += 5;
          if (dx * dx + dy * dy < gap * gap && ![link.from, link.to].includes(stop.ids[i])) penalty += 20;
        });
        for (const [u, v] of used) if ((x-u)**2 + (y-v)**2 < 400) penalty += 2;
      }
      if (penalty < cost) { best = { bend, middle }; cost = penalty; }
    }
    used.push(...best.middle);
    return { ...link, bend: best.bend };
  });
}

export function drawCast(svg, stop, positions, cam, view) {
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
      return `<g class="compass">${i ? "" : '<use href="#sunburst"/>'}${rim}<use href="#rose"/></g>`;
    }).join("");
  const links = [...layer.querySelectorAll(".thread")], stars = [...layer.querySelectorAll(".compass")];
  const xy = p => project(p, cam, view.w, view.h);
  let last = "";
  function paint(rise, progress, leaving = false) {
    const key = [rise, progress, cam.x, cam.y, cam.z, leaving].join();
    if (key === last) return;
    last = key;
    stars.forEach((el, i) => {
      const q = xy(positions.get(stop.ids[i]));
      const alpha = q ? rise * clamp((q[2] - .25) * 3) : 0;
      el.style.opacity = alpha;
      if (!alpha) return;
      const s = (view.phone ? .69 : 1) * (i === 0 ? 1.18 : .83) * clamp(1.5 / q[2], .55, 1.45);
      el.setAttribute("transform", `translate(${q[0]} ${q[1]}) scale(${s * (.45 + .55 * rise)})`);
    });
    links.forEach((el, i) => {
      const { from, to, bend } = stop.links[i];
      const { path, points } = pathTo(positions.get(from), positions.get(to), bend, xy);
      const t = clamp(progress * 1.4 - i * .12);
      el.style.opacity = t > 0 ? 1 : 0;
      const [ground, line, trace, nib, pick] = el.children;
      for (const p of [ground, line, trace, pick]) p.setAttribute("d", path);
      pick.style.pointerEvents = t === 1 && !leaving ? "stroke" : "none";
      el.style.setProperty("--offset", 1 - t);
      trace.style.opacity = clamp((1 - t) * 5);
      const k = Math.round(14 * t);
      const q = points[k], r = points[k + 1];
      if (!q || !r || q[2] < .3 || !path) { nib.style.opacity = 0; return; }
      const heading = Math.atan2(r[1] - q[1], r[0] - q[0]) * 180 / Math.PI;
      nib.style.opacity = clamp(t * 4);
      nib.setAttribute("transform", `translate(${q[0]} ${q[1]}) rotate(${heading})`);
    });
  }
  return { layer, paint };
}
