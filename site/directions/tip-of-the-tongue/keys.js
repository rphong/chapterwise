// A moulded skirt, rolled rim and shallow dish. Keep the type in the DOM.
const glaze = {
  milk: {
    side: ["#df8655","#ffe7b0","#faedca","#ffdda2","#e6985f","#b85935","#903420"],
    lip: ["#fffcdf","#fffdf0","#ffeece","#eaac77","#ffc990","#fae2b9","#fffef0"],
    face: ["#fff0cd","#fffae9","#fff9e4","#fff0ca"],
    rim: "#fffdf0", bottom: "#d17844"
  },
  citrus: {
    side: ["#ca6309","#ffe34c","#ffdc27","#ffbe0c","#ef8805","#b74302","#84250c"],
    lip: ["#fff87c","#fffdb1","#fff659","#ffc419","#ffda36","#ffea28","#fff881"],
    face: ["#ffe200","#fff03c","#ffed21","#ffdb00"],
    rim: "#fff99a", bottom: "#e8960a"
  }
};
export function paint(canvas) {
  const b = canvas.closest("button");
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  const scale = Math.min(2,devicePixelRatio * 1.5);
  const id = [w,h,b.className,scale].join("/");
  if (canvas.dataset.shape === id) return;
  canvas.dataset.shape = id;
  canvas.width = Math.round(w*scale);
  canvas.height = Math.round(h*scale);
  const c = canvas.getContext("2d");
  c.scale(canvas.width/w, canvas.height/h);
  const p = b.classList.contains("lit") ? glaze.citrus : glaze.milk;
  const unit = Math.min(h/175, w/245, 1.35);
  const gradient = (a, stops) => {
    const g = c.createLinearGradient(...a);
    stops.forEach((s,i) => g.addColorStop(...(Array.isArray(s)?s:[i/(stops.length-1),s])));
    return g;
  };
  // Front and rear edges bow a little. The walls taper into the writing surface.
  function section(top, bot, back, front, radius, bow) {
    const r = radius*unit, l = back*unit, x = front*unit;
    const a = top*unit, y = h-bot*unit;
    const s = new Path2D();
    s.moveTo(l+r,a);
    s.quadraticCurveTo(w/2,a+bow*unit,w-l-r,a);
    s.bezierCurveTo(w-l-r*.24,a,w-l+1,a+r*.24,w-l+(l-x)*.19,a+r);
    s.lineTo(w-x-(l-x)*.19,y-r);
    s.bezierCurveTo(w-x,y-r*.25,w-x-r*.25,y,w-x-r,y);
    s.quadraticCurveTo(w/2,y+bow*unit,w-(w-x-r),y);
    s.bezierCurveTo(x+r*.25,y,x,y-r*.25,x+(l-x)*.19,y-r);
    s.lineTo(l-(l-x)*.19,a+r);
    s.bezierCurveTo(l-1,a+r*.24,l+r*.24,a,l+r,a);
    s.closePath();
    return s;
  }
  function coat(s,f) {
    c.fillStyle=f;
    c.fill(s);
  }
  function line(s,f,d) {
    c.lineWidth=d*unit;
    c.strokeStyle=f;
    c.stroke(s);
  }
  const base=section(2,3,16,1,23,2);
  coat(base,gradient([0,0,w,0],p.side));
  c.save();
  c.clip(base);
  c.globalCompositeOperation="multiply";
  c.fillStyle=gradient([0,0,0,h],[[0,"#ffffff"],[.58,"#ffefe2"],[.8,"#ffdfb8"],[.96,"#dc8b72"],[1,"#963e33"]]);
  c.fillRect(0,0,w,h);
  c.globalCompositeOperation="source-over";
  c.fillStyle=gradient([0,0,w,0],[
    [0,"#62142555"],[13*unit/w,"#ffffff55"],[25*unit/w,"#ffffff10"],
    [44*unit/w,"#82360122"],[.53,"#de520030"],[1-40*unit/w,"#78151b44"],
    [1-22*unit/w,"#5e031171"],[1-11*unit/w,"#ffbc7848"],[1,"#86162e59"]
  ]);
  c.fillRect(0,0,w,h);
  // Soft reflection from the front rail.
  c.fillStyle=gradient([0,h-32*unit,0,h],["#fff6bf00","#ffe89e40","#ffc76112","#a93d1833"]);
  c.fillRect(0,h-32*unit,w,32*unit);
  c.restore();
  const cap=section(1,32,17,14,24,8);
  const lip=section(5,36,21,18,21,8);
  const dish=section(10,41,26,23,17,8);
  coat(cap,gradient([0,0,unit*16,h],[[0,p.rim],[.45,p.lip[1]],[.73,p.lip[4]],[.8,p.bottom],[1,p.bottom]]));
  line(cap,gradient([0,0,0,h],[p.rim,"#fff8c388","#97411d55"]),1.4);
  coat(lip,gradient([0,0,w,0],p.lip));
  line(lip,gradient([0,0,0,h],[p.rim,"#ffffff00",p.rim]),1.4);
  coat(dish,gradient([w*.39,0,w*.45,h-41*unit],p.face));
  c.save();
  c.clip(dish);
  c.fillStyle=gradient([0,0,w,0],[
    [0,"#cc85313d"],[.14,"#de8a2911"],[.48,"#ffefd200"],[.83,"#ffffff29"],[1,"#fff7be66"]]);
  c.fillRect(0,0,w,h);
  c.restore();
  // Very thin glints are deliberately broken along the roll.
  line(dish,gradient([0,0,w,0],["#b5571422","#b5571400","#fffde880","#fffbccab"]),1.35);
  line(cap,gradient([0,0,w,0],[[0,"#fffbd200"],[.055,"#fffef2c0"],[.11,"#fffef200"],
    [.73,"#fffef200"],[.90,"#fffef285"],[1,"#fffef200"]]),2.8);
  c.fillStyle=gradient([0,0,w,0],[[0,"#ffffff00"],[.12,"#ffffffdc"],[.36,"#ffffff00"],[1,"#ffffff00"]]);
  c.beginPath();
  c.ellipse(w*.23,4.9*unit,w*.185,1.8*unit,.01,0,Math.PI*2);
  c.fill();
}

export function grain() {
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=160;
  const c=canvas.getContext("2d"), d=c.createImageData(160,160);
  let state=173;
  for(let i=0;i<d.data.length;i+=4) {
    state= Math.imul(state,1664525)+1013904223 | 0;
    d.data[i]=d.data[i+1]=d.data[i+2]=state>>>24;
    d.data[i+3]=255;
  }
  c.putImageData(d,0,0);
  document.documentElement.style.setProperty("--grain","url("+canvas.toDataURL()+")");
}
