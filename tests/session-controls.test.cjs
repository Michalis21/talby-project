'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {sessionControl}=require('../src/core/session-controls.cjs');
const {parseIntent}=require('../src/core/intent.cjs');

test('pausing and resuming Talby’s own work is recognised in everyday words',()=>{
  for(const text of ["Pause what you're doing.",'Pause what you’re doing','Hold on, pause the task','Pause the workflow','Pause here for a moment','Okay pause the plan for now','Σταμάτα προσωρινά αυτό που κάνεις'])assert.equal(sessionControl(text),'pause',text);
  for(const text of ['Continue where you left off','Resume the task','Carry on with the workflow','Pick up where you left off','Keep going with the plan','Συνέχισε από εκεί που έμεινες'])assert.equal(sessionControl(text),'resume',text);
  for(const text of ['Continue.','Resume','Keep going','Συνέχισε'])assert.equal(sessionControl(text),'resume-if-paused',text);
});

test('music and timers keep their own pause and continue',()=>{
  for(const text of ['Pause','Pause the music','Pause Spotify','Pause the timer','Continue the song','Resume playback','Pause the video'])assert.equal(sessionControl(text),null,text);
  assert.deepEqual(parseIntent('Pause the timer'),{type:'timer-control',op:'pause'});
  assert.equal(parseIntent('Pause').type,'media');
  // A bare "Continue." stays a media key in the parser; Talby resumes a workflow only when one is paused.
  assert.equal(parseIntent('Continue.').type,'media');
});

test('“let me type this” moves to the keyboard instead of focusing a window called “typing”',()=>{
  for(const text of ['Let me type this.','Let me type','I’ll type it','I would rather type','Type instead','Switch to typing','Switch to the keyboard','Use the keyboard instead','Θα το γράψω','Θέλω να το γράψω'])
    assert.deepEqual(parseIntent(text),{type:'help',topic:'typing'},text);
  for(const text of ['Type "hello" into browser item 2','Let me type a letter to Anna','Switch to Notepad'])assert.notDeepEqual(parseIntent(text),{type:'help',topic:'typing'},text);
});

test('“keep listening for my next instruction” opens the microphone for the next request',()=>{
  for(const text of ['Keep listening for my next instruction.','Keep listening','Keep the mic on','I have another question','One more thing','Listen for my next command','Συνέχισε να ακούς'])
    assert.deepEqual(parseIntent(text),{type:'listen'},text);
  assert.notDeepEqual(parseIntent('Keep listening to music'),{type:'listen'});
});
