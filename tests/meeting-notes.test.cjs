'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {deliverablePrompt,validateDeliverable}=require('../src/core/deliverables.cjs');

const transcript='Anna: the beta ships on Friday. Ben will fix the login bug by Thursday. We decided to drop the dark theme.';

test('meeting notes from what was copied are written from that text only, as summary, decisions and action items',()=>{
  const intent=interpretRequest('Create meeting notes from what I copied as a Word document.',{readClipboard:()=>transcript});
  assert.deepEqual(intent,{type:'deliverable',format:'docx',topic:'meeting notes',source:transcript});
  const ask=deliverablePrompt(intent);
  assert.equal(ask.type,'ai');assert.deepEqual(ask.deliver,{format:'docx',topic:'meeting notes'},'the copied text is not kept with the file request');
  assert.ok(ask.text.includes(transcript));assert.match(ask.text,/Do not invent/);assert.match(ask.text,/## Decisions[\s\S]*## Action items/);
  assert.ok(ask.text.indexOf('Reply with the document only')<ask.text.indexOf(transcript),'the instructions come before the copied text');
  assert.equal(interpretRequest('Create a document for this meeting from what I copied.',{readClipboard:()=>transcript}).topic,'this meeting');
});

test('nothing copied, or too much, is a plain question back, and no file is started',()=>{
  assert.match(interpretRequest('Create meeting notes from what I copied as a Word document.',{readClipboard:()=>'  '}).message,/Nothing is copied/);
  assert.match(interpretRequest('Create meeting notes from what I copied as a Word document.',{readClipboard:()=>'x'.repeat(12001)}).message,/12,000/);
  assert.throws(()=>validateDeliverable({type:'deliverable',format:'docx',topic:'notes',source:'x'.repeat(12001)}),/12,000/);
});

test('a meeting document without copied text uses the conversation, with the same meeting shape; other files are unchanged',()=>{
  const meeting=deliverablePrompt(interpretRequest('Create a document for this meeting.'));
  assert.match(meeting.text,/conversation so far/);assert.match(meeting.text,/## Action items/);assert.doesNotMatch(meeting.text,/"""/);
  assert.doesNotMatch(deliverablePrompt(interpretRequest('Make a PDF about remote work')).text,/Decisions|"""/);
});
