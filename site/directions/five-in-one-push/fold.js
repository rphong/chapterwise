import { addr, span } from "./press.js";
export const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export const plural=(n,noun)=>n+" "+noun+(n===1?"":"s");
export const phone=()=>innerWidth<850;
const pos=(x,y,r)=>"left:"+x+"px;top:"+y+"px;--r:"+r+"px;";
const dist=(x,y,a,b)=>Math.hypot(x-a,y-b);
const label=(r,b)=>b.at(r.p.to).entities.get(r.e.id).name;
const point=(x,y,r,z,kind=0,lit=false)=>({x,y,r,z,kind,lit});

export function arrange(b,scene,mode) {
  const p=b.press,narrow=phone(),read=mode==="read",early=mode==="early";
  const little=mode==="single";
  const w=scene.clientWidth,h=scene.clientHeight;
  const layer=scene.querySelector(".labels");
  const cx=w/2,cy=h/2;
  const cells=[],dents=[],paths=[],names=[];
  let push=null;
  function cell(row,x,y,r,style="bead") {
    row.point=[x,y];
    const c={row,x,y,r,style};
    cells.push(c);
    return c;
  }
  const others=p.rows.filter(r=>!p.window.includes(r));
  const used=new Set();
  const add=(r,x,y,size,style)=>{
    if(!r || used.has(r)) return;
    used.add(r);
    return cell(r,x,y,size,style);
  };
  const rest=()=>p.window.filter(r=>!used.has(r));
  const hero=p.hero;
  const common=hero?.sources.get(p.focus)?.slice().sort((a,c)=>
    p.window.filter(r=>r.facts.includes(c)).length-p.window.filter(r=>r.facts.includes(a)).length)[0];
  const shared=p.window.filter(r=>r.facts.includes(common));
  if(little) {
    add(hero,cx,cy,Math.min(.395*w,.405*h),"single");
  } else if(early) {
    const rad=Math.min(h*.429,w*.22);
    add(hero,cx,cy,rad,"early");
    const rows=rest();
    const cols=narrow?2:5;
    const per=Math.ceil(rows.length/2);
    const space=Math.min((cx-rad*1.18-12)/cols,(h-6)/Math.ceil(per/cols),h*.39);
    rows.forEach((r,i)=>{
      const k=i%per,side=i<per?-1:1;
      add(r,cx+side*(rad*1.2+space*(k%cols+.53)),cy+space*(Math.floor(k/cols)-(Math.ceil(per/cols)-1)/2),space*.39);
    });
  } else if(read) {
    const lost=[...p.before].filter(r=>!r.up);
    const featured=[...new Set([...(narrow?[p.hero,p.fold[1],lost.at(-1)].filter(Boolean):[]),...p.fold,...shared,...p.before,...p.window.filter(r=>r.up)])];
    const cols=narrow?3:6;
    const rows=narrow?1:2;
    const step=Math.min(w/(cols+.19),h/(rows+.04));
    const dx=Math.min(w/(cols+.12),step*1.14);
    const count=Math.min(featured.length,cols*rows);
    featured.slice(0,count).forEach((r,i)=>{
      const y=cy+step*(Math.floor(i/cols)-(Math.ceil(count/cols)-1)/2);
      add(r,cx+dx*(i%cols-(Math.min(cols,count)-1)/2),y,step*.433,"compare");
    });
    if(!narrow) {
      const side=(w-cols*dx)/2,other=rest(),d=Math.min(side*.84,(h-30)/(Math.ceil(other.length/2)+.4));
      other.forEach((r,i)=>add(r,i%2?w-side*.53:side*.53,cy-11+d*(Math.floor(i/2)-(Math.ceil(other.length/2)-1)/2),d*.39));
    }
  } else {
    const fold=p.fold.slice(0,7);
    const k=Math.min(narrow?w/374:w/960,h/(narrow?465:608));
    const y0=cy+(narrow?1:2)*k;
    let layout=narrow ? [[-85,-132,75],[85,-132,75],[117,36,59],[-117,36,59],[0,139,69]]
      : [[-135,-171,109],[135,-171,109],[224,54,99],[-224,54,99],[0,192,93]];
    if(fold.length===3) layout=[layout[0],layout[1],layout[4]];
    if(fold.length===4) layout=layout.slice(0,2).concat(narrow?[[85,129,75],[-85,129,75]]:[[135,151,109],[-135,151,109]]);
    if(fold.length>5) layout=fold.map((_,i)=>{
      const angle=(i-.5)*Math.PI*2/fold.length;
      const radius=fold.length===6?57:50;
      return [Math.sin(angle)*(narrow?126:228),-Math.cos(angle)*(narrow?157:194),narrow?radius:radius*1.46];
    });
    push={x:cx,y:y0,r:(narrow?68:92)*k};
    for(let i=0;i<fold.length;i++){
      const [u,v,size]=layout[i];
      add(fold[i],cx+u*k,y0+v*k,size*k,"petal");
    }
    const small=rest();
    if(narrow) {
      const slots=[[-159,125],[-108,159],[-75,198],[-151,170],[151,170],[75,198],[108,159],[159,125],
        [-175,-26],[-172,-63],[172,-63],[175,-26],[-166,-201],[-20,-213],[20,-213],[166,-201]];
      if(fold.length!==5) {
        slots.length=0;
        for(let i=0;i<6;i++) slots.push([-150+60*i,-211],[-150+60*i,211]);
      }
      small.slice(0,slots.length).forEach((r,i)=>{
        const [x,y]=slots[i];
        add(r,cx+x*k,y0+y*k,(i<2||i===6||i===7?17:13)*k);
      });
    } else {
      const slots=[[261,-255],[293,-186],[306,-112],[332,-42],[355,32],[345,112],[290,182],[228,242]];
      const count=Math.ceil(small.length/2);
      small.forEach((r,i)=>{
        const [x,y]=count===slots.length?slots[Math.floor(i/2)]:[345,((Math.floor(i/2)+.5)/count-.5)*541];
        add(r,cx+(i%2?1:-1)*x*k,y0+y*k,Math.min(29,211/count)*k);
      });
      // The wings belong to the same sheet. Place the remaining rows once, in filing order.
      const list=others.slice().sort((a,b)=>a.p.to-b.p.to || a.i-b.i);
      const n=Math.ceil(list.length/2);
      const space=cx-390*k;
      const columns=Math.max(1,Math.round(Math.sqrt(n*space/(h-20))));
      const rows=Math.ceil(n/columns);
      const dx=(space-8)/(columns+.5),dy=(h-12)/rows;
      list.forEach((r,i)=>{
        const j=i%n,iy=Math.floor(j/columns);
        const x=4+(j%columns+.5+(iy%2)*.5)*dx;
        add(r,i<n?x:w-x,6+(iy+.5)*dy,Math.min(dx,dy)*.419,"seed");
      });
    }
    // A single continuous lip around the joined chapter key and all of its lobes.
    const core=push.r;
    const outline=(pad,fill)=>{
      const cl=cells.filter(c=>c.style==="petal");
      return '<g fill="'+fill+'" stroke="'+fill+'">'+cl.map(c=>
        `<path stroke-width="${core*.96+pad*2}" d="M${cx},${y0} L${c.x},${c.y}"/>`+
        `<circle cx="${c.x}" cy="${c.y}" r="${c.r*1.04+pad}"/>`).join("")+
        `<circle cx="${cx}" cy="${y0}" r="${core*1.045+pad}"/></g>`;
    };
    if(fold.length) paths.push(outline(k*10,"#a53539"),outline(k*8,"#ffebae"),outline(k*5,"#ffbb69"),outline(k*3,"#d24a34"));
  }
  // Off-screen rows still have a travel time, but consume no geometry on the phone.
  p.rows.filter(r=>!used.has(r)).forEach((r,i)=>r.point=[w+15+(i%15)*13,(i*41)%h]);

  for(const c of cells) {
    const {x,y,r,style,row}=c;
    const detail=["petal","early","single","compare"].includes(style);
    const title=detail?label(row,b):"";
    const count=row.days.length;
    const flat=style==="seed" || style==="bead";
    const wide=style==="single" || style==="early";
    const compare=style==="compare";
    const scale=Math.min(r/(wide?100:compare?60:86),1.32);
    const selected=row.days.indexOf(p.focus);
    const info=detail && row.sources.has(p.focus) ? row.sources.get(p.focus) : [];
    const lit=read && shared.includes(row);
    const addresses=lit?[common]:info.length<=2?info:info.includes(common)?[common]:info.slice(0,1);
    if(!flat) {
      const weight=title.length>20?.79:title.length>13?.9:1;
      names.push(`<button class="face ${style}${lit?" light":""}${count>4?" ring":""}" aria-label="${esc(title)} · ${span(row.p)}" data-row="${row.i}" style="${pos(x,y,r)}--scale:${scale};--weight:${weight}">
        <strong>${esc(title)}</strong>
        ${addresses.length?`<span class="cite">${addresses.map(addr).join(" &nbsp; ")}</span>`:""}
        <span class="mark"></span></button>`);
    } else if(style==="bead" && r>=19) {
      names.push(`<button class="face bead" data-row="${row.i}" style="${pos(x,y,r)}" aria-label="Open recap ${row.i+1}"><span class="mark"></span></button>`);
    }
    if(read && p.before.has(row)) paths.push(`<circle class="trace" cx="${x}" cy="${y}" r="${1.12*r}"/>`);
    const big=detail && count<5;
    const dr=r*(big?Math.min(.265,.796/count):Math.min(.19,1.94/count));
    row.days.forEach((day,i)=>{
      const angle=(i+.5)*2*Math.PI/count;
      const ring=flat||!big;
      const u=ring?Math.sin(angle)*r*.696:(i-(count-1)/2)*dr*2.18;
      const v=ring?Math.cos(angle)*r*.696:r*.08;
      const dx=x+u,dy=y+v;
      const focus=i===selected;
      dents.push({row,day,x:dx,y:dy,r:dr,focus,lit:lit&&focus});
      if(detail && (big || dr>=12)) {
        const touch=style==="petal" && r>=70 && count<=3 || style==="single";
        const el=touch?"button":"span";
        const action=touch?' aria-label="Press chapter '+day+'" data-dent="'+day+'"':"";
        names.push(`<${el} class="digit"${action} data-i="${row.i}" data-d="${day}" style="${pos(dx,dy,dr)}">${day}</${el}>`);
      }
    });
  }
  if(push && p.focus) names.push(`<button class="push" style="${pos(push.x,push.y,push.r)}"><span></span><b></b><strong></strong></button>`);
  layer.innerHTML='<svg aria-hidden="true" width="100%" height="100%">'+paths.join("")+'</svg>'+names.join("");
  const faces=Array.from(layer.querySelectorAll("[data-row]")).map(el=>[el,p.rows[+el.dataset.row]]);
  const digits=Array.from(layer.querySelectorAll(".digit"));
  const trigger=layer.querySelector(".push");
  function update() {
    const m=p.move;
    const balls=[];
    for(const c of cells) {
      const {x,y,r,row}=c;
      const flex=m?Math.exp(-Math.pow((dist(x,y,...m.origin)-m.step*10.4)/45,2)):0;
      balls.push(point(x,y,r,row.z+.093*flex,0,read&&shared.includes(row)));
    }
    const risen=(row,day)=>m?.d===day&&row.yield>.5?m.next.has(day):p.ticks.has(day);
    for(const {x,y,r,row,day,lit} of dents) {
      const val=p.ticks.has(day)?1:-1;
      const t=m?.d===day?row.yield:0;
      balls.push(point(x,y,r,val*(1-2*t),1,lit));
    }
    for(const el of digits) el.classList.toggle("up",risen(p.rows[+el.dataset.i],+el.dataset.d));
    for(const [el,row] of faces) {
      const mark=el.querySelector(".mark");
      const missing=row.days.filter(d=>!risen(row,d));
      const diff=p.history.length>1 && !p.before.has(row) && row.up;
      el.classList.toggle("up",row.up);
      if(mark) {
        let stamp="";
        if(el.classList.contains("compare")) {
          stamp=row.up?(diff?"New ↑ ":"Up ↑ ")+row.print:missing.length?(p.before.has(row)?"Lost ↓ ":"Needs ")+missing.join(", "):"↓ "+row.print;
        } else if(row.print) stamp=(row.up?"↑ ":"↓ ")+row.print;
        if(mark.textContent!==stamp) mark.textContent=stamp;
      }
    }
    if(trigger) {
      const raised=p.ticks.has(p.focus);
      const n=p.preview(p.focus).length;
      const copy=[raised?"Undo":"Try",String(p.focus),(raised?"Lower ":"Finish ")+plural(n,"recap")];
      Array.from(trigger.children).forEach((el,i)=>{if(el.textContent!==copy[i])el.textContent=copy[i]});
      const z=m?-.55+1.28*Math.exp(-m.step*.08):.76;
      balls.push(point(push.x,push.y,push.r,z,2));
    }
    return balls;
  }
  return {w,h,cells,dents,push,update};
}
