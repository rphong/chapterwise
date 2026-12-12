// Build a distance field at a third of print resolution. Each opening has one
// or two lobes. Only the two lobes of the same opening share a saddle.


function field(w,h,lights) {
  const X=Math.ceil(w/3),Y=Math.ceil(h/3);
  const data=new Uint8ClampedArray(X*Y*4);
  const temp=new Float32Array(X*Y).fill(128);
  const runner=new Float32Array(X*Y).fill(128);
  const owners=new Uint16Array(X*Y);
  let group=0, mist=0;
  function oval(cx,cy,rx,ry,angle,channel,join=false) {
    const a=Math.cos(angle),b=Math.sin(angle);
    const R=Math.max(rx,ry)+(channel?2:110);
    const x0=Math.max(0,Math.floor((cx-R)*X/w)), x1=Math.min(X,Math.ceil((cx+R)*X/w));
    const y0=Math.max(0,Math.floor((cy-R)*Y/h)), y1=Math.min(Y,Math.ceil((cy+R)*Y/h));
    for(let j=y0;j<y1;j++) {
      const y=(j+.5)*h/Y-cy;
      for(let i=x0,k=j*X+i;i<x1;i++,k++) {
        const x=(i+.5)*w/X-cx;
        const u=(a*x+b*y)/rx, v=(a*y-b*x)/ry;
        const d=Math.sqrt(u*u+v*v);
        if(channel) {
          const l=k*4+channel;
          data[l]=Math.max(data[l],(1-d)*255*(channel===2?mist:1));
        } else {
          const z=(d-1)*Math.min(rx,ry);
          const old=temp[k];
          if(owners[k]!==group){
            if(z<old){runner[k]=old;temp[k]=z;owners[k]=group;}
            else if(z<runner[k]) runner[k]=z;
            continue;
          }
          const s=Math.max(0,(join?26:10)-Math.abs(old-z));
          temp[k]=Math.min(old,z)-s*s/(join?104:40);
        }
      }
    }
  }
  const done=new Set();
  for(const head of lights) {
    if(done.has(head))continue;
    ++group;
    const pair=lights.filter(m=>m===head || m.n===head.n.mate);
    for(const L of pair){
      done.add(L);mist=L.print?L.alpha:0;
      const {x,y,rx,ry,angle}=L;
      oval(x,y+(L.print?(L.side?-1:1)*(L.hero?6:13):0),rx,ry,angle,0);
      if(L.print)oval(L.box.x+L.box.w/2,L.top+L.ht/2,L.box.w*.59,L.ht*.85+9,angle*.3,0);
      const mate=lights.find(m=>m.n===L.n.mate);
      if(mate && mate.y>y) {
        const dx=mate.x-x, dy=mate.y-y, t=Math.atan2(dy,dx), d=Math.hypot(dx,dy);
        const cx=x+dx*.52,cy=y+dy*.52;
        const r=Math.max(26,Math.min(ry,mate.ry));
        oval(cx,cy,d*.53,r*.69,t,0,true);
        oval(cx-3,cy+1,r*.52,Math.max(7,r*.15),t-1.24,1);
      }
      if(mist>0) oval(x,y,rx*1.4,ry*1.35,angle,2);
    }
  }
  for(let i=0;i<temp.length;i++) {
    data[4*i]=temp[i]+105;
    // Reserve an ink channel where two unrelated shores approach.
    data[4*i+3]=(1-(runner[i]-temp[i])/32)*255;
  }
  return {X,Y,data};
}

