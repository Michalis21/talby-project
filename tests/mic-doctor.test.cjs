'use strict';
const test=require('node:test'),assert=require('node:assert/strict');const {EventEmitter}=require('node:events');const {PassThrough}=require('node:stream');
const {VoiceService}=require('../src/core/voice.cjs');const doctor=require('../src/core/mic-doctor.cjs');const {interpretRequest}=require('../src/core/request-routing.cjs');
const laptop={index:1,name:'Microphone Array (Realtek(R) Audio)',snr_db:14,voice:.05,room:.01,clipped:false};
const headset={index:3,name:'Headset Microphone (Jabra Evolve2 65)',snr_db:31,voice:.2,room:.005,clipped:false};
test('asks route to the mic doctor, including the old "test my microphone"',()=>{
  for(const q of ['Find my best microphone','Which mic is clearest?','Why do you keep mishearing me?','Test my microphone','Mic doctor'])assert.deepEqual(interpretRequest(q),{type:'help',topic:'mic-doctor'},q);
  assert.equal(interpretRequest('what is the best microphone for podcasts').type,'ai');
});
test('switches only to a clearly clearer microphone and says why in plain words',()=>{
  const v=doctor.verdict([laptop,headset],{current:'',defaultIndex:1});
  assert.equal(v.switchTo,3);assert.match(v.message,/^Switched to the Jabra Evolve2 65 headset: it hears you 17 dB more clearly than the Realtek\(R\) Audio microphone/);
  assert.equal(doctor.verdict([laptop,{...headset,snr_db:15.5}],{current:'1'}).switchTo,null,'a near tie never changes a working setup');
  assert.equal(doctor.verdict([laptop,headset],{current:'3'}).switchTo,null);
});
test('clipping costs 6 dB and is explained; silence and no inputs give a next step',()=>{
  assert.equal(doctor.verdict([laptop,{...headset,snr_db:18,clipped:true}],{current:'1'}).switchTo,null);
  assert.match(doctor.verdict([{...laptop,voice:.001,snr_db:2}],{}).message,/didn’t hear a sentence/);
  assert.match(doctor.verdict([],{}).message,/Privacy & security → Microphone/);
  assert.match(doctor.verdict([laptop],{}).message,/^Only one microphone is connected: the Realtek\(R\) Audio microphone\. It hears you 14 dB above the room, which is fair\./);
});
test('voice service runs the comparison once, reports listening, and bounds the results',async()=>{
  const children=[];const service=new VoiceService({getConfig:()=>({python:'p',script:'s',language:'auto',modelCache:'m'}),spawnProcess:(exe,args)=>{const c=new EventEmitter();c.args=args;c.stdout=new PassThrough();c.stderr=new PassThrough();c.kill=()=>{c.killed=true;};children.push(c);return c;}});
  let listening=0;const run=service.compareInputs({onListening:()=>listening++});
  await assert.rejects(service.compareInputs(),/already running/);
  const c=children[0];assert.deepEqual(c.args.slice(-1),['--compare-inputs']);
  c.stdout.write(JSON.stringify({type:'input_compare_listening',seconds:4,count:2})+'\n');
  c.stdout.write(JSON.stringify({type:'input_compare',default:1,results:[laptop,headset,{index:-1,name:'bad',snr_db:1,voice:0,room:0}]})+'\n');
  const out=await run;assert.equal(listening,1);assert.equal(out.defaultIndex,1);assert.deepEqual(out.results.map(r=>r.index),[1,3]);
  service.dispose?.();
});
