'use strict';
// The catalogue's own example phrases must reach their local tool, not the AI.
const test=require('node:test'),assert=require('node:assert/strict');
const {parseIntent}=require('../src/core/intent.cjs');

test('“Switch to dictation mode” explains how to dictate instead of going to the AI',()=>{
  for(const text of ['Switch to dictation mode.','Switch to dictation','Go to dictation mode','Start dictation.','Αλλάξε σε λειτουργία υπαγόρευσης'])
    assert.deepEqual(parseIntent(text),{type:'help',topic:'dictation'},text);
  assert.equal(parseIntent('Switch to Notepad').type,'window');
});

test('“Forget my writing style” works from the main box',()=>{
  for(const text of ['Forget my writing style.','Clear my saved writing style','Reset my writing style'])
    assert.deepEqual(parseIntent(text),{type:'help',topic:'forget-style'},text);
  assert.equal(parseIntent('What is my writing style?').type,'ai');
});
