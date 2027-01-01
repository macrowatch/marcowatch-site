/* Policy heatmap: dated, same-meeting market probabilities and separate end-of-quarter bank forecasts. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.MWRateConsensus=api;})(typeof window==='undefined'?null:window,function(){
'use strict';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const f=(v,d=2)=>Number(v).toLocaleString('de-DE',{minimumFractionDigits:d,maximumFractionDigits:d});
const countries=[['USA','Fed · Zielbandmitte'],['EUR','EZB · Einlagesatz'],['JPN','BoJ · Leitzins'],['GBR','BoE · Bank Rate']];
const colors={hike:'#216940',hold:'#856818',cut:'#943c36',unknown:'#394352'};
const symbol={hike:'↑',hold:'=',cut:'↓',unknown:'—'};
const names={hike:'Erhöhung',hold:'Unverändert',cut:'Senkung',unknown:'Keine Daten'};
const quarter=d=>String(d).slice(0,4)+'-Q'+(Math.floor((Number(String(d).slice(5,7))-1)/3)+1);
function upcoming(now=new Date()){
 const y=now.getFullYear(),q=Math.floor(now.getMonth()/3);
 return Array.from({length:4},(_,i)=>{const a=q+i;return (y+Math.floor(a/4))+'-Q'+(a%4+1)});
}
function prevQuarter(q){let y=Number(q.slice(0,4)),n=Number(q.slice(-1));return n===1?(y-1)+'-Q4':y+'-Q'+(n-1)}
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
function bankValue(source,c,q){
 const v=source.rates?.[c]?.[q];
 if(typeof v!=='number'||!Number.isFinite(v)||v< -5||v>50)return null;
 if(c==='USA'){if(source.fedBasis==='upper')return v-.125;if(source.fedBasis==='midpoint')return v;return null}
 return v;
}
function bankConsensus(data,c,q){
 if(data?.schema!=='macrowatch-policy-bank-projections-v1')return null;
 const oldQ=prevQuarter(q),base=data.reference?.quarter===oldQ?data.reference.rates?.[c]:null,seen=new Set(),sources=[];
 for(const s of data.sources||[]){
  if(seen.has(s.id))continue;seen.add(s.id);
  const v=bankValue(s,c,q);if(v==null)continue;
  const old=typeof base==='number'?base:bankValue(s,c,oldQ);
  sources.push({id:s.id,name:s.name,value:v,old,raw:s.rates[c][q],date:s.evidence?.[c]?.date||s.date,url:s.evidence?.[c]?.url||s.url,basis:c==='USA'?s.fedBasis:'policy',detail:s.detail||''});
 }
 if(!sources.length)return null;
 const avg=arr=>arr.reduce((a,b)=>a+b,0)/arr.length;
 const paired=sources.filter(s=>typeof s.old==='number'),delta=paired.length?avg(paired.map(s=>s.value-s.old)):null;
 return {sources,n:sources.length,mean:avg(sources.map(s=>s.value)),delta,paired:paired.length,trend:delta===null?'unknown':delta>.005?'hike':delta<-.005?'cut':'hold'};
}
const day=d=>d?d.slice(8,10)+'.'+d.slice(5,7)+'.':'—';
const pct=(v)=>f(v,1)+'%';
const rate=v=>f(v,2)+'%';
function breakdown(p){return '↑ '+pct(p.hike)+' · = '+pct(p.hold)+' · ↓ '+pct(p.cut)}
function marketCell(m){
 if(!m?.value)return '<td class="mwr-empty"><strong>—</strong><small>'+(m?.date?day(m.date)+' · keine Kurse':'Keine Sitzung/Daten')+'</small></td>';
 const v=m.value,tip=day(v.date)+' · '+v.sources.map(s=>s.name+': '+breakdown(s.prob)+' ('+s.day+')').join(' | ');
 return '<td class="mwr-market" style="--mwr-color:'+colors[v.winner]+'" title="'+esc(tip)+'"><strong>'+symbol[v.winner]+' '+pct(v.prob[v.winner])+'</strong><small>'+day(v.date)+' · N='+v.n+'</small><div class="mwr-breakdown">↑'+f(v.prob.hike,0)+' ='+f(v.prob.hold,0)+' ↓'+f(v.prob.cut,0)+'</div></td>';
}
function bankCell(v){
 if(!v)return '<td class="mwr-empty">—</td>';
 const tip=v.sources.map(s=>s.name+': '+rate(s.value)+' ('+s.date+')').join(' | ');
 return '<td class="mwr-bank" style="--mwr-color:'+colors[v.trend]+'" title="'+esc(tip)+'"><strong>'+rate(v.mean)+'</strong><small>'+(v.delta==null?'Δ —':symbol[v.trend]+' '+(v.delta>0?'+':'')+Math.round(v.delta*100)+' BP')+' · N='+v.n+(v.paired!==v.n?' · ΔN='+v.paired:'')+'</small></td>';
}
function sourcesList(banks,quarters){
 return countries.map(([c,name])=>{
  const rows=(banks?.sources||[]).filter(s=>quarters.some(q=>bankValue(s,c,q)!=null));
  if(!rows.length)return '';
  return '<h4>'+esc(name)+'</h4><table class="mwr-detail"><thead><tr><th>Institut · Stand</th>'+quarters.map(q=>'<th>'+esc(q)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(s=>{const url=s.evidence?.[c]?.url||s.url,date=s.evidence?.[c]?.date||s.date;return '<tr><th><a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(s.name)+'</a><small>'+esc(date)+'</small></th>'+quarters.map(q=>{const v=bankValue(s,c,q);return '<td>'+(v==null?'—':rate(v))+'</td>'}).join('')+'</tr>'}).join('')+'</tbody></table>';
 }).join('');
}
function render(markets,banks,now=new Date()){
 const qs=upcoming(now),today=now.toISOString().slice(0,10),ms=markets?.schema==='macrowatch-fed-meetings-v2'?(markets.meetings||[]).filter(x=>x.date>=today).map(x=>market(x,now)).filter(Boolean):[],next=ms[0];
 const all=qs.map(q=>marketMeeting(markets,q,now));
 const oldBank=(banks?.sources||[]).filter(s=>now-Date.parse(s.date)>90*86400000),bankTrouble=(banks?.sources||[]).filter(s=>s.directCheck==='failed');
 let out='<div class="mwr-block"><div class="mwr-title">Leitzinserwartungen · kommende Quartale</div>';
 if(next)out+='<div class="mwr-next">Fed · nächste Sitzung mit Marktdaten '+day(next.date)+' <b style="color:var(--text)">'+names[next.winner]+' '+pct(next.prob[next.winner])+'</b> · '+breakdown(next.prob)+' · N='+next.n+'</div>';
 else out+='<div class="mwr-alert">Keine aktuellen Fed-Wahrscheinlichkeiten verfügbar.</div>';
 if(bankTrouble.length)out+='<div class="mwr-alert">ALARM · Bank-Direktabruf gestört: '+esc(bankTrouble.map(s=>s.name).join(', '))+'</div>';
 if(oldBank.length)out+='<div class="mwr-alert">Ältere Bankprognosen (&gt;90 Tage): '+esc(oldBank.map(s=>s.name).join(', '))+'</div>';
 out+='<div class="mwr-scroll"><table class="mwr-table"><thead><tr><th></th>'+qs.map(q=>'<th>'+esc(q.replace('-',' · '))+'</th>').join('')+'</tr></thead><tbody><tr><th>Fed · Ø Markt<small>letzte Zinsentscheidung je Quartal</small></th>'+all.map(marketCell).join('')+'</tr>'+countries.map(([c,name])=>'<tr><th>'+esc(name)+'<small>Ø Bankprognose</small></th>'+qs.map(q=>bankCell(bankConsensus(banks,c,q))).join('')+'</tr>').join('')+'</tbody></table></div>';
 out+='<div class="mwr-note">Markt: ↑ Erhöhung · = unverändert · ↓ Senkung <b>bei der angegebenen Sitzung</b>, nicht im ganzen Quartal. Banken: erwarteter Zinssatz am Quartalsende; Δ in Basispunkten zum Vorquartal (gleiche Quellen), N = Anzahl. Marktpreise ≠ Bankprognosen.</div>';
 out+='<details class="mwr-details"><summary>Marktquellen &amp; alle Sitzungen</summary><div class="mwr-scroll"><table class="mwr-detail"><thead><tr><th>Sitzung / Quelle</th><th>↑ Erhöhung</th><th>= Unverändert</th><th>↓ Senkung</th></tr></thead><tbody>'+ms.map(m=>'<tr class="mwr-average"><th>'+esc(m.date)+' · Ø (N='+m.n+')</th><td>'+pct(m.prob.hike)+'</td><td>'+pct(m.prob.hold)+'</td><td>'+pct(m.prob.cut)+'</td></tr>'+m.sources.map(v=>'<tr><th>'+esc(v.name)+'<small>Stand '+esc(v.day)+'</small></th><td>'+pct(v.prob.hike)+'</td><td>'+pct(v.prob.hold)+'</td><td>'+pct(v.prob.cut)+'</td></tr>').join('')).join('')+'</tbody></table></div><div class="mwr-note">Gleichgewicht je verfügbarer Handelsplatz; je Markt nur letzter Tagesstand, auf 100% normiert. Das Futures-Modell verteilt seine Masse auf benachbarte Szenarien; fehlende Handelsplätze werden nicht als 0 gewertet. <a href="https://predictionmarketspicks.com/tools/fed-rate-tracker/divergence" target="_blank" rel="noopener noreferrer">PredictionMarketsPicks · CC BY 4.0</a> · <a href="https://www.federalreserve.gov/newsevents/pressreleases/monetary20261112a.htm" target="_blank" rel="noopener noreferrer">Offizieller FOMC-Kalender</a>.</div></details>';
 out+='<details class="mwr-details"><summary>Bankprognosen · Einzelwerte und Originalquellen</summary><div class="mwr-scroll">'+sourcesList(banks,qs)+'</div><div class="mwr-note">Fed-Werte auf Zielbandmitte umgerechnet (Obergrenze minus 0,125 PP); EZB-Einlagesatz. Stand der Veröffentlichung je Quelle, fehlende Quartale bleiben leer.</div></details></div>';
 return out;
}
return {upcoming,quarter,prevQuarter,market,marketMeeting,bankConsensus,bankValue,render};
});
