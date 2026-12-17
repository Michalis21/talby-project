'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {contextTerms,applyContext}=require('../src/core/dictation-context.cjs');
const {cleanDictation}=require('../src/core/dictation.cjs');
const screen=['Re: Project Zephyr launch - Message (HTML)','To','Alevizos Michael; Anna Petrou','Subject','Hi Anna, the GitHub repo for Zephyr is ready. JSON schema attached.','Send','Reply all','Mark','Peter','anna.petrou@example.com','https://github.com/zephyr'];

test('picks names and terms from the screen, not interface words or addresses',()=>{
  const terms=contextTerms(screen);
  for(const t of ['Anna','Zephyr','GitHub','JSON','Alevizos','Anna Petrou'])assert.ok(terms.includes(t),t);
  for(const t of ['Send','Subject','Reply','Message','To','anna.petrou@example.com','The'])assert.ok(!terms.includes(t),t);
  assert.ok(contextTerms(Array.from({length:500},(_,i)=>'Name'+i+'x Kappa')).length<=150);
  assert.deepEqual(contextTerms(null),[]);
});
test('types names with the on-screen spelling, and leaves everyday words alone',()=>{
  const terms=contextTerms(screen);
  assert.equal(applyContext('I pushed it to git hub and Alevisos will review.',terms),'I pushed it to GitHub and Alevizos will review.');
  assert.equal(applyContext('send the json file to anna petrou',terms),'send the JSON file to Anna Petrou');
  assert.equal(applyContext('I will mark it and tell Petra.',terms),'I will mark it and tell Petra.');
  assert.equal(applyContext('Peter said hi',terms),'Peter said hi');
  assert.equal(applyContext('Alevisos starts the sentence.',terms),'Alevisos starts the sentence.');
});
test('dictation cleanup uses the screen context after the person’s own dictionary',()=>{
  const terms=contextTerms(screen);
  const {text,changes}=cleanDictation('um so the zephyr build is on git hub',{context:terms});
  assert.equal(text,'So the zephyr build is on GitHub');assert.equal(changes.context,1);
  assert.equal(cleanDictation('iphone is ready',{context:['iPhone']}).text,'iPhone is ready');
});
