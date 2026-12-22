'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {describeChange,checkOutcome}=require('../src/core/outcome-check.cjs');
const {validateActionResult}=require('../src/core/action-registry.cjs');

const el=(role,name,extra={})=>({role,name,value:'',enabled:true,actions:[],...extra});
const view=(title,elements)=>({index:1,title,app:'Notepad',elements});

test('a new dialog is reported first, by name',()=>{
  const before=view('Untitled - Notepad',[el('Button','Save'),el('Edit','Text editor')]);
  const after=view('Untitled - Notepad',[el('Button','Save'),el('Edit','Text editor'),el('Window','Save as'),el('Button','Cancel')]);
  const r=describeChange(before,after);
  assert.equal(r.changed,true);
  assert.match(r.summary,/^What changed: New window: “Save as”\./);
  assert.match(r.summary,/“Cancel” appeared/);
});

test('title and value changes are described in plain words, numbers are never used',()=>{
  const before=view('Report.docx - Word',[el('Text','Status',{value:'Editing'})]);
  const after=view('Report.docx - Word (saved)',[el('Text','Status',{value:'Saved'})]);
  const r=describeChange(before,after);
  assert.match(r.summary,/The window is now “Report\.docx - Word \(saved\)”/);
  assert.match(r.summary,/“Status” now shows “Saved” \(was “Editing”\)/);
  assert.doesNotMatch(r.summary,/control \d/);
});

test('controls are matched by role and name, so renumbering alone is not a change',()=>{
  const before=view('App',[el('Button','A'),el('Button','B')]);
  const after=view('App',[el('Button','B'),el('Button','A')]);
  const r=describeChange(before,after);
  assert.equal(r.changed,false);
  assert.match(r.summary,/Nothing in the window changed yet/);
});

test('enabled changes, removals and many additions are summarised and capped at three',()=>{
  const before=view('App',[el('Button','Next',{enabled:false}),el('Button','Old')]);
  const after=view('App',[el('Button','Next'),el('CheckBox',''),el('CheckBox',''),el('ListItem','x'),el('Text','Done'),el('Window','Done!')]);
  const r=describeChange(before,after);
  assert.equal(r.changed,true);
  assert.ok(r.details.length>3);
  assert.match(r.summary,/And \d more changes?\./);
  assert.ok(r.details.some(d=>/“Next” is now available/.test(d)));
  assert.ok(r.details.some(d=>/“Old” went away/.test(d)));
});

test('a window that closed is reported honestly, not as success',()=>{
  const r=describeChange(view('Dialog',[el('Button','OK')]),null);
  assert.equal(r.closed,true);
  assert.match(r.summary,/closed or stopped answering/);
});

test('password values never appear in a change description',()=>{
  const before=view('Sign in',[el('Edit','Password',{password:true,value:''})]);
  const after=view('Sign in',[el('Edit','Password',{password:true,value:''})]);
  assert.equal(describeChange(before,after).changed,false);
});

test('checkOutcome retries once for slow apps and stops early on a change',async()=>{
  const before=view('App',[el('Button','Go')]);
  const waits=[];let calls=0;
  const read=async()=>{calls++;return calls===1?before:view('App',[el('Button','Go'),el('Text','Finished')]);};
  const r=await checkOutcome({before,read,wait:async ms=>{waits.push(ms);}});
  assert.equal(r.changed,true);assert.equal(calls,2);assert.deepEqual(waits,[60,90]);
  assert.match(r.summary,/New text: “Finished”/);
  calls=0;const fast=await checkOutcome({before,read:async()=>{calls++;return view('App2',[el('Button','Go')]);},wait:async()=>{}});
  assert.equal(calls,1);assert.equal(fast.changed,true);
});

test('checkOutcome passes cancellation through and treats a failed read as a closed window',async()=>{
  const before=view('App',[el('Button','Go')]);
  await assert.rejects(checkOutcome({before,read:async()=>{throw Object.assign(new Error('Window operation cancelled.'),{cancelled:true});},wait:async()=>{}}),e=>e.cancelled===true);
  const r=await checkOutcome({before,read:async()=>{throw new Error('Windows did not respond in time.');},wait:async()=>{}});
  assert.equal(r.closed,true);assert.equal(r.after,null);
});

