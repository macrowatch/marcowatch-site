'use strict';
const fs=require('node:fs');
const calendarUrl='https://www.federalreserve.gov/newsevents/pressreleases/monetary20261112a.htm';
const calendar=['2027-01-27','2027-03-17','2027-04-28','2027-06-09','2027-07-28','2027-09-15','2027-11-17','2028-01-26'];
const venues={kalshi:'Kalshi',polymarket:'Polymarket.com',polymarket_us:'Polymarket US',futures:'CME Fed Funds Futures (Modell)'};
const outcomes=['CUT-50','CUT-25','HOLD','HIKE-25','HIKE-50'];
const dayOK=d=>typeof d==='string'&&/^20\d{2}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d));
function snapshot(raw,now=new Date()){
 const today=now.toISOString().slice(0,10), groups=new Map();
 function walk(x){
  if(!x||typeof x!=='object')return;
  if(Array.isArray(x)){x.forEach(walk);return}
  if(x.meeting_date&&x.venue&&x.outcome&&x.day){
   const date=String(x.meeting_date).slice(0,10),day=String(x.day).slice(0,10),venue=String(x.venue).toLowerCase(),outcome=String(x.outcome).toUpperCase(),p=x.probability;
   if(calendar.includes(date)&&date>=today&&Object.hasOwn(venues,venue)&&dayOK(day)&&day<=today&&day<=date&&outcomes.includes(outcome)&&p!=null&&String(p).trim()!==''&&Number.isFinite(Number(p))&&Number(p)>=0&&Number(p)<=1){
    const key=[date,venue,day].join('|'),v=groups.get(key)||{date,venue,day,raw:{},conflict:false};
    if(Object.hasOwn(v.raw,outcome)&&v.raw[outcome]!==Number(p))v.conflict=true;
    v.raw[outcome]=Number(p);groups.set(key,v);
   }
  }
  Object.values(x).forEach(walk);
 }
 walk(raw);
 const meetings=calendar.filter(d=>d>=today).map(date=>({date,venues:Object.keys(venues).flatMap(id=>{
  // The newest available DAY is selected before validating the distribution.
  // Never sum observations from different publication days or fill market prices.
  const g=[...groups.values()].filter(g=>g.date===date&&g.venue===id).sort((a,b)=>b.day.localeCompare(a.day))[0];
  if(!g||g.conflict)return [];
  const total=Object.values(g.raw).reduce((a,b)=>a+b,0),n=Object.keys(g.raw).length;
  if(id==='futures'?(n<2||Math.abs(total-1)>.025):(n!==5||total<.8||total>1.2))return [];
  const prob={cut:0,hold:0,hike:0};
  for(const [k,p] of Object.entries(g.raw))prob[k.startsWith('CUT')?'cut':k.startsWith('HIKE')?'hike':'hold']+=p;
  for(const k of Object.keys(prob))prob[k]=prob[k]/total*100;
  return [{id,name:venues[id],day:g.day,prob,raw:g.raw,rawTotal:total}];
 })}));
 if(!meetings.some(m=>m.venues.length))throw Error('Keine gültigen aktuellen FOMC-Daten');
 return {schema:'macrowatch-fed-meetings-v2',checkedAt:now.toISOString(),calendarUrl,source:'PredictionMarketsPicks',attribution:'PredictionMarketsPicks (CC BY 4.0); Futures-Modell, Kalshi KXFEDDECISION, Polymarket.com und Polymarket US',sourceUrl:'https://predictionmarketspicks.com/tools/fed-rate-tracker/divergence',meetings};
}
if(require.main===module){
 const input=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
 const result=snapshot(input);
 fs.writeFileSync('rate-forecast.json',JSON.stringify(result,null,2)+'\n');
 console.log('FOMC: '+result.meetings.map(m=>m.date+' '+m.venues.map(v=>v.id+'@'+v.day).join(',')).join(' | '));
}
module.exports={snapshot,calendar,venues,calendarUrl};
