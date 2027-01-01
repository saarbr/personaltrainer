/* Dayline motion — ten small interaction details, all opt-out under prefers-reduced-motion.
   1 toggle squash · 2 hold to confirm · 3 magnetic button · 4 tap pill glide · 5 skeleton handoff
   6 button to progress · 7 origin-aware menu · 8 search expand · 9 velocity tilt · 10 liquid heart
   (8 and 10 live in dayline.js' journal markup; their motion is CSS in dayline.css.) */
const dlReduced=()=>matchMedia("(prefers-reduced-motion: reduce)").matches;

// ── 6 · button to progress ──────────────────────────────────────────
// The button collapses into a spinner while the Firestore write is in flight,
// turns into a check, then the screen updates.
let dlPendingBtn=null;
function dlWithProgress(btn,fn){
  if(btn.classList.contains("dl-busy")||btn.classList.contains("dl-done"))return;
  dlPendingBtn=btn;
  try{fn();}finally{dlPendingBtn=null;}
}
// App data that is not in DL (older MyWay globals) saved through dlCommit.
function dlValueOf(k){return k in DL?DL[k]:({nut:()=>NUT,runs:()=>RUNS,str_log:()=>STR_LOG,comp:()=>COMP}[k]||(()=>undefined))();}
function dlCommit(keys,after){
  const writes=[].concat(keys).map(k=>Promise.resolve(save(k,dlValueOf(k))).catch(()=>{}));
  const all=Promise.all(writes),btn=dlPendingBtn;dlPendingBtn=null;
  if(!btn||dlReduced()||!btn.isConnected){if(after)after();return all;}
  btn.style.width=btn.offsetWidth+"px";btn.classList.add("dl-prog");void btn.offsetWidth;
  btn.classList.add("dl-busy");btn.setAttribute("aria-busy","true");
  Promise.all([all,new Promise(r=>setTimeout(r,520))]).then(()=>{
    btn.classList.remove("dl-busy");btn.classList.add("dl-done");btn.removeAttribute("aria-busy");
    setTimeout(()=>{if(after)after();},480);
  });
  return all;
}

// ── 2 · hold to confirm ─────────────────────────────────────────────
(function(){
  const HOLD=850;let active=null;
  const start=b=>{
    if(active)return;b.classList.remove("held");b.classList.add("holding");
    const timer=setTimeout(()=>{
      b.classList.remove("holding");b.classList.add("held");if(navigator.vibrate)navigator.vibrate(12);
      const fn=window[b.dataset.hold];setTimeout(()=>{if(typeof fn==="function")fn(b.dataset.arg);},160);
      active=null;
    },dlReduced()?250:HOLD);
    active={b,timer,t0:Date.now()};
  };
  const stop=()=>{if(!active)return;clearTimeout(active.timer);const {b,t0}=active;active=null;b.classList.remove("holding");
    if(Date.now()-t0<220){b.classList.remove("dl-nudge");void b.offsetWidth;b.classList.add("dl-nudge");toast("החזק לחוץ כדי לאשר");}};
  document.addEventListener("pointerdown",e=>{const b=e.target.closest&&e.target.closest(".dl-hold");if(!b||e.button>0)return;e.preventDefault();start(b);});
  ["pointerup","pointercancel"].forEach(t=>document.addEventListener(t,stop));
  document.addEventListener("pointerout",e=>{if(active&&e.target.closest&&e.target.closest(".dl-hold")===active.b&&!active.b.contains(e.relatedTarget))stop();});
  document.addEventListener("keydown",e=>{const b=e.target.closest&&e.target.closest(".dl-hold");if(!b||(e.key!=="Enter"&&e.key!==" "))return;e.preventDefault();if(!e.repeat)start(b);});
  document.addEventListener("keyup",e=>{if(e.key==="Enter"||e.key===" ")stop();});
  document.addEventListener("contextmenu",e=>{if(e.target.closest&&e.target.closest(".dl-hold"))e.preventDefault();});
})();

// ── 3 · magnetic button ─────────────────────────────────────────────
(function(){
  if(!matchMedia("(pointer: fine)").matches)return;
  let raf=0,last=null;
  document.addEventListener("pointermove",e=>{last=e;if(raf)return;raf=requestAnimationFrame(()=>{raf=0;if(dlReduced())return;
    document.querySelectorAll(".dl-magnet,#qcbtn").forEach(el=>{
      const r=el.getBoundingClientRect();if(!r.width)return;
      const dx=last.clientX-(r.left+r.width/2),dy=last.clientY-(r.top+r.height/2),reach=Math.max(r.width,r.height)/2+36;
      if(Math.hypot(dx,dy)<reach){el.classList.add("mag-on");el.style.translate=(dx*.3).toFixed(1)+"px "+(dy*.3).toFixed(1)+"px";}
      else if(el.classList.contains("mag-on")){el.classList.remove("mag-on");el.style.translate="";}
    });});},{passive:true});
})();

