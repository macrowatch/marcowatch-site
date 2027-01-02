const {test}=require('node:test'),assert=require('node:assert/strict');
const api=require('../../fed-repo.js');
const d={schema:'macrowatch-fed-repo-v1',series:'RPONTTLD',checkedAt:'2027-01-02T13:00:00Z',status:'ok',expectedDate:'2026-12-31',points:[['2000-01-03',8.99],['2023-12-31',1],['2026-12-29',0],['2026-12-31',20.5]]};
test('official zero retained, published total displayed, history selection',()=>{
 assert.equal(api.validate(d),d);
 assert.deepEqual(api.select(d.points,'1m'),[['2026-12-29',0],['2026-12-31',20.5]]);
 assert.equal(api.select(d.points,'all').length,4);
 assert.match(api.chart(d.points,true),/31\.12\.2026/);
 assert.doesNotMatch(api.chart(d.points,true),/NaN|undefined/);
 assert.equal(api.nearest(d.points,Date.parse('2026-12-30')),2);
});
test('unverified data rejected and alert only for stale or failed source',()=>{
 assert.throws(()=>api.validate({...d,points:[['2026-12-31',-1]]}));
 assert.throws(()=>api.validate({...d,points:[['2026-12-31',1],['2026-12-31',2]]}));
 assert.equal(api.warning(d,false,Date.parse('2027-01-02T14:00:00Z')),'');
 assert.match(api.warning(d,false,Date.parse('2027-01-02T16:00:00Z')),/ALARM/);
 assert.match(api.warning({...d,status:'failed'},false),/ALARM/);
 assert.match(api.warning(d,true),/ALARM/);
});
