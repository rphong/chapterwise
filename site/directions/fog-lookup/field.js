import { seed, clamp, mix, ease, related } from "./memory.js";

// The lens looks down +Z. Anchors put important names in clear air at their
// true depth. A dolly changes the apparent separation of everything else.
const overview=[
  [.226,.607,"below"],[.728,.299,"above"],[.426,.214,"above"],[.857,.503,"below"],
  [.639,.692,"below"],[.128,.329,"above"],[.438,.768,"right"],[.798,.776,"right"]
];
const portrait=[
  [.265,.551,"below"],[.752,.294,"above"],[.19,.318,"above"],[.789,.669,"below"],
  [.57,.815,"left"]
];
const reading=[
  [.612,.502,"below"],[.855,.298,"above"],[.71,.222,"above"],[.877,.617,"below"],
  [.698,.757,"below"],[.536,.284,"above"]
];
const closeup=[
  [.128,.269,"below"],[.805,.205,"above"],[.305,.152,"above"]
];
const screen=(p,z,ar)=>[(p[0]-.5)*ar*z,(p[1]-.5)*z,z];
const at=(p,ar)=>[p[0]/p[2]/ar+.5,p[1]/p[2]+.5];
const blend=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t));
const modified=(n,key)=>seed(n.id+key);

function home(n,phone) {
  const t=modified(n,"t"),s=modified(n,"s"),u=modified(n,"u");
  // Long elliptical banks narrowing to the vanishing point. Older lights
  // collect towards the centre. A few silhouettes break out of the stream.
  const theta=t*Math.PI*2+.58;
  const r=(.17+.84*Math.pow(s,.68))*(1-.47*clamp((n.z-2.05)/5));
  const x=r*Math.cos(theta), y=r*Math.sin(theta);
  const p=phone?[.50+.445*x+.08*y,.465+.345*y-.09*x]:[.55+.479*x,.47+.343*y-.139*x];
  if(u<.22) return [.022+.956*s,.136+.714*t];
  return [clamp(p[0],.03,.97),clamp(p[1],.102,.854)];
}

export function layout(sky,w,h,{entry,via,matches,asking}) {
  const phone=w<760, ar=w/h, finding=!!matches;
  const searchSlots=phone ? [
    [.228,.296,"below"],[.693,.241,"above"],[.789,.422,"below"],[.357,.182,"above"]
  ] : [[.605,.49,"below"],[.835,.249,"above"],[.796,.681,"below"],[.512,.263,"above"],[.88,.49,"below"]];
  const slots=finding ? searchSlots : phone ? (entry?closeup:portrait) : (entry?reading:overview);
  const lead=finding ? matches[0] : entry ?? sky?.first;
  const rank=lead ? related(sky,lead) : [];
  const importance=o=>Math.log(2+o.count)*Math.sqrt(1+o.n.w)/(1+o.n.e.name.length*.035);
  rank.sort((a,b)=>importance(b)-importance(a));
  const ends=rank.map(o=>o.n);
  if(via && ends.includes(via)) ends.unshift(...ends.splice(ends.indexOf(via),1));
  // Keep the entire front plane in front of the lens even on a trip
  // to the back of the volume, including ties to today's names.
  const camera=entry ? .53+.58*(1-Math.exp(-(entry.z-2.05)*.93)) : 0;
  const labels=[], nodes=new Map(), arcs=[];
  const pins=new Map(), hits=new Set(matches);
  let index=0;
  for(const n of (finding ? matches : [lead,...ends]).filter(Boolean)) {
    if(index>=slots.length) break;
    if(index && !finding && n!==via && n.e.name.length>(phone?20:27)) continue;
    const pin=slots[index++];
    pins.set(n,pin);
    if(!asking)labels.push({n,side:pin[2],index:index-1});
  }
  for(const n of sky?.list ?? []){
    const pin=pins.get(n);
    const p=home(n,phone), active=hits.has(n);
    let z=n.z-camera;
    if(pin || finding){
      const q=pin ?? (phone?[p[0],.104+p[1]*.39]:[.441+p[0]*.55,.072+p[1]*.83]);
      [p[0],p[1]]=q;
    } else if(entry && entry.links.has(n.id)){
      // Keep the fan of ties within the exposed part of the volume.
      const q=modified(n,"fan")*Math.PI;
      const r=.73+.29*modified(n,"radius");
      if(phone) {p[0]=.18+.76*r*Math.sin(q); p[1]=.205-.113*r*Math.cos(q);}
      else {p[0]=.56+.405*r*Math.sin(q);p[1]=.50-.36*r*Math.cos(q);}
    } else if(entry) {
      // Unpinned lights keep their world position as the camera passes.
      const f=n.z/Math.max(.09,z);
      p[0]=(p[0]-.5)*f+.5;p[1]=(p[1]-.5)*f+.5;
    }
    const important=pin || active;
    // Keep the full hit set illuminated, sharing the exposure of a wide search.
    const energy=active && !pin ? Math.min(1,Math.sqrt(4/hits.size)) : 1;
    const power=n===lead?(active?4.7:2.86):important?(active?3.35*energy:2.15):entry?.links.has(n.id)?1.22:
      (.53+modified(n,"power")*.89)*(finding?.14:entry?.47:1);
    const size=n===lead?(active?.033:.019):important?(active?.013+.008*energy:.015):.003+.009*modified(n,"size")**2;
    const point=screen(p,z,ar);
    point[2]=n.z;
    nodes.set(n.id,{n,point,power,size,warm:active || n===entry?1:1-clamp((n.z-2.05)/3.4),kind:active && !pin && hits.size>10?0:important?2:0});
  }
  if(!finding && lead) {
    for(let i=1;i<labels.length;i++) arcs.push({a:lead,b:labels[i].n,rank:i});
    if(entry){
      for(const b of ends) if(!pins.has(b)) arcs.push({a:lead,b,rank:0});
    } else {
      // The finer network hangs behind the primary fan. Limit crossings
      // at the hub and only keep genuine edges with short projections.
      let count=0;
      const used=new Map();
      for(const {a,b} of sky.edges){
        if(a===lead||b===lead||(used.get(a)||0)>3||(used.get(b)||0)>3) continue;
        const [x,y]=at(nodes.get(a.id).point,ar),[u,v]=at(nodes.get(b.id).point,ar);
        const d=Math.hypot((x-u)*ar,y-v);
        if(d<.036 || d>(phone?.185:.32))continue;
        used.set(a,(used.get(a)||0)+1);used.set(b,(used.get(b)||0)+1);
        arcs.push({a,b,rank:-1});
        if(++count===(phone?65:132))break;
      }
    }
  }
  const phase=sky ? Math.log1p(sky.ages.size)*.32 : .53;
  return {w,h,phase,ages:sky?.ages,ar,phone,entry,lead,finding,asking,labels,arcs,nodes,camera};
}