// ── 4 · tap pill glide ──────────────────────────────────────────────
// One pill per group slides from the old selection to the new one, even when the group re-renders.
const dlGlidePrev={};
function dlGlide(box,active,key){
  if(!box)return;
  let pill=box.querySelector(":scope>.dl-pill");
  if(!active){if(pill)pill.style.opacity="0";return;}
  if(!pill){pill=document.createElement("span");pill.className="dl-pill";pill.setAttribute("aria-hidden","true");box.prepend(pill);}
  box.classList.add("dl-has-pill");
  const to={x:active.offsetLeft,y:active.offsetTop,w:active.offsetWidth,h:active.offsetHeight};
  const place=p=>{pill.style.width=p.w+"px";pill.style.height=p.h+"px";pill.style.transform="translate("+p.x+"px,"+p.y+"px)";};
  const prev=dlGlidePrev[key];
  if(!pill.dataset.placed){pill.style.transition="none";place(prev||to);void pill.offsetWidth;pill.style.transition="";pill.dataset.placed="1";}
  pill.style.opacity="1";place(to);dlGlidePrev[key]=to;
}
function dlGlideNav(){const nav=document.querySelector(".nav");dlGlide(nav,nav&&nav.querySelector(".nb.active"),"nav");}
addEventListener("resize",()=>{const nav=document.querySelector(".nav .dl-pill");if(nav){nav.style.transition="none";dlGlideNav();void nav.offsetWidth;nav.style.transition="";}});

// ── 1 · toggle squash ───────────────────────────────────────────────
// Press squashes the control; after the re-render the same control springs back.
let dlPress=null;
const DL_SQUASH=".dl-check,.dl-star,.neo-habit-row,.dl-mini button,.dl-moods button,.dl-seg button,.dl-tag,.dl-chip,.dl-swatches button";
document.addEventListener("pointerdown",e=>{
  const el=e.target.closest&&e.target.closest(DL_SQUASH);if(!el){dlPress=null;return;}
  const cls=[...el.classList].find(c=>c.startsWith("dl-")||c==="neo-habit-row")||el.parentNode.className.split(" ")[0];
  const sel=el.classList.contains(cls)?"."+cls:"."+el.parentNode.className.split(" ")[0]+" button";
  dlPress={sel,idx:[...document.querySelectorAll(sel)].indexOf(el),t:Date.now()};
},true);
function dlPop(){
  if(!dlPress||Date.now()-dlPress.t>1500||dlReduced())return;
  const el=document.querySelectorAll(dlPress.sel)[dlPress.idx];dlPress=null;
  if(el){el.classList.remove("dl-pop");void el.offsetWidth;el.classList.add("dl-pop");}
}

// ── 9 · velocity tilt ───────────────────────────────────────────────
// A dragged timeline block leans with the speed of the drag, from the side it was grabbed.
function dlTilt(el,e){
  if(dlReduced())return null;
  const r=el.getBoundingClientRect(),side=Math.max(-1,Math.min(1,(e.clientX-(r.left+r.width/2))/(r.width/2)));
  let lastY=e.clientY,lastT=performance.now(),angle=0,target=0,raf=0,on=true;
  const loop=()=>{target*=.86;angle+=(target-angle)*.25;el.style.rotate=angle.toFixed(2)+"deg";el.style.scale="1.03";
    if(on||Math.abs(angle)>.05)raf=requestAnimationFrame(loop);else{el.style.rotate="";el.style.scale="";}};
  raf=requestAnimationFrame(loop);
  return{move(ev){const t=performance.now(),dt=Math.max(8,t-lastT),v=(ev.clientY-lastY)/dt;lastY=ev.clientY;lastT=t;target=Math.max(-7,Math.min(7,-v*side*9));},
    end(){on=false;target=0;}};
}
// Postcards lean toward the pointer, following its speed across the card.
(function(){
  if(!matchMedia("(pointer: fine)").matches)return;
  let card=null,lx=0,lt=0,vx=0;
  document.addEventListener("pointermove",e=>{
    const c=e.target.closest&&e.target.closest(".dl-postcard:not(.flipped)");
    if(card&&card!==c){card.style.transform="";card=null;}
    if(!c||dlReduced())return;
    const r=c.getBoundingClientRect(),t=performance.now();
    if(card!==c){card=c;lx=e.clientX;lt=t;vx=0;}
    vx=vx*.7+((e.clientX-lx)/Math.max(8,t-lt))*.3;lx=e.clientX;lt=t;
    const ny=(e.clientY-r.top)/r.height-.5,nx=(e.clientX-r.left)/r.width-.5;
    c.style.transform="rotateX("+(-ny*8).toFixed(2)+"deg) rotateY("+(nx*10).toFixed(2)+"deg) rotateZ("+Math.max(-4,Math.min(4,vx*3)).toFixed(2)+"deg)";
  },{passive:true});
})();

