// All measurements are in CSS pixels. The same row function positions cloth,
// holes, printed numbers and the cord. No bitmap buffers or animation clock.
const round = x => Math.round(x * 10) / 10;
const point = (x, y) => `${round(x)},${round(y)}`;
const path = (d, fill, extra = "") => `<path d="${d}" fill="${fill}" ${extra}/>`;
const line = (d, color, width, extra = "") =>
  path(d, "none", `stroke="${color}" stroke-width="${width}" ${extra}`);
const disk = (x,y,r,fill) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const grad = (id, colors, vertical = false) => `<linearGradient id="${id}" ${vertical ? 'x2="0" y2="1"' : ''}>${
  colors.map(c => `<stop offset="${c[0]}%" stop-color="${c[1]}" stop-opacity="${c[2] ?? 1}"/>`).join("")
}</linearGradient>`;

function defs() {
  return `<defs>
  ${grad("twill",[[0,"#943411"],[1,"#ffae55"],[3,"#fb7629"],[5,"#c7440e"],[6,"#f97725"],[10,"#ff9032"],[37,"#ff8b26"],[70,"#ff7819"],[92,"#ed5711"],[95,"#ff8a2c"],[97,"#c4410f"],[99,"#fe812a"],[100,"#85270c"]])}
  ${grad("roll",[[0,"#882408"],[2,"#ff8931"],[4,"#ffd57c",.8],[7,"#ff8534",.5],[9,"#8c240d",.49],[13,"#ffae59",.12],[32,"#ffbd68",.15],[65,"#b94113",.13],[82,"#ffb343",.31],[96,"#ffe688",.19],[100,"#9e240d",.12]],true)}
  ${grad("metal",[[0,"#112d32"],[10,"#90a8a4"],[23,"#f9eada"],[36,"#a6b9ac"],[57,"#5e7472"],[82,"#344447"],[97,"#869389"],[100,"#152128"]],true)}
  ${grad("rim",[[0,"#fff6ce"],[24,"#ffc76b"],[40,"#de813d"],[55,"#793417"],[79,"#fcb259"],[100,"#fff0a9"]],true)}
  ${grad("fold",[[0,"#86200c",0],[29,"#701703",.64],[43,"#842008",.3],[51,"#ffd57c",.72],[77,"#feac4a",.29],[100,"#fb490d",0]],true)}
  ${grad("satin",[[0,"#773116"],[3,"#fd842b"],[30,"#ffb345"],[74,"#ff952b"],[98,"#fe690d"],[100,"#a53c0a"]])}
  <pattern id="weft" width="4" height="4" patternUnits="userSpaceOnUse">
    <path stroke="#701e03" opacity=".31" stroke-width=".7" d="M0 .5H4M0 2.5H4"/>
    <path stroke="#fff8bd" opacity=".36" stroke-width=".85" d="M1 0v2M3 2v2"/>
    <path stroke="#812906" opacity=".28" stroke-width=".7" d="M3 0v2M1 2v2"/>
  </pattern>
  <filter id="lift" x="-50%" width="210%" y="-40%" height="200%" color-interpolation-filters="sRGB">
    <feDropShadow dx="5" dy="11" stdDeviation="7" flood-color="#061422" flood-opacity=".56"/>
  </filter>
  </defs>`;
}

// A strand has a single cast shadow. Hatching follows the local normal around
// a sampled cubic, so its twist continues even round a tight bend.
function rope(pts, width = 10) {
  const [x, y, ...tail] = pts;
  const d = `M${x} ${y}C${tail.join(" ")}`;
  const samples = [[x,y]];
  for (let i = 0; i < tail.length; i += 6) {
    const [a,b] = samples.at(-1);
    const [p,q,r,s,u,v] = tail.slice(i,i+6);
    const n = Math.ceil((Math.hypot(p-a,q-b)+Math.hypot(r-p,s-q)+Math.hypot(u-r,v-s))/1.8);
    for (let j=1; j<=n; j++) {
      const t=j/n, k=1-t;
      const cubic = (A,B,C,D) => A*k*k*k + 3*B*k*k*t + 3*C*k*t*t + D*t*t*t;
      samples.push([cubic(a,p,r,u),cubic(b,q,s,v)]);
    }
  }
  let stitches="", sheen="", high="", low="", dist=0;
  for (let i=1; i<samples.length; i++) {
    const [a,b]=samples[i], [p,q]=samples[i-1];
    const len=Math.hypot(a-p,b-q);
    if (len < .01) continue;
    const dx=(a-p)/len, dy=(b-q)/len;
    const at=(f,g)=>point(a+width*(dx*f-dy*g),b+width*(dy*f+dx*g));
    high += (high ? 'L' : 'M')+at(0,-.18);
    low += (low ? 'L' : 'M')+at(0,.35);
    dist += len;
    if (dist>width*.42) {
      dist -= width*.42;
      stitches += `M${at(-.21,-.45)}Q${at(.15,-.24)} ${at(.21,.42)}`;
      sheen += `M${at(-.33,-.41)}Q${at(.03,-.2)} ${at(.11,.31)}`;
    }
  }
  return `<g stroke-linecap="round">
    ${line(d,"#061419",width+2,'transform="translate(1.2 3.2)" opacity=".55"')}
    ${line(d,"#b7a589",width)}${line(d,"#f7eed1",width*.88)}
    ${line(low,"#b5a889",width*.18,'opacity=".65"')}
    ${line(high,"#fffef1",width*.39)}
    ${line(stitches,"#897d69",width*.095,'opacity=".58"')}
    ${line(sheen,"#fffef8",width*.12)}
  </g>`;
}

