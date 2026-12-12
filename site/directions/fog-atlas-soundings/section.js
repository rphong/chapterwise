import { clamp, seed, ease } from "./memory.js";

export const kinds = {
  character: '<path class="solid" d="M12 0C13.2 9.9 13.6 10.8 23.8 12C13.6 13.2 13.2 14.1 12 24C10.8 14.1 10.4 13.2.2 12C10.4 10.8 10.8 9.9 12 0Z"/>',
  place: '<rect x="5.5" y="5.5" width="13" height="13"/>',
  event: '<circle cx="12" cy="12" r="7.4"/>',
  item: '<path class="solid" d="M12 3 21 19H3Z"/>',
  group: '<g class="solid"><circle cx="12" cy="6.4" r="3.2"/><circle cx="6" cy="16.6" r="3.2"/><circle cx="18" cy="16.6" r="3.2"/></g>',
  concept: '<path d="M12 2 21 12 12 22 3 12Z"/>',
};
export const kind = t => t[0].toUpperCase() + t.slice(1);
export function glyph(t) {
  return '<svg class="mark" aria-hidden="true" data-kind="'+t+'" viewBox="0 0 24 24">'+kinds[t]+'</svg>';
}

// A common vertical scale for type, marks and ticks. The lens opens above
// the reading line as it comes to the end of the section.
export function lens(w,h,phone,maxZ,z,x) {
  z = clamp(z,0,maxZ);
  const end = maxZ ? ease((z / maxZ - .75) / .25) : 0;
  const maxX = Math.round((1 - end) * (phone ? Math.max(1100,w*2) : w*.95));
  x = clamp(x,-maxX,maxX);
  const focus = h * ((phone ? .17 : .15) + end * (phone ? .715 : .735));
  const unit = h * (phone ? .43 : .334);
  const offset = d => Math.sign(d) * unit * Math.log1p(Math.abs(d)/17);
  const y = back => focus + offset(back-z);
  return {w,h,phone,x,z,maxX,maxZ,focus,y,end};
}

// The frontispiece samples dates at intervals down the cut. Give the seam
// distinct kinds, then alternate familiar names with recent introductions.
export function compose(sky,phone) {
  const rows = new Map();
  const maxZ = Math.max(0,...sky.list.map(n=>sky.latest - n.e.lastSeen));
  for (const n of sky.list) {
    const age = sky.latest - n.e.lastSeen;
    if (!rows.has(age)) rows.set(age,[]);
    rows.get(age).push(n);
  }
  const home = new Map();
  function seat(fraction,type,x,side,rank=n=>n.w) {
    const age = Math.round(maxZ*fraction);
    const pool = (rows.get(age) ?? []).filter(n=>n.e.type===type && !home.has(n));
    const n = pool.sort((a,b)=>rank(b)-rank(a))[0];
    if(n) home.set(n,{x,side});
  }
  // Two names open inwards on each side of the light.
  seat(0,"character",phone?44/358:.142,"below");
  seat(0,"item",phone?134/358:.39,"above");
  seat(0,"group",phone?224/358:.59,"below");
  seat(0,"event",phone?314/358:.716,"above");
  seat(.059,"place",phone?.31:.433,"below");
  seat(.07,"character",phone?.68:.58,phone?"below":"right");
  seat(.247,"concept",phone?.42:.395,"below");
  if(!phone) {
    seat(0,"character",.909,"below",n=>Math.sqrt(n.e.intro)*n.w);
    seat(.007,"character",.422,"below");
    seat(.007,"character",.798,"below",n=>n.e.intro+12*Math.log(n.w));
    seat(.044,"place",.125,"right",n=>n.w/n.e.intro);
    seat(.055,"group",.806,"right");
    seat(.25,"character",.747,"right");
    seat(.528,"place",.557,"right");
  }
  const rowsByAge=[...rows].sort(([a],[b])=>b-a);
  const early = new Map();
  let count=0;
  for(const [age,list] of rowsByAge) {
    if(count>=5) break;
    for(const [i,n] of list.entries()) {
      if(count>=5) break;
      const x = list.length>=3 ? (.235+.3*i)%1 : (count%2 ? .69 : .35);
      early.set(n,{x,side:age===maxZ?"below":"above"});
      count++;
    }
  }
  const atlas=[];
  for (const [age,list] of rows) {
    const spare = list.filter(n=>!home.has(n));
    for (const n of list) {
      const i=spare.indexOf(n);
      const jitter=seed(n.id+"x");
      const u = spare.length>3 ? ((i+.5)/spare.length-.5)*1.9 : (jitter-.5)*1.75;
      atlas.push({n,age,home:home.get(n),early:early.get(n),u});
    }
  }
  atlas.sort((a,b)=>b.age-a.age);
  return {atlas,home,maxZ,hasGap:sky.missing.length>0};
}

export function project(row,L) {
  const {phone,w,end,x,maxX,z,y}=L;
  const pad = phone ? 16 : 0;
  const centre = w/2;
  const start = row.home ? pad+(w-2*pad)*row.home.x : centre+row.u*(maxX+w*.33);
  const px = start+(row.early ? ((pad+(w-2*pad)*row.early.x)-start)*end : 0)-x;
  const py = y(row.age);
  const dist = Math.abs(row.age-z);
  const near = Math.abs(x)/w + z/32;
  const opening = row.home && dist<180;
  const closing = row.early && end>.6;
  const priority= Math.log1p(row.n.w) - Math.log1p(dist/5)*1.75 +
    (opening? 9*(1-ease(near/1.6)) : 0)+(closing ? 40 : 0) + (dist<.51?5:0);
  return {...row,px,py,priority,side:closing ? row.early.side : row.home?.side,
    admitted:closing || opening || near>.15+seed(row.n.id)*.55};
}
