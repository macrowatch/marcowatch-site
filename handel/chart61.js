'use strict';
// Data-driven chart; no external dependencies, no simulated price history.
(() => {
  const NS='http://www.w3.org/2000/svg';
  const date=d=>Date.parse(d+'T00:00:00Z');
  const short=d=>new Date(date(d)).toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit',timeZone:'UTC'});
  const price=v=>Number.isFinite(v)?v.toLocaleString('de-DE',{minimumFractionDigits:v<1&&v>0?3:2,maximumFractionDigits:v<1&&v>0?5:2}):'–';
  const node=(t,cls,txt)=>{const a=document.createElement(t);if(cls)a.className=cls;if(txt!==undefined)a.textContent=txt;return a};
  const svg=(t,attrs={},txt)=>{const a=document.createElementNS(NS,t);for(const [k,v] of Object.entries(attrs))a.setAttribute(k,String(v));if(txt!==undefined)a.textContent=txt;return a};
  const path=ps=>ps.map(([x,y],j)=>(j?'L':'M')+x.toFixed(2)+' '+y.toFixed(2)).join(' ');
  function levels(plan,close){
    const ref=plan.einstieg==='Limit'?plan.limit:close;
    return [
      {name:plan.einstieg==='Limit'?'Einstieg (Limit)':'Einstieg (Eröffnungsreferenz)',key:'entry',value:ref},
      {name:'Stop-Loss',key:'stop',value:ref-plan.stoppabstand},
      {name:'Kursziel / Ausstieg',key:'target',value:ref+plan.zielabstand}
    ];
  }
  function render({history,projection,marks=[],entryDate,exitDate,horizon='5',mini=false,unit='USD',title='',priceFloor=0}){
    const wrap=node('div','mw-chart'+(mini?' mini':''));
    const W=mini?440:920,H=mini?202:350,L=mini?48:70,R=mini?13:24,T=mini?12:23,B=mini?28:40;
    const plotW=W-L-R,plotH=H-T-B;
    const hist=history.slice(-({'5':22,'20':41,'60':61}[horizon]||61));
    const last=hist[hist.length-1],asof=last[0],lastPrice=last[1];
    const future=Object.entries(projection).filter(([h])=>Number(h)<=Number(horizon)).map(([,v])=>v).sort((a,b)=>a.date.localeCompare(b.date));
    const dates=[hist[0][0],...future.map(v=>v.date),entryDate,exitDate].filter(Boolean).map(date);
    const start=date(hist[0][0]),end=Math.max(...dates,date(asof)+86400000);
    const visibleMarks=marks.filter(m=>Number.isFinite(m.value)&&(priceFloor===null||m.value>priceFloor));
    const vals=[...hist.map(v=>v[1]),...future.flatMap(v=>[v.low,v.mid,v.high]),...visibleMarks.map(m=>m.value)];
    let lo=Math.min(...vals),hi=Math.max(...vals);const pad=Math.max((hi-lo)*.085,Math.abs(hi)*.003,1e-8);
    lo=priceFloor===null?lo-pad:Math.max(priceFloor,lo-pad);hi+=pad;if(hi<=lo)hi=lo+1;
    const x=d=>L+plotW*(date(d)-start)/(end-start),y=v=>T+plotH*(hi-v)/(hi-lo);
    const root=svg('svg',{viewBox:'0 0 '+W+' '+H,role:'img','aria-label':title+' · historische Werte, Modellprojektion und Handelsmarken ('+unit+')',preserveAspectRatio:'xMidYMid meet'});
    root.append(svg('title',{},title+' · historische Kurse und statistische Modellprojektion'));
    root.append(svg('rect',{x:x(asof),y:T,width:Math.max(0,W-R-x(asof)),height:plotH,class:'projection-zone'}));
    for(let j=0;j<=4;j++){const v=lo+(hi-lo)*j/4,yy=y(v);root.append(svg('line',{x1:L,y1:yy,x2:W-R,y2:yy,class:'chart-gridline'}),svg('text',{x:L-6,y:yy+3,'text-anchor':'end',class:'chart-tick'},price(v)));}
    const xLabels=[hist[0][0],asof,future.at(-1)?.date||exitDate].filter(Boolean);
    let lastX=-1000;for(const [j,d] of xLabels.entries()){
      const xx=x(d);if(xx-lastX<(mini?40:65)&&j!==0)continue;lastX=xx;
      root.append(svg('text',{x:xx,y:H-10,'text-anchor':j===0?'start':j===xLabels.length-1?'end':'middle',class:'chart-tick'},short(d)));
    }
    const a=[x(asof),y(lastPrice)],line=[a,...future.map(v=>[x(v.date),y(v.mid)])];
    const upper=[a,...future.map(v=>[x(v.date),y(v.high)])],lower=[a,...future.map(v=>[x(v.date),y(v.low)])];
    if(future.length){
      root.append(svg('path',{d:path([...upper,...lower.slice().reverse()])+' Z',class:'chart-band'}));
    }
    // Levels represent conditional fill values; no promise of execution.
    for(const m of visibleMarks){
      root.append(svg('line',{x1:entryDate?Math.max(x(asof),x(entryDate)):x(asof),x2:exitDate?x(exitDate):W-R,y1:y(m.value),y2:y(m.value),class:'chart-level '+m.key}));
      root.append(svg('circle',{cx:entryDate?Math.max(x(asof),x(entryDate)):x(asof),cy:y(m.value),r:mini?2.2:3.5,class:'chart-level-dot '+m.key}));
    }
    root.append(svg('line',{x1:x(asof),x2:x(asof),y1:T,y2:H-B,class:'chart-now'}));
    if(exitDate)root.append(svg('line',{x1:x(exitDate),x2:x(exitDate),y1:T,y2:H-B,class:'chart-exit'}));
    if(entryDate)root.append(svg('line',{x1:x(entryDate),x2:x(entryDate),y1:T,y2:H-B,class:'chart-entry-date'}));
    root.append(svg('path',{d:path(hist.map(([d,v])=>[x(d),y(v)])),class:'chart-history'}));
    if(future.length)root.append(svg('path',{d:path(line),class:'chart-forecast'}));
    // Keyboard-accessible tooltips at actual anchor points, not fictional dates.
    if(!mini)for(const v of future){const c=svg('circle',{cx:x(v.date),cy:y(v.mid),r:4.5,class:'chart-anchor',tabindex:'0'});c.append(svg('title',{},v.date+' · Szenario '+price(v.mid)+' '+unit+' · Band '+price(v.low)+' – '+price(v.high)));root.append(c);}
    root.append(svg('circle',{cx:x(asof),cy:y(lastPrice),r:mini?2.6:4,class:'chart-last'}));
    wrap.append(root);
    if(!mini){
      const legend=node('div','chart-legend');
      for(const [cls,txt] of [['history','Historischer Schlusskurs'],['forecast','Modellprojektion (Median)'],['band','Szenarioband 10–90 %'],['exit','Spätester Ausstieg']]){if(cls==='exit'&&!exitDate)continue;const l=node('span');l.append(node('i','legend-'+cls),node('span','',txt));legend.append(l)}
      wrap.append(legend);
    }
    return wrap;
  }
  function stock(chart,plan,horizon='5',mini=false,title=''){
    const close=chart.history.at(-1)[1];
    return render({history:chart.history,projection:chart.projection,marks:levels(plan,close),entryDate:plan.termin,exitDate:plan.spaetester_ausstieg,horizon,mini,title,unit:'USD'});
  }
  // An option premium/strategy value is not an underlying stock price.
  // Prepared for independently supplied option-specific valuation and levels;
  // never from the stock projection. No such output is currently released.
  function option(chart,plan,horizon='20',mini=false,title=''){
    return render({history:chart.history,projection:chart.projection,marks:[{name:'Einstieg',key:'entry',value:plan.entry},{name:'Stop-Loss',key:'stop',value:plan.stop},{name:'Ausstiegsziel',key:'target',value:plan.target}],entryDate:plan.entry_date,exitDate:plan.exit_date,horizon,mini,title,unit:'USD je Optionspaket',priceFloor:null});
  }
  globalThis.MWChart={render,stock,option,levels,price};
})();
