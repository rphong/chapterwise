// Two cuts through the same volume. Bake their strokes once at print
// resolution, then slide them under the ruler. No clock in the drawing.
import {clamp,mix,ease} from "./memory.js";
const TAU=Math.PI*2;
const paper=[247,241,226];
const ink=[34,39,43];
export const sheet="rgb("+paper+")";
const mod=(x,m)=>(x%m+m)%m;
const grid=new Float32Array(64*64*64);
let hash=1234567;
for(let i=0;i<grid.length;i++) {
  hash^=hash<<13; hash^=hash>>>17; hash^=hash<<5;
  grid[i]=hash/2147483648;
}
function noise(x,y,z) {
  const u=Math.floor(x),v=Math.floor(y),w=Math.floor(z);
  const a=ease(x-u),b=ease(y-v),c=ease(z-w);
  const i=u&63,j=(u+1)&63,k=(v&63)*64,l=((v+1)&63)*64;
  const plane = h=>mix(mix(grid[h+k+i],grid[h+k+j],a),mix(grid[h+l+i],grid[h+l+j],a),b);
  return mix(plane((w&63)*4096),plane(((w+1)&63)*4096),c);
}
const bell=x=>Math.exp(-x*x);
function cut(u,v,d,aspect) {
  // The near lip divides halfway across the plate. The far face is
  // visible through it. Wrinkles gather at the lips of the banks.
  const X=u*aspect,Y=v, z=d?7.72:6.84;
  const N=(x,y,k=0)=>noise(x+11,y+7,z+k);
  const eddy=N(3*X,5*Y), fold=N(6*X,10*Y,1);
  const curl=N(9*X+eddy,15*Y+fold*.7,-3);
  const crest=N(17*X+curl,28*Y+eddy,2);
  const thread=N(40*X,68*Y);
  const crimp=.55*eddy+.24*fold+.13*curl+.06*crest+.025*thread;
  const x=u+.052*eddy+.017*curl;
  const lift=.04*Math.sin(10*x+4*v)+.055*Math.cos(6*x-6*v);
  const y=v+lift+crimp*.202;
  let tone;
  if(d) {
    const lip=.294+.076*Math.cos(5.6*x-1.2)+.023*Math.cos(15*x);
    const shoulder=.68+.105*Math.cos(5.3*x+.4)+.037*Math.sin(10*x);
    const hollow=bell((x-.54)/.237);
    const top=bell((y-lip)/(.108+.038*Math.cos(9*x)))*(1-.89*hollow);
    const base=bell((y-shoulder)/(.137+.043*Math.sin(8*x)));
    const trough=bell((y-.91+.113*Math.cos(6*x-2.7))/.108);
    tone=(.78*top+.78*base+.85*trough-.56*hollow*bell((v-.36)/.218));
  } else {
    const level=.42+.11*Math.sin(5*x+1.5)-.015*Math.sin(x*24);
    tone=.50*bell((y-level)/.099)+.37*bell((y-.82-.16*Math.sin(x*7))/.26);
  }
  const veins=N(X*4+eddy,22*y+crimp*1.3,3);
  const body=clamp((tone*(1.12+.48*crimp+.36*veins)+.29*crimp+.085*crest+.045*thread-.076)*1.13);
  const wave=(.73*lift+.042*eddy+.012*fold+.004*curl+.0015*crest+.0007*thread)
    *(d?1:.62);
  return [body,wave,.025*crimp+.009*curl];
}

