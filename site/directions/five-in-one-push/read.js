import {renderRefs,synopsisFor} from "../../core/gate.js";
import {addr, span, key, byDate} from "./press.js";
import {esc,plural} from "./fold.js";

function prose(b,t,n) {
  return renderRefs(t,b.at(n),(e,text)=>`<a href="#read" data-book="${b.id}" data-name="${esc(e.id)}">${esc(text)}</a>`,esc);
}
export function fact(b,f,about) {
  const cite=f.correctedBy,old=f.corrects&&b.v.facts.get(f.corrects);
  const filed=b.at(f.chapter).entities.get(f.about);
  const note=f.about!==about?"Mention under "+esc(filed.name):"";
  return `<section class="fact"><b>${addr(f)} ${note}</b>
    ${old?`<small>Corrects ${addr(old)}</small>`:""}
    <p>${prose(b,f.text,f.chapter)}</p>
    ${cite?`<small>Corrected at ${addr(cite)}</small><p>${prose(b,cite.text,cite.chapter)}</p>`:""}</section>`;
}
export function paragraph(b,r) {
  return `<p>${prose(b,r.p.text,r.p.to)}</p>`+
    r.facts.filter(f=>f.correctedBy).map(f=>`<small>Correction to ${addr(f)}</small>`+fact(b,f.correctedBy,r.e.id)).join("");
}
function story(b,e) {
  const {pieces,uncovered}=synopsisFor(e);
  const items=[...pieces.map(p=>({chapter:p.to,order:Infinity,p})),...uncovered];
  return items.sort(byDate).reverse().map(item=>{
    if(!item.p) return fact(b,item,e.id);
    const r=b.lookup.get(key(b.id,item.p));
    return `<section><b>Chapters ${span(item.p)}</b>${r?paragraph(b,r)+
      `<button class="text" data-row="${r.i}">${plural(r.facts.length,"source fact")}</button>`:
      "<p>Incomplete sources</p>"}</section>`;
  }).join("");
}
export function sourceKey(b,r,selected) {
  const indices=selected ?? [];
  return `<div class="sources"><h3>${plural(r.facts.length,"source fact")}</h3>
    <div class="addresses">${r.facts.map(f=>`<button class="${indices.includes(f)?"on":""}" data-source="${esc(f.id)}">${addr(f)}</button>`).join("")}</div>
    <div class="facing">${indices.map(f=>fact(b,f,r.e.id)).join("")}</div></div>`;
}
export function readPanel({b,e,row,tab,selected,early}) {
  const latest=e.facts.slice().sort(byDate).reverse().slice(0,2);
  const current=tab==="latest";
  const address=latest.map(addr).join("   ");
  const choose=row && (selected ?? [row.facts.at(-1)]);
  const body=tab==="recap"?`<section><b>Chapters ${span(row.p)}</b>${paragraph(b,row)}</section>`:tab==="mentions"?
    e.mentions.slice().sort(byDate).reverse().map(f=>fact(b,f,e.id)).join(""):story(b,e);
  const heading=tab==="recap"?"Recap":tab==="mentions"?"Mentions":"Story so far";
  const name=tab==="recap"?b.at(row.p.to).entities.get(e.id).name:e.name;
  const edge=early&&b.press.edge;
  return `<article class="reader ${early?"first-run":""} ${current?"latest":""}" data-book="${b.id}">
    <div class="readerHead"><h2>${esc(name)}</h2>
    ${early?`<b>${span(row.p)}</b>`:`<button data-act="latest">Latest &nbsp; ${address}</button>`}
    <button data-act="back">Close ×</button></div>
    <div class="pages">
    ${!early?`<div class="recent"><h3>Latest through ${b.v.pos}</h3>${latest.map(f=>fact(b,f,e.id)).join("")}
      ${e.mentions.length?`<button class="text" data-act="mentions">Incoming mentions (${e.mentions.length})</button>`:""}</div>`:""}
    <div class="story"><h3>${heading}</h3>${body}</div>
    ${row?sourceKey(b,row,choose):""}</div>
    <div class="readerFoot">${edge?
      `<div class="edge">${fact(b,edge.facts.at(-1),edge.id)}<div><small>${plural(edge.facts.length,"fact")}, no recap</small>
       <button data-name="${esc(edge.id)}" class="primary">Read ${esc(edge.name)}</button></div></div>`:
      `<button data-act="back">Back to sheet</button>${row?`<button data-act="key">${plural(row.facts.length,"source")} </button>`:""}
       <button data-act="story" class="primary">Story so far</button>`}</div>
    </article>`;
}
