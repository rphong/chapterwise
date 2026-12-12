// All three book blocks share a die. Local coordinates run along the
// fore edge. The instrument above it uses screen units so its joint stays round.
const strips=(n,make)=>Array.from({length:n},(_,i)=>make(i)).join('');
export const dies=`<svg class="dies" width="0" height="0" aria-hidden="true"><defs>
<linearGradient id="paper">
<stop stop-color="#eedcac"/><stop offset=".03" stop-color="#fffce5"/>
<stop offset=".23" stop-color="#fffff8"/><stop offset=".4" stop-color="#fffae8"/>
<stop offset=".475" stop-color="#e5d7b2"/><stop offset=".493" stop-color="#b29d76"/>
<stop offset=".50" stop-color="#89765d"/><stop offset=".503" stop-color="#d1c199"/>
<stop offset=".536" stop-color="#f8edce"/><stop offset=".638" stop-color="#fffdf0"/>
<stop offset=".842" stop-color="#fffef6"/><stop offset=".985" stop-color="#fff6df"/>
<stop offset="1" stop-color="#e6cc97"/></linearGradient>
<linearGradient id="edge">
<stop stop-color="#cd983d"/><stop offset=".04" stop-color="#f9cf77"/>
<stop offset=".23" stop-color="#fff3bd"/><stop offset=".41" stop-color="#deb168"/>
<stop offset=".5" stop-color="#785222"/><stop offset=".54" stop-color="#dbc07d"/>
<stop offset=".74" stop-color="#fff2b7"/><stop offset=".95" stop-color="#ffd883"/>
<stop offset="1" stop-color="#b57735"/></linearGradient>
<linearGradient id="arm"><stop stop-color="#071354"/><stop offset=".09" stop-color="#366eff"/>
<stop offset=".18" stop-color="#b3f4ff"/><stop offset=".26" stop-color="#508cff"/>
<stop offset=".43" stop-color="#1042ee"/><stop offset=".72" stop-color="#082dbc"/>
<stop offset=".86" stop-color="#03156c"/><stop offset=".94" stop-color="#073bb7"/>
<stop offset="1" stop-color="#00114b"/></linearGradient>
<linearGradient id="metal"><stop stop-color="#152042"/><stop offset=".22" stop-color="#e1edff"/>
<stop offset=".36" stop-color="#fff"/><stop offset=".5" stop-color="#93b2d8"/>
<stop offset=".73" stop-color="#193055"/><stop offset="1" stop-color="#8ba2bd"/></linearGradient>
<linearGradient id="wheel" x2=".26" y2="1"><stop stop-color="#dbeaff"/>
<stop offset=".12" stop-color="#548aff"/><stop offset=".48" stop-color="#0a3ff5"/>
<stop offset="1" stop-color="#001063"/></linearGradient>
<linearGradient id="pin" x2=".4" y2="1"><stop stop-color="#fffde3"/>
<stop offset=".3" stop-color="#fff17f"/><stop offset=".59" stop-color="#ffcc0b"/>
<stop offset="1" stop-color="#f38800"/></linearGradient>
<pattern id="ribs" width="3" height="3" patternUnits="userSpaceOnUse">
<path d="M0 0H3" stroke="#001450" opacity=".54" stroke-width="1.6"/></pattern>
<symbol id="paperback" viewBox="0 0 800 200" preserveAspectRatio="none">
<path d="M40 30Q34 30 33 36L5 174Q4 182 10 184L365 194Q398 205 435 194L790 184Q796 182 795 174L767 36Q766 30 760 30Z" fill="#071347"/>
<path d="M41 28L6 177L360 186Q401 207 440 186L794 177L759 28Z" stroke="#2b64ff" stroke-width="3" fill="#0b34ba"/>
${strips(7,i=>`<path d="M${22+i} ${166-4*i} Q218 ${156-i*6} 400 ${183-2*i} Q582 ${156-i*6} ${778-i} ${166-4*i} L${774-i} ${175-4*i} Q603 ${166-5*i} 400 ${191-2*i} Q197 ${166-5*i} ${26+i} ${175-4*i}Z" fill="url(#edge)" stroke="#784f25" stroke-opacity=".55" stroke-width=".9"/>`)}
<path d="M21 163L48 25 400 31 752 25 779 163Q513 155 400 184Q287 155 21 163" fill="url(#edge)" stroke="#b38545"/>
${strips(8,i=>`<path transform="translate(0 ${i*2.5})" d="M22 146 Q285 120 400 162 Q515 120 778 146" stroke="#89612e" stroke-opacity=".5" stroke-width=".9" fill="none"/>`)}
<path d="M42 21Q278 -5 400 32Q522 -5 758 21L786 150Q534 126 400 167Q266 126 14 150Z" fill="#c99c50"/>
<path d="M41 18Q270 -8 400 29Q530 -8 759 18L785 145Q549 115 400 165Q251 115 15 145Z" fill="#fff9cf" stroke="#f9e3b2"/>
<path d="M43 15Q268 -11 400 26Q532 -11 757 15L784 142Q541 110 400 162Q259 110 16 142Z" fill="url(#paper)" stroke="#fffdec" stroke-width="1"/>
<path d="M400 26L400 163" fill="none" stroke="#9f8866" opacity=".8"/>
<path d="M49 19Q260 -4 380 25M420 25Q540 -4 751 19" stroke="#fff" fill="none" stroke-width="1.6"/>
<path d="M80 163l37 -1 -5 33 -17 -6 -23 8Z" fill="#052393"/>
<path d="M80 163l37 -1 -7 29 -15 -6 -22 8Z" fill="#164afa"/>
</symbol></defs></svg>`;