// Sample the shape on a fine lattice. Interpolate the engraving phase
// before cutting each line so even a narrow ridge has two crisp edges.
function bank(w,h,dpr,near) {
  const cw=Math.ceil(w*1.48),ch=Math.ceil(h*1.24);
  const tile=document.createElement("canvas");
  const W=tile.width=Math.round(cw*dpr), H=tile.height=Math.round(ch*dpr);
  const ctx=tile.getContext("2d"), img=ctx.createImageData(W,H);
  const cols=Math.ceil(cw/3),rows=Math.ceil(ch/3),stride=3*(cols+1);
  const data=new Float32Array(stride*(rows+1));
  for(let j=0;j<=rows;j++) for(let i=0;i<=cols;i++) {
    const x=i/cols*1.48,y=j/rows*1.24;
    const a=ease((x-1.07)/.41),b=ease((y-1.05)/.19);
    const strip=v=>{
      const first=cut(x,v,near,w/h);
      if(!a)return first;
      const last=cut(x-1.48,v,near,w/h);
      return first.map((n,k)=>mix(n,last[k],a));
    };
    let f=strip(y);
    if(b) { const g=strip(y-1.24); f=f.map((n,k)=>mix(n,g[k],b)); }
    data.set(f,j*stride+i*3);
  }
  const spacing=near?(w<760?3.12:3.8):2.64;
  const lines=Math.round(ch/spacing), slant=Math.round(cw/5.3);
  for(let j=0,k=0;j<H;j++) {
    const t=j/H,gy=t*rows,row=Math.floor(gy),v=gy-row;
    for(let i=0;i<W;i++,k+=4) {
      const gx=i/W*cols,col=Math.floor(gx),u=gx-col,idx=row*stride+col*3;
      const at=m=>mix(mix(data[idx+m],data[idx+m+3],u),
        mix(data[idx+stride+m],data[idx+stride+m+3],u),v);
      const dark=at(0);
      if(!dark) continue;
      const phase=t*lines+at(1)*lines/1.24;
      const p=phase-Math.round(phase);
      const width=.05+.58*dark;
      const cov=clamp((width*.5-Math.abs(p))*spacing*dpr+.5);
      const cross=t*lines*.63+i/W*slant*1.55+at(2)*lines;
      const q=cross-Math.round(cross);
      const hatch=clamp(((dark-.52)*.6-Math.abs(q))*spacing*dpr+.5)*ease((dark-.46)/.22);
      let opacity=(.085*dark+cov*(.34+.53*dark)+hatch*(1-cov)*.78)*ease(dark*6);
      if(!near) opacity*=.72;
      img.data[k]=ink[0];img.data[k+1]=ink[1];img.data[k+2]=ink[2];
      img.data[k+3]=255*opacity;
    }
  }
  ctx.putImageData(img,0,0);
  return {tile,cw,ch};
}

export function engraving(canvas) {
  let size="",layers;
  const g=canvas.getContext("2d",{alpha:false});
  return (L,slots)=>{
    const {w,h,x,z,phone}=L, dpr=Math.min(2,devicePixelRatio);
    if (size!==[w,h,dpr].join()) {
      size=[w,h,dpr].join();
      canvas.width=w*dpr;canvas.height=h*dpr;
      g.setTransform(dpr,0,0,dpr,0,0);
      layers=[bank(w,h,dpr,false),bank(w,h,dpr,true)];
    }
    g.fillStyle=sheet;g.fillRect(0,0,w,h);
    layers.forEach(({tile,cw,ch},i)=>{
      const X=mod(x*(i?.93:.34),cw),Y=mod(z*(i?11.5:3.4),ch);
      for(let dx=-X;dx<w;dx+=cw) for(let dy=-Y;dy<h;dy+=ch) {
        g.drawImage(tile,Math.round(dx*dpr)/dpr,Math.round(dy*dpr)/dpr,cw,ch);
      }
    });
    const surface=L.y(0);
    if(surface>-90) {
      const top=g.createLinearGradient(0,surface-62,0,surface+18);
      top.addColorStop(0,sheet);top.addColorStop(.9,"rgba(255,251,237,.94)");top.addColorStop(1,"rgba(255,251,237,0)");
      g.fillStyle=top;g.fillRect(0,0,w,Math.max(0,surface+18));
      for(let j=-9;j<=9;j++) {
        g.beginPath();
        for(let i=0;i<=w+4;i+=4) {
          const u=(i+x)/w;
          const swell=2.2*Math.sin(5*u+.2)+1.6*Math.cos(10*u+.3*j);
          const curl=j*(1.55+.19*Math.abs(j))*(.9+.42*Math.sin(7*u+.21*j));
          g.lineTo(i,surface+swell+curl+.6*Math.sin(32*u+j*.4));
        }
        g.strokeStyle="rgba(36,34,27,"+((1-Math.abs(j)/10)*(j===0?1:.71))+")";
        g.lineWidth=j===0?1.3:.75;
        g.stroke();
      }
    }
    const wash=(x,y,rx,ry,solid)=>{
      g.save();g.translate(x,y);g.scale(rx,ry);
      const a=g.createRadialGradient(0,0,0,0,0,1);
      a.addColorStop(0,sheet);a.addColorStop(solid,sheet);
      a.addColorStop(1,"rgba("+paper+",0)");
      g.fillStyle=a;g.fillRect(-1,-1,2,2);g.restore();
    };
    for (const {px,py,rect:r} of slots) {
      wash(px,py,phone?23:37,phone?32:46,.47);
      // Clear the whole line of type with a soft feather beyond the ink.
      const cx=r.x+r.w/2,cy=r.y+r.h/2;
      wash(cx,cy,r.w*.75+10,r.h*1.19+7,.72);
    }
    const fade=g.createLinearGradient(0,0,phone?55:98,0);
    fade.addColorStop(0,sheet);fade.addColorStop(.55,"rgba("+paper+",.96)");fade.addColorStop(1,"rgba("+paper+",0)");
    g.fillStyle=fade;g.fillRect(0,0,phone?55:98,h);
  };
}
