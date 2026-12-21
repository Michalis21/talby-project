'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {parseListFollowup:p,listItems,answerFollowup:a,lastListAnswer}=require('../src/core/list-followup.cjs');
const LIST='Here are five tips:\n1. Drink water\n2. Sleep early\n3. Walk daily\n4. Eat greens\n5. Stretch';
test('narrowing phrases are recognised',()=>{
  assert.deepEqual(p('Just the first one'),{which:1});assert.deepEqual(p('only the last one.'),{which:'last'});
  assert.deepEqual(p('the third'),{which:3});assert.deepEqual(p('item 2'),{which:2});assert.deepEqual(p('read me the second one please'),{which:2});
  assert.deepEqual(p('just the first two'),{top:2});assert.deepEqual(p('Hey Talby, just the first one'),{which:1});
  for(const t of ['open the first one in a new tab','what is the first law of thermodynamics','just a second','set a timer for one minute'])assert.equal(p(t),null,t);
});
test('items come from numbered, bulleted or line lists, never from prose',()=>{
  assert.equal(listItems(LIST).length,5);assert.equal(listItems('- a\n- b\n- c').length,3);
  assert.equal(listItems('It is sunny today. No list here.').length,0);assert.equal(listItems('1. only one').length,0);
});
test('the answer quotes the item number back and refuses numbers that do not exist',()=>{
  assert.equal(a(p('just the first one'),LIST).message,'Item 1 of 5: Drink water');
  assert.equal(a(p('the last one'),LIST).message,'Item 5 of 5: Stretch');
  assert.match(a(p('item 9'),LIST).message,/only 5 items/);
  assert.match(a(p('the first two'),LIST).message,/first 2:\n1\. Drink water\n2\. Sleep early/);
  assert.equal(a(p('first'),'no list'),null);
});
test('the follow-up reads the most recent assistant list, and prose after it cancels the context',()=>{
  const msgs=[{role:'user',text:'tips?'},{role:'assistant',text:LIST}];
  assert.equal(lastListAnswer(msgs),LIST);
  assert.equal(lastListAnswer([...msgs,{role:'assistant',text:'Sure, glad to help.'}]),null,'a newer non-list answer is the context now');
  assert.equal(lastListAnswer([{role:'assistant',text:LIST,status:'streaming'}]),null);
});
test('routing: "just the first one" is answered locally after a list, and unchanged without one',()=>{
  const {interpretRequest}=require('../src/core/request-routing.cjs');
  const msgs=[{role:'user',text:'tips'},{role:'assistant',text:LIST}];
  const r=interpretRequest('Just the first one',{messages:msgs});
  assert.equal(r.type,'help');assert.equal(r.topic,'note-answer');assert.equal(r.message,'Item 1 of 5: Drink water');
  assert.equal(interpretRequest('just the first one',{messages:[]}).type,'ai');
  assert.equal(interpretRequest('open the first one',{messages:msgs}).type!=='help',true);
});
test('"repeat the last part" is quoted from the last answer on the PC',()=>{
  const {interpretRequest}=require('../src/core/request-routing.cjs'),L=require('../src/core/list-followup.cjs');
  const ans='Tides come from the moon’s gravity. The sun adds a smaller pull. Together they make spring and neap tides.';
  const msgs=[{role:'user',text:'how do tides work'},{role:'assistant',text:ans}];
  const say=t=>interpretRequest(t,{messages:msgs});
  assert.equal(say('Repeat the last part').message,'Together they make spring and neap tides.');
  assert.equal(say('say the first sentence again').message,'Tides come from the moon’s gravity.');
  assert.equal(say('what was the last thing you said').message,'Together they make spring and neap tides.');
  assert.equal(say('repeat the last two sentences').message,'The sun adds a smaller pull. Together they make spring and neap tides.');
  assert.equal(interpretRequest('repeat the last part',{messages:[]}).type,'ai','nothing to quote');
  assert.equal(L.answerPart({part:'last'},'One sentence only.'),null,'a one-sentence answer is not split');
});
