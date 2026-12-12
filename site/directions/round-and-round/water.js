import { seed } from "./basin.js";
const tau=Math.PI*2;
const stops=(g,colors)=>{
  colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
  return g;
};
export function fit(canvas,w,h,ratio=Math.min(devicePixelRatio,2)) {
  ratio=Math.min(ratio,4096/w,4096/h);
  canvas.width=Math.min(4096,Math.round(w*ratio));
  canvas.height=Math.min(4096,Math.round(h*ratio));
  return ratio;
}
function oval(x,y,rx,ry) {
  const p=new Path2D();
  p.ellipse(x,y,Math.max(1,rx),Math.max(1,ry),0,0,tau);
  return p;
}
export function paint(canvas,cam,fleet) {
  const {W:w,H:h,phone,main,ellipses,pt,free,pair,sand,close,fork}=cam;
  const ctx=canvas.getContext("2d");
  const r=fit(canvas,w,h);
  ctx.scale(r,r);
  const waveSeed=(()=>{let i=341;return ()=>seed(i++)})();
  const linear=(a,b,c,d,...colors)=>stops(ctx.createLinearGradient(a,b,c,d),colors);
  const stroke=(p,width,color)=>{ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke(p)};
  const fill=(p,color)=>{ctx.fillStyle=color;ctx.fill(p)};
  const shadow=(blur,color,x=0,y=0)=>{
    ctx.shadowBlur=blur*r;
    ctx.shadowColor=color;
    ctx.shadowOffsetX=x*r;ctx.shadowOffsetY=y*r;
  };
  function bank(p,x,y,rx,ry,b=1,warm=false) {
    ctx.save();
    ctx.lineJoin="round";
    shadow(19*b,"#002938aa",3,11*b);
    stroke(p,22*b,"#05384c"); fill(p,"#00334b");
    shadow(0,"transparent");
    stroke(p,23*b,"#bafff279");
    stroke(p,20*b,"#123e53");
    stroke(p,16*b,linear(x,y-ry,x+.3*rx,y+ry,"#8ef1d7","#29797c","#052d48"));
    stroke(p,11*b,"#174463");
    stroke(p,8*b,"#81abb2");
    stroke(p,6*b,"#0d4e66");
    const glaze=warm?["#fafadd","#fff7bf","#d59952"]:["#ffffff","#ecfff1","#b4e2cd","#78bab1"];
    fill(p,linear(x-.35*rx,y-ry,x+.35*rx,y+ry,...glaze));
    stroke(p,4*b,"#fffee6");
    ctx.clip(p);
    shadow(12*b,"#1676809f",3,7);
    stroke(p,2*b,"#447785");
    shadow(0,"transparent");
    ctx.restore();
  }
  ctx.fillStyle=linear(0,0,w*.16,h,"#0b818b","#159e9c","#08778b","#054761","#062d47");
  ctx.fillRect(0,0,w,h);
  // Refracted, overlapping wave crests on the bottom, fixed to the bed.
  const pattern=document.createElement("canvas");
  pattern.width=Math.ceil(canvas.width*.65); pattern.height=Math.ceil(canvas.height*.65);
  const c=pattern.getContext("2d"), img=c.createImageData(pattern.width,pattern.height);
  const a=img.data;
  for(let j=0,k=0;j<pattern.height;j++) {
    const y=j*.068/r, p=Math.sin(y*1.13),q=Math.cos(y*.57);
    for(let i=0;i<pattern.width;i++,k+=4) {
      const x=i*.061/r, b=x+1.6*q+.67*Math.sin(x*.89+y*.72);
      const v=Math.sin(b*1.05+1.4*p)+Math.cos(y*1.5+1.7*Math.cos(b*.8))+.34*Math.sin(2*x+y*.47);
      const m=Math.abs(v)*3.5;
      a[k]=142;a[k+1]=255;a[k+2]=223;
      a[k+3]=Math.min(73,19+13*v+40/(1+m*m)+waveSeed()*17);
    }
  }
  c.putImageData(img,0,0);
  ctx.drawImage(pattern,0,0,w,h);
  ctx.lineCap="round";
  function flow(p,b) {
    stroke(p,b*1.2,"#002f4270");
    stroke(p,b*1.14,"#79edc77f");
    stroke(p,b*1.11,"#05677b");
    stroke(p,b,"#057386");
    stroke(p,b*.87,"#0c918f");
    stroke(p,b*.74,"#159f9c");
    stroke(p,b*.50,"#20b1aa");
    stroke(p,b*.26,"#35b7a9");
  }
  const d=fleet.demo;
  function track(a,b,delta,end=1,first=0) {
    const p=new Path2D();
    for(let i=0;i<=64;i++) {
      const [x,y]=cam.path(a,b,first+(end-first)*i/64,delta);
      if (i===0) p.moveTo(x,y);
      else p.lineTo(x,y);
    }
    return p;
  }
  if (fork||close) {
    flow(track(d.a,d.b,0),h*.134);
    flow(track(d.b,d.stop,0),h*.111);
  }
  for (const o of ellipses) {
    if (o.cx+o.rx+o.breadth<0 || o.cy-o.ry-o.breadth>h) continue;
    const {cx:x,cy:y,rx,ry,breadth:b}=o;
    const p=oval(x,y,rx,ry);
    if(o===main&&fork) {
      stroke(p,b*1.47,"#06415b");
      stroke(p,b*1.41,"#c5f9d6");
      stroke(p,b*1.34,"#439a95");
      stroke(p,b*1.24,"#094f66");
    }
    flow(p,b);
    for(let i=0;i<(o===main?450:68);i++) {
      const start=waveSeed()*tau, u=(waveSeed()-.5)*b;
      const streak=new Path2D();
      streak.ellipse(x,y,rx+u,ry+u,0,start,start+.025+waveSeed()**3*.88);
      stroke(streak,waveSeed()**3*3+.45,waveSeed()>.31?"#dbffeb55":"#00485f4f");
    }
    if (o===main) {
      for (let i=0;i<5;i++) {
        const a=(i/5+.055)*tau;
        const pos=[x+rx*Math.cos(a),y+ry*Math.sin(a)];
        ctx.save();ctx.translate(...pos);
        ctx.rotate(Math.atan2(ry*Math.cos(a),-rx*Math.sin(a)));
        for (let j=0;j<3;j++) {
          ctx.beginPath();ctx.moveTo(-b*.084,-b*.33);ctx.lineTo(b*.083,0);ctx.lineTo(-b*.084,b*.33);
          ctx.strokeStyle="#b4fff05c";ctx.lineWidth=b*.042;ctx.stroke();ctx.translate(b*.097,0);
        }
        ctx.restore();
      }
    }
  }
  if(fork) {
    const a=track(d.start,d.a,0);
    stroke(a,phone?104:168,"#022e444d");
    stroke(a,phone?96:151,"#2cd6c459");
    stroke(a,phone?76:120,"#15536978");
  }
  if(fork||close) {
    for(let i=0;i<110;i++) {
      const delta=(waveSeed()-.5)*h*.118;
      stroke(track(d.a,d.b,delta,.2+waveSeed()*.8,waveSeed()*.24),waveSeed()*1.7+.4,"#d0ffe962");
    }
  }
  for (let i=0;i<(phone?1150:2900);i++) {
    const x=w*waveSeed(), y=h*waveSeed(), radius=.26+waveSeed()**3*1.48;
    const foam=waveSeed();
    ctx.fillStyle=foam<.3?"#052f4744":"#d2fff185";
    ctx.beginPath();ctx.ellipse(x,y,radius*1.7,radius*.62,0,0,tau);ctx.fill();
    if (foam>.988) {
      ctx.fillStyle="#fffce2";
      ctx.fillRect(x-4*radius,y,radius*8,1);
      ctx.fillRect(x,y-3*radius,1,6*radius);
    }
  }
  ctx.fillStyle=linear(0,0,w,h*.43,"#b1ffd336","#feffc014","#ddffe500","#00182b61","#a8ffe619");
  ctx.fillRect(0,0,w,h);
  if (fork && !phone) {
    const shelf=new Path2D();
    shelf.moveTo(.711*w,-60);shelf.bezierCurveTo(.692*w,.55*h,.805*w,.114*h,1.08*w,.39*h);
    shelf.lineTo(w+150,-60);shelf.closePath();
    bank(shelf,w*.84,h*.1,w*.19,h*.18,.8,true);
  }
  if(sand || (free&&!main)) {
    const slope=new Path2D();
    const half=phone?.73:.32;
    slope.moveTo(...pt(.5-half,-.1)); slope.lineTo(...pt(.5+half,-.1));
    slope.lineTo(...pt(.5+half,.86));slope.lineTo(...pt(.5-half,.86));
    bank(slope,w*.5,h*.3,w*half,h*.65,.8,true);
    const bay=new Path2D();
    bay.moveTo(...pt(-.1,1.2));bay.lineTo(...pt(-.1,.89));
    bay.quadraticCurveTo(...pt(.5,phone?.68:.565),...pt(1.1,.89));bay.lineTo(...pt(1.1,1.2));
    for(let i=0;i<28;i++) {
      stroke(bay,75-i*2.2,i%6===0?"#faffc965":"#4cd7c42b");
    }
    fill(bay,linear(0,.746*h,0,h,"#6ee8ce","#138599","#05394b"));
    ctx.save();ctx.clip(bay);
    for (let j=0;j<144;j++) {
      const ripple=new Path2D();
      const x=waveSeed()*w, y=h*(.72+waveSeed()*.28);
      ripple.moveTo(x,y);
      ripple.quadraticCurveTo(x+24,y-3,x+48*waveSeed(),y);
      stroke(ripple,1.8*waveSeed(),j%2?"#c2ffeb66":"#05436433");
    }
    ctx.restore();
  }
  for(const o of ellipses) {
    const {cx:x,cy:y,rx,ry,breadth:b}=o;
    if (x+rx+b<0 || y-ry-b>h) continue;
    const s=o===main?(phone?.66:1):.42;
    const ex=rx-b*.54, ey=ry-b*.54;
    if (ex<3||ey<3) continue;
    bank(oval(x,y,ex,ey),x,y,ex,ey,s);
    if (o===main && ey>40) {
      stroke(oval(x,y,ex-10*s,ey-10*s),1.5,"#17566394");
      stroke(oval(x,y,ex-14*s,ey-14*s),.8,"#1770768c");
      ctx.save();
      ctx.setLineDash([1,6]);
      stroke(oval(x,y,ex-21*s,ey-21*s),3*s,"#1756635e");
      ctx.restore();
    }
  }
  if (pair) {
    const lip=oval(w*.5,-h*.13,w*.255,h*.32);
    bank(lip,w*.5,0,w*.27,h*.16,.62,true);
  }
  if (free) {
    const path=fleet.plan.routes.get(fleet.selected).path;
    for (const from of path) {
      const to=fleet.plan.gate.get(from)?.to;
      if(!to) continue;
      const p=track(from,to,0);
      stroke(p,6,"#00617977");
      stroke(p,2.5,"#ffed95");
    }
  }
}
