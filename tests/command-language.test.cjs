'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {parseIntent}=require('../src/core/intent.cjs');const {parseLocalPlan}=require('../src/core/plans.cjs');
const commands=[
  ['open calculator',{type:'app',target:'calculator'}],['open Spotify',{type:'app',target:'spotify'}],['άνοιξε το Σπότιφαϊ',{type:'app',target:'spotify'}],['open Spotify in the browser',{type:'website',target:'spotify'}],
  ['make me a timer of 35 minutes',{type:'timer',seconds:2100}],['remind me in five minutes to drink water',{type:'timer',seconds:300,label:'drink water'}],
  ['show my timers',{type:'timer-list'}],['cancel all timers',{type:'timer-cancel',all:true}],['read the file I attached',{type:'file'}],
  ['analyze my CSV',{type:'analyze'}],['make me a PDF report from this file',{type:'report'}],
  ['make me a note saying Call the designer',{type:'note',text:'Call the designer'}],['save this chat as Markdown',{type:'export'}],
  ['look up local speech recognition',{type:'search',query:'local speech recognition'}],['stop listening',{type:'mic-off'}]
];
const prefixes=['','Please, ','Could you please ','I want you to ',"I'd like you to ",'I would like to ','Can you kindly '];
test('shared natural request grammar covers the original 13 tools across 91 phrasings',()=>{
  for(const prefix of prefixes)for(const [phrase,expected] of commands){const text=prefix+phrase,actual=parseIntent(text);for(const [key,value] of Object.entries(expected))assert.deepEqual(actual[key],value,text+' / '+key);}
});
test('the exact 35-minute screenshot request reaches the timer executor contract',()=>{
  assert.deepEqual(parseIntent('I want you to make me a timer of 35 minutes.'),{type:'timer',seconds:2100});
  assert.deepEqual(parseIntent('Can I have a timer for thirty five minutes?'),{type:'timer',seconds:2100});
  assert.deepEqual(parseIntent('Would you mind opening the calculator?'),{type:'app',target:'calculator'});
});
test('Greek requests share the same tool pipeline and preserve note and search payloads',()=>{
  for(const [text,type] of [['Θέλω να μου ανοίξεις την αριθμομηχανή','app'],['Μπορείς να μου διαβάσεις το αρχείο','file'],['Θα ήθελα να μου φτιάξεις αναφορά PDF','report'],['Σε παρακαλώ ανάλυσε το αρχείο','analyze'],['Μπορείς να κλείσεις το μικρόφωνο','mic-off']])assert.equal(parseIntent(text).type,type,text);
  assert.deepEqual(parseIntent('Θέλω να μου γράψεις μια σημείωση: Μην ανοίξεις το αρχείο'),{type:'note',text:'Μην ανοίξεις το αρχείο'});
  assert.deepEqual(parseIntent('Could you look up do not open calculator'),{type:'search',query:'do not open calculator'});
});
test('negations, explanations, quotes and code requests do not become local side effects',()=>{
  for(const text of ['Do not open calculator',"Please don't open calculator",'I do not want you to set a timer for 35 minutes','Explain how to read a file','I want to know how to create a PDF report','I want you to make me a timer app for 35 minutes',"Translate: open calculator",'Μην ανοίξεις την αριθμομηχανή','Εξήγησε πώς να ανοίξω ένα αρχείο','"Open calculator" is an example'])assert.equal(parseIntent(text).type,'ai',text);
  assert.deepEqual(parseIntent('I want you to make me a note saying Open calculator and set a timer for 35 minutes'),{type:'note',text:'Open calculator and set a timer for 35 minutes'});
});
test('natural compound requests remain bounded and do not split literal note or reminder contents',()=>{
  assert.deepEqual(parseLocalPlan('I want you to open calculator and then make me a timer of 35 minutes'),[{type:'app',target:'calculator'},{type:'timer',seconds:2100}]);
  assert.equal(parseLocalPlan('Make me a note saying Open calculator and set a timer for 35 minutes'),null);
  assert.equal(parseLocalPlan('Remind me in five minutes to open calculator and visit Spotify'),null);
});

test('reminder timing stays separate from the requested activity',()=>{
  const {interpretRequest}=require('../src/core/request-routing.cjs');
  for(const [phrase,seconds,label] of [
    ['Remind me to walk for 10 minutes in half an hour',1800,'walk for 10 minutes'],
    ['Remind me in twenty-five minutes to call Alex and Sam',1500,'call Alex and Sam'],
    ['Remind me to stand up after an hour and five minutes',3900,'stand up'],
    ['Υπενθύμισέ μου να πάρω τη Μαρία σε πέντε λεπτά',300,'πάρω τη Μαρία']
  ])assert.deepEqual(interpretRequest(phrase),{type:'timer',seconds,label},phrase);
  for(const phrase of ['Remind me to walk for 10 minutes tomorrow','Remind me to call Alex in five minutes or tomorrow','Remind me in 25 hours to call Alex'])
    assert.equal(interpretRequest(phrase).type,'clarify',phrase);
});

test('Spotify transport requests select the native session action',()=>{
  const {interpretRequest}=require('../src/core/request-routing.cjs');
  for(const [phrase,action] of [
    ['Pause playback on Spotify','pause'],['Skip to the next song on Spotify','next'],
    ['On Spotify, play the previous track','previous'],['Resume my music in Spotify Desktop','play']
  ])assert.deepEqual(interpretRequest(phrase),{type:'spotify-media',action},phrase);
  assert.equal(interpretRequest('How do I pause playback on Spotify?').type,'ai');
});

test('a spoken restart retains the final command without discarding unrelated context',()=>{
  assert.deepEqual(parseIntent('setting, set a timer for five minutes.'),{type:'timer',seconds:300});
  assert.deepEqual(parseIntent('Opening, open Spotify'),{type:'app',target:'spotify'});
  for(const text of ['Not setting, set a timer for five minutes','Setting, open Spotify','Quote “setting, set a timer for five minutes”'])
    assert.equal(parseIntent(text).type,'ai');
});
