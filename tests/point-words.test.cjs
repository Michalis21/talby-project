'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs'),{wordsAt,requestFor}=require('../src/core/point-words.cjs');
const route=t=>interpretRequest(t,{messages:[]});
test('“this word” and its bigger brothers are what the mouse points at (CAT-A660)',()=>{
  assert.deepEqual(route('define this word'),{type:'help',topic:'point-words',op:'define',unit:'word'});
  assert.deepEqual(route('What does this word mean?'),{type:'help',topic:'point-words',op:'define',unit:'word'});
  assert.deepEqual(route('translate this paragraph to Greek'),{type:'help',topic:'point-words',op:'translate',unit:'paragraph',to:'Greek'});
  for(const [t,op] of [['copy this sentence','copy'],['google this line','search'],['explain this paragraph','explain'],['summarize this paragraph','summarize']])assert.equal(route(t).op,op,t);
  assert.deepEqual(route('select this word'),{type:'click',name:'the pointer',at:'pointer',how:'double'});
});
const line=(text,y,{x=10,h=12}={})=>{let at=x;return {words:text.split(' ').map(t=>{const w={text:t,x:at,y,width:t.length*8,height:h};at+=w.width+6;return w;})};};
const page=[line('Big Title',0,{h:30}),line('The umbrella is red. It',60),line('stands by Dr. Hale’s door.',78),line('Another part starts here.',130),line('Side note',60,{x:600}),line('goes on',78,{x:600})];
const over=(text,unit)=>{const w=page.flatMap(l=>l.words).find(x=>x.text.startsWith(text));return wordsAt(page,{x:w.x+w.width/2,y:w.y+5},unit)?.text;};
test('word, line, sentence and paragraph come out whole, and columns stay apart',()=>{
  assert.equal(over('red','word'),'red');assert.equal(over('Hale','word'),'Hale');
  assert.equal(over('umbrella','line'),'The umbrella is red. It');
  assert.equal(over('umbrella','sentence'),'The umbrella is red.');assert.equal(over('door','sentence'),'It stands by Dr. Hale’s door.');
  assert.equal(over('stands','paragraph'),'The umbrella is red. It stands by Dr. Hale’s door.');
  assert.equal(over('goes','paragraph'),'Side note goes on');assert.equal(over('Another','paragraph'),'Another part starts here.');
  assert.equal(wordsAt(page,{x:400,y:300},'word'),null,'empty space is not a word');
});
test('the words become an ordinary request',()=>{
  assert.deepEqual(requestFor('define','word','Umbrella'),{type:'define',word:'umbrella'});
  assert.match(requestFor('translate','sentence','Hola','').text,/into English[\s\S]+"""Hola"""/);
});

test('note, spell and count what the mouse points at',()=>{
  const {interpretRequest}=require('../src/core/request-routing.cjs'),{requestFor}=require('../src/core/point-words.cjs');
  for(const [t,op] of [['add this sentence to my notes','note'],['spell this word','spell'],['how many words are in this paragraph','count']])assert.equal(interpretRequest(t).op,op,t);
  assert.deepEqual(requestFor('note','line','Call Ana at 5'),{type:'note',text:'Call Ana at 5'});
  assert.equal(requestFor('spell','word','Café').message,'Café: C A F É');
  assert.match(requestFor('count','sentence','It is red - really.').message,/4 words/);
});

test('the selected text can be the thing meant (CAT-A612)',()=>{
  for(const [t,op] of [['Translate the selection to Greek','translate'],['Explain the selected text','explain'],['Summarize what I selected','summarize'],['Search the selection','search'],['Define the selected word','define'],['Email the selection','mail-text'],['Save the selected text to my notes','note'],['Note down the selection','note']]){const i=route(t);assert.equal(i.topic,'point-words',t);assert.deepEqual([i.op,i.unit],[op,'selection'],t);}
  assert.equal(route('Translate the selection to Greek').to,'Greek');
  for(const t of ['Read the selection','Copy the selection','Explain natural selection','Translate the selection to the right'])assert.notEqual(route(t).unit,'selection',t);
});