function eye(x,y,r) {
  return disk(x+1,y+1,r*1.07,"#9d3d13") + disk(x,y,r,"url(#rim)") +
    disk(x,y,r*.77,"#883412") + disk(x,y+.5,r*.64,"#0b2b33");
}

function knot(x,y,k) {
  const d = arr => rope(arr.map((v,i)=> v*k+(i%2 ? y : x)), 11*k);
  return eye(x,y,k*14) +
    d([0,0, -25,-24,-53,-1,-32,13, -7,30,36,-32,48,-8, 63,20,16,18,4,3]) +
    d([0,1, -11,3,-27,17,-32,31, -37,42,-44,39,-46,48]) +
    d([12,0, 11,12,25,18,32,15, 44,12,41,36,53,34]) +
    d([-9,-11, -5,-21,8,-1,9,12, 10,22,-8,5,-13,-7]) +
    d([-2,-12, 14,-10,17,12,3,11]);
}

export function svg(w,h,body) {
  return `<svg class="drawing" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"
    width="100%" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">${defs()}${body}</svg>`;
}

// A flared, pinked end on a length of webbing. Gather the centre line
// and narrow both hems as the cloth approaches the selected eye.
function web(t, {x,top,bottom,half,endHalf,shoulder,join,target,reach,loose,wide}) {
  const shape = y => {
    const u = Math.min(1,Math.abs(y-join)/reach);
    const bend = loose ? 0 : 1-u*u*(3-2*u);
    const flare = Math.min(1,Math.max(0,(y-shoulder)/Math.max(8,(bottom-shoulder)*.22)));
    const breadth = half + (endHalf-half)*Math.sin(flare*1.57);
    const drift = Math.sin((y-top)/(bottom-top)*Math.PI*2) * half * .07 * (t%2 ? -1 : 1);
    return [x+(target-x)*bend+drift*(1-bend), breadth*(1-.66*bend)];
  };
  function edge(s,inset=0) {
    const pts = [];
    for(let i=0; i<180; i++) {
      const y=top+(bottom-top)*i/180;
      const [cx,r]=shape(y);
      pts.push(point(cx+s*(r-inset),y));
    }
    pts.push(point(x+s*(endHalf-inset),bottom));
    return pts;
  }
  const cut = [];
  const teeth=wide ? 44 : 18;
  for(let i=1; i<teeth*2; i++) cut.push(point(x-endHalf+endHalf*i/teeth,bottom-i%2*3));
  const outline = "M"+[...edge(-1),...cut,...edge(1).reverse()].join("L")+"Z";
  const clip = `band${t}`;
  const fill = id => path(outline,`url(#${id})`);
  let cloth=`<clipPath id="${clip}">${path(outline,"white")}</clipPath>`+
    fill("twill")+fill("roll");
  if (!loose) {
    const r = wide ? 32 : 14;
    cloth += `<g clip-path="url(#${clip})">`;
    for (const [sign,offset] of [[1,-.6],[-1,.7]]) {
      const cy=join+offset*r;
      cloth+=`<rect x="${target-800}" y="${cy-r}" width="1600" height="${r*2}"
        transform="rotate(${sign*(x>target ? -14 : 14)} ${target} ${cy})" fill="url(#fold)"/>`;
    }
    cloth+="</g>";
  }
  cloth += fill("weft");
  for (const s of [-1,1]) {
    const selvedge="M"+edge(s, Math.min(6,half*.14)).join("L");
    cloth+=line(selvedge,"#992906",2,'opacity=".65"')+line(selvedge,"#ffd78b",1.45,'stroke-dasharray="3 2"');
  }
  const seam=`M${x-endHalf+7} ${bottom-9}h${endHalf*2-14}`;
  cloth+=line(seam,"#ac4109",1.1,'stroke-dasharray="4 2"');
  return {cloth,shape};
}

