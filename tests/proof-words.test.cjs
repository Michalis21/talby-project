'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {SEEN,SENT,step,status,how}=require('../src/ui/proof-words.js');
const root=path.join(__dirname,'..');
test('every way Talby can check a result has plain words, and is either seen or sent',()=>{
  const files=[...fs.readdirSync(path.join(root,'src/core')).filter(f=>f.endsWith('.cjs')).map(f=>'src/core/'+f),'src/main.cjs'],used=new Map();
  for(const file of files){
    const source=fs.readFileSync(path.join(root,file),'utf8');
    for(const m of source.matchAll(/state:'(verified|handoff|unchanged)',method:'([a-z0-9-]+)'/g))used.set(m[2],new Set([...(used.get(m[2])||[]),m[1]]));
  }
  assert.ok(used.size>25);
  for(const [method,states] of used){
    assert.ok(how(method),method+' needs words in src/ui/proof-words.js');
    if(states.has('verified'))assert.ok(SEEN[method],method+' is reported as seen');
  }
  for(const method of Object.keys(SENT))assert.equal(SEEN[method],undefined,method);
});
test('only a result that was read back gets the tick',()=>{
  assert.deepEqual(step({execution:'ran',proof:'verified',method:'win32-window'}),{mark:'done',line:'Windows confirmed the window.'});
  for(const proof of ['handoff','partial','unconfirmed'])assert.equal(step({execution:'ran',proof,method:'browser-url-handoff'},{ended:true}).mark,'sent',proof);
  assert.equal(step({execution:'ran',proof:'pending'},{ended:true}).mark,'sent');
  assert.match(step({execution:'ran',proof:'handoff',method:'browser-url-handoff'}).line,/^Handed to the browser\. Talby can’t see/);
});
test('a step that never ran is never described as sent',()=>{
  assert.equal(step({execution:'planned'},{ended:true}).line,'Not started.');assert.equal(step({execution:'checking'},{ended:true}).line,'Not started.');
  assert.equal(step({execution:'stopped'}).mark,'off');assert.equal(step({execution:'checking'},{waiting:true}).line,'Waiting for your OK.');
  assert.match(step({execution:'uncertain',proof:'unconfirmed'},{ended:true}).line,/Look before you try again/);
});
test('the card says the weakest thing that is true',()=>{
  const say=(...proofs)=>status({task:'completed',rows:proofs.map(proof=>({proof}))});
  assert.equal(say('verified','verified'),'Done and checked');assert.equal(say('verified','handoff'),'Sent, not confirmed');assert.equal(say('verified','partial'),'Partly confirmed');assert.equal(say('unchanged'),'Done');
  assert.equal(status({task:'failed'}),'Didn’t finish');assert.equal(status({task:'completed',rows:[{proof:'handoff'}],review:true}),'Needs your OK');
});
test('no internal words reach the person',()=>{
  const lines=['planned','checking','ready','running','ran','stopped','uncertain'].flatMap(execution=>['pending','checking','verified','handoff','partial','unchanged','recorded','unconfirmed','input-needed'].flatMap(proof=>[true,false].map(ended=>step({execution,proof},{ended}).line)));
  assert.doesNotMatch([...lines,...Object.values(SEEN),...Object.values(SENT)].join('\n'),/handoff|verif|dispatch|execution|adapter|uia|win32/i);
});
test('spoken receipts and the card agree about Spotify',()=>{
  const {buildReceipts}=require('../src/core/receipts.cjs'),now=Date.now();
  assert.match(buildReceipts([{at:now-9,stage:'result',tool:'talby.media',outcome:'partial',verification:'spotify-uri'}],{now}),/sent to Spotify/);
});
