// The target is an input to the press only. The lens and the little print use its output.
const stock = "#fff0f6";
export function canvas(w, h) {
  const el = document.createElement("canvas");
  el.width = Math.min(4096, Math.ceil(w));
  el.height = Math.min(4096, Math.ceil(h));
  return el;
}

const quad = `#version 300 es
out vec2 uv;
void main(){
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p*2.-1.,0.,1.);
  uv = p;
}`;

const common = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D letters, work;
uniform vec2 px;
out vec4 result;
float typeAt(vec2 p) { return texture(letters, p).a; }
`;

// R = optical density of the current impression, G = local ink budget.
// A tent over the neighbouring print samples estimates the low-frequency error.
// Iterate on the continuous coverage of the dots before screening for output.
const relax = common + `
uniform sampler2D goal;
uniform int stepNo;
uniform float strength;
void main(){
  float a = typeAt(uv);
  float t = texture(goal, uv).a;
  float k = .025 + .39*t;
  if(stepNo>0) {
    vec2 r = px * (stepNo==1 ? 3.2 : 1.65);
    float blurred = 0.;
    for (int y=-1; y<=1; y++) {
      for (int x=-1; x<=1; x++) {
        float w = float((2-abs(x))*(2-abs(y)));
        blurred += w*texture(work,uv+vec2(float(x),float(y))*r).r;
      }
    }
    float residual = .062+strength*t - blurred/16.;
    k = clamp(texture(work,uv).g + .88*residual, .0, .79);
  }
  float coverage = mix(.82*a,1.,k*a*.29);
  result = vec4(coverage + (1.-coverage)*k*.69,k,0.,1.);
}`;

const screen = common + `
uniform float pitch;
void main(){
  float k = texture(work,uv).g;
  float a = typeAt(uv);
  vec2 d = px*.92;
  float edge = max(max(typeAt(uv+vec2(d.x,0)),typeAt(uv-vec2(d.x,0))),
                   max(typeAt(uv+vec2(0,d.y)),typeAt(uv-vec2(0,d.y))));
  // Leave clear space around stems and inside small counters.
  float free = 1.-smoothstep(.018,.8,edge);
  float type = max(a,edge*.41*k);
  vec2 q = mat2(.92388,.38268,-.38268,.92388)*((uv/px)/pitch);
  vec2 cell = fract(q)-.5;
  float r = sqrt(k*.316);
  float dotInk = 1.-smoothstep(r-.08,r+.08,length(cell));
  dotInk *= free*smoothstep(.01,.09,k);
  vec3 paper = vec3(255.,240.,246.);
  vec3 tint = mix(paper,vec3(244.,71.,138.),dotInk);
  vec3 plum = mix(vec3(66.,18.,62.),vec3(33.,0.,30.),k*1.25);
  result = vec4(mix(tint,plum,type)/255.,1.);
}`;

function press(onLost) {
  const surface = canvas(1, 1);
  const gl = surface.getContext("webgl2", {alpha:false, antialias:false, depth:false, stencil:false});
  if (!gl) return null;
  surface.addEventListener("webglcontextlost", ev => {
    ev.preventDefault();
    onLost();
  });
  function shader(type, code) {
    const s = gl.createShader(type);
    gl.shaderSource(s, code);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    return s;
  }
  function program(code) {
    const p = gl.createProgram();
    for (const s of [shader(gl.VERTEX_SHADER, quad), shader(gl.FRAGMENT_SHADER, code)]) {
      gl.attachShader(p,s);
      gl.deleteShader(s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    return p;
  }
  const solve = program(relax);
  const finish = program(screen);
  const fb = gl.createFramebuffer();
  function draw(type, target, ratio, far) {
    const w = surface.width = type.width, h = surface.height = type.height;
    const sw = Math.ceil(w/ratio), sh = Math.ceil(h/ratio);
    const textures = [];
    function tex(unit, input) {
      const t = gl.createTexture();
      textures.push(t);
      gl.activeTexture(gl.TEXTURE0+unit);
      gl.bindTexture(gl.TEXTURE_2D,t);
      for (const name of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])
        gl.texParameteri(gl.TEXTURE_2D,name,gl.LINEAR);
      for (const name of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])
        gl.texParameteri(gl.TEXTURE_2D,name,gl.CLAMP_TO_EDGE);
      if (input) gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,input);
      else gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,sw,sh,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      return t;
    }
    const loc = (p, key) => gl.getUniformLocation(p,key);
    function use(p) {
      gl.useProgram(p);
      gl.uniform1i(loc(p,"letters"),0);
      gl.uniform2f(loc(p,"px"),ratio/w,ratio/h);
    }
    try {
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
      tex(0,type);
      tex(1,target);
      const pass = [tex(2),tex(3)];
      use(solve);
      gl.uniform1i(loc(solve,"goal"),1);
      gl.uniform1f(loc(solve,"strength"),far ? .442 : .353);
      gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
      gl.viewport(0,0,sw,sh);
      const rounds = 4;
      for (let i = 0; i < rounds; i++) {
        gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,pass[i%2],0);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) throw Error("Print buffer");
        gl.uniform1i(loc(solve,"work"),2+(i+1)%2);
        gl.uniform1i(loc(solve,"stepNo"),i);
        gl.drawArrays(gl.TRIANGLES,0,3);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      gl.viewport(0,0,w,h);
      use(finish);
      gl.uniform1i(loc(finish,"work"),2+(rounds-1)%2);
      gl.uniform1f(loc(finish,"pitch"),far ? 2.15 : 2.62);
      gl.drawArrays(gl.TRIANGLES,0,3);
      if (gl.isContextLost() || gl.getError()!==gl.NO_ERROR) throw Error("Print interrupted");
      const out = canvas(w,h);
      out.getContext("2d").drawImage(surface,0,0);
      return out;
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,null,0);
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      for (const t of textures) gl.deleteTexture(t);
      surface.width = surface.height = 1;
    }
  }
  return draw;
}

// Match the actual DOM line breaks. All distances are measured from its baseline.
function typePlate(box, ratio) {
  const bounds = box.getBoundingClientRect();
  const page = canvas(bounds.width*ratio,bounds.height*ratio);
  const ctx = page.getContext("2d");
  ctx.scale(ratio,ratio);
  const rows = [];
  const range = new Range();
  for (const p of box.querySelectorAll("p")) {
    const base = p.firstElementChild.getBoundingClientRect().top-bounds.top;
    const leading = parseFloat(getComputedStyle(p).lineHeight);
    for (const span of p.querySelectorAll("span")) {
      const css = getComputedStyle(span);
      ctx.font = css.fontStyle+" "+css.fontWeight+" "+css.fontSize+" "+css.fontFamily;
      const node = span.firstChild;
      const lines = [];
      for (const word of node.data.matchAll(/\S+/g)) {
        range.setStart(node,word.index);
        range.setEnd(node,word.index+word[0].length);
        const rect = range.getBoundingClientRect();
        const y = base+Math.round((rect.top+rect.height*.5-bounds.top+parseFloat(css.fontSize)*.32-base)/leading)*leading;
        if (lines.at(-1)?.y !== y) lines.push({x:rect.left-bounds.left,y,start:word.index});
        lines.at(-1).end = word.index+word[0].length;
      }
      for (const l of lines) {
        const str = node.data.slice(l.start,l.end);
        ctx.fillText(str,l.x,l.y);
        rows.push({y:l.y,x:l.x+ctx.measureText(str).width});
      }
    }
  }
  return {page,rows};
}

// Set one word to each paragraph where possible. Fit the actual ink bounds,
// including the capital and the descenders, rather than the font's em box.
function targetPlate(type, name, far, rows, ratio) {
  const mask = canvas(type.width,type.height);
  const g = mask.getContext("2d",{willReadFrequently:true});
  g.font = "900 160px Fraunces";
  g.letterSpacing = "-3px";
  const words = name.split(/\s+/);
  let lines = [name];
  if (words.length > 1 && type.height/type.width > .28) {
    let cost = Infinity;
    for (let i=1; i<words.length; i++) {
      const split = [words.slice(0,i).join(" "),words.slice(i).join(" ")];
      const width = Math.max(...split.map(s=>g.measureText(s).width));
      if (width < cost) { lines = split; cost = width; }
    }
  }
  const h = mask.height/lines.length;
  lines.forEach((line,i)=>{
    const m = g.measureText(line);
    const w = m.actualBoundingBoxLeft+m.actualBoundingBoxRight;
    const inkHeight = m.actualBoundingBoxAscent+m.actualBoundingBoxDescent;
    const sx = Math.min(mask.width*(far?.965:.93)/w,h*1.5/inkHeight);
    const sy = Math.min(h*(far?.89:.84)/inkHeight,sx*2);
    g.save();
    g.translate((mask.width-w*sx)/2,(i+.5)*h-inkHeight*sy/2);
    g.scale(sx,sy);
    g.fillText(line,m.actualBoundingBoxLeft,m.actualBoundingBoxAscent);
    g.restore();
  });
  // Find a point actually inside the first heavy downstroke in a line space.
  const left = Math.ceil(mask.width*.38);
  const pixels = g.getImageData(0,0,left,Math.ceil(h)).data;
  const spaces = rows.map(l=>Math.floor((l.y+5)*ratio)).filter(y=>y>h*.22 && y<h*.78);
  let point = null, best = -Infinity;
  for (const y of spaces) {
    let span = 0;
    for (let x=0;x<left;x++) {
      span = pixels[(y*left+x)*4+3]>230 ? span+1 : 0;
      const score = span - x*.12 - Math.abs(h*.5-y)*.45;
      if (span && score>best) {
        best=score;
        point={x:(x-span*.5)/mask.width,y:y/mask.height};
      }
    }
  }
  const end = rows.filter(r=>r.x>type.width/ratio*.7)[1] || rows.at(-1);
  const tail = {x:(end.x-13)*ratio/type.width,y:(end.y-7)*ratio/type.height};
  return {mask, point:far && point ? point : tail};
}

export function makePrinter(onLost) {
  let run;
  return (box,name,far) => {
    if (run===undefined) run=press(onLost);
    if (!run) return null;
    const ratio = 2; // two samples per CSS pixel, including on low density displays
    if (Math.max(box.offsetHeight,box.offsetWidth)*ratio>4096) return null;
    const {page,rows} = typePlate(box,ratio);
    const {mask,point} = targetPlate(page,name,far,rows,ratio);
    return {ink:run(page,mask,ratio,far),point};
  };
}

export function sample(ink, width, height, optical=false) {
  const ratio = Math.min(2,devicePixelRatio);
  const out = canvas(width*ratio,height*ratio);
  const ctx = out.getContext("2d",{willReadFrequently:optical});
  ctx.fillStyle = stock;
  ctx.fillRect(0,0,out.width,out.height);
  ctx.imageSmoothingQuality = "high";
  // Average over the aperture, leaving some of the original line detail.
  // Both exposures are reductions of the same screened pixels.
  ctx.drawImage(ink,0,0,out.width,out.height);
  if (optical) {
    const spot=canvas(Math.ceil(width*.61),Math.ceil(height*.61));
    const g=spot.getContext("2d");
    g.imageSmoothingQuality="high";
    g.drawImage(ink,0,0,spot.width,spot.height);
    ctx.globalAlpha=.70;
    ctx.drawImage(spot,0,0,out.width,out.height);
    // Increase contrast in the rose ink with a fixed colour filter. No access
    // to the goal, file, words, or geometry. The plum type remains visible.
    const image=ctx.getImageData(0,0,out.width,out.height);
    const p=image.data;
    for (let i=0;i<p.length;i+=4) {
      const dark=255-p[i];
      const rose=Math.max(0,240-p[i+1]-dark-7);
      p[i]=255-.6*dark-1.04*rose;
      p[i+1]=240-.74*dark-2.34*rose;
      p[i+2]=246-.62*dark-1.52*rose;
    }
    ctx.putImageData(image,0,0);
  }
  return out;
}
