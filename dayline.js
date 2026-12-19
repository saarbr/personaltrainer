/* Dayline — life-planner layer for MyWay.
   Adds the Today widgets (day dial, draggable timeline, stat cards, top three,
   focus timer) and the Plans / Health / Money / Family / Library / Journal tabs.
   Every value is stored through MyWay's own save()/load(), so it lives in the
   same localStorage keys and the same users/{uid} Firestore document. */

const DL_KEYS=["dl_blocks","dl_water","dl_prefs","dl_focus","dl_goals","dl_trips","dl_reviews","dl_walks","dl_money","dl_family","dl_books","dl_journal"];
const DL_DEFAULTS={dl_blocks:{},dl_water:{},dl_prefs:{water:8,steps:8000,read:20},dl_focus:{},dl_goals:[],dl_trips:[],dl_reviews:{},dl_walks:[],dl_money:{exp:[],jar:{name:"קרן חלומות",goal:10000,saved:0},budget:5000},dl_family:{members:[],list:[]},dl_books:[],dl_journal:[]};
let DL={};
function dlReload(){DL_KEYS.forEach(k=>{const d=JSON.parse(JSON.stringify(DL_DEFAULTS[k]));const v=load(k,d);DL[k]=(v&&typeof v==="object")?v:d;});
  DL.dl_prefs=Object.assign({},DL_DEFAULTS.dl_prefs,DL.dl_prefs);
  DL.dl_money=Object.assign(JSON.parse(JSON.stringify(DL_DEFAULTS.dl_money)),DL.dl_money);
  DL.dl_family=Object.assign({members:[],list:[]},DL.dl_family);}
dlReload();
function dlSave(k){save(k,DL[k]);}
const dlId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const dlNum=v=>{const n=parseFloat(v);return Number.isFinite(n)?n:0;};
const dlFmt=n=>Math.round(n).toLocaleString("he-IL");
const dlHM=m=>String(Math.floor(m/60)%24).padStart(2,"0")+":"+String(Math.round(m%60)).padStart(2,"0");
const dlParseHM=s=>{const m=/^(\d{1,2}):(\d{2})$/.exec(s||"");return m?(+m[1])*60+(+m[2]):null;};
const dlDaysBetween=(a,b)=>Math.round((new Date(b+"T12:00:00")-new Date(a+"T12:00:00"))/864e5);
const dlFmtDate=(d,o)=>{try{return new Date(d+"T12:00:00").toLocaleDateString("he-IL",o||{day:"numeric",month:"short"});}catch(e){return d;}};
/* Categorical palette, validated on the #292e34 surface (adjacent CVD ΔE ≥ 10). */
const DL_COLORS_DARK=["#338ced","#e76624","#00a888","#d28e05","#e24d8b","#0aac23","#9887ef"];
/* Same hues stepped for the light surface (#f8fafc); the low-contrast ones always sit beside a label or table. */
const DL_COLORS_LIGHT=["#257de0","#f47230","#00b894","#f2a600","#ee7fac","#008a17","#6a4ce2"];
const DL_COLORS=DL_COLORS_DARK.slice();

