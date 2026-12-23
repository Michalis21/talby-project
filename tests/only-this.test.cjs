'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest:q}=require('../src/core/request-routing.cjs'),{runWindowAction,validateWindowStep,previousWindow}=require('../src/core/window-control.cjs'),{validateActionResult,actionReview}=require('../src/core/action-registry.cjs'),{forget}=require('../src/core/only-this.cjs'),{liveChip}=require('../src/core/intent-chip.cjs');
// A desktop: windows front to back, as Windows lists them.
function desktop(...apps){
  let list=apps.map((a,i)=>({handle:(256+i).toString(16),pid:100+i,app:a.app||a,title:'private',width:a.away?160:900,height:a.away?28:700,...(a.away?{away:true}:{}),stuck:a.stuck}));const calls=[];
  const set=(w,away)=>{w.away=away;w.width=away?160:900;w.height=away?28:700;};
  const host={call:async p=>{if(p.action==='apps')return {windows:list.map(w=>({...w}))};
    const w=list.find(x=>x.handle===p.target.handle&&x.pid===p.target.pid);if(!w)throw new Error('gone');calls.push(p.op+' '+w.app);
    if(p.op==='minimize'){if(w.stuck)return {verified:false};set(w,true);}else{set(w,false);list=[w,...list.filter(x=>x!==w)];}return {verified:true};}};
  const go=async(text,front)=>{const step=typeof text==='string'?q(text):text,got=await runWindowAction(validateWindowStep(step),{host,talbyPid:1,remembered:front&&(()=>list.find(w=>w.app===front))});validateActionResult('window',got,step);return got;};
  return {calls,go,out:()=>list.filter(w=>!w.away).map(w=>w.app),close:app=>{list=list.filter(w=>w.app!==app);}};
}
test('one window stays, whatever words are used for it (CAT-A441)',()=>{
  for(const t of ['Close everything except Chrome','hide all windows but chrome','only show Chrome','leave only Chrome open','help me focus on Chrome','minimize all apps except for Chrome','show only Chrome'])assert.deepEqual(q(t),{type:'window',op:'only',app:'chrome'},t);
  for(const t of ['Close all other windows','hide everything but this','minimize everything else','close the other windows','close all windows but this one','keep only this window'])assert.deepEqual(q(t),{type:'window',op:'only',target:'current'},t);
  assert.deepEqual(q('Close everything except Chrome and Word'),{type:'window',op:'only',app:'chrome and word'});
  for(const t of ['Bring them back','bring everything back','bring my windows back','show my windows again','restore all windows','bring back my other windows'])assert.deepEqual(q(t),{type:'window',op:'return'},t);
  for(const t of ['just show me the news','help me focus on my essay','close all other tabs','bring back chrome','show everything','let me focus on work','bring the kids back','only show me cheap flights','close everything'])assert.ok(!['only','return'].includes(q(t).op),t);
});
test('the others are put away and come back exactly as they were',async()=>{
  forget();const d=desktop('winword','chrome','notepad',{app:'spotify',away:true},'excel');
  const r=await d.go('Close everything except Chrome');
  assert.equal(r.message,'Just Chrome now. I put 3 other windows away and closed nothing, so your work is safe. Say “Bring them back” when you’re done.');assert.deepEqual(d.out(),['chrome']);assert.ok(!d.calls.some(c=>/^close/.test(c)));
  const b=await d.go(r.undo);assert.equal(b.message,'All 3 windows are back.');assert.deepEqual(d.out(),['winword','notepad','excel','chrome']);assert.ok(!d.calls.includes('restore spotify'));
});
test('two apps can stay, and nothing moves when the app is not open',async()=>{
  forget();let d=desktop('winword','chrome','notepad');assert.match((await d.go('Close everything except Chrome and Word')).message,/^Just Chrome and Microsoft Word now\. I put one other window away/);
  d=desktop('winword','chrome');await assert.rejects(d.go('Only show Excel'),/Excel isn’t open, so I left your windows as they are/);assert.deepEqual(d.calls,[]);
  assert.match((await desktop('chrome').go('Only show Chrome')).message,/already/);
  await assert.rejects(d.go('Close all other windows'),/not sure which window to keep/);assert.match((await d.go('Close all other windows','winword')).message,/^Just Microsoft Word now/);
});
test('a window that will not move is named, and one closed meanwhile is not promised',async()=>{
  forget();const d=desktop('chrome',{app:'winword',stuck:true},'notepad','excel');assert.match((await d.go('Only show Chrome')).message,/Word didn’t move/);
  d.close('excel');assert.equal((await d.go('Bring them back')).message,'Your window is back. One was closed since.');
  assert.match((await d.go('Bring them back')).message,/already out/);
});
test('after the desktop was shown, every window comes back',async()=>{
  forget();const d=desktop({app:'chrome',away:true},{app:'notepad',away:true});assert.equal((await d.go('Bring my windows back')).message,'Both windows are back.');assert.equal(d.out()[0],'chrome');
});
test('the review and the live hint say what happens, and odd shapes are refused',()=>{
  assert.match(actionReview(q('Close everything except Chrome')).data,/Nothing is closed/);assert.match(JSON.stringify(liveChip('only show chrome')||{}),/Only|\{\}/);
  assert.throws(()=>validateWindowStep({type:'window',op:'return',app:'x'}));assert.throws(()=>validateWindowStep({type:'window',op:'only'}));
});
