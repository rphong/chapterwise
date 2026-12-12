// Glossy membrane between two neighbouring pistons, in CSS pixels.
// The slope rotates the studio reflections as the sheet is stretched.
const vert = `#version 300 es
void main(){
  vec2 p=vec2(gl_VertexID==1 ? 3. : -1., gl_VertexID==2 ? 3. : -1.);
  gl_Position=vec4(p,0.,1.);
}`
const frag = `#version 300 es
precision highp float;
out vec4 pixel;
uniform vec2 size;
uniform vec2 ratio;
uniform float pitch, deep, cut;
uniform int count;
uniform vec4 lift;
void main(){
  vec2 p = vec2(gl_FragCoord.x/ratio.x, size.y-gl_FragCoord.y/ratio.y);
  float u=p.x/pitch-.5;
  int k = clamp(int(floor(u)),0,2);
  if(u<0. || u>=float(count-1) || abs(p.x-cut)<5.) discard;
  float t=fract(u);
  float dh=lift[k+1]-lift[k];
  float y=lift[k]+dh*t*t*(3.-2.*t);
  float g=dh*6.*t*(1.-t)/pitch;
  float l=sqrt(1.+g*g);
  float a=(p.y-y)/deep;
  float bulge=.13*sin(t*3.14159);
  float top=.10 + bulge - .09*abs(g);
  float bottom=.95-bulge*.48+.06*abs(g);
  float d=(a-top)/(bottom-top);
  if(d<0.||d>1.) discard;
  float r=1.-2.*d;
  vec3 n=normalize(vec3(g*r,-r,sqrt(max(.001,1.-r*r))));
  float wet=max(0.,dot(n,normalize(vec3(-.38,-.69,.88))));
  float back=max(0.,dot(n,normalize(vec3(.67,-.46,.80))));
  float z=clamp(.58-.48*n.y-.25*n.x,0.,1.);
  vec3 col=mix(vec3(.61,.17,.012),vec3(1.,.72,.038),z);
  col+=vec3(.80,.76,.39)*pow(wet,14.)+vec3(.9,.72,.46)*pow(back,22.);
  col+=vec3(.30,.25,.18)*(smoothstep(.87,.96,d) + .75*(1.-smoothstep(.04,.07,d)));
  float h=cos(31.*d+.4);
  col*=1.-.12*smoothstep(.48,.6,d)*h;
  float ao=smoothstep(.12,.48,min(t,1.-t));
  col*=.48+.52*ao;
  pixel=vec4(col,1.);
}`

export function skin(canvas, fallback) {
  const gl = canvas.getContext('webgl2',{antialias:false,alpha:true,depth:false})
  if (!gl) return null
  const p = gl.createProgram()
  const attach = (type,source) => {
    const shader = gl.createShader(type)
    gl.shaderSource(shader,source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
    gl.attachShader(p,shader)
    gl.deleteShader(shader)
  }
  try {
    attach(gl.VERTEX_SHADER,vert)
    attach(gl.FRAGMENT_SHADER,frag)
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p))
  } catch (e) {
    console.warn(e)
    gl.deleteProgram(p)
    return null
  }
  const loc = key => gl.getUniformLocation(p,key)
  const lost = e => {
    e.preventDefault()
    canvas.hidden = true
    fallback()
  }
  canvas.addEventListener('webglcontextlost',lost)
  return {
    paint({w,h,s,depth,cut},ys) {
      gl.viewport(0,0,canvas.width,canvas.height)
      gl.clearColor(0,0,0,0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      if (ys.length<2 || gl.isContextLost()) return
      gl.useProgram(p)
      gl.uniform2f(loc('size'),w,h)
      gl.uniform2f(loc('ratio'),canvas.width/w,canvas.height/h)
      gl.uniform1f(loc('pitch'),s)
      gl.uniform1f(loc('deep'),depth)
      gl.uniform1f(loc('cut'),cut)
      gl.uniform1i(loc('count'),ys.length)
      const v = new Float32Array(4)
      v.set(ys)
      gl.uniform4fv(loc('lift'),v)
      gl.drawArrays(gl.TRIANGLES,0,3)
    },
    dispose() {
      canvas.removeEventListener('webglcontextlost',lost)
      gl.deleteProgram(p)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
  }
}