// Isolines follow the shore. Out at sea the current follows a second
// surface fixed to the chart. Troughs take a crossing set of cuts.
const fragment=`#version 300 es
precision highp float;
uniform sampler2D shore;
uniform vec2 size,origin;
uniform float dive;
in vec2 uv;
out vec4 printColor;
float hash(vec2 p) {
  vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
float noise(vec2 p){
  vec2 a=floor(p), t=fract(p);
  t=t*t*(3.-2.*t);
  return mix(mix(hash(a),hash(a+vec2(1,0)),t.x),mix(hash(a+vec2(0,1)),hash(a+1.),t.x),t.y);
}
float cut(float phi,float width){
  float aa=max(.01,fwidth(phi));
  return clamp((width*.5-abs(fract(phi+.5)-.5))/aa+.5,0.,1.)*min(1.,width/aa);
}
void main(){
  vec2 p=uv*size;
  vec2 q=p+origin;
  vec2 t=vec2(q.x*.91-q.y*.41,q.y*.91+q.x*.41);
  float deep=noise(t/vec2(179.,114.)+vec2(5.,3.+dive*.17));
  float wave=noise(t/vec2(118.,40.)+deep*1.95);
  float wisp=noise(t/vec2(44.,16.)+wave*1.48);
  float dust=hash(q*1.57);
  vec4 field=texture(shore,uv);
  float d=field.r*255.-105.;
  float sand=(noise(q*.17)-.5)*2.;
  float h=d+(.5-deep)*29.+(wave-.5)*21.+(wisp-.5)*7.+sand;
  h=max(h, -78.+field.a*110.);
  float trough=smoothstep(.12,.89,deep*.56+wave*.31+wisp*.13);
  float mid=abs(uv.y+(uv.x-.5)*.44-.48);
  float broad=1.-smoothstep(.19,.68,mid+.18*(deep-.5));
  float fog=clamp(.07+.62*trough+.43*broad,0.,1.);
  float edge=smoothstep(-15.,18.,h);
  float under=smoothstep(-62.,-5.,h);
  float bank=smoothstep(.01,.72,field.g+wisp*.19-.13);
  float bend=1.-smoothstep(1.,36.,h);
  float phase=t.y+deep*78.+wave*15.+wisp*2.8;
  float pitch=mix(2.65,3.55,smoothstep(500.,1100.,size.x));
  float grain=noise(t*vec2(.075,.42));
  float burr=(grain-.5)*.19+(dust-.5)*.14;
  float veil=field.b*(.68+.72*wave);
  float width=clamp((.16+.58*fog)*edge+burr+.09*under+bank*.48,0.,.90);
  float line=cut(phase/pitch,width);
  float coast=cut((d+deep*17.+wave*5.+wisp*1.8)/pitch,width);
  float plate=mix(line,coast,bend);
  float crosscut=cut((t.x*.78-t.y*.54+wave*8.+deep*23.+wisp*2.)/(pitch*1.12),
                     clamp(.68*smoothstep(.67,.99,fog)*edge+burr,0.,.7));
  float surf=clamp(.4*under+.78*edge+bank,0.,1.);
  float stripe=1.-smoothstep(.8,3.1,abs(h+6.));
  float ink=clamp(plate*.84+crosscut*.72*(1.-plate*.8)+stripe*.35,.0,1.);
  ink=mix(ink,cut(phase*.43,.55),bank);
  ink+=veil*cut((phase+d*.14)/pitch,.48)*.63;
  surf=max(surf,veil);
  float shade=smoothstep(.16,.9,fog)*edge;
  vec3 paper=vec3(.988,.963,.89);
  vec3 soot=mix(vec3(.30,.32,.33),vec3(.062,.078,.089),fog);
  vec3 ground=mix(paper,vec3(.40,.425,.43),.07+.10*under+.43*shade+.19*bank+.16*veil);
  vec3 c=mix(ground,soot,ink*max(surf,bank)*(.61+.39*fog));
  c+=(dust-.5)*(.024+.09*surf)+(grain-.5)*.06*surf;
  printColor=vec4(c,1.);
}`;

function press(canvas) {
  const gl=canvas.getContext("webgl2",{alpha:false,antialias:false,preserveDrawingBuffer:true});
  if(!gl) return null;
  const prog=gl.createProgram();
  function add(kind,code) {
    const s=gl.createShader(kind);
    gl.shaderSource(s,code);gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    gl.attachShader(prog,s);
  }
  add(gl.VERTEX_SHADER,`#version 300 es
  out vec2 uv;
  void main(){
    vec2 v=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.);
    uv=vec2(v.x,1.-v.y);
    gl_Position=vec4(v*2.-1.,0.,1.);
  }`);
  add(gl.FRAGMENT_SHADER,fragment);
  gl.linkProgram(prog);
  if(!gl.getProgramParameter(prog,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
  for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D,k,gl.LINEAR);
  for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
  const loc=s=>gl.getUniformLocation(prog,s);
  const size=loc("size"),origin=loc("origin"),dive=loc("dive");
  return (w,h,marks,x,y,z)=>{
    const scale=Math.min(devicePixelRatio,2);
    if(canvas.width!==Math.round(w*scale)) canvas.width=Math.round(w*scale);
    if(canvas.height!==Math.round(h*scale)) canvas.height=Math.round(h*scale);
    const {X,Y,data}=field(w,h,marks);
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.uniform2f(size,w,h);gl.uniform2f(origin,x,y);gl.uniform1f(dive,z);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,X,Y,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(data.buffer));
    gl.drawArrays(gl.TRIANGLES,0,3);
  };
}

export function printer(canvas,flat,disable,paint) {
  // Retain the printed sheet across compositor changes when the keyboard opens.
  const plate=document.createElement("canvas");
  const page=canvas.getContext("2d",{alpha:false});
  let draw;
  if(!disable) {
    try { draw=press(plate); } catch(e) { console.warn(e); }
    plate.addEventListener("webglcontextlost",e=>{e.preventDefault();draw=null;paint();});
    plate.addEventListener("webglcontextrestored",()=>{draw=press(plate);paint();});
  }
  return (w,h,marks,x,y,z)=>{
    canvas.hidden=!draw; flat.toggleAttribute("hidden",!!draw);
    if(draw) {
      draw(w,h,marks,x,y,z);
      if(canvas.width!==plate.width)canvas.width=plate.width;
      if(canvas.height!==plate.height)canvas.height=plate.height;
      page.drawImage(plate,0,0);
      return;
    }
    flat.setAttribute("viewBox","0 0 "+w+" "+h);
    const paths=[];
    for(const m of marks) {
      const a=marks.find(i=>i.n===m.n.mate);
      if(a && a.y>m.y) paths.push('<path d="M'+m.x+' '+m.y+'L'+a.x+' '+a.y+'" stroke="#faf3e2" stroke-width="'+Math.min(a.ry,m.ry)+'"/>');
      paths.push('<ellipse fill="#faf3e2" cx="'+m.x+'" cy="'+m.y+'" rx="'+m.rx+'" ry="'+m.ry+'"/>');
    }
    flat.innerHTML='<defs><pattern id="h" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-24) translate('+(-x)+' '+(-y)+')"><path stroke="#383938" stroke-width="3" d="M0 1.5H6"/></pattern></defs><rect width="100%" height="100%" fill="url(#h)"/>'+paths.join("");
  };
}