// HTML over the drawing keeps labels selectable and buttons stationary.
export function place(x,y,w,h) {
  return `style="left:${x-w/2}px;top:${y-h/2}px;width:${w}px;height:${h}px"`;
}

function rail(w,y,pad) {
  return `<rect x="${pad}" y="${y}" width="${w-2*pad}" height="18" rx="8" fill="#071c23"/>
   <rect x="${pad}" y="${y-2}" width="${w-2*pad}" height="16" rx="7" fill="url(#metal)"/>`;
}

export function loom({w,wide,loose,reading,tapes,stops,rows,old,esc,fold,fullWidth}) {
  const n=tapes.length, big=wide && !reading;
  const side=big ? 46 : 8, step=(w-side*2)/n;
  const xs=tapes.map((_,i)=>side+(i+.5)*step);
  const top=31, half=Math.min(big ? 87 : 40,step*(big ? .294 : .326));
  const endHalf=Math.min(big ? 140 : 71,step*.453);
  const cap = reading && !wide;
  const single = stops.length===1;
  const focus = loose || single ? stops[0] : old;
  const first = rows.indexOf(focus);
  const base=big ? 102 : 82;
  const waist = loose ? (wide ? 342 : 213) : reading ? (wide ? 359 : 162) :
    single ? (big ? 193 : 157) : (big ? 257 : 216);
  const last = loose ? (wide ? 591 : 400) : single ? (reading ? (wide ? 412 : 199) : big ? 302 : 246) : waist;
  const oldY = reading ? (wide ? 192 : 101) : big ? 150 : 131;
  const end = loose ? (wide ? 744 : 536) : reading ? (wide ? 525 : 217) : big ? 421 : single ? 370 : 390;
  const endH = big ? (loose ? 130 : 98) : (cap ? 28 : 109);
  const h=loose ? (wide ? 786 : 671) : end + (big ? 19 : 16);
  const back=[],front=[],labels=[],runs=[];
  let xPrev, yPrev;
  const targets = stops.map(c=>{
    const group=xs.filter((x,i)=>tapes[i].stop===c);
    return group.reduce((a,b)=>a+b)/group.length;
  });
  const gather = !loose && stops.every(c=>{
    const indexes=tapes.map((t,i)=>t.stop===c ? i : -1).filter(i=>i>=0);
    return indexes.at(-1)-indexes[0]+1===indexes.length;
  });
  const stopY = j => waist-(single ? 0 : j*(cap ? 0 : big ? 10 : 12));
  const number = (x,y,c,cls) => labels.push(`<span class="date ${cls}" ${place(x,y,1,1)}>${c}</span>`);
  const punchY=(i,join) => {
    if (single) {
      if(i===first) return join;
      const above=join-(loose ? (big ? 74 : 58) : (big ? 55 : 39));
      const below=join+(loose ? (big ? 44 : 88) : (big ? 35 : 24));
      return i<first ? base+(above-base)*i/Math.max(1,first-1) :
        below+(last-below)*(i-first-1)/Math.max(1,rows.length-first-2);
    }
    const start = cap ? 79 : big ? 86 : 78;
    if(i===first) return oldY;
    if(first>=0 && i<first) return start+(oldY-start-(cap?8:big ? 42:28))*i/Math.max(1,first-1);
    return (first<0 ? start : oldY+ (cap ? 10 : 24))+
      (join-(cap?17:big?48:35)-(first<0 ? start : oldY+(cap?10:24)))*(i-first-1)/Math.max(1,rows.length-first-2);
  };

  for(const [i,t] of tapes.entries()) {
    const x=xs[i], j=stops.indexOf(t.stop), join=stopY(j);
    const bottom=end+(loose ? (i%2 ? (wide?29:18) : i===0 ? 1 : -9) : 0);
    const target = gather ? targets[j] : x;
    const reach = single ? (big?117:91) : (big?83:cap?48:65);
    const shoulder=bottom-endH-(cap ? 12 : 16);
    const band=web(i,{x,top,bottom,half,endHalf,shoulder,join,target,reach,loose,wide:big});
    back.push(`<g class="web" filter="url(#lift)">${band.cloth}</g><g class="rowMarks">`);
    const tab= Math.min(step-2,big?142:102);
    labels.push(`<button class="change" data-change="${i}" aria-label="Change ${esc(t.person.name)}" ${place(x,top+22,tab,48)}>Change <i></i></button>`);
    if (!cap) {
      const length=Math.max(...t.person.name.split(" ").map(s=>s.length));
      const sz=Math.min(big ? (loose ? 29 : 24) : 17, (endHalf*2-14)/(.59*length));
      const cls=`end ${n>3?'four':''} ${length>10?'long':''}`;
      labels.push(`<button class="${cls}" data-read="${esc(t.person.id)}" ${place(x,bottom-endH/2-3,endHalf*2,endH)}>
        <span>Latest <i></i></span><b style="font-size:${Math.max(12,sz)}px">${esc(t.person.name)}</b><strong>${t.latest}</strong></button>`);
    }
    // A chapter with two records still has only one punch.
    for (const [k,c] of rows.entries()) {
      const y=punchY(k,join), [cx,r]=band.shape(y);
      if(c===t.stop || (single && c===focus)) continue;
      const tick=Math.min(half*.21,c%5===0?12:6);
      const x0=cx-r*.75;
      const tickD=`M${point(x0,y)}h${tick}M${point(cx+r*.75,y)}h-${tick}`;
      back.push(line(tickD,"#732e0d",.9,'opacity=".68"'));
      if (t.holes.has(c)) {
        const radius=loose ? (big ? 6.2 : 3.02) : c===old ? (cap ? 5 : big ? 10 : 6.7) : cap ? .85 : big ? 1.8 : 1.06;
        back.push(eye(cx,y,radius));
      }
      if(loose && big && (c%5===0 || [276,277,279].includes(c))) number(cx+r*.49,y,c,"tick");
      if(!single && c===old && t.holes.has(c) && !cap) number(cx,y-(big ? 24:15),c,"vacant");
    }
    back.push("</g>");
    // The single-record tape shows its one eye before its cord joins the knot.
    if (!single && !cap && t.holes.size===1 && old && t.stop!==old) {
      const soleY=join-reach+(big?9:0);
      const [px]=band.shape(soleY);
      const [mx]=band.shape(join-36);
      const k=big ? 1 : .68;
      back.push(eye(px,soleY,k*13));
      number(x,soleY-(big?25:17),"Only "+t.stop,"only");
      front.push(rope([px,soleY, px,soleY+24,mx,join-28,target,join],k*8));
    }
    if (loose || !gather) {
      const [cx]=band.shape(join), scale=big ? 1 : .66;
      const ear=big ? 19 : 13;
      back.push(`<g class="pupil">${eye(cx,join,ear)}</g>`);
      number(cx,join-(big ? 45:30),t.stop,"print");
      const d=big ? 48 : 21;
      if (i>0 && single) {
        // The returning half of the loop travels behind alternating strips.
        const from=xPrev, to=cx, a=yPrev, b=join;
        const part=[from,a,from+d,a+2,to-d,b+d,to,b];
        (i%2 ? front : runs).push(`<g class="lace">${rope(part,scale*13)}</g>`);
      }
      xPrev=cx; yPrev=join;
    }
  }

  if (gather) {
    for(const [j,c] of stops.entries()) {
      const x=targets[j],y=stopY(j), k=Math.min(big ? 1.45 : cap ? .55 : reading ? .76 : .83, (Math.min(x,w-x)-6)/80);
      const len=Math.min(w*.42,k*97);
      front.push('<g class="tie">');
      front.push(rope([x,y, x-len,y-14*k,x-len,y+12*k,x,y+8*k, x+len,y+13*k,x+len,y-18*k,x,y],11*k));
      front.push(knot(x,y,k)+"</g>");
      number(x,y-36*k-(reading && wide ? 11 : 0),c,"cinch");
    }
  }
  if(loose && single) {
    const y=waist, x0=xs[0], x1=xs.at(-1);
    const size=wide ? 13 : 8;
    const u=wide ? 15 : 9;
    if(!wide) {
      const left=53,right=w-left, grab=614;
      runs.push(rope([x0,y, -24,y, 18,385, u,527, 6,567,10,grab,left,grab],size));
      front.push(rope([x1,y, w+8,y, w-14,336,w-u,466, w-6,547,w+4,grab,right,grab],size));
      labels.push(handle(w/2,grab,w-58));
    } else {
      const gap=fullWidth-w, grab=w+gap/2-20;
      const len=Math.min(408,gap-36);
      const left=grab-len/2+26,right=grab+len/2-26;
      runs.push(rope([x0,y, x0-169,y,34,534,71,570, 158,670,w-16,524,left,615],size));
      front.push(rope([x1,y, x1+61,y-23,w-72,525,w+gap*.59,509, fullWidth-24,492,fullWidth-24,632,right,615],size));
      labels.push(handle(grab,615,len));
    }
  }
  labels.unshift(`<div class="bar">${fold ? `<button class="fold" data-fold>${fold}</button>` : ""}<span>Sample names · staged threading</span></div>`);
  return {h, html:svg(w,h,rail(w,top+3,side/2)+runs.join("")+back.join("")+front.join(""))+labels.join(""), oldY};
}

