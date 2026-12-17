const test=require('node:test'),assert=require('node:assert/strict');
const {parseWatch,ScreenWatch,found}=require('../src/core/screen-watch.cjs');
test('parses watch phrasings',()=>{
  assert.deepEqual(parseWatch('Tell me when this window says Download complete'),{type:'help',topic:'screen-watch',op:'start',phrase:'download complete'});
  assert.equal(parseWatch('Watch this window for "Build succeeded"').phrase,'build succeeded');
  assert.equal(parseWatch('Tolby, let me know when my screen shows done').phrase,'done');
  assert.equal(parseWatch('Stop watching').op,'stop');assert.equal(parseWatch('What are you watching?').op,'status');
  for(const t of ['Tell me a joke','Tell me when it is 5 pm','Watch a movie'])assert.equal(parseWatch(t),null,t);
});
test('matches phrases despite OCR spacing and case',()=>{
  assert.ok(found('Files:  DOWNLOAD   Complete (3 of 3)','download complete'));assert.ok(found('Exported OK','ok'));
  assert.ok(!found('Downloading… 40%','download complete'));
});
test('finds, stops itself, and times out',async()=>{
  let t=0,text='working',timers=[];const ev=[];
  const w=new ScreenWatch({read:async()=>text,onFound:(p)=>ev.push('found:'+p),onEnd:r=>ev.push('end:'+r),now:()=>t,everyMs:10,maxMs:100,setTimer:(f)=>{timers.push(f);return 1;},clearTimer:()=>{}});
  assert.ok(w.start('all done'));assert.equal(await w.tick(),'looking');text='All done!';assert.equal(await w.tick(),'found');assert.deepEqual(ev,['found:all done']);assert.equal(w.status(),null);
  w.start('never');t=200;assert.equal(await w.tick(),'timeout');assert.equal(ev.at(-1),'end:timeout');
});
test('gives up when the window cannot be read, and one watch at a time',async()=>{
  const ev=[];const w=new ScreenWatch({read:async()=>null,onEnd:r=>ev.push(r),setTimer:()=>1,clearTimer:()=>{}});
  w.start('x1');for(let i=0;i<5;i++)await w.tick();assert.equal(ev.at(-1),'gone');
  w.start('one');w.start('two');assert.equal(w.status().phrase,'two');
});

test('"then" follow-up: parsed, safe ones allowed, risky ones refused',()=>{
  const {parseWatch,safeThen}=require('../src/core/screen-watch.cjs');
  const {previewRoute}=require('../src/core/request-routing.cjs');
  const w=parseWatch('Tell me when this window says done, then set a timer for 5 minutes');
  assert.equal(w.phrase,'done');assert.equal(w.then,'set a timer for 5 minutes');
  assert.equal(parseWatch('watch this window for finished and then mute').then,'mute');
  assert.equal(parseWatch('tell me when this window says done').then,undefined);
  assert.equal(require('../src/core/request-routing.cjs').interpretRequest('Tell me when this window says file, then set a timer for 7 minutes',{messages:[],now:2e5}).topic,'screen-watch');
  const r=t=>previewRoute(t,{messages:[],now:2e5});
  for(const t of ['set a timer for 5 minutes','mute','turn the volume down'])assert.equal(safeThen(r(t)),true,t);
  assert.equal(safeThen(r('write build finished on my screen in green'),'write build finished on my screen in green'),true);
  assert.equal(safeThen(r('clear my screen notes'),'clear my screen notes'),false);
  for(const t of ['shut down','lock my screen','open chrome','delete my files'])assert.equal(safeThen(r(t)),false,t);
});
