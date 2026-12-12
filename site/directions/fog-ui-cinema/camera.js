import { clamp, mix, ease } from "./memory.js";
import { spread, NEAR } from "./field.js";

// The only thing that moves. Free physics (momentum with damping, rubber-band edges), scripted flights
// (an eased arc that rises out of the fog as it crosses), and a critically damped spring for framing a
// search as it is typed. Units are world units; time is seconds.
const TAU = 0.32;          // momentum decay
const BAND = 0.38;         // how much of a drag past the edge is followed
const K = 38;              // rubber-band spring

export function makeCamera() {
  const c = {
    x: 0, y: 0, z: 0, f: 1,
    vx: 0, vy: 0, vz: 0,
    start: { x: 0, y: 0, z: 0 },
    mode: "free", flight: null, spring: null,
    held: new Set(), w: 1, h: 1, umax: 1, vmax: 0.7, zmax: NEAR + 1, zmin: -0.35,
    samples: [], grabbing: false, reduced: false,
  };
  const limitsAt = (z) => {
    const s = spread(Math.max(NEAR, z + 2));
    return { bx: Math.max(0.25, c.umax * s * 0.95), by: Math.max(0.2, c.vmax * s * 0.95) };
  };
  c.limits = () => ({ ...limitsAt(c.z), zmin: c.zmin, zmax: Math.max(c.start.z + 0.4, c.zmax - 0.62) });
  c.setWorld = (bounds, w, h, phone) => {
    c.w = w; c.h = h;
    c.f = phone ? 0.84 : 1.0;
    c.umax = bounds.umax ?? 1; c.vmax = bounds.vmax ?? 0.7; c.zmax = bounds.zmax;
    c.start = { x: 0, y: phone ? 0.04 : 0.02, z: phone ? -0.1 : 0 };
  };
  c.pose = () => ({ x: c.x, y: c.y, z: c.z });
  c.set = (p) => { c.x = p.x; c.y = p.y; c.z = p.z; c.vx = c.vy = c.vz = 0; c.mode = "free"; c.flight = c.spring = null; };
  c.atStart = () => Math.hypot(c.x - c.start.x, c.y - c.start.y, c.z - c.start.z) < 0.04;
  c.stop = () => { c.vx = c.vy = c.vz = 0; c.mode = "free"; c.flight = c.spring = null; };
  // World units per screen pixel at distance d.
  c.perPixel = (d) => d / (c.f * c.h);

  // Direct manipulation: a drag moves the world under the finger at depth dRef.
  c.pan = (dxPx, dyPx, dRef, now) => {
    c.mode = "free"; c.flight = c.spring = null; c.grabbing = true;
    const k = c.perPixel(dRef), L = c.limits();
    const step = (v, d, b) => {
      const next = v - d * k;
      // Past the edge, the world follows the hand at a fraction: the rubber band.
      if (Math.abs(next) > b && Math.abs(next) > Math.abs(v)) return v - d * k * BAND / (1 + 2.2 * (Math.abs(v) - b > 0 ? (Math.abs(v) - b) : 0));
      return next;
    };
    c.x = step(c.x, dxPx, L.bx); c.y = step(c.y, dyPx, L.by);
    c.samples.push([now, c.x, c.y, c.z]);
    while (c.samples.length > 2 && now - c.samples[0][0] > 90) c.samples.shift();
  };
  c.dolly = (dz, now) => {
    c.mode = "free"; c.flight = c.spring = null; c.grabbing = true;
    const L = c.limits(), next = c.z + dz;
    if ((next < L.zmin && dz < 0) || (next > L.zmax && dz > 0)) c.z += dz * BAND * 0.6;
    else c.z = next;
    c.samples.push([now, c.x, c.y, c.z]);
    while (c.samples.length > 2 && now - c.samples[0][0] > 90) c.samples.shift();
  };
  c.release = (now) => {
    c.grabbing = false;
    const s = c.samples, a = s[0], b = s.at(-1);
    c.samples = [];
    // A hand that paused before letting go throws nothing. "Paused" is judged against how often this device
    // reports movement, so a slow device does not lose its momentum.
    const spacing = s.length > 1 ? (b[0] - a[0]) / (s.length - 1) : 16;
    if (c.reduced || !a || b === a || now - b[0] > Math.max(60, 1.6 * spacing)) { c.vx = c.vy = c.vz = 0; return; }
    const dt = Math.max(0.016, (b[0] - a[0]) / 1000);
    c.vx = clamp((b[1] - a[1]) / dt, -6, 6); c.vy = clamp((b[2] - a[2]) / dt, -6, 6); c.vz = clamp((b[3] - a[3]) / dt, -9, 9);
  };
  // A wheel notch or a key press: glide the given distance in depth.
  c.push = (dz) => {
    if (c.mode !== "free") { c.mode = "free"; c.flight = c.spring = null; }
    if (c.reduced) { const L = c.limits(); c.z = clamp(c.z + dz, L.zmin, L.zmax); return; }
    c.vz += dz / TAU;
  };
  c.nudge = (dx, dy) => {
    if (c.mode !== "free") { c.mode = "free"; c.flight = c.spring = null; }
    if (c.reduced) { c.x += dx; c.y += dy; return; }
    c.vx += dx / TAU; c.vy += dy / TAU;
  };

  // A flight follows poseAt(u) for u in 0..1 over `seconds`. Reduced motion cuts to the end.
  c.fly = (poseAt, seconds) => {
    c.vx = c.vy = c.vz = 0; c.spring = null;
    if (c.reduced || seconds <= 0) { const p = poseAt(1); c.x = p.x; c.y = p.y; c.z = p.z; c.mode = "free"; c.flight = null; return; }
    c.mode = "flight"; c.flight = { poseAt, seconds, t: 0 };
  };
  // Straight flight with a rise out of the fog proportional to the distance crossed.
  c.flyTo = (to, seconds) => {
    const from = c.pose();
    const across = Math.hypot(to.x - from.x, to.y - from.y);
    const rise = Math.min(1.1, across * 0.45 + Math.abs(to.z - from.z) * 0.12);
    const T = seconds ?? clamp(0.62 + 0.22 * across + 0.08 * Math.abs(to.z - from.z), 0.62, 1.35);
    c.fly((u) => {
      const e = ease(u);
      return { x: mix(from.x, to.x, e), y: mix(from.y, to.y, e), z: mix(from.z, to.z, e) - rise * Math.sin(Math.PI * u) };
    }, T);
  };
  c.follow = (target) => {
    if (c.reduced) { c.set(target); return; }
    c.mode = "spring"; c.flight = null; c.spring = target;
  };

  // Advance. Returns true while the camera is moving.
  c.step = (dt) => {
    dt = Math.min(dt, 0.05);
    const before = [c.x, c.y, c.z];
    if (c.mode === "flight") {
      const F = c.flight;
      F.t += dt / F.seconds;
      const p = F.poseAt(Math.min(1, F.t));
      c.x = p.x; c.y = p.y; c.z = p.z;
      if (F.t >= 1) { c.mode = "free"; c.flight = null; }
    } else if (c.mode === "spring") {
      const w = 7.5, T = c.spring;
      for (const [k, v] of [["x", "vx"], ["y", "vy"], ["z", "vz"]]) {
        const a = w * w * (T[k] - c[k]) - 2 * w * c[v];
        c[v] += a * dt; c[k] += c[v] * dt;
      }
      if (Math.hypot(T.x - c.x, T.y - c.y, T.z - c.z) < 0.0015 && Math.hypot(c.vx, c.vy, c.vz) < 0.01) {
        c.x = T.x; c.y = T.y; c.z = T.z; c.vx = c.vy = c.vz = 0; c.mode = "free"; c.spring = null;
      }
    } else if (!c.grabbing) {
      // Held keys glide: the speed builds over about half a second and coasts out when the key is let go.
      // Sideways speed scales with how far ahead the eye is looking; depth has its own pace.
      const side = 0.62 * (c.z + 2.6) / 2.6, deep = 0.95;
      const kx = (c.held.has("right") ? 1 : 0) - (c.held.has("left") ? 1 : 0);
      const ky = (c.held.has("down") ? 1 : 0) - (c.held.has("up") ? 1 : 0);
      const kz = (c.held.has("in") ? 1 : 0) - (c.held.has("out") ? 1 : 0);
      if (kx || ky || kz) {
        if (c.reduced) { c.x += kx * side * dt; c.y += ky * side * dt; c.z += kz * deep * dt; }
        else {
          const a = 1 - Math.exp(-dt / 0.42);
          if (kx) c.vx = mix(c.vx, kx * side, a);
          if (ky) c.vy = mix(c.vy, ky * side, a);
          if (kz) c.vz = mix(c.vz, kz * deep, a);
        }
      }
      const L = c.limits();
      const decay = Math.exp(-dt / TAU);
      for (const [k, v, lo, hi] of [["x", "vx", -L.bx, L.bx], ["y", "vy", -L.by, L.by], ["z", "vz", L.zmin, L.zmax]]) {
        const out = c[k] < lo ? c[k] - lo : c[k] > hi ? c[k] - hi : 0;
        if (out && !c.reduced) {
          // Critically damped return to the edge.
          const a = -K * out - 2 * Math.sqrt(K) * c[v];
          c[v] += a * dt;
        } else if (out) { c[k] -= out; c[v] = 0; }
        else if (!((k === "x" && kx) || (k === "y" && ky) || (k === "z" && kz))) c[v] *= decay;
        c[k] += c[v] * dt;
        if (Math.abs(c[v]) < 0.0025 && !out) c[v] = 0;
      }
    }
    return Math.hypot(c.x - before[0], c.y - before[1], c.z - before[2]) > 1e-6 || c.mode !== "free"
      || Math.hypot(c.vx, c.vy, c.vz) > 0;
  };

  // The pose that puts world point p at screen position (sx, sy) at distance d.
  c.poseFor = (p, sx, sy, d) => {
    const k = c.perPixel(d);
    return { x: p[0] - (sx - c.w / 2) * k, y: p[1] - (sy - c.h / 2) * k, z: p[2] - d };
  };
  // Frame several points inside a screen box [x0, y0, x1, y1], nearest no closer than dMin.
  c.frame = (points, box, dMin) => {
    if (!points.length) return c.pose();
    const zNear = Math.min(...points.map((p) => p[2]));
    const cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2;
    const fit = (z) => {
      // Centre the points' average bearing in the box, then measure the spread.
      let mx = 0, my = 0, wsum = 0;
      for (const p of points) { const d = p[2] - z; mx += p[0] / d; my += p[1] / d; wsum += 1 / d; }
      const x = (mx - (cx - c.w / 2) / (c.f * c.h) * points.length) / wsum;
      const y = (my - (cy - c.h / 2) / (c.f * c.h) * points.length) / wsum;
      let ok = true;
      for (const p of points) {
        const d = p[2] - z, F = c.f * c.h;
        const sx = c.w / 2 + (p[0] - x) * F / d, sy = c.h / 2 + (p[1] - y) * F / d;
        if (sx < box[0] || sx > box[2] || sy < box[1] || sy > box[3]) ok = false;
      }
      return { x, y, z, ok };
    };
    let z = zNear - dMin, best = fit(z);
    // Pull back to fit, but not far behind the present: there the near fog would fill the view.
    for (let i = 0; i < 14 && !best.ok && z - 0.3 >= c.zmin - 0.2; i++) { z -= 0.3; best = fit(z); }
    return { x: best.x, y: best.y, z: best.z };
  };
  return c;
}
