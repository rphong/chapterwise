import {escape, clamp} from "./memory.js";
import {glyph} from "./marks.js";

const overlap = (a,b,p=0) => a.x < b.x+b.w+p && b.x < a.x+a.w+p && a.y < b.y+b.h+p && b.y < a.y+a.h+p;
const ruler=document.createElement("canvas").getContext("2d");
const widths=new Map();
function width(s,px,fig=false) {
  const font=(fig?"400 ":"550 ")+px+"px "+(fig?"'Old Standard TT'":"'EB Garamond'");
  const key=font+s;
  if(!widths.has(key)) {
    ruler.font=font;
    widths.set(key,Math.ceil(ruler.measureText(s).width));
  }
  return widths.get(key);
}
const options = {
  "-1":["b","t","r","l"],
  0:["t","l","b","r"], 1:["t","b","l","r"], 2:["b","t","r","l"], 3:["b","l","t","r"],
  4:["t","r","b","l"], 5:["b","r","l","t"], 6:["t","b","l","r"],
};
const desktop = ["r","t","b","b","l","l","r","r","b","l","r","l","l","r"];

function letters(L,px,phone) {
  const {e}=L.n, date=width(L.c,phone?16:18,true)+9;
  const max=phone?(L.rank===0?212:152):252;
  const full=width(e.name,px)+date;
  let lines=[e.name];
  if(full>max) {
    const parts=e.name.split(" ");
    let best=Infinity;
    for(let i=1;i<parts.length;i++) {
      const pair=[parts.slice(0,i).join(" "),parts.slice(i).join(" ")];
      const w=Math.max(width(pair[0],px),width(pair[1],px)+date);
      if(w<best) {best=w;lines=pair;}
    }
  }
  const w=Math.max(...lines.map((s,i)=>width(s,px)+(i===lines.length-1?date:0)))+6;
  return {lines,w,h:lines.length*(px+2)+2};
}

function cut(x,y,w,h) {
  // Taper each end of the paper reserve along the grain.
  return '<path d="M'+(x-1)+' '+(y-1)+'h'+(w+2)+'q13 '+(h*.5)+' 0 '+(h+2)+'h-'+(w+2)+'q-13 -'+(h*.5)+' 0 -'+(h+2)+'Z"/>';
}
function rangeFigures(P,v,free,taken) {
  const out=[];
  for(const [i,b] of P.bands.entries()) {
    const w=width(b.title,v.phone?16:18,true)+5,h=v.phone?18:20;
    const phi=v.phone?[49,50,52,56,71][i]:174;
    const r=(b.outer+b.inner)*.5;
    const visible=Math.hypot(Math.max(v.cx,v.w-v.cx),Math.max(v.cy,v.h-v.cy));
    if(v.project(b.inner)>visible) continue;
    let slot;
    for(const rad of [r,b.inner*.78+b.outer*.22,b.outer*.76+b.inner*.24]) {
      for(let j=0;j<90;j++) {
        const a=phi+Math.ceil(j/2)*(j%2?4:-4);
        const [x,y]=v.point(rad,a*Math.PI/180);
        const box={x:x-w/2,y:y-h/2,w,h};
        if(!free(box,3)) continue;
        slot={...box,b,rad}; break;
      }
      if(slot) break;
    }
    if(slot) {taken.push(slot);out.push(slot);}
  }
  return out;
}

