'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {EarlySpeech,settled}=require('../src/core/early-speech.cjs');
const {briefSpeech,sentencesOf}=require('../src/core/speech-output.cjs');
function rig(options={}){const log=[];const early=new EarlySpeech({begin:async t=>{log.push(['begin',t]);return options.heard!==false;},more:async t=>{log.push(['more',t]);return true;},end:()=>log.push(['end']),restart:async t=>{log.push(['restart',t]);},});return {early,log,said:()=>log.filter(l=>l[1]).map(l=>l[1]).join(' ')};}
const stream=(early,text)=>{for(let i=3;i<text.length;i+=3)early.feed(text.slice(0,i));early.feed(text);};

test('the first sentence is spoken while the answer is still being written',async()=>{
  const {early,log}=rig();early.feed('Water boils at 100 degrees');assert.equal(log.length,0);
  early.feed('Water boils at 100 degrees at sea level. High');await early.queue;
  assert.deepEqual(log,[['begin','Water boils at 100 degrees at sea level.']]);
});

test('early or not, exactly the same words are heard, once',async()=>{
  for(const text of [
    'Water boils at 100 degrees at sea level. Higher up it boils sooner. In Denver it is about 95.',
    'It costs 3.5 euros. Dr. Smith said so on example.com. Is that fine?',
    'Yes.','No full stop here',
    'The first point is long enough to matter here. '.repeat(12).trim(),
    'Use **bold words** carefully. Then `code` too. Done!',
    'Here is a list:\n- One thing.\n- Two things.\n\nThat is all.',
    'Run this. ```js\nlet a=1.\n``` It works. Fine.',
    'See [the site](https://a.example). It is good. Really.']){
    const r=rig();stream(r.early,text);const done=await r.early.finish(text);
    if(done)assert.equal(r.said(),briefSpeech(text).text,text);else assert.equal(r.log.length,0,text);
    assert.ok(!r.log.some(l=>l[0]==='restart'),text);
  }
});

test('an answer that changed at the end is read from the start, and a silent start is left to the usual way',async()=>{
  const a=rig();a.early.feed('It is Paris. The');assert.equal(await a.early.finish('Actually it is Rome.'),true);assert.deepEqual(a.log.at(-1),['restart','Actually it is Rome.']);
  const b=rig({heard:false});b.early.feed('It is Paris. The');assert.equal(await b.early.finish('It is Paris. The end.'),false);assert.equal(b.log.length,1);
});

test('stopping while it thinks means not another word',async()=>{
  const {early,log}=rig();early.feed('It is Paris. The');await early.queue;early.cancel();early.feed('It is Paris. The capital. Of');
  assert.equal(await early.finish('It is Paris. The capital. Of France.'),true);assert.equal(log.length,1);
});

test('abbreviations, numbers, open emphasis and lists are not taken for finished sentences',()=>{
  for(const t of ['Ask Dr. Smith','It is approx. 5','1. First','It is **very. good','- One. Two','A. Smith wrote'])assert.equal(settled(t),'',t);
  assert.equal(settled('It is 5 o\'clock. Then'),'It is 5 o\'clock.');
});

test('the short spoken version never drops a number or an address',()=>{
  assert.deepEqual(sentencesOf('It costs 3.5 euros. Go to example.com now! "Fine." OK'),['It costs 3.5 euros.','Go to example.com now!','"Fine."','OK']);
  assert.match(briefSpeech('The first version costs 3.5 euros per month for everyone. '+'More words follow here to make it long. '.repeat(10)).text,/^The first version costs 3\.5 euros/);
});

test('short units are spoken as words, and look-alikes are left alone',()=>{
  const {speakableText:f}=require('../src/core/speech-output.cjs');
  assert.equal(f('Timer set for 12 min.'),'Timer set for 12 minutes.');assert.equal(f('1 h 5 min left, 1.5 GB free.'),'1 hour 5 minutes left, 1.5 gigabytes free.');
  assert.equal(f('It weighs 70kg and is 3 km away.'),'It weighs 70 kilograms and is 3 kilometers away.');
  for(const t of ['The 1980s were fun.','Meet at 9:30.','Model A320s fly.','Play MP3s.','Room 12b is free.'])assert.equal(f(t),t);
});

test('a certain reply is prepared word for word as Talby will say it, and nothing else is',()=>{
  const {expectedReply}=require('../src/core/early-reply.cjs'),{interpretRequest}=require('../src/core/request-routing.cjs'),appNames={notepad:'Notepad'};
  const say=t=>expectedReply(interpretRequest(t),{appNames});
  assert.equal(say('What is 15% of 200?'),'15% of 200 is 30.');assert.equal(say('Set a timer for 12 minutes'),'Timer set for 12 min.');
  assert.equal(briefSpeech(say('Open Notepad')).text,'Opened Notepad.');
  for(const t of ['Remind me to call mom at 9','Send Anna a message saying hi','Write a poem','Delete my notes','Shut down'])assert.equal(say(t),null,t);
  // The same words the app answers with, so the prepared sound is really the one that is used.
  const main=require('node:fs').readFileSync(require('node:path').join(__dirname,'..','src','main.cjs'),'utf8');
  assert.ok(main.includes("'Timer'} set for ${humanDuration(intent.seconds)}."));assert.ok(main.includes('`Opened ${appNames[intent.target]}. Windows confirmed its window.`'));
});
test('a time such as 3 p.m. does not end a sentence that is still being written (CAT-A366)',()=>{
  assert.equal(settled('The meeting is at 3 p.m. tomorrow'),'');
  assert.equal(settled('The meeting is at 3 p.m. tomorrow. Bring'),'The meeting is at 3 p.m. tomorrow.');
});
