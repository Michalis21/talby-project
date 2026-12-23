'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {shortcutAnswer,KNOWN,JUST_SAY}=require('../src/core/shortcut-help.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');

test('a shortcut question is answered on this PC, with the words that do it',()=>{
  assert.equal(shortcutAnswer("what's the shortcut for paste",{mac:false}).result,'Press Ctrl+V. Or just say “Paste” and I’ll do it for you.');
  assert.match(shortcutAnswer('how do i reopen a closed tab',{mac:false}).result,/^Press Ctrl\+Shift\+T\./);
  assert.match(shortcutAnswer('which keys do i press to undo',{mac:true}).result,/^Press ⌘Z\./);
  assert.equal(interpretRequest('How do I take a screenshot?').type,'calculation');
});

test('every phrase it offers is one Talby really does, without AI',()=>{
  for(const [,, ,say] of KNOWN)assert.ok(!['ai','ai-local','blocked','clarify'].includes(interpretRequest(say).type),say);
});

test('other “how do I” questions still go where they did',()=>{
  for(const said of ['how do i set up a printer','how do i find a good restaurant','how do i copy a car key'])assert.equal(shortcutAnswer(said),null,said);
});

test('“paste here” pastes',()=>{
  for(const said of ['Paste here','Paste that in','Paste it in here'])assert.equal(interpretRequest(said).combo,'ctrl+v',said);
});

test('“how do I set an alarm” answers with the words that set one, and they work',()=>{
  for(const said of ['how do i set an alarm','how can i make a reminder','how do i take a note'])assert.match(shortcutAnswer(said).result,/^Just say “/,said);
  for(const [,say] of JUST_SAY)assert.ok(!['ai','ai-local','blocked','clarify','calculation'].includes(interpretRequest(say).type),say);
});