const distance=(a,b,w,h)=>Math.hypot((a[0]-b[0])*w,(a[1]-b[1])*h);
export function field(plan,{from,t,reveal,eye,moving}){
  const {w,h,phone,ar,lead,entry,labels,finding,asking}=plan;
  const camera=from?mix(from.camera,plan.camera,t):plan.camera;
  const phase=from?mix(from.phase,plan.phase,t):plan.phase;
  const rush=from?Math.sin(t*Math.PI):0, points=[], lines=[], positions=new Map(), paths=[];
  const add=(p,r,power,warm,kind,dx=0,dy=0,dz=1)=>points.push(p[0],p[1],p[2],dx,dy,dz,r,power,warm,kind);
  for(const [id,node] of plan.nodes){
    const before=from?.nodes.get(id);
    const p=before ? blend(before.point,node.point,t) : node.point.slice();
    p[2]-=camera;
    if(p[2]<.32) continue;
    positions.set(id,p);
    const flux=before?mix(before.power,node.power,t):node.power*(from?ease(t):1);
    const r=before?mix(before.size,node.size,t):node.size;
    const warm=before?mix(before.warm,node.warm,t):node.warm;
    const kind=before && t<.5?before.kind:node.kind;
    add(p,r,flux*ease((p[2]-.32)/.74),warm,kind);
  }
  const zero=[0,0,4,0];
  const lamp=(i,strength)=>{
    const p=positions.get(labels[i]?.n.id);
    return p?[...p,strength]:zero;
  };
  let lights=[lamp(0,finding?.47:entry?.23:phone?.19:.42),lamp(1,phone?.28:.67),lamp(3,phone?.026:.119)];
  const rims=[];
  if(asking){
    // A pair of unbroken rims of light on the air, with no point sources
    // standing for unknown names. The opening surrounds the chapter dial.
    lights=phone?[[.39,-1.0,3.24,1.64],[-.43,1.36,4.43,2.57],zero]:
      [[-1.19,.49,2.65,1.11],[1.8,-.93,4.15,1.89],zero];
    const steps=Math.ceil(Math.min(2350,h*2.32));
    for(let side of [-1,1]) for(let j=0;j<5;j++){
      let prev;
      const outline=[];
      if(j===0)rims.push(outline);
      for(let i=0;i<=steps;i++){
        const f=i/steps,a=side*(.18+f*3.42);
        const rim=.006*j*Math.sin(a*5+j*.71);
        const x=.5+Math.cos(a)*(.366+rim)*(phone?1.43:1.04)+.155*Math.sin(a);
        const y=.51+Math.sin(a)*(.332+rim)-.106*Math.cos(a);
        const p=screen([x,y],3.82+.83*Math.cos(a)+j*.052,ar);
        if(j===0 && i%4===0)outline.push(p);
        const flux=Math.sin(f*Math.PI)**2*(.81+.45*Math.cos(9*a+j))*(j?.48:1);
        if(prev)add(p,j?.0023:.0037,flux,.52+.48*Math.cos(a),1,p[0]-prev[0],p[1]-prev[1],p[2]-prev[2]);
        prev=p;
      }
    }
  }
  if(finding && !lead) lights=[zero,zero,zero];

  const skyAge=chapter=>1/(1+plan.ages.get(chapter)/32);
  function thread(a,b,rank,progress){
    if(progress<.001) return;
    const A=positions.get(a.id),B=positions.get(b.id);
    if(!A||!B)return;
    const source=at(A,ar),target=at(B,ar), important=rank>0, fine=rank<0;
    // Strand pitch and colour carry evidence from the tie itself.
    const evidence=a.links.get(b.id);
    const key=evidence.at(-1).id+"|"+b.id;
    const density=Math.min(1,Math.log1p(evidence.length)/4);
    const date=skyAge(evidence.at(-1).chapter);
    const len=distance(source,target,w,h);
    const samples=important?Math.min(2048,Math.ceil(len*1.22)):moving?8:17;
    const sides=important ? (rank===1?(moving?5:9):(moving?2:4)):1;
    const lift=(rank===1?.247:rank===2?.22:rank===3?.149:rank===4?.156:rank===5?-.17:rank===6?.30:.099);
    const bend=important ? (phone && rank===4?.41:lift) : (density-.5)*(fine?.26:.21);
    const dx=target[0]-source[0], dy=target[1]-source[1];
    const path=[];
    for(let j=0;j<sides;j++) {
      const strand=seed(key+j);
      const sgn=j%2?1:-1;
      const width=(phone?1.35:1.9)*j*sgn;
      const intensity=(important?(rank===1?1.16:.81):fine?.115+.093*date:.096+.047*density)*(j===0?1:.48/Math.sqrt(j));
      let prev=A;
      for(let i=1;i<=samples*progress;i++) {
        const s=i/samples, arch=4*s*(1-s);
        const wave=Math.sin(6*s+strand*6.28);
        const bias=width*(1.23+1.39*wave+.6*Math.sin(11*s+strand))/h;
        const offset=arch*(bend*(1.42-.91*s)+bias*(important?1.67:1));
        const u=source[0]+s*dx+dy*offset/ar;
        const v=source[1]+s*dy-dx*offset*ar;
        const z=mix(A[2],B[2],s)+arch*(.095*wave+.23*(density-.5));
        const p=screen([u,v],z,ar);
        const pulse=progress<1?3.1*ease(1-(progress-s)*8):0;
        const l=intensity*(.72+.28*Math.cos(19*s+strand*9)+pulse);
        const warm=important?mix(1,.37+.30*date,s*s):.26+.52*date;
        if(!important) {
          for(const v of [prev,p]) lines.push(...v,0,0,1,.001,l,warm,3);
          prev=p;
          continue;
        }
        add(p,(important?(j?.00265:.00365):.0023)*Math.sqrt(z/2.6),l,warm,1,
            p[0]-prev[0],p[1]-prev[1],p[2]-prev[2]);
        if(important && j===0 && i%5===0) path.push(p);
        // Hot knots trace the direction of the pulse, never disconnected stars.
        if(important && j<2 && Math.sin(i*12.9898+date*11)>.998)
          add(p,.0041,.88+pulse,.86,0);
        prev=p;
      }
    }
    if(important) paths.push({path,b});
  }
  const branches=plan.arcs.filter(a=>a.rank>0).length;
  let i=0;
  for(const arc of plan.arcs){
    const delay=arc.rank>0?(arc.rank-1)*.64/Math.max(1,branches-1):
      arc.rank<0?0:.14+.56*(i++/plan.arcs.length);
    const progress=ease((reveal-delay)/.36);
    thread(arc.a,arc.b,arc.rank,progress);
  }
  const front=positions.get(lead?.id);
  const opening=entry ? (from && !from.entry?t:1) : finding?.62:0;
  const focus=front ? Math.max(1,front[2]) : 2.8;
  const pointCount=points.length/10;
  for(const value of lines)points.push(value);
  return {points,pointCount,rims,positions,paths,lights,eye,w,h,phase,camera,focus,opening,
    aperture:asking?.002:.006+.056*rush+(entry?.003:0)};
}
export const project=([x,y,z],eye,w,h)=>[w*.5+(x-eye[0])*h/z,h*.5+(y-eye[1])*h/z];
