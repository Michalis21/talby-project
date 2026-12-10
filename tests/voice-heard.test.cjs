'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {parseVoiceHeard,voiceRequests,heardMessage,forgetVoice}=require('../src/core/voice-heard.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const now=Date.UTC(2026,11,10,12);
const chats=()=>[
  {id:'a',count:4,messages:[{id:1,role:'user',source:'voice',text:'Set a timer for 5 minutes',time:now-3*60000},{id:2,role:'assistant',text:'Timer set.',time:now-3*60000},{id:3,role:'user',text:'typed question',time:now-60000},{id:4,role:'user',source:'voice',text:'What’s the weather',time:now-30000}]},
  {id:'b',count:1,messages:[{id:5,role:'user',source:'voice',text:'Open Spotify',time:now-2*3600000}]}];

test('“What did you hear?” routes locally',()=>{
  for(const q of ['What did you hear?','what did you just hear','Hey Talby, what have you heard today','show me what you heard'])assert.deepEqual(interpretRequest(q),{type:'help',topic:'voice-heard'},q);
  for(const q of ['Forget what you heard','delete my voice history','clear voice requests'])assert.deepEqual(parseVoiceHeard(q),{type:'help',topic:'voice-forget'},q);
  assert.equal(parseVoiceHeard('what did you hear about the election'),null);
});

test('lists only voice requests, newest first, with how long ago and no audio',()=>{
  assert.deepEqual(voiceRequests(chats()).map(h=>h.text),['What’s the weather','Set a timer for 5 minutes','Open Spotify']);
  const msg=heardMessage(chats(),now);
  assert.match(msg,/1\. “What’s the weather” · just now\n2\. “Set a timer for 5 minutes” · 3 min ago\n3\. “Open Spotify” · 2 h ago/);
  assert.match(msg,/Audio is never saved/);assert.doesNotMatch(msg,/typed question/);
  assert.match(heardMessage([],now),/haven’t heard any voice requests/);
});

test('forget removes voice requests only and keeps typed messages and answers',()=>{
  const c=chats();assert.equal(forgetVoice(c),3);
  assert.deepEqual(c[0].messages.map(m=>m.id),[2,3]);assert.equal(c[0].count,2);assert.equal(c[1].messages.length,0);
  assert.equal(forgetVoice(c),0);
});

test('“Is Talby OK?” runs the same check as About, said in plain words',()=>{
  const {parseSelfCheckAsk,toSpoken,evaluate}=require('../src/core/self-check.cjs');
  for(const q of ['Is Talby OK?','are you working','Check Talby','hey talby, run a self-check','why isn’t Talby working'])assert.deepEqual(interpretRequest(q),{type:'help',topic:'self-check'},q);
  assert.equal(parseSelfCheckAsk('is my computer ok'),null);assert.equal(parseSelfCheckAsk('run a health check'),null);
  const good=evaluate({profileWritable:true,freeBytes:50*1024**3,aiInstalled:true,online:true,voiceEnabled:true,micPermission:'granted',shortcut:'Ctrl + Shift + Space',updates:{state:'idle'}});
  assert.match(toSpoken(good),/^Everything looks good\. I checked your data/);
  const bad=evaluate({profileWritable:true,freeBytes:0.2*1024**3,aiInstalled:true,online:true,voiceEnabled:true,micPermission:'denied',shortcut:false});
  const said=toSpoken(bad);
  assert.match(said,/^2 problems found and 1 thing to look at:\n1\. /);assert.match(said,/Windows is blocking the microphone/);assert.match(said,/Press Check Talby|press Check Talby/);
});
test('B6: playback asks route locally and the diagnosis is plain',()=>{
  const {parseVoiceHeard,replayMessage}=require('../src/core/voice-heard.cjs');
  for(const q of ['Play back what you heard','Replay my last request','What did that sound like?','Why did you mishear me?','How did I sound'])assert.deepStrictEqual(parseVoiceHeard(q),{type:'help',topic:'voice-replay'},q);
  assert.match(replayMessage(null),/nothing to play back/);
  assert.match(replayMessage({seconds:2.43,voice:.2,room:.005,snrDb:32,clipped:false}),/^Playing what I heard \(2\.4 s\)\. Your voice was 32 dB above the room, which is clear\..*never saved/);
  assert.match(replayMessage({seconds:3,voice:.004,room:.001,snrDb:12,clipped:false}),/very quiet/);
  assert.match(replayMessage({seconds:3,voice:.05,room:.02,snrDb:8,clipped:false}),/room was loud: your voice was only 8 dB/);
  assert.match(replayMessage({seconds:3,voice:.5,room:.01,snrDb:34,clipped:true}),/distorted/);
});
test('B6: the voice service reassembles the recording in order and bounds it',async()=>{
  const {EventEmitter}=require('node:events');const {PassThrough}=require('node:stream');const {VoiceService}=require('../src/core/voice.cjs');
  const children=[];const service=new VoiceService({getConfig:()=>({python:'p',script:'s',language:'auto',modelCache:'m'}),retryDelays:[5],spawnProcess:()=>{const c=new EventEmitter();c.stdin=new PassThrough();c.stdout=new PassThrough();c.stderr=new PassThrough();c.kill=()=>{};children.push(c);return c;}});
  service.enable();const child=children[0];const written=[];child.stdin.on('data',d=>written.push(String(d)));
  const run=service.replay();await new Promise(r=>setImmediate(r));
  assert.ok(written.join('').includes('"type":"replay"'));
  const a=Buffer.alloc(6,1),b=Buffer.alloc(4,2);
  const send=e=>child.stdout.write(JSON.stringify(e)+'\n');
  send({type:'replay-chunk',id:'s:1',seq:0,data:a.toString('base64')});send({type:'replay-chunk',id:'s:1',seq:1,data:b.toString('base64')});
  send({type:'replay',id:'s:1',found:true,seconds:0,chunks:2,voice:.2,room:.01,snr_db:26,clipped:false});
  const out=await run;assert.equal(out.pcm.length,10);assert.equal(out.snrDb,26);assert.equal(out.rate,16000);
  service.dispose();
});
