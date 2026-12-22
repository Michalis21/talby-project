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
    read:async(w,captured)=>{const from=top;captured?.();return {width:500,height:200,lines:Array.from({length:10},(_,i)=>words(from+i===at?'Pricing starts here':'Line number '+(from+i),i*20))};},
    scroll:async(way,amount)=>{scrolls++;if(method==='wheel')move((way==='up'?-1:1)*amount);return method;},page:async way=>{pages++;move(way==='up'?-9:9);}}};
}
test('it stops at the words, at the end of the page, or when you leave',async()=>{
  const far=pageOf(100,{at:60}),r=await scrollUntil('pricing',far.deps);assert.equal(r.found,true);assert.equal(r.hit.text,'Pricing');assert.ok(r.scrolls>5&&r.scrolls<14,'steps grow once it knows how far one goes: '+r.scrolls);assert.ok(r.image);
  assert.equal((await scrollUntil('pricing',pageOf(100,{at:3}).deps)).scrolls,0,'already visible: nothing moves');
  const none=await scrollUntil('elephants',pageOf(60).deps);assert.equal(none.ended,true);assert.match(seekReply(none,'elephants','down','Notes'),/to the end and didn’t see “elephants”/);
  assert.equal((await scrollUntil('elephants',pageOf(400,{leaveAfter:2}).deps)).left,true);
  const keys=pageOf(100,{at:60,method:'arrows'});assert.equal((await scrollUntil('pricing',keys.deps)).found,true);assert.ok(keys.count().scrolls<=2,'arrow keys give way to whole pages');
});
test('the last page, a row cut in two, and nothing read twice as slow',async()=>{
  for(const at of [95,99,53,54,55,56])for(const method of ['wheel','arrows']){const r=await scrollUntil('pricing',pageOf(100,{at,method}).deps);assert.equal(r.found,true,at+' '+method);}
  const {findWords}=require('../src/core/click-by-sight.cjs'),w=(text,x,y=10)=>({text,x,y,width:40,height:12});
  assert.equal(findWords([{words:[w('Pricing',0)]},{words:[w('starts',48),w('here',92)]}],'pricing starts here').length,1);
  assert.equal(findWords([{words:[w('Pricing',0)]},{words:[w('starts',300)]}],'pricing starts').length,0,'another column is not the same row');
});
test('a picture that is one step old still leads to the words',async()=>{
  for(const at of [30,53,54,60,70]){
    const page=pageOf(100,{at,method:'wheel'}),read=page.deps.read;let calls=0,old=null;
    // The first looks show the page as it was before the last scroll; once it stands still the picture is right.
    page.deps.read=async(w,captured)=>{const fresh=await read(w);calls++;const shown=captured&&old?old:fresh;old=fresh;captured?.();return shown;};
    const r=await scrollUntil('pricing',page.deps);assert.equal(r.found,true,'line '+at);
  }
});
test('stop means stop, and Talby’s own window is never scrolled',async()=>{
  const stop=new AbortController(),p=pageOf(400);await assert.rejects(scrollUntil('x y',{...p.deps,signal:stop.signal,onLook:n=>{if(n===3)stop.abort();}}));assert.ok(p.count().scrolls<=3);
  await assert.rejects(scrollUntil('pricing',{...pageOf(20).deps,front:async()=>({handle:'T',pid:99})}),/Click into the page/);
});
