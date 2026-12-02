'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {parseDefineCommand,validateDefineStep,runDefine,plain}=require('../src/core/definitions.cjs');
const {parseIntent,validatePlanStep}=require('../src/core/intent.cjs');
const {validateActionResult}=require('../src/core/action-registry.cjs');

const ENTRY={en:[{partOfSpeech:'Adjective',language:'English',definitions:[{definition:'Lasting for a <a href="/wiki/short">short</a> period of time.'},{definition:' Existing for only one day.'},{definition:'Third sense.'}]},{partOfSpeech:'Noun',language:'English',definitions:[{definition:'Something which lasts for a short period of time.'}]}]};
const reply=(status,body)=>({ok:status>=200&&status<300,status,json:async()=>body});

test('everyday ways to ask what a word means are dictionary lookups',()=>{
  for(const [text,word] of [['Define serendipity','serendipity'],['What does ephemeral mean?','ephemeral'],['What’s the meaning of ubiquitous','ubiquitous'],["What's the definition of the word quixotic?",'quixotic'],
    ['Meaning of carpe diem','carpe diem'],['Define the word "quixotic"','quixotic'],['Look up sonder in the dictionary','sonder'],['Τι σημαίνει η λέξη serendipity;','serendipity']])
    assert.deepEqual(parseIntent(text),{type:'define',word},text);
  for(const text of ['What does this error mean?','What does it mean','Define my goals for this year','Define a function that sorts a list in Python',"What's the meaning of life?",'What does that message mean'])
    assert.notEqual(parseIntent(text).type,'define',text);
  assert.equal(parseDefineCommand('What does LOL mean').word,'LOL');
  assert.deepEqual(validatePlanStep({type:'define',word:'ephemeral'}),{type:'define',word:'ephemeral'});
  assert.throws(()=>validateDefineStep({type:'define',word:'x; rm -rf /'}));assert.throws(()=>validateDefineStep({type:'define',word:'ok',extra:1}));
});

test('a definition comes straight from Wiktionary, short and cited, sending only the word',async()=>{
  const asked=[];const fetch=async(url,options)=>{asked.push({url,ua:options.headers['User-Agent']});return reply(200,ENTRY);};
  const r=await runDefine({type:'define',word:'ephemeral'},{fetch,ask:async()=>assert.fail('no AI needed')});
  assert.equal(asked.length,1);assert.equal(new URL(asked[0].url).hostname,'en.wiktionary.org');assert.equal(new URL(asked[0].url).pathname,'/api/rest_v1/page/definition/ephemeral');
  assert.doesNotMatch(asked[0].ua,/alevizos|michael/i);
  assert.match(r.message,/^\*\*ephemeral\*\*\n\*adjective\*: 1\. Lasting for a short period of time\. 2\. Existing for only one day\.\n\*noun\*: Something which lasts/);
  assert.doesNotMatch(r.message,/Third sense|<a /);assert.match(r.message,/Source: Wiktionary \(https:\/\/en\.wiktionary\.org\/wiki\/ephemeral\)/);
  validateActionResult('define',r,{type:'define',word:'ephemeral'});
});

test('capitalised words, missing entries and no internet all still get an honest answer',async()=>{
  const tried=[];const fetch=async url=>{const w=decodeURIComponent(url.split('/').pop());tried.push(w);return w==='ephemeral'?reply(200,ENTRY):reply(404,{});};
  assert.match((await runDefine({type:'define',word:'Ephemeral'},{fetch})).message,/^\*\*ephemeral\*\*/);assert.deepEqual(tried,['Ephemeral','ephemeral']);
  const missing=await runDefine({type:'define',word:'blorft'},{fetch:async()=>reply(404,{}),ask:async prompt=>{assert.match(prompt,/blorft/);return 'Not a real word.';}});
  assert.match(missing.message,/^Not a real word\.\n\n\(Wiktionary has no English entry for “blorft”, so your AI answered\.\)$/);validateActionResult('define',missing,{type:'define',word:'blorft'});
  const offline=await runDefine({type:'define',word:'ephemeral'},{fetch:async()=>{throw new TypeError('fetch failed');}});
  assert.match(offline.message,/^Wiktionary couldn’t be reached\. Check the spelling or the internet connection, or turn on on-device AI/);
  const noEnglish=await runDefine({type:'define',word:'gato'},{fetch:async()=>reply(200,{es:[{partOfSpeech:'Noun',definitions:[{definition:'cat'}]}]})});
  assert.match(noEnglish.message,/no English entry for “gato”/);
  const stop=new AbortController();stop.abort();
  await assert.rejects(runDefine({type:'define',word:'ephemeral'},{fetch:async()=>{throw new DOMException('aborted','AbortError');},signal:stop.signal}));
});

test('Wiktionary markup is reduced to plain text',()=>{
  assert.equal(plain('<span class="use-with-mention">Used</span> to say &quot;hi&quot; &amp; wave.'),'Used to say "hi" & wave.');
  // Nothing that could become markup survives, even when tags are nested or split.
  for(const evil of ['<scr<script>ipt>alert(1)</script >','&lt;script&gt;x','<<b>img src=x onerror=1>','&amp;lt;b&amp;gt;'])assert.doesNotMatch(plain(evil),/[<>]/,evil);
  assert.equal(plain('&amp;lt;'),'&lt;');
});
