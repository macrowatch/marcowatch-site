const {test}=require('node:test'),assert=require('node:assert/strict');
const api=require('../../rate-consensus.js'),{snapshot,calendar}=require('./refresh-rate-market.cjs');
const published=require('../../rate-forecast.json');
const now=new Date('2027-01-01T22:00:00Z');
const rows=(date,venue,day,values)=>['CUT-50','CUT-25','HOLD','HIKE-25','HIKE-50'].flatMap((outcome,i)=>values[i]===null?[]:[{meeting_date:date,venue,day,outcome,probability:values[i]}]);
test('latest daily snapshot only; no duplicates or historical mixing',()=>{
 const old=rows('2027-03-17','kalshi','2026-12-30',[0,0,.9,.1,0]);
 const cur=rows('2027-03-17','kalshi','2027-01-01',[.01,.02,.2,.75,.02]);
 const f=rows('2027-03-17','futures','2027-01-01',[null,null,.1,.9,null]);
 const cancelled=rows('2027-12-08','kalshi','2027-01-01',[0,0,1,0,0]);
 const v=snapshot([old,cur,cur,f,cancelled],now);
 const m=api.marketMeeting(v,'2027-Q1',now).value;
 assert.equal(m.n,2);assert.ok(Math.abs(m.prob.hike-83.5)<1e-8);assert.equal(m.winner,'hike');assert.ok(v.meetings.every(m=>m.date!=='2027-12-08'));assert.ok(calendar.includes('2027-11-17'));
});
test('missing outcomes and stale exchange not a false zero; no market for cancelled December',()=>{
 const data=snapshot([rows('2027-03-17','kalshi','2027-01-01',[0,0,.2,.8,null]),rows('2027-03-17','futures','2027-01-01',[null,null,.2,.8,null]),rows('2027-03-17','polymarket','2026-12-20',[0,0,0,1,0])],now);
 assert.equal(api.marketMeeting(data,'2027-Q1',now).value.n,1);
 assert.equal(api.marketMeeting(data,'2027-Q4',now).date,'2027-11-17');
 assert.equal(api.marketMeeting(data,'2027-Q4',now).value,null);
});
test('compact market-only quarterly render retains next meeting and all source details',()=>{
 assert.deepEqual(api.upcoming(now),['2027-Q1','2027-Q2','2027-Q3','2027-Q4']);
 const mk=snapshot([
  rows('2027-01-27','kalshi','2027-01-01',[0,.01,.09,.9,0]),
  rows('2027-03-17','kalshi','2027-01-01',[0,.03,.22,.75,0])
 ],now);
 const html=api.render(mk,now);
 assert.match(html,/27\.01\./);assert.match(html,/nächste Sitzung mit Marktdaten/);assert.match(html,/Letzte Zinsentscheidung je Quartal/);assert.equal((html.match(/<td class="mwr-market"/g)||[]).length,1);assert.match(html,/2027-01-27/);assert.match(html,/2027-03-17/);assert.match(html,/17\.03\./);assert.match(html,/2027 · Q1/);assert.match(html,/2027 · Q4/);assert.match(html,/90,0%/);assert.match(html,/75,0%/);
 assert.doesNotMatch(html,/Bankprognose|Zielbandmitte|Basispunkt|Scotiabank|undefined|NaN/);
 assert.equal(published.schema,'macrowatch-fed-meetings-v2');
});
test('Fed January stays pending regardless of BIS carry-forward; actual statement is required',()=>{
 const mk=snapshot([rows('2027-01-27','kalshi','2027-01-01',[0,.01,.09,.9,0])],now);
 const before=api.historyState('Fed (USA)','2027-01',{change:0,rate:4.125},null,mk,now);
 assert.equal(before.state,'unknown');assert.equal(before.pending,true);assert.match(before.label,/27\.01\.2027/);
 const after=new Date('2027-01-28T12:00Z');
 assert.equal(api.historyState('Fed (USA)','2027-01',{change:0},null,mk,after).state,'unknown');
 const confirmed={schema:'macrowatch-fed-decisions-v1',decisions:[{date:'2027-01-27',action:'hold',url:'https://www.federalreserve.gov/statement'}]};
 assert.equal(api.historyState('Fed (USA)','2027-01',{change:0},confirmed,mk,after).state,'hold');
 assert.equal(api.historyState('Fed (USA)','2027-01',{change:0},confirmed,mk,now).state,'unknown');
 assert.equal(api.historyState('Fed (USA)','2027-01',{change:.25},null,mk,now).state,'unknown');
 assert.equal(api.historyState('EZB (Eurozone)','2027-01',{change:0},null,mk,now).state,'unknown');
 assert.equal(api.historyState('EZB (Eurozone)','2026-12',{change:0},null,mk,now).state,'hold');
});
