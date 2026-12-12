// All distances in camera space, positive Z into the book. Y increases down the page.
const common = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler3D;
uniform vec2 screen, eye;
uniform float aperture, focus, opening, phase, aspect, scale, camera;
uniform sampler3D fog, light;
uniform sampler2D shade;
uniform vec4 sun, moon, echo;
uniform int steps, shadows;
const vec3 amber=vec3(1.,.424,.099), silver=vec3(.38,.77,1.);
const float start=.98, finish=7.45;
vec2 bearing(vec3 p){return (p.xy/p.z)/vec2(aspect,1.)+.5;}
float grain(vec2 v){
  vec3 p=fract(vec3(v.xyx)*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
float square(float x){return x*x;}

// One density function for primary rays, shadow rays, point sources and threads.
// Moving forward advects the noise past the camera. Illumination hollows
// out a channel towards the selected lamp, with the dust pushed to its lip.
float density(vec3 p){
  vec2 b=bearing(p)-vec2(.55,.455);
  vec2 off=p.xy-sun.xy*p.z/sun.z;
  float d=length(off)/(p.z*.39);
  float lift=opening*(1.-smoothstep(.04,.87,d))*smoothstep(.8,1.9,p.z);
  vec3 q=(p+vec3(0.,0.,camera))*vec3(.22,.39,.172)+vec3(.53,.14,.031);
  float curve=.095*sin(p.x*2.45+q.z*1.91)+.23*q.x;
  q.y+=curve;
  q+=vec3(phase*.061,-lift*.13,-phase*.12-lift*.34);
  float swirl=textureLod(fog,q*.71,0.).r-.5;
  q.xy+=vec2(.35,-.29)*swirl;
  float f=textureLod(fog,q,0.).r;
  float detail=textureLod(fog,q*3.7,0.).r-.5;
  float bank=f+.47*swirl+.40*detail;
  float mass=smoothstep(.49,.84,bank);
  float stream=.51+.49*cos(12.*(b.y+.29*b.x+.11*sin(p.z*1.3+b.x*4.)));
  return (.017+mass*mass*(.69+stream*2.33))*(1.-lift*.88)*smoothstep(.82,1.62,p.z);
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
  return lamp.w*ph*visibility(p,lamp.xyz,shadows)/(.054+1.18*r2);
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
    vec3 scatter=incident*vec3(1.09,1.07,1.03);
    vec3 source=mix(amber,silver,smoothstep(2.05,4.65,moon.z));
    scatter+=amber*beam(p,ray,sun)+source*beam(p,ray,moon);
    if(echo.w>.0001) scatter+=vec3(1.,.59,.22)*beam(p,ray,echo);
    // Cool top light makes the undersides of dense rolls legible.
    vec3 up=vec3(-.54,-1.14,.45);
    float sky=visibility(p,p+up,shadows);
    float ridge=smoothstep(.12,.86,sigma);
    vec2 b=uv-vec2(.556,.45);
    float path=b.y+.36*b.x+.078*sin(b.x*10.+p.z*.47);
    float spiral=length(b*vec2(1.,1.41))+.32*path;
    float bank=exp(-square((spiral-.316)*6.2))+.32*exp(-square(path*4.));
    vec3 daylight=mix(vec3(.018,.12,.199),vec3(.265,.58,.693),sky);
    scatter+=daylight*(.061+1.49*bank)*sky*sky*(.145+ridge);
    // Slim, backlit eddies appear along the edge of the hollow. Integrate
    // them at the same depth as the bank so nearer air can obscure them.
    float edge=exp(-square((spiral-.343)*12.5))*ridge*sky;
    vec3 twist=(p+vec3(0.,0.,camera))*vec3(.44,.76,.41);
    float wisps=textureLod(fog,twist+vec3(sigma*.12,0.,0.),0.).r;
    scatter+=edge*vec3(.26,.41,.48)*smoothstep(.41,.74,wisps);
    sum+=T*absorb*scatter;
    T*=1.-absorb;
  }
  vec3 rgb=sum+T*vec3(.004,.018,.032);
  pixel=vec4(sqrt(1.-exp(-rgb*1.09)),1.);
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
  c=mix(c,avg,.26);
  float dark=smoothstep(.24,.72,length((uv-.5)*vec2(.89,1.08)));
  c=vec3(.011,.041,.074)+pow(max(c,vec3(0.)),vec3(1.47))*(1.-dark*.77);
  float hush=texture(shade,uv).g;
  // A wider penumbra than the high-frequency source mask, with a soft knee.
  vec3 printLight=vec3(.163,.235,.277)*(1.-exp(-4.2*c));
  c=mix(c,printLight,1.-square(1.-hush));
  c+=(grain(gl_FragCoord.xy)-.5)*.046;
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
  float flux=props.y*(kind==2.?max(.59,through):kind==3.?max(.39,through):through);
  tint=mix(vec3(.42,.79,1.),vec3(1.,.526,.147),props.z);
  if(kind==1.){
    vec3 L=normalize(sun.xyz-point+vec3(.0001));
    float glint=1.-abs(dot(normalize(tangent),L));
    float lit=beam(point,V,sun)+beam(point,V,moon);
    flux*=.72+min(2.6,lit)*(.195+.74*glint);
    rad=max(.80,rad);
    coc*=.24;
  }
  float extent=kind==2.?min(118.,rad*21.+coc*2.):(kind==1.?rad*3.1+coc:rad*6.+coc*1.6);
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
  if(kind==3.){
    d=0.;
    result=tint;
  } else if(kind==1.){
    result=tint*(core+.14*exp(-d/footprint))*square(r/footprint);
  } else {
    float energy=mix(.11,1.,square(r/footprint));
    float halo=.35*exp(-d/(1.85*footprint))*sqrt(energy);
    float spikes=0.;
    if(kind==2.){
      vec2 a=abs(mat2(.991,.133,-.133,.991)*p);
      spikes=(exp(-a.y*1.07-a.x/39.)+.80*exp(-a.x*1.24-a.y/19.))*(.15+.85*crisp);
      vec2 b=abs(mat2(.707,.707,-.707,.707)*a);
      spikes+=.31*crisp*exp(-b.x/10.-b.y*1.65);
      // Defocused rings are proportional to the projected source radius.
      float theta=atan(p.y,p.x);
      float ring=exp(-square((d-6.8*r)/(1.+.09*r)));
      halo+=.25*exp(-d/27.)+.026*(1.+cos(theta*5.))*ring*crisp;
      spikes+=.16*crisp*pow(abs(cos(theta*7.+.6)),24.)*exp(-d/10.);
    }
    result=(tint*(halo+spikes)+mix(tint,vec3(1.,.98,.91),.85*crisp)*core*energy);
  }
  vec2 uv=gl_FragCoord.xy/(screen*scale);
  float hush=texture(shade,vec2(uv.x,1.-uv.y)).r;
  pixel=vec4(result*sizes.w*(1.-smoothstep(.03,.98,hush))*(1.-smoothstep(.70,1.,d/sizes.x)),1.);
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
    if(kind===3) continue;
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
        if(["fog","air","light","shade","steps","shadows"].includes(k)) g.uniform1i(u,v);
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


  const ext=g.getExtension("WEBGL_debug_renderer_info");
  const software=ext && /swiftshader|llvmpipe|software/i.test(g.getParameter(ext.UNMASKED_RENDERER_WEBGL));
  const max=Math.min(4096,g.getParameter(g.MAX_TEXTURE_SIZE),g.getParameter(g.MAX_RENDERBUFFER_SIZE));
  const sync=new Uint8Array(4);
  let quality=software?0:1, target="",last,mark,headroom=0;
  return (scene,moving=false)=>{
    const {w,h,eye,points,pointCount,lights,rects}=scene;
    const t=performance.now();
    const dpr=Math.min(devicePixelRatio,2,max/w,max/h,software?1:2,Math.sqrt(2850000/(w*h)));
    const size=[Math.floor(w*dpr),Math.floor(h*dpr)];
    if(canvas.width!==size[0] || canvas.height!==size[1]) [canvas.width,canvas.height]=size;
    const [budget,steps,shadows]=moving ? [[26000,13,2],[54000,16,2],[108000,21,3],[194000,28,4]][quality]
      : software?[225000,30,3]:[Math.min(480000,180000+quality*100000),32+quality*5,4+quality];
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
    // Use measured DOM bounds to limit the light behind the lettering.
    if(mark!==rects){
      mark=rects;
      const width=Math.min(1024,Math.ceil(w/3)),height=Math.min(1024,Math.ceil(h/3));
      const pixels=new Uint8Array(width*height*2);
      // Smooth shoulders outside the text bounds, taking the maximum at overlaps.
      for(const [x,y,sx,sy,pad] of rects) {
        if(!pad)continue;
        // Two independent apertures. The red channel protects actual glyphs
        // from sparks, green feathers the exposure over a much wider ellipse.
        const radius=pad*6, dx=width/w,dy=height/h;
        const mx=x+sx*.5,my=y+sy*.5;
        const ax=.68*sx+radius,ay=.54*sy+radius*.69;
        for(let j=Math.max(0,Math.floor((my-ay)*dy));j<Math.min(height,(my+ay)*dy);j++) {
          const by=Math.abs((j+.5)/dy-my);
          for(let i=Math.max(0,Math.floor((mx-ax)*dx));i<Math.min(width,(mx+ax)*dx);i++) {
            const bx=Math.abs((i+.5)/dx-mx),k=2*(j*width+i);
            const d=Math.min(1,Math.sqrt(Math.max(0,bx-sx*.5)**2+Math.max(0,by-sy*.5)**2)/22);
            const fall=Math.min(1,(bx/ax)**2+(by/ay)**2);
            pixels[k]=Math.max(pixels[k],Math.round(255*(1-d*d*(3-2*d))));
            pixels[k+1]=Math.max(pixels[k+1],Math.round(255*(1-fall)*(1-fall)));
          }
        }
      }
      g.activeTexture(g.TEXTURE2);
      g.pixelStorei(g.UNPACK_ALIGNMENT,1);
      g.texImage2D(P,0,g.RG8,width,height,0,g.RG,g.UNSIGNED_BYTE,pixels);
    }
    const params={screen:[w,h],eye,sun:lights[0],moon:lights[1],echo:lights[2],
      aspect:w/h,scale:dpr,steps,shadows,focus:scene.focus,phase:scene.phase,camera:scene.camera,opening:scene.opening,
      aperture:scene.aperture,fog:0,light:1,shade:2,air:3};
    g.disable(g.BLEND);
    g.viewport(0,0,rw,rh); march(params); g.drawArrays(g.TRIANGLES,0,3);
    g.bindFramebuffer(g.FRAMEBUFFER,null);
    g.viewport(0,0,...size); finish(params); g.drawArrays(g.TRIANGLES,0,3);
    g.enable(g.BLEND);g.blendFunc(g.ONE,g.ONE);
    draw(params);g.drawArrays(g.POINTS,0,pointCount);
    if(points.length/10>pointCount) g.drawArrays(g.LINES,pointCount,points.length/10-pointCount);
    if(query.has("timing") || !moving && software) g.readPixels(0,0,1,1,g.RGBA,g.UNSIGNED_BYTE,sync);
    if(g.getError()!==g.NO_ERROR || g.isContextLost()) throw Error("Graphics interrupted");
    const elapsed=performance.now()-t;
    if(moving){
      if(scene.delta>26 || elapsed>22) {quality=Math.max(0,quality-1);headroom=0;}
      else if(!software && scene.delta<18 && elapsed<13){
        if(++headroom>=7){quality=Math.min(3,quality+1);headroom=0;}
      } else headroom=0;
    }
    return {elapsed,moving,rw,rh,steps,shadows,points:points.length/10,software,quality};
  };
}
