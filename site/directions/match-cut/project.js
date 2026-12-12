import { size, inks } from "./light.js";

const vertex = `#version 300 es
in vec2 uv;
uniform mat3 plane;
uniform vec2 paper;
uniform vec2 view;
out vec2 sampleAt;
void main(){
  vec3 q = plane * vec3((uv-.5)*paper,1.);
  gl_Position = vec4(q.xy * vec2(2.,-2.) / view,0.,q.z);
  sampleAt = uv;
}`;
const fragment = `#version 300 es
precision highp float;
uniform sampler2D ink;
uniform float opacity;
in vec2 sampleAt;
out vec4 color;
void main(){
  color = texture(ink, sampleAt) * opacity;
}`;

function pipeline(gl) {
  const program = gl.createProgram();
  for (const [type, code] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader,code);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const attr = gl.getAttribLocation(program,"uv");
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([0,0,0,1,1,0,1,1]),gl.STATIC_DRAW);
  gl.enableVertexAttribArray(attr);
  gl.vertexAttribPointer(attr,2,gl.FLOAT,false,0,0);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
  const get = key => gl.getUniformLocation(program,key);
  const view = get("view"), matrix = get("plane"), paper = get("paper"), opacity = get("opacity");
  return {
    upload(source) {
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D,texture);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);
      gl.generateMipmap(gl.TEXTURE_2D);
      return texture;
    },
    draw(planes,w,h) {
      gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(view,w,h);
      for (const p of planes) {
        gl.uniform2f(paper,p.w,p.h);
        gl.uniformMatrix3fv(matrix,false,p.matrix);
        gl.uniform1f(opacity,p.alpha);
        gl.bindTexture(gl.TEXTURE_2D,p.texture);
        gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
      }
    }
  };
}

// Plane coordinates, centered on each reading. Rasterization and hit
// recovery use precisely the same homogeneous matrix.
function lens(i,w,h,p,answer) {
  const phone=w<750, s=i?1:-1, bend=Math.sin(Math.PI*p);
  const away = i?1-p:p;
  const scale = 1-(phone?.072:.155)*away;
  const shear = phone ? .022+.064*bend : .024+.185*bend;
  const tilt = (phone ? .032+.157*bend : .044+.105*bend) + (answer ? 0 : away*.024);
  const yaw = (phone?.035:.14)*(.65+.75*bend)/w;
  const flat = i ? Math.min(1,away*2) : 1;
  // Keep descending text clear of the illuminated edge when its far
  // corner recedes. The offset belongs to the matrix used for picking.
  const clearance = phone ? 0 : (i ? -7 : 15)*bend;
  const vertical = phone ? scale : scale + (answer ? .11*away : .024*bend);
  const cx=s*w*(phone?.242:.228)-s*bend*w*(phone?.004:.016)+s*away*w*(phone?.004:.018);
  return new Float32Array([
    scale,-s*tilt*flat,s*yaw*flat,
    s*shear*flat,vertical,0,
    cx,clearance,1
  ]);
}
export function unproject(m,x,y) {
  const a=m[0]-x*m[2], b=m[3]-x*m[5], c=m[1]-y*m[2], d=m[4]-y*m[5];
  const u=x*m[8]-m[6], v=y*m[8]-m[7], det=a*d-b*c;
  return [(d*u-b*v)/det,(a*v-c*u)/det];
}

// Break on spaces while retaining offsets for punctuation and repeated words.
function layout(c,t,from,to,width,limit,tail) {
  const words = [...t.row.text.slice(from,to).matchAll(/\S+/gu)];
  const lines = [];
  for (const unit of words) {
    const begin=from+unit.index, end=begin+unit[0].length;
    const last=lines.at(-1);
    if (!last || c.measureText(t.row.text.slice(last.begin,end)).width > width) lines.push({begin,end});
    else last.end=end;
  }
  const part = tail ? lines.slice(-limit) : lines.slice(0,limit);
  if (lines.length > limit) part[tail?0:part.length-1].truncated=true;
  return part;
}

