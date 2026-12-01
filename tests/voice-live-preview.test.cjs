'use strict';
// Live words while speaking: display only, from the current capture only.
const test=require('node:test'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');const {PassThrough}=require('node:stream');
const {VoiceService}=require('../src/core/voice.cjs');
const {project}=require('../src/ui/pill-presenter.js');
function setup(){const children=[];const service=new VoiceService({getConfig:()=>({python:'test',script:'test',language:'auto',modelCache:'test'}),retryDelays:[5,10],spawnProcess:()=>{const child=new EventEmitter();child.stdin=new PassThrough();child.stdout=new PassThrough();child.stderr=new PassThrough();child.kill=()=>{child.killed=true;queueMicrotask(()=>child.emit('exit',1));};children.push(child);return child;}});return {service,children};}
function packet(child,value){child.stdout.write(JSON.stringify(value)+'\n');}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const ID='11111111-1111-4111-8111-111111111111:7',OTHER='11111111-1111-4111-8111-111111111111:6';
async function capturing(){const {service,children}=setup();const updates=[];service.on('update',event=>updates.push(event));service.enable();const child=children[0];packet(child,{type:'status',state:'ready'});packet(child,{type:'model',ready:true});packet(child,{type:'wake',id:ID});await wait(20);return {service,child,updates};}
test('partial words from the current capture are forwarded, trimmed and bounded',async t=>{
  const {service,child,updates}=await capturing();t.after(()=>service.dispose());
  packet(child,{type:'partial',id:ID,text:'  open   the  '+'x'.repeat(400)});await wait(20);
  const live=updates.filter(e=>e.type==='partial');assert.equal(live.length,1);assert.equal(live[0].id,ID);assert.ok(live[0].text.length<=280);assert.ok(!/\s\s/.test(live[0].text));
});
test('partial words from another capture, empty text or after processing are dropped',async t=>{
  const {service,child,updates}=await capturing();t.after(()=>service.dispose());
  packet(child,{type:'partial',id:OTHER,text:'stale'});packet(child,{type:'partial',id:ID,text:'   '});packet(child,{type:'partial',id:ID,text:42});
  packet(child,{type:'processing',id:ID});packet(child,{type:'partial',id:ID,text:'too late'});await wait(20);
  assert.equal(updates.some(e=>e.type==='partial'),false);
});
test('partial words never become a transcript or a command',async t=>{
  const {service,child,updates}=await capturing();t.after(()=>service.dispose());
  packet(child,{type:'partial',id:ID,text:'delete everything'});await wait(20);
  assert.equal(updates.some(e=>e.type==='transcript'),false);assert.equal(service.currentUtterance,ID);assert.equal(service.stage,'capture');
});
test('the pill shows live words only while listening, and the review replaces them',()=>{
  const base={messages:[],mic:{state:'ready'},state:'listening',voice:{phase:'capturing',live:{id:ID,text:'set a timer for'}}};
  const view=project(base);assert.equal(view.mode,'listening');assert.equal(view.text,'set a timer for');assert.equal(view.live,true);assert.equal(view.id,'live:'+ID);
  assert.equal(project({...base,voice:{phase:'capturing'}}).live,false);
  const review=project({...base,voice:{...base.voice,preview:{id:ID,text:'set a timer for ten minutes'}}});assert.equal(review.mode,'review');assert.equal(review.text,'set a timer for ten minutes');assert.equal(review.live,false);
  const done=project({...base,voice:{phase:'wake',live:{id:ID,text:'stale'}},state:'idle'});assert.notEqual(done.text,'stale');
});
