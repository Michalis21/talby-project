'use strict';
// Click by sight (goal S8): when an app doesn't name a button for Windows, Talby reads the window's pixels and clicks the words.
const test=require('node:test'),assert=require('node:assert/strict');
const {findWords,toScreen,clickBySight}=require('../src/core/click-by-sight.cjs');
const {validateActionResult}=require('../src/core/action-registry.cjs');
const {ocrScript}=require('../src/core/screen-text.cjs');
const w=(text,x,y=10,width=text.length*8,height=14)=>({text,x,y,width,height});
const lines=[{text:'Archive now',words:[w('Archive',20,40),w('now',84,40)]},{text:'Click Archive now to keep it',words:[w('Click',10,90),w('Archive',60,90),w('now',124,90),w('to',160,90)]}];

test('words are found in order on one line, the bare label first',()=>{
  const found=findWords(lines,'archive now');
  assert.equal(found.length,2);assert.equal(found[0].exact,true);
  assert.deepEqual(found[0].box,{x:20,y:40,width:88,height:14});
  assert.equal(findWords(lines,'Archive,').length,2,'punctuation is ignored');
  assert.deepEqual(findWords(lines,'now archive'),[]);assert.deepEqual(findWords(lines,''),[]);
});

test('a picture box maps to the screen through the window frame, never outside it',()=>{
  assert.deepEqual(toScreen({x:20,y:40,width:88,height:14},{width:600,height:400},{x:1000,y:200,width:1200,height:800}),{x:1128,y:294});
  assert.throws(()=>toScreen({x:700,y:0,width:10,height:10},{width:600,height:400},{x:0,y:0,width:600,height:400}),/outside/);
});

test('clickBySight clicks the label once, deletes the picture, and asks when it is unclear',async()=>{
  let clicked=null,cleaned=0;const window={handle:'1A2B',pid:42,app:'Fixture',bounds:{x:0,y:0,width:600,height:400}};
  const deps={talbyPid:7,front:async()=>window,capture:async()=>({file:'x.png',cleanup:async()=>{cleaned++;}}),ocr:async()=>({width:600,height:400,lines}),click:async p=>{clicked=p;return {window};}};
  const r=await clickBySight('Archive now',deps);
  assert.deepEqual(clicked,{x:64,y:47,handle:'1A2B'});assert.equal(r.clicked,'Archive now');assert.equal(cleaned,1);
  clicked=null;const two={...deps,ocr:async()=>({width:600,height:400,lines:[lines[1],lines[1]]})};
  const ask=await clickBySight('Archive',two);assert.equal(clicked,null);assert.equal(ask.choices.length,2);
  await assert.rejects(clickBySight('Delete',deps),e=>e.code==='not_found'&&e.notStarted);
  await assert.rejects(clickBySight('Archive',{...deps,front:async()=>({...window,pid:7})}),e=>e.notStarted);
  assert.equal(cleaned,3,'the capture is deleted every time it was read; with Talby in front nothing is captured');
});

test('the result contract accepts the sight evidence and the OCR script asks for word boxes only when needed',()=>{
  assert.doesNotThrow(()=>validateActionResult('click',{message:'Clicked “Archive now” in Fixture.',kind:'window',evidence:{state:'handoff',method:'ocr-click'}},{type:'click',name:'Archive now'}));
  assert.match(ocrScript(['C:\\a.png'],{words:true}),/if\('1' -eq '1'\)/);
  assert.match(ocrScript(['C:\\a.png']),/if\('0' -eq '1'\)/);
});