function arm(x,y,px,py,k){
  const a=Math.atan2(px-x,y-py)*180/Math.PI;
  const l=Math.hypot(x-px,y-py)/k;
  return `<g transform="translate(${px} ${py}) rotate(${a}) scale(${k})">
  <path d="M-3 ${l-36}L0 ${l}L3 ${l-36}" fill="url(#metal)" stroke="#121d4a" stroke-width="1"/>
  <path d="M-9 -3L-8 ${l*.52}L-5.2 ${l-19}Q0 ${l-16} 5.2 ${l-19}L8 ${l*.52}L9 -3Z" fill="url(#arm)" stroke="#031567" stroke-width="1"/>
  <rect x="-6.2" y="${l-27}" width="12.4" height="9" rx="2" fill="url(#metal)"/>
  <path d="M-5 ${l-25}h10M-5 ${l-22}h10" stroke="#0a164d" opacity=".6"/>
  <path d="M-3 24V${l*.56}" stroke="#86bfff" opacity=".84" stroke-width="1.4"/>
  <circle cy="${l-35}" r="3.6" fill="#001458"/><circle cy="${l-36}" r="2.4" fill="url(#pin)"/>
  </g>`;
}

export function instrument(r,phase,spacing,empty,wide){
  const {w,h,now,prev,first,leaves,park}=r;
  const k=h/211;
  const step=spacing*leaves;
  const span=empty?(r.i===1?Math.min(120,w*.31):13*k):(park?0:(now-prev)*spacing);
  const y=.735*h, x=empty?w*.735+span/2:w*.877;
  const lift=Math.sin(phase*Math.PI)*(leaves?h*.24:0);
  const shift=(step+span)*phase-span-lift*.64;
  const a=x-Math.max(shift,0), b=a+shift;
  // Intersection of equal-radius circles. The perpendicular chooses the upper hinge.
  // At crossover the free point swings slightly out of the plane of the page.
  // Solve both rods in depth as well, to keep the hinge above the paper.
  const z=lift*1.85;
  const norm=Math.hypot(shift,z,lift);
  const alt=Math.sqrt(Math.max(0,(.53*h)**2-norm*norm/4));
  const base=Math.hypot(shift,z);
  const px=(a+b)/2-(norm?alt*lift*shift/(norm*base):0);
  const py=y-lift/2-(norm?alt*base/norm:alt);
  const joint=`<g transform="translate(${px} ${py}) scale(${k})">
   <rect x="-7" y="-38" width="14" height="34" rx="3" fill="url(#metal)" stroke="#162254"/>
   <rect x="-8" y="-37" width="16" height="19" rx="3" fill="url(#arm)" stroke="#031663"/>
   <rect x="-8" y="-37" width="16" height="19" rx="3" fill="url(#ribs)"/>
   <circle cy="3" r="21" fill="#02145a"/><circle r="21" fill="url(#wheel)" stroke="#041882" stroke-width="1.3"/>
   <circle r="15" fill="#001765" stroke="#719bff"/><circle cy="-1" r="12" fill="url(#pin)" stroke="#ffc429"/>
   <path d="M-7 0H7" stroke="#6b4c1e" stroke-width="3.2" stroke-linecap="round" transform="rotate(${-40+phase*128})"/>
   <path d="M-15 -11 A19 19 0 0 1 11 -15" stroke="#cff6ff" stroke-width="1.7" fill="none"/>
  </g>`;
  const screwY=(py+y-lift/2)/2, screwX=(px+(a+b)/2)/2;
  const len=Math.abs(a-b)*.28+k*22;
  const screw=`<g transform="translate(${screwX} ${screwY}) scale(${Math.min(1,k*1.45)})">
  <rect x="${-len}" y="-2.2" width="${2*len}" height="4.4" fill="#152760"/><path d="M${-len} -1h${len*2}" stroke="#dde8ff"/>
  <rect x="-4" y="-9" width="8" height="18" rx="2" fill="url(#pin)" stroke="#6b4825"/>
  <rect x="-4" y="-9" width="8" height="18" rx="2" fill="url(#ribs)"/></g>`;
  const left=a-(now-first)*spacing, back=a-span;
  const rule=empty?'':`<path d="M${left} ${y}H${a}" stroke="#505474"/>
    <path d="${strips(now-first+1,i=>`M${left+i*spacing} ${y}v-${(i%5?4:9)*k}`)}" stroke="#333954" opacity=".67"/>
    <circle cx="${a}" cy="${y}" r="4" fill="#082b9a"/>
    ${!park&&prev!==now?`<circle cx="${back}" cy="${y}" r="3" fill="#1f345a"/>`:''}`;
  // Leader lines separate dates even when two landings are one chapter apart.
  const fsize=wide?20:15;
  const bx=Math.min(back,x-(wide?72:48));
  const fx=Math.min(left,bx-(wide?58:40));
  const earlier=empty||phase||park||prev===now?'':`
   <path d="M${back} ${y}L${bx} ${y+8}v4" stroke="#283259" fill="none"/>
   <text x="${bx}" y="${y+fsize+10}" font-size="${fsize}">${prev}</text>
   ${wide&&first<prev?`<path d="M${left} ${y}L${fx} ${y+8}v4" stroke="#283259" fill="none"/>
   <text x="${fx}" y="${y+fsize+10}" font-size="${fsize}">${first}</text>`:''}`;
  const shapes=arm(a,y,px,py,k)+arm(b,y-lift,px,py,k)+screw+joint;
  return {x:empty?w*.735:a,y,base:`<g fill="#102355" text-anchor="middle" font-weight="650">${rule}${earlier}</g>`,
    top:`<g class="tool">${shapes}</g>`};
}
