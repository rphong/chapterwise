// The microscope and both dishes share a renderer and one membrane model.
const vertex = `#version 300 es
uniform vec2 extent;
uniform vec4 bounds;
out vec2 pos;
void main(){
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  pos = bounds.xy + corner * bounds.zw;
  gl_Position = vec4((pos / extent * 2. - 1.) * vec2(1.,-1.),0.,1.);
}`;

const fragment = `#version 300 es
precision highp float;
uniform vec4 body, mate;
uniform float neck, pixel;
uniform sampler2D grain;
in vec2 pos;
out vec4 color;
float noise(vec2 p){return texture(grain,p/256.).r;}
float spot(float d,float w){return 1.-smoothstep(0., w, abs(d));}
float skin(vec2 p,vec4 b){
  vec2 q=(p-b.xy)/b.z;
  vec2 uv=q*3.4+b.w*30.;
  return (length(q)-.977 + (noise(uv)-.5)*.05+(noise(uv*3.)-.5)*.021)*b.z;
}
float joinCells(float a,float b,float width) {
  float h=max(width-abs(a-b),0.)/width;
  return min(a,b)-width*h*h*.25;
}
void main(){
  float a=skin(pos,body);
  float b=neck>0.?skin(pos,mate):1.e5;
  vec4 cell=a<b?body:mate;
  float r=cell.z;
  float field=neck>0.?joinCells(a,b,neck*min(body.z,mate.z)*.93):a;
  vec2 p=(pos-cell.xy)/r;
  float f=-field/r;
  vec2 uv=p+cell.w*vec2(14.91,8.352);
  float coarse=noise(uv*5.)*.61+noise(uv*13.)*.32+noise(uv*36.)*.17;
  float fine=noise(uv*63.);
  float grit=noise(uv*174.);
  float air=spot(length(p-vec2(.04,.09))-.83,.46);
  if(field>pixel){
    color=vec4(.53,.095,.012,air*.29*spot(field,.42*r));
    return;
  }
  // Oblique transmitted light, granular interior and two refractive edges.
  vec2 dir=p/(.015+length(p));
  float light=dot(dir,vec2(-.49,-.87));
  float t=coarse*.75+fine*.24+grit*.17-.22;
  bool pale=cell.w<.5;
  vec3 rind=pale?vec3(.89,.33,.014):vec3(.79,.059,.012);
  vec3 hot=pale?vec3(1.,.94,.43):vec3(1.,.60,.115);
  vec3 rgb=mix(rind,hot,clamp(t*1.56+.25*light+.11*sin(cell.w*13.),0.,1.));
  float angle=atan(p.y,p.x);
  float hairs=noise(vec2(angle*32.,f*8.)+cell.w);
  rgb+=.27*spot(f-.17,.16)*(hairs-.26);
  rgb+=vec3(.25,.27,.13)*spot(f-.19,.2)*max(0.,-light);
  rgb+=vec3(.21,.18,.13)*step(.86,fine)*smoothstep(.05,.26,f);
  // Nucleus, small vacuoles and internal meniscus.
  vec2 core=p-.24*vec2(cos(cell.w*5.7),sin(cell.w*9.2));
  float radial=length(core)+.14*(coarse-.5)+.038*(fine-.5);
  float nuc=1.-smoothstep(.23,.39,radial);
  rgb=mix(rgb,vec3(.58,.047,.002)+vec3(.36,.13,.024)*t,nuc*.96);
  rgb+=spot(radial-.368,.046)*vec3(.31,.22,.1);
  rgb+=spot(length(core+vec2(.09,.126)),.14)*vec3(.55,.29,.18);
  vec2 grid=uv*7.;
  vec2 offset=fract(grid)-.5;
  float value=noise(floor(grid)+.5);
  float bubbles=length(offset+vec2(.23,-.15)*(value-.4));
  rgb+=step(.69,value)*spot(bubbles-.16,.073)*vec3(.51,.37,.26);
  rgb-=step(.69,value)*spot(bubbles,.14)*vec3(.14,.12,.07);
  rgb-=spot(f-.093,.054)*vec3(.32,.26,.1);
  rgb+=spot(f-.052,.045)*vec3(.61,.58,.34);
  rgb=mix(rgb,rind*.86,1.-smoothstep(.003,.035,f));
  float glint=spot(f-.125,.05)*smoothstep(.61,.98,light);
  glint+=spot(f-.073,.039)*smoothstep(.64,1.,-light);
  glint+=spot(length(p+vec2(.5,.49)),.18)*.87;
  rgb=mix(rgb,vec3(1.,1.,.91),glint);
  color=vec4(rgb,1.-.5*smoothstep(-pixel,pixel,field));
}`;

