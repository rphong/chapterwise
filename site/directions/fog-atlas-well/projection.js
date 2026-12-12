import {clamp, mix, ease, seed} from "./memory.js";

// Each row of the proof plate asks for a date, a kind and a rank within that kind.
// On any other plate, pick from the actual dates. No spelling is part of the layout.
const proof = [
  [279, "character", 0, -90, -167], [279, "group", 0, 0, -42],
  [279, "item", 0, 180, 36], [279, "event", 0, 90, 150],
  [263, "place", 0, -45, -122], [260, "character", 0, 137, -16],
  [212, "concept", 0, -137, 43],
  [279, "character", 2, -70, -151], [277, "character", 0, 115, -116],
  [277, "character", 2, -165, 126], [267, "place", 1, 50, -72],
  [264, "group", 0, 151, 57], [211, "character", 0, 6, 124],
  [136, "place", 0, 100, -83]
];
const toRad = a => a*Math.PI/180;
const floorAngles = [-142, 18, 162, -39, 104];
const base = .08;

export function plate(sky, phone) {
  const {list,view} = sky;
  const last = Math.max(...list.map(n=>n.e.lastSeen));
  const first = Math.min(...list.map(n=>n.e.lastSeen));
  if (!list.length) throw Error("No dates on this plate");
  const count = Math.min(5, last-first+1);
  const borders = [last+1];
  for (let i=1;i<count;i++) {
    const step = [0,10,50,100,100][i];
    const cut = Math.floor((borders.at(-1)-1)/step)*step;
    const enough = first+count-i;
    const split = borders.at(-1) - Math.max(1,Math.round((borders.at(-1)-first)/(count-i+1)));
    borders.push(clamp(cut<enough ? split : cut, enough, borders.at(-1)-1));
  }
  borders.push(first);
  const bands = borders.slice(1).map((lo,i)=>{
    const hi=borders[i]-1, outer=1-(1-base)*i/count, inner=1-(1-base)*(i+1)/count;
    return {lo, hi, outer, inner, title: lo===hi ? String(lo) : lo+"–"+hi};
  });
  function radius(c) {
    const b = bands.find(d=>d.lo<=c && d.hi>=c);
    if (!b) throw Error("Date outside the shelves");
    const high=b.hi+(b.hi===last ? 0 : .5), low=b.lo-(b.lo===first ? 0 : .5);
    return high===low ? b.outer : mix(b.inner,b.outer,(c-low)/(high-low));
  }
  function date(r) {
    const b = bands.find(d=>r+1e-8>=d.inner);
    if (!b) return first;
    const high=b.hi+(b.hi===last ? 0 : .5), low=b.lo-(b.lo===first ? 0 : .5);
    return clamp(Math.round(mix(low,high,(r-b.inner)/(b.outer-b.inner))), first,last);
  }
  const sample = new Map();
  if (view.pos===279 && view.chapters.length===279) {
    for(const [i,[c,t,rank,a,b]] of proof.entries()) {
      const n = list.filter(n=>n.e.lastSeen===c && n.e.type===t)[rank];
      if (n) sample.set(n.id,{priority:i,deg:phone?a:b});
    }
  }
  const oldest = [...list].sort((a,b)=>a.e.lastSeen-b.e.lastSeen).slice(0,5);
  const floorEnd=radius(oldest.at(-1).e.lastSeen);
  const bearings=floorEnd>.18?[-161,16,151,-52,102]:floorAngles;
  const used = new Map();
  const lights = list.map((n,i)=>{
    const order=oldest.indexOf(n), c=n.e.lastSeen, picked=sample.get(n.id);
    const angles=used.get(c) ?? [];
    let deg = picked?.deg ?? (order>=0 ? bearings[order] : seed(n.id)*360);
    if (!picked && order<0) {
      for(let i=0;i<18 && angles.some(a=>Math.cos(toRad(a-deg))>.94);i++) deg+=137.508;
    }
    angles.push(deg);
    used.set(c,angles);
    return {n,order,c,i,rank:picked?.priority,angle:toRad(deg),r:radius(c)};
  });
  return {bands,lights,first,last,radius,date, floorEnd};
}

// Radial perspective. The denominator vanishes at the eye. Invert the
// same map in the engraving so the fog and every name share one surface.
export function geometry(w,h,pose,P) {
  const phone=w<760, z=pose.z, R=phone ? Math.min(w/2-25,(h-272)/2) : Math.min(w*.355,h*.513);
  const focus=1-z*(1-base), floor=ease((z-.79)/.21);
  const zoom=mix(1,Math.min(.52,.69*base/P.floorEnd),floor)/focus;
  const curl=mix(1.68*z+8.4*z*(1-z),.22,floor*ease((P.floorEnd-.12)/.08)), bound=R*(phone?.82:.87)*(1-floor);
  const cx=(phone?w/2:w*.696)-pose.x, cy=h*.50-pose.y;
  const project = r => {
    const denom=1+curl*(focus-r);
    return denom<=0 ? Infinity : R*zoom*r/denom;
  };
  const point = (r,a) => [cx+project(r)*Math.cos(a), cy+project(r)*Math.sin(a)];
  return {w,h,phone,R,cx,cy,zoom,curl,z,focus,bound,project,point,chapter:P.date(focus)};
}
export const depthOf = (P,c) => (1-P.radius(c))/(1-base);
export const stop = (P) => P.first===P.last ? 0 : 1;