// ── 7 · origin-aware menu ───────────────────────────────────────────
// Sheets grow out of the control that opened them, and shrink back into it.
let dlOrigin=null;
document.addEventListener("pointerdown",e=>{dlOrigin={x:e.clientX,y:e.clientY};},true);
document.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){const r=document.activeElement?.getBoundingClientRect?.();if(r)dlOrigin={x:r.left+r.width/2,y:r.top+r.height/2};}},true);
function dlOriginOpen(o){
  const box=o.querySelector(".dl-sheet-box");if(!box||dlReduced()||!box.animate)return;
  const r=box.getBoundingClientRect(),org=dlOrigin||{x:r.left+r.width/2,y:r.top+r.height/2};
  const dx=org.x-(r.left+r.width/2),dy=org.y-(r.top+r.height/2);
  o._origin={dx,dy};
  box.animate([{transform:"translate("+dx+"px,"+dy+"px) scale(.12)",opacity:0,borderRadius:"40px"},{transform:"none",opacity:1}],{duration:340,easing:"cubic-bezier(.2,.9,.25,1)"});
  o.animate([{backgroundColor:"#0000"},{backgroundColor:"#0009"}],{duration:240});
}
function dlOriginClose(o,done){
  const box=o.querySelector(".dl-sheet-box");
  if(!box||dlReduced()||!box.animate||!o._origin){done();return;}
  const {dx,dy}=o._origin;
  const a=box.animate([{transform:"none",opacity:1},{transform:"translate("+dx+"px,"+dy+"px) scale(.12)",opacity:0}],{duration:220,easing:"cubic-bezier(.5,0,.75,.2)",fill:"forwards"});
  o.animate([{backgroundColor:"#0009"},{backgroundColor:"#0000"}],{duration:220,fill:"forwards"});
  a.onfinish=()=>{o.getAnimations().forEach(x=>x.cancel());done();};
}

// ── 5 · skeleton handoff ────────────────────────────────────────────
// While the account loads, a skeleton of the Today screen holds the layout;
// it then cross-fades into the real cards, which settle in one after another.
function dlSkeletonShow(ls){
  ls.classList.add("dl-skel-screen");
  ls.innerHTML='<div class="dl-skel" aria-hidden="true"><div class="dl-skel-hero"><div><i style="width:38%"></i><i class="lg" style="width:70%"></i><i style="width:55%"></i></div><b class="dl-skel-dial"></b></div><div class="dl-skel-stats"><b></b><b></b><b></b><b></b></div><div class="dl-skel-grid"><b class="tall"></b><div><b></b><b></b></div></div></div><span class="mw-sr" role="status">טוען את היום שלך…</span>';
  ls.style.opacity="1";ls.style.display="block";
}
function dlSkeletonHide(ls){
  if(dlReduced()){ls.style.display="none";return;}
  const page=document.querySelector(".page.active");
  if(page){page.classList.remove("dl-handoff");void page.offsetWidth;page.classList.add("dl-handoff");setTimeout(()=>page.classList.remove("dl-handoff"),1100);}
  ls.style.transition="opacity .35s ease";ls.style.opacity="0";
  setTimeout(()=>{ls.style.display="none";ls.style.transition="";},360);
}

// ── after every render ──────────────────────────────────────────────
function dlPostRender(root){
  (root||document).querySelectorAll(".dl-seg,.dl-moods").forEach((g,i)=>dlGlide(g,g.querySelector(".on"),(root&&root.id||"doc")+":"+(g.getAttribute("aria-label")||g.className)+i));
  const chips=document.querySelector("#mw-sections .dl-chips");if(chips)dlGlide(chips,chips.querySelector(".on"),"chips:"+chips.textContent.length);
  dlGlideNav();dlPop();
}
(function(){
  const pending=new Set();let raf=0;
  const obs=new MutationObserver(ms=>{ms.forEach(m=>{const p=m.target.closest?m.target.closest(".page,#mw-sections"):null;if(p)pending.add(p);});
    if(!raf)raf=requestAnimationFrame(()=>{raf=0;pending.forEach(p=>dlPostRender(p));pending.clear();});});
  document.querySelectorAll(".page,#mw-sections").forEach(p=>obs.observe(p,{childList:true,subtree:true}));
  requestAnimationFrame(()=>dlPostRender());
})();
