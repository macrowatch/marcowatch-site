const {test}=require('node:test');
const assert=require('node:assert/strict');
const m=require('../../fed-discount.js');
const dataset=require('../../fed-discount.json');
test('real official data validates and preserves amounts',()=>{
 const d=m.validate(dataset),p=d.points.at(-1);
 assert.ok(d.points.length>=1252);
 assert.equal(m.amount(p),p.slice(1).reduce((a,b)=>a+b,0)/1000);
 assert.equal(m.amount(['2026-12-30',13053,0,12]),13.065);
 assert.equal(m.amount(['2026-12-30',13053,0,12],'seasonal'),.012);
});
test('never converts missing to zero',()=>{
 assert.throws(()=>m.validate({...dataset,points:[['2026-12-30',13053,null,12]]}));
});
test('range and chart',()=>{
 const pts=m.select(dataset.points,'3y');
 assert.ok(pts.length>150&&pts.length<160);
 assert.ok(m.chart(pts,'total',true).includes('Wöchentlich ausstehende Kredite'));
 assert.ok(!m.chart(pts,'seasonal').includes('NaN'));
 assert.ok(!m.chart(dataset.points,'secondary',true).includes('NaN'));
});
test('alerts only when necessary',()=>{
 const d={...dataset,checkedAt:'2027-01-02T12:00:00Z',status:'ok'};
 assert.equal(m.warning(d,false,Date.parse('2027-01-02T13:00:00Z')),'');
 assert.match(m.warning(d,false,Date.parse('2027-01-02T16:00:00Z')),/ALARM/);
 assert.match(m.warning({...d,status:'stale'},false),/ALARM/);
 assert.match(m.warning(d,true),/ALARM/);
});
