'use strict';
const test=require('node:test'),assert=require('node:assert');
const myVoice=require('../src/core/my-voice.cjs');
const {interpretRequest:interpret}=require('../src/core/request-routing.cjs');
const teach=text=>myVoice.teach(text,{interpret,now:1});

test('one sentence teaches your own words',()=>{
  for(const said of ['When I say cosy evening, open Netflix and turn the volume up','whenever I say "banana" take a screenshot.','From now on, focus please means turn on dark mode'])assert.equal(teach(said).entry?.taught,true,said);
});
test('taught words run typed, and are still there after saving',()=>{
  const list=myVoice.remember([],teach('when i say banana, take a screenshot').entry);
  assert.equal(myVoice.taughtWay('Banana!',myVoice.cleanMyVoice(list),interpret),'take a screenshot');
  assert.equal(myVoice.taughtWay('banana bread',list,interpret),null);
});
test('words that already work are left alone, and nothing that cannot be undone is taught',()=>{
  assert.equal(teach('when I say open notepad, take a screenshot').entry,undefined);
  assert.equal(teach('from now on banana means delete all my files').entry,undefined);
});
test('a question about words stays a question',()=>{
  for(const said of ['when i say hello in japanese what should i answer','what does banana mean'])assert.equal(teach(said)?.entry,undefined,said);
});
