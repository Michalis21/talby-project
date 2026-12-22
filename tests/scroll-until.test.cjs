'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs'),{scrollUntil,seekReply}=require('../src/core/scroll-until.cjs');
const route=t=>interpretRequest(t,{messages:[]});
test('scroll until you see names the words, and plain scrolling stays plain (CAT-A328)',()=>{
  for(const t of ['scroll until you see pricing','scroll to pricing','scroll down until you find the section about pricing','scroll down to the pricing section'])assert.deepEqual(route(t),{type:'numbers',op:'seek',query:'pricing'},t);
  assert.deepEqual(route('scroll up until I see contact us'),{type:'numbers',op:'seek',query:'contact us',way:'up'});
  for(const t of ['scroll to the top','scroll to the bottom','scroll down','scroll down 3 times'])assert.equal(route(t).type,'keys',t);
});
// A page of numbered lines, ten on the screen at a time.
function pageOf(total,{at,method='wheel',leaveAfter=Infinity}={}){
  let top=0,scrolls=0,pages=0;const words=(text,y)=>({words:text.split(' ').map((t,i)=>({text:t,x:i*50,y,width:40,height:12}))});
  const move=n=>{top=Math.max(0,Math.min(total-10,top+n));};
  return {count:()=>({scrolls,pages}),deps:{wait:async()=>{},talbyPid:99,front:async()=>({handle:'A',pid:7}),same:async()=>scrolls<leaveAfter,
    read:async()=>({width:500,height:200,lines:Array.from({length:10},(_,i)=>words(top+i===at?'Pricing starts here':'Line number '+(top+i),i*20))}),
    scroll:async way=>{scrolls++;if(method==='wheel')move(way==='up'?-7:7);return method;},page:async()=>{pages++;move(9);}}};
}
test('it stops at the words, at the end of the page, or when you leave',async()=>{
  const far=pageOf(100,{at:60}),r=await scrollUntil('pricing',far.deps);assert.equal(r.found,true);assert.equal(r.hit.text,'Pricing');assert.ok(r.scrolls>5&&r.scrolls<10);
  assert.equal((await scrollUntil('pricing',pageOf(100,{at:3}).deps)).scrolls,0,'already visible: nothing moves');
  const none=await scrollUntil('elephants',pageOf(60).deps);assert.equal(none.ended,true);assert.match(seekReply(none,'elephants','down','Notes'),/to the end and didn’t see “elephants”/);
  assert.equal((await scrollUntil('elephants',pageOf(400,{leaveAfter:2}).deps)).left,true);
  const keys=pageOf(100,{at:60,method:'arrows'});assert.equal((await scrollUntil('pricing',keys.deps)).found,true);assert.equal(keys.count().scrolls,1,'arrow keys give way to whole pages');
});
test('stop means stop, and Talby’s own window is never scrolled',async()=>{
  const stop=new AbortController(),p=pageOf(400);await assert.rejects(scrollUntil('x y',{...p.deps,signal:stop.signal,onLook:n=>{if(n===3)stop.abort();}}));assert.ok(p.count().scrolls<=3);
  await assert.rejects(scrollUntil('pricing',{...pageOf(20).deps,front:async()=>({handle:'T',pid:99})}),/Click into the page/);
});
