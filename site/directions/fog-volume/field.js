import { clamp, mix, ease, seed } from "./memory.js";

// Stage coordinates are bearings. Depth is independent of the composition.
export function anchors(w,h) {
  const phone=w<760;
  return phone ? {
    a:[.145,.724],b:[.80,.234],ends:[[.846,.666]],oldB:[.19,.326],oldA:[.82,.65]
  } : {
    a:[.148,.675],b:[.829,.285],ends:[[.354,.193],[.858,.659],[.581,.798]],
    oldB:[.35,.272],oldA:[.686,.681]
  };
}
const xyz=([x,y],z,aspect)=>[(x-.5)*z*aspect,(y-.5)*z,z];
export const project=([x,y,z],eye,w,h)=>[w*.5+(x-eye[0])*h/z,h*.5+(y-eye[1])*h/z];
const blend=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t));
function cubic(a,b,c,d,t) {
  const q=1-t;
  return a.map((x,i)=>q*q*q*x+3*t*q*q*b[i]+3*q*t*t*c[i]+t*t*t*d[i]);
}
function home(n) {
  const x=seed(n.id+"a"),y=seed(n.id+"b");
  return [.036+.928*x,.119+.758*y];
}
export function field({sky,pair,earlier,past,w,h,before,advance,intro,read}) {
  const mobile=w<760,aspect=w/h,pins=anchors(w,h),points=[],paths=[];
  const place=(p,z)=>xyz(p,z,aspect);
  const {a,b,ends}=pair,active=ends.slice(0,pins.ends.length);
  const anchorsNow=new Map([[a,pins.a],[b,pins.b],...active.map((n,i)=>[n,pins.ends[i]])]);
  const positions=new Map();
  const opening=read?0:past;
  const oldPositions=new Map();
  const spread=Math.sin(Math.PI*advance);
  const nearFog=sky ? ease(sky.ages.size/23) : 1;
  const phase=mix(before?.ages.size ?? sky?.ages.size ?? 0,sky?.ages.size ?? 0,advance)/36+spread*.65;
  const push=(p,r,flux,warm,kind=0,t=[0,0,1])=>points.push(...p,...t,r,flux,warm,kind);
  const count=sky?.list.length ?? 0;
  for(let i=0;i<count;i++){
    const n=sky.list[i],old=before?.byId.get(n.id);
    const main=n===a || n===b;
    const pinned=anchorsNow.get(n);
    const pos=pinned ?? home(n);
    const prev=old ? before.pins.get(old.id) ?? home(old) : pos;
    const brightness=old || !before ? 1 : ease((advance-.23)/.77);
    const z=mix(old?.z ?? n.z+1,n.z,advance);
    const [x,y]=blend(prev,pos,advance);
    const d=Math.hypot((x-.5)*1.4,(y-.48)*2.2);
    const pushOut=pinned?0:opening*clamp(1.24-d);
    const p=place([x+(x-.5)*pushOut*.72,y+(y-.48)*pushOut*.85],z+pushOut*1.3);
    positions.set(n.id,p);
    const warmth=mix(1,.025,clamp((z-2.05)/2.9));
    if(pinned){
      const power=main?(n===a?2.05:mix(1.65,3.15,clamp((z-2)/3))):1.88;
      push(p,n===a ? .016:n===b ? .021:.012,power*brightness*(main?1:1-opening)*(read ? .24:1),warmth,2);
    } else {
      const r=.003+.011*seed(n.id+"r")**2;
      push(p,r,(.4+.8*seed(n.id+"w"))*brightness*(1-pushOut),warmth);
    }
  }
  // No sample entities before a chapter is supplied. Only the light from the aperture.
  let A=positions.get(a?.id) ?? place(pins.a,2.05), B=positions.get(b?.id) ?? place(pins.b,4.7);
  if(intro) {
    A=place(mobile?[.21,.77]:[.21,.74],2.05);
    B=place(mobile?[.77,.225]:[.79,.25],4.9);
    push(A,.017,2.3,1,2);push(B,.022,2.9,.03,2);
  }
  const at=(p)=>[p[0]/p[2]/aspect+.5,p[1]/p[2]+.5];
  // Each strand is a cubic in space with an independent depth profile. Control
  // bearings are specified at the depth of the lens; the samples become 3D points.
  function thread(from,to,c1,c2,strength,key,fine=1,hit=null) {
    if(strength<=.006) return;
    const left=at(from),right=at(to);
    const length=(l,r)=>Math.hypot((l[0]-r[0])*w,(l[1]-r[1])*h);
    const len=length(left,c1)+length(c1,c2)+length(c2,right);
    const samples=Math.ceil(len*(fine===0 ? .37:1.02));
    for(let j=0;j<fine+1;j++){
      const base=seed(key+"j"+j), offset=(j%2===0?1:-1)*j*(mobile ? .0048:.0057);
      const phase=base*6.28;
      const path=[];
      let prev=from;
      for(let i=1;i<=samples;i++){
        const t=i/samples,bow=Math.sin(Math.PI*t);
        const pos=cubic(left,c1,c2,right,t);
        const drift=bow*offset*(.7+Math.sin(8*t+phase+.9*opening));
        pos[1]+=drift; pos[0]+=drift*(mobile?1.65:.4);
        const z=mix(from[2],to[2],t)+bow*(.17*Math.sin(t*6+phase)+.36*(base-.5)+.4*spread);
        const p=place(pos,z);
        const tangent=p.map((c,i)=>c-prev[i]);
        const shine=.67+.24*Math.sin(t*12+phase)+.09*Math.sin(t*67);
        const radius=fine===0 ? .0022:.0039;
        const intensity=strength*shine*(j===0?1:.42/(j**.58))*(read ? .13:1)*mix(.53,1,nearFog);
        push(p,radius,intensity,mix(.99,.24,t*t),1,tangent);
        if(j===0) {
          if(i%6===0) path.push(p);
          if(fine>0 && seed(key+"d"+i)<.018) push(p,.004+base*.003,strength*1.4,.84);
        }
        prev=p;
      }
      if(!j && hit) paths.push({path,hit});
    }
  }
  if((a && b) || intro){
    const k=opening, id=pair.f?.id ?? "aperture";
    const bend=intro ? .07:0;
    const upper=mobile? [[-.046-.095*k,.283-.10*k-bend],[-.01,.29-.07*k]] :
      [[.163,.185-.19*k-bend],[.586,.32-.10*k]];
    const lower=mobile? [[.944,.753+.013*k],[1.168+.04*k,.529+.135*k+bend]] :
      [[.36,.553+.22*k+bend],[.83,.84+.09*k]];
    thread(A,B,...upper,1.26,id+"u",5,b);
    thread(A,B,...lower,1.26,id+"l",5,b);
    active.forEach((n,i)=>{
      const to=positions.get(n.id);
      const ctrl=mobile?[[.39,.68],[.75,.791]] :
        [[[.086,.44],[.25,.207]],[[.41,.74],[.68,.565]],[[.31,.65],[.49,.72]]][i];
      thread(A,to,...ctrl,.68*(1-k),a.links.get(n.id).at(-1).id,1,n);
    });
  }
  // Only actual, shorter subject-to-reference edges behind the named filaments.
  let threads=0;
  for(const {a:l,b:r,facts} of sky?.edges ?? []){
    if(anchorsNow.has(l)||anchorsNow.has(r)) continue;
    const L=positions.get(l.id),R=positions.get(r.id),u=at(L),v=at(R);
    const d=Math.hypot((u[0]-v[0])*aspect,u[1]-v[1]);
    if(d>.27 || d<.045) continue;
    const c=blend(u,v,.36); c[1]+=.025;
    thread(L,R,c,blend(u,v,.69),.158*(1-opening),facts.at(-1).id,0,{a:l,b:r,f:facts.at(-1)});
    if(++threads>=(mobile?20:50)) break;
  }
  let echo=[...B,0];
  if(earlier && opening>0){
    let E,F,index=0;
    const u=ease((opening-.025)/.975);
    for(const n of earlier.list){
      const primary=n.id===b.id,other=n.id===a.id;
      // Bend the earlier sky into the hollow between the two luminous strands.
      // Fill both lips before crowding the middle with more distant points.
      const rank=index++;
      const j=Math.floor(rank/2),high=rank%2===0;
      const q=(j*.618+seed(n.id)*.12)%1;
      const slot=high
        ? (mobile?[.30+.52*q,.244+.052*seed(n.id+"top")]:[.51+.22*q,.30-.053*seed(n.id+"top")])
        : (mobile?[.125+.32*q,.596+.092*seed(n.id+"base")]:[.34+.204*q,.64+.038*seed(n.id+"base")]);
      const dest=place(primary?pins.oldB:other?pins.oldA:slot,n.z+1.19);
      const p=blend(primary?B:other?A:place([.5,.47],6.8),dest,u);
      oldPositions.set(n.id,p);
      if(primary){E=p;echo=[...p,u*.81];}
      if(other) F=p;
      const featured=primary||other;
      push(p,featured ? .022:.011,u*(featured?2.7:1.85),1/(1+n.back/11),featured?2:0);
    }
    if(E && F) {
      thread(E,F,mobile?[.87,.16]:[.67,.201],mobile?[1.02,.53]:[.81,.41],u*.84,pair.f.id+"then",2);
      let count=0;
      for(const {a:l,b:r,facts} of earlier.edges) {
        const L=oldPositions.get(l.id),R=oldPositions.get(r.id);
        if((L===E && R===F) || (L===F && R===E)) continue;
        const a0=at(L),b0=at(R),c=blend(a0,b0,.45);
        c[0]-=.08;
        thread(L,R,c,blend(a0,b0,.71),u*.25,facts.at(-1).id,0);
        if(++count>=12) break;
      }
    }
  }
  const up=read?1:0;
  return {points,paths,positions,oldPositions,w,h,past:opening,phase,
    focus:mix(mix(2.13,3.24,ease(opening)),1.18,up),
    aperture:mix(.009+.06*Math.sin(opening*Math.PI)+.031*opening,.043,up),
    lights:[[...A,(a||intro ? mix(.17,.49,nearFog) : 0)*(1+spread)],
      [...B,b||intro ? mix(.16,1.16,clamp((B[2]-2)/3.5)) : 0],echo]};
}
