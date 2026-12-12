import {project,glyph} from "./section.js";
import {clamp,escape} from "./memory.js";

export const intersects = (a,b,gap=0) =>
  a.x < b.x+b.w+gap && a.x+a.w+gap>b.x && a.y < b.y+b.h+gap && a.y+a.h+gap>b.y;

const cache = new Map();
function type(n,phone,width,root) {
  const key=[n.id,n.e.name,n.e.lastSeen,phone,width,root].join("|");
  if(cache.has(key)) return cache.get(key);
  const test = document.createElement("span");
  test.className="caption"+(root?" coast":"");
  test.style.cssText="visibility:hidden;position:fixed;max-width:"+width+"px";
  test.innerHTML="<b>"+escape(n.e.name)+"</b> <time>"+n.e.lastSeen+"</time>";
  document.getElementById("labels").append(test);
  const box = {html:test.outerHTML,w:Math.ceil(test.getBoundingClientRect().width),h:test.offsetHeight};
  test.remove();
  cache.set(key,box);
  return box;
}

// A mark has its own square. Its name can reach to either side above
// the next square. Keep the two footprints separate when testing a fit.
export function arrange(world,L) {
  const {w,h,x,z,phone}=L;
  const front = Math.abs(x)/w+z/32<.15 && world.home.size>= (phone?6:10);
  const foot = L.end===1 && world.maxZ>20;
  const margin=phone?43:76, right=w-(phone?13:28);
  const pool = world.atlas.map(row=>project(row,L))
    .filter(a=>a.px>=margin+12 && a.px<=right-12 && a.py>=24 && a.py<=h-24)
    .filter(a=>foot?a.early : front ? a.home : a.admitted || world.home.size<5)
    .sort((a,b)=>b.priority-a.priority);
  const slots=[],taken=[{x:0,y:0,w:phone?107:163,h:phone?37:49}];
  if(world.hasGap)taken.push({x:w-(phone?145:260),y:0,w:phone?145:260,h:52});
  const available = r=>!taken.some(b=>intersects(r,b,front||foot?1:6));
  for(const a of pool) {
    const {n,px,py,side}=a;
    const square={x:px-22,y:py-22,w:44,h:44};
    if(!available(square)) continue;
    const coast = !!a.home && a.age===0;
    const maxWidth=phone ? (foot?97:coast?(side==="above"?141:134):155) : coast?202:245;
    const t=type(n,phone,maxWidth,coast);
    let placed;
    for(const s of new Set([side, "below","above","right","left"])) {
      if(!s)continue;
      const gap=phone ? 24 : 25;
      const horizontal=s==="left"||s==="right";
      const left=horizontal ? px+(s==="right"?gap:-gap-t.w) :
        clamp(px-t.w/2+(phone&&coast&&s==="below"&&px>w/2?25:0),margin,right-t.w);
      const top=horizontal ? py-t.h/2 : py+(s==="above"?-gap-t.h:gap);
      const rect={x:Math.round(left),y:Math.round(top),w:t.w,h:t.h};
      if(rect.x<margin || rect.x+t.w>right || rect.y<2 || rect.y+t.h>h-2 ||
        (!horizontal && (px<rect.x-1||px>rect.x+t.w+1)) || !available(rect)) continue;
      placed={...a,side:s,square,rect,t};
      break;
    }
    if(!placed) continue;
    taken.push(square,placed.rect);
    slots.push(placed);
    if(slots.length>=(phone?8:18)) break;
  }
  return slots;
}

export function print(root,slots) {
  const old=new Map([...root.children].map(el=>[el.dataset.id,el]));
  for(const a of slots) {
    const {n,square,rect,side,t}=a;
    const el=old.get(n.id) ?? document.createElement("button");
    old.delete(n.id);
    if(el._art!==t) {
      el.className="name";
      el.dataset.id=n.id;
      el.innerHTML=glyph(n.e.type)+t.html;
      el._art=t;
      if(!el.isConnected) root.append(el);
    }
    el.dataset.side=side;
    el.style.transform="translate("+Math.round(square.x*2)/2+"px,"+Math.round(square.y*2)/2+"px)";
    el.lastElementChild.style.cssText="left:"+(rect.x-square.x)+"px;top:"+(rect.y-square.y)+"px;width:"+t.w+"px";
  }
  for (const el of old.values()) el.remove();
}