function sheet(t,i,cut,index,width,height,em) {
  const phone = width < 750;
  const w = Math.ceil(width*(phone?.495:.455)), h=height+24;
  const canvas = document.createElement("canvas");
  const d = size(canvas,w,h,2), c=canvas.getContext("2d");
  c.scale(d,d);
  c.translate(w/2,h/2);
  const hits=[], ink=inks[i];
  const text=t.row.text, tokens=t.row.tokens;
  const after=tokens[t.i+cut.length-1].end;
  const wide=cut.strike && !phone;
  const column=width*(phone?.397:wide?.39:.325);
  const gap=em*.54 + (phone?19:34);
  const room=height/2-gap-(phone ? 1 : 11);
  let fontSize=phone ? 20.5 : Math.min(32,width*.0218);
  const minSize=phone?19:19;
  const dates = phone ? 54 : wide ? 52 : 73;
  const font=()=>`450 ${fontSize}px Newsreader`;
  let beforeLines,afterLines;
  do {
    c.font=font();
    beforeLines=layout(c,t,0,t.start,column,999,true);
    afterLines=layout(c,t,after,text.length,column,999,false);
    if (phone || fontSize<=minSize ||
       (beforeLines.length*fontSize*1.24+dates<room && afterLines.length*fontSize*1.24<room-6)) break;
    fontSize-=.5;
  } while(true);
  const dy=fontSize*1.24;
  beforeLines=layout(c,t,0,t.start,column,Math.max(1,Math.floor((room-dates)/dy)),true);
  const punctuation=text.slice(after).match(/^[.,:;'’!?]+/)?.[0]??"";
  const next=after+punctuation.length;
  afterLines=layout(c,t,next,text.length,column,Math.max(1,Math.min(phone ? 3 : 99,Math.floor((room-6)/dy))),false);
  const offset=(i?1:-1)*width*(phone ? .002:.004);
  // Open and close each colour independently. A hollow stop always counts
  // all files, even when the current cut is confined to one file.
  c.textAlign="center";
  c.fillStyle=ink;
  const top = -gap-beforeLines.length*dy-(phone?5:10);
  const number = String(t.row.fact.chapter);
  c.font=`italic 400 ${dates*.86}px Newsreader`;
  const nw=c.measureText(number).width;
  c.fillText(number,offset,top);
  c.font=`italic 500 ${phone?16:20}px Newsreader`;
  c.textAlign="right";
  c.fillText("Ch.",offset-nw/2-5,top-4);
  c.textAlign="left";
  c.fillRect(offset+nw/2+9,top-11,phone?14:34,1.2);
  c.font=font();
  c.fillStyle = i?"#bdfbfc":"#ffdebf";
  function lines(group,tail) {
    group.forEach(({begin,end,truncated},j)=>{
      const leader=tail && truncated?"… ":(!tail && j===0 && punctuation ? punctuation+" " : "");
      const content=leader+text.slice(begin,end)+(!tail && truncated?" …":"");
      const length=c.measureText(content).width;
      const x=offset-length/2;
      const y=tail ? -gap-(group.length-1-j)*dy : gap+dy*(phone?.48:.62)+j*dy;
      c.save();
      c.lineWidth=2;
      c.lineJoin="round";
      c.shadowColor="#0f192b";
      c.shadowBlur=6;
      c.strokeStyle="#132239a0";
      c.strokeText(content,x,y);
      c.restore();
      c.fillText(content,x,y);
      for (const token of tokens) {
        if (token.start<begin || token.end>end) continue;
        const left=x+c.measureText(leader+text.slice(begin,token.start)).width;
        const right=x+c.measureText(leader+text.slice(begin,token.end)).width;
        hits.push({left,right,top:y-fontSize*.82,bottom:y+fontSize*.25,t:token});
        if (index.paired.has(token.key)) {
          c.strokeStyle=ink;
          c.lineWidth=1.5;
          c.beginPath();
          c.moveTo(left,y+5);
          c.lineTo((left+right)/2-5,y+5);
          c.moveTo((left+right)/2+5,y+5);
          c.lineTo(right,y+5);
          c.stroke();
          c.beginPath();
          c.arc((left+right)/2,y+5,3.1,0,Math.PI*2);
          c.stroke();
        }
      }
    });
    if (!tail) {
      const y=gap+dy*(group.length+.2);
      c.fillStyle=ink;
      if (phone) {
        c.font="italic 450 18px Newsreader";
        c.textAlign="center";
        c.fillText(number,offset,y+9);
        c.fillRect(offset-33,y+3,10,1);
        c.fillRect(offset+23,y+3,10,1);
      } else {
        c.fillRect(offset-14,y,28,1.2);
        c.fillRect(offset-2,y-1.6,4,4);
      }
    }
  }
  lines(beforeLines,true);
  lines(afterLines,false);
  return {canvas,hits,w,h,i,t};
}

export class Projection {
  constructor(canvas,fail) {
    this.canvas=canvas;
    this.planes=[];
    canvas.addEventListener("webglcontextlost",ev=>{
      ev.preventDefault();
      this.gpu=null;
      this.planes=[];
      fail();
    });
    try {
      this.gl=canvas.getContext("webgl2",{alpha:true,antialias:false});
      if (this.gl) this.gpu=pipeline(this.gl);
    } catch { this.gpu=null; }
  }
  clear() {
    for(const p of this.planes) this.gl.deleteTexture(p.texture);
    this.planes=[];
    this.drawn=[];
  }
  prepare(cut,index,w,h,em) {
    this.clear();
    size(this.canvas,w,h);
    this.w=w;
    this.h=h;
    this.answer=cut.strike;
    for (const [i,t] of cut.pair.entries()) {
      const p=sheet(t,i,cut,index,w,h,em);
      p.texture=this.gpu.upload(p.canvas);
      this.planes.push(p);
    }
  }
  draw(progress) {
    const {w,h}=this;
    this.drawn=this.planes.map(p=>({
      ...p,matrix:lens(p.i,w,h,progress,this.answer),
      alpha:1-(p.i?1-progress:progress)*(this.answer?.16:.105)
    })).sort((a,b)=>a.alpha-b.alpha);
    this.gpu.draw(this.drawn,w,h);
  }
  pick(x,y) {
    // The whole stack has stopped. Test ink in front-to-back order before
    // allowing any tolerance around a near miss.
    for (const slop of [0,3]) for (let i=this.drawn.length-1;i>=0;i--) {
      const p=this.drawn[i], [u,v]=unproject(p.matrix,x-this.w/2,y-this.h/2);
      const hit=p.hits.find(r=>u>=r.left-slop && u<r.right+slop && v>=r.top-slop && v<r.bottom+slop);
      if(hit) return hit.t;
    }
    return null;
  }
}
