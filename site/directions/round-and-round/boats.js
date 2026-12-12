import { fit } from "./water.js";
import { seed } from "./basin.js";

// Facets for folded paper viewed slightly from behind the bow.
// Each tile faces right. All hulls, shadows and keels share one instanced draw.
function atlas() {
  const map=document.createElement("canvas");
  map.width=320;map.height=1280;
  const c=map.getContext("2d");
  const palettes=[
    ["#fffdec","#fbf2cc","#ffd996","#89b1ae","#225b6c"],
    ["#fff7bf","#ff752a","#f73716","#c0141e","#710b23"],
    ["#d9ffec","#169187","#066676","#00304a","#011e38"],
    ["#fffede","#ffe575","#ffbd24","#ee7617","#903322"]
  ];
  for(const [i,[white,light,mid,shade,deep]] of palettes.entries()) {
    c.save();c.translate(160,160+320*i);
    function poly(color,...pts) {
      c.beginPath();
      for(let j=0;j<pts.length;j+=2) c.lineTo(pts[j],pts[j+1]);
      c.closePath();c.fillStyle=color;c.fill();
      c.strokeStyle=color;c.lineWidth=1;c.stroke();
    }
    c.shadowBlur=16;c.shadowColor="#001827e6";c.shadowOffsetY=14;c.shadowOffsetX=-9;
    poly("#042637a8",-124,1,-43,-62,55,-48,132,1,51,53,-49,57);
    c.shadowColor="transparent";
    poly(deep,-133,0,-46,-64,60,-53,134,0,53,58,-48,62);
    poly(light,-133,0,-46,-64,60,-53,134,0);
    poly(mid,-133,0,-48,55,53,51,134,0);
    poly(shade,-133,0,-46,-48,53,-43,134,0,-48,39);
    poly(deep,-76,-8,-38,-38,53,-43,73,0,42,39,-50,29);
    poly(white,-133,0,-46,-64,60,-53,-46,-53);
    poly(white,-133,0,-48,55,53,51,-48,45);
    poly(white,134,0,60,-53,37,0);
    poly(light,134,0,37,0,53,51);
    poly(mid,-133,0,-49,-36,-49,37);
    poly(white,-133,0,-49,-36,-73,0);
    poly(shade,-65,0,0,-76,66,0);
    poly(light,-65,0,-8,-82,5,30);
    poly(mid,5,30,-8,-82,67,0);
    poly(white,-8,-82,67,0,60,-2);
    poly(white,-65,0,-8,-82,-48,-10);
    poly(shade,5,30,67,0,53,51);
    if(i===1) {
      poly(white,84,-34,91,-30,76,36,67,42);
      poly(white,-89,-34,-81,-40,-80,32,-87,27);
      poly(white,-34,-39,-29,-49,-23,10,-29,9);
    }
    c.restore();
  }
  return map;
}
function program(gl,vs,fs) {
  const p=gl.createProgram();
  for(const [kind,source] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]) {
    const s=gl.createShader(kind);
    gl.shaderSource(s,"#version 300 es\nprecision highp float;\n"+source);gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    gl.attachShader(p,s);gl.deleteShader(s);
  }
  gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
  return p;
}
const quad=`const vec2 strip[4]=vec2[4](vec2(0,0),vec2(1,0),vec2(0,1),vec2(1,1));
out vec2 uv;`;
const frag=`in vec2 uv;
uniform sampler2D img;
out vec4 color;
void main(){color=texture(img,uv);}`;
export class Boats {
  constructor(canvas,loss) {
    const gl=canvas.getContext("webgl2",{alpha:true,antialias:false,premultipliedAlpha:true});
    if (!gl) throw Error("No graphics");
    this.canvas=canvas;this.gl=gl;
    canvas.addEventListener("webglcontextlost",e=>{e.preventDefault(); if(canvas.isConnected) loss()});
    this.hulls=program(gl,quad+`
      layout(location=0) in vec4 hull;
      layout(location=1) in float tile;
      uniform vec2 dim;
      void main(){
        vec2 v=strip[gl_VertexID];
        uv=vec2(v.x,(v.y+tile)*.25);
        float c=cos(hull.z), s=sin(hull.z);
        vec2 p=hull.xy+mat2(c,s,-s,c)*(v-.5)*hull.w*1.2;
        gl_Position=vec4((p/dim*2.-1.)*vec2(1,-1),0,1);
      }`,frag);
    this.surface=program(gl,quad+`
      void main(){uv=strip[gl_VertexID];gl_Position=vec4(uv*vec2(2,-2)+vec2(-1,1),0,1);}`,frag);
    this.buffer=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);
    for(let i=0;i<2;i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,i?1:4,gl.FLOAT,false,20,i*16);
      gl.vertexAttribDivisor(i,1);
    }
    this.sprites=gl.createTexture();
    this.wake=gl.createTexture();
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
    this.upload(this.sprites,atlas(),true);
    this.foam=document.createElement("canvas");
    this.ctx=this.foam.getContext("2d");
    gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  }
  upload(tex,img,mips) {
    const g=this.gl,t=g.TEXTURE_2D;
    g.bindTexture(t,tex);
    g.texParameteri(t,g.TEXTURE_MIN_FILTER,mips?g.LINEAR_MIPMAP_LINEAR:g.LINEAR);
    g.texParameteri(t,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);
    g.texParameteri(t,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);
    g.texImage2D(t,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,img);
    if(mips) g.generateMipmap(t);
  }
  resize(cam,fleet) {
    const {W,H}=cam;
    fit(this.canvas,W,H);
    this.r=fit(this.foam,W,H,cam.phone?1.2:.8);
    this.data=new Float32Array(fleet.boats.size*5);
    this.gl.viewport(0,0,this.canvas.width,this.canvas.height);
    this.points=[];
  }
  draw(cam,fleet,solo,delta) {
    const {W,H}=cam;
    const g=this.gl,c=this.ctx;
    c.setTransform(this.r,0,0,this.r,0,0);
    c.globalCompositeOperation="destination-out";
    c.fillStyle="rgba(0,0,0,"+(delta>0?1-Math.exp(-delta*3.5):1)+")";
    c.fillRect(0,0,W,H);
    c.globalCompositeOperation="source-over";
    c.lineCap="round";
    let n=0;
    this.points.length=0;
    const one=h=>{
      const s=cam.sample(h), {x,y,size,angle,color}=s;
      this.points.push(s);
      this.data.set([x,y,angle,size,color],n*5);n++;
      if(s.moves && (size>10 || !cam.phone) && x>0&&y>0&&x<W&&y<H) {
        const l=size*.48;
        const co=Math.cos(angle)*l,si=Math.sin(angle)*l;
        c.beginPath();c.moveTo(x-co*1.8-si*.86,y-si*1.8+co*.86);
        c.lineTo(x+co,y+si);c.lineTo(x-co*1.8+si*.86,y-si*1.8-co*.86);
        c.strokeStyle=color===1?"#fffde1b0":"#b2fce54d";
        c.lineWidth=size*.055;c.stroke();
      }
    };
    for(const h of fleet.boats.values()) if(h.id!==fleet.selected&&(!solo||cam.pair&&h.id===fleet.demo?.stop)) one(h);
    const chosen=fleet.boats.get(fleet.selected);
    if (chosen) {
      const p=cam.sample(chosen);
      // A broad white braid in the reserved lane follows the selected edge.
      if(!chosen.docked || cam.sand) {
        for(let j=0;j<32;j++){
          const z=seed(j)-.5;
          c.beginPath();
          const length=Math.min(chosen.u,cam.sand?.42:.92);
          for(let k=0;k<=28;k++) {
            const t=k/28;
            const q=cam.sample(chosen,chosen.u-t*length);
            const b=(z*(.57+.82*t)+.032*Math.sin(t*21+j))*p.size;
            c.lineTo(q.x-b*Math.sin(q.angle),q.y+b*Math.cos(q.angle));
          }
          c.lineWidth=j%5===0?3:1.4;
          c.strokeStyle=j%3?"#efffe080":"#5effda87";c.stroke();
        }
      }
      c.beginPath();c.arc(p.x,p.y,p.size*.65,0,Math.PI*2);
      c.strokeStyle="#ffffcdb3";c.lineWidth=1.5;c.stroke();
      one(chosen);
    }
    g.clearColor(0,0,0,0);g.clear(g.COLOR_BUFFER_BIT);
    g.useProgram(this.surface);
    this.upload(this.wake,this.foam,false);
    g.drawArrays(g.TRIANGLE_STRIP,0,4);
    g.useProgram(this.hulls);
    g.uniform2f(g.getUniformLocation(this.hulls,"dim"),W,H);
    g.bindTexture(g.TEXTURE_2D,this.sprites);
    g.bufferData(g.ARRAY_BUFFER,this.data,g.DYNAMIC_DRAW);
    g.drawArraysInstanced(g.TRIANGLE_STRIP,0,4,n);
  }
  dispose() {
    const g=this.gl;
    g.deleteBuffer(this.buffer);
    g.deleteTexture(this.sprites);g.deleteTexture(this.wake);
    g.deleteProgram(this.surface);g.deleteProgram(this.hulls);
    g.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
