'use strict';
// The six intelligence modes on the desktop: what stays on this PC, what may use
// cloud AI, and how older Free/Auto/Best settings carry over.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {answerRoute}=require('../src/core/request-routing.cjs');
const {normalizeMode,normalizeManualRoute,cloudHistory}=require('../src/core/intelligence-modes.cjs');

const cloud={configured:true,signedIn:true,usage:{plan:'test'},plans:{test:{cloudAvailable:true}}};
const offline={configured:false,signedIn:false};
const easy='what is a turtle',hard='compare the trade-offs of SQLite and Postgres for a desktop app step by step';
const greekHard='σύγκρινε τα πλεονεκτήματα του SQLite και του Postgres βήμα βήμα';

test('older settings map onto the new modes',()=>{
  assert.equal(normalizeMode('free'),'local');assert.equal(normalizeMode('best'),'quality');
  assert.equal(normalizeMode('auto'),'auto');assert.equal(normalizeMode(undefined),'auto');assert.equal(normalizeMode('<script>'),'auto');
});

test('Local only never uses cloud and explains when it cannot answer',()=>{
  for(const text of [easy,hard,greekHard])assert.equal(answerRoute(text,cloud,{mode:'local'}).model,'local-text');
  assert.equal(answerRoute(hard,cloud,{mode:'local'}).lowAccuracy,true);
  const blocked=answerRoute(easy,cloud,{mode:'local',localReady:false});
  assert.equal(blocked.route,'blocked');assert.match(blocked.message,/Local only/);assert.notEqual(blocked.model,'cloud');
});

test('Quality priority uses cloud whenever it is available',()=>{
  assert.equal(answerRoute(easy,cloud,{mode:'quality'}).model,'cloud');
  assert.equal(answerRoute(easy,offline,{mode:'quality'}).model,'local-text');
});

test('Fast answers quick questions on a warm on-device model and otherwise uses cloud',()=>{
  assert.equal(answerRoute(easy,cloud,{mode:'fast',localWarm:true}).model,'local-text');
  assert.equal(answerRoute(easy,cloud,{mode:'fast',localWarm:false}).model,'cloud');
  assert.equal(answerRoute(hard,cloud,{mode:'fast',localWarm:true}).model,'cloud');
});

test('Automatic and Cost efficient keep easy questions local and send hard ones to cloud, in Greek too',()=>{
  for(const mode of ['auto','cost']){
    assert.equal(answerRoute(easy,cloud,{mode}).model,'local-text',mode);
    assert.equal(answerRoute(hard,cloud,{mode}).model,'cloud',mode);
    assert.equal(answerRoute(greekHard,cloud,{mode}).model,'cloud',mode+' greek');
  }
});

test('Manual follows the chosen model and never substitutes another',()=>{
  const chosen=answerRoute(easy,cloud,{mode:'manual',manualRoute:'anthropic:claude-haiku-5-5'});
  assert.equal(chosen.model,'cloud');assert.equal(chosen.manualRoute,'anthropic:claude-haiku-5-5');
  assert.equal(answerRoute(hard,cloud,{mode:'manual',manualRoute:'on-device'}).model,'local-text');
  assert.equal(answerRoute(easy,offline,{mode:'manual',manualRoute:'openai:gpt-6-luna'}).route,'blocked');
  assert.equal(answerRoute(easy,cloud,{mode:'manual'}).route,'blocked','no model chosen yet');
  assert.equal(normalizeManualRoute('openai:gpt-6-luna'),'openai:gpt-6-luna');
  assert.equal(normalizeManualRoute('groq:openai/gpt-oss-120b'),'groq:openai/gpt-oss-120b');
  assert.equal(normalizeManualRoute('javascript:alert(1) x'),null);
});

test('cloud answers carry recent turns, newest first kept, within a byte limit',()=>{
  const messages=[...Array.from({length:40},(_,i)=>({role:i%2?'assistant':'user',text:'message '+i})),{role:'assistant',text:'cut off',status:'interrupted'},{role:'system',text:'x'}];
  const kept=cloudHistory(messages);
  assert.ok(kept.length<=24);assert.equal(kept.at(-1).text,'message 39');
  assert.ok(!kept.some(m=>m.text==='cut off'));
  assert.ok(cloudHistory([{role:'user',text:'x'.repeat(7000)}]).length===0);
});

const {planRoute}=require('../src/core/intelligence-modes.cjs');
test('plans: on-device first, cloud as a second opinion, Quality and cold Fast ask cloud first, Local only never',()=>{
  assert.deepEqual(planRoute(cloud,{mode:'auto',localReady:true}).order,['local','cloud']);
  assert.deepEqual(planRoute(cloud,{mode:'auto',localReady:false}).order,['cloud']);
  assert.deepEqual(planRoute(cloud,{mode:'quality',localReady:true}).order,['cloud','local']);
  assert.deepEqual(planRoute(cloud,{mode:'fast',localReady:true,localWarm:false}).order,['cloud','local']);
  assert.deepEqual(planRoute(cloud,{mode:'fast',localReady:true,localWarm:true}).order,['local','cloud']);
  assert.deepEqual(planRoute(cloud,{mode:'local',localReady:true}).order,['local']);
  assert.deepEqual(planRoute(cloud,{mode:'local',localReady:false}).order,[]);
  assert.deepEqual(planRoute(offline,{mode:'quality',localReady:true}).order,['local']);
  const manual=planRoute(cloud,{mode:'manual',manualRoute:'openai:gpt-6-luna',localReady:true});
  assert.deepEqual(manual.order,['cloud']);assert.equal(manual.route,'openai:gpt-6-luna');
  assert.deepEqual(planRoute(cloud,{mode:'manual',manualRoute:'on-device',localReady:true}).order,['local']);
});
