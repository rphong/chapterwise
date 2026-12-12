import {seed, clamp, escape, ease, mix} from "./memory.js";
import {world,NEAR} from "./field.js";

const shapes={
  character:'<path d="M12 0C13.6 10 14 10.4 24 12C14 13.6 13.6 14 12 24C10.4 14 10 13.6 0 12C10 10.4 10.4 10 12 0Z"/>',
  place:'<path fill="none" stroke="currentColor" stroke-width="2.3" d="M4.5 4.5h15v15h-15z"/>',
  event:'<circle fill="none" stroke="currentColor" stroke-width="2.3" cx="12" cy="12" r="8.6"/>',
  item:'<path d="M12 2 22.5 20H1.5Z"/>',
  group:'<circle cx="12" cy="5.8" r="4"/><circle cx="5.5" cy="17.5" r="4"/><circle cx="18.5" cy="17.5" r="4"/>',
  concept:'<path fill="none" stroke="currentColor" stroke-width="2.2" d="M12 1.8 21.6 12 12 22.2 2.4 12Z"/>'
};
export const kind=s=>s[0].toUpperCase()+s.slice(1);
export const glyph=t=>'<svg aria-hidden="true" class="mark" viewBox="0 0 24 24">'+shapes[t]+'</svg>';
export function key(sky) {
  const items=Object.keys(shapes).filter(t=>sky.list.some(n=>n.e.type===t));
  const recurring='<li class="recurring"><svg viewBox="0 0 48 26" aria-hidden="true"><path fill="currentColor" d="M0 1H48V25H0Z"/><path fill="var(--paper)" d="M4 10C5 0 20 0 24 8S43 1 44 16C44 26 27 26 24 18S3 22 4 10"/><path fill="currentColor" d="m14 4 1 5 5 1-5 1-1 5-1-5-5-1 5-1zm20 6 1 5 5 1-5 1-1 5-1-5-5-1 5-1z"/></svg>Recurring</li>';
  return items.map(t=>'<li>'+glyph(t)+kind(t)+'</li>').join("")+(sky.pairs.length?recurring:"");
}

// A study of bearings for the proof view. Choose by date, kind and rank in
// the view. The general field supplies all other poses and reading limits.
function proof(sky,phone) {
  const anchors=new Map();
  if(sky.view.pos!==279 || sky.list.length<14) return anchors;
  const pin=(t,age,i,x,y,side=0)=>{
    const n=sky.list.filter(a=>a.e.type===t && a.back===age)[i];
    if(n) anchors.set(n,{x,y,side});
  };
  if(phone) {
    pin("character",0,0,.365,.342);
    pin("character",19,0,.622,.567);
    pin("group",0,0,.215,.065);
    pin("item",0,0,.734,.162);
    pin("event",0,0,.251,.821,0);
    pin("place",16,0,.182,.712,1);
    pin("concept",67,0,.765,.923);
  } else {
    pin("character",0,0,.441,.327);
    pin("character",19,0,.564,.585);
    pin("group",0,0,.235,.115);
    pin("item",0,0,.72,.147);
    pin("event",0,0,.879,.415);
    pin("place",16,0,.256,.571);
    pin("concept",67,0,.72,.822);
    pin("character",0,2,.079,.325);
    pin("character",2,0,.511,.083);
    pin("character",2,2,.927,.186);
    pin("place",12,1,.104,.73);
    pin("group",15,0,.782,.604);
    pin("character",68,0,.408,.834);
    pin("place",143,0,.884,.902);
  }
  return anchors;
}

