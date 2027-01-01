const {test}=require('node:test'),assert=require('node:assert/strict');
const api=require('../../rate-consensus.js'),{snapshot,calendar}=require('./refresh-rate-market.cjs');
const bank=require('../../policy-rate-forecasts.json'),published=require('../../rate-forecast.json');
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
test('current quarter included; rates are separate from probabilities',()=>{
 assert.deepEqual(api.upcoming(now),['2027-Q1','2027-Q2','2027-Q3','2027-Q4']);
 assert.equal(api.bankValue({fedBasis:'upper',rates:{USA:{'2027-Q1':4.75}}},'USA','2027-Q1'),4.625);
 assert.equal(api.bankValue({rates:{USA:{'2027-Q1':4.75}}},'USA','2027-Q1'),null);
 for(const id of ['USA','EUR','JPN','GBR'])for(const q of api.upcoming(now)){const v=api.bankConsensus(bank,id,q);assert.ok(v.n>=3);assert.ok(Number.isFinite(v.mean))}
 assert.ok(api.bankConsensus(bank,'USA','2027-Q1').delta>0);
});
test('render publishes all current quarters and sourced market and bank averages',()=>{
 assert.equal(published.schema,'macrowatch-fed-meetings-v2');
 const html=api.render(published,bank,now);
 assert.match(html,/Bankprognose/);assert.match(html,/2027 · Q1/);assert.match(html,/2027 · Q4/);assert.match(html,/N=/);assert.match(html,/17\.11\./);assert.match(html,/Scotiabank/);
 assert.doesNotMatch(html,/undefined|NaN/);
});
