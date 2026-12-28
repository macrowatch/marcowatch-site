'use strict';
(() => {
  const $=id=>document.getElementById(id);
  const el=(tag,text,cls)=>{const a=document.createElement(tag);if(text!==undefined)a.textContent=text;if(cls)a.className=cls;return a};
  const directions={ab:'Abwärts',seit:'Seitwärts',auf:'Aufwärts'};
  const dclass={ab:'bad',seit:'muted',auf:'good'};
  const pct=x=>Number.isFinite(x)?(x*100).toLocaleString('de-DE',{minimumFractionDigits:1,maximumFractionDigits:1})+' %':'–';
  const usd=x=>Number.isFinite(x)?x.toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2})+' USD':'–';
  const day=d=>d?new Date(d+'T12:00:00Z').toLocaleDateString('de-DE',{timeZone:'UTC'}):'–';
  const time=d=>d?new Date(d).toLocaleString('de-DE',{timeZone:'Europe/Berlin',dateStyle:'short',timeStyle:'short'})+' Uhr':'–';
  let data=null,selected=null,loading=false,connectionError=false,page=0; const pageSize=100;
  const validNumber=(v,lo,hi)=>typeof v==='number'&&Number.isFinite(v)&&v>=lo&&v<=hi;
  const dateOK=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x);
  const dir=x=>Object.hasOwn(directions,x);
  function valid(a){
    const full=a?.schema==='macrowatch-modell61-v2';
    if((!full&&a?.schema!=='macrowatch-modell61-v1')||!['live','archive','blocked','partial'].includes(a.status)||!dateOK(a.asof)||!dateOK(a.attempt_date)||!Number.isFinite(Date.parse(a.checked_at))||!Array.isArray(a.items)||!Array.isArray(a.selected)||!Array.isArray(a.observation))return false;
    if(['live','partial'].includes(a.status)&&(!Number.isFinite(Date.parse(a.generated_at))||!Number.isFinite(Date.parse(a.entry_deadline))||Date.parse(a.generated_at)>=Date.parse(a.entry_deadline)))return false;
    if(full){
      if(!a.universe||!Array.isArray(a.missing)||a.universe.total!==a.checked||a.universe.evaluated!==a.items.length||a.universe.unavailable!==a.missing.length||a.checked!==a.items.length+a.missing.length||new Set(a.missing).size!==a.missing.length||!['Nasdaq','S&P 500','Russell 2000'].every(k=>{const x=a.universe.markets?.[k];return x&&Number.isInteger(x.members)&&Number.isInteger(x.evaluated)&&x.evaluated>=0&&x.evaluated<=x.members}))return false;
      const covered=Object.values(a.universe.markets).every(x=>x.evaluated>=.8*x.members);
      if(a.status!=='blocked'&&(a.status==='live')!==covered)return false;
    }else if(a.checked!==70||a.items.length!==70)return false;
    const m=new Map();
    for(const i of a.items){
      if(!i||typeof i.ticker!=='string'||!/^[A-Z0-9][A-Z0-9.-]{0,13}$/.test(i.ticker)||m.has(i.ticker)||!dir(i.trend)||!['Modellidee','Abwarten'].includes(i.status))return false;
      for(const h of ['5','20','60']){
        const f=i.forecast?.[h];if(!f||!dir(f.richtung)||!dateOK(f.ziel)||!['ab','seit','auf'].every(k=>validNumber(f.p?.[k],0,1))||Math.abs(f.p.ab+f.p.seit+f.p.auf-1)>0.0001)return false;
      }
      if(i.status==='Modellidee'){
        const t=i.handel;if(!t||!['Open','Limit'].includes(t.einstieg)||!validNumber(t.gewinnwahrscheinlichkeit,.6,1)||!validNumber(t.fuellwahrscheinlichkeit,.25,1)||!validNumber(t.stoppabstand,0,Infinity)||!validNumber(t.zielabstand,0,Infinity)||!dateOK(t.termin)||!dateOK(t.spaetester_ausstieg))return false;
      }else if(i.handel!==null||typeof i.grund!=='string')return false;
      m.set(i.ticker,i);
    }
    const count=a.items.filter(i=>i.status==='Modellidee').length;
    return a.qualified===count&&a.selected.length===Math.min(5,count)&&a.observation.length===Math.min(5,a.items.length-count)&&new Set(a.selected).size===a.selected.length&&new Set(a.observation).size===a.observation.length&&a.selected.every(t=>m.get(t)?.status==='Modellidee')&&a.observation.every(t=>m.get(t)?.status==='Abwarten');
  }
  function live(){return Boolean(data&&!connectionError&&data.schema==='macrowatch-modell61-v2'&&data.status==='live'&&Date.now()<Date.parse(data.entry_deadline))}
  function item(t){return data?.items.find(i=>i.ticker===t)}
  $('theme').onclick=()=>{const r=document.documentElement;r.dataset.theme=r.dataset.theme==='light'?'dark':'light';try{localStorage.setItem('macrowatch-theme',r.dataset.theme)}catch{}};
  function renderStatus(){
    const a=data,ok=live();
    if(!a){$('state').textContent='Nicht verfügbar';$('state').className='state-chip stale';$('statusText').textContent='Es ist noch kein verifizierter Modellstand verfügbar. Keine aktuellen Handelsideen.';return}
    $('asof').textContent=day(a.asof);
    $('state').textContent=ok?'Aktueller Modellstand':a.status==='archive'||a.schema==='macrowatch-modell61-v1'?'Historischer Modelltest':a.status==='partial'?'Teilweise bewertbar':a.status==='blocked'||connectionError?'Neue Bewertung ausstehend':'Abgelaufener Modellstand';
    $('state').className='state-chip '+(ok?'live':'stale');
    $('statusText').textContent=ok?'Verifizierte Modellbewertung der letzten abgeschlossenen US-Sitzung. Neue Handelsideen stammen ausschließlich aus dem Modell.':
      a.status==='partial'?'Vollständige Mitgliederliste geprüft, aber weniger als 80 % eines Marktes bewertbar. Keine Handelsfreigabe.':a.status==='archive'||a.schema==='macrowatch-modell61-v1'?'Historische Auswertung des '+day(a.asof)+' mit dem neuen Modell. Noch kein aktueller Live-Stand – die unten angezeigten Beobachtungen sind keine aktuellen Handelssignale.':
      'Keine gültige aktuelle Handelsfreigabe. '+(a.status==='blocked'?'Für den '+day(a.attempt_date)+' war keine vollständige neue Bewertung verfügbar. ':'')+'Letzter geprüfter Modellstand: '+day(a.asof)+'.';
    if(connectionError)$('statusText').textContent+=' Datenabruf momentan gestört.';
    $('checkedAt').textContent='Letzte Prüfung: '+time(a.checked_at)+' (Berlin)';
    $('deadline').textContent=a.entry_deadline?(ok?'Gültig bis US-Eröffnung: ':'Abgelaufen / gültig gewesen bis: ')+time(a.entry_deadline)+' (Berlin)':'Archiv · keine aktuelle Gültigkeit';
    $('checked').textContent=a.checked;
    $('evaluated').textContent=a.items.length;
    $('marketCoverage').textContent=a.universe?Object.entries(a.universe.markets).map(([k,v])=>k+': '+v.evaluated+' / '+v.members).join(' · ')+' · '+a.universe.unavailable+' ohne ausreichende Daten. Indexnähe: SPY-/IWM-Bestände; Überschneidungen einmal gezählt.':'Historischer 70-Aktien-Test; Vollmarkt-Screening eingerichtet, erster aktueller Lauf steht aus.';
    $('qualified').textContent=ok?a.qualified:a.qualified+' (nicht freigegeben)';
    $('watchcount').textContent=a.observation.length;
    $('long').textContent=ok&&a.selected.length?a.selected.join(' · '):'Abwarten';
    $('tradeDate').textContent=ok?day(a.asof):'Keine aktuelle Freigabe';
    $('watchLabel').textContent=ok||a.status==='partial'?'Beobachtung – keine Handelsfreigabe':'Historische Beobachtung · '+day(a.asof)+' · keine Handelsfreigabe';
  }
  function row(t,trade){
    const i=item(t),f=i.forecast['5'];const b=el('button',undefined,'model-row');b.type='button';b.dataset.ticker=t;b.setAttribute('aria-pressed',String(t===selected));
    const a=el('span');a.append(el('b',t),el('small','Trend: '+directions[i.trend]));
    const z=el('span',undefined,'row-end');z.append(el('b',trade?pct(i.handel.gewinnwahrscheinlichkeit):directions[f.richtung],trade?'good':dclass[f.richtung]),el('small',trade?'Kalibrierte Gewinnwahrsch.':pct(f.p[f.richtung])+' Klassenwahrsch.'));
    b.append(a,z);b.onclick=()=>choose(t,true);return b;
  }
  function renderLists(){
    if(!data)return;
    $('trades').replaceChildren(...(live()&&data.selected.length?data.selected.map(t=>row(t,true)):[el('p',live()?'Kein qualifizierter Handelsplan – Abwarten.':'Kein aktuelles Handelssignal. Historische Ideen sind nicht mehr zur Ausführung freigegeben.','empty')]));
    $('watches').replaceChildren(...(data.observation.length?data.observation.map(t=>row(t,false)):[el('p','Keine weiteren Beobachtungswerte.','empty')]));
    $('symbols').replaceChildren(...[...data.items.map(i=>i.ticker),...(data.missing||[])].map(t=>{const o=el('option');o.value=t;return o}));
  }
  function probability(f,k){
    const r=el('div',undefined,'probline '+({ab:'down',seit:'side',auf:'up'})[k]);r.append(el('span',directions[k]),el('b',pct(f.p[k])));const bar=el('span',undefined,'probbar'),fill=el('i');fill.style.width=(100*f.p[k])+'%';bar.append(fill);r.append(bar);return r;
  }
  function metric(label,value){const d=el('div');d.append(el('small',label),el('strong',value));return d}
  function renderDetail(){
    const i=item(selected),body=$('detailBody');
    if(!i){$('detailTitle').textContent='Einzelanalyse';$('detailSub').textContent='Wähle eine Aktie oder gib einen Ticker ein.';$('detailTag').hidden=true;body.replaceChildren();return}
    $('detailTitle').textContent=i.ticker;$('detailSub').textContent='Modellstand '+day(data.asof)+' · Trend: '+directions[i.trend];$('detailTag').hidden=false;
    const runnable=live()&&data.selected.includes(i.ticker);
    $('detailTag').textContent=runnable?'Modellidee':live()?'Beobachtung / Abwarten':'Historische Bewertung';
    $('detailTag').className='state-chip '+(runnable?'live':'stale');
    const g=el('div',undefined,'forecast-grid');
    for(const h of ['5','20','60']){
      const f=i.forecast[h],c=el('div',undefined,'forecast-cell');c.append(el('small',h+' Handelstage · bis '+day(f.ziel)),el('h3',directions[f.richtung],dclass[f.richtung]),...['ab','seit','auf'].map(k=>probability(f,k)));g.append(c);
    }
    const p=el('div',undefined,'plan');
    if(runnable&&i.handel){
      const a=i.handel;p.append(el('b','Modell-Handelsplan · nur Simulation'),el('p','Nächste Sitzung '+day(a.termin)+' · spätestens bis '+day(a.spaetester_ausstieg), 'muted'));
      const z=el('div',undefined,'plan-grid');z.append(metric('Einstieg',a.einstieg==='Open'?'Eröffnung':'Limit '+usd(a.limit)),metric('Stop-Abstand',usd(a.stoppabstand)),metric('Ziel-Abstand',usd(a.zielabstand)),metric('Gewinnwahrsch. (kalibriert)',pct(a.gewinnwahrscheinlichkeit)),metric('Füllwahrsch.',pct(a.fuellwahrscheinlichkeit)),metric('Erwarteter Nettoertrag',pct(a.netto_erwartung)));p.append(z,el('p','Stop und Ziel sind Abstände vom tatsächlichen Ausführungskurs.','explain'));
    }else{
      p.append(el('b','Keine aktuelle Handelsfreigabe'),el('p',!live()?'Historischer Modellstand – nicht als neue Handelsidee verwenden.':i.grund||'Nicht unter den freigegebenen Tagesideen.','explain'));
    }
    body.replaceChildren(g,p);
    document.querySelectorAll('.model-row').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.ticker===selected)));
  }
  function choose(t,focus=false){
    if(!item(t))return;selected=t;$('q').value=t;$('hint').textContent='';renderDetail();
    if(focus){$('detail').focus({preventScroll:true});$('detail').scrollIntoView({block:'start',behavior:'smooth'})}
  }
  function allRows(){
    if(!data)return;
    const h=$('horizon').value,s=el('div',undefined,'all-scroll'),table=el('table'),head=el('thead'),hr=el('tr');
    const cols=['Aktie','Trend','Prognose','Klassenwahrsch.','Handelsstatus'];cols.forEach(c=>hr.append(el('th',c)));head.append(hr);table.append(head);
    const tbody=el('tbody');const pages=Math.max(1,Math.ceil(data.items.length/pageSize));page=Math.min(page,pages-1);
    $('pageInfo').textContent=(page+1)+' / '+pages;$('prevPage').disabled=page===0;$('nextPage').disabled=page>=pages-1;
    [...data.items].sort((a,b)=>a.ticker.localeCompare(b.ticker)).slice(page*pageSize,(page+1)*pageSize).forEach(i=>{
      const r=el('tr'),f=i.forecast[h],td=el('td'),b=el('button',i.ticker);b.type='button';b.onclick=()=>choose(i.ticker,true);td.append(b);r.append(td);
      const vals=[directions[i.trend],directions[f.richtung],pct(f.p[f.richtung]),live()&&data.selected.includes(i.ticker)?'Modellidee':'Abwarten'];
      vals.forEach((v,j)=>{const t=el('td',v,j===0?dclass[i.trend]:j===1?dclass[f.richtung]:'');t.dataset.label=cols[j+1];r.append(t)});tbody.append(r);
    });table.append(tbody);s.append(table);$('allRows').replaceChildren(s);
  }
  $('horizon').onchange=allRows;$('prevPage').onclick=()=>{page=Math.max(0,page-1);allRows()};$('nextPage').onclick=()=>{page++;allRows()};
  $('search').onsubmit=e=>{e.preventDefault();const t=$('q').value.trim().toUpperCase();if(item(t))choose(t,true);else $('hint').textContent=data?.missing?.includes(t)?'Aktie im Universum, aber heute keine ausreichenden Modelldaten.':data?'Dieser Ticker ist nicht im derzeit geprüften Aktienuniversum.':'Noch keine Modelldaten geladen.'};
  function draw(){renderStatus();renderLists();if(data&&(!selected||!item(selected)))selected=data.selected[0]||data.observation[0]||data.items[0]?.ticker;renderDetail();allRows()}
  async function refresh(){
    if(loading)return;loading=true;$('refresh').disabled=true;
    try{
      const urls=['modellwahl61.json','../docs/handel/modellwahl61.json'];
      // Prefer the canonical docs feed, but also check the normal relative file.
      const res=await Promise.all(urls.map(async path=>{try{const r=await fetch(path,{cache:'no-store',signal:AbortSignal.timeout(12000)});if(!r.ok)return null;const a=await r.json();return valid(a)?a:null}catch{return null}}));
      const candidates=res.filter(Boolean).sort((a,b)=>b.asof.localeCompare(a.asof)||Date.parse(b.checked_at)-Date.parse(a.checked_at));
      if(!candidates.length)throw Error('Keine gültigen Modelldaten');
      const next=candidates[0];if(!data||next.asof>data.asof||next.asof===data.asof&&Date.parse(next.checked_at)>=Date.parse(data.checked_at)){data=next;connectionError=false}else connectionError=true;
    }catch{connectionError=true}finally{loading=false;$('refresh').disabled=false;draw()}
  }
  $('refresh').onclick=refresh;
  refresh();setInterval(()=>{if(!document.hidden)refresh()},120000);
  setInterval(()=>{if(data&&!document.hidden)draw()},60000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
})();
