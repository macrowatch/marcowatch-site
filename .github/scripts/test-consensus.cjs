const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const base=fs.existsSync(path.join(__dirname,'sp500-consensus.js'))?__dirname:path.join(__dirname,'../..');
const a=require(path.join(base,'sp500-consensus.js'));
const ledger=JSON.parse(fs.readFileSync(path.join(base,'sp500-consensus.json'),'utf8'));
const p={"schema":"macrowatch-sp500-consensus-v1","method":"equal-weight; fixed year-end target; 14 research desks; step history only on confirmed source dates","banks":[{"id":"oppenheimer","name":"Oppenheimer"},{"id":"deutsche-bank","name":"Deutsche Bank"},{"id":"morgan-stanley","name":"Morgan Stanley"},{"id":"evercore-isi","name":"Evercore ISI"},{"id":"citi","name":"Citigroup"},{"id":"ubs-wealth","name":"UBS Wealth Management"},{"id":"goldman-sachs","name":"Goldman Sachs"},{"id":"jpmorgan","name":"JPMorgan"},{"id":"hsbc","name":"HSBC"},{"id":"ubs-research","name":"UBS Global Research"},{"id":"jefferies","name":"Jefferies"},{"id":"bnp-paribas","name":"BNP Paribas"},{"id":"barclays","name":"Barclays"},{"id":"bofa","name":"Bank of America"}],"archive":[{"year":2026,"label":"Ausgangsliste Ende 2025 (keine finalen 2026-Prognosen)","source":"Vom Nutzer bereitgestellte Liste; historischer Vergleich","url":"https://www.signumhq.com/en/sp500-forecast-2027","targets":{"oppenheimer":8100,"deutsche-bank":8000,"morgan-stanley":7800,"evercore-isi":7750,"citi":7700,"ubs-wealth":7700,"goldman-sachs":7600,"jpmorgan":7500,"hsbc":7500,"ubs-research":7500,"jefferies":7500,"bnp-paribas":7500,"barclays":7400,"bofa":7100}}],"events":[{"year":2027,"bank":"bnp-paribas","target":8100,"sourceDate":"2026-12-04","source":"Reuters via TradingView","url":"https://www.tradingview.com/news/reuters.com,2026:newsml_L6N47F102:0-bnp-paribas-sees-s-p-500-at-8-100-stoxx-600-at-700-by-end-2027/","recordedAt":"2026-12-31T17:56:55Z"},{"year":2027,"bank":"deutsche-bank","target":9000,"sourceDate":"2026-12-09","source":"Reuters-Factbox","url":"https://www.investing.com/news/economy-news/factboxmajor-brokerages-expect-sp-500-index-to-extend-gains-in-2027-5075763","recordedAt":"2026-12-31T17:56:55Z"},{"year":2027,"bank":"morgan-stanley","target":8700,"sourceDate":"2026-12-09","source":"Reuters-Factbox","url":"https://www.investing.com/news/economy-news/factboxmajor-brokerages-expect-sp-500-index-to-extend-gains-in-2027-5075763","recordedAt":"2026-12-31T17:56:55Z"},{"year":2027,"bank":"citi","target":8300,"sourceDate":"2026-12-09","source":"Reuters-Factbox","url":"https://www.investing.com/news/economy-news/factboxmajor-brokerages-expect-sp-500-index-to-extend-gains-in-2027-5075763","recordedAt":"2026-12-31T17:56:55Z"},{"year":2027,"bank":"ubs-wealth","target":8200,"sourceDate":"2026-12-09","source":"Reuters-Factbox","url":"https://www.investing.com/news/economy-news/factboxmajor-brokerages-expect-sp-500-index-to-extend-gains-in-2027-5075763","recordedAt":"2026-12-31T17:56:55Z"},{"year":2027,"bank":"goldman-sachs","target":8700,"sourceDate":"2026-12-09","source":"Reuters-Factbox","url":"https://www.investing.com/news/economy-news/factboxmajor-brokerages-expect-sp-500-index-to-extend-gains-in-2027-5075763","recordedAt":"2026-12-31T17:56:55Z"},{"year":2027,"bank":"jpmorgan","target":8200,"sourceDate":"2026-12-09","source":"Reuters-Factbox","url":"https://www.investing.com/news/economy-news/factboxmajor-brokerages-expect-sp-500-index-to-extend-gains-in-2027-5075763","recordedAt":"2026-12-31T17:56:55Z"},{"year":2027,"bank":"ubs-research","target":8900,"sourceDate":"2026-12-09","source":"Reuters-Factbox","url":"https://www.investing.com/news/economy-news/factboxmajor-brokerages-expect-sp-500-index-to-extend-gains-in-2027-5075763","recordedAt":"2026-12-31T17:56:55Z"},{"year":2027,"bank":"jefferies","target":9000,"sourceDate":"2026-12-09","source":"Reuters-Factbox","url":"https://www.investing.com/news/economy-news/factboxmajor-brokerages-expect-sp-500-index-to-extend-gains-in-2027-5075763","recordedAt":"2026-12-31T17:56:55Z"},{"year":2027,"bank":"barclays","target":8700,"sourceDate":"2026-12-09","source":"Reuters-Factbox","url":"https://www.investing.com/news/economy-news/factboxmajor-brokerages-expect-sp-500-index-to-extend-gains-in-2027-5075763","recordedAt":"2026-12-31T17:56:55Z"},{"year":2027,"bank":"bofa","target":7800,"sourceDate":"2026-12-09","source":"Reuters-Factbox","url":"https://www.investing.com/news/economy-news/factboxmajor-brokerages-expect-sp-500-index-to-extend-gains-in-2027-5075763","recordedAt":"2026-12-31T17:56:55Z"},{"year":2027,"bank":"jpmorgan","target":7700,"sourceDate":"2026-12-15","source":"Reuters","url":"https://www.investing.com/news/economy-news/jefferies-cuts-2027-sp-500-target-as-market-risks-mount-5086496","recordedAt":"2026-12-31T17:56:55Z"},{"year":2027,"bank":"jefferies","target":8200,"sourceDate":"2026-12-15","source":"Reuters","url":"https://www.investing.com/news/economy-news/jefferies-cuts-2027-sp-500-target-as-market-risks-mount-5086496","recordedAt":"2026-12-31T17:56:55Z"},{"year":2027,"bank":"evercore-isi","target":7900,"sourceDate":"2026-12-15","source":"Bloomberg TV · Transkript","url":"https://spoken.md/episode/bloomberg-surveillance-tv-december-15th-2026-1000807687989","recordedAt":"2026-12-31T17:56:55Z"},{"year":2027,"bank":"hsbc","target":8500,"sourceDate":"2026-12-16","source":"Reuters-Factbox (aktualisiert)","url":"https://www.investing.com/news/economy-news/factboxmajor-brokerages-expect-sp-500-index-to-extend-gains-in-2027-5086810","recordedAt":"2026-12-31T17:56:55Z"},{"year":2027,"bank":"oppenheimer","target":8550,"sourceDate":"2026-12-16","source":"Reuters-Factbox (aktualisiert)","url":"https://www.investing.com/news/economy-news/factboxmajor-brokerages-expect-sp-500-index-to-extend-gains-in-2027-5086810","recordedAt":"2026-12-31T17:56:55Z"},{"year":2027,"bank":"ubs-wealth","target":7700,"sourceDate":"2026-12-18","source":"UBS CIO · Originalquelle","url":"https://www.ubs.com/global/en/wealthmanagement/insights/marketnews/article.4146439.html","recordedAt":"2026-12-31T17:56:55Z"}],"lastReview":{"at":"2026-12-31T17:56:55Z","status":"initial_research","note":"2027: 14/14 Research-Teams mit datierten öffentlichen Quellen. Ende 2026 aktualisierte Ziele sind nicht Bestandteil der historischen Ausgangsliste."}};
test('current deployed ledger remains structurally valid after future revisions',()=>{a.validate(ledger);assert.equal(ledger.banks.length,14);});
const same=(v,w)=>assert.ok(Math.abs(v-w)<1e-8, v+' != '+w);
test('14 distinct desks, separate fixed horizon and verified source ledger',()=>{
  a.validate(p);assert.equal(p.banks.length,14);assert.deepEqual(a.years(p),[2027,2026]);
  const s=a.summarize(p,2027);same(s.mean,116750/14);assert.equal(s.n,14);
  assert.equal(s.min,7700);assert.equal(s.max,9000);assert.equal(s.median,8400);
  assert.equal(s.rows.find(r=>r.id==='ubs-wealth').target,7700);
  assert.equal(s.rows.find(r=>r.id==='ubs-research').target,8900);
});
test('archive is a snapshot, not an invented 2026 time series',()=>{
  const s=a.summarize(p,2026);same(s.mean,106650/14);assert.equal(s.points.length,0);assert.ok(s.archive);
});
test('step timeline starts at comparable coverage and UBs revision lowers exactly 500/14',()=>{
  const s=a.summarize(p,2027);
  assert.equal(s.points[0].date,'2026-12-16');
  same(s.points[0].mean,8375);same(s.points[1].mean-s.points[0].mean,-500/14);
  assert.equal(a.quarterSnapshots(s.points)[0].quarter,'2026 Q4');
  assert.match(a.chart(s,'2026-12-31'),/<path d="M[^"]+ H[^"]+ V[^"]+ H/);
});
test('new documented target recalculates both average and new dated step',()=>{
  const c=structuredClone(p);c.events.push({...c.events.find(e=>e.bank==='citi'),target:9000,sourceDate:'2027-01-05',recordedAt:'2027-01-05T12:00:00Z'});
  a.validate(c);const s=a.summarize(c,2027);same(s.mean,(116750+700)/14);
  assert.equal(s.points.at(-1).date,'2027-01-05');assert.equal(a.quarterSnapshots(s.points).at(-1).quarter,'2027 Q1');
  same(a.summarize(c,2026).mean,106650/14);
});
test('partial cohort does not generate comparable 14-bank line',()=>{
  const c=structuredClone(p);c.events=c.events.filter(e=>e.bank!=='bofa');
  const s=a.summarize(c,2027);assert.equal(s.n,13);assert.equal(s.points.length,0);
});
test('malformed dates / unsafe links / duplicate source event fail validation',()=>{
  for(const patch of [{sourceDate:'2026-02-31'},{url:'javascript:alert(1)'},{target:0},{bank:'other'}]){
    const c=structuredClone(p);Object.assign(c.events[0],patch);assert.throws(()=>a.validate(c));
  }
  const c=structuredClone(p);c.events.push(c.events[0]);assert.throws(()=>a.validate(c));
});
const checkTime='2027-01-05T12:15:00Z', checkNow=Date.parse(checkTime)+5*60*1000;
function completedCheck(){
  const c=structuredClone(p);
  c.lastReview={at:checkTime,status:'complete',note:'All desks researched',checks:c.banks.map(b=>({year:2027,bank:b.id,status:'checked',note:'No newer verified revision',url:'https://example.com/verified'})),lastCompleteAt:{'2027':checkTime}};
  return c;
}
const health=(c,err=false,now=checkNow,y=2027)=>a.sourceHealth(c,a.summarize(c,y),err,now);
test('14 fresh individually verified checks stay silent even without a new target',()=>{
  const c=completedCheck();a.validate(c);const h=health(c);assert.equal(h.level,'ok');assert.equal(h.n,14);assert.equal(a.healthMarkup(h),'');
  same(a.summarize(c,2027).mean,116750/14);
});
test('missed hourly runs alarm automatically at exactly three hours',()=>{
  const c=completedCheck(),t=Date.parse(checkTime);assert.equal(health(c,false,t+3*3600000-1).level,'ok');
  const h=health(c,false,t+3*3600000);assert.equal(h.level,'alarm');assert.match(h.detail,/3 Stunden/);assert.match(a.healthMarkup(h),/role="alert"/);
});
test('one inaccessible desk alarms immediately, preserves targets and last completed chart date',()=>{
  const c=completedCheck();c.lastReview.at='2027-01-05T13:15:00Z';c.lastReview.status='partial';
  const b=c.lastReview.checks.find(x=>x.bank==='ubs-wealth');b.status='unverified';delete b.url;b.note='Quelle nicht erreichbar';a.validate(c);
  const h=health(c,false,Date.parse(c.lastReview.at));assert.equal(h.level,'alarm');assert.equal(h.n,13);assert.match(h.detail,/UBS Wealth Management/);
  assert.equal(h.chartDate,'2027-01-05');same(a.summarize(c,2027).mean,116750/14);
});
test('network/format outage alarms with or without previously loaded ledger',()=>{
  const c=completedCheck();assert.match(health(c,true).title,/Datenabruf fehlgeschlagen/);
  assert.equal(a.sourceHealth(null,null,true).level,'alarm');assert.equal(a.sourceHealth(null,null,false).level,'loading');
});
test('legacy initial status is not a successful hourly review, archive is not monitored',()=>{
  assert.equal(health(p).level,'alarm');assert.equal(health(p,false,checkNow,2026).level,'archive');
  const c=completedCheck();c.lastReview.checks.pop();assert.equal(health(c).level,'alarm');
  const c2=completedCheck();c2.events=c2.events.filter(e=>e.bank!=='bofa');assert.equal(health(c2).level,'alarm');
});
test('invalid or duplicate check, missing URL, fabricated future status and absent full proof cannot turn green',()=>{
  let c=completedCheck();c.lastReview.checks.push(c.lastReview.checks[0]);assert.throws(()=>a.validate(c));
  c=completedCheck();delete c.lastReview.checks[0].url;assert.throws(()=>a.validate(c));
  c=completedCheck();assert.equal(health(c,false,Date.parse(checkTime)-6*60*1000).level,'alarm');
  c=completedCheck();delete c.lastReview.lastCompleteAt;assert.equal(health(c).level,'alarm');
});
const fetcher=require(path.join(__dirname,'fetch-sp500-market.cjs'));
const marketLedger=JSON.parse(fs.readFileSync(path.join(base,'sp500-market.json'),'utf8'));
const quoteTime=Date.parse('2027-01-05T16:30:00Z'), nowMarket=quoteTime+5*60*1000;
const epoch=s=>Date.parse(s)/1000;
function marketFixture(){
  return {chart:{result:[{meta:{symbol:'^GSPC',instrumentType:'INDEX',currency:'USD',regularMarketPrice:7500.125,regularMarketTime:quoteTime/1000,currentTradingPeriod:{regular:{start:epoch('2027-01-05T14:30:00Z'),end:epoch('2027-01-05T21:00:00Z')}}},timestamp:[epoch('2027-01-04T14:30:00Z'),epoch('2027-01-05T14:30:00Z')],indicators:{quote:[{close:[7450.25,7500.25]}]}}],error:null}};
}
test('independent market snapshot remains valid; no ETF or futures substitution',()=>{
  a.validateMarket(marketLedger);
  const c=marketFixture();c.chart.result[0].meta.symbol='SPY';assert.throws(()=>fetcher.parseYahoo(c,null,nowMarket));
  c.chart.result[0].meta.symbol='^GSPC';c.chart.result[0].meta.instrumentType='FUTURE';assert.throws(()=>fetcher.parseYahoo(c,null,nowMarket));
});
test('Yahoo quote timestamp and confirmed previous daily close parsed separately',()=>{
  const m=fetcher.parseYahoo(marketFixture(),null,nowMarket);assert.equal(m.quote.value,7500.13);assert.equal(m.quote.at,'2027-01-05T16:30:00.000Z');assert.deepEqual(m.history,[{date:'2027-01-04',close:7450.25}]);
  assert.equal(a.marketHealth(m,false,nowMarket).level,'ok');
  assert.equal(a.marketHealth(m,false,nowMarket+61*60000).level,'alarm');
  assert.equal(a.marketHealth({...m,status:'failed'},false,nowMarket).level,'alarm');
  assert.equal(a.marketHealth(m,true,nowMarket).level,'alarm');
});
test('current-day quote stays numeric; chart contains only consensus and no market line',()=>{
  const m=fetcher.parseYahoo(marketFixture(),null,nowMarket);
  const s=a.summarize(p,2027);assert.equal(m.history.length,1);assert.equal(m.quote.date,'2027-01-05');
  const chart=a.chart(s,'2026-12-31',true,m);
  assert.doesNotMatch(chart,/mwcs-market-line|Tageskurse|7\.500,13/);
  assert.equal((chart.match(/<path /g)||[]).length,1);
  const gap=a.quoteGap(s.mean,m.quote.value);same(gap.points,s.mean-m.quote.value);same(gap.pct,(s.mean/m.quote.value-1)*100);same(s.mean,116750/14);
});
test('older quote and malformed rows rejected; no stale overwrite',()=>{
  const m=fetcher.parseYahoo(marketFixture(),null,nowMarket),f=marketFixture();
  f.chart.result[0].meta.regularMarketTime-=3600;
  assert.throws(()=>fetcher.parseYahoo(f,m,nowMarket));
  const bad={...m,history:[{date:m.quote.date,close:7501}]};assert.throws(()=>a.validateMarket(bad));
});

