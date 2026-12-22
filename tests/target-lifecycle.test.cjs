'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const L=require('../src/core/target-lifecycle.cjs');
const win=(o={})=>({handle:'1A',pid:10,started:'133500000000000000',title:'Settings',app:'Settings',...o});
const disp=(o={})=>({id:'D1',bounds:{x:0,y:0,width:1920,height:1080},scale:1,...o});
const mk=(o={})=>L.createTarget({id:'t1',window:win(),name:'Wi-Fi',role:'switch',bounds:{x:400,y:300,width:100,height:30},display:disp(),now:()=>1000,...o});
const obs=(o={})=>({window:win(),foreground:{key:L.winKey(win()),app:'Settings'},display:disp(),bounds:{x:400,y:300,width:100,height:30},permission:true,now:()=>2000,...o});
test('a target records window identity, physical and logical bounds and the scale',()=>{
  const t=mk({display:disp({scale:1.5}),bounds:{x:600,y:300,width:150,height:45}});
  assert.equal(t.state,'valid');assert.deepEqual(t.logical,{x:400,y:200,width:100,height:30});assert.equal(t.display.scale,1.5);assert.equal(t.clipped,false);
  assert.equal(mk({window:{handle:'1'}}),null,'a window without pid/start time is refused');
  assert.equal(mk({bounds:{x:0,y:0,width:0,height:5}}),null);
});
test('unchanged observation keeps the target',()=>{const r=L.judge(mk(),obs());assert.equal(r.verdict,'keep');assert.equal(r.target.state,'valid');});
test('scenario D: window moved → followed with new bounds; changed focus → invalid; permission revoked → invalid',()=>{
  const t=mk(),moved=L.judge(t,obs({bounds:{x:450,y:340,width:100,height:30}}));
  assert.equal(moved.verdict,'follow');assert.deepEqual(moved.target.physical,{x:450,y:340,width:100,height:30});assert.equal(t.physical.x,400,'never mutates the original');
  const lost=L.judge(t,obs({foreground:{key:'FF|9|1',app:'Notepad'}}));
  assert.equal(lost.verdict,'invalidate');assert.equal(lost.reason,'focus-lost');assert.match(lost.say,/switched to Notepad/);
  const rev=L.judge(t,obs({permission:false}));assert.equal(rev.reason,'permission-revoked');assert.match(rev.say,/window access was turned off/);
});
test('once invalid, a target stays invalid whatever later observations say',()=>{
  const bad=L.judge(mk(),obs({permission:false})).target;
  const again=L.judge(bad,obs());assert.equal(again.verdict,'invalidate');assert.equal(again.reason,'permission-revoked');
  assert.equal(L.clickable(bad).ok,false);
});
test('every invalidation reason is reachable and explained in plain words',()=>{
  const t=mk({origin:'https://a.test',generation:3});
  const cases={
    'window-closed':obs({window:null}),
    'process-changed':obs({window:win({pid:11})}),
    'minimized':obs({window:win({minimized:true})}),
    'navigated':obs({origin:'https://b.test'}),'zoomed':obs({zoom:1.25}),
    'display-changed':obs({display:disp({id:'D2'})}),
    'scale-changed':obs({display:disp({scale:1.25})}),
    'resized':obs({bounds:{x:400,y:300,width:140,height:30}}),
    'expired':obs({now:()=>1000+60001}),
    'superseded':obs({generation:4}),
    'lost':obs({bounds:null}),
  };
  for(const [reason,o] of Object.entries(cases)){const r=L.judge(t,{generation:3,...o});assert.equal(r.reason,reason,reason);assert.match(r.say,/^I let go of the highlight because .+Ask again/);}
  assert.equal(L.judge(mk(),obs({display:disp({bounds:{x:0,y:0,width:1280,height:720}})})).reason,'display-changed','resolution change');
});
test('a window dragged off every screen is invalidated, a partly visible one is followed but may not be clickable',()=>{
  const t=mk();
  assert.equal(L.judge(t,obs({bounds:{x:5000,y:300,width:100,height:30}})).reason,'offscreen');
  const edge=L.judge(t,obs({bounds:{x:1870,y:300,width:100,height:30}}));
  assert.equal(edge.verdict,'follow');assert.equal(edge.target.clipped,true);
  assert.deepEqual(L.clickable(edge.target),{ok:false,reason:'clipped'});
  assert.deepEqual(L.clickPoint(edge.target),{x:1895,y:315},'click point is the centre of the VISIBLE part');
});
test('negative monitor coordinates and mixed DPI',()=>{
  const left={id:'L',bounds:{x:-2560,y:-200,width:2560,height:1440},scale:2};
  const t=mk({display:left,bounds:{x:-1000,y:100,width:200,height:60}});
  assert.equal(t.clipped,false);assert.deepEqual(t.logical,{x:-500,y:50,width:100,height:30});
  assert.equal(L.judge(t,obs({display:left,bounds:{x:-1000,y:100,width:200,height:60}})).verdict,'keep');
  assert.equal(L.judge(t,obs({display:disp(),bounds:{x:-1000,y:100,width:200,height:60}})).reason,'display-changed','same window dragged to the primary display');
});
test('scales 100/125/150/200 round-trip between logical and physical',()=>{
  for(const s of [1,1.25,1.5,2]){const r={x:640,y:480,width:200,height:80},l=L.toLogical(r,s),p=L.toPhysical(l,s);assert.deepEqual(p,r,String(s));}
});
test('low confidence and fully off-screen targets are not clickable',()=>{
  assert.deepEqual(L.clickable(mk({confidence:0.4})),{ok:false,reason:'low-confidence'});
  const off=mk({bounds:{x:3000,y:3000,width:50,height:20}});assert.equal(off.visible,null);assert.equal(L.clickable(off).ok,false);assert.equal(L.clickPoint(off),null);
  assert.deepEqual(L.clickable(mk()),{ok:true});
});

