'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');

// The words to be typed reach the window whole: polite words are only stripped when they stand alone.
for(const words of ['Talby typed this my39apls','see you at the amplz'])
  test('open and type keeps “'+words+'”',()=>{
    const plan=interpretRequest('Open Notepad and type '+words);
    assert.equal(plan.steps?.at(-1)?.text,words);
  });
test('a polite ending still comes off a command',()=>{
  assert.equal(interpretRequest('open notepad please').target,'notepad');
});