// ═══════════════════ NAVIGATION ═══════════════════
const DL_GROUPS={
  dash:{nav:"dash"},
  plans:{nav:"plans",chips:[["plans","יעדים וטיולים"],["productivity","מיקוד"],["calendar","לוח שנה"]]},
  health:{nav:"health",chips:[["health","צעדים"],["fitness","כושר"],["nutrition","תזונה"],["garmin","Garmin"]]},
  money:{nav:"money"},family:{nav:"family"},library:{nav:"library"},journal:{nav:"journal"}
};
const DL_PAGE_GROUP={dash:"dash",plans:"plans",productivity:"plans",calendar:"plans",health:"health",fitness:"health",nutrition:"health",garmin:"health",money:"money",family:"family",library:"library",journal:"journal"};
function dlNavSync(pg){
  const group=DL_PAGE_GROUP[pg]||pg;
  document.querySelectorAll(".nb").forEach(b=>{const on=b.dataset.pg===group;b.classList.toggle("active",on);if(on)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");});
  const box=document.getElementById("mw-sections");if(!box)return;
  const g=DL_GROUPS[group];
  if(!g||!g.chips){box.hidden=true;box.innerHTML="";return;}
  box.hidden=false;
  box.innerHTML='<div class="dl-chips" role="tablist" aria-label="מדורים">'+g.chips.map(([p,l])=>'<button role="tab" aria-selected="'+(p===pg)+'" class="dl-chip'+(p===pg?' on':'')+'" onclick="goTo(\''+p+'\')">'+esc(l)+'</button>').join("")+'</div>';
}
function dlRender(p){
  if(p==="plans")dlRenderPlans();else if(p==="health")dlRenderHealth();else if(p==="money")dlRenderMoney();
  else if(p==="family")dlRenderFamily();else if(p==="library")dlRenderLibrary();else if(p==="journal")dlRenderJournal();
}
function dlRerender(){if(currentPg==="dash")renderDash();else dlRender(currentPg);}

// ═══════════════════ SHEET (shared modal) ═══════════════════
function dlSheet(title,body){
  let o=document.getElementById("dl-sheet");
  if(!o){o=document.createElement("div");o.id="dl-sheet";o.addEventListener("click",e=>{if(e.target===o)dlCloseSheet();});document.body.appendChild(o);}
  o.innerHTML='<div class="qcbox dl-sheet-box" role="dialog" aria-modal="true" aria-label="'+esc(title)+'"><div class="dl-sheet-head"><b>'+esc(title)+'</b><button class="dl-x" onclick="dlCloseSheet()" aria-label="סגור">✕</button></div>'+body+'</div>';
  o.classList.add("open");
  if(typeof dlOriginOpen==="function")dlOriginOpen(o);
  setTimeout(()=>{const f=o.querySelector("input,textarea,select");if(f)f.focus();},60);
}
function dlCloseSheet(){const o=document.getElementById("dl-sheet");if(!o||!o.classList.contains("open"))return;
  const done=()=>{o.classList.remove("open");o.innerHTML="";};
  if(typeof dlOriginClose==="function")dlOriginClose(o,done);else done();}
document.addEventListener("keydown",e=>{if(e.key==="Escape")dlCloseSheet();});
const dlVal=id=>{const el=document.getElementById(id);return el?el.value.trim():"";};

// ═══════════════════ TOOLTIP ═══════════════════
(function(){
  let tip=null;
  const show=el=>{if(!tip){tip=document.createElement("div");tip.id="dl-tip";tip.setAttribute("role","tooltip");document.body.appendChild(tip);}
    tip.textContent=el.dataset.tip;tip.style.display="block";const r=el.getBoundingClientRect();
    const tw=tip.offsetWidth;tip.style.left=Math.max(6,Math.min(innerWidth-tw-6,r.left+r.width/2-tw/2))+"px";tip.style.top=Math.max(6,r.top-tip.offsetHeight-8)+"px";};
  const hide=()=>{if(tip)tip.style.display="none";};
  document.addEventListener("pointerover",e=>{const el=e.target.closest&&e.target.closest("[data-tip]");if(el)show(el);else hide();});
  document.addEventListener("focusin",e=>{const el=e.target.closest&&e.target.closest("[data-tip]");if(el)show(el);else hide();});
  document.addEventListener("scroll",hide,true);
})();

// ═══════════════════ TODAY ═══════════════════
const DL_TL_START=360,DL_TL_END=1440,DL_PXM=0.8;
const DL_BLOCK_PRESETS=[["עבודה עמוקה",540,90,0],["אימון",1080,60,2],["ארוחת צהריים",780,45,3],["זמן משפחה",1140,90,4],["קריאה",1320,30,6]];
function dlBlocks(date){return (DL.dl_blocks[date]||[]).slice().sort((a,b)=>a.s-b.s);}
function dlArc(cx,cy,r,m0,m1){
  const a=m=>(m/1440)*2*Math.PI-Math.PI/2;
  const p=m=>[cx+r*Math.cos(a(m)),cy+r*Math.sin(a(m))];
  const [x0,y0]=p(m0),[x1,y1]=p(m1);
  return 'M'+x0.toFixed(2)+' '+y0.toFixed(2)+' A'+r+' '+r+' 0 '+((m1-m0)>720?1:0)+' 1 '+x1.toFixed(2)+' '+y1.toFixed(2);
}
function dlDial(date){
  const now=new Date(),nm=now.getHours()*60+now.getMinutes();
  const cx=100,cy=100,r=78;
  let s='<svg class="dl-dial-svg" viewBox="0 0 200 200" role="img" aria-label="שעון היום: השעה '+dlHM(nm)+', '+dlBlocks(date).length+' בלוקים מתוכננים">';
  s+='<circle cx="100" cy="100" r="'+r+'" fill="none" stroke="#1f252d" stroke-width="14"/>';
  s+='<path d="'+dlArc(cx,cy,r,0,360)+'" fill="none" stroke="#3a4049" stroke-width="14" opacity=".55"/>';
  s+='<path d="'+dlArc(cx,cy,r,1380,1439.9)+'" fill="none" stroke="#3a4049" stroke-width="14" opacity=".55"/>';
  if(nm>1)s+='<path d="'+dlArc(cx,cy,r-13,0,nm)+'" fill="none" stroke="#10bed4" stroke-width="3" stroke-linecap="round" opacity=".8"/>';
  dlBlocks(date).forEach(b=>{const e=Math.min(1439.9,b.s+b.d);if(e>b.s+1)s+='<path d="'+dlArc(cx,cy,r,b.s+2,e-2)+'" fill="none" stroke="'+DL_COLORS[b.c%DL_COLORS.length]+'" stroke-width="14"><title>'+esc(b.t)+' '+dlHM(b.s)+'–'+dlHM(b.s+b.d)+'</title></path>';});
  for(let h=0;h<24;h+=6){const a=(h/24)*2*Math.PI-Math.PI/2;s+='<text x="'+(cx+(r+16)*Math.cos(a)).toFixed(1)+'" y="'+(cy+(r+16)*Math.sin(a)+3.5).toFixed(1)+'" text-anchor="middle" class="dl-dial-h">'+String(h).padStart(2,"0")+'</text>';}
  const a=(nm/1440)*2*Math.PI-Math.PI/2;
  s+='<circle cx="'+(cx+r*Math.cos(a)).toFixed(2)+'" cy="'+(cy+r*Math.sin(a)).toFixed(2)+'" r="7" fill="#edf1f7" stroke="#292e34" stroke-width="3"/>';
  s+='</svg>';
  const awakeLeft=Math.max(0,1380-nm);
  s+='<div class="dl-dial-center"><b class="num" id="dl-clock">'+dlHM(nm)+'</b><span>'+(awakeLeft>0?'נותרו '+Math.floor(awakeLeft/60)+':'+String(awakeLeft%60).padStart(2,"0")+' עד 23:00':'זמן לנוח')+'</span></div>';
  return s;
}
function dlStatCard(key,label,value,sub,pct,color,action,extra){
  return '<div class="dl-stat" '+(action?'role="button" tabindex="0" onclick="'+action+'" onkeydown="if(event.key===\'Enter\')this.click()"':'')+'><div class="dl-stat-top"><span>'+label+'</span>'+(extra||'')+'</div><b class="num">'+value+'</b><small>'+sub+'</small><div class="dl-bar" role="progressbar" aria-label="'+esc(label)+'" aria-valuenow="'+Math.round(pct)+'" aria-valuemin="0" aria-valuemax="100"><i style="width:'+Math.min(100,pct)+'%;background-color:'+color+'"></i></div></div>';
}
function dlStepsFor(date){
  const manual=DL.dl_walks.filter(w=>w.date===date).reduce((a,w)=>a+dlNum(w.steps),0);
  let garmin=null;
  try{if(typeof garminView!=="undefined"&&garminView.result&&garminView.result.date===date){const s=garminView.result.sections||{};const sum=s.summary?.status==="ok"?(s.summary.data||{}):{};garmin=garminDailySteps(s.steps,date,sum).steps;}}catch(e){}
  return {steps:Math.max(manual,garmin||0),garmin:garmin!==null,manual};
}
function dlPagesOn(date){return DL.dl_books.reduce((a,b)=>a+dlNum((b.log||{})[date]),0);}
function dlTodayHTML(){
  const t=todayStr(),now=new Date(),hour=now.getHours();
  const greet=hour<5?"לילה טוב":hour<12?"בוקר טוב":hour<17?"צהריים טובים":hour<21?"ערב טוב":"לילה טוב";
  const tasks=TASKS[t]||[],done=tasks.filter(x=>x.done).length,blocks=dlBlocks(t);
  const name=getUserFirstName();
  let h='<section class="dl-hero"><div class="dl-hero-text"><div class="mw-eyebrow">'+esc(now.toLocaleDateString("he-IL",{weekday:"long",day:"numeric",month:"long"}))+'</div>';
  h+='<h1>'+esc(greet)+(name?', '+name:'')+'.</h1>';
  h+='<p>'+(blocks.length?blocks.length+' בלוקים בלוח הזמנים':'עדיין אין בלוקים ליום')+' · '+(tasks.length?done+' מתוך '+tasks.length+' משימות':'הרשימה ריקה')+'</p>';
  const next=blocks.find(b=>b.s+b.d>hour*60+now.getMinutes());
  if(next)h+='<div class="dl-next"><i style="background-color:'+DL_COLORS[next.c%DL_COLORS.length]+'"></i>'+(next.s<=hour*60+now.getMinutes()?'עכשיו':'הבא')+': <b>'+esc(next.t)+'</b> <span class="num">'+dlHM(next.s)+'</span></div>';
  h+='</div><div class="dl-dial">'+dlDial(t)+'</div></section>';

  // stat cards
  const P=DL.dl_prefs,water=DL.dl_water[t]||0,st=dlStepsFor(t),pages=dlPagesOn(t);
  const habDone=HABITS_DEF.filter(x=>(HABIT_LOG[t]||{})[x.id]).length;
  h+='<div class="dl-stats">';
  h+=dlStatCard("water","💧 מים",water+'<small>/'+P.water+'</small>',"כוסות היום",water/P.water*100,dlTone("line"),"",'<span class="dl-mini"><button onclick="dlWater(-1)" aria-label="הורד כוס">−</button><button onclick="dlWater(1)" aria-label="הוסף כוס">+</button></span>');
  h+=dlStatCard("steps","👟 צעדים",st.steps?dlFmt(st.steps):"0",st.garmin?"מ־Garmin · יעד "+dlFmt(P.steps):"יעד "+dlFmt(P.steps),st.steps/P.steps*100,"#00a888","goTo('health')");
  h+=dlStatCard("read","📖 קריאה",pages+'<small> עמ׳</small>',"יעד "+P.read+" ליום",pages/P.read*100,"#9887ef","goTo('library')");
  h+=dlStatCard("habits","✅ הרגלים",habDone+'<small>/'+HABITS_DEF.length+'</small>',HABITS_DEF.length?"הושלמו היום":"הוסף הרגלים",HABITS_DEF.length?habDone/HABITS_DEF.length*100:0,"#d28e05",HABITS_DEF.length?"document.querySelector('.mw-checklist')?.scrollIntoView({behavior:'smooth',block:'center'})":"openHabitsEdit()");
  h+='</div>';

  h+='<div class="dl-today-grid">';
  // timeline
  h+='<section class="card dl-tl-card"><div class="dl-card-head"><h2>ציר היום</h2><button class="dl-add dl-magnet" onclick="dlEditBlock()">+ בלוק</button></div>';
  h+='<p class="dl-hint">גרור בלוק כדי להזיז, משוך את הקצה התחתון לשינוי משך. אפשר גם חצים במקלדת.</p>';
  h+='<div class="dl-tl-scroll" id="dl-tl-scroll"><div class="dl-tl" id="dl-tl" style="height:'+((DL_TL_END-DL_TL_START)*DL_PXM)+'px">';
  for(let m=DL_TL_START;m<DL_TL_END;m+=60)h+='<div class="dl-tl-hour" style="top:'+((m-DL_TL_START)*DL_PXM)+'px"><span class="num">'+dlHM(m)+'</span></div>';
  const nm=hour*60+now.getMinutes();
  if(nm>=DL_TL_START)h+='<div class="dl-tl-now" style="top:'+((nm-DL_TL_START)*DL_PXM)+'px" aria-hidden="true"></div>';
  blocks.forEach(b=>{
    const top=(Math.max(b.s,DL_TL_START)-DL_TL_START)*DL_PXM,ht=Math.max(22,b.d*DL_PXM);const col=DL_COLORS[b.c%DL_COLORS.length];
    h+='<div class="dl-block'+(b.d<50?' dl-block-sm':'')+'" data-id="'+b.id+'" tabindex="0" role="button" aria-label="'+esc(b.t)+' '+dlHM(b.s)+' עד '+dlHM(b.s+b.d)+'. חצים להזזה, Enter לעריכה" style="top:'+top+'px;height:'+ht+'px;--c:'+col+'"><b>'+esc(b.t)+'</b><span class="num dl-block-time">'+dlHM(b.s)+'–'+dlHM(b.s+b.d)+'</span><i class="dl-rs" aria-hidden="true"></i></div>';
  });
  h+='</div></div>';
  if(!blocks.length)h+='<div class="dl-presets"><span>התחלה מהירה:</span>'+DL_BLOCK_PRESETS.map((p,i)=>'<button onclick="dlAddPreset('+i+')">'+esc(p[0])+'</button>').join("")+'</div>';
  h+='</section>';

  // list + focus column
  h+='<div class="dl-col">';
  h+=dlTodayListHTML(t);
  h+=dlFocusHTML(t);
  h+='</div></div>';
  return h;
}
function dlTodayListHTML(t){
  const tasks=TASKS[t]||[];
  const idx=tasks.map((x,i)=>i);
  const top=idx.filter(i=>tasks[i].top),rest=idx.filter(i=>!tasks[i].top);
  const row=(i,n)=>{const x=tasks[i];return '<li class="dl-task'+(x.done?' done':'')+(n?' top':'')+'">'+(n?'<span class="dl-rank num">'+n+'</span>':'')+'<button class="dl-check" role="checkbox" aria-checked="'+!!x.done+'" aria-label="'+esc(x.text)+'" onclick="toggleTask(\''+t+'\','+i+')">'+(x.done?'✓':'')+'</button><span class="dl-task-text">'+esc(x.text)+'</span><button class="dl-star'+(x.top?' on':'')+'" aria-pressed="'+!!x.top+'" aria-label="'+(x.top?'הסר משלושת החשובים':'סמן כאחד משלושת החשובים')+'" onclick="dlToggleTop(\''+t+'\','+i+')">★</button><button class="dl-del" aria-label="מחק משימה" onclick="delTask(\''+t+'\','+i+')">✕</button></li>';};
  let h='<section class="card dl-list-card"><div class="dl-card-head"><h2>הרשימה של היום</h2><span class="dl-count num">'+tasks.filter(x=>x.done).length+'/'+tasks.length+'</span></div>';
  h+='<div class="dl-sub">שלושת החשובים</div><ol class="dl-top3">';
  top.forEach((i,k)=>h+=row(i,k+1));
  for(let k=top.length;k<3;k++)h+='<li class="dl-task dl-slot"><span class="dl-rank num">'+(k+1)+'</span><span class="dl-task-text">סמן ★ ליד משימה כדי לקדם אותה לכאן</span></li>';
  h+='</ol>';
  if(rest.length){h+='<div class="dl-sub">כל השאר</div><ul class="dl-rest">';rest.forEach(i=>h+=row(i,0));h+='</ul>';}
  h+='<div class="dl-inline"><input id="tinp-t" class="inp" placeholder="הוסף משימה להיום…" aria-label="משימה חדשה" onkeydown="if(event.key===\'Enter\')addTask(\''+t+'\',\'tinp-t\')"/><button class="btn btn-p" onclick="addTask(\''+t+'\',\'tinp-t\')" aria-label="הוסף">+</button></div>';
  return h+'</section>';
}
function dlToggleTop(date,i){
  const list=TASKS[date]||[];const x=list[i];if(!x)return;
  if(!x.top&&list.filter(y=>y.top).length>=3){toast("אפשר לבחור עד שלושה חשובים");return;}
  x.top=!x.top;save("tasks",TASKS);renderDash();
}
function dlWater(d){const t=todayStr();DL.dl_water[t]=Math.max(0,(DL.dl_water[t]||0)+d);dlSave("dl_water");renderDash();}

// ── focus timer ──
let dlFocus={mode:"focus",len:25,brk:5,remaining:25*60,running:false,endAt:0,timer:null};
function dlFocusHTML(t){
  const mins=DL.dl_focus[t]||0,total=(dlFocus.mode==="focus"?dlFocus.len:dlFocus.brk)*60;
  const pct=1-dlFocus.remaining/total,C=2*Math.PI*52;
  let h='<section class="card dl-focus"><div class="dl-card-head"><h2>טיימר מיקוד</h2><span class="dl-count">'+mins+' דק׳ היום</span></div>';
  h+='<div class="dl-focus-body"><div class="dl-focus-ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52" fill="none" stroke="#1f252d" stroke-width="8"/><circle id="dl-focus-arc" cx="60" cy="60" r="52" fill="none" stroke="'+(dlFocus.mode==="focus"?"#10bed4":"#0aac23")+'" stroke-width="8" stroke-linecap="round" stroke-dasharray="'+C.toFixed(1)+'" stroke-dashoffset="'+(C*(1-pct)).toFixed(1)+'" transform="rotate(-90 60 60)"/></svg><div><b class="num" id="dl-focus-time" role="timer" aria-live="off">'+dlMMSS(dlFocus.remaining)+'</b><span>'+(dlFocus.mode==="focus"?"מיקוד":"הפסקה")+'</span></div></div>';
  h+='<div class="dl-focus-ctl"><div class="dl-seg" role="group" aria-label="אורך סשן">'+[15,25,50].map(n=>'<button class="'+(dlFocus.len===n?'on':'')+'" onclick="dlFocusLen('+n+')" '+(dlFocus.running?'disabled':'')+'>'+n+'</button>').join("")+'</div>';
  h+='<button class="btn btn-p dl-magnet" onclick="dlFocusToggle()">'+(dlFocus.running?'⏸ השהה':'▶ '+(dlFocus.remaining<total?'המשך':'התחל'))+'</button><button class="btn" onclick="dlFocusReset()">איפוס</button></div></div>';
  return h+'</section>';
}
const dlMMSS=s=>String(Math.floor(s/60)).padStart(2,"0")+":"+String(Math.floor(s%60)).padStart(2,"0");
function dlFocusLen(n){if(dlFocus.running)return;dlFocus.len=n;dlFocus.mode="focus";dlFocus.remaining=n*60;renderDash();}
function dlFocusToggle(){
  if(dlFocus.running){dlFocus.running=false;clearInterval(dlFocus.timer);dlFocus.remaining=Math.max(0,Math.round((dlFocus.endAt-Date.now())/1000));}
  else{dlFocus.running=true;dlFocus.endAt=Date.now()+dlFocus.remaining*1000;dlFocus.timer=setInterval(dlFocusTick,500);}
  if(currentPg==="dash")renderDash();
}
function dlFocusReset(){clearInterval(dlFocus.timer);dlFocus.running=false;dlFocus.mode="focus";dlFocus.remaining=dlFocus.len*60;if(currentPg==="dash")renderDash();}
function dlFocusTick(){
  dlFocus.remaining=Math.max(0,Math.round((dlFocus.endAt-Date.now())/1000));
  const el=document.getElementById("dl-focus-time"),arc=document.getElementById("dl-focus-arc");
  if(el){el.textContent=dlMMSS(dlFocus.remaining);const total=(dlFocus.mode==="focus"?dlFocus.len:dlFocus.brk)*60,C=2*Math.PI*52;arc.setAttribute("stroke-dashoffset",(C*(dlFocus.remaining/total)).toFixed(1));}
  if(dlFocus.remaining>0)return;
  clearInterval(dlFocus.timer);dlFocus.running=false;
  if(dlFocus.mode==="focus"){const t=todayStr();DL.dl_focus[t]=(DL.dl_focus[t]||0)+dlFocus.len;dlSave("dl_focus");toast("🎯 סשן מיקוד הושלם! הפסקה של "+dlFocus.brk+" דקות");dlFocus.mode="break";dlFocus.remaining=dlFocus.brk*60;}
  else{toast("☕ ההפסקה נגמרה");dlFocus.mode="focus";dlFocus.remaining=dlFocus.len*60;}
  if(currentPg==="dash")renderDash();
}

// ── timeline blocks ──
function dlAddPreset(i){const p=DL_BLOCK_PRESETS[i],t=todayStr();(DL.dl_blocks[t]=DL.dl_blocks[t]||[]).push({id:dlId(),t:p[0],s:p[1],d:p[2],c:p[3]});dlSave("dl_blocks");renderDash();}
function dlEditBlock(id){
  const t=todayStr(),b=(DL.dl_blocks[t]||[]).find(x=>x.id===id);
  const nowM=Math.ceil((new Date().getHours()*60+new Date().getMinutes())/15)*15;
  const v=b||{t:"",s:Math.min(Math.max(nowM,DL_TL_START),1380),d:60,c:0};
  let h='<label class="dl-lbl">כותרת<input id="dlb-t" class="inp" value="'+esc(v.t)+'" placeholder="למשל: עבודה עמוקה"/></label>';
  h+='<div class="dl-row2"><label class="dl-lbl">התחלה<input id="dlb-s" type="time" class="inp" step="900" value="'+dlHM(v.s)+'"/></label><label class="dl-lbl">משך (דקות)<input id="dlb-d" type="number" min="15" step="15" class="inp" value="'+v.d+'"/></label></div>';
  h+='<div class="dl-lbl">צבע<div class="dl-swatches" role="radiogroup">'+DL_COLORS.map((c,i)=>'<button role="radio" aria-checked="'+(i===v.c)+'" aria-label="צבע '+(i+1)+'" class="'+(i===v.c?'on':'')+'" style="background-color:'+c+'" onclick="this.parentNode.querySelectorAll(\'button\').forEach(x=>{x.classList.remove(\'on\');x.setAttribute(\'aria-checked\',\'false\')});this.classList.add(\'on\');this.setAttribute(\'aria-checked\',\'true\');this.parentNode.dataset.c='+i+'"></button>').join("")+'</div></div>';
  h+='<div class="dl-actions">'+(b?'<button class="btn dl-danger dl-hold" data-hold="dlDelBlock" data-arg="'+id+'" data-tip="החזק כדי לאשר"><span>החזק · מחק</span></button>':'')+'<button class="btn btn-p" onclick="dlWithProgress(this,()=>dlSaveBlock('+(b?'\''+id+'\'':'')+'))">שמור</button></div>';
  dlSheet(b?"עריכת בלוק":"בלוק חדש",h);
  document.querySelector("#dl-sheet .dl-swatches").dataset.c=v.c;
}
function dlSaveBlock(id){
  const t=todayStr(),title=dlVal("dlb-t"),s=dlParseHM(dlVal("dlb-s")),d=Math.max(15,Math.round(dlNum(dlVal("dlb-d"))/5)*5||60);
  if(!title){toast("צריך כותרת לבלוק");return;}
  if(s===null){toast("שעת התחלה לא תקינה");return;}
  const c=+document.querySelector("#dl-sheet .dl-swatches").dataset.c||0;
  const list=DL.dl_blocks[t]=DL.dl_blocks[t]||[];
  const b=id?list.find(x=>x.id===id):null;
  const val={t:title,s:Math.max(0,Math.min(s,1425)),d:Math.min(d,1440-s),c};
  if(b)Object.assign(b,val);else list.push(Object.assign({id:dlId()},val));
  return dlCommit("dl_blocks",()=>{dlCloseSheet();renderDash();});
}
function dlDelBlock(id){const t=todayStr();DL.dl_blocks[t]=(DL.dl_blocks[t]||[]).filter(x=>x.id!==id);dlSave("dl_blocks");dlCloseSheet();renderDash();}
let dlTlScrolled=false;
function dlAfterDash(){
  const sc=document.getElementById("dl-tl-scroll");
  if(sc){const nm=new Date().getHours()*60+new Date().getMinutes();const first=dlBlocks(todayStr())[0];
    const target=Math.max(DL_TL_START,Math.min(nm-60,first?first.s-30:nm-60));sc.scrollTop=(target-DL_TL_START)*DL_PXM;}
  document.querySelectorAll("#dl-tl .dl-block").forEach(el=>{
    el.addEventListener("pointerdown",e=>dlDragStart(e,el));
    el.addEventListener("keydown",e=>dlBlockKey(e,el));
  });
  if(dlFocus.running){clearInterval(dlFocus.timer);dlFocus.timer=setInterval(dlFocusTick,500);}
}
function dlBlockKey(e,el){
  const t=todayStr(),b=(DL.dl_blocks[t]||[]).find(x=>x.id===el.dataset.id);if(!b)return;
  if(e.key==="Enter"||e.key===" "){e.preventDefault();dlEditBlock(b.id);return;}
  if(e.key!=="ArrowUp"&&e.key!=="ArrowDown")return;
  e.preventDefault();const dir=e.key==="ArrowUp"?-15:15;
  if(e.shiftKey)b.d=Math.max(15,Math.min(1440-b.s,b.d+dir));else b.s=Math.max(0,Math.min(1440-b.d,b.s+dir));
  dlSave("dl_blocks");renderDash();
  const again=document.querySelector('#dl-tl .dl-block[data-id="'+b.id+'"]');if(again)again.focus();
}
function dlDragStart(e,el){
  if(e.button>0)return;
  const t=todayStr(),b=(DL.dl_blocks[t]||[]).find(x=>x.id===el.dataset.id);if(!b)return;
  const resize=e.target.classList.contains("dl-rs"),y0=e.clientY,o={s:b.s,d:b.d};let moved=false;
  const tilt=typeof dlTilt==="function"?dlTilt(el,e):null;
  el.setPointerCapture(e.pointerId);el.classList.add("dragging");
  const timeEl=el.querySelector(".dl-block-time");
  const move=ev=>{const dy=ev.clientY-y0;if(Math.abs(dy)>4)moved=true;if(!moved)return;if(tilt&&!resize)tilt.move(ev);
    const delta=Math.round(dy/DL_PXM/15)*15;
    if(resize)b.d=Math.max(15,Math.min(1440-b.s,o.d+delta));else b.s=Math.max(DL_TL_START,Math.min(1440-b.d,o.s+delta));
    el.style.top=((b.s-DL_TL_START)*DL_PXM)+"px";el.style.height=Math.max(22,b.d*DL_PXM)+"px";timeEl.textContent=dlHM(b.s)+"–"+dlHM(b.s+b.d);};
  const up=()=>{if(tilt)tilt.end();el.removeEventListener("pointermove",move);el.removeEventListener("pointerup",up);el.removeEventListener("pointercancel",up);el.classList.remove("dragging");
    if(moved){dlSave("dl_blocks");renderDash();}else dlEditBlock(b.id);};
  el.addEventListener("pointermove",move);el.addEventListener("pointerup",up);el.addEventListener("pointercancel",up);
}
setInterval(()=>{const c=document.getElementById("dl-clock");if(c&&currentPg==="dash"){const n=new Date();const s=dlHM(n.getHours()*60+n.getMinutes());if(c.textContent!==s)renderDash();}},30000);

// ═══════════════════ PLANS ═══════════════════
let dlFlipped=new Set(),dlReviewWeek=null;
function dlGoalPct(g){const ms=g.ms||[];return ms.length?ms.filter(m=>m.done).length/ms.length:0;}
function dlIntro(eyebrow,title,sub,action){return '<div class="mw-page-intro"><div><div class="mw-eyebrow">'+eyebrow+'</div><h1>'+title+'</h1>'+(sub?'<p>'+sub+'</p>':'')+'</div>'+(action||'')+'</div>';}
function dlMountain(goals){
  const W=640,H=300;
  // ridge from base (left) to summit (right-centre)
  const ridge=[[30,280],[140,220],[210,236],[330,140],[390,160],[500,40]];
  const lens=[];let L=0;for(let i=1;i<ridge.length;i++){const d=Math.hypot(ridge[i][0]-ridge[i-1][0],ridge[i][1]-ridge[i-1][1]);lens.push(d);L+=d;}
  const at=p=>{let d=p*L;for(let i=0;i<lens.length;i++){if(d<=lens[i]||i===lens.length-1){const f=Math.min(1,d/lens[i]);return [ridge[i][0]+(ridge[i+1][0]-ridge[i][0])*f,ridge[i][1]+(ridge[i+1][1]-ridge[i][1])*f];}d-=lens[i];}};
  let s='<svg class="dl-mtn" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="הר היעדים: '+goals.length+' יעדים">';
  s+='<defs><linearGradient id="dlm-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b434d"/><stop offset="1" stop-color="#262b31"/></linearGradient><linearGradient id="dlm-b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#323940"/><stop offset="1" stop-color="#23272c"/></linearGradient></defs>';
  s+='<path d="M380 300 L560 110 L640 200 L640 300Z" fill="url(#dlm-b)"/>';
  s+='<path d="M0 300 L30 280 L140 220 L210 236 L330 140 L390 160 L500 40 L620 300Z" fill="url(#dlm-g)"/>';
  s+='<path d="M470 72 L500 40 L530 105 L512 92 L498 106 L484 88Z" fill="#dfe7f1" opacity=".85"/>';
  s+='<path d="'+ridge.map((p,i)=>(i?'L':'M')+p[0]+' '+p[1]).join(' ')+'" fill="none" stroke="#8592a3" stroke-width="2" stroke-dasharray="3 6" opacity=".6"/>';
  s+='<text x="500" y="26" text-anchor="middle" class="dl-mtn-l">פסגה</text>';
  goals.forEach((g,i)=>{
    const p=dlGoalPct(g);let [x,y]=at(Math.min(.98,p));x+=(i%3-1)*10;const c=DL_COLORS[i%DL_COLORS.length];
    s+='<g class="dl-flag" tabindex="0" data-tip="'+esc(g.title)+' · '+Math.round(p*100)+'%" onclick="document.getElementById(\'goal-'+g.id+'\')?.scrollIntoView({behavior:\'smooth\',block:\'center\'})"><line x1="'+x+'" y1="'+y+'" x2="'+x+'" y2="'+(y-34)+'" stroke="#edf1f7" stroke-width="2"/><path d="M'+x+' '+(y-34)+' L'+(x+24)+' '+(y-27)+' L'+x+' '+(y-20)+'Z" fill="'+c+'"/><circle cx="'+x+'" cy="'+y+'" r="3.5" fill="#edf1f7"/><text x="'+(x+9)+'" y="'+(y-23.5)+'" text-anchor="middle" class="dl-flag-n">'+(i+1)+'</text></g>';
  });
  return s+'</svg>';
}
function dlRenderPlans(){
  const el=document.getElementById("pg-plans");if(!el)return;
  const G=DL.dl_goals;
  let h=dlIntro("GOALS · TRIPS · REVIEW","התכניות שלי","יעדים גדולים מטפסים במעלה ההר — כל אבן דרך מקרבת את הדגל לפסגה.");
  h+='<section class="card dl-mtn-card"><div class="dl-card-head"><h2>הר היעדים</h2><button class="dl-add dl-magnet" onclick="dlEditGoal()">+ יעד</button></div>'+dlMountain(G);
  if(!G.length)h+='<p class="dl-empty">עוד אין יעדים. הוסף יעד ופרק אותו לאבני דרך.</p>';
  else h+='<ol class="dl-legend">'+G.map((g,i)=>'<li><i style="background-color:'+DL_COLORS[i%DL_COLORS.length]+'"></i><span class="num">'+(i+1)+'</span>'+esc(g.title)+'<b class="num">'+Math.round(dlGoalPct(g)*100)+'%</b></li>').join("")+'</ol>';
  h+='</section>';
  if(G.length){h+='<div class="dl-grid2">';G.forEach((g,i)=>h+=dlGoalCard(g,i));h+='</div>';}

  // trips
  h+='<div class="dl-section-head"><h2>טיולים</h2><button class="dl-add dl-magnet" onclick="dlEditTrip()">+ טיול</button></div>';
  if(!DL.dl_trips.length)h+='<p class="dl-empty card">אין טיולים מתוכננים. הוסף גלויה ראשונה — הפוך אותה כדי לראות את רשימת האריזה.</p>';
  else{h+='<div class="dl-postcards">';DL.dl_trips.slice().sort((a,b)=>(a.from||"9").localeCompare(b.from||"9")).forEach(tr=>h+=dlPostcard(tr));h+='</div>';}

  h+=dlReviewHTML();
  el.innerHTML=h;
}
function dlGoalCard(g,i){
  const p=dlGoalPct(g),c=DL_COLORS[i%DL_COLORS.length];
  let h='<section class="card dl-goal" id="goal-'+g.id+'" style="--c:'+c+'"><div class="dl-card-head"><h3><span class="dl-flag-dot"></span>'+esc(g.title)+'</h3><button class="dl-icon" aria-label="ערוך יעד" onclick="dlEditGoal(\''+g.id+'\')">✎</button></div>';
  h+='<div class="dl-goal-meta"><span class="num">'+Math.round(p*100)+'%</span>'+(g.due?'<span>יעד: '+esc(dlFmtDate(g.due,{day:"numeric",month:"short",year:"numeric"}))+'</span>':'')+'</div><div class="dl-bar"><i style="width:'+p*100+'%;background-color:'+c+'"></i></div>';
  h+='<ul class="dl-ms">'+(g.ms||[]).map((m,k)=>'<li class="'+(m.done?'done':'')+'"><button class="dl-check" role="checkbox" aria-checked="'+!!m.done+'" aria-label="'+esc(m.t)+'" onclick="dlToggleMs(\''+g.id+'\','+k+')">'+(m.done?'✓':'')+'</button><span>'+esc(m.t)+'</span><button class="dl-del" aria-label="מחק אבן דרך" onclick="dlDelMs(\''+g.id+'\','+k+')">✕</button></li>').join("")+'</ul>';
  h+='<div class="dl-inline"><input class="inp" id="ms-'+g.id+'" placeholder="אבן דרך חדשה…" aria-label="אבן דרך חדשה" onkeydown="if(event.key===\'Enter\')dlAddMs(\''+g.id+'\')"/><button class="btn" onclick="dlAddMs(\''+g.id+'\')" aria-label="הוסף">+</button></div>';
  return h+'</section>';
}
const dlGoal=id=>DL.dl_goals.find(g=>g.id===id);
function dlToggleMs(id,k){const g=dlGoal(id);if(!g)return;const before=dlGoalPct(g);g.ms[k].done=!g.ms[k].done;dlSave("dl_goals");if(before<1&&dlGoalPct(g)===1){toast("🏔️ הגעת לפסגה! יעד הושלם");if(typeof launchConfetti==="function")launchConfetti();}dlRenderPlans();}
function dlAddMs(id){const g=dlGoal(id),v=dlVal("ms-"+id);if(!g||!v)return;(g.ms=g.ms||[]).push({t:v,done:false});dlSave("dl_goals");dlRenderPlans();setTimeout(()=>document.getElementById("ms-"+id)?.focus(),0);}
function dlDelMs(id,k){const g=dlGoal(id);if(!g)return;g.ms.splice(k,1);dlSave("dl_goals");dlRenderPlans();}
function dlEditGoal(id){
  const g=id?dlGoal(id):null;
  let h='<label class="dl-lbl">היעד<input id="dlg-t" class="inp" value="'+esc(g?g.title:"")+'" placeholder="למשל: לרוץ חצי מרתון"/></label><label class="dl-lbl">תאריך יעד (לא חובה)<input id="dlg-d" type="date" class="inp" value="'+esc(g?g.due||"":"")+'"/></label>';
  if(!g)h+='<label class="dl-lbl">אבני דרך — שורה לכל אחת<textarea id="dlg-ms" class="inp" rows="4" placeholder="להירשם למרוץ&#10;לרוץ 10 ק״מ&#10;לרוץ 16 ק״מ"></textarea></label>';
  h+='<div class="dl-actions">'+(g?'<button class="btn dl-danger dl-hold" data-hold="dlDelGoal" data-arg="'+id+'" data-tip="החזק כדי לאשר"><span>החזק · מחק יעד</span></button>':'')+'<button class="btn btn-p" onclick="dlWithProgress(this,()=>dlSaveGoal('+(g?'\''+id+'\'':'')+'))">שמור</button></div>';
  dlSheet(g?"עריכת יעד":"יעד חדש",h);
}
function dlSaveGoal(id){
  const title=dlVal("dlg-t");if(!title){toast("מה היעד?");return;}
  if(id){const g=dlGoal(id);g.title=title;g.due=dlVal("dlg-d");}
  else DL.dl_goals.push({id:dlId(),title,due:dlVal("dlg-d"),ms:dlVal("dlg-ms").split("\n").map(s=>s.trim()).filter(Boolean).map(t=>({t,done:false}))});
  return dlCommit("dl_goals",()=>{dlCloseSheet();dlRenderPlans();});
}
function dlDelGoal(id){DL.dl_goals=DL.dl_goals.filter(g=>g.id!==id);dlSave("dl_goals");dlCloseSheet();dlRenderPlans();}

function dlPostcard(tr){
  const t=todayStr(),days=tr.from?dlDaysBetween(t,tr.from):null,pack=tr.pack||[],packed=pack.filter(p=>p.done).length;
  const when=days===null?"":days>0?"בעוד "+days+" ימים":days===0?"היום!":(tr.to&&dlDaysBetween(t,tr.to)>=0)?"עכשיו בטיול":"היה כיף";
  const flipped=dlFlipped.has(tr.id),i=DL.dl_trips.indexOf(tr),c=DL_COLORS[(i+1)%DL_COLORS.length];
  let h='<div class="dl-postcard'+(flipped?' flipped':'')+'" style="--c:'+c+'"><div class="dl-pc-inner">';
  h+='<div class="dl-pc-face dl-pc-front" role="button" tabindex="'+(flipped?-1:0)+'" aria-label="גלויה: '+esc(tr.place)+'. הפוך לרשימת אריזה" onclick="dlFlip(\''+tr.id+'\')" onkeydown="if(event.key===\'Enter\')dlFlip(\''+tr.id+'\')">';
  h+='<div class="dl-pc-art"><span class="dl-pc-emoji">'+esc(tr.emoji||"✈️")+'</span><span class="dl-pc-greet">ד״ש מ־</span><b>'+esc(tr.place)+'</b></div>';
  h+='<div class="dl-pc-side"><div class="dl-stamp"><span>'+esc(tr.emoji||"✈️")+'</span></div><div class="dl-pc-lines"><span>'+(tr.from?esc(dlFmtDate(tr.from))+(tr.to?' – '+esc(dlFmtDate(tr.to)):''):'תאריכים פתוחים')+'</span><span>'+esc(when)+'</span><span>🧳 '+packed+'/'+pack.length+' ארוזים</span></div></div>';
  h+='<span class="dl-pc-hint">הפוך ↻</span></div>';
  h+='<div class="dl-pc-face dl-pc-back"><div class="dl-card-head"><h3>🧳 רשימת אריזה · '+esc(tr.place)+'</h3><span><button class="dl-icon" aria-label="ערוך טיול" onclick="dlEditTrip(\''+tr.id+'\')">✎</button><button class="dl-icon" aria-label="הפוך חזרה" onclick="dlFlip(\''+tr.id+'\')">↻</button></span></div>';
  h+='<div class="dl-bar"><i style="width:'+(pack.length?packed/pack.length*100:0)+'%;background:var(--c)"></i></div><ul class="dl-ms dl-pack">'+pack.map((p,k)=>'<li class="'+(p.done?'done':'')+'"><button class="dl-check" role="checkbox" aria-checked="'+!!p.done+'" aria-label="'+esc(p.t)+'" onclick="dlTogglePack(\''+tr.id+'\','+k+')">'+(p.done?'✓':'')+'</button><span>'+esc(p.t)+'</span><button class="dl-del" aria-label="מחק פריט" onclick="dlDelPack(\''+tr.id+'\','+k+')">✕</button></li>').join("")+'</ul>';
  h+='<div class="dl-inline"><input class="inp" id="pk-'+tr.id+'" placeholder="פריט לארוז…" aria-label="פריט לארוז" onkeydown="if(event.key===\'Enter\')dlAddPack(\''+tr.id+'\')"/><button class="btn" onclick="dlAddPack(\''+tr.id+'\')" aria-label="הוסף">+</button></div></div>';
  return h+'</div></div>';
}
const dlTrip=id=>DL.dl_trips.find(x=>x.id===id);
function dlFlip(id){if(dlFlipped.has(id))dlFlipped.delete(id);else dlFlipped.add(id);dlRenderPlans();}
function dlTogglePack(id,k){const tr=dlTrip(id);tr.pack[k].done=!tr.pack[k].done;dlSave("dl_trips");dlRenderPlans();}
function dlAddPack(id){const tr=dlTrip(id),v=dlVal("pk-"+id);if(!tr||!v)return;(tr.pack=tr.pack||[]).push({t:v,done:false});dlSave("dl_trips");dlRenderPlans();setTimeout(()=>document.getElementById("pk-"+id)?.focus(),0);}
function dlDelPack(id,k){const tr=dlTrip(id);tr.pack.splice(k,1);dlSave("dl_trips");dlRenderPlans();}
const DL_PACK_BASE=["דרכון / תעודה","מטען לטלפון","מברשת שיניים","בגדים להחלפה","תרופות","אוזניות"];
function dlEditTrip(id){
  const tr=id?dlTrip(id):null;
  let h='<div class="dl-row2"><label class="dl-lbl" style="flex:0 0 76px">סמל<input id="dlt-e" class="inp" value="'+esc(tr?tr.emoji||"":"✈️")+'" maxlength="4" style="text-align:center"/></label><label class="dl-lbl">יעד<input id="dlt-p" class="inp" value="'+esc(tr?tr.place:"")+'" placeholder="למשל: ליסבון"/></label></div>';
  h+='<div class="dl-row2"><label class="dl-lbl">יציאה<input id="dlt-f" type="date" class="inp" value="'+esc(tr?tr.from||"":"")+'"/></label><label class="dl-lbl">חזרה<input id="dlt-to" type="date" class="inp" value="'+esc(tr?tr.to||"":"")+'"/></label></div>';
  if(!tr)h+='<label class="dl-check-lbl"><input type="checkbox" id="dlt-base" checked/> להתחיל עם רשימת אריזה בסיסית</label>';
  h+='<div class="dl-actions">'+(tr?'<button class="btn dl-danger dl-hold" data-hold="dlDelTrip" data-arg="'+id+'" data-tip="החזק כדי לאשר"><span>החזק · מחק טיול</span></button>':'')+'<button class="btn btn-p" onclick="dlWithProgress(this,()=>dlSaveTrip('+(tr?'\''+id+'\'':'')+'))">שמור</button></div>';
  dlSheet(tr?"עריכת טיול":"טיול חדש",h);
}
function dlSaveTrip(id){
  const place=dlVal("dlt-p");if(!place){toast("לאן נוסעים?");return;}
  const v={place,emoji:dlVal("dlt-e")||"✈️",from:dlVal("dlt-f"),to:dlVal("dlt-to")};
  if(id)Object.assign(dlTrip(id),v);else DL.dl_trips.push(Object.assign({id:dlId(),pack:document.getElementById("dlt-base")?.checked?DL_PACK_BASE.map(t=>({t,done:false})):[]},v));
  return dlCommit("dl_trips",()=>{dlCloseSheet();dlRenderPlans();});
}
function dlDelTrip(id){DL.dl_trips=DL.dl_trips.filter(x=>x.id!==id);dlSave("dl_trips");dlCloseSheet();dlRenderPlans();}

function dlReviewHTML(){
  const wk=dlReviewWeek||weekKeyOf(todayStr()),days=[...Array(7)].map((_,i)=>addDaysStr(wk,i));
  const r=DL.dl_reviews[wk]||{};
  let tDone=0,tAll=0,habD=0,habAll=0,focus=0,steps=0,pages=0,moods=[];
  days.forEach(d=>{const ts=TASKS[d]||[];tAll+=ts.length;tDone+=ts.filter(x=>x.done).length;habAll+=HABITS_DEF.length;habD+=HABITS_DEF.filter(x=>(HABIT_LOG[d]||{})[x.id]).length;focus+=DL.dl_focus[d]||0;steps+=dlStepsFor(d).steps;pages+=dlPagesOn(d);const m=dlMoodFor(d);if(m)moods.push(m);});
  const avgMood=moods.length?moods.reduce((a,b)=>a+b,0)/moods.length:0;
  let h='<section class="card dl-review"><div class="dl-card-head"><h2>סיכום שבועי</h2><div class="dl-weeknav"><button onclick="dlReviewNav(-7)" aria-label="שבוע קודם">›</button><span>'+esc(dlFmtDate(days[0]))+' – '+esc(dlFmtDate(days[6]))+'</span><button onclick="dlReviewNav(7)" aria-label="שבוע הבא" '+(addDaysStr(wk,7)>todayStr()?'disabled':'')+'>‹</button></div></div>';
  h+='<div class="dl-kpis">';
  [["משימות",tDone+"/"+tAll],["הרגלים",habAll?Math.round(habD/habAll*100)+"%":"—"],["דקות מיקוד",focus],["צעדים",dlFmt(steps)],["עמודים",pages],["מצב רוח",avgMood?DL_MOODS[Math.round(avgMood)-1][0]:"—"]].forEach(([l,v])=>h+='<div><span>'+l+'</span><b class="num">'+v+'</b></div>');
  h+='</div>';
  [["wins","🏆 מה הלך טוב השבוע?"],["lessons","💡 מה למדתי?"],["next","🎯 שלושה דברים לשבוע הבא"]].forEach(([k,l])=>h+='<label class="dl-lbl">'+l+'<textarea class="inp" rows="2" onchange="dlSaveReview(\''+wk+'\',\''+k+'\',this.value)">'+esc(r[k]||"")+'</textarea></label>');
  h+='<div class="dl-lbl">איך היה השבוע?<div class="dl-seg dl-rating" role="radiogroup">'+[1,2,3,4,5].map(n=>'<button role="radio" aria-checked="'+(r.rating===n)+'" class="'+(r.rating===n?'on':'')+'" onclick="dlSaveReview(\''+wk+'\',\'rating\','+n+');dlRenderPlans()">'+"★".repeat(n)+'</button>').join("")+'</div></div>';
  return h+'</section>';
}
function dlReviewNav(d){dlReviewWeek=addDaysStr(dlReviewWeek||weekKeyOf(todayStr()),d);dlRenderPlans();}
function dlSaveReview(wk,k,v){const r=DL.dl_reviews[wk]=DL.dl_reviews[wk]||{};r[k]=typeof v==="string"?v.trim():v;dlSave("dl_reviews");if(typeof v==="string")toast("✓ נשמר");}

// ═══════════════════ HEALTH (steps & walks) ═══════════════════
function dlRenderHealth(){
  const el=document.getElementById("pg-health");if(!el)return;
  const t=todayStr(),P=DL.dl_prefs,st=dlStepsFor(t);
  let h=dlIntro("STEPS · WALKS","הליכה וצעדים","יומן הליכות ידני, משולב עם הצעדים מ־Garmin כשהם זמינים.");
  const pct=Math.min(1,st.steps/P.steps),C=2*Math.PI*54;
  h+='<div class="dl-health-top"><section class="card dl-steps-today"><div class="dl-ring"><svg viewBox="0 0 130 130" aria-hidden="true"><circle cx="65" cy="65" r="54" fill="none" stroke="#1f252d" stroke-width="10"/><circle cx="65" cy="65" r="54" fill="none" stroke="#00a888" stroke-width="10" stroke-linecap="round" stroke-dasharray="'+C.toFixed(1)+'" stroke-dashoffset="'+(C*(1-pct)).toFixed(1)+'" transform="rotate(-90 65 65)"/></svg><div><b class="num">'+dlFmt(st.steps)+'</b><span>מתוך '+dlFmt(P.steps)+'</span></div></div>';
  h+='<div class="dl-steps-side"><h2>היום</h2><p>'+(st.garmin?'כולל נתוני Garmin':'לפי היומן הידני')+'</p><label class="dl-lbl">יעד צעדים יומי<input type="number" class="inp" min="1000" step="500" value="'+P.steps+'" onchange="DL.dl_prefs.steps=Math.max(500,dlNum(this.value));dlSave(\'dl_prefs\');dlRenderHealth()"/></label></div></section>';
  h+='<section class="card dl-walk-form"><h2>רישום הליכה</h2><div class="dl-row2"><label class="dl-lbl">תאריך<input id="dlw-d" type="date" class="inp" value="'+t+'" max="'+t+'"/></label><label class="dl-lbl">צעדים<input id="dlw-s" type="number" min="0" class="inp" placeholder="6000"/></label></div><div class="dl-row2"><label class="dl-lbl">ק״מ<input id="dlw-k" type="number" min="0" step="0.1" class="inp" placeholder="4.2"/></label><label class="dl-lbl">דקות<input id="dlw-m" type="number" min="0" class="inp" placeholder="45"/></label></div><label class="dl-lbl">הערה<input id="dlw-n" class="inp" placeholder="הליכה עם הכלב, פארק…"/></label><button class="btn btn-p" style="width:100%" onclick="dlWithProgress(this,dlAddWalk)">שמור הליכה</button></section></div>';

  // 14-day steps bars
  const days=[...Array(14)].map((_,i)=>addDaysStr(t,i-13)),vals=days.map(d=>dlStepsFor(d).steps);
  const max=Math.max(P.steps*1.15,...vals,1),W=560,H=200,pl=8,pr=44,pt=12,pb=26,bw=(W-pl-pr)/14;
  let s='<svg class="dl-chart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="צעדים ב־14 הימים האחרונים">';
  [0,.5,1].forEach(f=>{const v=max*f,y=pt+(H-pt-pb)*(1-f);s+='<line x1="'+pl+'" x2="'+(W-pr)+'" y1="'+y+'" y2="'+y+'" class="dl-grid"/><text x="'+(W-pr+6)+'" y="'+(y+4)+'" class="dl-axis" text-anchor="start">'+(v>=1000?(v/1000).toFixed(v>=10000?0:1)+'k':Math.round(v))+'</text>';});
  const gy=pt+(H-pt-pb)*(1-P.steps/max);
  s+='<line x1="'+pl+'" x2="'+(W-pr)+'" y1="'+gy+'" y2="'+gy+'" class="dl-goal-line"/><text x="'+(pl+2)+'" y="'+(gy-5)+'" class="dl-axis dl-goal-txt" text-anchor="start">יעד</text>';
  vals.forEach((v,i)=>{
    // chart reads oldest → newest right-to-left to match RTL reading
    const x=W-pr-(i+1)*bw+3,bh=(H-pt-pb)*(v/max),y=H-pb-bh,w=bw-6;
    s+='<g class="dl-hit" tabindex="0" data-tip="'+esc(dlFmtDate(days[i],{weekday:"short",day:"numeric",month:"numeric"}))+': '+dlFmt(v)+' צעדים"><rect x="'+(x-2)+'" y="'+pt+'" width="'+(w+4)+'" height="'+(H-pt-pb)+'" fill="transparent"/>';
    if(v>0)s+='<path d="M'+x+' '+(H-pb)+' V'+(y+Math.min(4,bh))+' q0 -'+Math.min(4,bh)+' '+Math.min(4,bh)+' -'+Math.min(4,bh)+' H'+(x+w-Math.min(4,bh))+' q'+Math.min(4,bh)+' 0 '+Math.min(4,bh)+' '+Math.min(4,bh)+' V'+(H-pb)+'Z" fill="'+(v>=P.steps?dlTone("hit"):dlTone("miss"))+'"/>';
    s+='</g>';
    if(i%2===1||i===13)s+='<text x="'+(x+w/2)+'" y="'+(H-8)+'" class="dl-axis" text-anchor="middle">'+(i===13?'היום':Number(days[i].slice(8)))+'</text>';
  });
  s+='</svg>';
  const avg=vals.reduce((a,b)=>a+b,0)/14,hit=vals.filter(v=>v>=P.steps).length;
  h+='<section class="card"><div class="dl-card-head"><h2>14 ימים אחרונים</h2><span class="dl-count">ממוצע <b class="num">'+dlFmt(avg)+'</b> · '+hit+' ימים ביעד</span></div>'+s+'<p class="dl-legend-inline"><span><i style="background-color:'+dlTone("hit")+'"></i>הגיע ליעד</span><span><i style="background-color:'+dlTone("miss")+'"></i>מתחת ליעד</span><span><i class="dl-dash"></i>יעד יומי</span></p></section>';

  // weekly km
  const wk0=weekKeyOf(t),weeks=[...Array(8)].map((_,i)=>addDaysStr(wk0,(i-7)*7));
  const km=weeks.map(w=>DL.dl_walks.filter(x=>x.date>=w&&x.date<addDaysStr(w,7)).reduce((a,x)=>a+dlNum(x.km),0));
  const kmMax=Math.max(1,...km)*1.15,H2=160;
  let s2='<svg class="dl-chart" viewBox="0 0 '+W+' '+H2+'" role="img" aria-label="קילומטרים הליכה בשבוע, 8 שבועות">';
  [0,.5,1].forEach(f=>{const y=pt+(H2-pt-pb)*(1-f);s2+='<line x1="'+pl+'" x2="'+(W-pr)+'" y1="'+y+'" y2="'+y+'" class="dl-grid"/><text x="'+(W-pr+6)+'" y="'+(y+4)+'" class="dl-axis" text-anchor="start">'+(kmMax*f).toFixed(kmMax*f<10?1:0)+'</text>';});
  const px=i=>W-pr-(i+.5)*((W-pl-pr)/8),py=v=>pt+(H2-pt-pb)*(1-v/kmMax);
  s2+='<path d="'+km.map((v,i)=>(i?'L':'M')+px(i).toFixed(1)+' '+py(v).toFixed(1)).join(' ')+' L'+px(7).toFixed(1)+' '+(H2-pb)+' L'+px(0).toFixed(1)+' '+(H2-pb)+'Z" fill="'+dlTone("line")+'" opacity=".12"/>';
  s2+='<path d="'+km.map((v,i)=>(i?'L':'M')+px(i).toFixed(1)+' '+py(v).toFixed(1)).join(' ')+'" fill="none" stroke="'+dlTone("line")+'" stroke-width="2" stroke-linejoin="round"/>';
  km.forEach((v,i)=>{s2+='<g class="dl-hit" tabindex="0" data-tip="שבוע '+esc(dlFmtDate(weeks[i]))+': '+v.toFixed(1)+' ק״מ"><circle cx="'+px(i)+'" cy="'+py(v)+'" r="14" fill="transparent"/><circle cx="'+px(i)+'" cy="'+py(v)+'" r="4.5" fill="'+dlTone("line")+'" stroke="#292e34" stroke-width="2"/></g>';if(i%2===1)s2+='<text x="'+px(i)+'" y="'+(H2-8)+'" class="dl-axis" text-anchor="middle">'+esc(dlFmtDate(weeks[i],{day:"numeric",month:"numeric"}))+'</text>';});
  s2+='</svg>';
  h+='<section class="card"><div class="dl-card-head"><h2>ק״מ הליכה בשבוע</h2><span class="dl-count">השבוע <b class="num">'+km[7].toFixed(1)+'</b> ק״מ</span></div>'+s2+'</section>';

  // log
  const walks=DL.dl_walks.slice().sort((a,b)=>b.date.localeCompare(a.date)).slice(0,20);
  h+='<section class="card"><div class="dl-card-head"><h2>יומן הליכות</h2><span class="dl-count">'+DL.dl_walks.length+' רשומות</span></div>';
  if(!walks.length)h+='<p class="dl-empty">עוד לא נרשמו הליכות.</p>';
  else h+='<table class="dl-table"><thead><tr><th>תאריך</th><th>צעדים</th><th>ק״מ</th><th>דקות</th><th>הערה</th><th><span class="mw-sr">מחיקה</span></th></tr></thead><tbody>'+walks.map(w=>'<tr><td>'+esc(dlFmtDate(w.date,{weekday:"short",day:"numeric",month:"numeric"}))+'</td><td class="num">'+(w.steps?dlFmt(w.steps):'—')+'</td><td class="num">'+(w.km?dlNum(w.km).toFixed(1):'—')+'</td><td class="num">'+(w.min||'—')+'</td><td>'+esc(w.note||"")+'</td><td><button class="dl-del" aria-label="מחק הליכה" onclick="dlDelWalk(\''+w.id+'\')">✕</button></td></tr>').join("")+'</tbody></table>';
  h+='</section>';
  el.innerHTML=h;
}
function dlAddWalk(){
  const date=dlVal("dlw-d")||todayStr(),steps=Math.round(dlNum(dlVal("dlw-s"))),km=dlNum(dlVal("dlw-k")),min=Math.round(dlNum(dlVal("dlw-m")));
  if(!steps&&!km&&!min){toast("הזן צעדים, מרחק או זמן");return;}
  DL.dl_walks.push({id:dlId(),date,steps:steps||(km?Math.round(km*1300):0),km:km||(steps?+(steps/1300).toFixed(2):0),min,note:dlVal("dlw-n")});
  return dlCommit("dl_walks",()=>{toast("👟 ההליכה נשמרה");dlRenderHealth();});
}
function dlDelWalk(id){DL.dl_walks=DL.dl_walks.filter(w=>w.id!==id);dlSave("dl_walks");dlRenderHealth();}

// ═══════════════════ MONEY ═══════════════════
const DL_CATS=[["food","מזון וסופר","🛒"],["home","בית וחשבונות","🏠"],["transport","תחבורה","🚗"],["fun","בילויים","🎉"],["health","בריאות","💊"],["shopping","קניות","🛍️"],["other","אחר","📦"]];
let dlMonth=null;
function dlRenderMoney(){
  const el=document.getElementById("pg-money");if(!el)return;
  const M=DL.dl_money,month=dlMonth||todayStr().slice(0,7);
  const exp=M.exp.filter(x=>(x.date||"").slice(0,7)===month);
  const byCat=DL_CATS.map(([id])=>exp.filter(x=>x.cat===id).reduce((a,x)=>a+dlNum(x.amt),0));
  const total=byCat.reduce((a,b)=>a+b,0);
  const mLabel=new Date(month+"-15T12:00:00").toLocaleDateString("he-IL",{month:"long",year:"numeric"});
  let h=dlIntro("SPENDING · SAVING","הכסף שלי","לאן הכסף הולך החודש, וכמה קרוב הצנצנת להתמלא.");
  h+='<div class="dl-money-top"><section class="card dl-donut-card"><div class="dl-card-head"><h2>הוצאות לפי קטגוריה</h2><div class="dl-weeknav"><button onclick="dlMonthNav(-1)" aria-label="חודש קודם">›</button><span>'+esc(mLabel)+'</span><button onclick="dlMonthNav(1)" aria-label="חודש הבא" '+(month>=todayStr().slice(0,7)?'disabled':'')+'>‹</button></div></div>';
  // donut
  const R=80,r=54,cx=100,cy=100;let a0=-Math.PI/2,s='<svg class="dl-donut" viewBox="0 0 200 200" role="img" aria-label="הוצאות '+esc(mLabel)+': ₪'+dlFmt(total)+'">';
  if(!total)s+='<circle cx="100" cy="100" r="'+((R+r)/2)+'" fill="none" stroke="#1f252d" stroke-width="'+(R-r)+'"/>';
  const gap=byCat.filter(v=>v>0).length>1?0.03:0;
  byCat.forEach((v,i)=>{if(!v)return;const a=v/total*2*Math.PI,s0=a0+gap/2,s1=a0+a-gap/2;a0+=a;if(s1<=s0)return;const big=(s1-s0)>Math.PI?1:0;
    const P=(rad,ang)=>(cx+rad*Math.cos(ang)).toFixed(2)+' '+(cy+rad*Math.sin(ang)).toFixed(2);
    const d=(s1-s0)>=2*Math.PI-0.001?'M'+P(R,0)+' A'+R+' '+R+' 0 1 1 '+P(R,Math.PI)+' A'+R+' '+R+' 0 1 1 '+P(R,0)+' M'+P(r,0)+' A'+r+' '+r+' 0 1 0 '+P(r,Math.PI)+' A'+r+' '+r+' 0 1 0 '+P(r,0)+'Z':'M'+P(R,s0)+' A'+R+' '+R+' 0 '+big+' 1 '+P(R,s1)+' L'+P(r,s1)+' A'+r+' '+r+' 0 '+big+' 0 '+P(r,s0)+'Z';
    s+='<path class="dl-hit" tabindex="0" d="'+d+'" fill="'+DL_COLORS[i]+'" fill-rule="evenodd" data-tip="'+esc(DL_CATS[i][1])+': ₪'+dlFmt(v)+' ('+Math.round(v/total*100)+'%)"/>';});
  s+='</svg>';
  h+='<div class="dl-donut-wrap"><div class="dl-donut-box">'+s+'<div class="dl-donut-c"><span>סה״כ</span><b class="num">₪'+dlFmt(total)+'</b>'+(M.budget?'<small>מתוך ₪'+dlFmt(M.budget)+'</small>':'')+'</div></div>';
  h+='<table class="dl-cat-table"><caption class="mw-sr">הוצאות לפי קטגוריה</caption><tbody>'+DL_CATS.map(([id,l,e],i)=>'<tr class="'+(byCat[i]?'':'zero')+'"><td><i style="background-color:'+DL_COLORS[i]+'"></i>'+e+' '+esc(l)+'</td><td class="num">₪'+dlFmt(byCat[i])+'</td><td class="num">'+(total?Math.round(byCat[i]/total*100):0)+'%</td></tr>').join("")+'</tbody></table></div>';
  if(M.budget){const bp=total/M.budget;h+='<div class="dl-budget"><div><span>תקציב חודשי</span><span class="num">'+Math.round(bp*100)+'%'+(bp>1?' · חריגה של ₪'+dlFmt(total-M.budget):' · נותרו ₪'+dlFmt(M.budget-total))+'</span></div><div class="dl-bar"><i style="width:'+Math.min(100,bp*100)+'%;background-color:'+(bp>1?"#e76624":dlTone("line"))+'"></i></div></div>';}
  h+='<label class="dl-lbl dl-budget-in">תקציב חודשי (₪)<input type="number" min="0" step="100" class="inp" value="'+(M.budget||"")+'" onchange="DL.dl_money.budget=Math.max(0,dlNum(this.value));dlSave(\'dl_money\');dlRenderMoney()"/></label>';
  h+='</section>';

  // jar
  const J=M.jar,jp=J.goal>0?Math.min(1,J.saved/J.goal):0,jy=40+150*(1-jp);
  h+='<section class="card dl-jar-card"><div class="dl-card-head"><h2>צנצנת חיסכון</h2><button class="dl-icon" aria-label="ערוך צנצנת" onclick="dlEditJar()">✎</button></div>';
  h+='<div class="dl-jar-wrap"><svg class="dl-jar" viewBox="0 0 160 210" role="img" aria-label="'+esc(J.name)+': ₪'+dlFmt(J.saved)+' מתוך ₪'+dlFmt(J.goal)+'"><defs><clipPath id="dl-jar-clip"><path d="M30 40 Q22 44 22 60 V180 Q22 196 40 196 H120 Q138 196 138 180 V60 Q138 44 130 40Z"/></clipPath></defs>';
  h+='<rect x="40" y="14" width="80" height="20" rx="6" fill="#4a525c"/><rect x="36" y="30" width="88" height="10" rx="4" fill="#3a4049"/>';
  h+='<path d="M30 40 Q22 44 22 60 V180 Q22 196 40 196 H120 Q138 196 138 180 V60 Q138 44 130 40Z" fill="#20252b"/>';
  h+='<g clip-path="url(#dl-jar-clip)"><g class="dl-wave" style="transform:translateY('+jy+'px)"><path d="M-160 0 Q-140 -8 -120 0 T-80 0 T-40 0 T0 0 T40 0 T80 0 T120 0 T160 0 T200 0 T240 0 T280 0 T320 0 V220 H-160Z" fill="#d28e05" opacity=".9"/></g>';
  for(let i=0;i<Math.round(jp*9);i++)h+='<circle cx="'+(40+(i*37)%80)+'" cy="'+(188-Math.floor(i/3)*14)+'" r="7" fill="#edc167" stroke="#a87005" stroke-width="1.5"/>';
  h+='</g><path d="M30 40 Q22 44 22 60 V180 Q22 196 40 196 H120 Q138 196 138 180 V60 Q138 44 130 40Z" fill="none" stroke="#8592a3" stroke-width="2.5"/><path d="M34 70 V170" stroke="#fff" stroke-opacity=".12" stroke-width="6" stroke-linecap="round"/>';
  h+='<text x="80" y="'+Math.min(185,Math.max(70,jy+28))+'" text-anchor="middle" class="dl-jar-pct">'+Math.round(jp*100)+'%</text></svg>';
  h+='<div class="dl-jar-info"><b>'+esc(J.name)+'</b><div class="num dl-jar-amt">₪'+dlFmt(J.saved)+'</div><span>מתוך ₪'+dlFmt(J.goal)+(J.goal>J.saved?' · חסרים ₪'+dlFmt(J.goal-J.saved):' · 🎉 הושג!')+'</span>';
  h+='<div class="dl-inline"><input id="dlj-a" type="number" min="0" class="inp" placeholder="סכום" aria-label="סכום להפקדה או משיכה"/><button class="btn btn-p" onclick="dlJar(1)">הפקד</button><button class="btn" onclick="dlJar(-1)">משוך</button></div></div></div></section></div>';

  // add expense + list
  h+='<section class="card"><h2>הוצאה חדשה</h2><div class="dl-exp-form"><label class="dl-lbl">סכום (₪)<input id="dle-a" type="number" min="0" step="0.5" class="inp" placeholder="120"/></label><label class="dl-lbl">קטגוריה<select id="dle-c" class="inp">'+DL_CATS.map(([id,l,e])=>'<option value="'+id+'">'+e+' '+esc(l)+'</option>').join("")+'</select></label><label class="dl-lbl">תאריך<input id="dle-d" type="date" class="inp" value="'+todayStr()+'"/></label><label class="dl-lbl">תיאור<input id="dle-n" class="inp" placeholder="קניות שבועיות" onkeydown="if(event.key===\'Enter\')dlAddExp()"/></label><button class="btn btn-p" onclick="dlWithProgress(this,dlAddExp)">הוסף</button></div></section>';
  const list=exp.slice().sort((a,b)=>b.date.localeCompare(a.date));
  h+='<section class="card"><div class="dl-card-head"><h2>הוצאות '+esc(mLabel)+'</h2><span class="dl-count">'+list.length+'</span></div>';
  if(!list.length)h+='<p class="dl-empty">אין הוצאות בחודש הזה.</p>';
  else h+='<ul class="dl-exp-list">'+list.map(x=>{const i=Math.max(0,DL_CATS.findIndex(c=>c[0]===x.cat));return '<li style="--c:'+DL_COLORS[i]+'"><span class="dl-exp-e">'+DL_CATS[i][2]+'</span><div><b>'+esc(x.note||DL_CATS[i][1])+'</b><small>'+esc(DL_CATS[i][1])+' · '+esc(dlFmtDate(x.date,{weekday:"short",day:"numeric",month:"numeric"}))+'</small></div><span class="num">₪'+dlFmt(x.amt)+'</span><button class="dl-del" aria-label="מחק הוצאה" onclick="dlDelExp(\''+x.id+'\')">✕</button></li>';}).join("")+'</ul>';
  h+='</section>';
  el.innerHTML=h;
}
function dlMonthNav(d){const [y,m]=(dlMonth||todayStr().slice(0,7)).split("-").map(Number);const n=new Date(y,m-1+d,1);dlMonth=n.getFullYear()+"-"+String(n.getMonth()+1).padStart(2,"0");dlRenderMoney();}
function dlAddExp(){const amt=dlNum(dlVal("dle-a"));if(amt<=0){toast("הזן סכום");return;}DL.dl_money.exp.push({id:dlId(),amt,cat:dlVal("dle-c")||"other",date:dlVal("dle-d")||todayStr(),note:dlVal("dle-n")});return dlCommit("dl_money",()=>{toast("✓ ההוצאה נרשמה");dlRenderMoney();});}
function dlDelExp(id){DL.dl_money.exp=DL.dl_money.exp.filter(x=>x.id!==id);dlSave("dl_money");dlRenderMoney();}
function dlJar(sign){const a=dlNum(dlVal("dlj-a"));if(a<=0){toast("הזן סכום");return;}const J=DL.dl_money.jar,before=J.saved;J.saved=Math.max(0,J.saved+sign*a);dlSave("dl_money");if(before<J.goal&&J.saved>=J.goal&&typeof launchConfetti==="function")launchConfetti();toast(sign>0?"🫙 הופקד לצנצנת":"נמשך מהצנצנת");dlRenderMoney();}
function dlEditJar(){const J=DL.dl_money.jar;dlSheet("צנצנת חיסכון",'<label class="dl-lbl">למה חוסכים?<input id="dlj-n" class="inp" value="'+esc(J.name)+'"/></label><div class="dl-row2"><label class="dl-lbl">יעד (₪)<input id="dlj-g" type="number" min="1" class="inp" value="'+J.goal+'"/></label><label class="dl-lbl">נחסך עד כה (₪)<input id="dlj-s" type="number" min="0" class="inp" value="'+J.saved+'"/></label></div><div class="dl-actions"><button class="btn btn-p" onclick="dlWithProgress(this,()=>dlSaveJar())">שמור</button></div>');}
function dlSaveJar(){const J=DL.dl_money.jar;J.name=dlVal("dlj-n")||J.name;J.goal=Math.max(1,dlNum(dlVal("dlj-g")));J.saved=Math.max(0,dlNum(dlVal("dlj-s")));return dlCommit("dl_money",()=>{dlCloseSheet();dlRenderMoney();});}

// ═══════════════════ FAMILY ═══════════════════
function dlNextBirthday(bday){
  if(!bday)return null;const t=todayStr(),y=+t.slice(0,4);let next=y+bday.slice(4);if(next<t)next=(y+1)+bday.slice(4);
  return {date:next,days:dlDaysBetween(t,next),age:+next.slice(0,4)-+bday.slice(0,4)};
}
function dlRenderFamily(){
  const el=document.getElementById("pg-family");if(!el)return;
  const F=DL.dl_family;
  let h=dlIntro("PEOPLE · TOGETHER","המשפחה שלי","האנשים הקרובים, ימי הולדת שמתקרבים ורשימה משותפת.");
  const up=F.members.map(m=>({m,n:dlNextBirthday(m.bday)})).filter(x=>x.n).sort((a,b)=>a.n.days-b.n.days);
  if(up.length&&up[0].n.days<=30){const x=up[0];h+='<section class="card dl-bday-banner"><span>🎂</span><div><b>'+(x.n.days===0?'היום יום ההולדת של '+esc(x.m.name)+'!':'עוד '+x.n.days+' ימים — יום ההולדת של '+esc(x.m.name))+'</b><small>גיל '+x.n.age+' · '+esc(dlFmtDate(x.n.date,{weekday:"long",day:"numeric",month:"long"}))+'</small></div></section>';}
  h+='<div class="dl-section-head"><h2>בני המשפחה</h2><button class="dl-add dl-magnet" onclick="dlEditMember()">+ הוסף</button></div>';
  if(!F.members.length)h+='<p class="dl-empty card">הוסף את בני המשפחה כדי לעקוב אחרי ימי הולדת ומשימות משותפות.</p>';
  else h+='<div class="dl-members">'+F.members.map((m,i)=>{const n=dlNextBirthday(m.bday);return '<button class="dl-member" style="--c:'+DL_COLORS[i%DL_COLORS.length]+'" onclick="dlEditMember(\''+m.id+'\')"><span class="dl-avatar">'+esc(m.emoji||"🙂")+'</span><b>'+esc(m.name)+'</b><small>'+esc(m.role||"")+'</small>'+(n?'<small class="num">🎂 '+(n.days===0?'היום':'בעוד '+n.days+' ימים')+'</small>':'')+'</button>';}).join("")+'</div>';
  // shared list
  const L=F.list;
  h+='<section class="card"><div class="dl-card-head"><h2>רשימה משפחתית</h2><span class="dl-count num">'+L.filter(x=>x.done).length+'/'+L.length+'</span></div><ul class="dl-ms">'+L.map((x,k)=>'<li class="'+(x.done?'done':'')+'"><button class="dl-check" role="checkbox" aria-checked="'+!!x.done+'" aria-label="'+esc(x.t)+'" onclick="dlFamToggle('+k+')">'+(x.done?'✓':'')+'</button><span>'+esc(x.t)+'</span>'+(x.who?'<em class="dl-who">'+esc(x.who)+'</em>':'')+'<button class="dl-del" aria-label="מחק" onclick="dlFamDel('+k+')">✕</button></li>').join("")+'</ul>';
  h+='<div class="dl-inline"><input id="dlf-t" class="inp" placeholder="לקנות מתנה, לקבוע ארוחת שישי…" aria-label="פריט חדש" onkeydown="if(event.key===\'Enter\')dlFamAdd()"/>'+(F.members.length?'<select id="dlf-w" class="inp" aria-label="אחראי" style="max-width:130px"><option value="">כולם</option>'+F.members.map(m=>'<option>'+esc(m.name)+'</option>').join("")+'</select>':'')+'<button class="btn btn-p" onclick="dlFamAdd()" aria-label="הוסף">+</button></div></section>';
  if(up.length){h+='<section class="card"><h2>ימי הולדת קרובים</h2><ul class="dl-bdays">'+up.map(x=>'<li><span>'+esc(x.m.emoji||"🙂")+'</span><b>'+esc(x.m.name)+'</b><span>'+esc(dlFmtDate(x.n.date,{day:"numeric",month:"long"}))+'</span><span class="num">'+(x.n.days===0?'היום':x.n.days+' ימים')+'</span></li>').join("")+'</ul></section>';}
  el.innerHTML=h;
}
function dlFamToggle(k){const x=DL.dl_family.list[k];x.done=!x.done;dlSave("dl_family");dlRenderFamily();}
function dlFamDel(k){DL.dl_family.list.splice(k,1);dlSave("dl_family");dlRenderFamily();}
function dlFamAdd(){const t=dlVal("dlf-t");if(!t)return;DL.dl_family.list.push({t,who:dlVal("dlf-w"),done:false});dlSave("dl_family");dlRenderFamily();setTimeout(()=>document.getElementById("dlf-t")?.focus(),0);}
function dlEditMember(id){
  const m=id?DL.dl_family.members.find(x=>x.id===id):null;
  dlSheet(m?"עריכת בן משפחה":"בן משפחה חדש",'<div class="dl-row2"><label class="dl-lbl" style="flex:0 0 76px">סמל<input id="dlm-e" class="inp" maxlength="4" style="text-align:center" value="'+esc(m?m.emoji||"":"🙂")+'"/></label><label class="dl-lbl">שם<input id="dlm-n" class="inp" value="'+esc(m?m.name:"")+'"/></label></div><div class="dl-row2"><label class="dl-lbl">קרבה<input id="dlm-r" class="inp" placeholder="אמא, בן, בת זוג…" value="'+esc(m?m.role||"":"")+'"/></label><label class="dl-lbl">תאריך לידה<input id="dlm-b" type="date" class="inp" value="'+esc(m?m.bday||"":"")+'"/></label></div><div class="dl-actions">'+(m?'<button class="btn dl-danger dl-hold" data-hold="dlDelMember" data-arg="'+id+'" data-tip="החזק כדי לאשר"><span>החזק · הסר</span></button>':'')+'<button class="btn btn-p" onclick="dlWithProgress(this,()=>dlSaveMember('+(m?'\''+id+'\'':'')+'))">שמור</button></div>');
}
function dlSaveMember(id){const name=dlVal("dlm-n");if(!name){toast("מה השם?");return;}const v={name,emoji:dlVal("dlm-e")||"🙂",role:dlVal("dlm-r"),bday:dlVal("dlm-b")};if(id)Object.assign(DL.dl_family.members.find(x=>x.id===id),v);else DL.dl_family.members.push(Object.assign({id:dlId()},v));return dlCommit("dl_family",()=>{dlCloseSheet();dlRenderFamily();});}
function dlDelMember(id){DL.dl_family.members=DL.dl_family.members.filter(x=>x.id!==id);dlSave("dl_family");dlCloseSheet();dlRenderFamily();}

// ═══════════════════ LIBRARY ═══════════════════
function dlBookColor(b){let h=0;for(const c of b.title||"")h=(h*31+c.charCodeAt(0))>>>0;return DL_COLORS[h%DL_COLORS.length];}
function dlCover(b,cls){return '<div class="dl-cover '+(cls||'')+'" style="--c:'+dlBookColor(b)+'" aria-hidden="true"><b>'+esc(b.title)+'</b><small>'+esc(b.author||"")+'</small></div>';}
function dlRenderLibrary(){
  const el=document.getElementById("pg-library");if(!el)return;
  const B=DL.dl_books,t=todayStr(),reading=B.filter(b=>b.status==="reading"),want=B.filter(b=>b.status==="want"),done=B.filter(b=>b.status==="done");
  const last7=[...Array(7)].map((_,i)=>dlPagesOn(addDaysStr(t,-i))),avg=last7.reduce((a,b)=>a+b,0)/7;
  let streak=0;for(let i=0;i<365;i++){if(dlPagesOn(addDaysStr(t,-i))>0)streak++;else if(i>0)break;}
  let h=dlIntro("READING NOW","הספרייה שלי",'קראת <b class="num">'+dlPagesOn(t)+'</b> עמודים היום · ממוצע '+avg.toFixed(0)+' ליום · רצף '+streak+' ימים',' <button class="btn btn-p dl-magnet" style="white-space:nowrap;padding:10px 18px" onclick="dlEditBook()">+ ספר</button>');
  if(!reading.length)h+='<section class="card dl-empty">אין ספר בקריאה כרגע. הוסף ספר או בחר מהמדף "רוצה לקרוא".</section>';
  reading.forEach(b=>{
    const p=b.pages?Math.min(1,b.cur/b.pages):0,left=Math.max(0,(b.pages||0)-b.cur),today=dlNum((b.log||{})[t]);
    const eta=avg>0&&left>0?addDaysStr(t,Math.ceil(left/avg)):null;
    h+='<section class="card dl-reading"><div class="dl-reading-cover">'+dlCover(b,"lg")+'</div><div class="dl-reading-body"><div class="mw-eyebrow">קורא עכשיו</div><h2>'+esc(b.title)+'</h2><p>'+esc(b.author||"")+'</p>';
    h+='<div class="dl-pages"><b class="num">'+b.cur+'</b><span>/ '+(b.pages||"?")+' עמודים</span><em class="num">'+Math.round(p*100)+'%</em></div>';
    h+='<div class="dl-bar dl-bar-lg" role="progressbar" aria-label="התקדמות בספר" aria-valuenow="'+Math.round(p*100)+'" aria-valuemin="0" aria-valuemax="100"><i style="width:'+p*100+'%;background-color:'+dlBookColor(b)+'"></i></div>';
    h+='<div class="dl-reading-meta"><span>היום: <b class="num">'+today+'</b> עמ׳</span><span>נותרו <b class="num">'+left+'</b></span>'+(eta?'<span>סיום משוער: '+esc(dlFmtDate(eta))+'</span>':'')+'</div>';
    h+='<div class="dl-inline dl-page-ctl">'+[5,10,25].map(n=>'<button class="btn" onclick="dlRead(\''+b.id+'\','+n+')">+'+n+'</button>').join("")+'<input id="pg-in-'+b.id+'" type="number" min="0" class="inp" placeholder="עמוד…" aria-label="הגעתי לעמוד" onkeydown="if(event.key===\'Enter\')dlSetPage(\''+b.id+'\')"/><button class="btn btn-p" onclick="dlSetPage(\''+b.id+'\')">עדכן</button></div>';
    h+='<div class="dl-book-actions"><button onclick="dlBookStatus(\''+b.id+'\',\'done\')">✓ סיימתי</button><button onclick="dlEditBook(\''+b.id+'\')">✎ עריכה</button></div></div></section>';
  });
  const shelf=(title,list,empty,act)=>'<section class="card"><div class="dl-card-head"><h2>'+title+'</h2><span class="dl-count">'+list.length+'</span></div>'+(list.length?'<div class="dl-shelf">'+list.map(b=>'<div class="dl-shelf-item">'+dlCover(b)+'<div class="dl-shelf-acts">'+act(b)+'</div></div>').join("")+'</div>':'<p class="dl-empty">'+empty+'</p>')+'</section>';
  h+=shelf("רוצה לקרוא",want,"המדף ריק.",b=>'<button onclick="dlBookStatus(\''+b.id+'\',\'reading\')">התחל</button><button onclick="dlEditBook(\''+b.id+'\')" aria-label="עריכה">✎</button>');
  h+=shelf("סיימתי",done.slice().reverse(),"עוד לא סיימת ספרים כאן.",b=>'<span class="dl-done-d">'+(b.finished?esc(dlFmtDate(b.finished)):'')+'</span><button onclick="dlEditBook(\''+b.id+'\')" aria-label="עריכה">✎</button>');
  h+='<section class="card"><label class="dl-lbl">יעד עמודים יומי<input type="number" min="1" class="inp" value="'+DL.dl_prefs.read+'" onchange="DL.dl_prefs.read=Math.max(1,dlNum(this.value));dlSave(\'dl_prefs\');dlRenderLibrary()"/></label></section>';
  el.innerHTML=h;
}
const dlBook=id=>DL.dl_books.find(b=>b.id===id);
function dlLogPages(b,delta){const t=todayStr();b.log=b.log||{};b.log[t]=Math.max(0,dlNum(b.log[t])+delta);}
function dlRead(id,n){const b=dlBook(id);const max=b.pages||Infinity;const nc=Math.min(max,b.cur+n);dlLogPages(b,nc-b.cur);b.cur=nc;if(b.pages&&b.cur>=b.pages){b.status="done";b.finished=todayStr();toast("📚 סיימת את "+b.title+"!");if(typeof launchConfetti==="function")launchConfetti();}dlSave("dl_books");dlRenderLibrary();}
function dlSetPage(id){const b=dlBook(id),raw=dlVal("pg-in-"+id);if(raw==="")return;const v=Math.round(dlNum(raw));dlRead(id,v-b.cur);}
function dlBookStatus(id,st){const b=dlBook(id);b.status=st;if(st==="done"){b.finished=todayStr();if(b.pages&&b.cur<b.pages){dlLogPages(b,0);b.cur=b.pages;}}dlSave("dl_books");dlRenderLibrary();}
function dlEditBook(id){
  const b=id?dlBook(id):null;
  dlSheet(b?"עריכת ספר":"ספר חדש",'<label class="dl-lbl">שם הספר<input id="dlk-t" class="inp" value="'+esc(b?b.title:"")+'"/></label><label class="dl-lbl">סופר/ת<input id="dlk-a" class="inp" value="'+esc(b?b.author||"":"")+'"/></label><div class="dl-row2"><label class="dl-lbl">מספר עמודים<input id="dlk-p" type="number" min="1" class="inp" value="'+(b?b.pages||"":"")+'"/></label><label class="dl-lbl">עמוד נוכחי<input id="dlk-c" type="number" min="0" class="inp" value="'+(b?b.cur:0)+'"/></label></div><label class="dl-lbl">מדף<select id="dlk-s" class="inp">'+[["reading","קורא עכשיו"],["want","רוצה לקרוא"],["done","סיימתי"]].map(([v,l])=>'<option value="'+v+'" '+((b?b.status:"reading")===v?'selected':'')+'>'+l+'</option>').join("")+'</select></label><div class="dl-actions">'+(b?'<button class="btn dl-danger dl-hold" data-hold="dlDelBook" data-arg="'+id+'" data-tip="החזק כדי לאשר"><span>החזק · מחק</span></button>':'')+'<button class="btn btn-p" onclick="dlWithProgress(this,()=>dlSaveBook('+(b?'\''+id+'\'':'')+'))">שמור</button></div>');
}
function dlSaveBook(id){const title=dlVal("dlk-t");if(!title){toast("מה שם הספר?");return;}const v={title,author:dlVal("dlk-a"),pages:Math.round(dlNum(dlVal("dlk-p"))),cur:Math.round(dlNum(dlVal("dlk-c"))),status:dlVal("dlk-s")||"reading"};if(v.pages)v.cur=Math.min(v.cur,v.pages);
  if(id){const b=dlBook(id);if(v.status==="done"&&b.status!=="done")v.finished=todayStr();Object.assign(b,v);}else DL.dl_books.push(Object.assign({id:dlId(),log:{},finished:v.status==="done"?todayStr():""},v));return dlCommit("dl_books",()=>{dlCloseSheet();dlRenderLibrary();});}
function dlDelBook(id){DL.dl_books=DL.dl_books.filter(b=>b.id!==id);dlSave("dl_books");dlCloseSheet();dlRenderLibrary();}

// ═══════════════════ JOURNAL ═══════════════════
const DL_MOODS=[["😞","קשה"],["😕","לא משהו"],["😐","בסדר"],["🙂","טוב"],["😄","מצוין"]];
/* Diverging scale: warm (hard) → neutral → cool (great). */
const DL_MOOD_DARK=["#e76624","#b4714e","#6b7178","#3a97a3","#10bed4"];
const DL_MOOD_LIGHT=["#d9581c","#eba57f","#b9c0c8","#6cc3ce","#0a97ab"];
const DL_MOOD_COLORS=DL_MOOD_DARK.slice();
const DL_TAGS=["אסיר תודה","רגוע","אנרגטי","עייף","לחוץ","שמח","משפחה","עבודה","ספורט","טבע"];
let dlJ={mood:0,tags:[],filter:"",year:null};
function dlMoodFor(date){
  const es=DL.dl_journal.filter(e=>e.date===date&&e.mood);
  if(es.length)return es.reduce((a,e)=>a+e.mood,0)/es.length;
  const old=(typeof JOURNALS!=="undefined"&&JOURNALS[date]||{}).mood;
  return old?Math.ceil(old/2):0;
}
function dlRenderJournal(){
  const el=document.getElementById("pg-journal");if(!el)return;
  const t=todayStr();
  let h=dlIntro("MOOD · WORDS","היומן האישי","כמה שורות ביום, תגית למצב הרוח — והשנה שלך נצבעת פיקסל אחרי פיקסל.");
  h+='<section class="card dl-composer"><h2>מה עובר עליך?</h2><div class="dl-moods" role="radiogroup" aria-label="מצב רוח">'+DL_MOODS.map(([e,l],i)=>'<button role="radio" aria-checked="'+(dlJ.mood===i+1)+'" class="'+(dlJ.mood===i+1?'on':'')+'" style="--c:'+DL_MOOD_COLORS[i]+'" onclick="dlJ.mood='+(i+1)+';dlKeepDraft();dlRenderJournal()"><span>'+e+'</span><small>'+l+'</small></button>').join("")+'</div>';
  h+='<textarea id="dlj-text" class="inp" rows="4" placeholder="היום הרגשתי…" oninput="dlJ.draft=this.value">'+esc(dlJ.draft||"")+'</textarea>';
  const allTags=[...new Set(DL_TAGS.concat(...DL.dl_journal.map(e=>e.tags||[])))];
  h+='<div class="dl-tags" role="group" aria-label="תגיות">'+allTags.map(tg=>'<button aria-pressed="'+dlJ.tags.includes(tg)+'" class="dl-tag'+(dlJ.tags.includes(tg)?' on':'')+'" data-t="'+esc(tg)+'" onclick="dlToggleTag(this.dataset.t)">#'+esc(tg)+'</button>').join("")+'<input id="dlj-newtag" class="inp dl-tag-in" placeholder="+ תגית" aria-label="תגית חדשה" onkeydown="if(event.key===\'Enter\'){dlKeepDraft();dlToggleTag(this.value.trim().replace(/^#/,\'\'))}"/></div>';
  h+='<button class="btn btn-p" style="width:100%" onclick="dlWithProgress(this,dlSaveEntry)">שמור רשומה</button></section>';

  // year in pixels
  const year=dlJ.year||+t.slice(0,4);
  let px='<div class="dl-pixels" role="grid" aria-label="שנה בפיקסלים '+year+'"><div class="dl-px-row dl-px-head" role="row"><span></span>'+[...Array(31)].map((_,d)=>'<span class="num">'+((d+1)%5===0||d===0?d+1:'')+'</span>').join("")+'</div>';
  for(let m=0;m<12;m++){
    px+='<div class="dl-px-row" role="row"><span class="dl-px-m">'+new Date(year,m,1).toLocaleDateString("he-IL",{month:"short"})+'</span>';
    const dim=new Date(year,m+1,0).getDate();
    for(let d=1;d<=31;d++){
      if(d>dim){px+='<i class="dl-px none"></i>';continue;}
      const ds=year+"-"+String(m+1).padStart(2,"0")+"-"+String(d).padStart(2,"0"),mood=dlMoodFor(ds),lvl=mood?Math.round(mood):0;
      px+='<i role="gridcell" class="dl-px'+(ds===t?' today':'')+(ds>t?' future':'')+'" '+(lvl?'style="background-color:'+DL_MOOD_COLORS[lvl-1]+'" ':'')+'data-tip="'+esc(dlFmtDate(ds,{day:"numeric",month:"long"}))+(lvl?' · '+DL_MOODS[lvl-1][1]:' · אין רשומה')+'" aria-label="'+ds+(lvl?' '+DL_MOODS[lvl-1][1]:'')+'"></i>';
    }
    px+='</div>';
  }
  px+='</div>';
  const counts=[0,0,0,0,0];for(let m=0;m<12;m++)for(let d=1;d<=new Date(year,m+1,0).getDate();d++){const v=dlMoodFor(year+"-"+String(m+1).padStart(2,"0")+"-"+String(d).padStart(2,"0"));if(v)counts[Math.round(v)-1]++;}
  h+='<section class="card"><div class="dl-card-head"><h2>שנה בפיקסלים</h2><div class="dl-weeknav"><button onclick="dlJ.year='+(year-1)+';dlRenderJournal()" aria-label="שנה קודמת">›</button><span class="num">'+year+'</span><button onclick="dlJ.year='+(year+1)+';dlRenderJournal()" aria-label="שנה הבאה" '+(year>=+t.slice(0,4)?'disabled':'')+'>‹</button></div></div>'+px;
  h+='<div class="dl-px-legend">'+DL_MOODS.map(([e,l],i)=>'<span><i style="background-color:'+DL_MOOD_COLORS[i]+'"></i>'+e+' '+l+' <b class="num">'+counts[i]+'</b></span>').join("")+'</div></section>';

  // entries
  h+='<section class="card"><div class="dl-card-head"><h2>רשומות</h2><div class="dl-search'+(dlJ.q?' open':'')+'"><input id="dl-jq" class="dl-search-in" placeholder="חיפוש ברשומות…" aria-label="חיפוש ברשומות" value="'+esc(dlJ.q||"")+'" tabindex="'+(dlJ.q?0:-1)+'" oninput="dlJ.q=this.value;dlRenderEntries()" onkeydown="if(event.key===\'Escape\'){event.stopPropagation();this.value=\'\';dlJ.q=\'\';dlRenderEntries();dlSearchToggle(false)}" onblur="if(!this.value)dlSearchToggle(false)"/><button class="dl-search-btn" aria-label="חיפוש" aria-expanded="'+!!dlJ.q+'" onclick="dlSearchToggle(true)"><svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M20 20l-4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button></div></div><div id="dl-entries-box">'+dlEntriesHTML()+'</div></section>';
  el.innerHTML=h;
}
function dlEntriesHTML(){
  const q=(dlJ.q||"").trim().toLowerCase();
  const usedTags=[...new Set([].concat(...DL.dl_journal.map(e=>e.tags||[])))];
  const list=DL.dl_journal.filter(e=>(!dlJ.filter||(e.tags||[]).includes(dlJ.filter))&&(!dlJ.fav||e.fav)&&(!q||(e.text||"").toLowerCase().includes(q)||(e.tags||[]).some(t=>t.toLowerCase().includes(q)))).slice().sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time));
  const lim=dlJ.limit||15;
  let h='<div class="dl-tags dl-filter"><button class="dl-tag'+(!dlJ.filter&&!dlJ.fav?' on':'')+'" onclick="dlJ.filter=\'\';dlJ.fav=false;dlRenderEntries()">הכול</button><button class="dl-tag'+(dlJ.fav?' on':'')+'" onclick="dlJ.fav=!dlJ.fav;dlRenderEntries()">♥ אהובים</button>'+usedTags.map(tg=>'<button class="dl-tag'+(dlJ.filter===tg?' on':'')+'" onclick="dlJ.filter=dlJ.filter===this.dataset.t?\'\':this.dataset.t;dlRenderEntries()" data-t="'+esc(tg)+'">#'+esc(tg)+'</button>').join("")+'</div>';
  h+='<p class="dl-count" style="margin:0 2px 10px">'+list.length+' רשומות'+(q?' תואמות ל־„'+esc(dlJ.q.trim())+'"':'')+'</p>';
  if(!list.length)return h+'<p class="dl-empty">'+(q||dlJ.filter||dlJ.fav?'לא נמצאו רשומות.':'הרשומה הראשונה מחכה לך למעלה.')+'</p>';
  h+='<ul class="dl-entries">'+list.slice(0,lim).map(e=>'<li style="--c:'+(e.mood?DL_MOOD_COLORS[e.mood-1]:'#6b7178')+'"><div class="dl-entry-head"><span class="dl-entry-mood" aria-label="'+(e.mood?DL_MOODS[e.mood-1][1]:'')+'">'+(e.mood?DL_MOODS[e.mood-1][0]:'📝')+'</span><b>'+esc(dlFmtDate(e.date,{weekday:"long",day:"numeric",month:"long"}))+'</b><small class="num">'+esc(e.time||"")+'</small>'+dlHeart(e)+'<button class="dl-del dl-hold" aria-label="החזק כדי למחוק רשומה" data-tip="החזק כדי למחוק" data-hold="dlDelEntry" data-arg="'+e.id+'">✕</button></div>'+(e.text?'<p>'+esc(e.text).replace(/\n/g,"<br>")+'</p>':'')+((e.tags||[]).length?'<div class="dl-entry-tags">'+e.tags.map(tg=>'<span>#'+esc(tg)+'</span>').join("")+'</div>':'')+'</li>').join("")+'</ul>';
  if(list.length>lim)h+='<button class="btn" style="width:100%" onclick="dlJ.limit=(dlJ.limit||15)+30;dlRenderEntries()">הצג עוד ('+(list.length-lim)+')</button>';
  return h;
}
function dlRenderEntries(){const box=document.getElementById("dl-entries-box");if(box)box.innerHTML=dlEntriesHTML();else dlRenderJournal();}
function dlSearchToggle(open){const w=document.querySelector(".dl-search");if(!w)return;w.classList.toggle("open",open);const inp=w.querySelector("input"),btn=w.querySelector("button");inp.tabIndex=open?0:-1;btn.setAttribute("aria-expanded",String(open));if(open)setTimeout(()=>inp.focus(),60);}
const DL_HEART="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.7 4.5c2.1 0 3.6 1.1 4.3 2.4.7-1.3 2.2-2.4 4.3-2.4 3.7 0 5.8 3.9 4.3 7.3C19.5 16.4 12 21 12 21z";
function dlHeart(e){return '<button class="dl-heart'+(e.fav?' on':'')+'" aria-pressed="'+!!e.fav+'" aria-label="'+(e.fav?'הסר מהאהובים':'סמן כאהוב')+'" onclick="dlToggleFav(\''+e.id+'\',this)"><svg viewBox="0 0 24 24" aria-hidden="true"><defs><clipPath id="lh-'+e.id+'"><path d="'+DL_HEART+'"/></clipPath></defs><g clip-path="url(#lh-'+e.id+')"><rect width="24" height="24" fill="#1f252d"/><g class="dl-liquid"><path d="M-24 2 q3 -2 6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0 V30 H-24Z" fill="#e24d8b"/></g></g><path d="'+DL_HEART+'" fill="none" stroke="currentColor" stroke-width="1.6"/></svg></button>';}
function dlToggleFav(id,btn){const e=DL.dl_journal.find(x=>x.id===id);if(!e)return;e.fav=!e.fav;dlSave("dl_journal");btn.classList.toggle("on",e.fav);btn.setAttribute("aria-pressed",String(e.fav));btn.setAttribute("aria-label",e.fav?"הסר מהאהובים":"סמן כאהוב");if(e.fav){btn.classList.remove("burst");void btn.offsetWidth;btn.classList.add("burst");}}
function dlKeepDraft(){const ta=document.getElementById("dlj-text");if(ta)dlJ.draft=ta.value;}
function dlToggleTag(tg){if(!tg)return;dlKeepDraft();const i=dlJ.tags.indexOf(tg);if(i>=0)dlJ.tags.splice(i,1);else dlJ.tags.push(tg);dlRenderJournal();}
function dlSaveEntry(){
  dlKeepDraft();const text=(dlJ.draft||"").trim();
  if(!text&&!dlJ.mood){toast("כתוב משהו או בחר מצב רוח");return;}
  DL.dl_journal.push({id:dlId(),date:todayStr(),time:new Date().toLocaleTimeString("he-IL",{hour:"2-digit",minute:"2-digit"}),text,mood:dlJ.mood||0,tags:dlJ.tags.slice()});
  dlJ={mood:0,tags:[],filter:dlJ.filter,year:dlJ.year,draft:"",q:dlJ.q,fav:dlJ.fav,limit:dlJ.limit};return dlCommit("dl_journal",()=>{toast("✓ נשמר ביומן");dlRenderJournal();});
}
function dlDelEntry(id){DL.dl_journal=DL.dl_journal.filter(e=>e.id!==id);dlSave("dl_journal");dlRenderJournal();}

