'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const moves=require('../src/core/learned-moves.cjs'),commands=require('../src/ui/commands-view.js');
test('learned tasks are offered in the Commands sheet, newest first, first on the start view (CAT-A440)',()=>{
  const step={do:'click',kind:'button',name:'Word wrap'};
  const list=[{key:'turn on word wrap|notepad',expect:'Word wrap',at:1,moves:[step]},{key:'tidy my desk|notepad',alias:'morning setup',expect:'Word wrap',at:2,moves:[step]}];
  assert.equal(moves.cleanMoves(list).length,2);
  const rows=moves.rows(list);
  assert.deepEqual(rows.map(r=>r.example),['Morning setup','Turn on word wrap']);
  assert.match(rows[1].permission,/in Notepad.*no AI/);
  const sorted=commands.sort([...rows,{id:'timer',title:'Timer',example:'Set a timer'}]);
  assert.deepEqual(commands.pick(sorted,'start').map(r=>r.example),['Morning setup','Turn on word wrap','Set a timer']);
  assert.equal(commands.pick(sorted,'learned').length,2);
  assert.deepEqual(moves.rows(undefined),[]);
});
