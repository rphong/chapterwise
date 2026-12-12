import { lettering } from "./hand.js";

const clamp = (x, low, high) => Math.max(low, Math.min(high, x));
const ns = "http://www.w3.org/2000/svg";
const path = (d, width = 1.5) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round"/>`;
const solid = d => `<path d="${d}" fill="currentColor"/>`;

function origin(mark, frame) {
  const base = mark.querySelector("i").getBoundingClientRect();
  const box = mark.getBoundingClientRect();
  const size = parseFloat(getComputedStyle(mark).fontSize);
  return {
    x: base.left - frame.left, y: base.top - frame.top,
    w: box.width, size, s: mark.textContent === "she"
  };
}

// The pale gap in the line is part of the type setting. Red ink never contributes
// to line width or to the text copied from a passage.
function stroke(a, pen, down, compact) {
  const { x, y, size: em, s, w } = a;
  const sign = down ? 1 : -1;
  const u = em / 24;
  const sx = x + (s ? 4.2 : down ? 2.3 : 6.5) * u;
  const sy = y - (down ? 1 : s ? 9 : 16) * u;
  const { left, base, scale, width } = pen;
  const tail = sx > left + width * .58;
  const ex = tail ? left + width + 46.28*scale : left + (down ? 57 : 22)*scale;
  const ey = base - (tail ? 34 : down ? 70 : 0)*scale;
  const h = Math.abs(ey-sy);
  const sw = compact ? 1.15 : 1.55;
  let ink = solid(`M${x-1} ${y+4*u} q${w*.48} ${-3.1*u} ${w+3} ${-1*u} q${-w*.56} ${.1*u} ${-w-3} ${2.9*u}Z`);
  const reach = compact ? 12 : tail ? 48 : 39;
  const xControl = ex+reach;
  ink += path(`M${sx} ${sy} C${sx} ${sy+sign*h*.73} ${xControl} ${ey+(tail ? 5 : 0)} ${ex} ${ey}`,sw);
  ink += solid(`M${sx-1.1*u} ${sy-sign*u} Q${sx} ${sy+sign*5*u} ${sx} ${sy+sign*7*u} L${sx+u} ${sy-sign*u}Z`);
  return ink;
}

function button(layer, label, at, kind) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = kind;
  b.dataset.go = "open";
  b.dataset.at = at;
  b.setAttribute("aria-label", label);
  layer.append(b);
  return b;
}

function place(b, x, y, w, h) {
  Object.assign(b.style, {left:x+"px", top:y+"px", width:w+"px", height:h+"px"});
}

export function draw(paragraph, names, mobile) {
  const layer = paragraph.querySelector(".ink");
  layer.replaceChildren();
  const bounds = paragraph.getBoundingClientRect();
  const lines = document.createElementNS(ns, "svg");
  lines.setAttribute("aria-hidden", "true");
  layer.append(lines);
  const mode = paragraph.dataset.mode;
  const compact = !mobile && mode !== "opening";
  const large = mobile && (mode === "source" || mode === "entry");
  const breadth = bounds.width;
  const marks = [...paragraph.querySelectorAll(".marked")];
  const spots = marks.map(m => origin(m, bounds));
  let ink = "";
  marks.forEach((m, i) => {
    const at = m.dataset.at;
    const name = names[at];
    const a = spots[i];
    const down = m.classList.contains("down");
    const letteringData = lettering(name);
    const width = down
      ? compact ? mode === "all" ? 161 : 128 : mobile ? 213 : 378
      : compact ? mode === "all" ? 106 : 89 : mobile ? large ? 218 : 158 : 303;
    const row = spots.filter((p, j) =>
      p.y === a.y && marks[j].classList.contains("down") === down);
    const slot = row.indexOf(a);
    const gap = mobile ? 47 : 32;
    const w = Math.min(width, breadth * .8, (breadth-24-gap*(row.length-1))/row.length);
    const scale = w / (letteringData ? letteringData.width : 300);
    let left;
    if (!mobile && !compact) {
      const gutter = Math.max(0, bounds.left - 83);
      left = down ? Math.min(a.x + 75, breadth+gutter-w-38) : Math.max(a.x-w-106, -gutter+30);
    } else {
      const edge = mobile && row.length === 1 ? 5 : 12;
      const start = slot ? row[slot-1].end + gap : edge;
      const last = breadth-w-edge-(row.length-slot-1)*(w+gap);
      const joinTail = down && (mobile || a.x > breadth*.65);
      left = clamp(a.x - (joinTail ? w+(mobile ? 38 : 27) : w*.23), start, last);
      a.end = left+w;
    }
    const base = a.y + (down ? 90*scale + (compact ? 8 : 18) :
      -a.size*.74 - (compact ? 10 : mobile ? 23 : 43));
    const top = base - 80*scale;
    const pen = {left, width:w, scale, base};
    const target = button(layer, m.textContent + " — " + name, at, "hit");
    if (mode === "opening" && !down) {
      target.dataset.go = "all";
      target.setAttribute("aria-label", "Show all for "+name);
    }
    place(target, a.x + Math.min(0,a.w/2 - 24), a.y - a.size*.27 - 24, Math.max(a.w,48), 48);
    const b = button(layer, name, at, "name");
    const height = Math.max(48, 90*scale);
    place(b, left, top + (90*scale-height)/2, w, height);
    if (letteringData && typeof SVGSVGElement !== "undefined") {
      b.innerHTML = letteringData.svg;
    } else {
      b.textContent = name;
      b.style.fontSize = 66*scale+"px";
    }
    ink += stroke(a, pen, down, compact);
    if (mode === "entry" && !mobile) {
      const end = paragraph.closest(".entry").querySelector(".details h1").getBoundingClientRect();
      const x = left+w+46.28*scale, y = base-34*scale;
      const tx = end.left-bounds.left, ty = end.bottom-bounds.top;
      const mid = breadth+(tx-breadth)*.58;
      ink += path(`M${x} ${y} C${mid+38} ${y+12} ${mid-64} ${ty} ${tx} ${ty}`,1.6);
      ink += solid(`M${tx-8} ${ty+1} q41 -5 89 0 q-35 -2 -89 1Z`);
    }
  });
  lines.innerHTML = ink;
}

export function drawPrompt(form) {
  const box = form.getBoundingClientRect();
  const a = origin(form.querySelector(".you"),box);
  const line = form.querySelector("input").getBoundingClientRect();
  const x = a.x+.19*a.size, y = a.y+.17*a.size;
  const end = line.left-box.left, floor = line.bottom-box.top;
  form.querySelector(".ruling").innerHTML = path(`M${x} ${y-5}
    C${x-18} ${y+55} ${end-45} ${floor-35} ${end} ${floor}
    C${end+32} ${floor+26} ${end+43} ${floor-24} ${end} ${floor}`,2)
    + solid(`M${end} ${floor} q${line.width*.46} -6 ${line.width} 0 q${-line.width*.4} -1 ${-line.width} 2 Z`);
}
