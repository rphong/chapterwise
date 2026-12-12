import {ends} from './ledger.js';

const mix=(a,b,t)=>a+(b-a)*t;
export const between=(p,r,t)=>({x:mix(p.x,r.x,t),y:mix(p.y,r.y,t)});
const xy=p=>`${p.x} ${p.y}`;
const line=(a,b)=>`M${xy(a)} L${xy(b)}`;
const stops=colors=>colors.split(' ').map((c,i,all)=>`<stop offset="${i/(all.length-1)}" stop-color="#${c}"/>`).join('');
const grad=(id,colors,extra='x2="0" y2="1"')=>`<linearGradient id="${id}" ${extra}>${stops(colors)}</linearGradient>`;
const defs=`<defs>
  ${grad('satin','400940 822055 59124a 441036 360d38 501040 822452 fa8277')}
  ${grad('turn','27042a 4d0b30 db4966 ffaa78 970f45 480d36','x1="0" x2="1"')}
  ${grad('rainbow','fff9c9 ff7486 ffa546 fff8a6 77ffdf 80c2ff e59bff fffce5','x2=".86" y2=".4"')}
  ${grad('flat','fffba4 d0ffef fffbf2 fff6c0 ffb6ae','x2=".7" y2="1"')}
  ${grad('metal','762239 fcf6de ffffff aeefd7 467d9a 362042 f97336 ffe796 ffffff cb5535 5f1637')}
  <radialGradient id="dew" cx=".51" cy=".39" r=".62">
    <stop stop-color="#fff" stop-opacity=".05"/><stop offset=".46" stop-color="#fdd182" stop-opacity=".22"/>
    <stop offset=".68" stop-color="#fffae6" stop-opacity=".63"/><stop offset=".78" stop-color="#ff9969"/>
    <stop offset=".88" stop-color="#ae445a"/><stop offset=".93" stop-color="#ffeb99"/><stop offset="1" stop-color="#fffefa"/>
  </radialGradient>
  <g id="bead"><circle r="1" fill="url(#dew)" stroke="#aa4a47" stroke-width=".048"/>
    <ellipse cx="-.32" cy="-.57" rx=".4" ry=".17" transform="rotate(-22 -.32 -.57)" fill="#fff"/>
    <circle cx=".42" cy="-.59" r=".1" fill="#fff"/>
    <path d="M-.42 .66 Q.37 1 .71 .26" fill="none" stroke="#a3ffff" stroke-width=".145"/></g>
  <path id="glint" fill="#fff" d="M0 -1 Q.028 0 1 0 Q.028 .035 0 1 Q-.04 .035 -1 0 Q-.04 -.03 0 -1"/>
</defs>`;
function seed() {
  let n=736511;
  return ()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
}
function glass(p,r,kind='bead') {
  return `<use href="#${kind}" transform="translate(${xy(p)}) scale(${r})"/>`;
}
function rim(start,end,i,wet,small) {
  const random=seed(), dx=end.x-start.x, dy=end.y-start.y;
  const len=Math.max(Math.hypot(dx,dy),1), angle=Math.atan2(dy,dx)*180/Math.PI;
  const h=(small?4.9:6.7)*(wet?1:.5);
  const id='w'+i;
  let s=`<g transform="translate(${xy(start)}) rotate(${angle})">
   ${grad(id,'7b2742 ffe2a5 ffffff 99fff4 468aa8 361434 7d365c ff9928 fff099 ffffff 802635',
      `gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${-h}" y2="${h}"`)}
   <path d="M0,0H${len}" stroke="#b03625" opacity=".29" stroke-width="${h*2+2}" transform="translate(1 2)"/>
   <path d="M0,0H${len}" stroke="url(#${id})" stroke-width="${h*2}" stroke-linecap="round"/>`;
  if(wet) {
    const d=i===0?-1:1;
    for(const [from,to] of [[.01,.48],[.39,.85],[.77,1]]) {
      const mid=(from+to)*.5*len;
      s+=`<path d="M${from*len} ${-d*h} Q${mid} ${-d*h*(2.65+random())} ${to*len} ${-d*h} Z"
      fill="url(#rainbow)" stroke="#fffadd" stroke-width=".8" opacity=".88"/>`;
    }
    const drops=small?11:18;
    for(let n=0;n<drops;n++) {
      const x=(n+random())/drops*len,y=h*(.78+random()*.48);
      s+=glass({x,y},h*(.32+random()**3*.98));
    }
    for(const t of [.22,.68,.86]) s+=glass({x:len*t,y:-h*.65},h*2.35,'glint');
  }
  return s+'</g>';
}
function ribbon({cx,span,band,small}) {
  const h=small?24:33, w=span*.29+(small?48:67);
  return `<g transform="translate(${cx} ${band})"><g id="thread">
    <path d="M${-w+34} 22 Q${-w+18} 38 ${-w-16} 27 L${-w-6} 7 L${-w-19} -14 Q${-w+15} 0 ${-w+37} -20Z"
      fill="url(#turn)" stroke="#852349"/>
    <path d="M${w-28} ${-h} Q${w-9} ${-h+9} ${w+12} ${-h-18} L${w+9} -8 L${w+26} 0 Q${w} ${h+3} ${w-31} ${h-3}Z"
      fill="url(#turn)" stroke="#7f2448"/>
    <path d="M${-w} ${-h+5} Q${-w} ${-h-4} 0 ${-h} Q${w} ${-h+4} ${w} ${-h-4}
      L${w} ${h-6} Q${w} ${h+4} 0 ${h} Q${-w} ${h-4} ${-w} ${h+4}Z"
      fill="url(#satin)" stroke="#4a072c"/>
    <path d="M${-w+2} ${-h+6} Q${-w+4} ${-h} 0 ${-h+3} T${w-1} ${-h+1}"
       fill="none" stroke="#ffbcac" opacity=".7" />
  </g></g>`;
}
function strings(g,i) {
  const [a,b]=ends[i], {p,water,small}=g;
  if(i!==2) return '';
  let s='';
  for(const t of [.07,.22,.38,.71,.89,.96]) {
    const v=between(p[a],p[b],t);
    const h=water-v.y;
    if(h<2) continue;
    const pull=Math.exp(-h/21), width=pull*43+1;
    if(h<49) s+=`<path d="M${v.x-width} ${v.y} q${width*1.12} 3 ${width*.95} ${h*.52} Q${v.x} ${water} ${v.x-32} ${water}
       h64 Q${v.x} ${water} ${v.x+width*.05} ${water-h*.48} Q${v.x} ${v.y} ${v.x+width} ${v.y}Z"
       fill="url(#rainbow)" opacity=".72" stroke="#fff9ae"/>`;
    else {
      const r=(small?6:9)*(1+.43*Math.cos(t*20));
      s+=`<path d="M${v.x-r} ${v.y+3} q${r*1.5} 2 ${r*.26} ${1.8*r} h${1.48*r} Q${v.x} ${v.y+4} ${v.x+r} ${v.y+3}"
        fill="url(#dew)"/>`+glass({x:v.x,y:v.y+2.3*r},r);
    }
  }
  return s;
}
export function bare({cx,water,w,small}) {
  const rx=Math.min(w*.45,325), ry=small?132:167;
  const loop=`M${cx} ${small?83:-15} V${water-ry*2-35} c0 38 -30 34 -49 37
    C${cx-rx*1.35} ${water-ry*1.84} ${cx-rx*1.27} ${water-8} ${cx} ${water}
    C${cx+rx*1.27} ${water-8} ${cx+rx*1.35} ${water-ry*1.84} ${cx+49} ${water-ry*2+2}
    q-42 -5 -42 -40 V${small?83:-15} ${small?'q-4 -13 -7 0':''}`;
  return defs+['#773849','#fff9d3','#72e1ee','#552952','#ff9a36','#ffffff'].map((c,i)=>
    `<path d="${loop}" stroke="${c}" stroke-width="${12-i*2}" fill="none"/>`).join('')+
    glass({x:cx-rx*.89,y:water-ry*1.37},23,'glint')+glass({x:cx+rx*.68,y:water-ry*.23},19,'glint');
}
export function frame(g,cast,flat) {
  const {p,small,bend,fan}=g;
  const sides=ends.map(([a,b],i)=>rim(p[a],p[b],i,cast.pairs[i].length,small)+strings(g,i));
  let top='', bottom=defs;
  if(g.tabs.length>1) for(const {tip,f} of g.tabs) {
    if(f===cast.picked) continue;
    const d=`M${xy(p[1])} Q${tip.x-51} ${tip.y-21} ${xy(tip)} Q${tip.x+48} ${tip.y-21} ${xy(p[2])}`;
    bottom+=`<path d="${d}" fill="none" stroke="#974246" stroke-width="4"/>
      <path d="${d}" fill="none" stroke="url(#rainbow)" stroke-width="3"/>`;
  }
  if(!cast.picked) {
    bottom+=sides[0]+ribbon(g)+sides[1]+sides[2];
  } else {
    if(flat) bottom+=`<polygon points="${p.map(xy).join(' ')}" fill="url(#flat)" stroke="#762033"/>`;
    if(bend && !flat) {
      bottom+=sides.join('');
      top=`<g opacity=".51">${ends.map(([a,b])=>`<path d="${line(p[a],p[b])}" stroke="#8b5f63" stroke-width="6"/>
          <path d="${line(p[a],p[b])}" stroke="url(#rainbow)" stroke-width="4"/>
          <path d="${line(p[a],p[b])}" stroke="#fff" stroke-width="1.5"/>`).join('')}</g>`;
    } else top+=sides.join('');
  }
  return [bottom,top];
}

// Sky reflections in a short, rippled stretch of the bath.
export function waterSurface(canvas,{w,h,water,cx,span,p,small,empty}) {
  const depth=h-water;
  const ratio=Math.min(2,devicePixelRatio,4096/w,4096/depth);
  canvas.width=Math.round(w*ratio);
  canvas.height=Math.round(depth*ratio);
  canvas.style.height=depth+'px';
  const ctx=canvas.getContext('2d');
  ctx.scale(ratio,ratio);
  const rng=seed();
  const t=ctx.createLinearGradient(0,0,0,depth);
  ['#fffebc','#ff8b20','#ff670c','#ff821b','#ffaf43','#ff7e19'].forEach((c,i)=>t.addColorStop([0,.035,.16,.43,.79,1][i],c));
  ctx.fillStyle=t;ctx.fillRect(0,0,w,depth);
  for(let j=0;j<440;j++){
    const x=rng()*w,y=rng()**3*depth,len=rng()**2*130+5;
    ctx.fillStyle=j%3?'#fffba4':'#bb2415';
    ctx.globalAlpha=(1-y/depth)**3*rng()*.59*(small&&!empty?Math.exp(-y/15):1);
    ctx.beginPath();ctx.ellipse(x,y,len,1+rng()*1.3,0,0,Math.PI*2);ctx.fill();
  }
  const shadow=ctx.createRadialGradient(cx,depth*.72,0,cx,depth*.72,Math.min(590,w*.7));
  shadow.addColorStop(0,'#ffcc67');shadow.addColorStop(1,'#ffcc6700');
  ctx.globalAlpha=.91;
  ctx.fillStyle=shadow;ctx.fillRect(0,0,w,depth);
  const base=p?p[1].y:water;
  for(let i=0;i<depth;i++){
    const spread=Math.max(0,1-i/(depth*.9));
    ctx.globalAlpha=(small&&!empty?.12:.28)*spread*spread;
    const dx=empty ? Math.min(w*.45,325)*Math.sqrt(1-((i-depth*.57)/(depth*.57))**2):span*(.5-.39*i/depth);
    for(const sign of [-1,1]){
      const jitter=3*Math.sin(i*.49)+Math.sin(i*.23)*19+(rng()-.5)*i;
      const x=cx+sign*dx+jitter;
      ctx.fillStyle=rng()<.45?'#fffde0':'#ac2341';
      ctx.fillRect(x, i, rng()*32+5,2);
    }
  }
  for(const sign of [-1,1]) {
    const x=cx+sign*span*.47;
    for(let i=0;i<10;i++) {
      ctx.lineWidth=rng()*2+.5;
      ctx.strokeStyle=i%3?'#fffdb7':'#981b2f';
      ctx.globalAlpha=(.71-i*.052)*(small&&!empty?.48:1);
      ctx.beginPath(); ctx.ellipse(x, (water-base)*.15+10, 29+i*(small?15:33), 3+i*i*.51,0,rng()*3,rng()*4+3); ctx.stroke();
    }
  }
  if (small && !empty) {
    const veil=ctx.createLinearGradient(0,0,0,depth);
    veil.addColorStop(0,'#ffb95100');veil.addColorStop(.12,'#ffb451d8');veil.addColorStop(1,'#ffb45100');
    ctx.globalAlpha=1;
    ctx.fillStyle=veil;ctx.fillRect(0,0,w,depth);
  }
  ctx.globalAlpha=1;
  ctx.fillStyle='#fffbcc';ctx.fillRect(0,0,w,2);
}
