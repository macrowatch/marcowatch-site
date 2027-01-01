/* MacroWatch US CPI forecast consensus - public research forecasts only. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root&&root.document)api.start(root);})(typeof window==='undefined'?null:window,function(){
'use strict';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>n.toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2});
const quarter=/^20\d{2}-Q[1-4]$/;
function validate(p){
 if(!p||p.schema!=='macrowatch-us-cpi-consensus-v1'||!Number.isFinite(Date.parse(p.checkedAt))||!Array.isArray(p.sources)||p.sources.length<2)throw Error('Ungültige Inflationsdaten');
 const seen=new Set();
 for(const s of p.sources){
  if(typeof s.id!=='string'||seen.has(s.id)||typeof s.name!=='string'||!['verified','uncertain','failed'].includes(s.check)||!Array.isArray(s.releases)||(!s.releases.length&&(s.check==='verified'||typeof s.note!=='string'||!s.note.trim()))||(s.evidenceUrl!=null&&new URL(s.evidenceUrl).protocol!=='https:'))throw Error('Ungültige Quelle');
  seen.add(s.id);
  for(const r of s.releases){
   if(!/^20\d{2}-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?$/.test(r.date)||!Number.isFinite(Date.parse(r.date))||new URL(r.url).protocol!=='https:'||!r.quarters||!Object.keys(r.quarters).length||Object.entries(r.quarters).some(([k,v])=>!quarter.test(k)||typeof v!=='number'||!Number.isFinite(v)||v< -20||v>50))throw Error('Ungültige Prognose');
  }
  if(s.releases.some((r,i)=>i>0&&r.date<s.releases[i-1].date.slice(0,r.date.length)))throw Error('Ungeordnete Veröffentlichung');
 }
 return p;
}
function years(p){return [...new Set(p.sources.flatMap(s=>Object.keys(s.releases.at(-1)?.quarters||{}).map(k=>Number(k.slice(0,4)))))].sort((a,b)=>a-b)}
function summarize(p,year){
 const keys=[1,2,3,4].map(q=>year+'-Q'+q);
 const rows=p.sources.map(s=>({...s,...s.releases.at(-1)})).filter(s=>s.quarters&&keys.every(k=>Object.hasOwn(s.quarters,k)));
 return {rows,points:keys.map(k=>{const values=rows.map(s=>s.quarters[k]);return {quarter:k,n:values.length,mean:values.length?values.reduce((a,b)=>a+b,0)/values.length:null,min:values.length?Math.min(...values):null,max:values.length?Math.max(...values):null}})};
}
function warning(p,s,failed,now=Date.now()){
 if(!p)return failed?'ALARM · Datenabruf fehlgeschlagen':'';
 const notes=[];
 if(failed)notes.push('Datenabruf fehlgeschlagen');
 if(now-Date.parse(p.checkedAt)>72*3600000||Date.parse(p.checkedAt)>now+300000)notes.push('Quellenprüfung nicht aktuell');
 const uncertain=s.rows.filter(x=>x.check!=='verified'||now-Date.parse(x.date.length===7?x.date+'-01':x.date)>90*86400000);
 if(uncertain.length)notes.push('Aktualität offen: '+uncertain.map(x=>x.name).join(', '));
 if(s.rows.length<3)notes.push('Zu wenige vergleichbare Quellen');
 return notes.length?'ALARM · '+notes.join(' · '):'';
}
function chart(s){
 if(s.rows.length<3)return '<div>Keine ausreichende Quartalsabdeckung.</div>';
 const pts=s.points,w=360,h=173,left=40,right=22,top=18,bottom=28;
 const low=Math.floor(Math.min(...pts.map(p=>p.min))*2)/2,high=Math.max(low+1,Math.ceil(Math.max(...pts.map(p=>p.max))*2)/2);
 const y=v=>top+(high-v)*(h-top-bottom)/(high-low),x=i=>left+i*(w-left-right)/3;
 const path=field=>pts.map((p,i)=>x(i).toFixed(2)+','+y(p[field]).toFixed(2)).join(' ');
 let out='<svg viewBox="0 0 360 173" width="100%" role="img" aria-label="Durchschnitt der US CPI Quartalsprognosen">';
 for(let i=0;i<=4;i++){const v=low+(high-low)*i/4,yy=y(v);out+='<line x1="'+left+'" x2="'+(w-right)+'" y1="'+yy+'" y2="'+yy+'" stroke="currentColor" opacity=".14"/><text x="34" y="'+(yy+3)+'" font-size="9" text-anchor="end" fill="currentColor">'+v.toLocaleString('de-DE',{maximumFractionDigits:2})+'%</text>'}
 out+='<polygon points="'+path('max')+' '+pts.map((p,i)=>x(i)+','+y(p.min)).reverse().join(' ')+'" fill="#36a5e8" opacity=".14"/><polyline points="'+path('mean')+'" fill="none" stroke="#36a5e8" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>';
 pts.forEach((p,i)=>{const xx=x(i),yy=y(p.mean),tip=p.quarter+' · Ø '+fmt(p.mean)+' %\n'+s.rows.map(r=>r.name+': '+fmt(r.quarters[p.quarter])+' %').join('\n');out+='<g><title>'+esc(tip)+'</title><circle cx="'+xx+'" cy="'+yy+'" r="13" fill="transparent"/><circle cx="'+xx+'" cy="'+yy+'" r="3.5" fill="#36a5e8"/><text x="'+xx+'" y="'+(yy-8)+'" text-anchor="middle" fill="currentColor" font-size="10" font-weight="600">'+fmt(p.mean)+'</text><text x="'+xx+'" y="161" text-anchor="middle" fill="currentColor" font-size="10">'+p.quarter.slice(-2)+'</text></g>'});
 return out+'</svg>';
}
function start(w){
 const d=w.document;let payload=null,failed=false,year=null,version=0,lastPanel=null,lastKey='',loading=false;
 function mount(){
  const host=d.querySelector('.country .usa-face-a');if(!host)return;
  let panel=host.querySelector('#mwInflationConsensus');
  if(!panel){panel=d.createElement('section');panel.id='mwInflationConsensus';panel.className='metric';panel.style.cssText='min-width:0;display:flex;flex-direction:column;justify-content:center;gap:6px;';const preceding=host.querySelector('#mwSp500Consensus');if(preceding)preceding.after(panel);else host.append(panel)}
  const s=payload?summarize(payload,year):{rows:[],points:[]},alert=warning(payload,s,failed),key=[version,year,alert].join('|');
  if(lastPanel===panel&&lastKey===key)return;lastPanel=panel;lastKey=key;
  const opts=payload?years(payload).map(v=>'<option value="'+v+'" '+(v===year?'selected':'')+'>'+v+'</option>').join(''):'';
  const details=panel.querySelector('details')?.open;
  panel.innerHTML='<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><div class="name">USA · Inflationserwartung</div>'+(opts?'<select aria-label="Prognosejahr" style="max-width:85px;color:inherit;background:var(--card);border:1px solid var(--border);border-radius:5px;padding:3px">'+opts+'</select>':'')+'</div><div class="date">CPI · Vorjahresrate · Ø '+s.rows.length+(payload?'/'+payload.sources.length:'')+' Quellen</div>'+(alert?'<div role="status" style="color:#e99536;font-size:11px">'+esc(alert)+'</div>':'')+(payload?chart(s):'<div class="date">Lade Prognosen …</div>')+(payload?'<details '+(details?'open':'')+' style="font-size:11px"><summary>Quellen &amp; Stand</summary><div>Gleichgewichtet · Schattierung: niedrigste bis höchste Prognose · feste Quartale.</div>'+s.rows.map(r=>'<div><a target="_blank" rel="noopener noreferrer" href="'+esc(r.url)+'">'+esc(r.name)+'</a> · '+esc(r.date)+'</div>').join('')+payload.sources.filter(r=>!s.rows.some(x=>x.id===r.id)).map(r=>'<div style="margin-top:4px">'+(r.evidenceUrl?'<a target="_blank" rel="noopener noreferrer" href="'+esc(r.evidenceUrl)+'">'+esc(r.name)+'</a>':esc(r.name))+' · '+esc(!r.releases.length?'Vorgemerkt – '+(r.note||'Quartalswerte fehlen'):'Für '+year+' keine vollständigen Quartale')+'</div>').join('')+'<div>Letzte Recherche: '+esc(payload.checkedAt.slice(0,10))+'</div></details>':'');
  panel.querySelector('select')?.addEventListener('change',e=>{year=Number(e.target.value);mount()});
 }
 async function load(){if(loading)return;loading=true;const c=new w.AbortController(),timer=w.setTimeout(()=>c.abort(),15000);
 try{const r=await w.fetch(new URL('./inflation-consensus.json?ts='+Date.now(),w.location.href),{cache:'no-store',signal:c.signal});if(!r.ok)throw Error('HTTP '+r.status);payload=validate(await r.json());const ys=years(payload);if(!ys.includes(year))year=ys.includes(new Date().getFullYear())?new Date().getFullYear():ys[0];version++;failed=false;}catch(e){failed=true;console.warn('Inflationskonsens:',e.message)}finally{loading=false;w.clearTimeout(timer);mount()}}
 function init(){let queued=false;new w.MutationObserver(()=>{if(!queued){queued=true;w.requestAnimationFrame(()=>{queued=false;mount()})}}).observe(d.body,{childList:true,subtree:true});mount();load();w.setInterval(load,300000);w.setInterval(mount,60000)}
 if(d.readyState==='loading')d.addEventListener('DOMContentLoaded',init,{once:true});else init();
}
return {validate,years,summarize,warning,chart,start};
});
