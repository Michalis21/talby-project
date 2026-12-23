'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {parseTweak,validateTweak,speedMessage}=require('../src/core/windows-tweaks.cjs'),{interpretRequest}=require('../src/core/request-routing.cjs');
const {runSystemAction,describeControl,validateSystemStep}=require('../src/core/system-controls.cjs'),{validateActionResult}=require('../src/core/action-registry.cjs');
// Windows, as the helper sees it.
function pc(start={}){const state={'mouse-speed':10,'mouse-swap':0,'sticky-keys':1,'taskbar-hide':0,'taskbar-left':0,'desktop-icons':1,'file-endings':0,'hidden-files':0,'screen-turn':0,...start},asked=[];
  return {state,asked,host:{async call(p){asked.push(p);const before=state[p.name];let v=before;if(p.value!==undefined)v=p.value;else if(p.delta)v=Math.max(1,Math.min(20,before+p.delta));state[p.name]=v;return {name:p.name,value:v,before,device:p.name==='screen-turn'?'\\\\.\\DISPLAY1':null,verified:true};}}};}
const run=async(text,computer)=>{const step=interpretRequest(text);assert.equal(step.control,'tweak',text);const got=await runSystemAction(step,{host:computer.host});validateActionResult('system',got,step);assert.ok(describeControl(step),text);if(got.undo)assert.deepEqual(validateSystemStep(got.undo),got.undo);return got;};

test('said as a complaint, the right setting changes, is read back, and can be undone (CAT-A419)',async()=>{
  const cases=[
    ['My mouse is too fast',{},'mouse-speed',7,/^Your mouse is slower now: 7 of 20\./,10],['Speed up the mouse a bit',null],
    ['My taskbar disappeared',{'taskbar-hide':1},'taskbar-hide',0,/^Your taskbar stays on the screen now\./,1],['Where did my taskbar go?',{'taskbar-hide':1},'taskbar-hide',0,/stays/,1],
    ['My screen is upside down',{'screen-turn':2},'screen-turn',0,/^Your screen is the right way up again\./,2],['Turn the screen the right way up',{'screen-turn':1},'screen-turn',0,/right way up/,1],
    ['My desktop icons are gone',{'desktop-icons':0},'desktop-icons',1,/^Your desktop icons are back\./,0],['Sticky keys keeps popping up',{},'sticky-keys',0,/^Sticky Keys is off/,1],
    ['Show file extensions',{},'file-endings',1,/\.docx/,0],['Show hidden files',{},'hidden-files',1,/^You see hidden files/,0],['Move the start menu to the left',{},'taskbar-left',1,/^Start is on the left/,0],
    ['I’m left-handed',{},'mouse-swap',1,/right button clicks now/,0],['Swap my mouse buttons',{'mouse-swap':1},'mouse-swap',0,/^The left mouse button clicks/,1]
  ];
  for(const [text,start,name,value,message,before] of cases){if(!start)continue;const computer=pc(start),got=await run(text,computer);
    assert.equal(computer.state[name],value,text);assert.match(got.message,message,text);assert.equal(got.undo.value,before,text);assert.equal(got.evidence.state,'verified');}
  const turned=pc({'screen-turn':2}),got=await run('my screen is upside down',turned);assert.equal(got.undo.device,'\\\\.\\DISPLAY1');
});
test('when that setting is fine, nothing changes and the likelier cause is named',async()=>{
  for(const [text,message] of [['My taskbar is missing',/something is covering it.*F11/],['My screen is upside down',/monitor’s own menu/],['My desktop icons disappeared',/Recycle Bin/],['My mouse buttons are swapped',/already the usual way round/]]){
    const got=await run(text,pc());assert.match(got.message,message,text);assert.equal(got.undo,undefined,text);}
  assert.match((await run('Hide the taskbar',pc({'taskbar-hide':1}))).message,/already hides/);
  assert.match((await run('Make the mouse slower',pc({'mouse-speed':1}))).message,/already at its slowest/);assert.match(speedMessage(20,17),/as fast as Windows goes/);
});
test('“a bit more” and “too much” go on from there',()=>{
  const after=(first,then)=>interpretRequest(then,{messages:[{role:'user',text:first}]});
  assert.equal(after('my mouse is too fast','a bit more').delta,-2);assert.equal(after('my mouse is too fast','too much').delta,2);assert.equal(after('my mouse is too slow','more').delta,3);
});
test('other requests are left alone, and only known settings with known values are accepted',()=>{
  for(const t of ['my internet is too fast','is the mouse a mammal','what are file extensions','my screen turned black','make the text bigger','my download is gone','I’m right','turn off the mouse','hide this window','where is my file'])assert.equal(parseTweak(t),null,t);
  for(const bad of [{name:'registry',value:1},{name:'mouse-speed',value:0},{name:'mouse-speed',value:21},{name:'mouse-speed',delta:0},{name:'mouse-speed',value:5,delta:1},{name:'taskbar-hide',value:2},{name:'taskbar-hide',flip:true},{name:'taskbar-hide'},{name:'screen-turn',value:0,device:'C:\\x'},{name:'constructor',value:1},{name:'taskbar-hide',value:1,run:'x'}])
    assert.throws(()=>validateTweak({type:'system',control:'tweak',...bad}),JSON.stringify(bad));
});
test('a change Windows does not confirm is an error, never a promise',async()=>{
  await assert.rejects(runSystemAction({type:'system',control:'tweak',name:'hidden-files',value:1},{host:{call:async()=>({value:0,before:0})}}),/did not confirm/);
});
