'use strict';
const test=require('node:test'),assert=require('node:assert');
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const fs=require('node:fs'),path=require('node:path');
const {MeaningMatcher,candidate,decide,examples,explains}=require('../src/core/meaning.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const library=require('../src/core/meaning-library.json'),held=require('./fixtures/odd-phrasings.json');

const runs=text=>!['ai','blocked','clarify'].includes(interpretRequest(text,{messages:[]}).type);
const found=said=>candidate(said);

test('every action the matcher can name is one the exact rules run',()=>{
  for(const command of Object.keys(library.lib))assert.ok(runs(command),command);
});
test('no action sends, deletes or buys',()=>{
  for(const command of Object.keys(library.lib))assert.doesNotMatch(command,/send|delete|buy|pay|order|email|message|remove|shut ?down|restart/,command);
});
test('the examples never contain a held-out phrasing, so the measurement stays honest',()=>{
  const known=new Set(examples().map(e=>e.text.toLowerCase()));
  for(const {say} of held.positives)assert.ok(!known.has(say.toLowerCase()),say);
  for(const say of held.negatives)assert.ok(!known.has(say.toLowerCase()),say);
});
test('talk, questions and “don’t” are never compared',()=>{
  for(const said of ["don't turn it up",'should i close this window','what is a timer','tell me a joke about calculators',"what's the history of the clipboard",'i can\'t hear you','undo is a great feature isn\'t it','can you explain how to make a pc louder','email john@example.com the notes','hello'])assert.equal(candidate(said),null,said);
});
test('sure runs, likely asks, far is left alone',()=>{
  const two=(a,b)=>[{command:'take a screenshot',score:a},{command:'select all',score:b}];
  assert.equal(decide(found('grab my screen'),two(.8,.4)).act,true);
  assert.equal(decide(found('grab my screen'),two(.56,.3)).act,false);
  assert.equal(decide(found('grab my screen'),two(.7,.68)).act,false);
  assert.equal(decide(found('grab my screen'),two(.4,.2)).near,true);
  assert.equal(decide(found('grab my screen'),two(.3,.2)),null);
  assert.equal(decide(found('grab my screen'),[{command:null,score:.9},{command:'take a screenshot',score:.6}]),null);
});
test('closing or locking needs to be very sure',()=>{
  assert.equal(decide(found('get rid of this one'),[{command:'close this window',score:.75}]).act,false);
  assert.equal(decide(found('get rid of this one'),[{command:'close this window',score:.85}]).act,true);
});
test('“too quiet” can only mean louder',()=>{
  assert.equal(decide(found('this is way too quiet'),[{command:'turn the volume down',score:.9},{command:'turn the volume up',score:.7}]).command,'turn the volume up');
});
test('the app and the number said are the ones used',()=>{
  const app=candidate('could you fire up spotify for me',{apps:['Spotify']});
  assert.equal(decide(app,[{command:'open notepad',score:.8}]).command,'open Spotify');
  assert.equal(decide(app,[{command:'take a screenshot',score:.8}]),null);
  assert.equal(decide(found('fire up that thing'),[{command:'open notepad',score:.8}]).act,false);
  assert.equal(decide(found('count 25 minutes down for me'),[{command:'set a timer for 10 minutes',score:.8}]).command,'set a timer for 25 minutes');
  assert.equal(decide(found('count down for me'),[{command:'set a timer for 10 minutes',score:.8}]),null);
});

function fakeWorker(vectorFor,{answer=true}={}){
  return ()=>{
    const child=new EventEmitter();child.stdin=new PassThrough();child.stdout=new PassThrough();child.kill=()=>child.emit('exit');
    child.stdin.on('data',data=>{if(!answer)return;for(const line of String(data).split('\n').filter(Boolean)){const {id,texts}=JSON.parse(line);child.stdout.write(JSON.stringify({id,vectors:texts.map(vectorFor)})+'\n');}});
    return child;
  };
}
const shot=new Set(['take a screenshot',...library.lib['take a screenshot'],'snag an image of my display']);
test('the matcher reads the examples once and answers from the closest',async()=>{
  let spawned=0;const spawn=fakeWorker(t=>shot.has(t)?[1,0]:[0,1]);
  const matcher=new MeaningMatcher({spawnProcess:(...a)=>{spawned++;return spawn(...a);}});
  const hit=await matcher.match('snag an image of my display');
  assert.deepEqual([hit.command,hit.act],['take a screenshot',true]);
  await matcher.match('snag an image of my display');
  assert.equal(spawned,1);matcher.stop();
});
test('a silent or missing model never holds a request up',async()=>{
  const matcher=new MeaningMatcher({spawnProcess:fakeWorker(()=>[1],{answer:false})});
  assert.equal(await matcher.match('snag an image of my display',{timeoutMs:20}),null);matcher.stop();
  const none=new MeaningMatcher({spawnProcess:()=>{throw new Error('no python');}});
  assert.equal(await none.match('snag an image of my display'),null);
});
test('the model is pinned, packaged and wired behind the exact rules',()=>{
  const root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
  const file=read('audio/meaning-manifest.json'),manifest=JSON.parse(file);
  assert.ok(manifest.files[0].url.includes(manifest.revision));assert.equal(manifest.license,'Apache-2.0');
  assert.ok(read('audio/install_model.py').includes(require('node:crypto').createHash('sha256').update(file).digest('hex')));
  const filter=require('../package.json').build.extraResources.find(r=>r.from==='audio').filter;
  for(const name of ['meaning-manifest.json','meaning/tokenizer.json'])assert.ok(filter.includes(name),name);
  assert.match(read('src/main.cjs'),/intent\.type==='ai'&&[^\n]*meaningModel\.ready\(\)/);
});
test('saying it again a way that works teaches the first way',()=>{
  const missed={text:'capture what i see',command:'take a screenshot',at:1000},interpret=interpretRequest;
  assert.equal(explains(missed,interpret('take a screenshot'),{interpret,now:2000}),true);
  assert.equal(explains(missed,interpret('open notepad'),{interpret,now:2000}),false);
  assert.equal(explains(missed,interpret('take a screenshot'),{interpret,now:60000}),false);
});
