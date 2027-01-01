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
  let data=null,selected=null,loading=false,connectionError=false,page=0;
  let directory=new Map(),ordered=[],pendingQuery=null,catalog=null; const pageSize=100;
  let screen=null;
  let ideaPage=0,chartHorizon="5";const ideaPageSize=12;
  // Match the ingestion alias rules, and accept the exchange prefixes used
  // by common quote sites. Never confuse two distinct listed share classes.
  function normalizeTicker(value){
    return String(value??'').trim().toUpperCase()
      .replace(/^(?:NASDAQ|NYSE|NYSEARCA|NYSEAMERICAN|AMEX|BATS|CBOE):\s*/,'')
      .replace(/^([A-Z0-9]+)[./ ]([A-Z])$/,'$1-$2');
  }
  const markets=['Nasdaq','S&P 500','Russell 2000','NYSE','NYSE American'];
  const reasons={short_price_history:'Zu kurze Kurshistorie für das vollständige Modell (333 Handelstage erforderlich).',price_data:'Keine ausreichend aktuellen und überprüften Kursdaten.',finra_data:'FINRA-Volumen- oder Short-Historie fehlt beziehungsweise ist zu kurz.',fundamental_data:'Erforderliche aktuelle Finanzberichte fehlen oder sind nicht nutzbar.',model_features:'Mindestens ein zwingendes Prognose- oder Handelsmerkmal fehlt.',time_limit:'Datenprüfung konnte im Zeitfenster nicht abgeschlossen werden.'};
  function validCatalog(c){
    if(c?.schema!=='macrowatch-stock-directory-v1'||!Number.isFinite(Date.parse(c.generated_at))||!c.symbols||!c.markets||Object.keys(c.markets).length!==5)return false;
    const entries=Object.entries(c.symbols),counts=Object.fromEntries(markets.map(k=>[k,0]));
    if(entries.length<2500||entries.length>12000)return false;
    for(const [t,gs] of entries){
      if(!tickerOK(t)||normalizeTicker(t)!==t||!Array.isArray(gs)||!gs.length||new Set(gs).size!==gs.length||gs.some(k=>!markets.includes(k)))return false;
      for(const k of gs)counts[k]++;
    }
    const bounds=[[2500,8500],[495,510],[1700,2200],[1000,4000],[100,1000]];
    return markets.every((k,j)=>{const a=c.markets[k];return a&&dateOK(a.asof)&&typeof a.source==='string'&&a.members===counts[k]&&a.members>=bounds[j][0]&&a.members<=bounds[j][1]});
  }
  function reindex(a){
    directory=new Map();
    for(const [t,groups] of Object.entries(catalog?.symbols||{}))directory.set(t,{ticker:t,pending:true,groups});
    for(const i of a?.items||[]){const t=normalizeTicker(i.ticker);directory.set(t,{...i,groups:directory.get(t)?.groups||[]});}
    for(const x of a?.missing||[]){const t=normalizeTicker(x);directory.set(t,{ticker:x,missing:true,detail:a.missing_details?.[x],groups:directory.get(t)?.groups||[]});}
    ordered=[...directory.values()].sort((a,b)=>a.ticker.localeCompare(b.ticker));
    $('symbols').replaceChildren(...ordered.map(i=>{const o=el('option');o.value=i.ticker;o.label=(i.pending?'Bewertung ausstehend':i.missing?'Teilbewertung / Daten fehlen':'Modellbewertung verfügbar')+(i.groups.length?' · '+i.groups.join(', '):'');return o}));
    page=0;
  }
  function tickerOK(t){return typeof t==='string'&&/^[A-Z0-9][A-Z0-9.-]{0,13}$/.test(t);}
  function currentAssessment(){return Boolean(data&&!connectionError&&data.schema==='macrowatch-modell61-v2'&&['live','partial'].includes(data.status)&&data.attempt_date===data.asof&&Date.parse(data.generated_at)<=Date.now()&&Date.now()<Date.parse(data.entry_deadline));}

  const validNumber=(v,lo,hi)=>typeof v==='number'&&Number.isFinite(v)&&v>=lo&&v<=hi;
  const dateOK=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x);
  const dir=x=>Object.hasOwn(directions,x);
  const tradeReasons=['Verkürzte Sitzung','Trend und Prognose abwärts','Kein qualifizierter Handelsplan'];
  function validForecast(f,asof){
    return f&&Object.keys(f).length===3&&['5','20','60'].every(h=>{const x=f[h];return x&&dir(x.richtung)&&dateOK(x.ziel)&&x.ziel>asof&&['ab','seit','auf'].every(k=>validNumber(x.p?.[k],0,1))&&Math.abs(x.p.ab+x.p.seit+x.p.auf-1)<=1e-5&&x.p[x.richtung]>=Math.max(x.p.ab,x.p.seit,x.p.auf)-1e-6});
  }
  function validPlan(t,asof){
    return t&&['Open','Limit'].includes(t.einstieg)&&(t.einstieg==='Open'?t.limit===null:validNumber(t.limit,0,Infinity))&&validNumber(t.gewinnwahrscheinlichkeit,.6,1)&&validNumber(t.fuellwahrscheinlichkeit,.25,1)&&validNumber(t.netto_erwartung,.002,Infinity)&&validNumber(t.stoppabstand,0,Infinity)&&validNumber(t.zielabstand,0,Infinity)&&dateOK(t.termin)&&t.termin>asof&&dateOK(t.spaetester_ausstieg)&&t.spaetester_ausstieg>=t.termin;
  }
  function validCharts(c,a,m){
    if(!c||Object.keys(c).length!==6||c.method!=='empirical-classes-v1'||!['model-input','refetched-signal-match'].includes(c.source)||!dateOK(c.reference_asof)||c.reference_asof>a.asof||c.source==='model-input'&&c.reference_asof!==a.asof||!c.stocks||!c.reference_counts||Object.keys(c.reference_counts).length!==3)return false;
    if(!['5','20','60'].every(h=>{const x=c.reference_counts[h];return x&&Object.keys(x).length===3&&['ab','seit','auf'].every(k=>Number.isInteger(x[k])&&x[k]>=100&&x[k]<=1000000)}))return false;
    const o=c.options;if(!o||Object.keys(o).length!==2||!['not_validated','research'].includes(o.status)||!Array.isArray(o.ideas)||o.ideas.length>1000)return false;
    if(o.status==='not_validated'&&o.ideas.length||o.status==='research'&&!o.ideas.length)return false;
    const ids=new Set();
    for(const v of o.ideas){
      if(!v||Object.keys(v).length!==8||typeof v.id!=='string'||!/^[A-Za-z0-9._-]{1,80}$/.test(v.id)||ids.has(v.id)||!m.has(v.ticker)||typeof v.strategy!=='string'||!v.strategy.length||v.strategy.length>80||v.quote_asof!==a.asof||!dateOK(v.expiry)||v.expiry<=a.asof)return false;ids.add(v.id);
      if(!Array.isArray(v.history)||v.history.length<2||v.history.length>61)return false;let d='';
      for(const p of v.history){if(!Array.isArray(p)||p.length!==2||!dateOK(p[0])||p[0]<=d||p[0]>a.asof||!validNumber(p[1],-1e9,1e9))return false;d=p[0]}
      if(d!==a.asof||!v.projection||!Object.keys(v.projection).length||!Object.entries(v.projection).every(([h,p])=>['5','20','60'].includes(h)&&p&&Object.keys(p).length===4&&dateOK(p.date)&&p.date>a.asof&&p.date<=v.expiry&&['low','mid','high'].every(k=>validNumber(p[k],-1e9,1e9))&&p.low<=p.mid&&p.mid<=p.high))return false;
      const p=v.plan;if(!p||Object.keys(p).length!==5||!dateOK(p.entry_date)||!dateOK(p.exit_date)||p.entry_date<=a.asof||p.exit_date<p.entry_date||p.exit_date>v.expiry||!['entry','stop','target'].every(k=>validNumber(p[k],-1e9,1e9))||!(p.stop<p.entry&&p.entry<p.target))return false;
    }
    const paper=new Set(a.paper?.ranked.slice(0,5));
    const qualified=[...m.values()].filter(i=>i.handel||paper.has(i.ticker));if(Object.keys(c.stocks).length!==qualified.length)return false;
    for(const i of qualified){
      if(!Object.hasOwn(c.stocks,i.ticker))return false;
      const x=c.stocks[i.ticker];if(x===null)continue;
      if(!x||Object.keys(x).length!==2||!Array.isArray(x.history)||x.history.length!==61||!x.projection||Object.keys(x.projection).length!==3)return false;
      let d='';for(const p of x.history){if(!Array.isArray(p)||p.length!==2||!dateOK(p[0])||p[0]<=d||p[0]>a.asof||!validNumber(p[1],1e-12,1e12))return false;d=p[0]}
      if(paper.has(i.ticker)&&x.history.at(-1)[1]<a.risk_policy.details[i.ticker].best.entry-1e-6)return false;
      if(d!==a.asof||!['5','20','60'].every(h=>{const p=x.projection[h];return p&&Object.keys(p).length===4&&p.date===i.forecast[h].ziel&&['low','mid','high'].every(k=>validNumber(p[k],1e-12,1e12))&&p.low<=p.mid&&p.mid<=p.high}))return false;
    }
    return true;
  }
  function valid(a){
    const full=a?.schema==='macrowatch-modell61-v2';
    if((!full&&a?.schema!=='macrowatch-modell61-v1')||!['live','archive','blocked','partial'].includes(a.status)||!dateOK(a.asof)||!dateOK(a.attempt_date)||!Number.isFinite(Date.parse(a.checked_at))||!Array.isArray(a.items)||!Array.isArray(a.selected)||!Array.isArray(a.observation))return false;
    if(['live','partial'].includes(a.status)&&(!Number.isFinite(Date.parse(a.generated_at))||!Number.isFinite(Date.parse(a.entry_deadline))||Date.parse(a.generated_at)>=Date.parse(a.entry_deadline)))return false;
    if(full){
      if(!a.universe||!Array.isArray(a.missing)||a.universe.total!==a.checked||a.universe.evaluated!==a.items.length||a.universe.unavailable!==a.missing.length||a.checked!==a.items.length+a.missing.length||new Set(a.missing).size!==a.missing.length||!['Nasdaq','S&P 500','Russell 2000'].every(k=>{const x=a.universe.markets?.[k];return x&&Number.isInteger(x.members)&&Number.isInteger(x.evaluated)&&x.evaluated>=0&&x.evaluated<=x.members}))return false;
      const covered=Object.values(a.universe.markets).every(x=>x.evaluated>=.8*x.members);
      if(a.status!=='blocked'&&(a.status==='live')!==covered)return false;
      if(a.release_policy!==undefined&&a.release_policy!=='individual-v1')return false;
      const extended=a.partial_method!==undefined;
      if(extended&&(a.partial_method!=='independent-v1'||a.release_policy!=='individual-v1'||!a.missing_details))return false;
      if(a.missing_details){
        if(Object.keys(a.missing_details).length!==a.missing.length)return false;
        for(const t of a.missing){
          const d=a.missing_details[t];if(!d||!Object.hasOwn(reasons,d.reason)||!(d.sessions===null||Number.isInteger(d.sessions)&&d.sessions>=1&&d.sessions<=3000)||!(d.trend===null||dir(d.trend)&&d.sessions>=21)||d.reason==='short_price_history'&&!(d.sessions>=1&&d.sessions<333))return false;
          if(extended){
            const w=d.warnings,f=d.forecast,p=d.trade,method=d.forecast_method;
            if(!Array.isArray(w)||!w.length||new Set(w).size!==w.length||w[0]!==d.reason||!w.every(x=>Object.hasOwn(reasons,x)))return false;
            if(f===null?method!==null:(!['price21-v1','meta44-partial'].includes(method)||d.sessions<21||!dir(d.trend)||method==='meta44-partial'&&d.sessions<333||!validForecast(f,a.asof)))return false;
            if(p!==null&&(!p||d.sessions<127||!['Modellidee','Abwarten'].includes(p.status)||(p.status==='Modellidee'?(p.grund!==null||!f||!validPlan(p.handel,a.asof)):(p.handel!==null||!tradeReasons.includes(p.grund)))))return false;
          }
        }
      }
    }else if(a.checked!==70||a.items.length!==70)return false;
    const m=new Map(),canonical=new Set();
    for(const i of a.items){
      if(!i||!tickerOK(i.ticker)||m.has(i.ticker)||canonical.has(normalizeTicker(i.ticker))||!dir(i.trend)||!['Modellidee','Abwarten'].includes(i.status))return false;
      canonical.add(normalizeTicker(i.ticker));
      for(const h of ['5','20','60']){
        const f=i.forecast?.[h];if(!f||!dir(f.richtung)||!dateOK(f.ziel)||!['ab','seit','auf'].every(k=>validNumber(f.p?.[k],0,1))||Math.abs(f.p.ab+f.p.seit+f.p.auf-1)>0.0001)return false;
      }
      if(!validForecast(i.forecast,a.asof))return false;
      if(i.status==='Modellidee'){
        const t=i.handel;if(!t||!['Open','Limit'].includes(t.einstieg)||!validNumber(t.gewinnwahrscheinlichkeit,.6,1)||!validNumber(t.fuellwahrscheinlichkeit,.25,1)||!validNumber(t.stoppabstand,0,Infinity)||!validNumber(t.zielabstand,0,Infinity)||!dateOK(t.termin)||!dateOK(t.spaetester_ausstieg))return false;
      }else if(i.handel!==null||typeof i.grund!=='string')return false;
      m.set(i.ticker,i);
    }
    if(full){for(const t of a.missing){const k=normalizeTicker(t);if(!tickerOK(t)||canonical.has(k))return false;canonical.add(k);}if(canonical.size!==a.checked)return false;}
    if(a.risk_policy!==undefined&&(!full||!validRisk(a.risk_policy,a,m)))return false;
    if(a.paper!==undefined){
      const p=a.paper;
      if(!p||!a.risk_policy||!a.charts||Object.keys(p).length!==4||p.method!=='paper67-v1'||p.status!=='research_only'||typeof p.regular_session!=='boolean'||!Array.isArray(p.ranked))return false;
      const expected=jointScreen(a).ranked;
      if(expected.length!==p.ranked.length||expected.some((t,j)=>t!==p.ranked[j]))return false;
    }
    if(a.charts!==undefined&&(!full||!validCharts(a.charts,a,m)))return false;
    const count=a.items.filter(i=>i.status==='Modellidee').length;
    return a.qualified===count&&a.selected.length===Math.min(5,count)&&a.observation.length===Math.min(5,a.items.length-count)&&new Set(a.selected).size===a.selected.length&&new Set(a.observation).size===a.observation.length&&a.selected.every(t=>m.get(t)?.status==='Modellidee')&&a.observation.every(t=>m.get(t)?.status==='Abwarten');
  }
  // Only public, fully evaluated rows. Older snapshots can be inspected
  // retrospectively, never recorded as prospective tests or traded.
  function jointScreen(a){
    const s={geometry:0,economic:0,trend:0,forecast:0,target:0,highest:null,ranked:[]};
    const candidates=[];
    for(const i of a.items){
      const b=a.risk_policy.details[i.ticker].best,f=i.forecast,p=f['5'].p;
      if(!b||b.crv<2)continue;
      s.geometry++;
      if(b.win==null||b.calibration_n<100)continue;
      s.highest=Math.max(s.highest??0,b.win);
      if(!(b.ev>.002&&b.fill>=.25&&b.weight>0))continue;
      s.economic++;
      if(i.trend==='ab')continue;
      s.trend++;
      if(Object.values(f).some(x=>x.richtung==='ab')||p.auf<=p.ab)continue;
      s.forecast++;
      if(a.paper?.regular_session===false||b.win<.40)continue;
      const votes=Number(i.trend==='auf')+Number(f['5'].richtung==='auf');
      if(votes===2&&b.win>=.65)s.target++;
      candidates.push({ticker:i.ticker,votes,score:b.ev*b.fill*b.weight});
    }
    candidates.sort((x,y)=>y.votes-x.votes||y.score-x.score||(x.ticker<y.ticker?-1:x.ticker>y.ticker?1:0));
    s.ranked=candidates.map(x=>x.ticker);
    return s;
  }
  function testIdeas(){
    if(!currentAssessment()||!screen)return [];
    return data.paper?.ranked??screen.ranked;
  }
  function testLabel(){
    return data?.paper?'Simulation':'Rückblickender Test';
  }
  function waitReason(i){
    const d=data.risk_policy?.details[i.ticker],b=d?.best;
    if(!currentAssessment())return 'Kein aktuelles Testfenster.';
    if(data.paper?.regular_session===false)return 'Verkürzte Sitzung. Keine neuen Testideen.';
    if(!b)return d?.state==='no_setup'?'Kein Einstiegsmuster erkannt.':
      d?.state==='no_geometry'?'Kein passender Plan mit Netto-CRV ab 2:1.':i.grund;
    if(b.win===null)return 'Weniger als 100 Kalibrierungsfälle.';
    if(b.fill<.25)return 'Geschätzte Ausführungswahrscheinlichkeit unter 25 %.';
    if(b.ev<=.002)return 'Die geschätzte Nettoerwartung liegt bei höchstens 0,20 %.';
    if(i.trend==='ab')return 'Der Abwärtstrend schließt einen Long-Test aus.';
    if(Object.values(i.forecast).some(f=>f.richtung==='ab'))return 'Mindestens eine Prognose zeigt abwärts.';
    const p=i.forecast['5'].p;
    if(p.auf<=p.ab)return 'Über fünf Tage ist Aufwärts nicht wahrscheinlicher als Abwärts.';
    if(b.win<.4)return 'Die geschätzte Gewinnchance liegt unter der Testgrenze von 40 %.';
    return i.grund;
  }
  function validRisk(r,a,m){
    if(!r||r.method!=='risk63-v1'||r.status!=='research_only'||r.min_crv!==2||r.cost!==.003||a.qualified!==0||a.selected.length||!Number.isInteger(r.legacy_blocked)||r.legacy_blocked<0||r.legacy_blocked>a.items.length||!r.details)return false;
    if([...m.values()].some(i=>i.handel||!Object.hasOwn(r.details,i.ticker))||Object.values(a.missing_details||{}).some(i=>i.trade?.handel))return false;
    const allowed=new Set([...m.keys(),...a.missing]);
    for(const [t,d] of Object.entries(r.details)){
      if(!allowed.has(t)||!d||!['no_setup','no_geometry','data_unavailable','research_only'].includes(d.state)||!Number.isInteger(d.plans)||d.plans<0||d.plans>12||(d.plans>0)!==(d.state==='research_only')||(d.best!==null)!==(d.plans>0))return false;
      const b=d.best;if(b){
        if(!['entry','stop','target'].every(k=>validNumber(b[k],1e-12,1e12))||!(b.entry>=5&&b.stop<b.entry&&b.entry<b.target))return false;
        const crv=((b.target-b.entry)/b.entry-.003)/((b.entry-b.stop)/b.entry+.003);
        if(!validNumber(b.crv,2-1e-9,Infinity)||Math.abs(b.crv-crv)>1e-7*crv||!Number.isInteger(b.calibration_n)||b.calibration_n<0||(b.win===null)!==(b.calibration_n<100)||(b.ev===null)!==(b.win===null)||b.win!==null&&!validNumber(b.win,0,1)||b.ev!==null&&!Number.isFinite(b.ev)||!validNumber(b.fill,0,1)||!validNumber(b.gain,0,Infinity)||!validNumber(b.loss,0,Infinity)||!validNumber(b.gap_risk,(b.entry-b.stop)/b.entry+.003-1e-9,Infinity)||!validNumber(b.weight,0,.05)||b.weight*b.gap_risk>.0025+1e-10)return false;
      }
      const h=d.hedge;if(h!==null&&(!h||h.status!=='research_only'||h.blocks!==12||![null,'SPY','QQQ','IWM'].includes(h.benchmark)||!validNumber(h.notional_ratio,0,.75)||(h.notional_ratio===0)!==(h.benchmark===null)||!['tail_unhedged','tail_hedged','mean_unhedged','mean_hedged'].every(k=>Number.isFinite(h[k]))))return false;
    }
    return true;
  }
  function oldCRV(a){return a&&a.stoppabstand>0?a.zielabstand/a.stoppabstand:null}
  function crvText(x){return Number.isFinite(x)?x.toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2})+':1':'–'}
  function riskOverview(){
    const p=$('riskOverview');p.replaceChildren(el('h2','Risikonetzwerk 6.3'),el('p','Freigaberegel: mindestens 2:1 nach angesetzten Kosten, positive Nettoerwartung und validierte Gewinnwahrscheinlichkeit. Positionen und Hedge werden separat bewertet.','muted'));
    if(!data)return;
    const r=data.risk_policy;
    if(!r){const old=data.items.filter(i=>i.handel),bad=old.filter(i=>!(oldCRV(i.handel)>=2));p.append(el('strong',bad.length+' von '+old.length+' Altplänen unter 2:1 · keine Freigabe','bad'),el('p','Die bisherigen Charts sind nur zur Fehleranalyse sichtbar. Die neue Risikobewertung folgt mit dem nächsten vollständigen Modelllauf.','muted'));return}
    const g=el('div',undefined,'plan-grid');
    g.append(metric('Netto-CRV ab 2:1',String(screen.geometry)),
      metric('Erwartung und Ausführung ausreichend',String(screen.economic)),
      metric('Trend nicht abwärts',String(screen.trend)),
      metric('Prognose passt zum Test',String(screen.forecast)),
      metric('Höchste geschätzte Gewinnchance',pct(screen.highest)),
      metric('Aufwärtstrend, 5 Tage aufwärts und ≥ 65 %',String(screen.target)));
    const note=el('details',undefined,'screen-rules');
    note.append(el('summary','Wie entstehen die Testideen?'),
      el('p','Die Auswahl beginnt mit vollständig bewerteten Aktien. Ein Long-Plan braucht nach 0,30 % Kosten mindestens 2:1, mindestens 100 Kalibrierungsfälle, über 0,20 % geschätzte Nettoerwartung und mindestens 25 % Ausführungswahrscheinlichkeit.'),
      el('p','Abwärtstrends und Abwärtsprognosen scheiden aus. Für fünf Handelstage muss Aufwärts wahrscheinlicher sein als Abwärts. Seitwärts kann dabei die wahrscheinlichste Klasse bleiben. Die Testgrenze liegt bei 40 % geschätzter Gewinnchance.'),
      el('p','Zuerst zählt, ob Trend und Fünf-Tage-Prognose aufwärts zeigen. Dann zählt die Nettoerwartung, gewichtet mit Ausführungswahrscheinlichkeit und modelliertem Depotanteil. Die Gewinnchance ist eine Schätzung. Das Ziel von über 65 % tatsächlich profitablen Trades ist bisher nicht belegt.'));
    p.replaceChildren(el('h2','So entscheidet das Modell'),el('p','Auswahl für '+data.items.length+' vollständige Bewertungen vom '+day(data.asof)+'.','muted'),g,note);
    if(data.paper?.regular_session===false)p.append(el('p','Verkürzte Sitzung. Keine neuen Testideen.','network-alert'));
  }
  function riskDetails(ticker,old){
    const p=el('section',undefined,'network-details risk-detail');p.append(el('h3','Rendite, Risiko & Absicherung','network-detail-heading'));
    if(old){const q=oldCRV(old);const g=el('div',undefined,'plan-grid');g.append(metric('Altes CRV (vor Kosten)',crvText(q)),metric('Erforderliches Netto-CRV','2,00:1'));p.append(g,el('p','Historischer Plan gesperrt. Der Stop-Loss ist keine garantierte Verlustgrenze.','network-alert'));return p}
    const d=data?.risk_policy?.details?.[ticker];
    if(!d){p.append(el('p','Neue Risikobewertung liegt noch nicht vor oder erforderliche Daten fehlen.','muted'));return p}
    const reason={no_setup:'Kein geeignetes Handelssignal der Setup-Teilnehmer.',no_geometry:'Kein plausibler Einstieg, Stop und Ziel mit mindestens 2:1 nach Kosten / Liquiditätsfilter.',data_unavailable:'Nicht genügend überprüfte Eingaben für das Risikonetz.',research_only:'Mathematisch geeignete Marken gefunden. Modell noch nicht für die Handelsfreigabe validiert.'};
    p.append(el('p',reason[d.state],'network-alert'));
    if(d.best){const b=d.best,g=el('div',undefined,'plan-grid');g.append(metric('Forschungs-Limit',usd(b.entry)),metric('Forschungs-Stop',usd(b.stop)),metric('Forschungs-Ziel',usd(b.target)),metric('Netto-CRV',crvText(b.crv)),metric('Gewinnwahrscheinlichkeit',b.win===null?'Keine belastbare Stichprobe':pct(b.win)),metric('Netto-Erwartungswert',pct(b.ev)),metric('Ø Gewinn (Modell)',pct(b.gain)),metric('Ø Verlust (Modell)',pct(b.loss)),metric('Risiko mit Lückenpuffer',pct(b.gap_risk)),metric('Hypothetischer Depotanteil',pct(b.weight)),metric('Füllwahrscheinlichkeit',pct(b.fill)),metric('Kalibrierungsfälle',String(b.calibration_n)));p.append(g,el('p','Nur Forschung, kein Handelssignal. Einstieg und Marken sind fest, 0,30 % Gesamtkosten angenommen; Depotanteil ist ein modellierter Höchstwert, keine Verlustgarantie.','muted'))}
    if(d.hedge){const h=d.hedge,g=el('div',undefined,'plan-grid');g.append(metric('Hedge-Referenz',h.benchmark||'Keine'),metric('Modell-Notional',pct(h.notional_ratio)),metric('Verlustschwanz ohne Hedge',pct(h.tail_unhedged)),metric('Verlustschwanz mit Hedge',pct(h.tail_hedged)),metric('Ø Szenario ohne Hedge',pct(h.mean_unhedged)),metric('Ø Szenario mit Hedge',pct(h.mean_hedged)));p.append(el('h4','Hedge-Szenario · Forschung'),g,el('p','12 historische 5-Tage-Blöcke; keine Absicherungsorder. Leihkosten und tatsächliche Ausführungsdaten fehlen.','muted'))}
    return p;
  }
  function item(t){return directory.get(normalizeTicker(t))}
  $('theme').onclick=()=>{const r=document.documentElement;r.dataset.theme=r.dataset.theme==='light'?'dark':'light';try{localStorage.setItem('macrowatch-theme',r.dataset.theme)}catch{}};
  function renderStatus(){
    const a=data,ok=currentAssessment();riskOverview();
    if(!a){$('state').textContent='Nicht verfügbar';$('state').className='state-chip stale';$('statusText').textContent='Es ist noch kein verifizierter Modellstand verfügbar. Keine aktuellen Handelsideen.';$('checked').textContent=catalog?Object.keys(catalog.symbols).length:'–';$('evaluated').textContent='–';renderCatalog();return}
    $('asof').textContent=day(a.asof);
    $('state').textContent=ok?(a.status==='partial'?'Teilabdeckung · Forschung':'Aktueller Modelltest'):connectionError?'Abruf gestört':a.status==='blocked'?'Bewertung gesperrt':'Historischer Modellstand';
    $('state').className='state-chip '+(ok?'live':'stale');
    $('statusText').textContent=!ok?'Keine neuen Testideen. Die letzte Bewertung bleibt zur Kontrolle sichtbar.':
      !screen?'Historische Handelspläne sind gesperrt.':
      (a.paper?'Gemeinsame Prüfung von Trend, Prognose und Risiko. ':'Rückblickende Prüfung des letzten Modellstands. ')+
      (screen.highest!==null&&screen.highest<.65?'Kein Plan erreicht 65 % geschätzte Gewinnchance. ':'')+
      'Die Testideen haben keine Handelsfreigabe.';
    $('checkedAt').textContent='Letzte Prüfung: '+time(a.checked_at)+' (Berlin)';
    $('deadline').textContent=a.entry_deadline?(currentAssessment()?'Signal-Zeitfenster bis (keine Freigabe): ':'Signal-Zeitfenster endete: ')+time(a.entry_deadline)+' (Berlin)':'Archiv · keine aktuelle Gültigkeit';
    $('checked').textContent=a.schema==='macrowatch-modell61-v2'?a.checked:(catalog?Object.keys(catalog.symbols).length:a.checked);
    $('evaluated').textContent=a.items.length;
    $('marketCoverage').textContent=a.universe?Object.entries(a.universe.markets).map(([k,v])=>k+': '+v.evaluated+' / '+v.members).join(' · ')+' · '+a.universe.unavailable+' nicht vollständig bewertet. Indexnähe: SPY-/IWM-Bestände; Überschneidungen einmal gezählt.':'Historischer 70-Aktien-Test; Vollmarkt-Screening eingerichtet, erster aktueller Lauf steht aus.';
    renderCatalog();
    $('qualified').textContent=screen&&ok?String(a.qualified):'–';
    $('watchcount').textContent=ok&&screen?String(testIdeas().length):'–';
    $('long').textContent='Abwarten';
    $('tradeDate').textContent=ok?testLabel()+' · '+day(a.asof):'Kein aktueller Test';
    $('watchLabel').textContent=ok?'Beobachtung · keine Handelsfreigabe':'Historische Beobachtung · '+day(a.asof);
  }
  function renderCatalog(){
    const a=catalog,node=$('directoryStatus');
    if(!a){node.textContent='Aktienverzeichnis wird geladen oder ist noch nicht verfügbar.';return;}
    const summary=markets.map(k=>k+': '+a.markets[k].members.toLocaleString('de-DE')+' ('+day(a.markets[k].asof)+')').join(' · ');
    const observed=Object.keys(a.symbols).length;
    const assessed=[...directory.values()].filter(i=>!i.pending&&i.groups?.length).length;
    node.textContent='Suchverzeichnis: '+observed.toLocaleString('de-DE')+' eindeutige Aktien · '+assessed.toLocaleString('de-DE')+' mit geladenem Modell-Prüfstand (inkl. Datenlücken) · '+summary+' · SPY/IWM sind Indexnäherungen. Verzeichnis und Modellstand sind getrennt.';
  }
  function row(t,paper){
    const i=item(t),f=i.forecast['5'],plan=paper?data.risk_policy.details[t].best:null;
    const b=el('button',undefined,'model-row');b.type='button';b.dataset.ticker=t;b.setAttribute('aria-pressed',String(t===selected));
    const a=el('span');a.append(el('b',t),el('small','Trend '+directions[i.trend]+(paper?' · 5 T '+directions[f.richtung]:'')));
    const z=el('span',undefined,'row-end');
    z.append(el('b',paper?'CRV '+crvText(plan.crv):directions[f.richtung]),el('small',paper?('P(Gewinn) '+pct(plan.win)):pct(f.p[f.richtung])+' Klassenwahrsch.'));
    b.append(a,z);b.onclick=()=>choose(t,true);return b;
  }
  function renderLists(){
    if(!data)return;
    const top=testIdeas().slice(0,5);
    $('trades').replaceChildren(...(top.length?top.map(t=>row(t,true)):[el('p',currentAssessment()?'Keine Aktie erfüllt alle Testbedingungen.':'Kein aktuelles Testfenster.','empty')]));
    $('watches').replaceChildren(...(data.observation.length?data.observation.map(t=>row(t,false)):[el('p','Keine weiteren Beobachtungswerte.','empty')]));
  }
  function chartLevelCards(chart,plan,mini=false){
    const c=el('div',undefined,mini?'idea-kpis':'chart-levels');
    const levels=globalThis.MWChart.levels(plan,chart.history.at(-1)[1]);
    for(const v of levels){
      const d=el('div',undefined,'level-'+v.key),label=mini?({entry:plan.einstieg==='Limit'?'Limit':'Eröffnung*',stop:'Stop-Loss',target:'Kursziel'})[v.key]:v.name;
      d.append(el('small',label),el('strong',v.value>0?globalThis.MWChart.price(v.value)+' USD':'Nicht positiv'));c.append(d);
    }
    return c;
  }
  function paperPlan(i){
    const b=data.risk_policy.details[i.ticker].best;
    return {einstieg:'Limit',limit:b.entry,stoppabstand:b.entry-b.stop,zielabstand:b.target-b.entry,
      termin:data.next_session,spaetester_ausstieg:i.forecast['5'].ziel};
  }
  function chartPanel(i,paper=false){
    const chart=data.charts?.stocks?.[i.ticker],panel=el('section',undefined,'chart-panel');
    if(!chart||!globalThis.MWChart){panel.append(el('h3','Kurschart und Modellprojektion'),el('p','Keine verifizierten Chartdaten für diesen Modellstand. Der Handelsplan bleibt separat sichtbar.','muted'));return panel}
    const header=el('div',undefined,'chart-heading'),switcher=el('div',undefined,'chart-switch');
    header.append(el('h3','Kurschart und Modellprojektion'));
    for(const h of ['5','20','60']){const b=el('button',h+' T');b.type='button';b.setAttribute('aria-label',h+' Handelstage');b.setAttribute('aria-pressed',String(chartHorizon===h));b.onclick=()=>{chartHorizon=h;renderDetail()};switcher.append(b)}
    header.append(switcher);panel.append(header);
    panel.append(globalThis.MWChart.stock(chart,i.handel,chartHorizon,false,i.ticker),chartLevelCards(chart,i.handel));
    const a=chart.projection[chartHorizon];
    panel.append(el('p','Modellprojektion bis '+day(a.date)+': '+globalThis.MWChart.price(a.mid)+' USD · Szenarioband '+globalThis.MWChart.price(a.low)+' – '+globalThis.MWChart.price(a.high)+' USD.','chart-explain'));
    panel.append(el('p','Einstiegssitzung '+day(i.handel.termin)+' · spätestens bis '+day(i.handel.spaetester_ausstieg)+'. Horizont und Ausstiegstermin können sich unterscheiden.','chart-explain'));
    if(paper)panel.append(el('p','Testplan mit festen Marken. Stop und Ziel bleiben auch bei einem günstigeren Einstieg unverändert.','chart-explain'));
    else if(i.handel.einstieg==='Open')panel.append(el('p','Eröffnungskurs noch unbekannt: Linien für Einstieg, Stop und Ziel sind vorläufig auf den letzten Schlusskurs bezogen.','chart-warning'));
    else panel.append(el('p','Stop und Ziel sind auf den Limitkurs bezogen. Bei einem anderen Ausführungskurs verschieben sie sich um denselben Abstand.','chart-explain'));
    if(globalThis.MWChart.levels(i.handel,chart.history.at(-1)[1])[1].value<=0)panel.append(el('p','Nicht sinnvoller Stop-Loss am Referenzeinstieg: kein positiver Stop-Kurs ableitbar. Die Stop-Linie wird nicht eingezeichnet.','chart-warning'));
    panel.append(el('p','Statistisches Szenario aus Klassenwahrscheinlichkeiten und historischen, volatilitätsnormierten Renditen. Zwischen Zielterminen verbindet die Linie nur Stützpunkte; keine tägliche Kursvorhersage. Das Band ist keine validierte Prognoseabdeckung. Historische Schlusskurse sind unadjustierte USD-Kurse.','chart-explain'));
    return panel;
  }
  function ideaTile(i){
    const tile=el('article',undefined,'idea-tile'+(i.ticker===selected?' is-selected':''));tile.dataset.ticker=i.ticker;
    const top=el('div',undefined,'idea-tile-top'),left=el('div'),b=el('button',i.ticker);b.type='button';b.onclick=()=>choose(i.ticker,true);
    left.append(b,el('small','Altmodell · Risiko gesperrt'));
    top.append(left,el('span','CRV '+crvText(oldCRV(i.handel)),'bad'));tile.append(top);
    const chart=data.charts?.stocks?.[i.ticker];
    if(chart&&globalThis.MWChart){
      tile.append(globalThis.MWChart.stock(chart,i.handel,'5',true,i.ticker),chartLevelCards(chart,i.handel,true));
      const marks=globalThis.MWChart.levels(i.handel,chart.history.at(-1)[1]),p=marks[1],entry=marks[0].value;
      if(entry>0)tile.append(el('p','Ziel +'+pct(i.handel.zielabstand/entry)+' · Stop −'+pct(i.handel.stoppabstand/entry)+' (vor Kosten)','mini-note'));
      tile.append(el('p',p.value<=0?'Kein positiver Stop am Referenzeinstieg.':i.handel.einstieg==='Open'?'* Eröffnungsreferenz; Marken vorläufig.':'Marken bezogen auf Limitkurs.','mini-note'));
    }else tile.append(el('p','Keine verifizierten Chartdaten. Handelsplan öffnen.','empty'));
    const action=el('button','Chart und Handelsplan öffnen','text-btn');action.type='button';action.onclick=()=>choose(i.ticker,true);tile.append(action);return tile;
  }
  function paperTile(i){
    const t=i.ticker,b=data.risk_policy.details[t].best;
    const tile=el('article',undefined,'idea-tile'+(t===selected?' is-selected':''));tile.dataset.ticker=t;
    const head=el('div',undefined,'idea-tile-top'),left=el('div'),open=el('button',t);
    open.type='button';open.onclick=()=>choose(t,true);
    left.append(open,el('small',testLabel()+' · 5 Handelstage'));
    head.append(left,el('span','Netto-CRV '+crvText(b.crv)));
    const f=i.forecast['5'];
    tile.append(head,el('p','Trend '+directions[i.trend]+' · Prognose '+directions[f.richtung],'test-votes'));
    const chart=data.charts?.stocks?.[t];
    if(chart&&globalThis.MWChart)tile.append(globalThis.MWChart.stock(chart,paperPlan(i),'5',true,t));
    const marks=el('div',undefined,'idea-kpis');
    for(const [key,label] of [['entry','Limit'],['stop','Stop-Loss'],['target','Ziel']]){
      const cell=metric(label,usd(b[key]));cell.className='level-'+key;marks.append(cell);
    }
    const link=el('button','Drei Netzwerke ansehen','text-btn');link.type='button';link.onclick=()=>choose(t,true);
    tile.append(marks,el('p','Geschätzte Gewinnchance '+pct(b.win)+' · Nettoerwartung '+pct(b.ev),'test-estimate'),link);
    return tile;
  }
  function renderGallery(){
    const node=$('ideaGallery'),filter=$('ideaFilter').value||'paper',query=normalizeTicker($('ideaSearch').value||'');
    const all=data?.items?.filter(i=>i.handel)||[];
    if(filter==='paper'||filter==='daily'){
      const pool=testIdeas(),rows=(filter==='daily'?pool.slice(0,5):pool).filter(t=>normalizeTicker(t).includes(query));
      const pages=Math.max(1,Math.ceil(rows.length/ideaPageSize));ideaPage=Math.min(ideaPage,pages-1);
      $('ideaPage').textContent=(ideaPage+1)+' / '+pages;
      $('ideaPrev').disabled=ideaPage===0;$('ideaNext').disabled=ideaPage>=pages-1;
      $('ideaCount').textContent=rows.length+' Testideen';
      $('ideaSummary').textContent=pool.length?testLabel()+' vom '+day(data.asof)+' · Limit nur am '+day(data.next_session)+' · feste Marken · keine Handelsfreigabe. '+(data.paper?'Die fünf besten Pläne zeigen bei verfügbaren Kursdaten auch eine Modellprojektion.':'Diese Auswahl wurde nachträglich berechnet und zählt nicht zum Vorwärtstest.'):'Keine aktuellen Testideen.';
      const empty=query&&pool.length?'Keine passende Testidee.':currentAssessment()?'Keine Aktie erfüllt alle Testbedingungen.':'Kein aktuelles Testfenster.';
      node.replaceChildren(...(rows.length?rows.slice(ideaPage*ideaPageSize,(ideaPage+1)*ideaPageSize).map(t=>paperTile(item(t))):[el('p',empty,'empty')]));
      return;
    }
    $('ideaCount').textContent=filter==='options'?'Optionsprüfung':all.length+' gesperrte Altpläne';
    if(filter==='options'){
      const options=(data?.charts?.options?.ideas||[]).filter(o=>!query||normalizeTicker(o.ticker).includes(query));
      $('ideaSummary').textContent='Optionsideen · eigener Optionswert und eigene Handelsmarken · '+options.length+' Forschungspläne';
      if(!options.length){
        node.replaceChildren(el('p','Keine freigegebenen Optionsideen. Es fehlen validierte Optionskursverläufe und eine eigenständige Optionsprognose mit Einstieg, Ziel und Stop-Loss. Aktienkurse werden nicht als Optionskurse dargestellt.','network-alert'));
        $('ideaPage').textContent='–';$('ideaPrev').disabled=$('ideaNext').disabled=true;return;
      }
      const pages=Math.max(1,Math.ceil(options.length/ideaPageSize));ideaPage=Math.min(ideaPage,pages-1);
      $('ideaPage').textContent=(ideaPage+1)+' / '+pages;$('ideaPrev').disabled=ideaPage===0;$('ideaNext').disabled=ideaPage>=pages-1;
      node.replaceChildren(...options.slice(ideaPage*ideaPageSize,(ideaPage+1)*ideaPageSize).map(o=>{
        const tile=el('article',undefined,'idea-tile option-tile');tile.append(el('h3',o.ticker+' · '+o.strategy),el('p','Options-Forschungsplan · keine Handelsfreigabe · Verfall '+day(o.expiry),'mini-note'));
        if(globalThis.MWChart){
          const h=String(Math.max(...Object.keys(o.projection).map(Number)));
          tile.append(globalThis.MWChart.option(o,o.plan,h,false,o.id));
          const marks=el('div',undefined,'chart-levels');
          for(const [k,l] of [['entry','Einstieg'],['stop','Stop-Loss'],['target','Ausstiegsziel']]){const d=el('div',undefined,'level-'+k);d.append(el('small',l),el('strong',globalThis.MWChart.price(o.plan[k])+' USD'));marks.append(d)}tile.append(marks);
          tile.append(el('p','Wert je Optionspaket (USD), nicht Aktienkurs. Einstieg '+day(o.plan.entry_date)+' · Ausstieg spätestens '+day(o.plan.exit_date)+'. Statistische Projektion, keine garantierten Optionskurse.','chart-explain'));
        }
        return tile;
      }));return;
    }
    const rows=all.filter(i=>!query||normalizeTicker(i.ticker).includes(query));
    rows.sort((a,b)=>b.handel.gewinnwahrscheinlichkeit-a.handel.gewinnwahrscheinlichkeit||a.ticker.localeCompare(b.ticker));
    const n=rows.length,pages=Math.max(1,Math.ceil(n/ideaPageSize));ideaPage=Math.min(ideaPage,pages-1);
    $('ideaSummary').textContent=data?n+' gesperrte Altpläne · '+day(data.asof)+' · Keine Handelsfreigabe.':'Modellstand wird geladen.';
    $('ideaPage').textContent=(ideaPage+1)+' / '+pages;$('ideaPrev').disabled=ideaPage===0;$('ideaNext').disabled=ideaPage>=pages-1;
    node.replaceChildren(...(n?rows.slice(ideaPage*ideaPageSize,(ideaPage+1)*ideaPageSize).map(ideaTile):[el('p','Keine passenden Altpläne.','empty')]));
  }
  $('ideaFilter').onchange=()=>{ideaPage=0;renderGallery()};$('ideaSearch').oninput=()=>{ideaPage=0;renderGallery()};
  $('ideaPrev').onclick=()=>{ideaPage=Math.max(0,ideaPage-1);renderGallery()};$('ideaNext').onclick=()=>{ideaPage++;renderGallery()};
  function probability(f,k){
    const r=el('div',undefined,'probline '+({ab:'down',seit:'side',auf:'up'})[k]);r.append(el('span',directions[k]),el('b',pct(f.p[k])));const bar=el('span',undefined,'probbar'),fill=el('i');fill.style.width=(100*f.p[k])+'%';bar.append(fill);r.append(bar);return r;
  }
  function metric(label,value){const d=el('div');d.append(el('small',label),el('strong',value));return d}
  function networkCard(name,version,result,resultClass,note,kind){
    const c=el('section',undefined,'network-card network-'+kind);
    const top=el('div',undefined,'network-heading');
    top.append(el('h3',name),el('span',version,'network-version'));
    c.append(top,el('strong',result,'network-result '+(resultClass||'')));
    if(note)c.append(el('p',note,'network-note'));
    return c;
  }
  function networkSummary(tr,forecast,trade){
    const row=el('div',undefined,'network-summary');
    row.append(networkCard('Trendnetzwerk','5.4',tr.result,tr.cls,tr.note,'trend'),
      networkCard('Prognosenetzwerk','4.4',forecast.result,forecast.cls,forecast.note,'forecast'),
      networkCard('Handelsnetzwerk',data?.risk_policy?'6.3':'6.1 (gesperrt)',trade.result,trade.cls,trade.note,'trade'));
    return row;
  }
  function unavailableSummary(pending=false,trend=null,unknown=false){
    const unavailable=unknown?'Nicht verfügbar':pending?'Ausstehend':'Nicht bewertbar';
    const note=unknown?'Kein geladener Datensatz.':pending?'Noch kein Modell-Prüfstand.':'Erforderliche Daten fehlen.';
    return networkSummary(
      trend?{result:directions[trend],cls:dclass[trend],note:'Trend zum Prüfstand · 21 Handelstage'}:{result:unavailable,cls:'muted',note},
      {result:unavailable,cls:'muted',note},
      {result:unavailable,cls:'muted',note:'Keine Handelsfreigabe'});
  }
  function forecastDetails(fcast,research=false){
    const forecasts=el('section',undefined,'network-details forecast-details');
    forecasts.append(el('h3',research?'Teilprognose nach Zeithorizont':'Prognose nach Zeithorizont','network-detail-heading'));
    const g=el('div',undefined,'forecast-grid');
    for(const h of ['5','20','60']){
      const f=fcast[h],c=el('div',undefined,'forecast-cell');c.append(el('small',h+' Handelstage · bis '+day(f.ziel)),el('h3',directions[f.richtung],dclass[f.richtung]),...['ab','seit','auf'].map(k=>probability(f,k)));g.append(c);
    }
    forecasts.append(g);
    return forecasts;
  }
  function tradeDetails(i,runnable=false,research=false){
    const p=el('section',undefined,'network-details trade-details');
    p.append(el('h3','Handelsbewertung · Aktien und Optionen','network-detail-heading'));
    if(i.handel){
      const a=i.handel;
      const panel=el('div',undefined,'plan');
      panel.append(el('b',research?'Forschungsplan · keine Handelsfreigabe':runnable?'Modell-Handelsplan · nur Simulation':'Berechneter Modell-Handelsplan · keine aktuelle Freigabe'),
        el('p','Einstiegssitzung '+day(a.termin)+' · spätestens bis '+day(a.spaetester_ausstieg),'muted'));
      const z=el('div',undefined,'plan-grid');
      z.append(metric('Einstieg',a.einstieg==='Open'?'Eröffnung':'Limit '+usd(a.limit)),metric('Stop-Abstand',usd(a.stoppabstand)),metric('Ziel-Abstand',usd(a.zielabstand)),metric('Alte Modellschätzung (nicht validiert)',pct(a.gewinnwahrscheinlichkeit)),metric('Füllwahrsch.',pct(a.fuellwahrscheinlichkeit)),metric('Erwarteter Nettoertrag',pct(a.netto_erwartung)));
      panel.append(z,el('p','Stop und Ziel sind Abstände vom tatsächlichen Ausführungskurs.','explain'));
      p.append(panel);
    }else{
      p.append(el('p','Keine Handelsfreigabe','network-no-plan'),
        el('p','Kein freigegebener Einstieg, Stop-Loss oder Ausstieg. Schätzungen für die Forschung stehen in der Risikoprüfung, sofern verfügbar.','muted'));
    }
    const modes=el('div',undefined,'network-modes');
    for(const label of ['Short','Seitwärts','Optionen']){
      const m=el('div');m.append(el('small',label),el('strong','Nicht freigegeben','muted'));modes.append(m);
    }
    p.append(modes);
    return p;
  }
  function renderDetail(){
    const i=item(selected),body=$('detailBody'),title=$('detailTitle'),sub=$('detailSub'),badge=$('detailTag');
    badge.hidden=false;badge.className='state-chip stale';
    if(!selected){title.textContent='Einzelanalyse';sub.textContent='Wähle eine Aktie oder gib einen Ticker ein.';badge.hidden=true;body.replaceChildren();return}
    if(!i){
      title.textContent=selected;sub.textContent=data?'Kein verfügbarer Modell-Datensatz · Stand '+day(data.asof):'Modelldaten werden geladen.';
      badge.textContent=catalog?'Nicht im Suchverzeichnis':data?.schema==='macrowatch-modell61-v2'?'Nicht im Datenstand':'Bewertung ausstehend';
      body.replaceChildren(unavailableSummary(!catalog&&!data,null,Boolean(catalog||data)),el('p',catalog?'Dieser Ticker ist im geladenen Aktienverzeichnis und Modellstand nicht vorhanden. Börsenkürzel und Verzeichnisdatum prüfen.':!data?'Noch kein überprüfter Datenstand geladen.':data.schema==='macrowatch-modell61-v1'?'Der gezeigte Datenstand enthält nur den historischen 70-Aktien-Test. Die erste Vollmarkt-Bewertung steht noch aus. Aus diesem Archiv lässt sich die Indexzugehörigkeit nicht ableiten.':'Dieser Ticker ist im geladenen Aktienuniversum nicht vorhanden. Prüfe das Börsenkürzel.','empty'));
      return;
    }
    title.textContent=i.ticker;
    const groups=i.groups?.length?' · '+i.groups.join(' / '):'';
    if(i.pending){
      sub.textContent='Im Aktienverzeichnis erfasst'+groups;badge.textContent='Bewertung ausstehend';
      body.replaceChildren(unavailableSummary(true),el('p','Die Aktie ist im aktuellen Suchverzeichnis, aber noch ohne veröffentlichten Modell-Prüfstand. Trend, Prognose und Handelsplan stehen aus.','network-alert'));
      return;
    }
    if(i.missing){
      const d=i.detail,f=d?.forecast,t=d?.trade,extended=data.partial_method==='independent-v1';
      sub.textContent='Im Aktienuniversum erfasst · Prüfung vom '+day(data.asof)+groups;badge.textContent=extended?'Teilbewertung · Datenlücken':d?.trend?'Trend bewertet · Prognose offen':'Daten fehlen';
      const notice=el('div',undefined,'network-alert');
      if(Number.isInteger(d?.sessions))notice.append(el('p','Überprüfte Kurshistorie: '+d.sessions+' Handelstage.'));
      for(const reason of d?.warnings||[d?.reason])notice.append(el('p',reasons[reason]||'Die Aktie konnte mit den verfügbaren Pflichtdaten nicht vollständig bewertet werden.'));
      if(extended){
        const f5=f?.['5'],note=d?.forecast_method==='meta44-partial'?'Meta 4.4 · fehlende Eingaben':'Preisbasierte Kurz-Historie · Forschung';
        const summary=networkSummary(
          d?.trend?{result:directions[d.trend],cls:dclass[d.trend],note:'Trend zum Prüfstand · 21 Handelstage'}:{result:'Nicht bewertbar',cls:'muted',note:'Erforderliche Daten fehlen.'},
          f5?{result:directions[f5.richtung],cls:dclass[f5.richtung],note:note+' · 5 Handelstage · '+pct(f5.p[f5.richtung])}:{result:'Nicht bewertbar',cls:'muted',note:'Erforderliche Daten fehlen.'},
          t?{result:t.handel?'Forschungsplan':'Abwarten',cls:'muted',note:t.handel?'Teilbewertung · keine Handelsfreigabe':t.grund}:{result:'Nicht bewertbar',cls:'muted',note:'Keine Handelsfreigabe'});
        notice.append(el('p','Teilbewertung mit verfügbaren echten Daten. Keine erfundenen Ersatzwerte. Nicht als qualifizierte Handelsidee verwenden.','muted'));
        if(d?.forecast_method==='price21-v1')notice.append(el('p','Die preisbasierte Kurz-Historie-Prognose ist noch nicht ausreichend validiert.','muted'));
        if(!currentAssessment())notice.append(el('p','Historischer Prüfstand – keine aktuelle Handelsfreigabe.','muted'));
        const details=[summary,notice];
        if(f)details.push(forecastDetails(f,true));
        if(t)details.push(tradeDetails(t,false,true));details.push(riskDetails(i.ticker,t?.handel));
        body.replaceChildren(...details);return;
      }
      notice.append(el('p','Prognosen für 5 / 20 / 60 Handelstage und Handelsplan nicht freigegeben. Keine geschätzten Ersatzwerte.','muted'));
      if(!currentAssessment())notice.append(el('p','Historischer Prüfstand – keine aktuelle Handelsfreigabe.','muted'));
      body.replaceChildren(unavailableSummary(false,d?.trend),notice);return;
    }
    sub.textContent='Modellstand '+day(data.asof)+groups;
    const fresh=currentAssessment(),paper=testIdeas().includes(i.ticker),f5=i.forecast['5'];
    badge.textContent=paper?testLabel():!fresh?'Historische Bewertung':i.handel?'Altmodell · gesperrt':'Bewertet · Abwarten';
    badge.className='state-chip stale';
    const tradeNote=paper?'Feste Testmarken für fünf Handelstage. Keine Handelsfreigabe.':i.handel?'Gesperrter Altplan':waitReason(i);
    const summary=networkSummary(
      {result:directions[i.trend],cls:dclass[i.trend],note:'Trend zum Modellstand · 21 Handelstage'},
      {result:directions[f5.richtung],cls:dclass[f5.richtung],note:'5 Handelstage · '+pct(f5.p[f5.richtung])+' Klassenwahrsch.'},
      {result:paper?'Testidee':i.handel?'Altplan gesperrt':'Abwarten',cls:'muted',note:tradeNote});
    const forecasts=forecastDetails(i.forecast);
    const children=[summary];
    if(!fresh)children.push(el('p','Historischer Modellstand. Keine aktuelle Handelsfreigabe.','network-alert'));
    if(paper){
      const b=data.risk_policy.details[i.ticker].best;
      const explanation=i.trend==='auf'&&f5.richtung==='auf'?'Trend und Prognose zeigen aufwärts.':'Keine gemeinsame Aufwärtsbestätigung.';
      children.push(el('p',explanation+' Geschätzte Gewinnchance '+pct(b.win)+' bei Ausführung. Das Limit gilt nur am '+day(data.next_session)+'. Ausstieg spätestens am '+day(f5.ziel)+'.','network-alert'));
      if(data.charts?.stocks?.[i.ticker])children.push(chartPanel({...i,handel:paperPlan(i)},true));
      children.push(riskDetails(i.ticker),forecasts);
    }else{
      if(i.handel)children.push(chartPanel(i));
      children.push(forecasts,tradeDetails(i),riskDetails(i.ticker,i.handel));
    }
    body.replaceChildren(...children);
    document.querySelectorAll('.model-row').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.ticker===i.ticker)));
  }
  function choose(t,focus=false){
    selected=normalizeTicker(t);$('q').value=item(selected)?.ticker||selected;$('hint').textContent='';renderDetail();renderGallery();
    if(focus){$('detail').focus({preventScroll:true});$('detail').scrollIntoView({block:'start',behavior:'smooth'})}
  }
  function allRows(){
    if(!data&&!catalog)return;
    const h=$('horizon').value,s=el('div',undefined,'all-scroll'),table=el('table'),head=el('thead'),hr=el('tr');
    const cols=['Aktie','Trend','Prognose','Klassenwahrsch.','Handelsstatus'];cols.forEach(c=>hr.append(el('th',c)));head.append(hr);table.append(head);
    const tbody=el('tbody');const pages=Math.max(1,Math.ceil(ordered.length/pageSize));page=Math.min(page,pages-1);
    $('pageInfo').textContent=(page+1)+' / '+pages;$('prevPage').disabled=page===0;$('nextPage').disabled=page>=pages-1;
    ordered.slice(page*pageSize,(page+1)*pageSize).forEach(i=>{
      const r=el('tr'),f=(i.forecast||i.detail?.forecast)?.[h],td=el('td'),b=el('button',i.ticker);b.type='button';b.onclick=()=>choose(i.ticker,true);td.append(b);r.append(td);
      const vals=i.pending?['–','–','–','Bewertung ausstehend']:i.missing?[directions[i.detail?.trend]||'–',f?directions[f.richtung]+' (Teil)':'–',f?pct(f.p[f.richtung])+' (Teil)':'–',i.detail?.trade?(i.detail.trade.handel?'Forschungsplan':'Abwarten (Teil)'):'Nicht bewertbar']:[directions[i.trend],directions[f.richtung],pct(f.p[f.richtung]),testIdeas().includes(i.ticker)?'Testidee':i.handel?'Altplan gesperrt':'Abwarten'];
      vals.forEach((v,j)=>{const t=el('td',v,j===0?dclass[i.trend||i.detail?.trend]:j===1?dclass[f?.richtung]:'');t.dataset.label=cols[j+1];r.append(t)});tbody.append(r);
    });table.append(tbody);s.append(table);$('allRows').replaceChildren(s);
  }
  $('horizon').onchange=allRows;$('prevPage').onclick=()=>{page=Math.max(0,page-1);allRows()};$('nextPage').onclick=()=>{page++;allRows()};
  $('search').onsubmit=e=>{
    e.preventDefault();const t=normalizeTicker($('q').value);
    if(!t){$('hint').textContent='Bitte einen Ticker eingeben.';return}
    if(!tickerOK(t)){$('hint').textContent='Ungültiges Börsenkürzel. Beispiel: AAPL oder BRK-B.';return}
    pendingQuery=t;choose(t,true);
    if(!data&&!catalog)$('hint').textContent='Aktienverzeichnis und Modelldaten werden geladen.';
    else if(!item(t))$('hint').textContent=catalog?'Ticker nicht im geladenen Suchverzeichnis gefunden.':data.schema==='macrowatch-modell61-v1'?'Noch nicht im Vollmarkt bewertet.':'Ticker nicht im geladenen Universum gefunden.';
  };
  function draw(){
    renderStatus();renderLists();
    if((data||catalog)&&!selected){selected=normalizeTicker(testIdeas()[0]||data?.observation[0]||ordered[0]?.ticker);}
    renderDetail();renderGallery();allRows()
  }
  async function decodeFeed(a){
    if(a?.schema!=='macrowatch-modell61-gzip-v1')return a;
    if(a.encoding!=='gzip+base64'||typeof a.payload!=='string'||a.payload.length>3000000||Object.keys(a).length!==3)throw Error('Ungültiger Datencontainer');
    const bytes=Uint8Array.from(atob(a.payload),c=>c.charCodeAt(0));
    const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    const decoder=new TextDecoder('utf-8',{fatal:true});
    let size=0,txt='';
    try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>12000000)throw Error('Datencontainer zu groß');txt+=decoder.decode(value,{stream:true});}txt+=decoder.decode();return JSON.parse(txt)}
    finally{reader.releaseLock()}
  }
  async function refresh(){
    if(loading)return;loading=true;$('refresh').disabled=true;
    try{
      const get=async path=>{try{const r=await fetch(path,{cache:'no-store',signal:AbortSignal.timeout(12000)});return r.ok?await r.json():null}catch{return null}};
      const [direct,docs,stock]=await Promise.all([get('modellwahl61.json'),get('../docs/handel/modellwahl61.json'),get('aktienverzeichnis.json')]);
      let changed=false;
      if(validCatalog(stock)&&(!catalog||markets.every(k=>stock.markets[k].asof>=catalog.markets[k].asof)&&Date.parse(stock.generated_at)>=Date.parse(catalog.generated_at))){
        changed=!catalog||stock.generated_at!==catalog.generated_at;catalog=stock;
      }
      const res=await Promise.all([direct,docs].map(async raw=>{try{const a=await decodeFeed(raw);return valid(a)?a:null}catch{return null}}));
      const candidates=res.filter(a=>a&&(!data?.risk_policy||a.risk_policy)&&(!data?.paper||a.paper)).sort((a,b)=>b.asof.localeCompare(a.asof)||Date.parse(b.checked_at)-Date.parse(a.checked_at));
      if(candidates.length){
        const next=candidates[0];
        if(!data||next.asof>data.asof||next.asof===data.asof&&Date.parse(next.checked_at)>=Date.parse(data.checked_at)){changed=changed||!data||next.manifest_sha256!==data.manifest_sha256||next.schema!==data.schema||next.release_policy!==data.release_policy||next.partial_method!==data.partial_method||Boolean(next.charts)!==Boolean(data.charts)||Boolean(next.risk_policy)!==Boolean(data.risk_policy)||Boolean(next.paper)!==Boolean(data.paper);data=next;screen=data.risk_policy?jointScreen(data):null;connectionError=false;}
        else connectionError=true;
      }else connectionError=true;
      if(changed){reindex(data);ideaPage=0;if(!pendingQuery)selected=null;}
      if(pendingQuery&&item(pendingQuery))$('hint').textContent='';
    }catch{connectionError=true}finally{loading=false;$('refresh').disabled=false;draw()}
  }
  $('refresh').onclick=refresh;
  refresh();setInterval(()=>{if(!document.hidden)refresh()},120000);
  setInterval(()=>{if((data||catalog)&&!document.hidden)draw()},60000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
})();
