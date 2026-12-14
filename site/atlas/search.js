const fold=s=>s.normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase()
  .replace(/[’']/g,"").replace(/[^\p{L}\p{N}]+/gu," ").trim();
const short=s=>s.replace(/^(the|an?) /,"");

export function indexNames(list){
  const all=new Map();
  for(const n of list) for(const {name} of [n.e,...n.e.aliases]){
    const key=name.toLowerCase();
    if(!all.has(key)) all.set(key,{key,name,normal:fold(name),pages:[]});
    all.get(key).pages.push(n);
  }
  return [...all.values()];
}

// Rank spellings, then remove repeated pages. A spelling shared by two
// pages is a single result with two buttons. Its position is unambiguous.
export function search(index,text) {
  const raw=text.trim().toLowerCase(), q=fold(text), base=short(q);
  const hits=[];
  for(const row of index) {
    const s=row.normal;
    let score;
    if(row.key===raw) score=0;
    else if(!q) score=9;
    else if(s===q) score=1;
    else if(short(s)===base) score=2;
    else if(s.startsWith(q)) score=3;
    else if(short(s).startsWith(base)) score=4;
    else if(s.includes(" "+base)) score=5;
    else if(s.includes(base)) score=6;
    else if(base.split(" ").every(part=>s.includes(part))) score=7;
    else if(s.replaceAll(" ","").includes(base.replaceAll(" ",""))) score=8;
    else continue;
    hits.push({score,row});
  }
  hits.sort((a,b)=>a.score-b.score || b.row.pages[0].w-a.row.pages[0].w);
  const seen=new Set(), results=[];
  for(const {row} of hits){
    const pages=row.pages.filter(n=>!seen.has(n.id));
    if(!pages.length) continue;
    for(const n of pages) seen.add(n.id);
    results.push({name:row.name,pages});
  }
  return results;
}