// ═══════════════════ THEME ═══════════════════
const dlIsBright=()=>document.documentElement.classList.contains("mw-bright");
function dlTone(k){const b=dlIsBright();return {hit:b?"#0a97ab":"#00a888",miss:b?"#9ed6de":"#2f7f73",line:b?"#257de0":"#338ced"}[k];}
function dlApplyTheme(){
  const b=dlIsBright();
  DL_COLORS.splice(0,DL_COLORS.length,...(b?DL_COLORS_LIGHT:DL_COLORS_DARK));
  DL_MOOD_COLORS.splice(0,DL_MOOD_COLORS.length,...(b?DL_MOOD_LIGHT:DL_MOOD_DARK));
  const btn=document.getElementById("mw-theme-btn");
  if(btn){btn.textContent=b?"🌙":"☀️";const l=b?"מעבר לעיצוב כהה":"מעבר לעיצוב בהיר";btn.setAttribute("aria-label",l);btn.title=l;}
  const meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.content=b?"#eef2f6":"#272b30";
}
function mwToggleTheme(){
  const b=!dlIsBright();document.documentElement.classList.toggle("mw-bright",b);
  try{localStorage.setItem("mw_theme",b?"bright":"dark");}catch(e){}
  dlApplyTheme();if(typeof renderPage==="function")renderPage(currentPg);
}
dlApplyTheme();
