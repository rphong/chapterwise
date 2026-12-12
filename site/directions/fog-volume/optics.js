// All distances in camera space, positive Z into the book. Y increases down the page.
const common = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler3D;
uniform vec2 screen, eye;
uniform float aperture, focus, past, phase, aspect, scale;
uniform sampler3D fog, light;
uniform sampler2D shade, typeMask;
uniform vec4 sun, moon, echo;
uniform int steps, shadows;
const vec3 amber=vec3(1.,.49,.142), silver=vec3(.49,.80,1.);
const float start=.98, finish=7.45;
vec2 bearing(vec3 p){return (p.xy/p.z)/vec2(aspect,1.)+.5;}
float grain(vec2 v){
  vec3 p=fract(vec3(v.xyx)*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
float square(float x){return x*x;}

// One density function for primary rays, shadow rays, point sources and threads.
// During a turn the centre of the bank is pushed away from the eye, compressing its rim.
float density(vec3 p){
  vec2 b=bearing(p)-vec2(.5,.47);
  float d=length(b*vec2(1.43,2.52))+.074*abs(p.z-4.);
  float lift=past*(1.-smoothstep(.19,.83,d))*smoothstep(1.1,2.4,p.z);
  vec3 q=p*vec3(.21,.36,.195)+vec3(.53,.14,.031);
  q.y+=.073*sin(p.x*2.65+q.z*2.)+.23*q.x;
  q+=vec3(phase*.061,-lift*.19,-phase*.12-lift*.34);
  float swirl=textureLod(fog,q*.71,0.).r-.5;
  q.xy+=vec2(.25,-.27)*swirl;
  float f=textureLod(fog,q,0.).r;
  float bank=f+.48*swirl+.34*(textureLod(fog,q*3.7,0.).r-.5);
  float mass=smoothstep(.49,.83,bank);
  float stream=.51+.49*cos(11.*(b.y+.25*b.x+.12*sin(p.z*1.3+b.x*4.)));
  return (.021+mass*mass*(.57+stream*2.48))*(1.-lift*.87)*smoothstep(.86,1.84,p.z);
}
float visibility(vec3 from,vec3 to,int count){
  vec3 ds=(to-from)/float(count);
  float optical=0.;
  for(int i=0;i<12;i++){
    if(i>=count) break;
    optical+=density(from+(float(i)+.5)*ds);
  }
  return exp(-length(ds)*optical);
}
float beam(vec3 p,vec3 ray,vec4 lamp){
  vec3 delta=lamp.xyz-p;
  float r2=dot(delta,delta);
  float mu=dot(ray,delta)*inversesqrt(.0001+r2);
  // Henyey-Greenstein, g = .38, with constant 4 pi in the light power
  float ph=.8556*pow(1.1444-.76*mu,-1.5);
  // Shadow of the near sentence, projected into the air along this light ray.
  float glass=(2.13-p.z)/(delta.z+.000001);
  if(glass>0. && glass<1.){
    vec2 ink=bearing(p+glass*delta);
    ph*=1.-.76*textureLod(typeMask,ink,0.).r;
  }
  return lamp.w*ph*visibility(p,lamp.xyz,shadows)/(.027+r2);
}
`;

const triangle = `#version 300 es
out vec2 tex;
void main(){
  tex=vec2((gl_VertexID<<1)&2, gl_VertexID&2);
  gl_Position=vec4(tex*2.-1.,0.,1.);
}`;
const integrate = common+`
in vec2 tex;
out vec4 pixel;
void main(){
  vec2 uv=vec2(tex.x,1.-tex.y);
  vec2 slope=(uv-.5)*vec2(aspect,1.);
  float jitter=grain(gl_FragCoord.xy);
  float angle=6.2831853*grain(gl_FragCoord.yx+19.);
  vec2 disc=sqrt(grain(gl_FragCoord.xy+731.))*vec2(cos(angle),sin(angle))*aperture;
  vec3 origin=vec3(eye+disc,0.);
  vec3 dir=vec3(slope-disc/focus,1.);
  vec3 ray=normalize(dir);
  float dz=(finish-start)/float(steps), ds=dz*length(dir);
  vec3 sum=vec3(0.);
  float T=1.;
  for(int i=0;i<52;i++){
    if(i>=steps || T<.017) break;
    float z=start+(float(i)+.34+.32*jitter)*dz;
    vec3 p=origin+z*dir;
    float sigma=density(p);
    float absorb=1.-exp(-sigma*ds);
    vec3 samplePos=vec3(bearing(p),(z-start)/(finish-start));
    vec3 incident=textureLod(light,samplePos,0.).rgb;
    vec3 scatter=incident*vec3(1.3,1.25,1.2);
    vec3 source=mix(amber,silver,smoothstep(2.05,4.65,moon.z));
    scatter+=amber*beam(p,ray,sun)+source*beam(p,ray,moon);
    if(echo.w>.0001) scatter+=vec3(1.,.70,.36)*beam(p,ray,echo);
    // Cool top light makes the undersides of dense rolls legible.
    vec3 up=vec3(-.54,-1.14,.45);
    float sky=visibility(p,p+up,shadows);
    float ridge=smoothstep(.12,.86,sigma);
    float path=uv.y+.32*(uv.x-.5);
    float bank=exp(-square((path-.32)*4.5))+.47*exp(-square((path-.78)*7.));
    scatter+=vec3(.14,.232,.257)*(.16+2.31*bank)*sky*sky*(.19+ridge);
    sum+=T*absorb*scatter;
    T*=1.-absorb;
  }
  vec3 rgb=sum+T*vec3(.011,.025,.036);
  pixel=vec4(sqrt(1.-exp(-rgb*1.4)),1.);
}`;
const finishPass = common+`
uniform sampler2D air;
in vec2 tex;
out vec4 pixel;
void main(){
  vec2 uv=vec2(tex.x,1.-tex.y);
  vec3 c=texture(air,tex).rgb;
  vec2 v=1.25/vec2(textureSize(air,0));
  vec3 avg=.25*(texture(air,tex+v).rgb+texture(air,tex-v).rgb+
                 texture(air,tex+v*vec2(1.,-1.)).rgb+texture(air,tex-v*vec2(1.,-1.)).rgb);
  c=mix(c,avg,.36);
  float dark=smoothstep(.24,.72,length((uv-.5)*vec2(.89,1.08)));
  c=vec3(.023,.045,.066)+pow(max(c,vec3(0.)),vec3(1.32))*(1.-dark*.81);
  float hush=texture(shade,uv).r;
  // A wider penumbra than the high-frequency source mask, with a soft knee.
  vec3 printLight=.289*(1.-exp(-4.9*c));
  c=mix(c,printLight,1.-square(1.-hush));
  c+=(grain(gl_FragCoord.xy)-.5)*.039;
  pixel=vec4(c,1.);
}`;

// Line integrals over luminous fibres, sampled into round kernels. Each sample has a
// position, tangent, differential length and radius. The lens broadens its footprint.
const sources = common+`
layout(location=0) in vec3 point;
layout(location=1) in vec3 tangent;
layout(location=2) in vec4 props; // world radius, luminosity, warmth, 0 star / 1 thread / 2 named star
out vec3 tint;
out vec4 sizes;
flat out float kind;
void main(){
  kind=props.w;
  vec2 projected=(point.xy-eye)/point.z;
  gl_Position=vec4(projected*vec2(2./aspect,-2.),0.,1.);
  float coc=screen.y*aperture*abs(1./point.z-1./focus);
  float rad=max(.59,props.x*screen.y/point.z);
  vec3 V=normalize(point-vec3(eye,0.));
  float through=visibility(vec3(eye,0.)+V*start,point,min(12,steps/3));
  float flux=props.y*(kind==2.?max(.45,through):through);
  tint=mix(vec3(.50,.79,1.),vec3(1.,.58,.215),props.z);
  if(kind==1.){
    vec3 L=normalize(sun.xyz-point+vec3(.0001));
    float glint=1.-abs(dot(normalize(tangent),L));
    float lit=beam(point,V,sun)+beam(point,V,moon);
    flux*=.72+min(2.6,lit)*(.32+.96*glint);
    rad=max(.72,rad);
    coc*=.39;
  }
  float extent=kind==2.?min(109.,rad*14.+coc*2.):(kind==1.?rad*3.1+coc:rad*6.+coc*1.6);
  gl_PointSize=clamp(2.*extent*scale,2.,246.);
  sizes=vec4(gl_PointSize*.5/scale,rad,coc,flux);
}`;
const splat = common+`
in vec3 tint;
in vec4 sizes;
flat in float kind;
out vec4 pixel;
void main(){
  vec2 p=(gl_PointCoord*2.-1.)*sizes.x;
  float d=length(p), r=sizes.y, c=sizes.z;
  float footprint=sqrt(r*r+c*c);
  float crisp=1.-smoothstep(0.,r*1.7,c);
  float pupil=1.-smoothstep(footprint*.70,footprint*1.07,d);
  float core=mix(pupil,exp(-square(d/r)*1.75),crisp);
  vec3 result;
  if(kind==1.){
    result=tint*(core+.14*exp(-d/footprint))*square(r/footprint);
  } else {
    float energy=mix(.18,1.,square(r/footprint));
    float halo=.35*exp(-d/(1.85*footprint))*sqrt(energy);
    float spikes=0.;
    if(kind==2.){
      vec2 a=abs(mat2(.995,.10,-.10,.995)*p);
      spikes=(exp(-a.y*1.07-a.x/29.)+.80*exp(-a.x*1.24-a.y/14.))*(.15+.85*crisp);
      halo+=.36*exp(-d/27.);
    }
    result=(tint*(halo+spikes)+mix(tint,vec3(1.,.98,.91),.85*crisp)*core*energy);
  }
  vec2 uv=gl_FragCoord.xy/(screen*scale);
  float hush=texture(shade,vec2(uv.x,1.-uv.y)).r;
  pixel=vec4(result*sizes.w*(1.-smoothstep(.83,.988,hush))*(1.-smoothstep(.70,1.,d/sizes.x)),1.);
}`;

function noiseVolume(n) {
  let state=91734;
  const out=new Float32Array(n**3);
  for(let k=4;k<=n;k*=2) {
    const grid=Float32Array.from({length:k**3},()=>((state=Math.imul(16807,state)>>>0)/4294967296-.5));
    const a=new Uint16Array(n),b=new Uint16Array(n),w=new Float32Array(n);
    for(let i=0;i<n;i++){
      const d=i*k/n;
      a[i]=Math.floor(d); b[i]=(a[i]+1)%k;
      const t=d-a[i]; w[i]=t*t*(3-2*t);
    }
    const amp=.77*(4/k)**.69;
    let j=0;
    for(let z=0;z<n;z++) for(let y=0;y<n;y++){
      const i0=(a[z]*k+a[y])*k,i1=(a[z]*k+b[y])*k;
      const i2=(b[z]*k+a[y])*k,i3=(b[z]*k+b[y])*k;
      for(let x=0;x<n;x++,j++){
        const u=a[x],v=b[x],s=w[x],t=w[y];
        const l=(grid[i0+u]*(1-s)+grid[i0+v]*s)*(1-t)+(grid[i1+u]*(1-s)+grid[i1+v]*s)*t;
        const h=(grid[i2+u]*(1-s)+grid[i2+v]*s)*(1-t)+(grid[i3+u]*(1-s)+grid[i3+v]*s)*t;
        out[j]+=amp*(l+(h-l)*w[z]);
      }
    }
  }
  return Uint8Array.from(out,v=>Math.min(255,Math.max(0,128+255*v)));
}


// Frustum grid of diffuse illumination from *all* sources. Principal lights are also
// integrated explicitly, so they can cast shadows at much finer resolution.
const X=72,Y=64,Z=48;
function irradiance(points,aspect) {
  const grid=new Uint8Array(X*Y*Z*4);
  for(let i=0;i<points.length;i+=10) {
    const kind=points[i+9];
    if(kind===1 && (i/10)%7!==0) continue;
    const z=points[i+2],r=kind===1 ? .070:kind===2 ? .28:.119;
    const tx=(points[i]/z/aspect+.5)*X-.5,ty=(points[i+1]/z+.5)*Y-.5,tz=(z-.98)/6.47*Z-.5;
    const dx=Math.max(1,X*r/z/aspect),dy=Math.max(1,Y*r/z),dz=Math.max(1,Z*r/6.47);
    const temp=points[i+8], strength=points[i+7]*(kind===1?60:kind===2?91:163);
    for(let c=Math.max(0,Math.floor(tz-dz));c<Math.min(Z,tz+dz+1);c++) {
      const z2=((c-tz)/dz)**2;
      for(let b=Math.max(0,Math.floor(ty-dy));b<Math.min(Y,ty+dy+1);b++) {
        const yz=z2+((b-ty)/dy)**2;
        if(yz>=1) continue;
        for(let a=Math.max(0,Math.floor(tx-dx));a<Math.min(X,tx+dx+1);a++) {
          const d=yz+((a-tx)/dx)**2;
          if(d>=1) continue;
          const j=4*((c*Y+b)*X+a),s=strength*(1-d)**2;
          grid[j]=Math.min(255,grid[j]+s*(.34+.66*temp));
          grid[j+1]=Math.min(255,grid[j+1]+s*(.76-.28*temp));
          grid[j+2]=Math.min(255,grid[j+2]+s*(1-.91*temp));
        }
      }
    }
  }
  return grid;
}

export function renderer(canvas,fail,query) {
  if(query.get("gl")==="0") return null;
  const g=canvas.getContext("webgl2",{alpha:false,antialias:false,depth:false,preserveDrawingBuffer:true});
  if(!g || g.isContextLost()) return null;
  canvas.addEventListener("webglcontextlost",e=>{e.preventDefault();fail("context lost");});
  const program=(vs,fs)=>{
    const p=g.createProgram();
    for(const [type,src] of [[g.VERTEX_SHADER,vs],[g.FRAGMENT_SHADER,fs]]) {
      const s=g.createShader(type);
      g.shaderSource(s,src);
      g.compileShader(s);
      if(!g.getShaderParameter(s,g.COMPILE_STATUS)) throw Error(g.getShaderInfoLog(s));
      g.attachShader(p,s);
      g.deleteShader(s);
    }
    g.linkProgram(p);
    if(!g.getProgramParameter(p,g.LINK_STATUS)) throw Error(g.getProgramInfoLog(p));
    const loc={};
    for(let i=0;i<g.getProgramParameter(p,g.ACTIVE_UNIFORMS);i++){
      const {name}=g.getActiveUniform(p,i);
      loc[name]=g.getUniformLocation(p,name);
    }
    return params=>{
      g.useProgram(p);
      for(const [k,u] of Object.entries(loc)){
        const v=params[k];
        if(["fog","air","light","shade","typeMask","steps","shadows"].includes(k)) g.uniform1i(u,v);
        else if(typeof v==="number") g.uniform1f(u,v);
        else if(v.length===2) g.uniform2fv(u,v);
        else g.uniform4fv(u,v);
      }
    };
  };
  const march=program(triangle,integrate+(query.get("glbreak")==="1"?"\nbroken shader":""));
  const finish=program(triangle,finishPass),draw=program(sources,splat);
  const tex=(unit,target,mode=g.CLAMP_TO_EDGE)=>{
    g.activeTexture(g.TEXTURE0+unit);
    const t=g.createTexture();
    g.bindTexture(target,t);
    for(const a of [g.TEXTURE_MIN_FILTER,g.TEXTURE_MAG_FILTER]) g.texParameteri(target,a,g.LINEAR);
    for(const a of [g.TEXTURE_WRAP_S,g.TEXTURE_WRAP_T,g.TEXTURE_WRAP_R]) g.texParameteri(target,a,mode);
    return t;
  };
  const fbo=g.createFramebuffer(),buffer=g.createBuffer(),D=g.TEXTURE_3D,P=g.TEXTURE_2D;
  const N=64;
  tex(0,D,g.REPEAT);
  g.texImage3D(D,0,g.R8,N,N,N,0,g.RED,g.UNSIGNED_BYTE,noiseVolume(N));
  tex(1,D);
  g.texStorage3D(D,1,g.RGBA8,X,Y,Z);
  tex(2,P);

  const air=tex(3,P);
  tex(4,P);
  const letters=document.createElement("canvas"),ctx=letters.getContext("2d");
  let inkKey;
  const ext=g.getExtension("WEBGL_debug_renderer_info");
  const software=ext && /swiftshader|llvmpipe|software/i.test(g.getParameter(ext.UNMASKED_RENDERER_WEBGL));
  const max=Math.min(4096,g.getParameter(g.MAX_TEXTURE_SIZE),g.getParameter(g.MAX_RENDERBUFFER_SIZE));
  const sync=new Uint8Array(4);
  let quality=software?0:2, target="",last,mark;
  return (scene,moving=false)=>{
    const {w,h,eye,points,lights,rects}=scene;
    const t=performance.now();
    const dpr=Math.min(devicePixelRatio,2,max/w,max/h,software?1:2);
    const size=[Math.floor(w*dpr),Math.floor(h*dpr)];
    if(canvas.width!==size[0] || canvas.height!==size[1]) [canvas.width,canvas.height]=size;
    const [budget,steps,shadows]=moving ? [[31500,13,2],[65000,16,2],[155000,23,3],[310000,32,4]][quality]
      : software?[184000,27,3]:[Math.min(480000,180000+quality*100000),32+quality*5,4+quality];
    const zoom=Math.min(dpr,Math.sqrt(budget/(w*h)));
    const rw=Math.max(1,Math.round(w*zoom)),rh=Math.max(1,Math.round(h*zoom));
    g.bindFramebuffer(g.FRAMEBUFFER,fbo);
    if(target!==rw+"x"+rh) {
      target=rw+"x"+rh;
      g.activeTexture(g.TEXTURE3);
      g.texImage2D(P,0,g.RGBA,rw,rh,0,g.RGBA,g.UNSIGNED_BYTE,null);
      g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,P,air,0);
      if(g.checkFramebufferStatus(g.FRAMEBUFFER)!==g.FRAMEBUFFER_COMPLETE) throw Error("Incomplete air target");
    }
    if(last!==points){
      last=points;
      g.activeTexture(g.TEXTURE1);
      g.texSubImage3D(D,0,0,0,0,X,Y,Z,g.RGBA,g.UNSIGNED_BYTE,irradiance(points,w/h));
      g.bindBuffer(g.ARRAY_BUFFER,buffer);
      g.bufferData(g.ARRAY_BUFFER,new Float32Array(points),g.DYNAMIC_DRAW);
      for(const [i,count,offset] of [[0,3,0],[1,3,3],[2,4,6]]) {
        g.enableVertexAttribArray(i);
        g.vertexAttribPointer(i,count,g.FLOAT,false,40,offset*4);
      }
    }
    // Exposure falls off softly under type. The aperture never blurs reading controls.
    if(inkKey!==scene.ink.key){
      inkKey=scene.ink.key;
      const ratio=Math.min(1,1600/w,1600/h);
      letters.width=Math.max(1,Math.floor(w*ratio));
      letters.height=Math.max(1,Math.floor(h*ratio));
      ctx.scale(ratio,ratio);
      ctx.fillStyle="white";
      ctx.font=scene.ink.font;
      for(const [line,x,y] of scene.ink.lines) ctx.fillText(line,x,y);
      g.activeTexture(g.TEXTURE4);
      g.texImage2D(P,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,letters);
    }
    if(mark!==rects){
      mark=rects;
      const width=Math.min(1024,Math.ceil(w/3)),height=Math.min(1024,Math.ceil(h/3));
      const pixels=new Uint8Array(width*height);
      // Smooth shoulders outside the text bounds, taking the maximum at overlaps.
      for(const [x,y,sx,sy,pad] of rects) {
        const radius=pad*2.4;
        const dx=width/w,dy=height/h;
        for(let j=Math.max(0,Math.floor((y-radius)*dy));j<Math.min(height,(y+sy+radius)*dy);j++) {
          const b=Math.max(0,Math.abs((j+.5)/dy-y-sy*.5)-sy*.5+3);
          for(let i=Math.max(0,Math.floor((x-radius)*dx));i<Math.min(width,(x+sx+radius)*dx);i++) {
            const a=Math.max(0,Math.abs((i+.5)/dx-x-sx*.5)-sx*.5+3);
            const d=Math.min(1,Math.sqrt(a*a+b*b)/radius);
            const k=j*width+i;
            pixels[k]=Math.max(pixels[k],Math.round(255*(1-d*d*(3-2*d))));
          }
        }
      }
      g.activeTexture(g.TEXTURE2);
      g.pixelStorei(g.UNPACK_ALIGNMENT,1);
      g.texImage2D(P,0,g.R8,width,height,0,g.RED,g.UNSIGNED_BYTE,pixels);
    }
    const params={screen:[w,h],eye,sun:lights[0],moon:lights[1],echo:lights[2],
      aspect:w/h,scale:dpr,steps,shadows,focus:scene.focus,phase:scene.phase,past:scene.past,
      aperture:scene.aperture,typeMask:4,fog:0,light:1,shade:2,air:3};
    g.disable(g.BLEND);
    g.viewport(0,0,rw,rh); march(params); g.drawArrays(g.TRIANGLES,0,3);
    g.bindFramebuffer(g.FRAMEBUFFER,null);
    g.viewport(0,0,...size); finish(params); g.drawArrays(g.TRIANGLES,0,3);
    g.enable(g.BLEND);g.blendFunc(g.ONE,g.ONE);
    draw(params);g.drawArrays(g.POINTS,0,points.length/10);
    if(!moving || query.has("timing")) g.readPixels(0,0,1,1,g.RGBA,g.UNSIGNED_BYTE,sync);
    if(g.getError()!==g.NO_ERROR || g.isContextLost()) throw Error("Graphics interrupted");
    const elapsed=performance.now()-t;
    if(moving){
      if(scene.delta>39 || elapsed>36) quality=Math.max(0,quality-1);
      else if(!software && scene.delta<19 && elapsed<16) quality=Math.min(3,quality+1);
    }
    return {elapsed,moving,rw,rh,steps,shadows,points:points.length/10,software};
  };
}
