const test=require('node:test'),assert=require('node:assert/strict'),api=require('../../inflation-consensus.js'),published=require('../../inflation-consensus.json');
const fixture=()=>({schema:'macrowatch-us-cpi-consensus-v1',checkedAt:'2027-01-01T20:00:00Z',sources:[1,2,3].map((n)=>({id:'s'+n,name:'Source '+n,check:'verified',releases:[{date:'2026-12',url:'https://example.com/',quarters:{'2027-Q1':n,'2027-Q2':n+1,'2027-Q3':n+2,'2027-Q4':n+3}}]})).concat([{id:'pending',name:'Pending Bank',check:'uncertain',note:'Full quarterly path missing',evidenceUrl:'https://example.com/',releases:[]}])});
test('published dataset schema remains valid with future revisions',()=>{api.validate(published);assert.ok(api.years(published).length)});
test('fixed sample ignores pending sources and activates complete new forecasts',()=>{const p=api.validate(fixture());assert.deepEqual(api.years(p),[2027]);const s=api.summarize(p,2027);assert.equal(s.rows.length,3);assert.deepEqual(s.points.map(x=>x.mean),[2,3,4,5]);assert.match(api.chart(s),/2,00/);p.sources[3].releases.push({date:'2027-01-01',url:'https://example.com/new',quarters:{'2027-Q1':4,'2027-Q2':5,'2027-Q3':6,'2027-Q4':7}});p.sources[3].check='verified';api.validate(p);const next=api.summarize(p,2027);assert.equal(next.rows.length,4);assert.deepEqual(next.points.map(x=>x.mean),[2.5,3.5,4.5,5.5]);});
test('partial forecasts, bad data and warnings',()=>{const p=fixture();p.sources[0].releases[0].quarters['2027-Q1']='2';assert.throws(()=>api.validate(p));const b=fixture();delete b.sources[0].releases[0].quarters['2027-Q1'];assert.equal(api.summarize(b,2027).rows.length,3);assert.deepEqual(api.summarize(b,2027).points.map(x=>x.n),[2,3,3,3]);const c=fixture();c.sources[3].check='verified';assert.throws(()=>api.validate(c));const d=fixture();d.sources[0].check='uncertain';assert.match(api.warning(d,api.summarize(d,2027),false,Date.parse(d.checkedAt)),/Source 1/);assert.match(api.warning(d,api.summarize(d,2027),true,Date.parse(d.checkedAt)),/Datenabruf/);});

test('all 17 named sources are registered exactly once',()=>{
 const ids=['td','ing','rbc','scotia','wells','danske','fannie','goldman-sachs','jpmorgan','morgan-stanley','bofa','citi','deutsche-bank','ubs','barclays','bnp-paribas','usbank'];
 for(const id of ids)assert.equal(published.sources.filter(s=>s.id===id).length,1,id);
});
test('partial, offsetting and same-date changes remain individually visible; new sources are not revisions',()=>{
 const p=fixture();
 p.sources[0].releases.push({date:'2027-01-02',recordedAt:'2027-01-02T10:00:00Z',url:'https://example.com/new1',quarters:{'2027-Q1':2}});
 p.sources[1].releases.push({date:'2027-01-02',recordedAt:'2027-01-02T10:00:00Z',url:'https://example.com/new2',quarters:{'2027-Q1':1}});
 p.sources[0].releases.push({date:'2027-01-02',recordedAt:'2027-01-02T11:00:00Z',url:'https://example.com/newer',quarters:{'2027-Q2':4}});
 p.sources[3].releases.push({date:'2027-01-03',url:'https://example.com/new3',quarters:{'2027-Q1':5,'2027-Q2':5,'2027-Q3':5,'2027-Q4':5}});
 api.validate(p);
 const h=api.revisions(p,2027);assert.equal(h.changes.length,3);assert.equal(h.points.length,4);assert.equal(h.points[0].means['2027-Q1'],2);assert.equal(h.points[1].means['2027-Q1'],2);assert.equal(h.points[1].changes.length,2);
 assert.equal(h.points.at(-1).n,4);assert.equal(api.summarize(p,2027).rows.length,4);assert.equal(api.summarize(p,2027).rows[0].quarters['2027-Q4'],4);assert.match(api.historyChart(h,'2027-Q1'),/Korrekturen/);assert.match(api.revisionTable(h,2027),/Source 1/);
});
test('documented past revisions are retained in published data',()=>{
 const h=api.revisions(published,2027);
 assert.ok(h.changes.some(c=>c.id==='rbc'&&c.quarter==='2027-Q1'&&c.old===3.4&&c.value===3.1));
 assert.ok(h.changes.some(c=>c.id==='fannie'&&c.quarter==='2027-Q4'&&c.old===1.6&&c.value===1.4));
});

test('2027 has numeric data for all 17 sources, including sparse and other measure forecasts',()=>{
 const s=api.summarize(published,2027),h=api.revisions(published,2027);
 assert.equal(s.rows.length,17);assert.ok(s.cpiCount>=15);
 assert.ok(s.points[3].values.some(v=>v.id==='morgan-stanley'));
 assert.ok(s.points[3].values.some(v=>v.id==='citi'));
 assert.ok(s.groups.find(g=>g.key==='core_pce_end|2027').values.some(v=>v.id==='goldman-sachs'));
 assert.ok(s.groups.find(g=>g.key==='pce_q|2027-Q4').values.some(v=>v.id==='jpmorgan'));
 assert.ok(s.groups.find(g=>g.key==='cpi_year_open|2027').values.some(v=>v.id==='bofa'));
 const html=api.sourcesHTML(published,s,2027);
 assert.doesNotMatch(html,/Quartale fehlen|Kein Wert 2027/);
 assert.equal((html.match(/class="mwi-source"/g)||[]).length,17);
 assert.match(api.groupCards(s,h),/Goldman Sachs/);
 assert.ok(h.changes.some(c=>c.id==='morgan-stanley'&&c.old===1.9&&c.value===2));
 assert.ok(h.changes.some(c=>c.id==='rbc'&&c.metric==='cpi_annual'));
});
test('isolated annual or PCE values never alter CPI quarter means and observe their own revisions',()=>{
 const p=fixture(),base=api.summarize(p,2027);
 p.sources[3].observations=[{metric:'core_pce_end',period:'2027',value:2.1,date:'2026-12',url:'https://example.com/'},{metric:'core_pce_end',period:'2027',value:2.5,date:'2027-01-01',url:'https://example.com/'}];
 const s=api.summarize(api.validate(p),2027);
 assert.equal(s.rows.length,4);assert.deepEqual(s.points.map(x=>x.mean),base.points.map(x=>x.mean));assert.equal(s.groups[0].mean,2.5);
 const h=api.revisions(p,2027);assert.equal(h.changes[0].old,2.1);assert.equal(h.changes[0].value,2.5);assert.match(api.historyChart(h,'core_pce_end|2027'),/N=1/);
 p.sources[3].observations[0].period='2027-Q1';assert.throws(()=>api.validate(p));
});
