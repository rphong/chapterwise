import * as THREE from "three";

// Sample the actual ink box of each line. In particular, a y and an h
// have to reach the same bottom edge when they share a cut.
const width = 992, depth = 593, lineHeight = 192, gap = 12;
const height = lineHeight * 2 + gap;

function lines(text) {
  const words = text.split(" ");
  if (words.length < 2) return [text];
  let best = 1;
  for (let i = 2; i < words.length; i++) {
    if (Math.abs(words.slice(0,i).join(" ").length - text.length / 2) <
        Math.abs(words.slice(0,best).join(" ").length - text.length / 2)) best = i;
  }
  return [words.slice(0,best).join(" "), words.slice(best).join(" ")];
}

function ink(words, size) {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = height;
  const g = c.getContext("2d", {willReadFrequently:true});
  g.font = '830 44px "Fraunces"';
  g.letterSpacing = "-.7px";
  const metrics = words.map(w => g.measureText(w));
  const length = m => m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
  const max = Math.max(...metrics.map(length));
  words.forEach((word, i) => {
    const m = metrics[i];
    const w = size * Math.pow(length(m) / max, .80);
    const h = words.length === 2 ? lineHeight : height;
    g.setTransform(w/length(m), 0, 0, h/(m.actualBoundingBoxAscent+m.actualBoundingBoxDescent),
      (size-w)*.5, i*(lineHeight+gap));
    g.fillText(word, m.actualBoundingBoxLeft, m.actualBoundingBoxAscent);
  });
  const pixels = g.getImageData(0,0,size,height).data;
  const rows = [];
  for (let y=0; y<height; y++) {
    const row = [];
    for (let x=0; x<size;) {
      if (pixels[4*(size*y+x)+3] < 120) { x++; continue; }
      const start = x++;
      while (x<size && pixels[4*(size*y+x)+3] >= 120) x++;
      row.push([start,x]);
    }
    rows.push(row);
  }
  for (let i=0; i<words.length; i++) {
    const start = i*(lineHeight+gap), h = words.length === 2 ? lineHeight : height;
    const block = rows.slice(start,start+h);
    const top = block.findIndex(r => r.length), end = block.findLastIndex(r => r.length);
    if (top < 0) throw Error("Empty line of type");
    for (let j=0;j<h;j++) rows[start+j] = block[top+Math.round((end-top)*j/(h-1))];
  }
  return rows;
}

// Subtract a sorted set of disjoint spans from another.
function minus(a,b) {
  const out = [];
  for (let [l,r] of a) {
    for (const [p,q] of b) {
      if (p >= r) break;
      if (q <= l) continue;
      if (p > l) out.push([l,p]);
      l = q;
    }
    if (l < r) out.push([l,r]);
  }
  return out;
}

function intersect(a,b) {
  const vertices = [], indices = [], kinds = [];
  // Coordinates here are letter x, distance down from cap height, letter u
  // (u runs along -Z). Only the outside walls and exposed ledges are needed.
  function face(k, x,y,u, X,Y,U) {
    const n = vertices.length/3;
    vertices.push(x,y,u);
    if (x === X) vertices.push(x,y,U, X,Y,U, X,Y,u);
    else if (u === U) vertices.push(X,y,u, X,Y,U, x,Y,u);
    else vertices.push(X,y,u, X,Y,U, x,y,U);
    kinds.push(k,k,k,k);
    indices.push(n,n+1,n+2, n,n+2,n+3);
  }
  function cap(k,xs,us,otherX,otherU,y) {
    for (const [x,X] of minus(xs,otherX)) {
      for (const [u,U] of us) face(k,x,y,u,X,y,U);
    }
    const du = minus(us,otherU);
    for (const [x,X] of minus(xs,minus(xs,otherX))) {
      for (const [u,U] of du) face(k,x,y,u,X,y,U);
    }
  }
  for (let y=0; y<height; y++) {
    const xs=a[y], us=b[y];
    if (!xs.length || !us.length) continue;
    // Tag the first surface reached by each of the two lights.
    const east=xs.at(-1)[1], south=us[0][0];
    for (const [x,X] of xs) for (const [u,U] of us) {
      face(1,x,y,u,x,y+1,U);
      face(X===east?8:2,X,y,u,X,y+1,U);
      face(u===south?7:3,x,y,u,X,y+1,u);
      face(4,x,y,U,X,y+1,U);
    }
    cap(5,xs,us,a[y-1]||[],b[y-1]||[],y);
    cap(6,xs,us,a[y+1]||[],b[y+1]||[],y+1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(vertices,3));
  geo.setAttribute("side", new THREE.Uint8BufferAttribute(kinds,1));
  geo.setIndex(indices);
  return geo;
}

// Orthographic shadow maps. Every wall of the mesh projects to an integer
// rectangle or a line. Rasterise the rectangles directly from its quads.
function shadow(geo, axis, size, target) {
  const p = geo.attributes.position.array;
  const projected = new Uint8Array(size*height);
  for (let i=0; i<p.length; i+=12) {
    if (p[i+1] === p[i+7]) continue;
    const offset = p[i+1]*size;
    projected.fill(1,offset+p[i+axis],offset+p[i+6+axis]);
  }
  const c = document.createElement("canvas");
  c.width=size;
  c.height=height;
  const g=c.getContext("2d"), im=g.createImageData(size,height);
  let count=0, diff=0;
  for (let y=0; y<height; y++) {
    const reference=new Uint8Array(size);
    for (const [l,r] of target[y]) reference.fill(1,l,r);
    for (let x=0; x<size; x++) {
      const i=y*size+x;
      if (projected[i]!==reference[x]) diff++;
      if (!projected[i]) continue;
      count++;
      im.data[4*i]=6;
      im.data[4*i+1]=54;
      im.data[4*i+2]=46;
      im.data[4*i+3]=255;
    }
  }
  if (!count || diff) throw Error(`Projection ${axis} differs at ${diff} pixels, ${count} ink pixels`);
  c.dataset.ink = count;
  g.putImageData(im,0,0);
  return c;
}

export function cutType(old, current) {
  const aText=old.toUpperCase(), bText=current.toUpperCase();
  let left = lines(aText), right = lines(bText);
  if (left.length !== right.length) { left=[aText]; right=[bText]; }
  const a=ink(left,width), b=ink(right,depth);
  // Fall back to ordinary type for incompatible internal gaps.
  if (a.some((r,y) => Boolean(r.length) !== Boolean(b[y].length))) return null;
  const geometry=intersect(a,b);
  const masks=[shadow(geometry,0,width,a),shadow(geometry,2,depth,b)];
  geometry.scale(1,-1,-1);
  geometry.translate(-width/2,height/2,depth/2);
  return {geometry,masks};
}
