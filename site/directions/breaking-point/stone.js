// The drawing uses one shared profile for both sides of a cut.
function stream(seed) {
  return () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296);
}
const fixed = n => +n.toFixed(2);
const pts = path => path.map(p => p.map(fixed).join(",")).join(" ");
const poly = (path, color, attr = "") => '<polygon points="' + pts(path) + '" fill="' + color + '" ' + attr + '/>';
const line = (path, color, width) => '<polyline points="' + pts(path) + '" stroke="' + color + '" stroke-width="' + width + '" fill="none"/>';
const shift = (path,x,y) => path.map(([a,b]) => [a+x,b+y]);
const back = path => [...path].reverse();
const lerp = ([x,y],[u,v],t) => [x+(u-x)*t, y+(v-y)*t];

const paints = {
  heart: ["#496bff","#193ded","#0c22af"],
  west: ["#425cfa","#223fe7","#111e9a"],
  east: ["#2c56ff","#1434da","#06179c"],
  north: ["#5479ff","#2348fc","#132bd6"],
  front: ["#375bff","#1532da","#0b1991"],
  cut: ["#ffffff","#e8f6ff","#b1d8fe"],
  dark: ["#080e6d","#0b1a9a","#03094d"],
  blank: ["#537dff","#2344f7","#122dc8"],
  field: ["#e2edff","#f7fbff","#f0f8ff"],
  hollow: ["#081260","#0a21aa","#2448fc"],
};
const defs = '<defs>' + Object.entries(paints).map(([id,stops]) =>
  '<linearGradient id="'+id+'" x1="15%" x2="55%" y1="0%" y2="100%">'+stops.map((color,i)=>
    '<stop offset="'+ i*.5 +'" stop-color="'+color+'"/>').join("")+'</linearGradient>').join("") +
  [3,10,22].map(n=>'<filter id="blur'+n+'" x="-70%" width="240%" y="-90%" height="340%"><feGaussianBlur stdDeviation="'+n+'"/></filter>').join("") + '</defs>';

export function svg(w,h,art,cls="art") {
  return '<svg class="'+cls+'" viewBox="0 0 '+w+' '+h+'" preserveAspectRatio="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">'+defs+art+'</svg>';
}

// Short ridges between the main bends. Keep both end points so separate parts fit.
function split(path,r,grain=1) {
  const out = [path[0]];
  for(let j=1;j<path.length;j++) {
    const a=path[j-1], b=path[j], x=b[0]-a[0], y=b[1]-a[1];
    const len=Math.hypot(x,y);
    const n=Math.max(1,Math.ceil(len/6));
    for(let i=1;i<n;i++){
      const t=(i-.44+r()*.88)/n, d=(r()-.5)*grain*(r()<.15?6:2)/len;
      out.push([a[0]+x*t+y*d,a[1]+y*t-x*d]);
    }
    out.push(b);
  }
  return out;
}

// Each tooth has a broad table for its source date.
function teeth(a,b,n,depth,seed) {
  const r=stream(seed);
  const path=[a];
  const x=b[0]-a[0],y=b[1]-a[1], len=Math.hypot(x,y);
  for(let i=0;i<n;i++) {
    const h=depth*(.78+r()*.32);
    for (const [t,d] of [[.08,0],[.21,h*.78],[.28,h],[.72,h*.93],[.81,h*.7],[.95,0],[1,0]]) {
      const p=lerp(a,b,(i+t)/n);
      path.push([p[0]-y/len*d,p[1]+x/len*d]);
    }
  }
  return split(path,r,.78);
}

function shadow(path,depth,soft=10) {
  return poly(shift(path,depth*.44,depth*1.36),"#06104c",'filter="url(#blur'+soft+')" opacity=".39"')+
    poly(shift(path,depth*.17,depth*1.01),"#071360",'filter="url(#blur3)" opacity=".46"');
}

// Differences in facet angle make an exposed face much rougher than a sawn top.
function ridge(path,dx,dy,r,ice=false) {
  const colors=ice?["#85baff","#5f91f6","#f3fdff","#ddecff","#aacbfa","#bbd8ff"]:
    ["#061269","#1728b0","#1c36d3","#071589","#3650e8","#101f91"];
  let s=poly([...path,...back(shift(path,dx,dy))],colors[0]);
  for(let i=1;i<path.length;i++) {
    const a=path[i-1],b=path[i],c=[b[0]+dx,b[1]+dy],d=[a[0]+dx,a[1]+dy];
    const p=lerp(a,c,r()*.88);
    s+=poly([a,b,c,d],colors[Math.floor(r()*colors.length)],'opacity=".66"');
    s+=poly([a,b,p,d],r()<.6?"#0a0f64":"#ffffff",'opacity="'+fixed(r()*.26)+'"');
  }
  return s;
}

