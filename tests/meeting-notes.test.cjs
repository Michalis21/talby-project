'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {MeetingSession,parseMeetingCommand,notesIntent,transcriptText,CONSENT,MAX_CHARS}=require('../src/core/meeting-notes.cjs');
const {parseIntent}=require('../src/core/intent.cjs');

test('meeting notes commands, and everyday note requests stay as they were',()=>{
  for(const s of ['Start meeting notes','Take meeting notes','Take notes for this meeting','Transcribe this call','Hey Talby, start taking meeting notes'])assert.deepEqual(parseIntent(s),{type:'meeting',op:'start'},s);
  for(const s of ['Stop meeting notes','Stop taking notes','The meeting is over','End the minutes'])assert.deepEqual(parseIntent(s),{type:'meeting',op:'stop'},s);
  assert.deepEqual(parseIntent('Are you still taking notes?'),{type:'meeting',op:'status'});
  for(const s of ['take notes','Show my notes','Make a note saying call Anna','Summarize my meeting notes.docx'])assert.notEqual(parseMeetingCommand(s)?.type,'meeting',s);
});
test('a session keeps stretches of speech with times, marks unclear parts and stops when full',()=>{
  let now=0;const m=new MeetingSession({now:()=>now});
  m.start();assert.throws(()=>m.start());
  now=5000;assert.equal(m.add('We ship on Friday.'),true);
  now=65000;m.add('Anna will draft the release notes.',{unsure:true});m.add('   ');
  const r=m.stop();assert.equal(m.active,false);
  assert.equal(r.segments.length,2);assert.equal(r.unsure,1);
  assert.equal(transcriptText(r.segments),'[0:05] We ship on Friday.\n[1:05] Anna will draft the release notes. (unclear)');
  const big=new MeetingSession();big.start();assert.equal(big.add('x'.repeat(MAX_CHARS+1)),false);
});
test('notes are written by the person’s AI, as a Word document, from the transcript only',()=>{
  const intent=notesIntent({segments:[{at:0,text:'We ship on Friday.'}],startedAt:Date.UTC(2026,11,8,9),ms:120000,unsure:0});
  assert.equal(intent.type,'ai');assert.equal(intent.deliver.format,'docx');
  assert.match(intent.text,/Action items/);assert.match(intent.text,/don't invent them/);assert.match(intent.text,/\[0:00\] We ship on Friday\./);
  assert.match(intent.note,/2 minutes.*No audio was saved/);
  assert.match(CONSENT,/tell everyone/);assert.match(CONSENT,/saves no audio/);
});
test('meeting notes stay off until the owner approves the consent wording',()=>{
  const src=require('node:fs').readFileSync(require('node:path').join(__dirname,'../src/main.cjs'),'utf8');
  assert.match(src,/const MEETING_NOTES_RELEASED=process\.env\.TALBY_MEETING_NOTES==='1'/);
  assert.match(require('node:fs').readFileSync(require('node:path').join(__dirname,'../docs/release/OWNER_GUARDIAN_ACTIONS.md'),'utf8'),/B-10\. Approve the meeting-notes consent notice/);
});
