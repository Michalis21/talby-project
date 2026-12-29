'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {loadSet,grade,greekShare,run,dryRunFixtures,main,worstCase}=require('../scripts/benchmark-models.cjs');

test('the benchmark set is valid and covers English, Greek and mixed requests',()=>{
  const set=loadSet();
  const langs=new Set(set.tasks.map(t=>t.lang));
  for(const l of ['en','el','mixed'])assert.ok(langs.has(l),l);
  assert.ok(set.tasks.length>=15);
  assert.ok(set.tasks.some(t=>Array.isArray(t.history)),'one task needs earlier context');
});

test('grading is objective: facts, language, accents, length and JSON',()=>{
  assert.equal(grade('Η πρωτεύουσα είναι η Ρώμη.',[{type:'regexI',value:'ρωμη'},{type:'language',value:'el'}]).pass,true);
  assert.equal(grade('Το σχολείο κλείνει τη Δευτέρα.',[{type:'regexI',value:'δευτερ'}]).pass,true,'accents do not matter');
  assert.deepEqual(grade('Rome.',[{type:'language',value:'el'}]).failed,['language:el']);
  assert.ok(greekShare('Γεια σου, Nikos!')>0.5&&greekShare('hello 123')===0);
  assert.equal(grade('```json\n{"city":"Paris","population_millions":2.1}\n```',[{type:'json',value:['city','population_millions']}]).pass,true);
  assert.equal(grade('{"city":"Paris"}',[{type:'json',value:['city','population_millions']}]).pass,false);
  assert.equal(grade('x'.repeat(41),[{type:'maxChars',value:40}]).pass,false);
});

test('a dry run exercises the whole harness without the network, and the report holds no answers',async()=>{
  const set=loadSet(),{routes,fetcher,keys}=dryRunFixtures(set.tasks);
  const seen=[];const report=await run({routes,tasks:set.tasks,keys,fetcher,onResult:r=>seen.push(r)});
  assert.equal(seen.length,routes.length*set.tasks.length);
  const [a,b]=report.summary;
  assert.equal(a.passed,a.total,'the always-right model passes every task');
  assert.equal(b.byLang.el.passed,0,'answering Greek requests in English fails');
  assert.deepEqual(b.errors,{upstream:1});assert.equal(b.costPerPassMicro,null,'no cost per pass when an attempt has no price');
  assert.ok(a.costMicro>0&&a.costPerPassMicro>0&&a.medianLatencyMs!==null);
  const json=JSON.stringify(report);
  assert.ok(!json.includes('Canberra is the capital')&&!json.includes('Ρώμη'),'answers are never stored');
});

test('a live run needs explicit confirmation and stays under its spending limit',async t=>{
  // Exercise the spending guard while the fixture's pricing is current.
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-11-29T12:00:00Z')});
  const saved={...process.env};t.after(()=>{for(const k of Object.keys(process.env))if(!(k in saved))delete process.env[k];Object.assign(process.env,saved);});
  const log=t.mock.method(console,'log',()=>{});
  delete process.env.TALBY_BENCH_LIVE;
  await assert.rejects(main(['--live']),/TALBY_BENCH_LIVE=1/);
  process.env.TALBY_BENCH_LIVE='1';
  process.env.TALBY_ROUTES=JSON.stringify([{id:'anthropic:claude-opus-5-5',keyEnv:'BENCH_TEST_KEY',plans:['premium'],authorized:true}]);
  await assert.rejects(main(['--live']),/None of the configured routes/);
  process.env.BENCH_TEST_KEY='not-a-real-key';
  const realFetch=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;throw new Error('no network in tests');};t.after(()=>{globalThis.fetch=realFetch;});
  await assert.rejects(main(['--live','--max-usd','0.000001']),/Worst-case cost/);
  assert.equal(calls,0,'nothing is sent when the limit could be exceeded');
  assert.ok(worstCase([{inputUsdPerMillion:1,outputUsdPerMillion:1,maxOutput:800}],[{prompt:'hi',checks:[]}])>0);
  log.mock.restore();
});
