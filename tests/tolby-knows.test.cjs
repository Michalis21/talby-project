'use strict';
const test=require('node:test'),assert=require('node:assert');
const k=require('../src/core/tolby-knows.cjs');
test('“Tolby, what do you know about me?” parses, only with the name',()=>{
  assert.equal(k.parseKnows('Tolby, what do you know about me?').topic,'tolby-knows');
  assert.equal(k.parseKnows('what do you know about me'),null);
});
test('the answer lists habits, mutes, brief parts, quiet time and screen memory, each with how to remove it',()=>{
  const t=k.describeKnows({settings:{tolbyHabits:{spotify:{'2026-12-10':9,'2026-12-11':9},notepad:{'2026-12-10':8}},tolbyMuted:['download'],tolbyBriefSkip:['email']},screenMoments:3,now:1});
  assert.match(t,/Spotify \(2 days\), Notepad \(1 day\)/);assert.match(t,/forget my habits/);assert.match(t,/1 kind of nudge/);assert.match(t,/left out of your brief: email/);assert.match(t,/Screen memory: 3 moments/);assert.match(t,/never reads inside/);
  assert.match(k.describeKnows({settings:{tolbyHabitsOff:true}}),/App habits: off/);
});
