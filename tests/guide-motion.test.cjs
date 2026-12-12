'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {position}=require('../src/core/dictation-cursor.cjs');
const {overlayHTML}=require('../src/core/control-guide.cjs');
const {DesktopBridge}=require('../src/core/desktop-bridge.cjs');
const area={x:-1280,y:-80,width:1280,height:800};
test('cursor fits work area and clears the pointer on every edge',()=>{
  for(const x of [-1280,-100,-10])for(const y of [-80,400,719]){
    const p=position({x,y},area);
    assert(p.x>=area.x&&p.x+74<=0&&p.y>=area.y&&p.y+48<=720);
    assert(p.x>=x+12||p.x+74<=x-12);
  }
});
test('redraw and calm settings do not replay animated ink',()=>{
  const html=opts=>overlayHTML(area,[{name:'Save'}],[{x:-500,y:100,width:80,height:30}],{highlight:true,...opts});
  assert.match(html({}),/animation:draw/);
  assert.doesNotMatch(html({redraw:true}),/animation:draw/);
  const still=html({settings:{reduceMotion:true,surfaces:'opaque'}});
  assert.doesNotMatch(still,/animation:draw|gradient/);
  assert.match(still,/class="trace"/);
});
test('follow only one unchanged Windows identity and stop reading on focus loss',async()=>{
  const target={pid:3,handle:'a',started:'1',className:'App',bounds:area};
  const item={ref:'1.2',name:'Print',kind:'Button',bounds:area};
  const moved={...item,bounds:{...area,y:20}};
  const locate=(items,window=target,focused=true)=>DesktopBridge.prototype.locateGuide.call({
    foregroundMatches:async()=>focused,listFront:async()=>{assert(focused);return {window,items};}
  },target,item);
  assert.deepEqual(await locate([moved]),moved.bounds);
  for(const items of [[],[item,moved],[{...item,name:'Delete'}],[{...item,ref:'1.3'}],[{...item,kind:'Link'}]])
    assert.equal(await locate(items),null);
  assert.equal(await locate([moved],{...target,pid:6}),null);
  assert.equal(await locate([moved],target,false),null);
});
