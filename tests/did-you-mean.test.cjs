'use strict';
// A command that was misheard is asked about, not run and not handed to an AI (CAT-A454).
const test=require('node:test'),assert=require('node:assert/strict');
const {didYouMean,answerTo,question,EVERYDAY}=require('../src/core/did-you-mean.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {setQuestion,restoreQuestion}=require('../src/core/interaction.cjs');
const apps=['Notepad','Google Chrome','Spotify','Word'];

test('every command that can be offered is one Talby carries out',()=>{
  for(const command of EVERYDAY)assert.ok(!['ai','clarify','blocked'].includes(interpretRequest(command,{messages:[]}).type),command);
});
test('what accented voices were heard as is offered back',()=>{
  for(const [heard,command] of [['Walk my computer.','Lock my computer'],['turn on dock mode','Turn on dark mode'],['Keep this song.','Skip this song'],['Hope and Word','Open Word'],['Maximus new pad','Maximize Notepad']])
    assert.equal(didYouMean(heard,{apps})?.command,command,heard);
});
test('conversation is never interrupted',()=>{
  for(const said of ['Good morning','I love this song','Tell me a joke','Why is the sky blue?','Calm me down','Lunch was great','Explain gravity simply','Never mind','Count to ten',
    'Rome is beautiful','Turn the page','Write me a poem','Word of the day','Is that so','Open the door to new ideas please now'])
    assert.equal(didYouMean(said,{apps}),null,said);
});
test('only yes runs it, and the question survives a restart',()=>{
  assert.equal(answerTo('Yes.'),'yes');assert.equal(answerTo('No'),'no');assert.equal(answerTo('yes and also delete it'),null);assert.equal(answerTo('open notepad'),null);
  const asked=question('Lock my computer'),chat={id:'c'};
  assert.match(asked.message,/Did you mean “Lock my computer”/);
  const saved=setQuestion(chat,{scope:'s',taskId:'t',kind:asked.clarification.kind,question:asked.message,slots:asked.clarification.slots});
  assert.deepEqual(restoreQuestion(saved,'c').slots,{command:'Lock my computer'});
});

test('one yes is the lesson: next time it just works (CAT-A455)',()=>{
  const myVoice=require('../src/core/my-voice.cjs');
  const pair=myVoice.learnConfirmed('Walk my computer.','Lock my computer',{interpret:interpretRequest});
  assert.equal(pair.heard,'walk my computer');
  assert.equal(myVoice.myWay('Walk my computer.',myVoice.remember([],pair),interpretRequest),'Lock my computer');
  // Keys pressed into another app are asked about every time.
  assert.equal(myVoice.learnConfirmed('close the stab','Close this tab',{interpret:interpretRequest}),null);
});
