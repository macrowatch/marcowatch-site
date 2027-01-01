/* MacroWatch US CPI forecast consensus - public research forecasts only. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root&&root.document)api.start(root);})(typeof window==='undefined'?null:window,function(){
'use strict';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>n.toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2});
const quarter=/^20\d{2}-Q[1-4]$/;
const metricLabels={cpi_q:'CPI · Quartal (YoY)',cpi_annual:'CPI · Jahresdurchschnitt',cpi_year_open:'CPI · Jahreswert (Basis offen)',cpi_month:'CPI · Monat (YoY)',pce_q:'PCE · Quartal (YoY)',core_pce_q:'Kern-PCE · Quartal (YoY)',core_pce_end:'Kern-PCE · Jahresende',core_pce_annual:'Kern-PCE · Jahresdurchschnitt',core_cpi_annual:'Kern-CPI · Jahresdurchschnitt',core_cpi_end:'Kern-CPI · Jahresende'};
const datePattern=/^20\d{2}-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?$/;
const validValue=v=>typeof v==='number'&&Number.isFinite(v)&&v>=-20&&v<=50;
const validDate=d=>datePattern.test(d)&&Number.isFinite(Date.parse(d));
const validPeriod=(m,p)=>m.endsWith('_q')?quarter.test(p):m.endsWith('_month')?/^20\d{2}-(0[1-9]|1[0-2])$/.test(p):/^20\d{2}$/.test(p);
const metricKey=(m,p)=>m==='cpi_q'?p:m+'|'+p;
const labelKey=k=>{if(quarter.test(k))return k.slice(-2)+' · CPI';const [m,p]=k.split('|');return (metricLabels[m]||m)+(p.includes('-')?' · '+p:'')};
function validRecord(r){return validDate(r.date)&&new URL(r.url).protocol==='https:'&&(!r.evidence||['primary','secondary'].includes(r.evidence))}
function validate(p){
 if(!p||p.schema!=='macrowatch-us-cpi-consensus-v1'||!Number.isFinite(Date.parse(p.checkedAt))||!Array.isArray(p.sources)||p.sources.length<2)throw Error('Ungültige Inflationsdaten');
 const seen=new Set();
 for(const s of p.sources){
  if(typeof s.id!=='string'||seen.has(s.id)||typeof s.name!=='string'||!['verified','uncertain','failed'].includes(s.check)||!Array.isArray(s.releases)||(s.observations!=null&&!Array.isArray(s.observations))||(!s.releases.length&&!s.observations?.length&&(s.check==='verified'||typeof s.note!=='string'||!s.note.trim()))||(s.evidenceUrl!=null&&new URL(s.evidenceUrl).protocol!=='https:'))throw Error('Ungültige Quelle');
  seen.add(s.id);
  for(const r of s.releases)if(!validRecord(r)||!r.quarters||!Object.keys(r.quarters).length||Object.entries(r.quarters).some(([k,v])=>!quarter.test(k)||!validValue(v)))throw Error('Ungültige Quartalsprognose');
  for(const r of s.observations||[])if(!validRecord(r)||!Object.hasOwn(metricLabels,r.metric)||r.metric==='cpi_q'||!validPeriod(r.metric,r.period)||!validValue(r.value))throw Error('Ungültige Zusatzprognose');
  if(s.releases.some((r,i)=>i>0&&r.date<s.releases[i-1].date.slice(0,r.date.length)))throw Error('Ungeordnete Veröffentlichung');
 }
 return p;
}
const keysFor=year=>[1,2,3,4].map(q=>year+'-Q'+q);
function order(a,b){return a.date.localeCompare(b.date)||String(a.recordedAt||'').localeCompare(String(b.recordedAt||''))}
function records(s){return [...s.releases.flatMap(r=>Object.entries(r.quarters).map(([period,value])=>({...r,metric:'cpi_q',period,value,key:period}))),...(s.observations||[]).map(r=>({...r,key:metricKey(r.metric,r.period) }))].sort(order)}
function years(p){return [...new Set(p.sources.flatMap(s=>records(s).map(r=>Number(r.period.slice(0,4)))))].sort((a,b)=>a-b)}
function latest(s,year){return Object.fromEntries(records(s).filter(r=>r.period.startsWith(String(year))).map(r=>[r.key,r]))}
function stats(key,rows){
 const values=rows.filter(s=>s.values[key]).map(s=>({...s.values[key],name:s.name,id:s.id,check:s.check}));
 const n=values.length,numbers=values.map(r=>r.value);
 return {quarter:key,key,label:labelKey(key),values,n,mean:n?numbers.reduce((a,b)=>a+b,0)/n:null,min:n?Math.min(...numbers):null,max:n?Math.max(...numbers):null};
}
function summarize(p,year){
 const keys=keysFor(year);
 const rows=p.sources.map(s=>{const values=latest(s,year),r=Object.values(values).sort(order).at(-1);return {...s,...r,values,quarters:Object.fromEntries(Object.entries(values).filter(([k])=>quarter.test(k)).map(([k,v])=>[k,v.value]))}}).filter(s=>Object.keys(s.values).length);
 const other=[...new Set(rows.flatMap(r=>Object.keys(r.values)))].filter(k=>!keys.includes(k)).sort((a,b)=>Object.keys(metricLabels).indexOf(a.split('|')[0])-Object.keys(metricLabels).indexOf(b.split('|')[0])||a.localeCompare(b));
 return {rows,points:keys.map(k=>stats(k,rows)),groups:other.map(k=>stats(k,rows)),cpiCount:rows.filter(r=>Object.values(r.values).some(v=>v.metric.startsWith('cpi_'))).length};
}
function revisions(p,year){
 const state=new Map(),changes=[],points=[];
 const events=p.sources.flatMap(s=>records(s).filter(r=>r.period.startsWith(String(year))).map(r=>({s,r}))).sort((a,b)=>order(a.r,b.r));
 for(const {s,r} of events){
  const before=state.get(s.id)||{},old=before[r.key],items=[];
  if(old&&old.value!==r.value){const change={date:r.date,recordedAt:r.recordedAt,name:s.name,id:s.id,quarter:r.key,metric:r.metric,period:r.period,old:old.value,value:r.value,delta:r.value-old.value,url:r.url};items.push(change);changes.push(change)}
  state.set(s.id,{...before,[r.key]:r});
  const vintage=r.date+(r.recordedAt?'|'+r.recordedAt:'');
  let point=points.at(-1);
  if(point?.key!==vintage){point={key:vintage,date:r.date,n:0,means:{},counts:{},cohorts:{},changes:[],cohort:[]};points.push(point)}
  point.changes.push(...items);point.n=state.size;point.cohort=[...state.keys()].sort();
  const keys=[...new Set([...state.values()].flatMap(Object.keys))];
  for(const k of keys){const cohort=[...state.entries()].filter(([,v])=>v[k]);point.counts[k]=cohort.length;point.cohorts[k]=cohort.map(([id])=>id).sort();point.means[k]=cohort.reduce((sum,[,v])=>sum+v[k].value,0)/cohort.length}
 }
 // Avoid duplicate flat steps for unrelated metrics: the chart filters vintages for each key.
 return {changes,points};
}
function warning(p,s,failed,now=Date.now()){
 if(!p)return failed?'ALARM · Datenabruf fehlgeschlagen':'';
 const notes=[];
 if(failed)notes.push('Datenabruf fehlgeschlagen');
 if(now-Date.parse(p.checkedAt)>72*3600000||Date.parse(p.checkedAt)>now+300000)notes.push('Quellenprüfung nicht aktuell');
 const uncertain=s.rows.filter(x=>x.check!=='verified'||Object.values(x.values).some(v=>v.evidence==='secondary')||now-Date.parse(x.date.length===7?x.date+'-01':x.date)>90*86400000);
 if(uncertain.length)notes.push('Aktualität/Beleg offen: '+uncertain.map(x=>x.name).join(', '));
 if(s.rows.length<p.sources.length)notes.push('Keine Prognose zum gewählten Jahr: '+(p.sources.length-s.rows.length)+'/'+p.sources.length);
 if(s.points.every(p=>p.n<3))notes.push('Wenige vergleichbare CPI-Quartalswerte');
 const missed=p.sources.filter(x=>x.checkedAt&&now-Date.parse(x.checkedAt)>72*3600000);if(missed.length)notes.push('Quellenprüfung überfällig: '+missed.length+'/'+p.sources.length);
 const directFailed=p.sources.filter(x=>x.directCheck==='failed');if(directFailed.length)notes.push('Direktabruf gestört: '+directFailed.map(x=>x.name).join(', '));
 return notes.length?'ALARM · '+notes.join(' · '):'';
}
function chart(s,history={changes:[]}){
 const pts=s.points,w=360,h=183,left=54,right=24,top=18,bottom=40,valid=pts.filter(p=>p.n);
 if(!valid.length)return '<div class="mwi-muted">Keine CPI-Quartalswerte für dieses Jahr.</div>';
 const low=Math.floor(Math.min(...valid.map(p=>p.min))*2)/2,high=Math.max(low+1,Math.ceil(Math.max(...valid.map(p=>p.max))*2)/2);
 const y=v=>top+(high-v)*(h-top-bottom)/(high-low),x=i=>left+i*(w-left-right)/3;
 let out='<svg viewBox="0 0 360 183" width="100%" role="img" aria-label="Durchschnitt der US CPI Quartalsprognosen">';
 for(let i=0;i<=4;i++){const v=low+(high-low)*i/4,yy=y(v);out+='<line x1="'+left+'" x2="'+(w-right)+'" y1="'+yy+'" y2="'+yy+'" stroke="currentColor" opacity=".14"/><text x="34" y="'+(yy+3)+'" font-size="9" text-anchor="end" fill="currentColor">'+v.toLocaleString('de-DE',{maximumFractionDigits:2})+'%</text>'}
 pts.forEach((p,i)=>{
  const xx=x(i),prev=pts[i-1];
  if(p.n&&prev?.n)out+='<polygon points="'+x(i-1)+','+y(prev.max)+' '+xx+','+y(p.max)+' '+xx+','+y(p.min)+' '+x(i-1)+','+y(prev.min)+'" fill="#36a5e8" opacity=".14"/><path d="M'+x(i-1)+' '+y(prev.mean)+' L'+xx+' '+y(p.mean)+'" fill="none" stroke="#36a5e8" stroke-width="2.6"/>';
  if(p.n){const yy=y(p.mean),tip=p.quarter+' · Ø '+fmt(p.mean)+' % · N='+p.n+'\n'+p.values.map(r=>r.name+': '+fmt(r.value)+' %'+(r.evidence==='secondary'?' (Sekundärbeleg)':'')).join('\n');out+='<g><title>'+esc(tip)+'</title><line x1="'+xx+'" x2="'+xx+'" y1="'+y(p.min)+'" y2="'+y(p.max)+'" stroke="#36a5e8" opacity=".55" stroke-width="2"/><circle cx="'+xx+'" cy="'+yy+'" r="13" fill="transparent"/><circle cx="'+xx+'" cy="'+yy+'" r="3.5" fill="#36a5e8"/><text x="'+xx+'" y="'+(yy-8)+'" text-anchor="middle" fill="currentColor" font-size="10" font-weight="600">'+fmt(p.mean)+'</text>'+(history.changes.some(c=>c.quarter===p.quarter)?'<circle cx="'+(xx+19)+'" cy="'+(yy-11)+'" r="3" fill="#f0aa43"><title>Korrektur dokumentiert</title></circle>':'')+'</g>'}
  out+='<text x="'+xx+'" y="161" text-anchor="middle" fill="currentColor" font-size="10">'+p.quarter.slice(-2)+'</text><text x="'+xx+'" y="174" text-anchor="middle" fill="currentColor" font-size="9">N='+p.n+'</text>';
 });
 return out+'</svg>';
}
const dateLabel=date=>date.length===7?date.slice(5)+'.'+date.slice(0,4):date.slice(8)+'.'+date.slice(5,7)+'.'+date.slice(0,4);
const deltaFmt=n=>(n>0?'+':'')+fmt(n)+' PP';
function quarterNames(s){return [...new Set(s.points.flatMap(p=>p.values.map(v=>v.name)))].join(' · ')}
function groupPlot(g){
 const lo=Math.min(0,Math.floor(g.min)),hi=Math.max(5,Math.ceil(g.max)),x=v=>10+260*(v-lo)/(hi-lo);
 return '<svg viewBox="0 0 280 25" width="100%" role="img" aria-label="'+esc(g.label+': Minimum '+fmt(g.min)+'%, Maximum '+fmt(g.max)+'%, Durchschnitt '+fmt(g.mean)+'%')+'"><line x1="10" x2="270" y1="8" y2="8" stroke="currentColor" opacity=".18"/><line x1="'+x(g.min)+'" x2="'+x(g.max)+'" y1="8" y2="8" stroke="#36a5e8" stroke-width="5" stroke-linecap="round" opacity=".48"/>'+g.values.map(v=>'<circle cx="'+x(v.value)+'" cy="8" r="2" fill="#87c7f1"><title>'+esc(v.name+' '+fmt(v.value)+'%')+'</title></circle>').join('')+'<circle cx="'+x(g.mean)+'" cy="8" r="4" fill="#36a5e8" stroke="currentColor" stroke-width=".5"/><text x="10" y="23" fill="currentColor" font-size="9">'+lo+'%</text><text x="270" y="23" text-anchor="end" fill="currentColor" font-size="9">'+hi+'%</text></svg>';
}
function groupCards(s,h){
 if(!s.groups.length)return '';
 return '<div class="mwi-groups">'+s.groups.map(g=>'<div class="mwi-group"><div class="mwi-head"><strong>'+esc(g.label)+'</strong><b>'+fmt(g.mean)+'% <small>'+(g.n>1?'Ø · ':'')+'N='+g.n+'</small>'+(h.changes.some(c=>c.quarter===g.key)?' <span class="mwi-pending" title="Korrektur dokumentiert">●</span>':'')+'</b></div>'+groupPlot(g)+'<div class="mwi-values">'+g.values.map(v=>'<span title="'+esc(v.name+' · '+dateLabel(v.date)+(v.evidence==='secondary'?' · Sekundärbeleg':''))+'">'+esc(v.name)+' <b>'+fmt(v.value)+'</b>'+(v.evidence==='secondary'?'*':'')+'</span>').join('')+'</div></div>').join('')+'</div>';
}
function historyChart(history,key){
 const points=history.points.filter((p,i,all)=>p.means[key]!=null&&(i===0||all[i-1].means[key]!==p.means[key]||all[i-1].counts[key]!==p.counts[key]||p.changes.some(c=>c.quarter===key)||all[i-1].cohorts[key]?.join()!==p.cohorts[key]?.join()));
 if(!points.length)return '<p>Für diese Prognose liegt noch keine Historie vor.</p>';
 const w=680,h=210,l=55,r=28,t=24,b=54;
 const low=Math.floor(Math.min(...points.map(p=>p.means[key]))*5)/5-.1,high=Math.max(low+.4,Math.ceil(Math.max(...points.map(p=>p.means[key]))*5)/5+.1);
 const x=i=>points.length===1?w/2:l+i*(w-l-r)/(points.length-1),y=v=>t+(high-v)*(h-t-b)/(high-low);
 let svg='<svg viewBox="0 0 680 210" width="100%" role="img" aria-label="Historie der veröffentlichten Konsenswerte">';
 for(let i=0;i<5;i++){const v=low+(high-low)*i/4,yy=y(v);svg+='<line x1="'+l+'" x2="'+(w-r)+'" y1="'+yy+'" y2="'+yy+'" stroke="currentColor" opacity=".14"/><text x="'+(l-7)+'" y="'+(yy+4)+'" text-anchor="end" font-size="12" fill="currentColor">'+fmt(v)+'%</text>'}
 points.forEach((p,i)=>{
  const xx=x(i),yy=y(p.means[key]),prior=points[i-1],items=p.changes.filter(c=>c.quarter===key),membership=prior&&prior.cohorts[key]?.join()!==p.cohorts[key]?.join(),color=items.length?'#f0aa43':membership?'#a1a1aa':'#36a5e8';
  if(prior)svg+='<path d="M'+x(i-1)+' '+y(prior.means[key])+' H'+xx+' V'+yy+'" stroke="#36a5e8" stroke-width="2.5" '+(membership?'stroke-dasharray="5 4" ':'')+'fill="none"/>';
  svg+='<g><title>'+esc(dateLabel(p.date)+' · Ø '+fmt(p.means[key])+'% · '+p.counts[key]+' Quellen'+(membership?' · Quellenumfang geändert':'')+'\n'+items.map(c=>c.name+': '+fmt(c.old)+' → '+fmt(c.value)+' %').join('\n'))+'</title><circle cx="'+xx+'" cy="'+yy+'" r="'+(items.length?5:3.5)+'" fill="'+color+'" stroke="currentColor" stroke-width=".6"/>';
  if(i===0||i===points.length-1||i%Math.max(1,Math.ceil(points.length/5))===0)svg+='<text x="'+xx+'" y="'+(h-24)+'" text-anchor="middle" fill="currentColor" font-size="11">'+esc(dateLabel(p.date))+'</text><text x="'+xx+'" y="'+(h-10)+'" text-anchor="middle" fill="currentColor" font-size="10">N='+p.counts[key]+'</text>';
  svg+='</g>';
 });
 return svg+'</svg><div class="mwi-muted">● Orange: Korrekturen · gestrichelt: geänderte Quellenabdeckung · N: Anzahl Quellen · nach Veröffentlichungsstand</div>';
}
function sourcesHTML(p,s,year){
 return '<div class="mwi-source-list">'+p.sources.map(r=>{const row=s.rows.find(x=>x.id===r.id),url=row?.url||r.releases.at(-1)?.url||r.evidenceUrl;return '<div class="mwi-source"><span>'+(url?'<a target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+esc(r.name)+'</a>':esc(r.name))+'</span><span class="'+(row&&r.check==='verified'?'mwi-good':'mwi-pending')+'">'+(row?(r.check==='verified'?'Enthalten':'Enthalten · prüfen'):'Kein Wert '+year)+'</span>'+(row?Object.values(row.values).map(v=>'<small><a target="_blank" rel="noopener noreferrer" href="'+esc(v.url)+'">'+esc(labelKey(v.key))+' '+fmt(v.value)+'%</a> · '+dateLabel(v.date)+(v.evidence==='secondary'?' · Sekundärbeleg':'')+(v.note?' · '+esc(v.note):'')+'</small>').join(''):'<small>'+esc(r.note||'Keine veröffentlichte Prognose für '+year)+'</small>')+'<small>'+esc(r.checkedAt?'Prüfung '+r.checkedAt.slice(0,10):'')+'</small></div>'}).join('')+'</div>';
}
function revisionTable(h,year){
 if(!h.changes.length)return '<p class="mwi-muted">Noch keine dokumentierten Korrekturen für '+year+'. Frühere Stände bleiben erhalten, soweit öffentlich nachvollziehbar.</p>';
 return '<div class="mwi-tablewrap"><table><thead><tr><th>Stand</th><th>Quelle</th><th>Prognose</th><th>Vorher → Neu</th><th>Δ</th></tr></thead><tbody>'+h.changes.slice().reverse().map(c=>'<tr><td>'+esc(dateLabel(c.date))+'</td><td><a href="'+esc(c.url)+'" target="_blank" rel="noopener noreferrer">'+esc(c.name)+'</a></td><td>'+esc(labelKey(c.quarter))+'</td><td>'+fmt(c.old)+' → '+fmt(c.value)+'%</td><td style="color:'+(c.delta>0?'#e98a74':'#5ccba3')+'">'+deltaFmt(c.delta)+'</td></tr>').join('')+'</tbody></table></div>';
}
function start(w){
 const d=w.document;let payload=null,failed=false,year=null,historyKey=null,version=0,lastPanel=null,lastKey='',loading=false,dialog=null;
 const styles=d.createElement('style');styles.textContent=`
 #mwInflationConsensus{grid-column:1/-1;min-width:0;display:flex;flex-direction:column;justify-content:center;gap:6px}
 .mwi-head{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px}
 .mwi-actions{display:flex;flex:0 0 auto;gap:5px;align-items:center}
 .mwi-btn,.mwi-select{color:inherit;background:var(--control,#18202d);border:1px solid var(--line,#4b5563);border-radius:6px;padding:4px 7px;font:inherit;cursor:pointer}
 .mwi-zoom{font-size:17px;line-height:1;min-width:31px;min-height:31px}
 .mwi-chartbtn{border:0;background:transparent;color:inherit;padding:0;cursor:zoom-in;display:block;width:100%;text-align:left}
 .mwi-chartbtn:focus-visible,.mwi-btn:focus-visible{outline:2px solid #36a5e8;outline-offset:3px}
 .mwi-muted{font-size:12px;opacity:.76;line-height:1.45}
 .mwi-source-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:7px;margin:8px 0}
 .mwi-source{padding:7px;border:1px solid var(--line,#4b5563);border-radius:6px;display:grid;grid-template-columns:1fr auto;gap:3px;align-items:start}
 .mwi-source small{grid-column:1/-1;opacity:.75;font-size:11px;overflow-wrap:anywhere}
 .mwi-groups{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,245px),1fr));gap:7px;margin:6px 0}
 .mwi-group{border:1px solid var(--line,#465063);border-radius:7px;padding:8px;font-size:12px;min-width:0}.mwi-group b{color:#36a5e8}.mwi-group small{font-weight:normal;color:inherit;opacity:.7}.mwi-range{font-size:10px;opacity:.6;margin:3px 0}.mwi-values{display:flex;flex-wrap:wrap;gap:4px 8px;font-size:11px}.mwi-values span{border-bottom:1px solid #36a5e833;padding:2px 0}.mwi-good{color:#5ccba3}.mwi-pending{color:#e9a14d}
 #mwInflationDialog{box-sizing:border-box;width:min(1050px,calc(100vw - 24px));max-width:100%;max-height:92dvh;overflow:auto;padding:20px;border:1px solid var(--line,#465063);border-radius:12px;color:var(--text,#e6edf3);background:var(--panel,#131b28);box-shadow:0 12px 60px #0008;font-family:inherit}
 #mwInflationDialog::backdrop{background:#000b}
 #mwInflationDialog .mwi-current{max-width:700px;margin:auto}
 #mwInflationDialog h2{font-size:19px;margin:0}#mwInflationDialog h3{margin:18px 0 6px;font-size:15px}
 #mwInflationDialog select{max-width:min(100%,300px)}#mwInflationDialog a,#mwInflationConsensus a{color:#36a5e8}
 .mwi-tablewrap{overflow-x:auto;max-height:340px}
 #mwInflationDialog table{width:100%;border-collapse:collapse;font-size:12px;text-align:left;white-space:nowrap}
 #mwInflationDialog td,#mwInflationDialog th{padding:8px 6px;border-bottom:1px solid var(--line,#465063)}
 #mwInflationDialog th{position:sticky;top:0;background:var(--panel,#131b28)}
 @media(max-width:600px){#mwInflationDialog{padding:12px}.mwi-source-list{grid-template-columns:1fr}#mwInflationDialog table{font-size:11px}}
 `;d.head.append(styles);
 function opts(){return payload?years(payload).map(v=>'<option value="'+v+'" '+(v===year?'selected':'')+'>'+v+'</option>').join(''):''}
 const selector=()=>'<select class="mwi-select" data-year aria-label="Prognosejahr">'+opts()+'</select>';
 function renderDialog(){
  if(!dialog?.open||!payload)return;
  const s=summarize(payload,year),h=revisions(payload,year),alert=warning(payload,s,failed),scroll=dialog.scrollTop,open=dialog.querySelector('details')?.open,keys=[...s.points,...s.groups].filter(g=>g.n).map(g=>g.key);if(!keys.includes(historyKey))historyKey=keys[0];
  dialog.innerHTML='<div class="mwi-head"><h2 id="mwi-title">USA · Inflationserwartung</h2><div class="mwi-actions">'+selector()+'<button type="button" class="mwi-btn mwi-zoom" data-close aria-label="Schließen">×</button></div></div><div class="mwi-muted">'+s.rows.length+'/'+payload.sources.length+' Quellen mit Prognosen · '+s.cpiCount+' mit CPI · Gleichgewicht je Messgröße</div>'+(alert?'<div role="status" class="mwi-pending">'+esc(alert)+'</div>':'')+'<div class="mwi-current">'+chart(s,h)+'</div><div class="mwi-muted">CPI-Quartale (YoY) · N: Quellen je Quartal · Band: Minimum–Maximum</div><div class="mwi-values">'+esc(quarterNames(s))+'</div>'+groupCards(s,h)+'<div class="mwi-muted">Separate Messgrößen und Zeiträume; kein Vermischen mit CPI-Quartalen. * Sekundärbeleg. Orange: Korrekturen.</div><div class="mwi-head"><h3>Prognoserevisionen – '+year+'</h3><select class="mwi-select" data-quarter aria-label="Prognose der Revisionshistorie">'+keys.map(k=>'<option value="'+esc(k)+'" '+(historyKey===k?'selected':'')+'>'+esc(labelKey(k))+'</option>').join('')+'</select></div>'+historyChart(h,historyKey)+'<h3>Alle dokumentierten Korrekturen ('+h.changes.length+')</h3>'+revisionTable(h,year)+'<details '+(open?'open':'')+'><summary>Alle '+payload.sources.length+' Quellen &amp; Stand ('+s.rows.length+' enthalten)</summary>'+sourcesHTML(payload,s,year)+'<div class="mwi-muted">Letzte Gesamtprüfung: '+esc(payload.checkedAt.slice(0,16).replace('T',' '))+' UTC</div></details>';
  dialog.scrollTop=scroll;
  dialog.querySelector('[data-close]').onclick=()=>dialog.close();
  dialog.querySelector('[data-year]').onchange=e=>{year=Number(e.target.value);mount();renderDialog()};
  dialog.querySelector('[data-quarter]').onchange=e=>{historyKey=e.target.value;renderDialog();dialog.querySelector('[data-quarter]').focus()};
 }
 function expand(trigger,showRevisions=false){
  if(!payload)return;
  if(!dialog){dialog=d.createElement('dialog');dialog.id='mwInflationDialog';dialog.setAttribute('aria-labelledby','mwi-title');d.body.append(dialog);dialog.addEventListener('click',e=>{if(e.target===dialog){const rect=dialog.getBoundingClientRect();if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)dialog.close()}})}
  if(dialog.open)return;
  dialog.showModal();renderDialog();dialog.querySelector('[data-close]')?.focus();if(showRevisions)dialog.querySelector('[data-quarter]')?.scrollIntoView({block:'center'});
  dialog.addEventListener('close',()=>{if(trigger.isConnected)trigger.focus()},{once:true});
 }
 function mount(){
  const host=d.querySelector('.country .usa-face-a');if(!host)return;
  let panel=host.querySelector('#mwInflationConsensus');
  if(!panel){panel=d.createElement('section');panel.id='mwInflationConsensus';panel.className='metric';const preceding=host.querySelector('#mwSp500Consensus');if(preceding)preceding.after(panel);else host.append(panel)}
  const s=payload?summarize(payload,year):{rows:[],points:[]},h=payload?revisions(payload,year):{changes:[]},alert=warning(payload,s,failed),key=[version,year,alert].join('|');
  if(lastPanel===panel&&lastKey===key)return;lastPanel=panel;lastKey=key;
  const details=panel.querySelector('details')?.open;
  panel.innerHTML='<div class="mwi-head"><div class="name">USA · Inflationserwartung</div><div class="mwi-actions">'+(opts()?selector()+'<button type="button" class="mwi-btn mwi-zoom" data-expand aria-label="Inflationschart vergrößern" title="Chart vergrößern">⤢</button>':'')+'</div></div><div class="date">'+s.rows.length+(payload?'/'+payload.sources.length:'')+' Quellen mit Prognosen</div>'+(alert?'<div role="status" style="color:#e99536;font-size:11px">'+esc(alert)+'</div>':'')+(payload?'<button type="button" class="mwi-chartbtn" data-expand aria-label="Inflationschart öffnen">'+chart(s,h)+'</button><div class="mwi-muted">CPI-Quartale · N = Quellen je Punkt</div><div class="mwi-values">'+esc(quarterNames(s))+'</div><div class="mwi-muted">Weitere Prognosen · getrennte Messgrößen (* Sekundärbeleg)</div>'+groupCards(s,h)+'<button type="button" class="mwi-btn" data-history style="font-size:11px">Prognoserevisionen · '+h.changes.length+' Korrekturen ↗</button><details '+(details?'open':'')+' style="font-size:11px"><summary>Alle '+payload.sources.length+' Quellen &amp; Stand</summary>'+sourcesHTML(payload,s,year)+'<div>Letzte Gesamtprüfung: '+esc(payload.checkedAt.slice(0,10))+'</div></details>':'<div class="date">Lade Prognosen …</div>');
  panel.querySelector('[data-year]')?.addEventListener('change',e=>{year=Number(e.target.value);mount();renderDialog()});
  panel.querySelectorAll('[data-expand]').forEach(x=>x.onclick=()=>expand(x));
  const history=panel.querySelector('[data-history]');if(history)history.onclick=()=>expand(history,true);
 }
 async function load(){if(loading)return;loading=true;const c=new w.AbortController(),timer=w.setTimeout(()=>c.abort(),15000);
 try{const r=await w.fetch(new URL('./inflation-consensus.json?ts='+Date.now(),w.location.href),{cache:'no-store',signal:c.signal});if(!r.ok)throw Error('HTTP '+r.status);payload=validate(await r.json());const ys=years(payload);if(!ys.includes(year))year=ys.includes(new Date().getFullYear())?new Date().getFullYear():ys[0];version++;failed=false;}catch(e){failed=true;console.warn('Inflationskonsens:',e.message)}finally{loading=false;w.clearTimeout(timer);mount();renderDialog()}}
 function init(){let queued=false;new w.MutationObserver(()=>{if(!queued){queued=true;w.requestAnimationFrame(()=>{queued=false;mount()})}}).observe(d.body,{childList:true,subtree:true});mount();load();w.setInterval(load,300000);w.setInterval(mount,60000)}
 if(d.readyState==='loading')d.addEventListener('DOMContentLoaded',init,{once:true});else init();
}
return {validate,years,summarize,revisions,warning,chart,groupCards,sourcesHTML,historyChart,revisionTable,start};
});
