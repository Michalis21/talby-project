'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {learnFromCorrection,addEntry,removeEntry,parseDictionaryCommand,validateDictionaryStep}=require('../src/core/dictionary-learning.cjs');
const {parseCorrection,planCorrection,findSwap}=require('../src/core/dictation-corrections.cjs');
const {cleanDictation}=require('../src/core/dictation.cjs');

test('learns a misheard name or term from a correction',()=>{
  assert.deepEqual(learnFromCorrection('cuban eighties','Kubernetes'),{write:'Kubernetes',heard:['cuban eighties']});
  assert.deepEqual(learnFromCorrection('alevisos','Alevizos'),{write:'Alevizos',heard:['alevisos']});
  assert.deepEqual(learnFromCorrection('get hub','GitHub'),{write:'GitHub',heard:['get hub']});
  assert.deepEqual(learnFromCorrection('jason','JSON'),{write:'JSON',heard:['jason']});
  assert.deepEqual(learnFromCorrection('iphone','iPhone',{atSentenceStart:true}),{write:'iPhone',heard:[]});
  assert.deepEqual(learnFromCorrection('figma','Figma'),{write:'Figma',heard:[]});
});
test('never learns everyday words, a different word, or a sentence capital',()=>{
  assert.equal(learnFromCorrection('their','there'),null);
  assert.equal(learnFromCorrection('Monday','Thursday'),null);
  assert.equal(learnFromCorrection('cat','dog'),null);
  assert.equal(learnFromCorrection('figma','Figma',{atSentenceStart:true}),null);
  assert.equal(learnFromCorrection('meeting','Meeting'),null);
  assert.equal(learnFromCorrection('Kubernetes','kubernetes'),null);
  assert.equal(learnFromCorrection('a b c d e','Kubernetes'),null);
});
test('a learned word fixes the next dictation',()=>{
  const {dictionary}=addEntry([],learnFromCorrection('cuban eighties','Kubernetes'));
  assert.equal(cleanDictation('we deploy on cuban eighties now',{dictionary}).text,'We deploy on Kubernetes now');
});
test('adding merges what was heard and never duplicates; removing takes only that word',()=>{
  let r=addEntry([{write:'Alevizos',heard:['alevisos']}],{write:'Alevizos',heard:['alevizo','alevisos']});
  assert.equal(r.added,true);assert.deepEqual(r.dictionary,[{write:'Alevizos',heard:['alevisos','alevizo']}]);
  r=addEntry(r.dictionary,{write:'Alevizos',heard:[]});assert.equal(r.added,false);
  assert.equal(addEntry(Array.from({length:200},(_,i)=>({write:'w'+i,heard:[]})),{write:'new',heard:[]}).full,true);
  assert.deepEqual(removeEntry([{write:'GitHub',heard:[]},{write:'Figma',heard:[]}],'github').dictionary,[{write:'Figma',heard:[]}]);
});
test('dictionary commands, and nearby requests stay elsewhere',()=>{
  assert.deepEqual(parseDictionaryCommand('Add Alevizos to my dictionary, it sounds like alevisos or alevizo'),{type:'dictionary',op:'add',word:'Alevizos',heard:['alevisos','alevizo']});
  assert.deepEqual(parseDictionaryCommand('Remember the word GitHub'),{type:'dictionary',op:'add',word:'GitHub'});
  assert.deepEqual(parseDictionaryCommand('Forget the word GitHub.'),{type:'dictionary',op:'remove',word:'GitHub'});
  assert.deepEqual(parseDictionaryCommand('remove GitHub from my dictionary'),{type:'dictionary',op:'remove',word:'GitHub'});
  assert.deepEqual(parseDictionaryCommand('What words do you know?'),{type:'dictionary',op:'list'});
  for(const s of ['Add milk to my shopping list','Remember to call mom','Forget it','Remember that my car is blue'])assert.equal(parseDictionaryCommand(s),null,s);
  assert.throws(()=>validateDictionaryStep({type:'dictionary',op:'add',word:'x'.repeat(61)}));
  assert.equal(validateDictionaryStep({type:'keys'}),null);
});
test('"replace X with Y" corrects words Talby just typed, and only those',()=>{
  const c=parseCorrection('Replace cuban eighties with Kubernetes.');
  assert.deepEqual(c,{op:'swap',from:'cuban eighties',to:'Kubernetes'});
  const typed='We deploy on cuban eighties every Friday. ';
  const plan=planCorrection(typed,c);
  assert.equal(plan.after,'We deploy on Kubernetes every Friday. ');assert.equal(plan.remove,'cuban eighties every Friday. ');
  assert.equal(plan.old,'cuban eighties');assert.equal(plan.text,'Kubernetes');
  assert.equal(findSwap(typed,{from:'cats'}),null);
  assert.equal(findSwap('scuba diving',{from:'cuba'}),null);
  assert.match(planCorrection(typed,{op:'swap',from:'cats',to:'dogs'}).error,/isn’t in what Talby just typed/);
  const word=planCorrection('Send it to alevisos. ',parseCorrection('replace the last word with Alevizos'));
  assert.equal(word.old,'alevisos');assert.equal(word.text,'Alevizos');assert.equal(word.sentenceStart,false);
});
test('learns names the person fixed by hand in what Talby typed, and nothing from unrelated text',()=>{
  const {learnFromEdits}=require('../src/core/dictionary-learning.cjs');
  assert.deepEqual(learnFromEdits('We deploy on cuban eighties every Friday and Alevisos reviews it.',['Subject','We deploy on Kubernetes every Friday and Alevizos reviews it. Thanks']),[{write:'Kubernetes',heard:['cuban eighties']},{write:'Alevizos',heard:['alevisos']}]);
  assert.deepEqual(learnFromEdits('I will meet their team.',['I will meet there team.']),[]);
  assert.deepEqual(learnFromEdits('totally different text here',['nothing in common at all ok']),[]);
  assert.deepEqual(learnFromEdits('',['x y z']),[]);
});