test('windowReason names what changed about the window, and nothing when it is the same',()=>{
  const {windowReason}=require('../src/core/target-lifecycle.cjs');
  const w={handle:'A1',pid:7,started:'133000000000000000',className:'App',title:'Report',app:'Word',minimized:false,bounds:{x:-1200,y:0,width:800,height:600}};
  const why=(over,b={})=>windowReason(w,{...w,...over,bounds:{...w.bounds,...b}});
  assert.equal(why({}),null);
  assert.equal(why({title:'Report (saved)'}),null,'a new title alone is the same window');
  assert.deepEqual(why({handle:'B2',pid:9,app:'Notepad'}),{reason:'focus-lost',detail:'Notepad'});
  assert.equal(why({pid:9}).reason,'process-changed');
  assert.equal(why({minimized:true}).reason,'minimized');
  assert.equal(why({},{x:-1190}).reason,'moved');
  assert.equal(why({},{width:900}).reason,'resized');
  assert.equal(windowReason(w,null).reason,'lost');
});
test('the numbers get their own wording and next step',()=>{
  const {explain}=require('../src/core/target-lifecycle.cjs');
  assert.equal(explain('focus-lost','Notepad','numbers'),'I let go of the numbers because you switched to Notepad. Say “show numbers” to see them again.');
  assert.match(explain('moved',null,'numbers'),/because the window moved\./);
  assert.match(explain('focus-lost','Notepad'),/^I let go of the highlight because you switched to Notepad\. Ask again/);
});
test('the desktop bridge reports why a guide target went away',async()=>{
  const {DesktopBridge}=require('../src/core/desktop-bridge.cjs');
  const w={handle:'A1',pid:7,started:'133000000000000000',className:'App',title:'Report',app:'Word',minimized:false,bounds:{x:0,y:0,width:800,height:600}};
  const item={ref:'1.2',name:'Print',kind:'Button',bounds:{x:5,y:5,width:40,height:20}};
  const run=async(front,items=[item])=>{const lost=[];const bounds=await DesktopBridge.prototype.locateGuide.call({
    foregroundReason:async()=>require('../src/core/target-lifecycle.cjs').windowReason(w,front),listFront:async()=>({window:front,items})
  },w,item,{lost:x=>lost.push(x)});return {bounds,lost};};
  assert.deepEqual(await run(w),{bounds:item.bounds,lost:[]});
  assert.deepEqual(await run({...w,handle:'B2',app:'Notepad'}),{bounds:null,lost:[{reason:'focus-lost',detail:'Notepad'}]});
  assert.deepEqual((await run(w,[])).lost,[{reason:'lost'}]);
});
