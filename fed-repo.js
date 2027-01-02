/* Daily NY Fed overnight repo allotments, using the official FRED RPONTTLD series. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)api.start(root);})(typeof window==='undefined'?null:window,function(){
'use strict';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(n,d=3)=>Number(n).toLocaleString('de-DE',{minimumFractionDigits:0,maximumFractionDigits:d});
const day=s=>String(s||'').slice(8,10)+'.'+String(s||'').slice(5,7)+'.'+String(s||'').slice(0,4);
const dateMs=s=>Date.parse(s+'T00:00:00Z'), MS=86400000;
const RANGES=[['1m','1 M'],['3m','3 M'],['1y','1 J'],['3y','3 J'],['all','Gesamt']];
const MONTHS={'1m':1,'3m':3,'1y':12,'3y':36};
function validate(d){
 if(d?.schema!=='macrowatch-fed-repo-v1'||d.series!=='RPONTTLD'||!Array.isArray(d.points)||!['ok','stale','failed','initializing'].includes(d.status))throw Error('Ungültiger Repo-Datensatz');
 let last='';
 for(const p of d.points){
  if(!Array.isArray(p)||typeof p[0]!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(p[0])||!Number.isFinite(dateMs(p[0]))||p[0]<=last||typeof p[1]!=='number'||!Number.isFinite(p[1])||p[1]<0)throw Error('Ungültige Repo-Beobachtung');
  last=p[0];
 }
 if(d.status==='ok'&&!d.points.length)throw Error('Quelle meldet keine Daten');
 return d;
}
function select(points,range){
 if(!points.length||range==='all')return points.slice();
 const end=new Date(dateMs(points.at(-1)[0])),targetMonth=end.getUTCMonth()-MONTHS[range];
 const date=end.getUTCDate();end.setUTCDate(1);end.setUTCMonth(targetMonth);
 const maxDay=new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth()+1,0)).getUTCDate();
 end.setUTCDate(Math.min(date,maxDay));
 const cut=end.toISOString().slice(0,10);
 return points.filter(p=>p[0]>=cut);
}
function warning(d,failed,now=Date.now()){
 if(failed)return 'ALARM · Datenabruf gestört · letzter verfügbarer Stand';
 if(!d)return '';
 if(d.status==='initializing')return 'Historie wird erstmals von FRED geladen';
 if(d.status==='failed')return 'ALARM · FRED-Quellenabruf fehlgeschlagen · letzter verfügbarer Stand';
 if(d.status==='stale')return 'ALARM · FRED-Datenstand nicht aktuell (erwartet: '+day(d.expectedDate)+')';
 if(!Number.isFinite(Date.parse(d.checkedAt))||now-Date.parse(d.checkedAt)>2*3600000)return 'ALARM · Quellenprüfung seit über 2 Stunden nicht aktualisiert';
 return '';
}
function makeScale(points,W,H){
 const L=W<500?38:61,R=15,T=12,B=26,iw=W-L-R,ih=H-T-B,
 start=dateMs(points[0][0]),end=dateMs(points.at(-1)[0]),span=Math.max(MS,end-start);
 const max=Math.max(0,...points.map(p=>p[1])),raw=Math.max(max,1)/4,exp=Math.pow(10,Math.floor(Math.log10(raw))),
 step=[1,2,2.5,5,10].map(v=>v*exp).find(v=>v>=raw)||10*exp,top=Math.ceil(Math.max(max,1)/step)*step;
 return {L,R,T,B,iw,ih,start,end,span,top,step,x:t=>L+(t-start)/span*iw,y:v=>T+ih-v/top*ih};
}
function dimensions(large){return large==='narrow'?[560,320,15]:large?[1000,320,12]:[360,164,9]}
function chart(points,large=false){
 if(!points.length)return '<div class="sparkempty">Keine verifizierten Repo-Daten verfügbar</div>';
 const [W,H,text]=dimensions(large),s=makeScale(points,W,H), baseline=s.y(0);
 const grid=Array.from({length:Math.round(s.top/s.step)+1},(_,i)=>i*s.step).map(v=>'<line x1="'+s.L+'" y1="'+s.y(v).toFixed(2)+'" x2="'+(W-s.R)+'" y2="'+s.y(v).toFixed(2)+'" stroke="var(--line)" stroke-width="1"/><text x="'+(s.L-6)+'" y="'+(s.y(v)+3)+'" fill="var(--muted)" text-anchor="end" font-size="'+text+'">'+fmt(v,2)+'</text>').join('');
 const path=points.filter(p=>p[1]>0).map(p=>'M'+s.x(dateMs(p[0])).toFixed(2)+' '+baseline.toFixed(2)+'V'+s.y(p[1]).toFixed(2)).join('');
 const barwidth=Math.max(1,Math.min(large?7:4,s.iw/(s.span/MS+1)*.86));
 const count=large===true?5:3,ticks=points.length===1?[s.start]:Array.from({length:count},(_,i)=>s.start+(s.end-s.start)*i/(count-1));
 const labels=ticks.map((t,i)=>'<text x="'+s.x(t).toFixed(2)+'" y="'+(H-7)+'" text-anchor="'+(i===0?'start':i===ticks.length-1?'end':'middle')+'" font-size="'+text+'" fill="var(--muted)">'+esc(day(new Date(t).toISOString().slice(0,10)))+'</text>').join('');
 return '<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Täglich bereitgestellte Fed-Overnight-Repo-Liquidität in Milliarden US-Dollar" style="display:block;width:100%;height:auto">'+grid+'<path d="'+path+'" stroke="#2ba979" stroke-width="'+barwidth.toFixed(2)+'" fill="none" stroke-linecap="butt"/>'+labels+'<line class="mwfr-cross" x1="0" x2="0" y1="'+s.T+'" y2="'+baseline+'" stroke="var(--text)" stroke-dasharray="3 3" opacity="0"/><circle class="mwfr-point" cx="0" cy="0" r="'+(large?4:3)+'" fill="#2ba979" stroke="var(--text)" opacity="0"/></svg>';
}
function nearest(points,t){
 let lo=0,hi=points.length-1;while(lo<hi){const mid=(lo+hi)>>1;if(dateMs(points[mid][0])<t)lo=mid+1;else hi=mid}
 if(lo>0&&Math.abs(dateMs(points[lo-1][0])-t)<=Math.abs(dateMs(points[lo][0])-t))lo--;
 return lo;
}
function bindChart(host,points,large){
 if(!points.length||!host)return;
 const svg=host.querySelector('svg'),readout=host.querySelector('.mwfr-readout');if(!svg||!readout)return;
 const line=svg.querySelector('.mwfr-cross'),dot=svg.querySelector('.mwfr-point'),[W,H]=dimensions(large),s=makeScale(points,W,H);
 let index=points.length-1;
 function show(i){
  index=Math.max(0,Math.min(points.length-1,i));const p=points[index],x=s.x(dateMs(p[0])),y=s.y(p[1]);
  readout.textContent=day(p[0])+' · '+fmt(p[1])+' Mrd. USD';
  line.setAttribute('x1',x);line.setAttribute('x2',x);line.setAttribute('opacity','.7');
  dot.setAttribute('cx',x);dot.setAttribute('cy',y);dot.setAttribute('opacity','1');
 }
 function pointer(e){
  const r=svg.getBoundingClientRect();if(!r.width)return;
  const x=(e.clientX-r.left)/r.width*W,ratio=Math.min(1,Math.max(0,(x-s.L)/s.iw));
  show(nearest(points,s.start+ratio*s.span));
 }
 svg.addEventListener('pointermove',pointer);if(large)svg.addEventListener('pointerdown',pointer);
 svg.addEventListener('pointerleave',()=>show(points.length-1));
 if(large){host.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();show(index+(e.key==='ArrowLeft'?-1:1))}})}
 show(index);
}
function sourceLinks(){
 return '<a href="https://fred.stlouisfed.org/series/RPONTTLD" target="_blank" rel="noopener noreferrer">New York Fed via FRED · RPONTTLD ↗</a> · <a href="https://www.newyorkfed.org/markets/desk-operations/repo" target="_blank" rel="noopener noreferrer">Offizielle Repo-Ergebnisse ↗</a>';
}
function start(w){
 const d=w.document;let payload=null,failed=false,loading=false,mode='3y',dialog=null,panel=null,lastKey='',version=0,dialogKey='';
 const latest=()=>payload?.points?.at(-1);
 const textLatest=()=>latest()?fmt(latest()[1])+' Mrd. USD':'—';
 function panelHTML(){
  const alert=warning(payload,failed),p=latest(),pts=select(payload?.points||[],'3y');
  return '<div class="mwfr-head"><div class="name">Fed · Repo-Liquidität (Overnight)</div><button type="button" class="btn mwfr-zoom" data-mwfr-expand aria-label="Fed-Repo-Chart vergrößern" title="Chart vergrößern">⤢</button></div><div class="value">'+textLatest()+'</div><div class="date">'+(p?'Tagesbetrag · Stand '+day(p[0]):'Offizielle Tagesdaten werden geladen')+'</div>'+(alert?'<div role="status" class="mwfr-warning">'+esc(alert)+'</div>':'')+'<button type="button" class="mwfr-chartbtn" data-mwfr-expand aria-label="Fed-Repo-Liquidität öffnen">'+chart(pts)+'<div class="mwfr-readout" aria-hidden="true"></div></button><div class="mwfr-source">'+sourceLinks()+'<div>Täglich akzeptiertes Overnight-Repo-Volumen · befristete Liquiditätszufuhr (brutto, nicht Netto-Liquidität oder ausstehender Bestand).</div></div>';
 }
 function renderDialog(){
  if(!dialog?.open)return;
  const alert=warning(payload,failed),key=[version,mode,alert].join('|');if(dialogKey===key)return;dialogKey=key;
  const pts=select(payload?.points||[],mode),size=w.innerWidth<650?'narrow':true;
  dialog.innerHTML='<div class="mwfr-head"><h2 id="mwfr-title">Fed · Repo-Liquidität (Overnight)</h2><button class="btn" type="button" data-mwfr-close>Schließen</button></div><div class="value">'+textLatest()+'</div><div class="date">'+(latest()?'Tagesbetrag · Stand '+day(latest()[0]):'Keine Daten')+'</div>'+(alert?'<div class="mwfr-warning" role="status">'+esc(alert)+'</div>':'')+'<div role="group" aria-label="Chartzeitraum" class="mwfr-ranges">'+RANGES.map(([r,label])=>'<button type="button" class="btn '+(mode===r?'active':'')+'" aria-pressed="'+(mode===r)+'" data-mwfr-range="'+r+'">'+label+'</button>').join('')+'</div><div class="mwfr-large" tabindex="0" aria-label="Mit linker oder rechter Pfeiltaste Daten auswählen">'+chart(pts,size)+'<div class="mwfr-readout" aria-live="polite"></div></div><div class="mwfr-source">'+(pts.length?pts.length+' veröffentlichte Tageswerte · '+day(pts[0][0])+' bis '+day(pts.at(-1)[0])+'<br>':'')+sourceLinks()+'<div>Akzeptierte Beträge der Overnight-Repos (Mrd. USD). Null ist ein veröffentlichter Wert; fehlende Beobachtungen werden nicht ergänzt. Beträge sind brutto und bei Fälligkeit zurückzuführen.</div>'+(payload?.checkedAt?'<div>Letzte Quellenprüfung: '+esc(new Date(payload.checkedAt).toLocaleString('de-DE',{timeZone:'Europe/Berlin'}))+' (Berlin)</div>':'')+'</div>';
  dialog.querySelector('[data-mwfr-close]').onclick=()=>dialog.close();
  dialog.querySelectorAll('[data-mwfr-range]').forEach(b=>b.onclick=()=>{mode=b.dataset.mwfrRange;renderDialog();dialog.querySelector('[data-mwfr-range="'+mode+'"]')?.focus()});
  bindChart(dialog.querySelector('.mwfr-large'),pts,size);
 }
 function open(trigger){
  if(!dialog){dialog=d.createElement('dialog');dialog.id='mwFedRepoDialog';dialog.setAttribute('aria-labelledby','mwfr-title');d.body.append(dialog);dialog.addEventListener('click',e=>{if(e.target===dialog){const rect=dialog.getBoundingClientRect();if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)dialog.close()}})}
  if(dialog.open)return;
  dialogKey='';dialog.showModal();renderDialog();dialog.querySelector('[data-mwfr-close]')?.focus();
  dialog.addEventListener('close',()=>{if(trigger.isConnected)trigger.focus()},{once:true});
 }
 function mount(){
  const host=d.querySelector('.country .usa-face-a');if(!host)return;
  let p=host.querySelector('#mwFedRepo');
  if(!p){p=d.createElement('section');p.id='mwFedRepo';p.className='metric has-chart';const before=host.querySelector('#mwInflationConsensus');if(before)before.after(p);else host.append(p)}
  const key=[version,warning(payload,failed)].join('|');if(p===panel&&key===lastKey)return;panel=p;lastKey=key;
  p.innerHTML=panelHTML();
  p.querySelectorAll('[data-mwfr-expand]').forEach(b=>b.onclick=()=>open(b));
  bindChart(p.querySelector('.mwfr-chartbtn'),select(payload?.points||[],'3y'),false);
 }
 async function load(){
  if(loading)return;loading=true;const c=new w.AbortController(),timer=w.setTimeout(()=>c.abort(),15000);
  try{const r=await w.fetch(new URL('./fed-repo.json?ts='+Date.now(),w.location.href),{cache:'no-store',signal:c.signal});if(!r.ok)throw Error('HTTP '+r.status);payload=validate(await r.json());failed=false;version++}catch(e){failed=true;console.warn('Fed Repo:',e.message)}finally{loading=false;w.clearTimeout(timer);mount();renderDialog()}
 }
 function init(){
  let queued=false;new w.MutationObserver(()=>{if(!queued){queued=true;w.requestAnimationFrame(()=>{queued=false;mount()})}}).observe(d.body,{childList:true,subtree:true});
  mount();load();w.setInterval(load,300000);w.setInterval(()=>{mount();renderDialog()},60000);d.querySelector('#refresh')?.addEventListener('click',load);d.addEventListener('visibilitychange',()=>{if(!d.hidden)load()});w.addEventListener('resize',()=>{if(dialog?.open){dialogKey='';renderDialog()}});
 }
 if(d.readyState==='loading')d.addEventListener('DOMContentLoaded',init,{once:true});else init();
}
return {validate,select,warning,makeScale,chart,nearest,start};
});
