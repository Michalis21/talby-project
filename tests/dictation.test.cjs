'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {cleanDictation,DictationSession,normalizeDictionary,wordCount,describeResult}=require('../src/core/dictation.cjs');
const clean=(t,o)=>cleanDictation(t,o).text;

test('removes stand-alone hesitation sounds but keeps meaningful words',()=>{
  assert.equal(clean('um so I think uh we should, erm, ship it'),'So I think we should, ship it');
  assert.equal(clean('I like the umbrella and the error'),'I like the umbrella and the error');
  assert.equal(clean('εεε θα έρθω αύριο',{language:'el'}),'Θα έρθω αύριο');
});

test('applies a spoken correction to the words it replaces',()=>{
  assert.equal(clean('The launch is on Thursday, actually Friday.'),'The launch is on Friday.');
  assert.equal(clean('Meet at 5 pm, sorry, 6 pm.'),'Meet at 6 pm.');
  assert.equal(clean('Send it to Anna, I mean Maria.'),'Send it to Maria.');
  assert.equal(clean('Η συνάντηση είναι την Τρίτη, όχι, την Τετάρτη.',{language:'el'}),'Η συνάντηση είναι την Τετάρτη.');
});

test('does not treat ordinary uses of correction words as corrections',()=>{
  assert.equal(clean('I actually liked the draft.'),'I actually liked the draft.');
  assert.equal(clean('It was good, actually.'),'It was good, actually.');
  assert.equal(clean('No, thanks.'),'No, thanks.');
  assert.equal(clean('We could, no doubt about it, win this.'),'We could, no doubt about it, win this.');
});

test('delete the last sentence removes the sentence before it',()=>{
  assert.equal(clean('Hi team. The numbers look bad. Delete the last sentence. The numbers look great.'),'Hi team. The numbers look great.');
  assert.equal(clean('First line. Second line. Remove the last sentence.'),'First line.');
  assert.equal(clean('Γεια σας. Άργησα. Σβήσε την τελευταία πρόταση. Θα είμαι εκεί στις 5.',{language:'el'}),'Γεια σας. Θα είμαι εκεί στις 5.');
  assert.equal(clean('Γεια σας. Άργησα. Διαγραψε την τελευταια προταση',{language:'el'}),'Γεια σας.');
});

test('delete the last sentence in the middle of a thought stays as text',()=>{
  assert.equal(clean('Please delete the last sentence of the contract.'),'Please delete the last sentence of the contract.');
  assert.equal(clean('Can you delete the last sentence in section two, it is wrong.'),'Can you delete the last sentence in section two, it is wrong.');
});

test('scratch that removes the sentence being spoken',()=>{
  assert.equal(clean('Hi team. The numbers look bad scratch that. The numbers look great.'),'Hi team. The numbers look great.');
  assert.equal(clean('Γεια σας. Άργησα σβήσε το. Θα είμαι εκεί στις 5.',{language:'el'}),'Γεια σας. Θα είμαι εκεί στις 5.');
});

test('spoken punctuation becomes marks, in English and Greek',()=>{
  assert.equal(clean('hello comma how are you question mark'),'Hello, how are you?');
  assert.equal(clean('Dear Anna comma new line thanks for the update period'),'Dear Anna,\nThanks for the update.');
  assert.equal(clean('part one new paragraph part two'),'Part one\n\nPart two');
  assert.equal(clean('γεια σου κόμμα τι κάνεις ερωτηματικό',{language:'el'}),'Γεια σου, τι κάνεις;');
  // Recognizer punctuation around a spoken mark is not doubled.
  assert.equal(clean('Hello comma, how are you question mark?'),'Hello, how are you?');
});

test('punctuation words used as words are left alone',()=>{
  assert.equal(clean('Add a comma after the name.'),'Add a comma after the name.');
  assert.equal(clean('The trial period of two weeks starts today.'),'The trial period of two weeks starts today.');
});

test('spoken ordinals become a numbered list',()=>{
  assert.equal(clean('Shopping list first milk second eggs and third bread'),'Shopping list:\n1. Milk\n2. Eggs\n3. Bread');
  assert.equal(clean('Agenda: number one budget, number two hiring.'),'Agenda:\n1. Budget\n2. Hiring.');
  assert.equal(clean('Λίστα πρώτον γάλα δεύτερον ψωμί',{language:'el'}),'Λίστα:\n1. Γάλα\n2. Ψωμί');
  // A single "first" is a word, not a list.
  assert.equal(clean('First we meet, then we decide.'),'First we meet, then we decide.');
});

test('bullet points become a dashed list',()=>{
  assert.equal(clean('Notes bullet point call Anna bullet point book flights'),'Notes:\n- Call Anna\n- Book flights');
});

test('personal dictionary fixes spelling and known mishearings',()=>{
  const dictionary=[{write:'Talby',heard:['tall bee','tolby']},'Alevizos','PostgreSQL'];
  assert.equal(clean('ask tall bee to email alevizos about postgresql',{dictionary}),'Ask Talby to email Alevizos about PostgreSQL');
  const r=cleanDictation('tolby is ready',{dictionary});
  assert.equal(r.text,'Talby is ready');assert.equal(r.changes.dictionary,1);
});

test('dictionary input is bounded and sanitized',()=>{
  const entries=normalizeDictionary(['ok','',null,{write:'x'.repeat(61)},{write:'Bad<b>'},{write:'Anna',heard:'ana'},...Array(300).fill('w')]);
  assert.equal(entries[0].write,'ok');
  assert.deepEqual(entries[1],{write:'Anna',heard:['ana']});
  assert.ok(entries.length<=200);
  assert.equal(normalizeDictionary('nope').length,0);
});

test('capitalizes sentences, tidies spacing and strips control characters',()=>{
  assert.equal(clean('  hello there .  this is fine !next one'),'Hello there. This is fine! Next one');
  assert.equal(clean('tab\u0007 bell'),'Tab bell');
  assert.equal(clean(''),'');
  assert.equal(clean(null),'');
  assert.ok(clean('a '.repeat(6000)).length<=4000);
});

test('word count and plain receipts',()=>{
  assert.equal(wordCount("It's a two-word test"),5);
  assert.equal(describeResult({typed:true,text:'Hello there',target:{app:'Notepad'}}),'Typed 2 words into Notepad.');
  assert.equal(describeResult({typed:true,text:'Hi',target:{}}),'Typed 1 word into the active app.');
  assert.equal(describeResult({typed:false,text:'Hi',target:{app:'Word'}}),'Nothing was typed into Word.');
});

test('a dictation session is bound to one window and expires',()=>{
  let now=1000;const s=new DictationSession({now:()=>now,maxAgeMs:5000});
  assert.throws(()=>s.begin({}),/Click into the text field/);
  s.begin({target:{handle:'1A2B',pid:42,app:'Notepad'}});
  assert.ok(s.active);assert.ok(s.owns('u1'));s.attach('u1');assert.ok(s.owns('u1'));assert.ok(!s.owns('u2'));
  const taken=s.take();assert.equal(taken.target.handle,'1A2B');assert.ok(!s.active);
  s.begin({target:{handle:'FF',pid:7}});now+=6000;assert.ok(!s.active);
});