function handle(x,y,w) {
  return `<button class="handle" data-pull ${place(x,y,w,68)}><i></i><span>Pull for the fewest chapters</span><i></i></button>`;
}

export function blank(w,wide) {
  const h=wide ? 755 : 658, y=wide ? 323 : 263;
  const cloth=[], front=[];
  const pad=wide ? w*.21 : w*.135;
  for (const [i,x] of [pad,w-pad].entries()) {
    const half=wide ? 86 : 35;
    const {cloth:band}=web(i,{x,top:22,bottom:h-95+i*55,half,endHalf:half*1.31,shoulder:h-224,
      join:0,target:x,reach:1,loose:true,wide});
    cloth.push(`<g filter="url(#lift)">${band}</g>`);
  }
  const side=wide ? 244 : Math.min(w*.43,175);
  const size=wide?15:10;
  front.push(rope([pad,25, pad-18,176,wide?w/2-side-140:5,y-36,w/2-side+21,y],size));
  front.push(rope([w-pad,25, w-pad+18,176,wide?w/2+side+140:w-5,y-36,w/2+side-21,y],size));
  front.push(rope([w/2-side+21,y, 16,y+29, w*.29,h-84,w*.52,h-98,
    w*.83,h-111,w-19,y+180,w/2+side-21,y],size));
  return {drawing:svg(w,h,rail(w,24,12)+cloth.join("")+front.join("")), y, side};
}