function plate(path,paint,depth,r,light=false,cast=true) {
  const dx=depth*.24;
  let out=cast?shadow(path,depth):"";
  out+=ridge([...path,path[0]],dx,depth,r,light);
  out+=poly(path,'url(#'+paint+')');
  const center=[0,1].map(i=>path.reduce((v,p)=>v+p[i],0)/path.length);
  for(let j=0;j<path.length;j++){
    const a=path[j],b=path[(j+1)%path.length];
    const p=lerp(a,center,r()*.028);
    out+=poly([a,b,p],r()<.65?"#c8f5ff":"#060e63",'opacity="'+fixed(r()*.4)+'"');
    if(r()<.22) out+=line([a,b],"#e3ffff88",r()*1.5);
  }
  return out+line([...path,path[0]],"#cadeff88",.85);
}

function dust(x,y,w,n,r) {
  let s="";
  for(let i=0;i<n;i++){
    const a=x+w*r(), b=y+(r()-.42)*r()*70,t=1+r()**3*6;
    const p=[[a,b],[a+t*.8,b-t],[a+t*1.4,b+.6*t],[a+t*.25,b+t*.5]];
    s+=poly(shift(p,1,2),"#000d5788")+poly(p,r()<.5?"#2c4cef":"#789cff")+poly(p.slice(0,3),"#e1faff88");
  }
  return s;
}

export function sculpture(phone,open,counts,breakAt) {
  const r=stream(937);
  const path = (...a)=>split(a,r);
  const [A,B,C,D,E,F]=phone?
    [[129,107],[261,107],[293,225],[375,260],[15,260],[97,225]]:
    [[495,151],[924,126],[1001,274],[993,307],[447,307],[422,286]];
  const top=teeth(A,B,counts[0],phone?7:14,1);
  const left=teeth(F,A,counts[2],phone?7:14,2);
  const right=teeth(B,C,counts[1],phone?7:14,3);
  const cut=teeth(E,D,counts[3],phone?10:19,4);
  const north=phone?path(A,[35,72],[15,20],[356,4],[373,53],B):
      path(A,[382,79],[422,27],[920,3],[1054,40],[999,93],B);
  const west=phone?path(F,[6,247],[-8,89],[24,82],A):
      path(F,[298,371],[126,384],[52,288],[92,112],[335,80],A);
  const east=phone?path(B,[365,69],[403,91],[385,246],C):
      path(B,[1099,67],[1369,116],[1392,246],[1278,341],[1119,318],C);
  const center=[...top,...right,...path(C,D),...back(cut),...path(E,F),...left];
  const plates=[[north,back(top),"north"],[west,back(left),"west"],[east,back(right),"east"]];
  const edge=phone?13:24;
  let s=shadow(center,edge,22);
  for (const [outer] of plates) s+=shadow(outer,edge,22);
  for (const [outer,joint,paint] of plates) s+=plate([...outer,...joint],paint,edge,r,false,false);
  s+=plate(center,"heart",edge,r,false,false);
  // Narrow dark channels, a lit lip and a pale core along each physical join.
  for(const joint of [top,left,right]){
    s+=line(shift(joint,1,2),"#a3d8ffbb",2)+line(joint,"#02075f",phone?2:3.5);
  }
  const bottom=shift(cut,0,open?(phone?112:108):(phone?101:94));
  const a=bottom[0], b=bottom.at(-1);
  if (open) {
    const high=shift(cut,0,phone?38:48);
    const low=shift(bottom,0,phone?35:44);
    s+=ridge(high,2,6,r)+poly([...cut,...back(high)],"url(#cut)")+line(high,"#3354e3",1.5);
    s+=shadow([...bottom,...back(low)],edge)+poly([...bottom,...back(low)],"url(#cut)");
    s+=line(bottom,"#fff",3);
    s+=line(low,"#97b8ff",3);
    s+=dust(E[0],phone?343:391,D[0]-E[0],phone?28:53,r);
    if (breakAt>0) {
      const [x,y]=lerp(E,D,breakAt/counts[3]);
      const m=phone?340:395;
      const end=bottom[0][1];
      s+=line([[x,y+5],[x,m-6],[x-6,m],[(D[0]+E[0])*.5,m]],"#364387",1);
      s+=line([[x,m+5],[x,end+(phone?35:44)]],"#364387",1);
    }
  } else {
    // A little of the page inside is already visible before the next bend.
    s+=ridge(cut,0,phone?14:11,r,true);
    s+=poly([...shift(cut,0,phone?10:9),...back(bottom)],"url(#cut)");
    s+=line(cut,"white",phone?2:3);
  }
  const lower=open?shift(bottom,0,phone?35:44):bottom;
  const Y=lower[0][1];
  const outer=phone?path(lower.at(-1),[392,Y+28],[366,open?494:475],[35,open?497:492],[-3,Y+59],lower[0]):
    path(lower.at(-1),[1160,Y-26],[1220,Y+15],[1124,open?564:518],[346,open?573:542],[245,Y+72],[284,Y+4],lower[0]);
  const front=[...lower,...outer];
  s=shadow(front,edge*1.25,22)+s+plate(front,"front",edge,r,false,false);
  s+=line(lower,"#f6feff",2.5);
  if(!open) {
    const l=phone?[[5,385],a,...cut.slice(0,7)]:[[276,413],[341,390],[408,404],a,...cut.slice(0,10)];
    const h=phone?[[387,387],b,D]:[[1186,401],[1111,374],[1053,397],b,D];
    for (const chain of [l,h]) {
      const jag=split(chain,r,3);
      s+=line(jag,"#daeaff77",5)+line(jag,"white",1.8);
    }
    if(!phone)s+=dust(303,404,119,19,r)+dust(1028,385,121,22,r);
  }
  return svg(phone?390:1440,phone?530:610,s);
}