test('a checked click passes the action result contract with the re-read evidence',()=>{
  const action={type:'desktop-act',index:1,element:2,op:'click'};
  validateActionResult('desktop-act',{message:'Clicked “Save”. What changed: New window: “Save as”. (Window 1)',kind:'desktop',committed:true,commitMessage:'x',evidence:{state:'verified',method:'uia-reread'}},action);
  validateActionResult('desktop-act',{message:'Clicked “Save”. (Window 1)',kind:'desktop',committed:true,commitMessage:'x',evidence:{state:'handoff',method:'uia-dispatch'}},action);
});

test('the bridge hands back the reading the person chose from, and main checks the outcome',()=>{
  const bridge=fs.readFileSync(path.join(__dirname,'../src/core/desktop-bridge.cjs'),'utf8');
  assert.match(bridge,/before:read\.view\|\|null/);
  const main=fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8');
  assert.match(main,/checkOutcome\(\{before:r\.before,read:\(\)=>desktopBridge\.read\(r\.index,signal\)/);
  assert.doesNotMatch(main,/'Clicked control '\+r\.element\+'\. Read the window again to see what changed\.'/);
});

test('everyday side-by-side phrasings become a named split instead of an AI answer or a refusal',()=>{
  const {previewRoute}=require('../src/core/request-routing.cjs');
  for(const [text,left,right] of [['Open Word and Excel side by side','word','excel'],['Put Word and Excel side by side','word','excel'],['Word on the left and Chrome on the right','word','chrome'],['Show my Notepad and Chrome side by side','notepad','chrome']]){
    const r=previewRoute(text,{messages:[],now:200000});
    assert.equal(r.route,'clarification',text);assert.equal(r.kind,'desktop-split',text);
    assert.deepEqual(r.requested,{left,right},text);
  }
  assert.notEqual(previewRoute('Salt and pepper side by side recipe',{messages:[],now:200000}).kind,'desktop-split');
});
test('keysChange names a new title or window and stays silent otherwise (CAT-A273)',()=>{
  const {keysChange}=require('../src/core/outcome-check.cjs');
  assert.match(keysChange({pid:1,title:'Untitled - Notepad'},{pid:1,title:'*Untitled - Notepad'}),/window is now “\*Untitled - Notepad”/);
  assert.match(keysChange({pid:1,title:'A'},{pid:2,title:'Save As'}),/window in front is now “Save As”/);
  assert.equal(keysChange({pid:1,title:'A'},{pid:1,title:'A'}),'');assert.equal(keysChange(null,{pid:1}),'');
});
test('a click is answered at the first real change, and a menu that only closed gets a moment longer',async()=>{
  const {checkOutcome,SETTLE_MS}=require('../src/core/outcome-check.cjs');assert.equal(SETTLE_MS.reduce((a,b)=>a+b),950,'a slow app still gets as long as before');
  const el=(role,name)=>({role,name,enabled:true}),before={title:'App',elements:[el('Button','Go'),el('MenuItem','Export')]},waits=[];let n=0;
  const r=await checkOutcome({before,read:async()=>++n<3?{title:'App',elements:[el('Button','Go')]}:{title:'App',elements:[el('Button','Go'),el('Window','Export as')]},wait:async ms=>{waits.push(ms);}});
  assert.match(r.summary,/New window: “Export as”/);assert.deepEqual(waits,[60,90,150]);
});
test('moving around is answered at once; only shortcuts that open something are watched for long',()=>{
  const {keyWaits}=require('../src/core/outcome-check.cjs');
  for(const c of ['page down','down','ctrl+home','ctrl+c'])assert.deepEqual(keyWaits(c),[],c);
  assert.ok(keyWaits('ctrl+s').reduce((a,b)=>a+b)>=4000);assert.ok(keyWaits('ctrl+s')[0]<=100);assert.equal(keyWaits('ctrl+z').reduce((a,b)=>a+b),250);
});
