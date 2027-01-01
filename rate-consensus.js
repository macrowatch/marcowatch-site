/* Market-implied Fed probabilities; confirmed decisions are kept separate from market expectations. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.MWRateConsensus=api;})(typeof window==='undefined'?null:window,function(){
'use strict';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const f=(v,d=2)=>Number(v).toLocaleString('de-DE',{minimumFractionDigits:d,maximumFractionDigits:d});
const colors={hike:'#216940',hold:'#856818',cut:'#943c36',unknown:'#394352'};
const symbol={hike:'↑',hold:'=',cut:'↓',unknown:'—'};
const names={hike:'Erhöhung',hold:'Unverändert',cut:'Senkung',unknown:'Keine Daten'};
const quarter=d=>String(d).slice(0,4)+'-Q'+(Math.floor((Number(String(d).slice(5,7))-1)/3)+1);
function upcoming(now=new Date()){
 const y=now.getFullYear(),q=Math.floor(now.getMonth()/3);
 return Array.from({length:4},(_,i)=>{const a=q+i;return (y+Math.floor(a/4))+'-Q'+(a%4+1)});
}
function market(m,now=new Date()){
 if(!m)return null;
 const latestDay=m.venues?.map(v=>v.day).sort().at(-1);
 const maxAge=4*86400000,today=now.toISOString().slice(0,10), seen=new Set();
 const sources=(m.venues||[]).filter(v=>{
  if(seen.has(v.id)||!v.prob||!v.day||v.day>today||now-Date.parse(v.day)>maxAge||Date.parse(latestDay)-Date.parse(v.day)>86400000)return false;
  const p=['cut','hold','hike'].map(k=>v.prob[k]);
  if(p.some(n=>typeof n!=='number'||n<0||!Number.isFinite(n))||Math.abs(p.reduce((a,b)=>a+b,0)-100)>.1)return false;
  seen.add(v.id);return true;
 });
 if(!sources.length)return null;
 const prob=Object.fromEntries(['cut','hold','hike'].map(k=>[k,sources.reduce((sum,v)=>sum+v.prob[k],0)/sources.length]));
 const winner=Object.keys(prob).sort((a,b)=>prob[b]-prob[a])[0];
 return {date:m.date,sources,prob,winner,n:sources.length,day:latestDay};
}
function marketMeeting(data,q,now=new Date()){
 if(data?.schema!=='macrowatch-fed-meetings-v2')return {};
 const today=now.toISOString().slice(0,10);
 const m=(data.meetings||[]).filter(m=>quarter(m.date)===q&&m.date>=today).sort((a,b)=>a.date.localeCompare(b.date)).at(-1);
 return {date:m?.date,value:market(m,now)};
}
function quarterMeetings(data,q,now=new Date()){
 if(data?.schema!=='macrowatch-fed-meetings-v2')return [];
 const today=now.toISOString().slice(0,10);
 return (data.meetings||[]).filter(m=>quarter(m.date)===q&&m.date>=today).sort((a,b)=>a.date.localeCompare(b.date)).map(m=>({date:m.date,value:market(m,now)}));
}
const day=d=>d?d.slice(8,10)+'.'+d.slice(5,7)+'.':'—';
const pct=v=>f(v,1)+'%';
function breakdown(p){return '↑ '+pct(p.hike)+' · = '+pct(p.hold)+' · ↓ '+pct(p.cut)}
function marketCard(m){
 if(!m?.value)return '<div class="mwr-market-card mwr-empty"><small>'+esc(day(m?.date))+'</small><strong>—</strong><small>Keine Marktdaten</small></div>';
 const v=m.value,tip=v.sources.map(s=>s.name+': '+breakdown(s.prob)+' ('+s.day+')').join(' | ');
 const n=v.n===1?(v.sources[0].id==='futures'?'1 Quelle · Futures':'1 Quelle'):v.n+' Quellen';
 return '<div class="mwr-market-card" style="--mwr-color:'+colors[v.winner]+'" title="'+esc(tip)+'"><small>'+day(v.date)+' · '+esc(n)+'</small><strong>'+symbol[v.winner]+' '+pct(v.prob[v.winner])+'</strong><div class="mwr-breakdown">'+breakdown(v.prob)+'</div></div>';
}
function render(markets,now=new Date()){
 const qs=upcoming(now),all=qs.map(q=>quarterMeetings(markets,q,now)),ms=all.flat().map(m=>m.value).filter(Boolean);
 let out='<div class="mwr-block"><div class="mwr-title">Leitzinserwartungen · Markt</div>';
 if(!ms.length)out+='<div class="mwr-alert">Keine aktuellen Fed-Marktdaten verfügbar.</div>';
 out+='<div class="mwr-scroll"><table class="mwr-table"><thead><tr><th></th>'+qs.map(q=>'<th>'+esc(q.replace('-',' · '))+'</th>').join('')+'</tr></thead><tbody><tr><th>Fed (USA)<small>Markterwartung je Sitzung</small></th>'+all.map(group=>'<td class="mwr-quarter">'+(group.length?group.map(marketCard).join(''):'<div class="mwr-market-card mwr-empty"><strong>—</strong><small>Keine bestätigten Termine/Daten</small></div>')+'</td>').join('')+'</tr></tbody></table></div>';
 out+='<div class="mwr-note">↑ Erhöhung · = unverändert · ↓ Senkung. Marktpreise je Sitzung, keine bereits erfolgte Entscheidung.</div>';
 out+='<details class="mwr-details"><summary>Marktquellen &amp; Einzelwerte</summary><div class="mwr-scroll"><table class="mwr-detail"><thead><tr><th>Sitzung / Quelle</th><th>↑ Erhöhung</th><th>= Unverändert</th><th>↓ Senkung</th></tr></thead><tbody>'+ms.map(m=>'<tr class="mwr-average"><th>'+esc(m.date)+' · '+m.n+' '+(m.n===1?'Quelle':'Quellen')+'</th><td>'+pct(m.prob.hike)+'</td><td>'+pct(m.prob.hold)+'</td><td>'+pct(m.prob.cut)+'</td></tr>'+m.sources.map(v=>'<tr><th>'+esc(v.name)+'<small>Stand '+esc(v.day)+'</small></th><td>'+pct(v.prob.hike)+'</td><td>'+pct(v.prob.hold)+'</td><td>'+pct(v.prob.cut)+'</td></tr>').join('')).join('')+'</tbody></table></div><div class="mwr-note">Konsens aus den verfügbaren Handelsplätzen (gleichgewichtet, aktueller Datenstand). Futures sind marktbasierte Modellwahrscheinlichkeiten. <a href="https://predictionmarketspicks.com/tools/fed-rate-tracker/divergence" target="_blank" rel="noopener noreferrer">PredictionMarketsPicks · CC BY 4.0</a> · <a href="https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm" target="_blank" rel="noopener noreferrer">Offizieller FOMC-Kalender</a>.</div></details></div>';
 return out;
}
// BIS monthly observations can carry the last rate forward before any meeting.
// A live month with a zero change is not evidence of a hold decision.
function historyState(name,month,observation,decisions,markets,now=new Date()){
 const current=now.toISOString().slice(0,7),today=now.toISOString().slice(0,10),fed=/\bfed\b|federal reserve/i.test(name);
 const records=decisions?.schema==='macrowatch-fed-decisions-v1'&&Array.isArray(decisions.decisions)?decisions.decisions:[];
 const confirmed=fed?records.filter(d=>d.date?.slice(0,7)===month&&d.date<=today&&['hike','hold','cut'].includes(d.action)).sort((a,b)=>a.date.localeCompare(b.date)).at(-1):null;
 if(confirmed)return {state:confirmed.action,confirmed:true,label:'Bestätigte Fed-Entscheidung '+day(confirmed.date)+' · '+names[confirmed.action],date:confirmed.date,url:confirmed.url};
 const scheduled=fed?(markets?.meetings||[]).find(m=>m.date?.slice(0,7)===month&&m.date>=today):null;
 if(month>current&&!fed)return {state:'unknown',pending:true,label:'Zukünftiger Monat · noch keine Entscheidung'};
 if(month>current||(fed&&month>='2027-01'))return {state:'unknown',pending:month>=current,label:scheduled?'Ausstehend · FOMC-Sitzung am '+day(scheduled.date)+scheduled.date.slice(0,4):'Keine bestätigte Fed-Entscheidung'};
 const change=observation?.change;
 if(change===null||change===undefined||!Number.isFinite(Number(change)))return {state:'unknown',label:'Keine Vormonatsdaten'};
 if(month===current&&Math.abs(Number(change))<.00001)return {state:'unknown',pending:true,label:'Laufender Monat · Entscheidung noch nicht bestätigt'};
 const state=Number(change)>0?'hike':Number(change)<0?'cut':'hold';
 return {state,change:Number(change),label:'Monatlicher BIS-Leitzinsverlauf · '+names[state]+' '+Number(change).toFixed(2)+' Prozentpunkte'};
}
return {upcoming,quarter,market,marketMeeting,quarterMeetings,historyState,render};
});
