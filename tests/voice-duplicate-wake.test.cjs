'use strict';
// One spoken request runs once, even when the wake detector fires twice or a
// callback from the earlier detection arrives late.
const test=require('node:test'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');const {PassThrough}=require('node:stream');
const {VoiceService}=require('../src/core/voice.cjs');const {VoiceInbox}=require('../src/core/voice-inbox.cjs');
function setup(){const children=[];const service=new VoiceService({getConfig:()=>({python:'test',script:'test',language:'auto',modelCache:'test'}),retryDelays:[5,10],spawnProcess:()=>{const child=new EventEmitter();child.stdin=new PassThrough();child.stdout=new PassThrough();child.stderr=new PassThrough();child.kill=()=>{child.killed=true;queueMicrotask(()=>child.emit('exit',1));};children.push(child);return child;}});return {service,children};}
const packet=(child,event)=>child.stdout.write(JSON.stringify(event)+'\n');

test('a double wake detection and a late first transcript submit one request',t=>{
  const {service,children}=setup();t.after(()=>service.dispose());
  const finals=[];service.on('update',e=>{if(e.type==='transcript')finals.push(e);});
  service.enable();const child=children[0];
  packet(child,{type:'status',state:'ready'});packet(child,{type:'model',ready:true});
  const first='22222222-2222-4222-8222-222222222222:1',second='22222222-2222-4222-8222-222222222222:2';
  packet(child,{type:'wake',id:first});packet(child,{type:'wake',id:second});
  packet(child,{type:'processing',id:second});
  packet(child,{type:'transcript',id:first,text:'Set a timer for 5 minutes'});
  packet(child,{type:'transcript',id:second,text:'Set a timer for 5 minutes'});
  packet(child,{type:'transcript',id:second,text:'Set a timer for 5 minutes'});
  assert.deepEqual(finals.map(e=>e.id),[second]);
  const inbox=new VoiceInbox(),context={scope:'local',conversationId:'c1'};
  const offers=[...finals,...finals].map(e=>inbox.offer(e,context).status);
  assert.deepEqual(offers,['queued','duplicate']);assert.equal(inbox.size,1);
});