function programFor(gl) {
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(prog, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  const bytes = new Uint8Array(256 * 256);
  let x = 821;
  for (let i = 0; i < bytes.length; i++) {
    x = (Math.imul(x,1664525) + 1013904223) >>> 0;
    bytes[i] = x >>> 24;
  }
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, bytes);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const loc = key => gl.getUniformLocation(prog, key);
  const extent = loc('extent'), pixel = loc('pixel'), bounds = loc('bounds');
  const body = loc('body'), mate = loc('mate'), neck = loc('neck');
  function setBody(id, b) { gl.uniform4f(id, b.x, b.y, b.r, b.cell.index); }
  return function draw(w, h, scale, list) {
    gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(extent,w,h);
    gl.uniform1f(pixel,1 / scale);
    for (const b of list) {
      if (b.r < .5) continue;
      const p = b.k > 0 && b.other ? b.other : b;
      const x = Math.min(b.x-b.r*1.25,p.x-p.r*1.25), y = Math.min(b.y-b.r*1.25,p.y-p.r*1.25);
      const right = Math.max(b.x+b.r*1.34,p.x+p.r*1.34), bottom = Math.max(b.y+b.r*1.37,p.y+p.r*1.37);
      gl.uniform4f(bounds,x,y,right-x,bottom-y);
      setBody(body,b);
      setBody(mate,p);
      gl.uniform1f(neck,p === b ? 0 : b.k);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    }
  };
}

function fallback(ctx, scale, list) {
  ctx.setTransform(scale,0,0,scale,0,0);
  ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);
  for (const b of list) {
    const { x, y, r, other, k } = b;
    if (r < .5) continue;
    if (other && k > 0) {
      ctx.beginPath(); ctx.moveTo(other.x,other.y); ctx.lineTo(x,y);
      ctx.strokeStyle = '#ef550d'; ctx.lineWidth = k * r; ctx.stroke();
    }
    const grad = ctx.createRadialGradient(x-r*.2,y-r*.3,0,x,y,r);
    ['#fff9bd','#bb3204','#f66919',b.cell.index ? '#fc9131' : '#ffe478','#b13c09','#fff2a2','#c13610']
      .forEach((v,i) => grad.addColorStop([0,.22,.33,.77,.88,.94,1][i],v));
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fill();
  }
}

export function surface(host, repaint) {
  const make = () => host.appendChild(document.createElement('canvas'));
  const canvas = make();
  let gl, draw, flat;
  function init() {
    try {
      gl = canvas.getContext('webgl2', { alpha:true, antialias:false, depth:false });
      if (gl) draw = programFor(gl);
    } catch (error) { console.warn(error.message); }
    canvas.hidden = !draw;
    if (!draw && !flat) flat = make().getContext('2d');
    if (flat) flat.canvas.hidden = !!draw;
  }
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    draw = null;
    canvas.hidden = true;
    if (!flat) flat = make().getContext('2d');
    flat.canvas.hidden = false;
    repaint();
  });
  canvas.addEventListener('webglcontextrestored', () => { init(); repaint(); });
  init();
  return {
    paint(w,h,list) {
      const scale = Math.min(devicePixelRatio,2,4096/w,4096/h);
      const target = draw ? canvas : flat.canvas;
      const width = Math.floor(w*scale), height = Math.floor(h*scale);
      if (target.width !== width || target.height !== height) {
        target.width = width; target.height = height;
      }
      if (draw) draw(w,h,scale,list);
      else fallback(flat,scale,list);
    },
    dispose() {
      repaint = () => {};
      if (gl && !gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext();
      host.replaceChildren();
    }
  };
}
