'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {whatsNew,NOTES}=require('../src/core/whats-new.cjs');
test('shows once after an update, never on a fresh install or the same version',()=>{
  assert.equal(whatsNew(null,'1.0.0'),null);assert.equal(whatsNew('1.0.0','1.0.0'),null);assert.equal(whatsNew('garbage','1.0.0'),null);
  const note=whatsNew('1.0.0-rc.47','1.0.0');
  assert.match(note,/^Talby updated to version 1\.0\.0\. New:\n• /);assert.equal(note.split('\n').length,1+NOTES['1.0.0'].length);
  assert.match(whatsNew('1.0.0','1.0.1'),/^Talby updated to version 1\.0\.1\. Say “What can you do\?”/);
});
test('notes are short, plain and name something to try',()=>{
  for(const [v,items] of Object.entries(NOTES)){assert.ok(items.length<=3,v);for(const i of items){assert.ok(i.length<=95,i);assert.match(i,/“.+”/,i);}}
});
