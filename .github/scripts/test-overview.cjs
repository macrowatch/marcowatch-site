const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {gzipSync} = require('node:zlib');
const path = require('node:path');
const code = fs.readFileSync(path.join(__dirname, '../../overview-data.js'), 'utf8');
const payload = JSON.stringify({data: Object.fromEntries(
  ['USA','CHN','JPN','FRA','DEU','AUS'].map(k=>[k,{inflation:{value:1}}])),
  histories:{test:[]}, heatmap:{cb:{rows:[]}}});
function setup(mode='gzip', supportsGzip=true) {
  const calls=[];
  const location={href:'https://example.test/marcowatch-site/'};
  const window={fetch:async (url, init)=>{
    const u=new URL(url,location.href); calls.push(u.pathname);
    if (u.origin!==new URL(location.href).origin) return new Response('untouched');
    if (u.pathname.endsWith('/data.json.gz'))
      return mode==='gzip'?new Response(gzipSync(payload)):new Response('',{status:404});
    if (u.pathname.endsWith('/data.json'))
      return mode==='plain'?new Response(payload):new Response('',{status:404});
    const p=u.pathname.match(/data-part-(\d)\.txt$/);
    if(p){const n=Number(p[1]);const length=Math.ceil(payload.length/5);
      return mode==='parts'?new Response(payload.slice((n-1)*length,n*length)):new Response('',{status:503});}
    return new Response('untouched');
  }};
  vm.runInNewContext(code,{window, location, URL, Response, AbortController,
    DecompressionStream:supportsGzip?DecompressionStream:undefined,setTimeout,clearTimeout,Date});
  return {window,calls};
}
test('concurrent chart requests share one gzip load; manual refresh really refreshes',async()=>{
  const {window,calls}=setup();
  const values=await Promise.all(['refresh','policy','hm','hm'].map(k=>window.fetch('./data.json?'+k+'=1').then(r=>r.json())));
  assert.equal(calls.length,1);assert.equal(calls[0],'/marcowatch-site/data.json.gz');
  assert.deepEqual(values[0],JSON.parse(payload));
  assert.deepEqual(values[1],values[0]);
  await window.fetch('./data.json?hm=2');
  assert.equal(calls.length,1);
  await window.fetch('./data.json?refresh=2');
  assert.equal(calls.length,2);
});
test('plain JSON fallback, including browser without native gzip decompressor',async()=>{
  for(const supportsGzip of [true,false]){
    const {window,calls}=setup('plain',supportsGzip);
    assert.deepEqual(await (await window.fetch('./data.json?refresh=1')).json(),JSON.parse(payload));
    assert.equal(calls.length,supportsGzip?2:1);
  }
});
test('old split-only release works and parallel consumers share all five parts',async()=>{
  const {window,calls}=setup('parts');
  const responses=await Promise.all([window.fetch('./data.json?refresh=1'),window.fetch('./data.json?hm=1')]);
  assert.deepEqual(await responses[0].json(),JSON.parse(payload));
  assert.deepEqual(await responses[1].json(),JSON.parse(payload));
  assert.equal(calls.length,7);
});
test('failure is retryable; other origin and unrelated fetches are untouched',async()=>{
  const {window,calls}=setup('fail');
  await assert.rejects(window.fetch('./data.json?refresh=1'),/Makrodaten/);
  const n=calls.length;
  await assert.rejects(window.fetch('./data.json?refresh=2'),/Makrodaten/);
  assert.equal(calls.length,n*2);
  assert.equal(await (await window.fetch('./version.json')).text(),'untouched');
  assert.equal(await (await window.fetch('https://elsewhere.test/data.json')).text(),'untouched');
});
