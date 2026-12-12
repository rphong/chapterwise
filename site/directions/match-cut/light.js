// The two fans terminate on the actual edges of the held type.
export const inks = ["#ffb180", "#74f6f5"];
export function size(canvas, width, height, scale = devicePixelRatio) {
  const density = Math.min(2,scale,4096/width,4096/height);
  const w = Math.floor(width*density), h = Math.floor(height*density);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  return density;
}
export function light(canvas, width, height, half, em, progress, ring) {
  const c = canvas.getContext("2d");
  const d = size(canvas,width,height);
  c.setTransform(d,0,0,d,0,0);
  c.clearRect(0,0,width,height);
  const phone = width < 750;
  c.translate(width/2,height/2);
  c.globalCompositeOperation = "lighter";
  let seed = 701;
  function random() {
    seed = Math.imul(1664525,seed)+1013904223|0;
    return (seed>>>0)/4294967296;
  }
  const curve = Math.sin(progress * Math.PI);
  function sheen(x,y,w,h,ink,alpha) {
    c.save();
    c.translate(x,y);
    c.scale(w,h);
    const g = c.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0, ink);
    g.addColorStop(.12,ink+"99");
    g.addColorStop(.46,ink+"33");
    g.addColorStop(1,ink+"00");
    c.fillStyle = g;
    c.globalAlpha = alpha;
    c.fillRect(-1,-1,2,2);
    c.restore();
  }
  for (let i=0;i<2;i++) {
    const ink = inks[i], sign = i ? 1 : -1;
    const amount = (i ? progress : 1-progress);
    c.save();
    c.scale(sign,1);
    const edge = half+em*.22;
    const x = width/2, y = height/2;
    sheen(x*.78, -y*.1,x*.99,y*1.45, i ? "#086795":"#af3529",.42);
    sheen(edge*.82, 0, x*.7,y*.6,ink,.11+amount*.12);
    for (const sy of [-1,1]) {
      c.save();
      c.scale(1,sy);
      const a = em*.52;
      const end = y*(.64 + .32*amount + sy*.24*curve);
      const point = (s,f=0) => {
        const t = 1-s;
        return [
          edge*t*t*t + 3*t*t*s*(edge+x*(phone?.27:.55)) + 3*t*s*s*(x*((phone?.76:.86)-f*.24)) + s*s*s*x*(phone?1.04:1.19),
          a*t*t*t + 3*t*t*s*a + 3*t*s*s*(end*.78+f*y*.65)+s*s*s*(end+f*y*.22)
        ];
      };
      const g = c.createLinearGradient(0,0,x,0);
      g.addColorStop(0,ink+"00");
      g.addColorStop(.62,ink+"ad");
      g.addColorStop(1,ink+"15");
      c.strokeStyle = g;
      for(let k=0;k<65;k++) {
        const f = (random()-.34) * random()**2 * (phone ? .88 : .94);
        c.lineWidth = k===0 ? 1.2 : .4+random()*.9;
        c.globalAlpha = k === 0 ? .86 : .042+random()*.22;
        c.beginPath();
        for(let j=0;j<=36;j++) c.lineTo(...point(j/36,k===0?0:f));
        c.stroke();
      }
      for(let j=0;j<18;j++) {
        const [u,v] = point(j/19);
        sheen(u,v,x*.24,y*.09,ink,.035+random()*.029);
      }
      // The rails meet inside the brackets. Small ticks measure distance
      // along a rail and compress at its far end.
      c.globalAlpha=.5;
      c.lineWidth=1;
      c.beginPath();
      for(let j=4;j<=42;j++) {
        const [u,v] = point(j/48,.10);
        c.moveTo(u,v);
        c.lineTo(u+2,v-(j%5 ? 3 : 9));
      }
      c.stroke();
      const rail = c.createLinearGradient(0,0,edge,0);
      rail.addColorStop(0,ink+"22");
      rail.addColorStop(.9,ink+"aa");
      rail.addColorStop(1,ink);
      c.strokeStyle=rail;
      c.globalAlpha=.86;
      c.lineWidth=1.1;
      c.beginPath();
      c.moveTo(0,a);
      c.lineTo(edge,a);
      c.lineTo(edge,0);
      c.stroke();
      sheen(edge,a,x*.45,3,ink,.6);
      sheen(edge,a,45,24,ink,.5);
      sheen(edge,a,6,6,"#fffde4",.95);
      sheen(edge,a,4,y*.35,ink,.24);
      sheen(edge,a,12,10,ink,.85);
      c.restore();
    }
    // Scattered light is fixed in lens coordinates.
    c.fillStyle=ink;
    for(let n=0;n<650;n++) {
      c.globalAlpha = random()**3*.35;
      const r=random()*1.3;
      c.fillRect(random()*x,(random()-.5)*height,r,r);
    }
    if (ring && i===1) {
      for(let j=0;j<5;j++) {
        c.strokeStyle=ink;
        c.globalAlpha=.85/(j+1);
        c.beginPath();
        c.ellipse(edge,0,em*(.3+j*.24),em*(.57+j*.25),0,0,Math.PI*2);
        c.stroke();
      }
    }
    c.restore();
  }
}