// Miniatures in the catch. Leave material between adjacent entries in a group.
export function field(total,cols,attached=false,highlight=-1) {
  if(!total) return "";
  const rows=Math.ceil(total/cols),r=stream(593), gap=attached?.14:.82;
  let body="";
  for(let i=0;i<total;i++) {
    const x=i%cols*10+1+3*(1-Math.floor(i/cols)/rows);
    const y=Math.floor(i/cols)*10+1, h=3+r()*2;
    const k=gap+r()*1.3;
    const top=[[x+gap,y+k],[x+k+1,y+gap],[x+10-gap,y+gap+.6],[x+10-gap,y+8-k*.25],[x+8-k,y+10-gap],[x+gap,y+9-gap]];
    const face=i===highlight?"#ffe466":["#2949ea","#355aff","#1d37da","#132fc9","#557bff"][Math.floor(r()*5)];
    body+=poly(shift(top,.6,h),"#07106c")+poly(shift(top,0,1.8),"#0b1eac")+poly(top,face)+line(top.slice(0,3),"#a1d7ff",.35);
  }
  return '<svg class="pile" aria-hidden="true" preserveAspectRatio="none" viewBox="0 0 '+(cols*10+5)+' '+(rows*10+6)+'">'+body+'</svg>';
}

export function faces(phone,n) {
  const r=stream(78);
  if(phone){
    const edge=teeth([5,34],[385,34],n,13,34);
    const out=split([[385,34],[406,504],[362,555],[14,565],[-16,504],[5,34]],r);
    return svg(390,600,plate([...edge,...out],"cut",17,r,true));
  }
  const side=teeth([664,54],[664,633],n,-33,34);
  const other=shift(side,99,0);
  const l=split([[664,633],[128,658],[60,594],[42,63],[166,27],[664,54]],r);
  const q=split([[763,633],[1298,653],[1380,603],[1401,90],[1304,21],[763,54]],r);
  return svg(1440,720,plate([...side,...l],"heart",26,r)+plate([...other,...q],"cut",26,r,true)+dust(695,339,78,23,r));
}

export function bookEdge() {
  const r=stream(124);
  const left=split([[56,0],[41,65],[55,105],[22,215],[62,360],[18,473],[64,610],[50,730],[33,780]],r,3);
  const outer=[...left,[150,780],[150,0]];
  return svg(150,780,shadow(outer,16)+ridge(left,-16,4,r)+poly(outer,"#f8fbff")+line(left,"white",3));
}

