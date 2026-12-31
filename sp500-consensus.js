/* MacroWatch · equal-weight S&P 500 year-end target consensus.
 * Independent source ledger: no market prices, model signals or invented revisions.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root&&root.document)api.start(root);
})(typeof window==='undefined'?null:window,function(){
  'use strict';
  const SCHEMA='macrowatch-sp500-consensus-v1';
  const fmt=(n,d=0)=>Number(n).toLocaleString('de-DE',{minimumFractionDigits:d,maximumFractionDigits:d});
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
  const validUrl=s=>{try{return new URL(s).protocol==='https:'}catch(e){return false}};
  const validTarget=n=>Number.isInteger(n)&&n>=1000&&n<=50000;
  const yearOk=y=>Number.isInteger(y)&&y>=2026&&y<=2100;
  const MAX_CHECK_AGE=3*60*60*1000, MAX_MARKET_CHECK_AGE=60*60*1000;
  const priceOk=n=>typeof n==='number'&&Number.isFinite(n)&&n>0&&n<1000000;
  const timeOk=s=>typeof s==='string'&&Number.isFinite(Date.parse(s))&&/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(s);
  const timeDE=s=>timeOk(s)?new Date(s).toLocaleString('de-DE',{timeZone:'Europe/Berlin',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'})+' Uhr (Berlin)':'—';
  function validate(p){
    if(!p||p.schema!==SCHEMA||!Array.isArray(p.banks)||p.banks.length!==14||!Array.isArray(p.events)||!Array.isArray(p.archive))throw Error('Ungültiger Konsens-Datensatz');
    const ids=new Set(p.banks.map(b=>b.id));
    if(ids.size!==14||p.banks.some(b=>!b.id||!b.name))throw Error('Research-Teams ungültig');
    const seen=new Set();
    for(const e of p.events){
      if(!yearOk(e.year)||!ids.has(e.bank)||!validTarget(e.target)||!validDate(e.sourceDate)||!validUrl(e.url)||!e.source||!Number.isFinite(Date.parse(e.recordedAt)))throw Error('Ungültiger Prognosebeleg');
      const k=[e.year,e.bank,e.sourceDate,e.target].join('|');
      if(seen.has(k))throw Error('Doppelter Prognosebeleg');
      seen.add(k);
    }
    for(const a of p.archive){
      if(!yearOk(a.year)||!validUrl(a.url)||Object.keys(a.targets||{}).length!==14||[...ids].some(k=>!validTarget(a.targets[k])))throw Error('Ungültiger Archivstand');
    }
    if(!p.lastReview||!timeOk(p.lastReview.at))throw Error('Fehlender Prüfzeitpunkt');
    const review=p.lastReview;
    if(review.checks!==undefined){
      if(!['complete','partial','failed'].includes(review.status)||!Array.isArray(review.checks))throw Error('Ungültiger Quellenprüfstatus');
      const checked=new Set();
      for(const c of review.checks){
        const id=c.year+'|'+c.bank;
        if(!yearOk(c.year)||!ids.has(c.bank)||checked.has(id)||!['checked','unverified'].includes(c.status)||typeof c.note!=='string'||!c.note.trim()||(c.status==='checked'&&!validUrl(c.url))||(c.url!==undefined&&!validUrl(c.url)))throw Error('Ungültiger Einzelprüfstatus');
        checked.add(id);
      }
    }
    if(review.lastCompleteAt!==undefined){
      if(!review.lastCompleteAt||typeof review.lastCompleteAt!=='object'||Array.isArray(review.lastCompleteAt)||Object.entries(review.lastCompleteAt).some(([y,t])=>!yearOk(Number(y))||!timeOk(t)||Date.parse(t)>Date.parse(review.at)))throw Error('Ungültige vollständige Prüfzeit');
    }
    return p;
  }
  function stats(values){
    const v=values.slice().sort((a,b)=>a-b),n=v.length;
    return n?{n,mean:v.reduce((a,b)=>a+b,0)/n,median:(v[(n-1)>>1]+v[n>>1])/2,min:v[0],max:v[n-1]}:{n:0,mean:null,median:null,min:null,max:null};
  }
  function years(p){return [...new Set([...p.events.map(e=>e.year),...p.archive.map(a=>a.year)])].sort((a,b)=>b-a)}
  function summarize(p,year){
    const ar=p.archive.find(a=>a.year===year);
    const events=p.events.filter(e=>e.year===year).map((e,i)=>({...e,i})).sort((a,b)=>a.sourceDate.localeCompare(b.sourceDate)||Date.parse(a.recordedAt)-Date.parse(b.recordedAt)||a.i-b.i);
    if(!events.length&&ar){
      const rows=p.banks.map(b=>({...b,target:ar.targets[b.id],source:ar.source,url:ar.url,date:null,delta:null}));
      return {year,archive:ar,rows,points:[],revisions:[],...stats(rows.map(r=>r.target))};
    }
    const latest=new Map(), points=[], revisions=[];
    for(let i=0;i<events.length;){
      const date=events[i].sourceDate;
      while(i<events.length&&events[i].sourceDate===date){
        const e=events[i++],old=latest.get(e.bank);
        if(!old||old.target!==e.target){revisions.push({...e,delta:old?e.target-old.target:null});latest.set(e.bank,{...e,delta:old?e.target-old.target:null});}
      }
      const s=stats([...latest.values()].map(e=>e.target));
      if(s.n===p.banks.length&&(!points.length||points.at(-1).mean!==s.mean||points.at(-1).min!==s.min||points.at(-1).max!==s.max))points.push({date,...s});
    }
    const rows=p.banks.map(b=>{const e=latest.get(b.id);return {...b,target:e?.target??null,source:e?.source??null,url:e?.url??null,date:e?.sourceDate??null,delta:e?.delta??null}});
    return {year,archive:null,rows,points,revisions,...stats(rows.filter(r=>r.target!=null).map(r=>r.target))};
  }
  function sourceHealth(p,s,loadError=false,now=Date.now()){
    if(!p)return {level:loadError?'alarm':'loading',title:loadError?'ALARM · Konsensdaten nicht erreichbar':'Konsensdaten werden geladen …',detail:loadError?'Automatischer Neuabruf in 5 Minuten. Keine Kursziele verfügbar.':'',checks:[],n:0};
    const r=p.lastReview, age=now-Date.parse(r.at), checks=p.banks.map(b=>{
      const c=(r.checks||[]).find(x=>x.year===s.year&&x.bank===b.id);
      return {...b,status:c?.status==='checked'?'checked':'unverified',note:c?.note||'Kein aktueller Einzelprüfnachweis',url:c?.url};
    });
    const n=checks.filter(c=>c.status==='checked').length, missing=checks.filter(c=>c.status!=='checked').map(c=>c.name);
    const last='Letzter veröffentlichter Prüflauf: '+timeDE(r.at);
    const full=r.lastCompleteAt?.[s.year], fullLabel=full?'Letzte vollständige Prüfung: '+timeDE(full):'Noch keine vollständige automatische Prüfung nachgewiesen.';
    const base={checks,n,last,fullLabel,chartDate:full?.slice(0,10)||s.points.at(-1)?.date};
    if(loadError)return {...base,level:'alarm',title:'ALARM · Datenabruf fehlgeschlagen',detail:'Letzter geladener Stand; Verbindung, Datenformat oder Veröffentlichung fehlerhaft. '+last};
    if(s.archive)return {...base,level:'archive',title:'Archiv · keine laufende Überwachung',detail:'Historische Ausgangsliste; automatische Prüfung gilt nur für aktive Zieljahre.'};
    const reasons=[];
    if(age< -5*60*1000)reasons.push('Prüfzeitpunkt liegt in der Zukunft');
    else if(age>=MAX_CHECK_AGE)reasons.push('Seit mindestens 3 Stunden kein neuer Prüflauf veröffentlicht');
    if(r.status==='failed')reasons.push('Letzter Prüflauf fehlgeschlagen');
    if(!Array.isArray(r.checks))reasons.push('Stündliche Einzelprüfung noch nicht bestätigt');
    if(n!==14)reasons.push(n+'/14 Quellenprüfungen erfolgreich; offen: '+missing.join(', '));
    if(s.n!==14)reasons.push(s.n+'/14 gültige Jahresendziele');
    if(n===14&&s.n===14&&(!full||full!==r.at))reasons.push('Vollständiger Prüfnachweis fehlt');
    if(r.status!=='complete'&&n===14)reasons.push('Prüflauf nicht vollständig bestätigt');
    if(reasons.length)return {...base,level:'alarm',title:'ALARM · Quellenprüfung nicht vollständig/aktuell',detail:reasons.join(' · ')+'. '+last+'. '+fullLabel};
    return {...base,level:'ok',title:'Quellenprüfung aktuell · 14/14 Teams',detail:last+'. Stündliche Suche nach neuen öffentlichen Jahresendzielen; unveränderte Ziele bleiben bestehen.',chartDate:r.at.slice(0,10)};
  }
  function healthMarkup(h){
    return '<div class="mwcs-health mwcs-health-'+h.level+'" role="'+(h.level==='alarm'?'alert':'status')+'"><strong>'+esc(h.title)+'</strong>'+(h.detail?'<div>'+esc(h.detail)+'</div>':'')+'</div>';
  }
  function validateMarket(p){
    if(!p||p.schema!=='macrowatch-sp500-market-v1'||!['ok','failed','initial'].includes(p.status)||!timeOk(p.checkedAt)||!Array.isArray(p.history))throw Error('Ungültiger Kursdatensatz');
    const q=p.quote;
    if(q){
      if(q.symbol!=='^GSPC'||!priceOk(q.value)||!timeOk(q.at)||!validDate(q.date)||!validUrl(q.url)||!q.source||Date.parse(q.at)>Date.parse(p.checkedAt)+5*60*1000)throw Error('Ungültiger S&P-500-Kurs');
    }else if(p.status!=='failed')throw Error('S&P-500-Kurs fehlt');
    let last='';
    for(const x of p.history){
      if(!validDate(x.date)||!priceOk(x.close)||x.date<=last||(q&&x.date>=q.date))throw Error('Ungültiger historischer Börsenkurs');
      last=x.date;
    }
    if(p.session&&(!timeOk(p.session.start)||!timeOk(p.session.end)||Date.parse(p.session.start)>=Date.parse(p.session.end)))throw Error('Ungültige Handelssitzung');
    return p;
  }
  function marketHealth(p,loadError=false,now=Date.now()){
    if(!p)return {level:loadError?'alarm':'loading',title:loadError?'ALARM · S&P-500-Kurs nicht erreichbar':'S&P-500-Kurs wird geladen …',detail:loadError?'Kein bestätigter Kurs verfügbar.':''};
    const t=Date.parse(p.checkedAt),q=p.quote,qt=q?Date.parse(q.at):0;
    let reason='';
    if(loadError)reason='Kursdatei konnte nicht geladen werden';
    else if(p.status==='failed')reason='Automatischer Quellenabruf fehlgeschlagen';
    else if(p.status==='initial')reason='Erster automatischer Kursabruf noch nicht bestätigt';
    else if(now-t>MAX_MARKET_CHECK_AGE||t>now+5*60*1000)reason='Seit mindestens einer Stunde kein aktueller Quellenabruf bestätigt oder Prüfzeit ungültig';
    else if(!q||qt>now+5*60*1000||now-qt>5*86400000)reason='Gemeldeter Kurs fehlt oder ist veraltet';
    else if(p.session&&now>=Date.parse(p.session.start)+MAX_MARKET_CHECK_AGE&&now<=Date.parse(p.session.end)&&now-qt>MAX_MARKET_CHECK_AGE)reason='Während der gemeldeten Handelssitzung kein neuer Kurs seit mindestens einer Stunde';
    return {level:reason?'alarm':'ok',title:reason?'ALARM · S&P-500-Kursprüfung':'Kursabruf aktuell',detail:(reason?reason+'. ':'')+'Letzter Abruf: '+timeDE(p.checkedAt)+(p.note?' · '+p.note:'')};
  }
  function quoteGap(mean,value){return priceOk(mean)&&priceOk(value)?{points:mean-value,pct:(mean/value-1)*100}:null}
  function marketPoints(p,firstDate){
    if(!p?.quote)return [];
    return [...p.history.filter(x=>x.date>=firstDate).map(x=>({date:x.date,value:x.close,kind:'Tagesschluss'})),...(p.quote.date>=firstDate?[{date:p.quote.date,value:p.quote.value,kind:'Letzter gemeldeter Kurs'}]:[])];
  }
  const signed=(n,d=2)=>(n>0?'+':'')+fmt(n,d);
  function quoteMarkup(market,s){
    const q=market?.quote,g=s&&!s.archive&&s.n===14&&q?quoteGap(s.mean,q.value):null;
    return '<div class="mwcs-quote"><div class="mwcs-small">S&amp;P 500 · letzter Kurs</div><div class="mwcs-quote-value">'+(q?fmt(q.value,2)+' P.':'—')+'</div><div class="mwcs-small">'+(q?'<a target="_blank" rel="noopener noreferrer" href="'+esc(q.url)+'">'+esc(q.source)+' · ^GSPC</a> · '+esc(timeDE(q.at)):'Kein bestätigter Kurs')+'</div>'+(g?'<div class="mwcs-gap">Konsens vs. Kurs: '+signed(g.points)+' P. ('+signed(g.pct)+' %)</div>':'')+'</div>';
  }
  function quarterSnapshots(points){
    const q=new Map();
    for(const p of points){const dt=new Date(p.date+'T00:00:00Z'),k=dt.getUTCFullYear()+' Q'+(Math.floor(dt.getUTCMonth()/3)+1);q.set(k,{quarter:k,...p})}
    return [...q.values()];
  }
  const dateDE=s=>s?new Date(s+'T00:00:00Z').toLocaleDateString('de-DE',{timeZone:'UTC'}):'—';
  function chart(summary,checkDate,big=false,market=null){
    const pts=summary.points;
    if(!pts.length)return '<p class="mwcs-empty">'+(summary.archive?'Historische Ausgangsliste · keine belegte Revisionszeitreihe.':'Noch kein vollständiger, vergleichbarer 14/14-Konsens.')+'</p>';
    const W=big?840:520,H=big?330:190,left=big?70:56,right=16,top=15,bottom=37;
    const day=s=>Date.parse(s+'T00:00:00Z');
    const start=day(pts[0].date),last=day(pts.at(-1).date),consensusEnd=Math.max(last,validDate(checkDate)?day(checkDate):last);
    const marketPts=marketPoints(market,pts[0].date);
    const end=Math.max(consensusEnd,marketPts.length?day(marketPts.at(-1).date):start,start+86400000);
    const vals=[...pts.map(p=>p.mean),...marketPts.map(p=>p.value)];let lo=Math.min(...vals),hi=Math.max(...vals);const margin=Math.max(35,(hi-lo)*.15);lo=Math.floor((lo-margin)/25)*25;hi=Math.ceil((hi+margin)/25)*25;
    const x=t=>left+(t-start)/(end-start)*(W-left-right),y=v=>top+(hi-v)/(hi-lo)*(H-top-bottom);
    let path='M'+x(start).toFixed(2)+' '+y(pts[0].mean).toFixed(2);
    for(let i=1;i<pts.length;i++)path+=' H'+x(day(pts[i].date)).toFixed(2)+' V'+y(pts[i].mean).toFixed(2);
    path+=' H'+x(consensusEnd).toFixed(2);
    let grid='';
    for(let i=0;i<=4;i++){const value=lo+(hi-lo)*i/4,yy=y(value);grid+='<line x1="'+left+'" x2="'+(W-right)+'" y1="'+yy+'" y2="'+yy+'" stroke="var(--line,#344257)" stroke-dasharray="3 4"/><text x="'+(left-6)+'" y="'+(yy+4)+'" text-anchor="end">'+fmt(value)+'</text>';}
    const ticks=[start,Math.round((start+end)/2/86400000)*86400000,end].filter((v,i,a)=>i===0||v>a[i-1]+43200000);
    const labels=ticks.map((t,i)=>'<text x="'+x(t)+'" y="'+(H-13)+'" text-anchor="'+(i===0?'start':i===ticks.length-1?'end':'middle')+'">'+new Date(t).toLocaleDateString('de-DE',{timeZone:'UTC',day:'2-digit',month:'2-digit',year:'2-digit'})+'</text>').join('');
    const dots=pts.map(p=>'<circle cx="'+x(day(p.date))+'" cy="'+y(p.mean)+'" r="'+(big?4:3)+'" fill="var(--accent,#74d4c4)" stroke="var(--metric,#0e1727)" stroke-width="1"><title>'+esc(dateDE(p.date)+' · '+fmt(p.mean,2)+' Punkte · '+p.n+'/14')+'</title></circle>').join('');
    const marketPath=marketPts.map((p,i)=>(i?'L':'M')+x(day(p.date)).toFixed(2)+' '+y(p.value).toFixed(2)).join(' ');
    const marketDots=marketPts.map((p,i)=>'<circle cx="'+x(day(p.date))+'" cy="'+y(p.value)+'" r="'+(i===marketPts.length-1?(big?5:4):(big?3:2))+'" fill="var(--cs-price,#5297ef)"><title>'+esc(dateDE(p.date)+' · '+p.kind+' · '+fmt(p.value,2)+' Punkte')+'</title></circle>').join('');
    const marketVisual=marketPts.length?'<path class="mwcs-market-line" d="'+marketPath+'" stroke="var(--cs-price,#5297ef)" stroke-width="2.5" fill="none" stroke-linejoin="round"/>'+marketDots:'';
    const legend='<div class="mwcs-legend"><span><i class="mwcs-key-consensus"></i> Bankenkonsens</span>'+(marketPts.length?'<span><i class="mwcs-key-price"></i> S&amp;P 500 (Tageskurse / letzter Kurs)</span>':'')+'</div>';
    return legend+'<svg class="mwcs-svg" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="S&amp;P 500 · Bankenkonsens und tatsächlicher Indexkurs"><title>Historischer Konsens und tatsächliche Kurse, Indexpunkte</title>'+grid+labels+'<path d="'+path+'" stroke="var(--accent,#74d4c4)" stroke-width="2.5" fill="none" stroke-linejoin="round"/>'+dots+marketVisual+'</svg>';
  }
  function start(w){
    const d=w.document;let payload=null,loadError=false,activeYear=null,mode='chronology',lastPanel=null,renderedKey='',dataVersion=0,loading=false,market=null,marketError=false,marketVersion=0,marketLoading=false;
    const css=`
      #mwSp500Consensus, #mwcsDialog{--cs-border:var(--metric-line,#26334a);--cs-price:#5297ef;color:var(--text,#edf3ff);font:inherit}
      #mwSp500Consensus{grid-column:1/-1;min-width:0;height:auto!important;max-height:none!important;padding:12px!important;display:block}
      #mwSp500Consensus .mwcs-head{display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap}
      #mwSp500Consensus .mwcs-title{font-size:14px;font-weight:650;color:var(--text)}
      #mwSp500Consensus .mwcs-main-values,#mwcsDialog .mwcs-main-values{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:10px 0}
      #mwSp500Consensus .mwcs-quote,#mwcsDialog .mwcs-quote{min-width:0;border-left:1px solid var(--cs-border);padding-left:10px;overflow-wrap:anywhere}
      #mwSp500Consensus .mwcs-quote-value,#mwcsDialog .mwcs-quote-value{font-size:clamp(17px,3vw,26px);font-weight:750;color:var(--cs-price);line-height:1.15;letter-spacing:-.03em}
      #mwSp500Consensus .mwcs-gap,#mwcsDialog .mwcs-gap{font-size:11px;line-height:1.4;margin-top:3px;font-weight:650}
      #mwSp500Consensus .mwcs-legend,#mwcsDialog .mwcs-legend{display:flex;flex-wrap:wrap;gap:4px 12px;line-height:1.4;font-size:11px;margin:6px 0}
      .mwcs-legend i{display:inline-block;width:16px;height:3px;border-radius:4px;vertical-align:middle}
      .mwcs-key-consensus{background:var(--accent,#74d4c4)} .mwcs-key-price{background:var(--cs-price,#5297ef)}
      #mwSp500Consensus .mwcs-value,#mwcsDialog .mwcs-value{font-size:27px;font-weight:750;line-height:1.15;letter-spacing:-.03em;color:var(--accent)}
      #mwSp500Consensus .mwcs-small,#mwcsDialog .mwcs-small{font-size:11px;color:var(--muted);line-height:1.4}
      #mwSp500Consensus .mwcs-health,#mwcsDialog .mwcs-health{border:1px solid var(--cs-border);border-radius:8px;padding:8px 10px;margin:9px 0;font-size:11px;line-height:1.45;overflow-wrap:anywhere}
      #mwSp500Consensus .mwcs-health strong,#mwcsDialog .mwcs-health strong{display:block;font-size:12px;margin-bottom:2px}
      #mwSp500Consensus .mwcs-health-alarm,#mwcsDialog .mwcs-health-alarm{border:2px solid #e86666;background:rgba(193,44,55,.12)}
      #mwSp500Consensus .mwcs-health-alarm strong,#mwcsDialog .mwcs-health-alarm strong{color:var(--bad,#e86666)}
      #mwSp500Consensus .mwcs-health-ok,#mwcsDialog .mwcs-health-ok{border-color:var(--accent,#43a58e)}
      #mwSp500Consensus .mwcs-health-ok strong,#mwcsDialog .mwcs-health-ok strong{color:var(--accent,#43a58e)}
      #mwSp500Consensus .mwcs-check{display:block;font-size:10px;color:var(--muted);margin-top:3px}
      #mwSp500Consensus .mwcs-check-bad{color:var(--bad,#e86666);font-weight:650}
      #mwSp500Consensus .mwcs-summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin:9px 0}
      #mwSp500Consensus .mwcs-stat{padding:7px;border:1px solid var(--cs-border);border-radius:8px;min-width:0}
      #mwSp500Consensus .mwcs-stat strong{font-size:14px;display:block;white-space:nowrap;font-variant-numeric:tabular-nums}
      #mwSp500Consensus select,#mwSp500Consensus button,#mwcsDialog button{font:inherit;font-size:12px;color:var(--text);background:var(--control);border:1px solid var(--control-line);border-radius:7px;padding:5px 8px;cursor:pointer}
      #mwSp500Consensus .mwcs-tools{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:8px 0}
      #mwSp500Consensus button[aria-pressed=true]{border-color:var(--accent);color:var(--accent)}
      #mwSp500Consensus .mwcs-chart{width:100%;margin:2px 0 4px;line-height:0}
      .mwcs-svg{width:100%;height:auto;max-height:none!important;display:block;color:var(--muted)}
      .mwcs-svg text{fill:currentColor;font:11px system-ui,sans-serif}
      #mwSp500Consensus .mwcs-empty{color:var(--muted);font-size:12px;line-height:1.5;padding:12px 0}
      #mwSp500Consensus details{border-top:1px solid var(--cs-border);padding-top:8px;margin-top:8px}
      #mwSp500Consensus summary{cursor:pointer;font-size:12px;font-weight:650;color:var(--accent)}
      #mwSp500Consensus .mwcs-table-wrap{overflow:auto;max-width:100%;margin-top:7px}
      #mwSp500Consensus table{width:100%;border-collapse:collapse;font-size:11px;line-height:1.4}
      #mwSp500Consensus th,#mwSp500Consensus td{padding:7px 4px;border-bottom:1px solid var(--cs-border);text-align:left;vertical-align:top}
      #mwSp500Consensus td:nth-child(2),#mwSp500Consensus th:nth-child(2){text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
      #mwSp500Consensus a{color:var(--accent);text-decoration:underline}
      #mwSp500Consensus .mwcs-up{color:var(--accent)} #mwSp500Consensus .mwcs-down{color:var(--bad)}
      #mwcsDialog{width:min(94vw,900px);max-width:900px;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:16px}
      #mwcsDialog::backdrop{background:rgba(0,0,0,.65)}
      #mwcsDialog .mwcs-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}
      @media(max-width:420px){#mwSp500Consensus{padding:9px!important}#mwSp500Consensus .mwcs-value{font-size:20px}#mwSp500Consensus .mwcs-stat{padding:5px}#mwSp500Consensus .mwcs-stat strong{font-size:12px}}
    `;
    const style=d.createElement('style');style.textContent=css;d.head.appendChild(style);
    function defaultYear(){const ys=years(payload);return ys.find(y=>!payload.archive.some(a=>a.year===y)&&summarize(payload,y).n===14)??ys[0]}
    function table(s,h){
      const rows=s.rows.slice().sort((a,b)=>(b.target??-1)-(a.target??-1)||a.name.localeCompare(b.name));
      return '<div class="mwcs-table-wrap"><table><thead><tr><th>Research-Team</th><th>Ziel</th><th>Revision / Quelle</th></tr></thead><tbody>'+rows.map(r=>{
        const delta=r.delta==null?'':(r.delta>0?'+':'')+fmt(r.delta)+' P.';
        const c=h.checks.find(c=>c.id===r.id);
        const verification=s.archive?'':'<span class="mwcs-check '+(c?.status==='checked'?'':'mwcs-check-bad')+'">'+(c?.status==='checked'?'Geprüft':'Prüfung offen')+(c?.note?' · '+esc(c.note):'')+(c?.url?' · <a target="_blank" rel="noopener noreferrer" href="'+esc(c.url)+'">Prüfquelle</a>':'')+'</span>';
        return '<tr><td>'+esc(r.name)+'</td><td>'+(r.target==null?'—':fmt(r.target))+'</td><td>'+(delta?'<span class="'+(r.delta<0?'mwcs-down':'mwcs-up')+'">'+esc(delta)+'</span> · ':'')+(r.url?'<a target="_blank" rel="noopener noreferrer" href="'+esc(r.url)+'">'+esc(r.date?dateDE(r.date):'Ausgangsliste')+'</a>':'Kein Beleg')+verification+'</td></tr>';
      }).join('')+'</tbody></table></div>';
    }
    function render(panel,force=false){
      if(payload&&!years(payload).includes(activeYear))activeYear=defaultYear();
      const s=payload?summarize(payload,activeYear):null,h=sourceHealth(payload,s,loadError),mh=marketHealth(market,marketError);
      const key=[dataVersion,marketVersion,activeYear,mode,loadError,h.level,h.title,h.detail,mh.level,mh.detail].join(':');
      if(!force&&panel===lastPanel&&renderedKey===key)return;
      const wasOpen=panel.querySelector('details')?.open??false;
      lastPanel=panel;renderedKey=key;
      if(!payload){panel.innerHTML='<div class="mwcs-title">S&amp;P 500 · Wall-Street-Konsens</div>'+healthMarkup(h)+quoteMarkup(market,null)+healthMarkup(mh);return;}
      const checked=h.chartDate,last=s.points.at(-1);
      const opts=years(payload).map(y=>'<option value="'+y+'" '+(y===activeYear?'selected':'')+'>'+y+(payload.archive.some(a=>a.year===y)?' · Ausgangsliste':' · Jahresende')+'</option>').join('');
      const q=quarterSnapshots(s.points);
      const quarter='<div class="mwcs-table-wrap"><table><thead><tr><th>Revisionsquartal</th><th>Letzter belegter Konsens</th><th>Quellenstand</th></tr></thead><tbody>'+q.map(p=>'<tr><td>'+esc(p.quarter)+'</td><td>'+fmt(p.mean,2)+'</td><td>'+dateDE(p.date)+'</td></tr>').join('')+'</tbody></table></div>';
      panel.innerHTML='<div class="mwcs-head"><div><div class="mwcs-title">S&amp;P 500 · Wall-Street-Konsens</div><div class="mwcs-small">Jahresendziel '+activeYear+' · gleichgewichtet</div></div><label class="mwcs-small">Zieljahr <select data-cs-year aria-label="Zieljahr">'+opts+'</select></label></div>'
      +'<div class="mwcs-main-values"><div><div class="mwcs-small">Bankenkonsens</div><div class="mwcs-value">'+(s.n?fmt(s.mean,2)+' P.':'—')+'</div><div class="mwcs-small">'+s.n+'/14 Research-Teams'+(s.archive?' · '+esc(s.archive.label):last?' · vollständig seit '+dateDE(s.points[0].date):' · vorläufig, nicht vergleichbar')+'</div></div>'+quoteMarkup(market,s)+'</div>'
      +'<div class="mwcs-summary"><div class="mwcs-stat"><small class="mwcs-small">Median</small><strong>'+(s.n?fmt(s.median):'—')+'</strong></div><div class="mwcs-stat"><small class="mwcs-small">Niedrigstes Ziel</small><strong>'+(s.n?fmt(s.min):'—')+'</strong></div><div class="mwcs-stat"><small class="mwcs-small">Höchstes Ziel</small><strong>'+(s.n?fmt(s.max):'—')+'</strong></div></div>'
      +(!s.archive?'<div class="mwcs-tools"><button data-cs-mode="chronology" aria-pressed="'+(mode==='chronology')+'">Revisionen</button><button data-cs-mode="quarters" aria-pressed="'+(mode==='quarters')+'">Quartale</button><button data-cs-zoom aria-label="Konsenschart vergrößern">⤢</button></div>':'')
      +healthMarkup(h)+healthMarkup(mh)+'<div class="mwcs-chart">'+(mode==='quarters'&&!s.archive&&q.length?quarter:chart(s,checked,false,market))+'</div>'
      +'<div class="mwcs-small">'+(s.archive?'Historischer Vergleich; keine aktualisierte Jahresendprognose.':'Bankenkonsens: Stufenlinie. S&amp;P 500: belegte Tagesschlusskurse und letzter gemeldeter Kurs. Quartale zeigen Revisionsstände, keine Quartalskursziele.')+'</div>'
      +'<details '+(wasOpen?'open':'')+'><summary>Alle 14 Prognosen &amp; Quellen</summary>'+table(s,h)+'</details>';
      panel.querySelector('[data-cs-year]')?.addEventListener('change',e=>{activeYear=Number(e.target.value);mode='chronology';render(panel,true)});
      panel.querySelectorAll('[data-cs-mode]').forEach(b=>b.addEventListener('click',()=>{mode=b.dataset.csMode;render(panel,true)}));
      panel.querySelector('[data-cs-zoom]')?.addEventListener('click',()=>zoom(s,checked,h));
      if(d.getElementById('mwcsDialog')?.open)zoom(s,checked,h);
    }
    function zoom(s,checked,h){
      let dialog=d.getElementById('mwcsDialog');
      if(!dialog){dialog=d.createElement('dialog');dialog.id='mwcsDialog';d.body.appendChild(dialog);}
      dialog.innerHTML='<div class="mwcs-head"><strong>S&amp;P 500 · Konsens '+s.year+'</strong><button type="button" data-cs-close>Schließen</button></div>'+healthMarkup(h)+healthMarkup(marketHealth(market,marketError))+quoteMarkup(market,s)+chart(s,checked,true,market)+'<p class="mwcs-small">Indexpunkte · Kursquelle Yahoo Finance · Jahresendziele sind keine Tagesprognosen.</p>';
      dialog.querySelector('[data-cs-close]').addEventListener('click',()=>dialog.close());
      if(!dialog.open)dialog.showModal();
    }
    function mount(){
      const host=d.querySelector('.country .usa-face-a');
      if(!host)return;
      let panel=host.querySelector('#mwSp500Consensus');
      if(!panel){panel=d.createElement('section');panel.id='mwSp500Consensus';panel.className='metric';host.prepend(panel)}
      render(panel);
    }
    async function load(){
      if(loading)return;loading=true;
      const ctrl=new w.AbortController(), timeout=w.setTimeout(()=>ctrl.abort(),15000);
      try{
        const endpoint=new URL('https://macrowatch.github.io/marcowatch-site/sp500-consensus.json');
        endpoint.searchParams.set('ts',String(Date.now()));
        const r=await w.fetch(endpoint.href,{cache:'no-store',signal:ctrl.signal});
        if(!r.ok)throw Error('HTTP '+r.status);
        const next=validate(await r.json());
        if(JSON.stringify(payload)!==JSON.stringify(next)){payload=next;dataVersion++;if(activeYear==null)activeYear=defaultYear();}
        loadError=false;
      }catch(e){loadError=true;console.warn('S&P 500-Konsens:',e.message)}
      finally{w.clearTimeout(timeout);loading=false;mount()}
    }
    async function loadMarket(){
      if(marketLoading)return;marketLoading=true;
      const ctrl=new w.AbortController(), timeout=w.setTimeout(()=>ctrl.abort(),15000);
      try{
        const endpoint=new URL('https://macrowatch.github.io/marcowatch-site/sp500-market.json');
        endpoint.searchParams.set('ts',String(Date.now()));
        const res=await w.fetch(endpoint.href,{cache:'no-store',signal:ctrl.signal});
        if(!res.ok)throw Error('HTTP '+res.status);
        const next=validateMarket(await res.json());
        if(JSON.stringify(market)!==JSON.stringify(next)){market=next;marketVersion++;}
        marketError=false;
      }catch(e){marketError=true;console.warn('S&P 500 Kurs:',e.message)}
      finally{w.clearTimeout(timeout);marketLoading=false;mount()}
    }
    function init(){
      let queued=false;
      new w.MutationObserver(()=>{if(!queued){queued=true;w.requestAnimationFrame(()=>{queued=false;mount()})}}).observe(d.body,{subtree:true,childList:true});
      mount();load();loadMarket();w.setInterval(load,5*60*1000);w.setInterval(loadMarket,5*60*1000);w.setInterval(mount,60*1000);
      d.addEventListener('visibilitychange',()=>{if(!d.hidden){load();loadMarket()}});
    }
    if(d.readyState==='loading')d.addEventListener('DOMContentLoaded',init,{once:true});else init();
  }
  return {validate,stats,years,summarize,quarterSnapshots,chart,sourceHealth,healthMarkup,validateMarket,marketHealth,quoteGap,marketPoints,start};
});
