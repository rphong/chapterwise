// Both the edge and the letter baseline come from the same squashed circle.
// Measure along the curve so each bead gets the same length of glass.
import { esc } from "./book.js";
const clamp = x => Math.max(0, Math.min(1, x));
const num = x => Math.round(x * 10) / 10;
const path = points => "M" + points.map(p => num(p[0]) + "," + num(p[1])).join("L");
function sample(points, n) {
  const d = [0];
  for (let i = 1; i < points.length; ++i)
    d.push(d[i-1] + Math.hypot(points[i][0]-points[i-1][0], points[i][1]-points[i-1][1]));
  const length = d.at(-1);
  let j = 1;
  return [length, Array.from({length:n}, (_, i) => {
    const s = length * (i + .5) / n;
    while (d[j] < s) ++j;
    const t = (s-d[j-1]) / (d[j]-d[j-1]);
    return points[j].map((z,k) => z*t + points[j-1][k]*(1-t));
  })];
}

const paint = [
  ["#002ca2", "#00abff", "#bdf8ff", "#166eff", "#093bd2", "#092699", "#0951ed", "#4edfff", "#0031b2"],
  ["#ae5b00", "#ffad00", "#ffffc3", "#ffde0a", "#ffbd00", "#f59400", "#ffc817", "#fffc80", "#d07500"]
];
function stops(colors) {
  return colors.map((c,i) => `<stop offset="${i/(colors.length-1)}" stop-color="${c}"/>`).join("");
}
function draw(el, animate = false) {
  const w = el.clientWidth, h = el.clientHeight;
  if (!w || !h) return;
  const mini = el.classList.contains("small"), phone = w < 610 && !mini;
  const key = el.dataset.key, empty = el.classList.contains("empty");
  const flat = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const inset = mini ? 5 : phone ? 6 : 13;
  const size = w - 2*inset;
  const delta = size * (mini ? .33 : phone ? .16 : el.classList.contains("pair") ? .327 : .308);
  const rx = (size - delta)/2, ry = h/2-inset;
  const power = mini ? 2.15 : phone ? 3.45 : 2.25;
  const band = mini ? 25 : phone ? 41 : w*.069;
  const inner = mini ? 5 : phone ? 8 : 13;
  const ids = [0,1].map(i => key + i);
  let defs = "", disks = "", rims = "", text = "", dots = "";
  let bend;
  const names = el.querySelectorAll(".rim-label");
  const lens = [];
  for (let i = 0; i < 2; ++i) {
    const sign = i ? 1 : -1, cx = w/2 + sign*delta/2, id = ids[i];
    // a=0 is at the outside, positive angles turn down the outside.
    function point(a, t) {
      const x = Math.cos(a), y = Math.sin(a);
      const f = Math.pow(Math.abs(x)**power + Math.abs(y)**power, -1/power);
      const b = clamp((x*f+.16)/.62);
      const u = t * (inner + (band-inner)*b*b*(3-2*b));
      return [cx + sign*(rx-u)*f*x, h/2 + (ry-u)*f*y];
    }
    const arc = (start,end,t,n=96) => Array.from({length:n+1},(_,j)=>point(start+(end-start)*j/n,t));
    const loop = t => path(arc(-Math.PI,Math.PI,t,204))+"Z";
    const strip = (a,b,t,s) => path([...arc(a,b,t,40),...arc(b,a,s,40)])+"Z";
    const colors = paint[i];
    const outer = loop(0);
    const thin = mini ? .55 : phone ? 1 : 1.5;
    const palette = i ? ["#ffcf1e","#fff9ad","#fff1a1","#ffcb25"] : ["#50adff","#c5efff","#a2dcff","#3e85fb"];
    defs += `<linearGradient id="${id}pane" x1="${i}" y1="0" x2="${1-i}" y2="1">${stops(palette)}</linearGradient>
      <linearGradient id="${id}coat" x1=".15" y1="0" x2=".6" y2="1">${stops(i ? ["#fff765","#ffcc00","#ffdb23","#ffb400","#ffdd27"] : ["#149dff","#054cf2","#063dd9","#032cb2","#158cff"])}</linearGradient>
      <linearGradient id="${id}shine" x1=".25" y1="0" x2=".73" y2="1">${stops([colors[3],"white",colors[7],colors[5],colors[1],colors[2],"white",colors[7]])}</linearGradient>
      <radialGradient id="${id}drop" cx=".34" cy=".24" r=".78">${stops(["white",colors[2],colors[1],colors[3],colors[4],colors[0],colors[7]])}</radialGradient>
      <clipPath id="${id}disk"><path d="${outer}"/></clipPath>`;
    disks += `<path d="${outer}" fill="url(#${id}pane)"/>`;
    if (i) lens.push(`<path d="${outer}" clip-path="url(#${ids[0]}disk)" fill="#fffffc"/>`);
    const section = (t,s,color,opacity=1) => `<path fill-rule="evenodd" d="${loop(t)}${loop(s)}" fill="${color}" opacity="${opacity}"/>`;
    // Clear lip, bevel, deep colour, reflected sky and two narrow caustics.
    let body = section(0,1,colors[0]) + section(.012,.983,colors[1]) + section(.045,.94,`url(#${id}shine)`) +
      section(.083,.91,colors[6]) + section(.12,.875,`url(#${id}coat)`) +
      section(.128,.23,"white",.13) + section(.21,.29,"white",.06) +
      section(.77,.88,colors[5],.36) + section(.83,.89,colors[0],.15) +
      section(.94,1,"white",.40) + section(1,1.073,colors[0],.18) +
      section(1.06,1.11,colors[3],.16) + section(1.11,1.134,"white",.84);
    for (const [t,sw,alpha] of [[.052,1.7,.9],[.11,.67,.72],[.89,.84,.9],[.955,.63,.82]]) {
      body += `<path d="${loop(t)}" fill="none" stroke="#fff" opacity="${alpha}" stroke-width="${sw*thin}"/>`;
    }
    for (const [a,b,t,s,opacity] of [[-1.41,-.64,.085,.19,.63],[-1.18,-.81,.16,.207,.58],
      [-.6,.52,.062,.123,.5],[.66,1.33,.82,.90,.58],[.97,1.38,.21,.27,.26],[1.21,1.5,.047,.13,.85],
      [2.31,2.94,.25,.33,.66],[-2.86,-2.10,.08,.26,.61]]) {
      body += `<path d="${strip(a,b,t,s)}" fill="white" opacity="${opacity}"/>`;
    }
    defs += `<g id="${id}ring">${flat ? section(0,1,colors[4]) : body}</g>`;
    rims += `<use href="#${id}ring"/>`;
    if (!empty) {
      const label = names[i], name = label.textContent;
      const angle = mini ? 1.3 : phone ? 1.06 : 1.03;
      const center = phone ? -.15 : 0;
      const curved = i === 0 && el.querySelector(".bend") && !mini;
      const base = curved ? phone ? arc(.42,1.53,.32) : arc(-.22,-1.48,.64)
        : arc(center-sign*angle,center+sign*angle,.645);
      const [length] = sample(base,0);
      const fontSize = Math.min(mini ? 16 : phone ? curved ? 23 : 22 : w*.041, length/(Math.max(1,name.length)*.54));
      const ink = i ? "#472700" : "#fff";
      if (curved && animate) bend = { id, base };
      defs += `<path id="${id}letters" d="${path(base)}"/>`;
      if (fontSize >= 12) {
        text += `<text fill="${ink}" font-size="${fontSize}" text-anchor="${curved ? "start" : "middle"}"><textPath href="#${id}letters" startOffset="${curved ? 0 : 50}%">${esc(name)}</textPath></text>`;
        label.classList.add("traced");
      } else label.classList.remove("traced");
      if (!mini && !phone && !el.classList.contains("pair")) {
        const total = Number(label.dataset.total);
        // A sweep of glass beads represents the direct neighbours of this rim.
        const rows = Math.max(1,Math.ceil(total/54));
        for (let row=0; row<rows; row++) {
          const n = Math.floor((total + rows - 1 - row)/rows);
          const span = n < 8 ? n*.076 : 1.07;
          const [,beads] = sample(arc(-span,span,1.36+row*.235),n);
          for (const [x,y] of beads) {
            const r = total < 8 ? 10 : 5.15;
            dots += `<circle cx="${num(x)}" cy="${num(y+1.1)}" r="${r+.8}" fill="${colors[0]}" opacity=".25"/><circle cx="${num(x)}" cy="${num(y)}" r="${r}" fill="url(#${id}drop)"/>`;
          }
        }
      }
    }
  }
  // The blue rim comes to the front again at the lower crossing.
  el.querySelector(".drawing").innerHTML = `<svg viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">
    <defs>${defs}<clipPath id="${key}lower"><rect y="${h*.5}" width="${w}" height="${h*.5}"/></clipPath></defs>
    <g class="glass">${disks}${lens.join("")}${rims}<use href="#${ids[0]}ring" clip-path="url(#${key}lower)"/>${dots}</g>${text}</svg>`;
  el.classList.add("lit");
  el.dataset.box = [w,h].join("x");
  if (bend && !flat) {
    const guide = el.querySelector("#"+bend.id+"letters");
    const [x,y] = bend.base[0];
    const flat = bend.base.map(([a,b]) => [x+Math.hypot(a-x,b-y), y]);
    const start = performance.now();
    function roll(now) {
      if (!guide.isConnected) return;
      const t = 1-(1-clamp((now-start)/630))**3;
      guide.setAttribute("d",path(flat.map(([a,b],j) => [
        a+(bend.base[j][0]-a)*t,b+(bend.base[j][1]-b)*t
      ])));
      if (t<1) requestAnimationFrame(roll);
    }
    roll(start);
  }
}

const resize = typeof ResizeObserver === "function" && new ResizeObserver(entries => {
  for (const {target} of entries) if (target.isConnected && target.dataset.box !== [target.clientWidth,target.clientHeight].join("x")) draw(target);
});
export function light(animate) {
  if (!resize || typeof SVGTextPathElement === "undefined") return;
  resize.disconnect();
  for (const el of document.querySelectorAll(".hoops")) {
    draw(el,animate);
    resize.observe(el);
  }
}