export function uncut(phone) {
  const w=phone?390:1440,h=phone?700:800;
  const a=phone?[-160,250]:[75,318], b=phone?[612,216]:[1352,254];
  const top=[a,phone?[-84,91]:[333,62],phone?[529,67]:[1262,26],b];
  const base=shift([a,b],19,phone?379:386);
  const shape=[a,b,...back(base)];
  const light='<path fill="url(#hollow)" stroke="#5b80ff" stroke-width="3" d="'+(phone?
    'M-44 317 Q190 200 434 295 L434 547 Q184 640 -44 551 Z':
    'M329 411 C521 294 1030 258 1152 369 Q1206 444 1142 543 C1008 645 507 666 344 571 Q268 515 329 411Z')+'"/>';
  return svg(w,h,shadow(shape,40,22)+poly(shape,"url(#dark)")+poly(top,"url(#blank)")+line([a,b],"#87c7ff",3)+light);
}

// Tile the same dry pigment over every face, including the background.
export function pigment() {
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=256;
  const ctx=canvas.getContext("2d");
  if(!ctx) return;
  const pixels=ctx.createImageData(256,256),r=stream(765);
  for (let i=0;i<pixels.data.length;i+=4) {
    const v=r()*255;
    pixels.data.set([v,v,v,r()<.013?235:102],i);
  }
  ctx.putImageData(pixels,0,0);
  document.body.style.setProperty('--grain','url("'+canvas.toDataURL()+'")');
}


// A pulled-back group is a continuous casting with mottled grains.
// A colour key, never physical adjacency, identifies direct links in this view.
export function cluster(ids,selected,near) {
  const n=ids.length, r=stream(172);
  const w=480,h=273;
  const cols=Math.ceil(Math.sqrt(1.82*n)), rows=Math.ceil(n/cols);
  const centers=ids.map((id,i)=>{
    const row=Math.floor(i/cols), len=Math.min(cols,n-row*cols);
    return [(i%cols+.17+.66*r())*w/len,(row+.17+.66*r())*h/rows];
  });
  // Give the highlighted pieces room around the selection instead of grouping by filing order.
  const chosen=ids.indexOf(selected);
  if(chosen>=0){
    const pool=centers.slice().sort(([x,y],[u,v])=>Math.hypot(x-w*.5,y-h*.5)-Math.hypot(u-w*.5,v-h*.5));
    centers[chosen]=pool.shift();
    const positions=ids.map((id,i)=>i).filter(i=>i!==chosen);
    positions.sort((a,b)=>Number(near.has(ids[b]))-Number(near.has(ids[a])));
    for(const i of positions) {
      const j=near.has(ids[i])?Math.min(Math.floor(r()*near.size*1.8),pool.length-1):0;
      centers[i]=pool.splice(j,1)[0];
    }
  }
  const outline=split([[0,19],[40,0],[w-25,0],[w,17],[w,h-22],[w-31,h],[20,h],[0,h-20],[0,19]],r,2.6);
  let body=shadow(outline,16)+ridge(outline,3,17,r)+poly(outline,"url(#heart)");
  body+='<clipPath id="edge"><polygon points="'+pts(outline)+'"/></clipPath><g clip-path="url(#edge)">';
  for(const [i,[x,y]] of centers.entries()) {
    let cell=[[0,0],[w,0],[w,h],[0,h]];
    for(const [j,[u,v]] of centers.entries()){
      if(i===j)continue;
      const dx=u-x,dy=v-y;
      if (Math.abs(dx)>w/cols*4||Math.abs(dy)>h/rows*4)continue;
      const offset=(u*u+v*v-x*x-y*y)/2;
      const d=([a,b])=>a*dx+b*dy-offset;
      const next=[];
      for(let m=0;m<cell.length;m++) {
        const p=cell[m],q=cell[(m+1)%cell.length],a=d(p),b=d(q);
        if(a<=0)next.push(p);
        if((a<0)!==(b<0))next.push(lerp(p,q,a/(a-b)));
      }
      cell=next;
    }
    const linked=near.has(ids[i]);
    const color=i===chosen?"#ffe667":linked?"#a9e7ff":r()<.5?"#010071":"#7fcaff";
    body+=poly(cell,color,'opacity="'+(linked||i===chosen?1:fixed(.05+r()*.22))+'"');
    if(linked) body+=line([...cell,cell[0]],"#2750d2",1.2);
    if(i===chosen) body+=line([...cell,cell[0]],"#fff",2.5);
  }
  return svg(490,310,'<g transform="translate(3,4)">'+body+'</g></g>',"pile");
}
