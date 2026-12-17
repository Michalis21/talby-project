const test=require('node:test'),assert=require('node:assert/strict');
const s=require('../src/core/tolby-cloud-sync.cjs');const {parseIntent}=require('../src/core/intent.cjs');
test('only https page and price watches are sent, with nothing else',()=>{
  const jobs=s.buildJobs([{id:'a1',kind:'watch',url:'https://shop.example/tv',interval:'hourly',when:{op:'below',value:80},next:1,createdAt:2,secret:'x'},{id:'b',kind:'watch',url:'http://plain.example'},{id:'c',kind:'folder',folder:'downloads'},{id:'d',kind:'briefing',text:'my calendar'},null]);
  assert.deepEqual(jobs,[{id:'a1',kind:'watch',url:'https://shop.example/tv',label:'shop.example',when:{op:'below',value:80},everyMs:3600000}]);
  assert.equal(s.buildJobs(Array.from({length:20},(_,i)=>({id:'w'+i,kind:'watch',url:'https://x.example/'+i}))).length,8);
});
test('toggle phrases',()=>{
  assert.equal(s.parseCloudToggle('Let Tolby keep working while my PC is off').on,true);
  assert.equal(s.parseCloudToggle('Stop Tolby working while my PC is off').on,false);
  assert.equal(s.parseCloudToggle('Turn on cloud Tolby').on,true);assert.equal(s.parseCloudToggle('turn off cloud tolby').on,false);
  assert.equal(parseIntent('Let Tolby keep watching while my PC is off').topic,'tolby-cloud');assert.equal(s.parseCloudToggle('open the cloud folder'),null);
});
test('what comes back is logged with its reason and acknowledged',()=>{
  const r=s.intake([{id:'i1',title:'TV: price condition met',text:'TV is now $70',why:'A price watch you set'},{bad:1}]);
  assert.equal(r.ids.length,1);assert.match(r.lines[0].text,/found while your PC was off/);
});
test('only public-knowledge scheduled questions go to the cloud, never anything personal',()=>{
  const {buildJobs}=require('../src/core/tolby-cloud-sync.cjs');
  const mk=(id,text,freq='daily')=>({id,kind:'request',text,rule:{freq,time:'07:30'},next:1});
  const jobs=buildJobs([mk('a','What is the weather in Athens today?'),mk('b','Tell me the news headlines','weekly'),mk('c','What are my tasks and the weather?'),mk('d','Brief me'),mk('e','Read my email news')]);
  assert.equal(JSON.stringify(jobs.map(j=>[j.id,j.kind,j.everyMs])),JSON.stringify([['a','brief',86400000],['b','brief',604800000]]));
});
