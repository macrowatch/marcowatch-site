/* Weekly H.4.1 Wednesday outstanding balances, not new disbursements. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)api.start(root);})(typeof window==='undefined'?null:window,function(){
'use strict';
const SERIES=['WLCFLPCL','WLCFLSCL','WLCFLSECL'];
const METRICS=[['total','Gesamt','#28a9d8'],['primary','Primary','#27b58a'],['secondary','Secondary','#edb252'],['seasonal','Seasonal','#a78bfa']];
const RANGES=[['3m','3 M'],['1y','1 J'],['3y','3 J'],['5y','5 J'],['all','Gesamt']];
const MONTHS={'3m':3,'1y':12,'3y':36,'5y':60};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(n,d=3)=>Number(n).toLocaleString('de-DE',{maximumFractionDigits:d});
const day=s=>String(s).slice(8,10)+'.'+String(s).slice(5,7)+'.'+String(s).slice(0,4);
const dateMs=s=>Date.parse(s+'T00:00:00Z'), MS=86400000;
function validate(d){
 if(d?.schema!=='macrowatch-fed-discount-v1'||JSON.stringify(d.series)!==JSON.stringify(SERIES)||!Array.isArray(d.points)||!['ok','stale','failed'].includes(d.status))throw Error('Ungültiger Discount-Window-Datensatz');
 let last='';
 for(const p of d.points){
  if(!Array.isArray(p)||p.length!==4||typeof p[0]!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(p[0])||!Number.isFinite(dateMs(p[0]))||new Date(dateMs(p[0])).getUTCDay()!==3||p[0]<=last||p.slice(1).some(v=>typeof v!=='number'||!Number.isFinite(v)||v<0))throw Error('Ungültiger Wochenwert');
  last=p[0];
 }
 if(d.status==='ok'&&!d.points.length)throw Error('Keine Quelldaten');
 return d;
}
function amount(p,key='total'){
 if(!p)return null;
 return (key==='total'?p[1]+p[2]+p[3]:p[['primary','secondary','seasonal'].indexOf(key)+1])/1000;
}
function select(points,range){
 if(!points.length||range==='all')return points.slice();
 const end=new Date(dateMs(points.at(-1)[0])),target=end.getUTCMonth()-MONTHS[range],d=end.getUTCDate();
 end.setUTCDate(1);end.setUTCMonth(target);end.setUTCDate(Math.min(d,new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth()+1,0)).getUTCDate()));
 return points.filter(p=>p[0]>=end.toISOString().slice(0,10));
}
function warning(d,failed,now=Date.now()){
 if(failed)return 'ALARM · Datenabruf gestört · letzter verfügbarer Stand';
 if(!d)return '';
 if(d.status==='failed')return 'ALARM · FRED-Quellenabruf fehlgeschlagen';
 if(d.status==='stale')return 'ALARM · Wochenwert fehlt (erwartet: '+day(d.expectedDate)+')';
 if(!Number.isFinite(Date.parse(d.checkedAt))||now-Date.parse(d.checkedAt)>3*3600000)return 'ALARM · Quellenprüfung seit über 3 Stunden nicht aktualisiert';
 return '';
}
function makeScale(points,W,H,key){
 const L=W<500?38:61,R=15,T=12,B=26,iw=W-L-R,ih=H-T-B,
 start=dateMs(points[0][0]),end=dateMs(points.at(-1)[0]),span=Math.max(7*MS,end-start);
 const max=Math.max(0,...points.map(p=>amount(p,key))),raw=Math.max(max,.004)/4,exp=Math.pow(10,Math.floor(Math.log10(raw))),
 step=[1,2,2.5,5,10].map(v=>v*exp).find(v=>v>=raw)||10*exp,top=Math.ceil(Math.max(max,.004)/step)*step;
 return {L,R,T,B,iw,ih,start,end,span,top,step,x:t=>L+(t-start)/span*iw,y:v=>T+ih-v/top*ih};
}
function dimensions(large){return large==='narrow'?[560,320,15]:large?[1000,320,12]:[360,140,10]}
function chart(points,key='total',large=false){
 if(!points.length)return '<div class="sparkempty">Keine verifizierten Discount-Window-Daten</div>';
 const [W,H,font]=dimensions(large),s=makeScale(points,W,H,key),color=METRICS.find(m=>m[0]===key)[2];
 const grid=Array.from({length:Math.round(s.top/s.step)+1},(_,i)=>i*s.step).map(v=>'<line x1="'+s.L+'" y1="'+s.y(v)+'" x2="'+(W-s.R)+'" y2="'+s.y(v)+'" stroke="var(--line)"/><text x="'+(s.L-6)+'" y="'+(s.y(v)+3)+'" font-size="'+font+'" fill="var(--muted)" text-anchor="end">'+fmt(v,4)+'</text>').join('');
 const path=points.map((p,i)=>(i?'L':'M')+s.x(dateMs(p[0])).toFixed(2)+' '+s.y(amount(p,key)).toFixed(2)).join('');
 const ticks=points.length===1?[s.start]:Array.from({length:large===true?5:3},(_,i)=>s.start+(s.end-s.start)*i/((large===true?5:3)-1));
 const labels=ticks.map((t,i)=>'<text x="'+s.x(t)+'" y="'+(H-7)+'" text-anchor="'+(i===0?'start':i===ticks.length-1?'end':'middle')+'" font-size="'+font+'" fill="var(--muted)">'+day(new Date(t).toISOString().slice(0,10))+'</text>').join('');
 return '<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Wöchentlich ausstehende Kredite in Milliarden US-Dollar" style="display:block;width:100%;height:auto">'+grid+'<path d="'+path+'" stroke="'+color+'" stroke-width="1.8" vector-effect="non-scaling-stroke" fill="none" stroke-linejoin="round"/>'+labels+'<line class="mwfd-cross" x1="0" x2="0" y1="'+s.T+'" y2="'+s.y(0)+'" stroke="var(--text)" stroke-dasharray="3 3" opacity="0"/><circle class="mwfd-point" cx="0" cy="0" r="'+(large?4:3)+'" fill="'+color+'" stroke="var(--text)" opacity="0"/></svg>';
}
function nearest(points,t){
 let lo=0,hi=points.length-1;while(lo<hi){const mid=(lo+hi)>>1;if(dateMs(points[mid][0])<t)lo=mid+1;else hi=mid}
 if(lo>0&&Math.abs(dateMs(points[lo-1][0])-t)<=Math.abs(dateMs(points[lo][0])-t))lo--;return lo;
}
function bindChart(host,points,key,large){
 if(!points.length||!host)return;
 const svg=host.querySelector('svg'),readout=host.querySelector('.mwfd-readout');if(!svg||!readout)return;
 const line=svg.querySelector('.mwfd-cross'),dot=svg.querySelector('.mwfd-point'),[W,H]=dimensions(large),s=makeScale(points,W,H,key);
 let index=points.length-1;
 function show(i){
  index=Math.max(0,Math.min(points.length-1,i));const p=points[index],x=s.x(dateMs(p[0])),y=s.y(amount(p,key));
  readout.textContent=day(p[0])+' · '+fmt(amount(p,key))+' Mrd. USD';
  line.setAttribute('x1',x);line.setAttribute('x2',x);line.setAttribute('opacity','.7');
  dot.setAttribute('cx',x);dot.setAttribute('cy',y);dot.setAttribute('opacity','1');
 }
 function pointer(e){const matrix=svg.getScreenCTM();if(!matrix)return;const pt=svg.createSVGPoint();pt.x=e.clientX;pt.y=e.clientY;const x=pt.matrixTransform(matrix.inverse()).x;show(nearest(points,s.start+Math.min(1,Math.max(0,(x-s.L)/s.iw))*s.span))}
 svg.addEventListener('pointermove',pointer);if(large)svg.addEventListener('pointerdown',pointer);
 svg.addEventListener('pointerleave',()=>show(points.length-1));
 if(large)host.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();show(index+(e.key==='ArrowLeft'?-1:1))}});
 show(index);
}
function sourceLinks(){
 return '<a href="https://www.federalreserve.gov/releases/h41/" target="_blank" rel="noopener noreferrer">Fed H.4.1 ↗</a> · '+SERIES.map((id,i)=>'<a href="https://fred.stlouisfed.org/series/'+id+'" target="_blank" rel="noopener noreferrer">'+METRICS[i+1][1]+' ↗</a>').join(' · ');
}
function breakdown(p){
 return p?'<div class="mwfd-breakdown">'+METRICS.slice(1).map(([k,label,color])=>'<span><i style="background:'+color+'"></i>'+label+' <b>'+fmt(amount(p,k))+'</b></span>').join('')+'</div>':'';
}
function start(w){
 const d=w.document;let payload=null,failed=false,loading=false,mode='3y',metric='total',dialog=null,panel=null,lastKey='',version=0,dialogKey='';
 const latest=()=>payload?.points?.at(-1);
 const latestText=(k='total')=>latest()?fmt(amount(latest(),k))+' Mrd. USD':'—';
 function panelHTML(){
  const alert=warning(payload,failed),p=latest(),pts=select(payload?.points||[],'3y');
  return '<div class="mwfd-head"><div class="name">Fed · Discount Window</div><button type="button" class="btn mwfd-zoom" data-mwfd-expand aria-label="Discount-Window-Chart vergrößern" title="Chart vergrößern">⤢</button></div><div class="value">'+latestText()+'</div><div class="date">'+(p?'Kreditbestand · '+day(p[0]):'Offizielle Daten werden geladen')+'</div>'+(alert?'<div class="mwfd-warning" role="status">'+esc(alert)+'</div>':'')+'<button type="button" class="mwfd-chartbtn" data-mwfd-expand aria-label="Discount-Window-Chart öffnen">'+chart(pts)+'<div class="mwfd-readout" aria-hidden="true"></div></button>'+breakdown(p)+'<div class="mwfd-source"><a href="https://www.federalreserve.gov/releases/h41/" target="_blank" rel="noopener noreferrer">Fed H.4.1 / FRED ↗</a> · Wöchentlich, Mrd. USD</div>';
 }
 function renderDialog(){
  if(!dialog?.open)return;
  const alert=warning(payload,failed),key=[version,mode,metric,alert].join('|');if(dialogKey===key)return;dialogKey=key;
  const pts=select(payload?.points||[],mode),size=w.innerWidth<650?'narrow':true;
  dialog.innerHTML='<div class="mwfd-head"><h2 id="mwfd-title">Fed · Discount Window</h2><button class="btn" type="button" data-mwfd-close>Schließen</button></div><div class="value">'+latestText(metric)+'</div><div class="date">'+(latest()?'Ausstehender Kreditbestand · Stand '+day(latest()[0]):'Keine Daten')+'</div>'+breakdown(latest())+(alert?'<div class="mwfd-warning" role="status">'+esc(alert)+'</div>':'')+'<div role="group" aria-label="Kreditprogramm" class="mwfd-ranges">'+METRICS.map(([k,label])=>'<button type="button" class="btn '+(metric===k?'active':'')+'" aria-pressed="'+(metric===k)+'" data-mwfd-metric="'+k+'">'+label+'</button>').join('')+'</div><div role="group" aria-label="Chartzeitraum" class="mwfd-ranges">'+RANGES.map(([r,label])=>'<button type="button" class="btn '+(mode===r?'active':'')+'" aria-pressed="'+(mode===r)+'" data-mwfd-range="'+r+'">'+label+'</button>').join('')+'</div><div class="mwfd-large" tabindex="0" aria-label="Mit linker oder rechter Pfeiltaste Daten auswählen">'+chart(pts,metric,size)+'<div class="mwfd-readout" aria-live="polite"></div></div><div class="mwfd-source">'+(pts.length?pts.length+' veröffentlichte Wochenwerte · '+day(pts[0][0])+' bis '+day(pts.at(-1)[0])+'<br>':'')+sourceLinks()+'<div>Bestand ausstehender Kredite am Mittwoch (Mrd. USD); Gesamtsumme aus Primary, Secondary und Seasonal Credit. Keine neuen Auszahlungen, keine Repo-Operationen oder sonstigen Fed-Fazilitäten. Quelle veröffentlicht wöchentlich.</div>'+(payload?.checkedAt?'<div>Letzte Quellenprüfung: '+esc(new Date(payload.checkedAt).toLocaleString('de-DE',{timeZone:'Europe/Berlin'}))+' (Berlin)</div>':'')+'</div>';
  dialog.querySelector('[data-mwfd-close]').onclick=()=>dialog.close();
  dialog.querySelectorAll('[data-mwfd-range]').forEach(b=>b.onclick=()=>{mode=b.dataset.mwfdRange;renderDialog();dialog.querySelector('[data-mwfd-range="'+mode+'"]')?.focus()});
  dialog.querySelectorAll('[data-mwfd-metric]').forEach(b=>b.onclick=()=>{metric=b.dataset.mwfdMetric;renderDialog();dialog.querySelector('[data-mwfd-metric="'+metric+'"]')?.focus()});
  bindChart(dialog.querySelector('.mwfd-large'),pts,metric,size);
 }
 function open(trigger){
  if(!dialog){dialog=d.createElement('dialog');dialog.id='mwFedDiscountDialog';dialog.setAttribute('aria-labelledby','mwfd-title');d.body.append(dialog);dialog.addEventListener('click',e=>{if(e.target===dialog){const rect=dialog.getBoundingClientRect();if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)dialog.close()}})}
  if(dialog.open)return;dialogKey='';dialog.showModal();renderDialog();dialog.querySelector('[data-mwfd-close]')?.focus();dialog.addEventListener('close',()=>{if(trigger.isConnected)trigger.focus()},{once:true});
 }
 function mount(){
  const host=d.querySelector('.country .usa-face-a');if(!host)return;
  let p=host.querySelector('#mwFedDiscount');const repo=host.querySelector('#mwFedRepo');
  if(!p){p=d.createElement('section');p.id='mwFedDiscount';p.className='metric has-chart';if(repo)repo.after(p);else host.append(p)}
  else if(repo&&repo.nextElementSibling!==p)repo.after(p);
  const key=[version,warning(payload,failed)].join('|');if(p===panel&&key===lastKey)return;panel=p;lastKey=key;
  p.innerHTML=panelHTML();p.querySelectorAll('[data-mwfd-expand]').forEach(b=>b.onclick=()=>open(b));
  bindChart(p.querySelector('.mwfd-chartbtn'),select(payload?.points||[],'3y'),'total',false);
 }
 async function load(){
  if(loading)return;loading=true;const c=new w.AbortController(),timer=w.setTimeout(()=>c.abort(),15000);
  try{const r=await w.fetch(new URL('./fed-discount.json?ts='+Date.now(),w.location.href),{cache:'no-store',signal:c.signal});if(!r.ok)throw Error('HTTP '+r.status);payload=validate(await r.json());failed=false;version++}catch(e){failed=true;console.warn('Fed Discount Window:',e.message)}finally{loading=false;w.clearTimeout(timer);mount();renderDialog()}
 }
 function init(){
  let queued=false;new w.MutationObserver(()=>{if(!queued){queued=true;w.requestAnimationFrame(()=>{queued=false;mount()})}}).observe(d.body,{childList:true,subtree:true});
  mount();load();w.setInterval(load,300000);w.setInterval(()=>{mount();renderDialog()},60000);d.querySelector('#refresh')?.addEventListener('click',load);d.addEventListener('visibilitychange',()=>{if(!d.hidden)load()});w.addEventListener('resize',()=>{if(dialog?.open){dialogKey='';renderDialog()}});
 }
 if(d.readyState==='loading')d.addEventListener('DOMContentLoaded',init,{once:true});else init();
}
return {validate,amount,select,warning,makeScale,chart,nearest,start};
});
