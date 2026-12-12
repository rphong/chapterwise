// Orthographic cameras. The entrance, outlet and beach share a coordinate
// system with the boats, labels and picking surface.
import { lanes } from "./routes.js";
const tau=Math.PI*2, mix=(a,b,t)=>a+(b-a)*t;
export const seed=i=>{const x=Math.sin(i*139.187+23.7)*43563.13; return x-Math.floor(x)};
const curve=(a,b,c,d,t)=>mix(mix(mix(a,b,t),mix(b,c,t),t),mix(mix(b,c,t),mix(c,d,t),t),t);
const cubic=(a,b,c,d,t)=>[0,1].map(i=>curve(a[i],b[i],c[i],d[i],t));
export function camera(fleet,mode,w,h,phone) {
  const d=fleet.demo, focus=fleet.plan.routes.get(fleet.selected).group;
  const pair=mode==="pair", sand=mode==="sand"||mode==="landing", close=mode==="stream"&&phone;
  const free=mode==="free", wide=!phone, fork=mode==="fork" || (mode==="stream"&&wide);
  const W=w,H=h,scale=Math.min(w/390,h/590), pt=(x,y)=>[x*w,y*h];
  const ellipses=[], nodes=new Map(), arcs=new Map(), docks=new Map();
  function ring(group,cx,cy,rx,ry,breadth,begin) {
    const offset=group.cycle.indexOf(begin);
    const oval={group,cx:cx*w,cy:cy*h,rx:rx*w,ry:ry*h,breadth};
    const at=(phase,lane=0)=>{
      const a=tau*phase+Math.PI/2;
      return [oval.cx+(oval.rx+lane)*Math.cos(a),oval.cy+(oval.ry+lane)*Math.sin(a)];
    };
    oval.at=at;
    ellipses.push(oval);
    group.cycle.forEach((id,i)=>{
      const phase=(i-Math.max(0,offset))/group.cycle.length+((close||sand) && group===d.home ? .5 : 0);
      nodes.set(id,at(phase));
      arcs.set(id,{oval,phase,to:group.cycle[(i+1)%group.cycle.length]});
    });
    return oval;
  }
  let main;
  if (fork) main=phone ? ring(d.home,.5,.343,.406,.27,Math.min(.187*w,.142*h),d.a)
    : ring(d.home,.434,.404,.249,.296,.206*h,d.a);
  else if (pair || (free && focus.cycle.length)) {
    const low=pair&&phone;
    main=ring(focus,.5,pair?.615:.5,low?.394:phone?.41:.363,pair?.276:.346,
      low?h*.202:Math.min(h*.198,w*.22),pair?d.a:focus.cycle[0]);
  }
  if (d && !free) {
    nodes.set(d.start,pt(phone?.38:.366,1.49));
    if (!pair) {
      if (close||sand) ring(d.home,.5,sand?1.72:1.5,.73,.41,.155*h,d.a);
      else if (!fork) nodes.set(d.a,pt(.5,1.02));
      nodes.set(d.b,sand?pt(.5,1.04):close?pt(.55,.475):pt(phone?1.14:.805,phone?.28:.362));
    }
    nodes.set(d.stop,pair?pt(.5,phone?.105:.092):sand?pt(.5,.93):close?pt(1,.23):pt(phone?1.26:.86,.265));
  }
  const small=fleet.base.rings.filter(g=>!g.cycle.some(id=>arcs.has(id)));
  small.forEach((g,i)=>{
    if (g.cycle.some(id=>nodes.has(id))) return;
    const rad=[.119,.101,.066,.054][i]??.045;
    const y=[.176,.483,.732,.916][i]??1.2;
    ring(g,(!fork||phone)?-.32:.084,y,rad*h/w,rad,Math.min(rad*.67, .078)*h);
  });
  // A separate berth per start. Four old berths keep their own paint.
  const old=d?.beach.ids??[];
  const releasing=pair?new Map(focus.ids.map((id,i)=>[id,i])):null;
  const beach=(sand||pair||free)?focus:d?fleet.plan.routes.get(d.stop).group:null;
  let parked=0;
  function slot(id,i) {
    const cols=phone?23:32;
    const row=Math.floor(i/cols);
    const x=((i%cols)+.5+(row%2)*.36)/cols-.5;
    const v=row/Math.ceil(beach.ids.length/cols);
    return pt(.5+x*(phone?.94:.49)*(.76+v*.24),.279+v*.463+.113*x*x+.003*seed(i));
  }
  const idx=new Map([...fleet.boats.keys()].map((id,i)=>[id,i]));
  for (const g of fleet.plan.groups.values()) {
    if (g.cycle.length) continue;
    const sorted=[...g.ids].sort((a,b)=>Number(old.includes(b))-Number(old.includes(a)));
    for (const [i,id] of sorted.entries()) {
      let p;
      if (d && !free && g.key===d.stop) {
        if (sand) {
          p=slot(id,i-old.length);
          if (old.includes(id)) p=pt(.5+(old.indexOf(id)-1.5)*(phone?.083:.04),.222);
          else if (id===fleet.selected) p=pt(.5,phone?.758:.705);
        } else if (pair) p=nodes.get(d.stop);
        else if (old.includes(id)) p=pt((phone?1.22:.86)+(.5-old.indexOf(id))*.017,.216);
        else {
          const row=Math.floor(i/25);
          p=pt((phone?1.22:.86)+((i%25)-12)*.007,.227+.006*row);
        }
      } else if (free && g===focus) {
        p=slot(id,i);
        if (id===fleet.selected) p=pt(.5,.734);
      } else {
        const row=Math.floor(parked/30), k=(parked%30+.5*(row%2))/30;
        p=pt((fork&&wide?.731:1.18)+.267*k,.032+row*.017+.053*(1-k)*(1-k));
        parked++;
      }
      docks.set(id,p);
      if (!nodes.has(g.key)) nodes.set(g.key,[p[0],p[1]+.06*h]);
    }
  }
  // Keep the former dry positions during a rewind, even after a gate rejoins a ring.
  for (const [id,hull] of fleet.boats) if (!hull.to && !docks.has(id)) {
    if (pair && releasing.has(id)) {
      const i=releasing.get(id);
      const x=(i%37)/36-.5;
      docks.set(id,id===fleet.selected?pt(.5,.184):pt(.5+x*.398,.008+Math.floor(i/37)*.012-.26*x*x));
    } else {
      const i=idx.get(id);
      docks.set(id,pt((phone?1.22:.86)+((i%25)-12)*.007,.227+.006*Math.floor(i/25)));
    }
  }
  for (const id of idx.keys()) {
    if (!nodes.has(id)) {
      const i=idx.get(id);
      nodes.set(id,pt(.5+.46*Math.sin(i*3.1),.5+.41*Math.cos(i*1.3)));
    }
  }
  if (free) {
    const r=fleet.plan.routes.get(fleet.selected);
    const steps=r.entry<0?r.path.length:r.entry;
    r.path.slice(0,steps).forEach((id,i)=>nodes.set(id,pt(.5+.27*Math.sin(i*2.4),.92-.42*i/steps)));
  }
  const hinge=nodes.get(d?.a);
  function path(from,to,t,lane=0,id) {
    const a=nodes.get(from), b=to ? nodes.get(to) : docks.get(id);
    const arc=arcs.get(from);
    if (arc?.to && arc.to===to) return arc.oval.at(arc.phase+t/arc.oval.group.cycle.length,lane);
    if (d&&!free) {
      if (from===d.start && to===d.a) {
        return cubic(a,pt(.21,1.005),[hinge[0],hinge[1]+.33*h],hinge,t);
      }
      if (from===d.a && to===d.b) {
        const p=close ? pt(.49,.57):[a[0]+.24*w,a[1]+.025*h];
        const q=close ? pt(.52,.645):[b[0]-.03*w,b[1]+.22*h];
        const xy=cubic(a,p,q,b,t);
        return close ? [xy[0]+lane,xy[1]] : [xy[0]+lane*t,xy[1]+lane*(1-t)];
      }
      if (from===d.b && to===d.a)
        return cubic(a,[a[0]+w*.19,a[1]+h*.26],[b[0]+.29*w,b[1]+h*.38],b,t);
      if (from===d.b && to===d.stop) {
        const xy=cubic(a,[a[0]-.07*w,a[1]-.03*h],[b[0],b[1]+.05*h],b,t);
        return [xy[0]+lane*(1-t),xy[1]];
      }
    }
    return cubic(a,[a[0],mix(a[1],b[1],.6)],[mix(a[0],b[0],.65),b[1]+.03*h],b,t);
  }
  function sample(hull,t=hull.u) {
    const {id,from,to}=hull;
    const arc=arcs.get(from);
    const own=id===fleet.selected, stranded=from===d?.stop&&!to;
    const onRing=arc && arc.to===to;
    const i=idx.get(id);
    const big=onRing && arc.oval===main;
    const b=onRing?arc.oval.breadth:Math.min(w*.14,h*.138);
    let lane=(seed(i+13)-.5)*b*.82;
    if (big && !own) {
      const count=arc.oval.group.ids.length;
      const row=arc.oval.group.ids.indexOf(id);
      const width=lanes(count);
      lane=((row%width+.5)/width-.5)*b*.92+(seed(i+1)-.5)*b*.28/width;
    }
    if (own) lane=onRing?-b*.28:0;
    const p=path(from,to,t,lane,id);
    const q=path(from,to,t+.003,lane,id);
    let angle=Math.atan2(q[1]-p[1],q[0]-p[0]);
    let size=big?Math.min(b*.173,phone?10:20):onRing?b*.32:(phone?9:15);
    if (big && arc.oval.group.ids.length<100) size*=1.6;
    if (pair && big) size=phone?6.4:13;
    if (stranded && sand) {
      angle=-Math.PI/2+(p[0]/w-.5)*.48;
      size=old.includes(id)?(phone?31:48):phone?16:25;
    } else if (stranded && pair) {
      size=id===d.stop?(phone?31:54):(phone?6:11);
      angle=id===d.stop?-.48:-Math.PI/2;
    } else if (!to) {
      angle=-Math.PI/2+(seed(i)-.5)*.6;
      size=free?22:Math.min(h*.019,w*.013);
      if (stranded && old.includes(id)) size=21;
    }
    if (own) size=pair?(phone?31:58):sand?(phone?52:74):phone?68:90;
    if ((close || (sand && stranded))&&own) angle=-Math.PI/2;
    let color=own?1:stranded&&old.includes(id)?2:(i%11===0?3:0);
    if (stranded && pair && id===d.stop) color=3;
    return {x:p[0],y:p[1],angle,size,color,id,moves:!hull.docked&&!hull.wait};
  }
  return {W,H,phone,mode,fork,pair,sand,close,free,pt,nodes,ellipses,arcs,main,sample,path,hinge,scale};
}