// Only an actual pull plays this short transition. Poses themselves are static.
// Keep a constant vertex count for each cut of cloth, including the hem.
export function tighten(before,after) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches ||
      !CSS.supports("d",'path("M0 0L1 1")') || !after.animate) return;
  const all=(root,selector)=>[...root.querySelectorAll(selector)];
  const duration=590;
  const timing={duration,easing:"cubic-bezier(.4,0,.22,1)"};
  const oldPaths=all(before,".web path");
  all(after,".web path").forEach((el,i)=>{
    const frame=node=>({d:`path("${node.getAttribute("d")}")`});
    el.animate([frame(oldPaths[i]),frame(el)],timing);
  });
  const earlier=all(before,".change,.end");
  all(after,".change,.end").forEach((el,i)=>{
    const from=earlier[i].style;
    el.animate([{left:from.left,top:from.top,width:from.width,height:from.height},
      {left:el.style.left,top:el.style.top,width:el.style.width,height:el.style.height}],timing);
  });
  for (const el of all(after,".tie,.cinch,.rowMarks,.web rect,.sources")) {
    el.animate([{opacity:0},{opacity:0,offset:.79},{opacity:1}],{duration:duration+80});
  }
  const waist=after.querySelector(".cinch").style;
  const art=after.querySelector(".drawing");
  const holes=all(before,".pupil");
  const dx=parseFloat(waist.left)-parseFloat(before.querySelector(".loom").style.width)/2;
  const dy=parseFloat(waist.top)-parseFloat(before.querySelector(".print").style.top);
  for(const loop of all(before,".lace")) {
    art.prepend(loop);
    loop.style.transformOrigin=`${parseFloat(waist.left)-dx}px ${parseFloat(waist.top)-dy+40}px`;
    loop.animate([{}, {transform:`translate(${dx}px,${dy}px) scaleX(.01)`}],timing).onfinish=()=>loop.remove();
  }
  all(before,".print").forEach((label,i)=>{
    const hole=holes[i];
    art.append(hole);
    after.querySelector(".loom").append(label);
    const x=parseFloat(waist.left)-parseFloat(label.style.left);
    const move=[{transform:"translate(0,0)"},{transform:`translate(${x}px,${dy}px)`}];
    for(const node of [label,hole]) node.animate(move,timing).onfinish=()=>node.remove();
  });
}
