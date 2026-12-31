/** Independent price feed; no investment model or consensus input. */
const fs=require('node:fs/promises');
const path=require('node:path');
const {validateMarket}=require(require('node:fs').existsSync(path.join(__dirname,'sp500-consensus.js'))?'./sp500-consensus.js':'../../sp500-consensus.js');
const SYMBOL='^GSPC', URL='https://finance.yahoo.com/quote/%5EGSPC/';
const nyDate=t=>{
  const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(t));
  const get=k=>parts.find(p=>p.type===k).value;
  return get('year')+'-'+get('month')+'-'+get('day');
};
const price=v=>typeof v==='number'&&Number.isFinite(v)&&v>0&&v<1000000;
const epoch=v=>typeof v==='number'&&Number.isFinite(v)&&v>0;
const rounded=v=>Math.round(v*100)/100;
function parseYahoo(raw,previous,now=Date.now()){
  const res=raw?.chart?.result?.[0],m=res?.meta;
  if(raw?.chart?.error||!m||m.symbol!==SYMBOL||m.instrumentType!=='INDEX'||m.currency!=='USD')throw Error('Yahoo lieferte nicht den S&P 500 Kursindex');
  if(!price(m.regularMarketPrice)||!epoch(m.regularMarketTime)||m.regularMarketTime*1000>now+5*60*1000)throw Error('Ungueltiger Kurs/Quellzeitpunkt');
  const ts=m.regularMarketTime*1000,date=nyDate(ts);
  const old=previous?.quote;
  if(old&&Date.parse(old.at)>ts)throw Error('Quelle liefert einen aelteren Kurs als zuletzt veroeffentlicht');
  const timestamps=res.timestamp,close=res.indicators?.quote?.[0]?.close;
  if(!Array.isArray(timestamps)||!Array.isArray(close)||timestamps.length!==close.length)throw Error('Tageshistorie fehlt');
  const map=new Map((previous?.history||[]).filter(p=>p.date<date).map(p=>[p.date,p.close]));
  for(let i=0;i<timestamps.length;i++){
    if(!epoch(timestamps[i])||!price(close[i]))continue;
    const d=nyDate(timestamps[i]*1000);
    // Current day's price is a reported quote, not an invented closing price.
    if(d<date)map.set(d,rounded(close[i]));
  }
  const history=[...map].sort(([a],[b])=>a.localeCompare(b)).map(([date,close])=>({date,close})).slice(-3000);
  if(!history.length)throw Error('Keine gueltigen Tageskurse');
  const period=m.currentTradingPeriod?.regular;
  const session=epoch(period?.start)&&epoch(period?.end)&&period.end>period.start?{start:new Date(period.start*1000).toISOString(),end:new Date(period.end*1000).toISOString()}:null;
  return validateMarket({schema:'macrowatch-sp500-market-v1',status:'ok',checkedAt:new Date(now).toISOString(),quote:{symbol:SYMBOL,value:rounded(m.regularMarketPrice),at:new Date(ts).toISOString(),date,source:'Yahoo Finance',url:URL},history,session});
}
async function run(path='sp500-market.json'){
  let previous=null;
  try{previous=validateMarket(JSON.parse(await fs.readFile(path,'utf8')))}catch(e){if(e.code!=='ENOENT')console.warn('Previous feed:',e.message)}
  let result,lastError;
  for(const host of ['query1.finance.yahoo.com','query2.finance.yahoo.com']){
    try{
      const response=await fetch('https://'+host+'/v8/finance/chart/%5EGSPC?range=1y&interval=1d&includePrePost=false&events=history',{headers:{'User-Agent':'Mozilla/5.0 MacroWatch/1.0','Accept':'application/json'},cache:'no-store',signal:AbortSignal.timeout(25000)});
      if(!response.ok)throw Error('HTTP '+response.status);
      result=parseYahoo(await response.json(),previous);
      break;
    } catch(e){lastError=e;console.warn(host+': '+e.message)}
  }
  if(!result){
    result=validateMarket({schema:'macrowatch-sp500-market-v1',status:'failed',checkedAt:new Date().toISOString(),quote:previous?.quote??null,history:previous?.history??[],session:previous?.session??null,note:'Yahoo Finance: Abruf fehlgeschlagen ('+(lastError?.message||'keine Daten')+'). Letzter belegter Kurs bleibt erhalten.'});
    console.warn(result.note);
  }
  await fs.writeFile(path, JSON.stringify(result,null,2)+'\n');
  console.log('S&P 500 market feed:',result.status,result.quote?.value,result.quote?.at,'history:',result.history.length);
}
module.exports={parseYahoo,nyDate,run};
if(require.main===module)run(process.argv[2]).catch(e=>{console.error(e);process.exitCode=1});