// No state from the previous frame enters packing. The rectangular button
// includes both its light and its name. The same reservations work on flat paper.
export function arrange(P,v) {
  const {phone,w,h,z,focus}=v, pad=phone?12:20;
  const top=phone?116:32, bottom=h-(phone?193:24);
  const taken = phone?[]:[
    {x:0,y:0,w:Math.min(580,w*.55),h:124},{x:w-244,y:0,w:244,h:92},
    {x:0,y:h-116,w:500,h:116},{x:w-630,y:h-110,w:630,h:110}
  ];
  if(v.project(.035)<v.R*.47) {
    const r=Math.max(4,v.project(.024));
    taken.push({x:v.cx-r,y:v.cy-r,w:2*r,h:2*r});
  }
  const free=(rect,gap=1)=>Number.isFinite(rect.x+rect.y) && rect.x>=pad && rect.x+rect.w<=w-pad &&
    rect.y>=top && rect.y+rect.h<=bottom && !taken.some(other=>overlap(rect,other,gap));
  const rings=z===1 ? [] : rangeFigures(P,v,free,taken);
  const cap=phone?7:14;
  const candidates=[];
  for(const L of P.lights) {
    const [x,y]=v.point(L.r,L.angle);
    if(!(x>=pad+10 && x<=w-pad-10 && y>=top+10 && y<=bottom-10)) continue;
    const score=z>.91 && L.order>=0 ? -100+L.order :
      L.rank<cap ? -40+L.rank : Math.abs(L.r-focus)*22 + Math.log(1+L.i);
    candidates.push({...L,x,y,score});
  }
  candidates.sort((a,b)=>a.score-b.score||a.i-b.i);
  const placed=[], used=new Set();
  function put(L,label) {
    const {x,y,rank}=L;
    const px=phone ? (rank===0?24:rank===undefined||rank===5?18:19) : rank===0?36:rank<4?26:22;
    const d=label?letters(L,px,phone):{w:0,h:0};
    const gap=label?(rank===0?(phone?19:27):(phone?13:16)):0;
    const sides=options[rank]??options[-1];
    const order=phone && z===1 && (L.order===0||L.order===3) ? options[0] : phone?sides:[desktop[rank],...sides].filter(Boolean);
    for(const side of label?new Set(order):[""]) {
      const horiz=side==="l"||side==="r";
      let tx=horiz ? side==="l"?x-gap-d.w:x+gap : x-d.w/2;
      let ty=horiz ? y-d.h/2 : side==="t" ? y-gap-d.h : y+gap;
      if(!horiz) tx=clamp(tx-(phone && rank===5 ? 10 : 0),pad+2,w-pad-d.w-2);
      const left=clamp(x-22,pad,w-pad-44), up=clamp(y-22,top,bottom-44);
      const x0=Math.min(left,tx), y0=Math.min(up,ty);
      const box={x:x0,y:y0,w:Math.max(left+44,tx+d.w)-x0,h:Math.max(up+44,ty+d.h)-y0};
      if(!free(box,label?3:1)) continue;
      taken.push(box);used.add(L.n.id);
      placed.push({...L,box,px,side,tx,ty,d});
      return;
    }
  }
  for(const L of candidates) {
    if(placed.length>=(z===1 ? 5 : cap+(z>.12 ? (phone?2:5):0))) break;
    put(L,true);
  }
  if(z===1) rings.push(...rangeFigures(P,v,free,taken));
  else for(const L of candidates) if(!used.has(L.n.id) && (phone || L.i<185 || z>.35)) put(L,false);
  return {rings,placed};
}

export function typeset({placed,rings},phone) {
  const reserves=[],buttons=[];
  for(const L of placed) {
    const {n,x,y,tx,ty,d,side,box,px,rank}=L;
    const size=side ? (rank===0 ? phone?36:52 : phone?24:31) : phone?16:18;
    reserves.push('<circle cx="'+x+'" cy="'+y+'" r="'+(size*.52)+'"/>');
    let caption="";
    if(side) {
      reserves.push(cut(tx,ty,d.w,d.h));
      caption='<span class="caption" style="left:'+(tx-box.x)+'px;top:'+(ty-box.y)+'px;width:'+d.w+'px;font-size:'+px+'px;line-height:'+(px+2)+'px">'+
        d.lines.map(escape).join("<br>")+'<em>'+L.c+'</em></span>';
    }
    buttons.push('<button class="name'+(side?' named':'')+'" data-id="'+escape(n.id)+'" data-side="'+side+'" aria-label="'+escape(n.e.name)+'" style="left:'+box.x+'px;top:'+box.y+'px;width:'+box.w+'px;height:'+box.h+'px;--sx:'+(x-box.x)+'px;--sy:'+(y-box.y)+'px;--sz:'+size+'px">'+glyph(n.e.type)+caption+'</button>');
  }
  const figures=rings.map(({x,y,w,h,b})=>{
    reserves.push(cut(x,y,w,h));
    return '<span class="ring" style="left:'+x+'px;top:'+y+'px;width:'+w+'px;line-height:'+h+'px">'+b.title+'</span>';
  });
  document.getElementById("cuts").innerHTML=reserves.join("");
  document.getElementById("rings").innerHTML=figures.join("");
  document.getElementById("labels").innerHTML=buttons.join("");
}
