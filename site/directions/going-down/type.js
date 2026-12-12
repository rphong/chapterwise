// Front ink and a real mesh of the side walls along the loaded face's outline.
// The die projects towards the eye. Its underside shows when the bar goes up.
const vertex=`#version 300 es
layout(location=0) in vec3 pos;
uniform vec2 size, relief;
out vec2 uv;
out float z;
void main(){
  uv=pos.xy/size;
  z=pos.z;
  vec2 p=uv+(1.-z)*relief/size;
  gl_Position=vec4(p*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
}`
const fragment=`#version 300 es
precision highp float;
in vec2 uv;
in float z;
uniform sampler2D ink;
uniform bool front, hot;
out vec4 paint;
void main(){
  if(front) {
    float a=texture(ink,uv).a;
    vec3 face=mix(vec3(1.,1.,.99),vec3(.99,.93,.77),uv.y);
    paint=vec4(face,a);
  } else {
    vec3 wall=hot ? vec3(.96,.40,.20) : vec3(.35,.68,.72);
    paint=vec4(wall*(.42+.56*z),1.);
  }
}`

export function cast(canvas,word,hot,lost) {
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,preserveDrawingBuffer:true})
  if(!gl) throw Error('WebGL2 unavailable')
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();if(canvas.isConnected)lost()})
  const program=gl.createProgram()
  for(const [kind,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
    const shader=gl.createShader(kind)
    gl.shaderSource(shader,src)
    gl.compileShader(shader)
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
    gl.attachShader(program,shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  const at=name=>gl.getUniformLocation(program,name)
  const texture=gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D,texture)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer())
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0)
  gl.enable(gl.BLEND)
  gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
  const ratio=Math.min(2,devicePixelRatio)
  const w=canvas.width=Math.min(4096,Math.round(canvas.clientWidth*ratio))
  const h=canvas.height=Math.min(4096,Math.round(canvas.clientHeight*ratio))
  if(!w || !h) throw Error('Empty die')
  const mask=document.createElement('canvas')
  mask.width=w
  mask.height=h
  const c=mask.getContext('2d')
  c.textAlign='center'
  c.font='800 '+h+'px Newsreader'
  const width=c.measureText(word).width
  const em=Math.min(h*.94,h*(w*.95)/width)
  c.font='800 '+em+'px Newsreader'
  const m=c.measureText(word)
  const depth=Math.max(2,em*.073)
  c.fillText(word,(w-depth*.4)/2,(h-depth+m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2,w*.96)
  const data=c.getImageData(0,0,w,h).data
  const verts=[]
  function edge(x,y,a,b){
    verts.push(x,y,0, x,y,1, a,b,1, a,b,1, a,b,0, x,y,0)
  }
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*4+3
    if(data[i]<128)continue
    if(data[i-4]<128)edge(x,y,x,y+1)
    if(data[i+4]<128)edge(x+1,y,x+1,y+1)
    if(data[i-w*4]<128)edge(x,y,x+1,y)
    if(data[i+w*4]<128)edge(x,y+1,x+1,y+1)
  }
  const walls=verts.length/3
  verts.push(0,0,1,w,0,1,w,h,1, 0,0,1,w,h,1,0,h,1)
  gl.viewport(0,0,w,h)
  gl.uniform2f(at('size'),w,h)
  gl.uniform1i(at('hot'),hot)
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,mask)
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(verts),gl.STATIC_DRAW)
  gl.uniform2f(at('relief'),depth*.46,depth)
  gl.uniform1i(at('front'),0)
  gl.drawArrays(gl.TRIANGLES,0,walls)
  gl.uniform1i(at('front'),1)
  gl.drawArrays(gl.TRIANGLES,walls,6)
  if(gl.isContextLost()) throw Error('Lost graphics')
  canvas.parentNode.classList.add('cast')
  return ()=>gl.getExtension('WEBGL_lose_context')?.loseContext()
}
