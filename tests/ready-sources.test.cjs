'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),path=require('node:path');
const {ReadySources,lateNote,needsOf}=require('../src/core/ready-sources.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const make=(over={})=>{let t=1000,n=0;const defs={calendar:{fresh:100,stale:1000,limit:500,load:async()=>++n},...over};const s=new ReadySources(defs,{now:()=>t});return {s,pass:ms=>{t+=ms;},loads:()=>n};};

test('sources load at the same time, not one after the other',async()=>{
  const slow=v=>({fresh:1,stale:1,limit:2000,load:async()=>{await sleep(150);return v;}}),s=new ReadySources({a:slow(1),b:slow(2),c:slow(3)});
  const from=performance.now(),got=await s.read(['a','b','c']);assert.deepEqual([got.a.value,got.b.value,got.c.value],[1,2,3]);assert.ok(performance.now()-from<400);
});
test('a fresh answer is reused, a stale one is given at once and refreshed behind the scenes, an old one is reloaded',async()=>{
  const {s,pass,loads}=make();assert.equal((await s.read(['calendar'])).calendar.state,'loaded');pass(50);assert.equal((await s.read(['calendar'])).calendar.state,'fresh');assert.equal(loads(),1);
  pass(200);const old=(await s.read(['calendar'])).calendar;assert.equal(old.state,'stale');assert.equal(old.value,1);await sleep(5);assert.equal(s.peek('calendar').value,2);
  pass(5000);assert.equal((await s.read(['calendar'])).calendar.value,3);
});
test('a slow source is reported late instead of holding the answer up, and is ready the next time',async()=>{
  const {s}=make({calendar:{fresh:9e9,stale:9e9,limit:2000,load:async()=>{await sleep(120);return 'events';}}});
  const got=await s.read(['calendar'],{wait:20});assert.equal(got.calendar.state,'late');assert.match(lateNote(['calendar']),/^Your calendar didn’t answer in time, so it is not included\. Ask again/);
  await sleep(160);assert.equal((await s.read(['calendar'],{wait:20})).calendar.value,'events');assert.equal(lateNote(['weather']),'');assert.match(lateNote(['calendar','mail']),/calendar and email .* they are/);
});
test('warming while you speak means one load, not two; a failing source is not hammered',async()=>{
  let n=0;const s=new ReadySources({calendar:{fresh:9e9,stale:9e9,limit:900,load:async()=>{n++;await sleep(30);return 'x';}},mail:{fresh:1,stale:1,limit:900,load:async()=>{n+=100;throw new Error('no');}}});
  s.warm(['calendar']);s.warm(['calendar']);assert.equal((await s.read(['calendar'])).calendar.value,'x');assert.equal(n,1);
  assert.equal((await s.read(['mail'])).mail.state,'failed');s.warm(['mail']);s.warm(['mail']);assert.equal(n,101);
});
test('disconnecting drops the answer, even one still on its way; a changed city or day never reuses the old one',async()=>{
  let key='Athens';const s=new ReadySources({calendar:{fresh:9e9,stale:9e9,limit:900,load:async()=>{await sleep(30);return 'private';}},weather:{fresh:9e9,stale:9e9,limit:900,key:()=>key,load:async()=>'in '+key}});
  s.warm(['calendar']);s.forget('calendar');await sleep(50);assert.equal(s.peek('calendar'),null);
  assert.equal((await s.read(['weather'])).weather.value,'in Athens');key='Oslo';assert.equal((await s.read(['weather'])).weather.value,'in Oslo');
});
test('a source that never answers is given up at its own limit, and stopping the request ends the wait',async()=>{
  const s=new ReadySources({calendar:{fresh:1,stale:1,limit:40,load:()=>new Promise(()=>{})}});assert.equal((await s.read(['calendar'],{wait:900})).calendar.state,'failed');
  const c=new AbortController(),p=s.read(['calendar'],{wait:900,signal:c.signal});c.abort(new Error('Stopped.'));await assert.rejects(p,/Stopped/);
});
test('what a request needs is known from its words, and other requests load nothing',()=>{
  const p=require('../src/core/intent.cjs').parseIntent;assert.deepEqual(needsOf(p('Tolby, what’s next?')),['calendar']);assert.deepEqual(needsOf(p('Tolby, brief me now')),['calendar','mail','weather','disk','downloads']);
  assert.deepEqual(needsOf(p('What did I miss?')),['calendar','disk','downloads']);assert.deepEqual(needsOf(p('What did I miss?'),{off:true}),[]);assert.deepEqual(needsOf(p('Open Chrome')),[]);assert.deepEqual(needsOf(null),[]);
  const main=fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8');assert.match(main,/sources\.warm\(need\)/);assert.match(main,/write\(null\);calendarCache=null;sources\.forget\('calendar'\)/);assert.match(main,/store\.write\(url\);sources\.forget\('calendar'\)/);assert.equal(main.match(/sources\.forget\('mail'\)/g).length,2);
});
test('the brief says plainly when a source is missing',()=>{
  const text=require('../src/core/tolby-agent.cjs').composeBrief({now:new Date(2026,11,22,8),missing:lateNote(['mail'])});assert.match(text,/• Your email didn’t answer in time/);assert.doesNotMatch(text,/Nothing needs you yet/);
});

test('a folder that hangs is named, and is never opened a second time while the first try still hangs',async()=>{
  let n=0,release;const s=new ReadySources({downloads:{fresh:1,stale:1,limit:30,once:true,load:()=>{n++;return n===1?new Promise(r=>{release=r;}):Promise.resolve(['a.exe']);}}});
  assert.equal((await s.read(['downloads'],{wait:10})).downloads.state,'late');await sleep(50);
  const from=performance.now();assert.equal((await s.read(['downloads'],{wait:500})).downloads.state,'late');assert.ok(performance.now()-from<200);assert.equal(n,1);
  release(null);await sleep(5);assert.deepEqual((await s.read(['downloads'])).downloads.value,['a.exe']);assert.equal(n,2);
  assert.equal(lateNote(['calendar','disk','downloads']),'Your calendar, disk space and Downloads folder didn’t answer in time, so they are not included. Ask again in a moment.');
});
test('“nothing slipped through” only calls fine what was really looked at',()=>{
  const {report}=require('../src/core/tolby.cjs');
  assert.match(report([],{calendarConnected:true}).text,/^Nothing slipped through\. Your tasks, reminders, calendar, disk and Downloads look fine\.$/);
  const part=report([],{looked:{disk:true,downloads:false},calendarRead:false}).text;assert.equal(part,'Nothing slipped through. Your tasks, reminders and disk look fine.');
  assert.match(report([],{looked:{}}).text,/Your tasks and reminders look fine\. Connect your calendar/);
});
test('typing and pointing give the same head start as speaking, and their words are neither kept nor logged',()=>{
  const read=f=>fs.readFileSync(path.join(__dirname,'../src',f),'utf8'),main=read('main.cjs'),app=read('ui/app.js');
  assert.match(main,/handle\('ready',text=>\(\{warming:warmFor\(text\)\.length>0\}\)\)/);assert.match(main,/chip=liveChip\((?:event\.text|meant=asRequest\(event\.text\))\);\}catch\{\}\s*warmFor\(event\.text\);/);
  const body=/function warmFor\(text\)\{[\s\S]*?\n\}/.exec(main)[0];assert.doesNotMatch(body,/save\(|persist|console|addMessage/);
  assert.match(read('preload.cjs'),/ready:text=>invoke\('ready',text\)/);assert.match(app,/setTimeout\(\(\)=>getReady\(commandInput\.value\),120\)/);assert.equal(app.match(/b\.dataset\.say=chip\.say/g).length,3);
});
