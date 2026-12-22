'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {validateAction,validateActionResult,actionReview}=require('../src/core/action-registry.cjs');
const {runSystemAction}=require('../src/core/system-controls.cjs');
const {findDevice}=require('../src/core/sound-device.cjs');
const {mayRunLater}=require('../src/core/later.cjs');
const ALL=[{id:'1',name:'Speakers (Realtek(R) Audio)',form:1},{id:'2',name:'Headphones (WH-1000XM4)',form:3},{id:'3',name:'LG ULTRAWIDE (NVIDIA High Definition Audio)',form:9}];
function pc(devices=ALL,current='1',mic){
  const p={current,calls:[]};
  p.host={call:async packet=>{p.calls.push(packet);if(packet.action==='microphone')return mic;if(packet.id)p.current=packet.id;return {devices:devices.map(d=>({...d,current:d.id===p.current})),verified:true};}};
  // Through the same check as in the app: a reply it doesn’t accept is an error for the person, even when the sound moved.
  p.say=async text=>{const a=interpretRequest(text);return validateActionResult('system',await runSystemAction(a,{host:p.host,openSettings:async()=>{}}),a);};return p;
}

test('people name the thing, not the driver',()=>{
  const device=text=>{const a=interpretRequest(text);return a.control==='sound-device'?a.device:null;};
  for(const [text,want] of [['Switch to my headphones','headphones'],['Use my headset','headset'],['Can you play the sound through the TV?','tv'],['Move the audio to the monitor','monitor'],['Switch back to the speakers','speakers'],['Put it on my AirPods','airpods'],['Switch the sound to JBL Flip','jbl flip'],['Switch speakers','other']])assert.equal(device(text),want,text);
  for(const text of ['Switch to Chrome','Set the sound to 50%','Play music on Spotify','Connect my headphones','Turn the sound off','Which headphones should I buy?','Switch to the monitor','Play the sound of rain'])assert.equal(device(text),null,text);
  assert.equal(interpretRequest('What am I listening on?').what,'speakers');for(const text of ['Is my mic muted?','Is my microphone on?','Am I muted?'])assert.equal(interpretRequest(text).what,'microphone',text);
});
test('the word finds the right device, and a name beats a kind',()=>{
  const find=said=>findDevice(ALL,said).map(d=>d.id).join();
  assert.deepEqual(['headphones','speakers','tv','sony','nvidia','wh-1000xm4','laptop speakers','Speakers (Realtek(R) Audio)'].map(find),['2','1','3','','3','2','1','1']);
  assert.deepEqual(findDevice([{id:'a',name:'Headset (Jabra Evolve)',form:-1},{id:'b',name:'Speakers (USB)',form:-1}],'headset').map(d=>d.id),['a'],'also when Windows doesn’t say what it is');
});
test('switching is read back, and undo goes to the ones from before',async()=>{
  const p=pc(),r=await p.say('Switch to my headphones');assert.equal(r.message,'The sound now plays through Headphones (WH-1000XM4).');assert.equal(p.current,'2');
  await runSystemAction(validateAction(r.undo),{host:p.host});assert.equal(p.current,'1');
  p.calls.length=0;assert.equal((await p.say('Switch to the speakers')).message,'The sound already plays through Speakers (Realtek(R) Audio).');assert.ok(!p.calls.some(c=>c.id),'nothing is changed');
  const lying={call:async()=>({devices:ALL.map(d=>({...d,current:d.id==='1'})),verified:true})};
  await assert.rejects(runSystemAction(interpretRequest('Switch to my headphones'),{host:lying}),/did not confirm/);
});
test('not connected, two that fit, or only one: it says so and changes nothing',async()=>{
  const none=pc([ALL[0]]),two=pc([...ALL,{id:'4',name:'Headset (Jabra)',form:5}]);
  assert.match((await none.say('Use my headphones')).message,/^I don’t see any headphones connected\. Only Speakers \(Realtek\(R\) Audio\) is\. If they’re Bluetooth/);
  assert.equal((await none.say('Switch speakers')).message,'Speakers (Realtek(R) Audio) is the only one connected.');
  assert.match((await two.say('Use my headphones')).message,/^Which one\? I see Headphones \(WH-1000XM4\) and Headset \(Jabra\)\./);assert.match((await pc().say('Switch speakers')).message,/^Which one\?/);
  assert.ok(![...none.calls,...two.calls].some(c=>c.id));assert.match((await pc([]).say('Use my headphones')).message,/doesn’t see any speakers/);
  // An older helper, or a Mac: the settings page instead of an error.
  let opened='';const r=await runSystemAction(interpretRequest('Use my headphones'),{host:{call:async()=>{throw new Error('Unknown system action.');}},openSettings:async uri=>{opened=uri;}});validateActionResult('system',r,interpretRequest('Use my headphones'));assert.equal(opened,'ms-settings:sound');assert.equal(r.evidence.state,'handoff');
});
test('the microphone answer never promises more than Windows knows',async()=>{
  const say=async mic=>(await pc(ALL,'1',mic).say('Is my mic muted?')).message;
  assert.equal(await say({present:true,name:'Mic (USB)',muted:true,level:80}),'Mic (USB) is muted in Windows, so no app can hear you.');
  assert.equal(await say({present:true,name:'Mic (USB)',muted:false,level:80}),'Mic (USB) is on in Windows. A call app can still have its own mute button.');
  assert.match(await say({present:true,name:null,muted:false,level:0}),/^Your microphone is muted/);assert.match(await say({present:true,name:'Mic'}),/didn’t say/);assert.match(await say({present:false}),/doesn’t see a microphone/);
  assert.equal((await pc().say('What am I listening on?')).message,'The sound plays through Speakers (Realtek(R) Audio). Headphones (WH-1000XM4) and LG ULTRAWIDE (NVIDIA High Definition Audio) are connected too.');
});
test('it can be part of a rule or wait for later',()=>{
  const rule=interpretRequest('When I open Zoom, switch to my headset').rule;assert.equal(rule.app,'Zoom');assert.ok(mayRunLater(interpretRequest(rule.run)));
  assert.equal(interpretRequest('Switch to my speakers at 6 pm').run.toLowerCase(),'switch to my speakers');
  assert.throws(()=>validateAction({type:'system',control:'sound-device',op:'set',device:'x\u0000y'}));assert.throws(()=>validateAction({type:'system',control:'sound-device',op:'mute',device:'tv'}));
  assert.ok(actionReview({type:'system',control:'sound-device',op:'set',device:'headphones'}));
});
