const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest:i}=require('../src/core/request-routing.cjs'),{liveChip}=require('../src/core/intent-chip.cjs');
test('a request taken back in the same breath does nothing',()=>{
  for(const t of ['Set a timer for ten minutes, never mind','Open Notepad, never mind.','Open Notepad, forget it','Open Notepad, actually don’t','Close Notepad, no, don’t','Close Notepad. No, don\'t!','Restart the computer. Wait, no.','Open Chrome and play some jazz, never mind','Turn the volume up, scratch that','Lock my computer, no wait, don\'t do that','Open Notepad no never mind','Remind me to call Anna at five, never mind, thanks']){
    assert.equal(i(t).type,'cancel',t);assert.equal(liveChip(t),null,t);}
});
test('words to write, send, search or play are kept, and ordinary requests still run',()=>{
  assert.equal(i('Type I am late, never mind').type,'keys');
  for(const t of ['Play Nirvana, Nevermind','Search for songs like never mind','Tell Anna I am late, never mind','No, don\'t','Why don\'t you open Notepad','Open Notepad','Write a note saying call Bob, never mind'])assert.notEqual(i(t).type,'cancel',t);
});
test('a corrected name keeps the verb: closing never turns into opening',()=>{
  const r=i('Close Chrome, no, Notepad');assert.deepEqual([r.type,r.op,r.app],['window','close','notepad']);
  const m=i('Minimize Chrome, no, Notepad');assert.deepEqual([m.type,m.op,m.app],['window','minimize','notepad']);
  assert.deepEqual(i('Close Chrome, no, open Notepad').type,'app');
});
test('a correction in the middle of a reminder keeps the rest of it',t=>{
  // Set at midday: before 4 a.m. “tomorrow at ten” rightly means today, and this is about the correction.
  t.mock.timers.enable({apis:['Date'],now:new Date(2026,11,2,12,0,0).getTime()});
  assert.match(i('Remind me to buy milk at five, no, at six').label,/^buy milk \(.*(?:06|18):00\)$/);
  assert.match(i('Remind me to call Anna, no, Maria, at five').label,/^call Maria \(.*(?:05|17):00\)$/);
  // Just after midnight “tomorrow” rightly means later today, and the label then leaves the word out.
  assert.match(i('Remind me tomorrow at nine, no, ten, to call the dentist').label,new Date().getHours()<6?/^call the dentist \((?:tomorrow )?10:00\)$/:/^call the dentist \(tomorrow 10:00\)$/);
  const p=i('Play Coldplay on Spotify, no, on YouTube');assert.equal(p.site,'youtube');assert.equal(p.query,'Coldplay');
  assert.match(i('Remind me to call Anna, no rush, at five').label,/Anna/);
});
