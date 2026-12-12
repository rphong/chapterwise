import * as THREE from "three";

const vertexShader = `
  attribute float side;
  varying vec3 p;
  varying float face;
  void main(){
    p=position;
    face=side;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`;

// Directional studio lights, a broad reflection on the right flank,
// narrow bright edges along the milled steps of the lettering.
const fragmentShader = `
  varying vec3 p;
  varying float face;
  uniform float lift;
  void main(){
    vec3 v=p/vec3(992.,396.,593.)+.5;
    float top=step(4.5,face)-step(5.5,face);
    float right=1.-step(2.5,face);
    float h=v.y;
    float air=.25+.75*smoothstep(.06,1.3,v.z*.48+v.x*.52+.58*mod(h,.524));
    vec3 dark=vec3(.009,.105,.082);
    vec3 ink=mix(dark,vec3(.015,.33,.25),v.z*.74+h*.18);
    vec3 cut=mix(vec3(.009,.16,.11),vec3(.14,.63,.40),v.x*.85+h*.23);
    float band=cos(16.*(v.x-v.z*.7+.38*h)+2.*cos(h*6.));
    vec3 rgb=mix(ink,cut,right);
    rgb=rgb*(.95+.1*band)+vec3(.32,.53,.38)*pow(max(0.,band),12.)*.33;
    rgb=mix(rgb,vec3(.69,.915,.63)*(.74+.31*v.z+.12*band),top);
    rgb*=air;
    if (face>6.5) {
      vec3 satin=mix(vec3(.34,.74,.52),vec3(.76,.95,.45),step(7.5,face));
      rgb=satin*(.68+.22*h+.105*band)+vec3(.15,.14,.1)*pow(max(0.,band),10.);
    }
    vec3 flatInk=mix(vec3(.016,.165,.139),vec3(.02,.31,.24),.18+.7*h+.05*band);
    gl_FragColor=vec4(mix(flatInk,rgb,lift),1.);
  }`;

export function press() {
  const canvas=document.createElement("canvas");
  const settings={alpha:true,antialias:true,preserveDrawingBuffer:true};
  const context=canvas.getContext("webgl2",settings);
  if (!context) return null;
  const renderer=new THREE.WebGLRenderer({canvas,context,...settings});
  const camera=new THREE.OrthographicCamera(-1,1,1,-1,1,5000);
  const scene=new THREE.Scene();
  const material=new THREE.ShaderMaterial({
    side:THREE.DoubleSide,vertexShader,fragmentShader,uniforms:{lift:{value:1}}
  });
  let model;
  function draw(element,geometry,degrees) {
    if (model?.geometry!==geometry) {
      if (model) scene.remove(model);
      model=new THREE.Mesh(geometry,material);
      scene.add(model);
    }
    if (canvas.parentElement!==element) element.replaceChildren(canvas);
    const w=element.clientWidth,h=element.clientHeight;
    const scale=Math.min(2,1350/w);
    const rw=Math.round(w*scale),rh=Math.round(h*scale);
    if (canvas.width!==rw || canvas.height!==rh) renderer.setSize(rw,rh,false);
    const theta=degrees*Math.PI/180;
    const lift=Math.sin(2*theta);
    const pitch=.22*lift;
    material.uniforms.lift.value=Math.min(1,lift*3);
    const x=Math.sin(theta),z=Math.cos(theta);
    const span=992*z+593*x;
    const rise=396*Math.cos(pitch)+(992*x+593*z)*Math.sin(pitch);
    const unit=Math.max(span/w,rise/h)*1.008;
    camera.left=-w*unit/2;
    camera.right=-camera.left;
    camera.top=h*unit/2;
    camera.bottom=-camera.top;
    camera.position.set(x,Math.tan(pitch),z).multiplyScalar(2000);
    camera.lookAt(0,0,0);
    camera.updateProjectionMatrix();
    renderer.render(scene,camera);
  }
  return {draw};
}
