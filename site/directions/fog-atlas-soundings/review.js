// A keyboard facsimile for stills and unattended playback. Live search
// gets its height from the browser's visual viewport.
export function keyboard(el) {
  el.hidden=false;
  el.innerHTML=["qwertyuiop","asdfghjkl","⇧zxcvbnm⌫"].map(row=>
    "<div>"+[...row].map(k=>"<span>"+k+"</span>").join("")+"</div>").join("")+
    '<div><span class="mod">123</span><span class="space"></span><span class="mod">↵</span></div>';
}

// Drive the same handlers as a reader. Any live input takes over.
export function demonstrate(play,q,keys,lens,signal,reduced) {
  const $=id=>document.getElementById(id),cut=$("cut"),query=$("query");
  function at(ms,fn) { setTimeout(()=>{if(!signal.aborted)fn();},ms); }
  function pan(start,dx,duration) {
    const count=reduced?1:Math.ceil(duration/28);
    for(let i=0;i<=count;i++)at(start+duration*i/count,()=>{
      function send(type) {
        cut.dispatchEvent(new PointerEvent(type,{pointerId:65,pointerType:"touch",bubbles:true,clientX:100-dx*i/count,clientY:330}));
      }
      send(i?"pointermove":"pointerdown");
      if(i===count)send("pointerup");
    });
  }
  function dive(start,from,to,duration) {
    const count=reduced?1:Math.ceil(duration/30);
    for(let i=1;i<=count;i++)at(start+i*duration/count,()=>{
      const target=from+(to-from)*i/count;
      cut.dispatchEvent(new WheelEvent("wheel",{bubbles:true,deltaY:(target-lens().z)*10}));
    });
  }
  const open=t=>{
    at(t,()=>{keys();query.focus();});
    at(t+225,()=>{query.value=q.slice(0,2);query.dispatchEvent(new InputEvent("input"));});
    at(t+490,()=>{query.value=q;query.dispatchEvent(new InputEvent("input"));});
    at(t+960,()=>$("results").querySelector("button")?.click());
    at(t+1870,()=>$("close").click());
  };
  if(play==="lookup") {
    open(240);dive(2360,0,42,620);pan(3150,lens().w*.4,410);open(3900);
  }
  if(play==="explore") {
    pan(230,lens().maxX,840);
    dive(1290,0,42,1100);
    dive(2830,42,154,710);
    dive(3980,154,lens().maxZ,760);
    at(5570,()=>$("now").click());
  }
}
