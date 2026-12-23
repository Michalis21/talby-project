'use strict';
// Whisper writes the breath after "note to self" as a comma or a full stop: the note must still be saved, not sent to an AI.
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');

for(const said of ['Note to self, buy milk.','Note to self. Buy milk.','Write a note, buy milk.','Take a note. Buy milk.','Make a note, saying buy milk.','Write down, buy milk.','Jot down, buy milk.','Save a note that says, buy milk.'])
  test(`“${said}” saves the note`,()=>{
    const intent=interpretRequest(said,{now:Date.now()});
    assert.equal(intent.type,'note');
    assert.equal(intent.text.toLowerCase().replace(/\.$/,''),'buy milk');
  });
test('a note with no words still asks for them',()=>{
  for(const said of ['Take a note.','Write a note,'])assert.equal(interpretRequest(said,{now:Date.now()}).type,'clarify',said);
});