export function chart(sky,phone){
  const anchors=proof(sky,phone), W=world(sky);
  const roots=sky.list.toSorted((a,b)=>b.back-a.back).slice(0,5);
  const zmax=roots.length ? roots.at(-1).z-NEAR : 0;
  const homes=new Map();
  for(const n of sky.list){
    if(homes.has(n)) continue;
    const p=anchors.get(n), q=n.mate && anchors.get(n.mate);
    const L=W.lights.get(n.id);
    const a=p ?? q;
    // Spread lower-weight openings into the margins as well as the centre.
    const farX=seed(n.id+":east")*3.12-1.56,farY=seed(n.id+":north")*2.21-1.03;
    const fringe=1-.70*L.imp;
    let x=.5+mix(L.uv[0]*1.45,farX,fringe),y=.5+mix(L.uv[1]*1.04,farY,fringe);
    if(sky.list.length<90) {
      x=.5+(x-.5)*.56;y=.5+(y-.5)*.62;
    }
    const sign=seed(n.id)>.5?1:-1;
    const far=n.mate && n.mate.back<n.back ? -1:1;
    const roll=seed(n.id+":bearing");
    const dx=sign*(phone?.18:.06)*(.65+.45*roll),dy=far*(phone?.114:.1)*(1.2-.55*roll);
    if(a){ x=a.x-(p?0:dx);y=a.y-(p?0:dy); }
    homes.set(n,{x,y,side:p?.side});
    if(n.mate) homes.set(n.mate,{x:q?.x ?? x+dx,y:q?.y ?? y+dy,side:q?.side});
  }
  // The five last lights span the last window. Their bearings start to
  // converge as soon as there are fewer than two windows of ink ahead.
  const base=phone?[[.5,.084],[.32,.479],[.69,.882],[.655,.68],[.665,.273]]
                  :[[.523,.68],[.159,.34],[.827,.54],[.69,.24],[.338,.8]];
  return {sky,homes,roots,anchors,zmax,base,phone};
}
export function limits(C,z) {
  const taper=ease((C.zmax-z)/.69);
  const extent=clamp((C.sky.list.length-4)/55);
  return {x:1.13*taper*extent,y:.69*taper*extent,z:C.zmax};
}

export function plan(C,w,h,pose) {
  const {sky,homes,roots,anchors,phone,zmax}=C;
  const {x,y,z}=pose, last=ease((z-zmax+.83)/.83);
  const P=clamp(Math.hypot(x,y)*4+z*.75), front=anchors.size>0 && P<.4;
  const moving=[];
  const principal=sky.pairs[0];
  for(const n of sky.list){
    const d=n.z-NEAR-z;
    // A light that passes the lens clears the upper edge. The last
    // window closes this interval so the fifth root sets an exact stop.
    const lift=clamp(-d/Math.max(.00001,.41*(1-last)));
    if(lift>=1) continue;
    const root=roots.indexOf(n),end=root>=0 && last>0;
    const a=anchors.has(n);
    const hero=(n===principal?.a || n===principal?.b);
    const p=homes.get(n);
    let u=p.x, v=p.y;
    if(sky.list.length<=5 && root>=0) [u,v]=C.base[root];
    // Oblique projection. The deck moves up as the lens sinks. A paired
    // clearing keeps a common bearing and one amount of lateral travel.
    const sink=.144*Math.min(1,z/2.04);
    const glide=1+Math.min(z,.9)*.06;
    u=.5+(u-.5)*glide;
    v=.5+(v-.5)*glide-sink-.99*lift*lift;
    u+=(u-.5)*lift*.33;
    if(end) {
      u=mix(u,C.base[root][0],last);
      v=mix(v,C.base[root][1],last);
    }
    const px=Math.round((u-x)*w),py=Math.round((v-y)*h);
    if(px<22 || py<22 || px>w-22 || py>h-22) continue;
    const priority=(end?100*last:0)+(hero?25:0)+(a?15:0)+Math.log1p(n.w)*.42-d*1.31;
    moving.push({n,x:px,y:py,d,hero,a,end,priority,side:p.side});
  }
  moving.sort((a,b)=>b.priority-a.priority);
  const placed=[], count=phone?7:14;
  let named=0;
  const clear=r=>r.x>=0&&r.y>=0&&r.x+r.w<=w&&r.y+r.h<=h&&!placed.some(({box:t})=>
    r.x<t.x+t.w+5 && r.y<t.y+t.h+6 && r.x+r.w>t.x-5 && r.y+r.h>t.y-6);
  const extras=[];
  function place(m,print) {
    const {n,x,y,hero,d}=m;
    const alpha=clamp(d/3.9);
    const large=hero && print;
    const size=large?Math.round((phone?28:42)-alpha*(phone?8:14)):
      print?Math.round((phone?19:24)-alpha*(phone?3:6)):16;
    const mark=large?Math.round((phone?40:54)-alpha*21+Math.max(0,-d)*70):
      print?Math.round((phone?23:29)-alpha*10):17;
    const label=escape(n.e.name);
    const text='<b>'+label+'</b> <em>'+n.e.lastSeen+'</em>';
    const labelSize=measure(n.e.name,size,phone,large);
    const width=print?Math.max(56,Math.min(labelSize.width,w-6)):44;
    const ht=print?Math.ceil(size*1.08)*labelSize.lines+4:0;
    const gap=mark/2+1;
    const left=Math.round(clamp(x-width/2,0,w-width));
    for(const side of m.side?[1,0]:[0,1]){
      const top=print?(side?Math.floor(y-gap-ht):Math.round(y+gap)):y-22;
      const above=Math.min(top,y-Math.max(22,Math.ceil(mark/2)));
      const below=Math.max(top+ht,y+Math.max(22,Math.ceil(mark/2)));
      const box={x:left,y:above,w:width,h:below-above};
      const mx=clamp(x,left+22,left+width-22);
      if(!print && phone && front && x>w*.49 && y>h*.64 && y<h*.856)continue;
      if(!print && placed.some(r=>r.print && Math.hypot((x-r.x)/(r.rx+28),(y-r.y)/(r.ry+34))<1.15))continue;
      if(!clear(box) || Math.abs(mx-x)>1) continue;
      const rx=print?(large?(phone?105:174):Math.max(width*.63,phone?61:78)):n.mate?30:18;
      const ry=print?(large?(phone?65:112):(phone?37:58)+6*(labelSize.lines-1)):n.mate?21:13;
      const slope=seed(n.id)*.28-.14;
      placed.push({...m,box,side,rx,ry,angle:slope,print,mark,size,top,ht,text,alpha});
      return true;
    }
    return false;
  }
  for(const m of moving){
    if(named<count && (!front || m.a) && place(m,true)) named++;
    else extras.push(m);
  }
  // A distant mark has the same target as a full name. Give the spare
  // bearings to recurring pairs first, when both fit.
  const occupied=new Set(placed.map(r=>r.n));
  for(const m of extras) {
    if(placed.length>=named+(phone?3:16)) break;
    const mate=m.n.mate;
    if(!mate || occupied.has(mate) || occupied.has(m.n)) continue;
    const b=extras.find(o=>o.n===mate);
    if(!b) continue;
    if(!place(m,false)) continue;
    if(!place(b,false)) {placed.pop();continue;}
    occupied.add(m.n);occupied.add(mate);
  }
  for(const m of extras) {
    if(placed.length>=named+(phone?3:16)) break;
    if(!occupied.has(m.n) && !m.n.mate && place(m,false)) occupied.add(m.n);
  }
  return placed;
}

