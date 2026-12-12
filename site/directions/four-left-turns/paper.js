import {addr,esc} from "./walk.js";

// Irregular split loops, with broken ridges and a small whorl.
function ridges(emit) {
  for (let i=0;i<17;i++) {
    const r=3+i*2.63;
    const p=[];
    for(let j=0;j<=128;j++) {
      const a=(j/128)*2*Math.PI + Math.sin(i*.71)*1.8;
      const x=Math.sin(a)*r*(.83+.06*Math.sin(3*a+i*.32)) + 1.7*Math.sin(a*4+.4*i);
      const y=-Math.cos(a)*r*1.14+Math.sin(a*2)*3;
      const cut=(x+2*y>55 && i%4===1) || (y>25 && x< -7 && i%3===2);
      p.push((j===0||cut?"M":"L")+x.toFixed(1)+" "+y.toFixed(1));
    }
    emit(p.join(""),1.66+Math.sin(i*3)*.38);
  }
}

export function inkTexture(){
  const stamp=document.createElement("canvas");
  stamp.width=300;stamp.height=348;
  const ctx=stamp.getContext("2d");
  ctx.scale(3,3);ctx.translate(50,58);
  ridges((path,width)=>{ctx.lineWidth=width;ctx.stroke(new Path2D(path));});
  return stamp;
}

export function print(f){
  let lines="";
  ridges((path,width)=>{lines+='<path stroke-width="'+width+'" d="'+path+'"/>';});
  return '<svg viewBox="-50 -58 100 116" class="print" role="img" aria-label="Blue thumbprint at '+addr(f)+'"><g fill="none" stroke="currentColor">'+lines+'</g></svg>';
}

// Compress the distant folds towards the rollers. Every lip belongs to a
// particular intervening row. The marked ones project past both edges.
export function roll(s) {
  const pos = s.pos;
  const y=k=>350+Math.sign(k)*((Math.abs(k)<.5)?Math.abs(k)*352:176+187*(1-Math.exp(-.195*(Math.abs(k)-.5))));
  const width=k=>208+24*Math.exp(-.33*Math.abs(k));
  let rows="";
  for (let i=Math.max(1,Math.floor(pos)-16);i<=Math.min(s.strip.length,Math.ceil(pos)+16);i++) {
    const f=s.strip[i-1], k=i-pos;
    const marked=s.marks.includes(i);
    const a=y(k-.5), b=y(k+.5);
    const w=width(k)+(marked?16:0), h=Math.min((b-a)*.37,marked?19:8);
    const c=k<0?-1:1;
    const edge=c<0?b:a,tail=c<0?a:b;
    rows+='<g data-ridge="'+esc(f.id)+'">'+
      '<path fill="url(#'+(Math.abs(k)<=.5?"sheet":"paper")+')" d="M'+(250-w)+' '+edge+' H'+(250+w)+' l-9 '+(tail-edge)+' h'+(-2*w+18)+' Z"/>'+
      '<path fill="url(#'+(marked?"foil":"pleat")+')" d="M'+(250-w)+' '+edge+' H'+(250+w)+' l-8 '+(c*h)+' h'+(-2*w+16)+' Z"/>'+
      '<path stroke="#fff6c6" stroke-width="1.2" d="M'+(250-w)+' '+edge+'h'+(2*w)+'"/>';
    if(b-a>15 && Math.abs(k)>.5 && Math.abs(k)<3.5) rows+='<text x="250" y="'+((a+b)/2+6)+'" text-anchor="middle" fill="#593d1e" font-size="17">'+addr(f)+'</text>';
    rows+='</g>';
  }
  return `<svg class="roll" viewBox="0 0 500 700" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id="paper" x2="0" y2="1"><stop stop-color="#985632"/><stop offset=".35" stop-color="#ffe28d"/><stop offset=".91" stop-color="#f9bd4e"/><stop offset="1" stop-color="#fffcca"/></linearGradient>
      <linearGradient id="sheet" x2="0" y2="1"><stop stop-color="#ecae47"/><stop offset=".12" stop-color="#ffe68f"/><stop offset=".87" stop-color="#fff5bc"/><stop offset="1" stop-color="#f6cc6a"/></linearGradient>
      <linearGradient id="pleat" x2="0" y2="1"><stop stop-color="#ffc750"/><stop offset=".25" stop-color="#da7a22"/><stop offset="1" stop-color="#864126"/></linearGradient>
      <linearGradient id="foil" x2="0" y2="1"><stop stop-color="#51c8f5"/><stop offset=".34" stop-color="#174be1"/><stop offset=".9" stop-color="#09277c"/><stop offset="1" stop-color="#071857"/></linearGradient>
    </defs>${rows}</svg>`;
}

export function folded(walk) {
  const list=walk.path.slice().reverse();
  return '<div class="tunnel" style="--open:'+walk.fold+'">'+list.map((s,i)=>{
    const scale=(1-i/(list.length+.85))**1.07;
    return '<div class="hoop" style="--i:'+i+';--scale:'+scale+';--lean:'+(i%2?1:-1)+'"><span>'+addr(s.f)+'</span>'+
      (i===list.length-1?print(s.f):'')+'</div>';
  }).join("")+'</div>';
}
