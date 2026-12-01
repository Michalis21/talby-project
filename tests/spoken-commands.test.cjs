'use strict';
// Commands as they arrive from speech recognition: fillers, the name, split brand names, Greek ";".
const test=require('node:test');
const assert=require('node:assert/strict');
const {interpretRequest:route}=require('../src/core/request-routing.cjs');

test('Greek questions ending in ";" are understood like the same words without it',()=>{
  assert.match(route('Τι ώρα είναι;').result,/^Η ώρα είναι /);
  assert.equal(route('Κλείδωσε την οθόνη;').type,route('Κλείδωσε την οθόνη').type);
});

test('the name, fillers and politeness around a command are dropped',()=>{
  assert.deepEqual(route('Talby open notepad'),route('open notepad'));
  assert.match(route('Talby, what time is it?').result,/^It's /);
  assert.equal(route('Talby is great').type,'ai');
  assert.deepEqual(route('Uh, can you like open Chrome?'),{type:'app',target:'chrome'});
  assert.equal(route('I like open source').type,'ai');
  assert.deepEqual(route('Volume up, please.'),{type:'system',control:'volume-up'});
  assert.deepEqual(route('Screenshot, please.'),{type:'screenshot',target:'screen'});
  assert.equal(route('Okay, what is 12 times 7?').result,'84');
});

test('split brand names from the recognizer are joined',()=>{
  assert.equal(route('Open you tube').type,'website');
  assert.equal(route('Open g mail').target,'gmail');
  assert.equal(route('Go to you tube dot com').host,'youtube.com');
  assert.deepEqual(route('search you tube for lofi'),{type:'search',query:'lofi',site:'youtube'});
});

test('Greek "a bit", a bare "Time?", and the duration said first',()=>{
  assert.deepEqual(route('Δυνάμωσε λίγο.'),{type:'system',control:'volume-up',step:5});
  assert.deepEqual(route('Χαμήλωσε λίγο την ένταση.'),{type:'system',control:'volume-down',step:5});
  assert.match(route('Time?').result,/^It's /);
  assert.deepEqual(route('In ten minutes remind me to call mom'),{type:'timer',seconds:600,label:'call mom'});
});

test('Greek everyday commands that used to fall through',()=>{
  assert.equal(route('μπες στο youtube').type,'website');
  assert.equal(route('πήγαινε στο google.com').type,'address');
  assert.equal(route('πήγαινε στο chrome').type,'window');
  assert.deepEqual(route('πόσος χρόνος έμεινε'),{type:'timer-list'});
  assert.deepEqual(route('ανέβασε τη φωτεινότητα'),{type:'system',control:'brightness-up'});
  assert.deepEqual(route('σκοτείνιασε την οθόνη'),{type:'system',control:'brightness-down'});
  assert.equal(route('πόσους βαθμούς έχει έξω').type,'weather');
  assert.match(route('τι ημερομηνία έχουμε').result,/^Σήμερα είναι /);
  assert.deepEqual(route('βάλε το λάπτοπ σε αναστολή'),{type:'power',op:'sleep'});
});

test('spoken app names: split letters, "ms" prefix, generic file manager',()=>{
  const o=require('../src/core/open-anything.cjs');
  const entries=[{name:'Notepad'},{name:'Paint'},{name:'Visual Studio Code'},{name:'Spotify'},{name:'File Explorer'},{name:'Word'}];
  for(const [q,want] of [['note pad','Notepad'],['ms paint','Paint'],['v s code','Visual Studio Code'],['spotify music','Spotify'],['ms word','Word'],['file manager','File Explorer']])
    assert.equal(o.chooseApp(entries,q).match?.name,want,q);
  assert.deepEqual(route('open the file manager'),{type:'app',target:'explorer'});
  assert.deepEqual(route('open my files'),{type:'app',target:'explorer'});
});