const metric=new Map();
function measure(name,size,phone,hero) {
  const key=name+"|"+size+phone+hero;
  if(metric.has(key)) return metric.get(key);
  const ctx=document.createElement("canvas").getContext("2d");
  ctx.font=(hero?550:500)+" "+size+"px 'EB Garamond'";
  const limit=phone?(hero?218:171):hero?344:260;
  const parts=name.split(" ");
  let current=0,width=0,lines=1;
  for(let j=0;j<parts.length;j++){
    let l=ctx.measureText(parts[j]).width;
    if(j===parts.length-1) l+=phone?36:43;
    if(current && current+l>limit-8) {width=Math.max(width,current);current=0;lines++;}
    current+=l+size*.23;
  }
  const result={width:Math.ceil(Math.max(width,current))+10,lines};
  metric.set(key,result);
  return result;
}

export function typeset(m) {
  const {n,x,y,side,box:b,mark,size,alpha,print,hero,top,ht,text}=m;
  const ink=print?18+Math.round(alpha*46):19;
  return '<button data-id="'+escape(n.id)+'" data-side="'+side+'" aria-label="'+escape(n.e.name)+' '+n.e.lastSeen+
    '" class="'+(print?"name":"point")+(hero?" hero":"")+'" style="left:'+b.x+'px;top:'+b.y+'px;width:'+b.w+'px;height:'+b.h+
    'px;--ink:rgb('+ink+','+(ink+1)+','+(ink+1)+');--x:'+(x-b.x)+'px;--y:'+(y-b.y)+'px;--mark:'+mark+'px;--size:'+size+
    'px">'+glyph(n.e.type)+(print?'<span style="top:'+(top-b.y)+'px;height:'+ht+'px">'+text+'</span>':'')+'</button>';
}