test('manual complete research does not hide unavailable automatic bank monitor',()=>{const c=completedCheck();c.lastReview.method='manual';a.validate(c);const h=health(c);assert.equal(h.level,'alarm');assert.equal(h.n,14);assert.match(h.title,/Automatische Bankprüfung/);assert.match(h.detail,/14\/14 Ziele manuell/);});

test('only actual alarms render status hints for bank and market sources',()=>{
  const c=completedCheck(), m=fetcher.parseYahoo(marketFixture(),null,nowMarket);
  assert.equal(a.healthMarkup(a.sourceHealth(null,null,false)),'');
  assert.equal(a.healthMarkup(health(c,false,checkNow,2026)),'');
  assert.equal(a.healthMarkup(a.marketHealth(null,false,nowMarket)),'');
  assert.equal(a.healthMarkup(a.marketHealth(m,false,nowMarket)),'');
  for(const alarm of [a.sourceHealth(null,null,true),health(c,true),health(c,false,Date.parse(checkTime)+3*3600000),a.marketHealth(null,true,nowMarket),a.marketHealth(m,true,nowMarket),a.marketHealth(m,false,nowMarket+61*60000)]){
    const html=a.healthMarkup(alarm);assert.match(html,/role="alert"/);assert.match(html,/ALARM/);
  }
  assert.equal(a.healthMarkup(health(c)),'');
});
