// The fold, the wide sheet and the small chapter impressions use the same mould.
const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec2 uv;
layout(location=1) in vec4 circle;
layout(location=2) in vec4 state;
uniform vec2 size;
out vec2 p;
out vec2 sheet;
out float height;
flat out vec4 s;
flat out float radius;
void main(){
  float x=dot(uv,uv);
  height=circle.w*pow(max(0.,1.-x),1.35);
  vec2 pos=circle.xy+circle.z*(uv+height*vec2(-.014,-.047));
  sheet=pos/size;
  gl_Position=vec4(sheet*vec2(2.,-2.)+vec2(-1.,1.),-height*.15,1.);
  p=uv;
  s=state;
  radius=circle.z;
}`;
const fragment = `#version 300 es
precision highp float;
in vec2 p;
in vec2 sheet;
in float height;
flat in vec4 s;
flat in float radius;
out vec4 color;
float bump(float x){return exp(-x*x);}
float band(float r,float at,float w){return bump((r-at)/w);}
void main(){
  float r=length(p);
  float w=max(.003,.62/radius);
  float key=step(1.5,s.x);
  float small=step(.5,s.x)*(1.-key);
  float up=smoothstep(-.4,.45,s.y);
  float lt=dot(normalize(p+vec2(.00001)),vec2(-.52,-.855));
  float light=lt*(up*2.-1.);
  float k=1.-smoothstep(.96-w,1.0+w,r);
  float shadow=length((p-vec2(.042,.082)*(.35+up)) * vec2(1.,.99));
  float shade=band(shadow,.87,.135)*(.40+.29*up);
  vec3 red=vec3(.52,.078,.119);
  vec3 deep=vec3(.89,.245,.185);
  vec3 milk=vec3(1.,.975,.77);
  vec3 peach=vec3(1.,.585,.337);
  vec3 amber=vec3(1.,.85,.49);
  vec3 gloss=vec3(1.,.997,.918);
  vec3 plum=vec3(.19,.034,.14);
  vec3 face=mix(mix(peach,deep,.12),mix(milk,amber,.4),up);
  face=mix(face,vec3(1.,.94,.59),s.z*.65);
  face=mix(face,mix(vec3(.70,.152,.18),vec3(1.,.915,.58),up),small);
  face=mix(face,mix(vec3(.45,.062,.19),plum,.83),key);
  vec3 low=mix(red,vec3(.92,.33,.105),up);
  low=mix(low,vec3(.079,.009,.111),key);

  // Slope from the actual displaced triangles, softened towards the analytic cap.
  vec3 g=vec3(p,height);
  vec3 normal=normalize(-cross(dFdx(g),dFdy(g)));
  vec3 n=normalize(mix(vec3(p*s.y*1.68,.78),normal,.34));
  vec3 reflected=reflect(vec3(0.,0.,-1.),n);
  float sky=dot(n,vec3(-.47,-.69,.55));
  float wall=smoothstep(.51,.958,r);
  vec3 c=face*(.988+.105*sky);
  c=mix(c,low,(.56-.39*light)*wall);
  c+=vec3(.055,.08,.068)*height;
  c+=vec3(.19,.105,.08)*bump((p.x+p.y*.51+.54)/.47)*.37;
  c+=mix(vec3(.17,.24,.108),vec3(.115,.03,.103),key)*band(r,.72,.19)*max(0.,-light);
  c+=vec3(.15,.145,.116)*pow(max(0.,sky),5.);
  // The rectangular light and a grazing strip reflect from opposite edges.
  float strip=band(dot(n.xy,vec2(.42,.91)),-.78,.063)*smoothstep(.28,.78,r);
  float lobe=band(r,.815,.03)*smoothstep(.47,.93,light);
  float burn=band(r,.764,.07)*pow(max(0.,light),12.);
  float rim=band(r,.875,.016+w*.25)*smoothstep(-.74,.35,-light);
  c=mix(c,gloss,min(.95,(strip*.52+lobe*.85+burn*.57+rim*.49)*(.5+abs(s.y)*.5)));
  c+=vec3(.093,.073,.052)*smoothstep(.35,.8,reflected.y)*band(r,.6,.25);
  c=mix(c,low,.72*band(r,.915,.045));
  c+=gloss*band(r,.948,.019+w*.36)*(.205+.20*lt);
  c=mix(c,low,band(r,.992,.014+w*.45)*.52);
  c+=vec3(.35,.263,.121)*band(r,.893,.007)*smoothstep(-.26,.61,-lt);
  c+=vec3(.18,.165,.149)*band(r,.635,.055)*bump((lt-.965)/.042);
  vec3 edge=mix(vec3(.97,.39,.22),vec3(1.,.88,.55),.5+.49*lt);
  edge=mix(edge,gloss,smoothstep(.55,.89,lt)*band(r,1.02,.017));
  vec3 lip=mix(edge,c,k);
  lip=mix(lip,low,.35*band(r,1.033,.015));
  lip=mix(lip,gloss,.66*band(r,1.053,.014)*max(.0,-lt));
  lip+=vec3(.027,.019,.014)*(fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))-.5);
  float outer=1.-smoothstep(1.032-w,1.068+w,r);
  float alpha=outer+(1.-outer)*shade;
  color=vec4(mix(mix(red,plum,.31),lip,outer/max(.001,alpha)),alpha);
}`;

function mesh(gl,n) {
  const vao=gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vertices=[],indices=[];
  for(let y=0;y<=n;y++) for(let x=0;x<=n;x++) {
    vertices.push((x/n-.5)*2.66,(y/n-.5)*2.66);
    const a=y*(n+1)+x;
    if(x<n&&y<n) indices.push(a,a+1,a+n+1,a+1,a+n+2,a+n+1);
  }
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertices),gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(indices),gl.STATIC_DRAW);
  const data=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,data);
  for(const i of [1,2]) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i,4,gl.FLOAT,false,32,(i-1)*16);
    gl.vertexAttribDivisor(i,1);
  }
  return points=>{
    if(!points.length) return;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,data);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(points),gl.DYNAMIC_DRAW);
    gl.drawElementsInstanced(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0,points.length/8);
  };
}

export function surface(canvas,onLoss) {
  const gl=canvas.getContext("webgl2",{alpha:true,premultipliedAlpha:true,antialias:false,depth:false});
  if(!gl) throw new Error("No graphics");
  canvas.addEventListener("webglcontextlost",event=>{
    event.preventDefault();
    onLoss();
  });
  const prog=gl.createProgram();
  for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
    const sh=gl.createShader(type);
    gl.shaderSource(sh,source);
    gl.compileShader(sh);
    if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
    gl.attachShader(prog,sh);
    gl.deleteShader(sh);
  }
  gl.linkProgram(prog);
  if(!gl.getProgramParameter(prog,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  const size=gl.getUniformLocation(prog,"size");
  const close=mesh(gl,32),far=mesh(gl,6);
  return {
    draw(w,h,balls) {
      const scale=Math.min(2,devicePixelRatio,4096/w,4096/h);
      const width=Math.round(w*scale),height=Math.round(h*scale);
      if(canvas.width!==width||canvas.height!==height) {
        canvas.width=width;
        canvas.height=height;
        gl.viewport(0,0,width,height);
      }
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(size,w,h);
      let layer=[],tiny=[],dents=[],dots=[];
      for(const {x,y,r,z,kind,lit} of balls) {
        if(r<=0 || x+1.33*r<0||x-1.33*r>w||y+1.33*r<0||y-1.33*r>h) continue;
        (kind===1?(r<13?dots:dents):(r<13?tiny:layer)).push(x,y,r,z,kind,z,lit?1:0,0);
      }
      // Keep dents above their parent even in the smallest impressions.
      far(tiny);
      close(layer);
      far(dots);
      close(dents);
      gl.flush();
    },
    dispose(){gl.getExtension("WEBGL_lose_context")?.loseContext()}
  };
}

// A short membrane strike, one fundamental and two damped radial modes.
export class Sound {
  enable() {
    this.ctx=new AudioContext();
    this.ctx.resume();
  }
  stop() {
    this.ctx?.close();
    this.ctx=null;
  }
  strike(r,pitch) {
    if(!this.ctx) return;
    const ctx=this.ctx,t=ctx.currentTime;
    const hz=(r.up?321:168)*Math.pow(2,pitch/12);
    for(const [ratio,level,decay] of [[1,.13,.184],[1.59,.051,.086],[2.14,.025,.071]]) {
      const osc=ctx.createOscillator(),amp=ctx.createGain();
      osc.frequency.setValueAtTime(hz*ratio*(r.up?.54:1.52),t);
      osc.frequency.exponentialRampToValueAtTime(hz*ratio,t+.045);
      amp.gain.setValueAtTime(.0001,t);
      amp.gain.exponentialRampToValueAtTime(level,t+.005);
      amp.gain.exponentialRampToValueAtTime(.0001,t+decay);
      osc.connect(amp).connect(ctx.destination);
      osc.start(t);
      osc.stop(t+decay);
    }
  }
}
