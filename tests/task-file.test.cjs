'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const file=require('../src/core/task-file.cjs'),moves=require('../src/core/learned-moves.cjs');
const entry={key:'turn on line wrapping|notes',alias:'tidy lines',expect:'Lines are wrapped',moves:[{do:'click',name:'View',kind:'MenuItem'},{do:'click',name:'Wrap lines',kind:'MenuItem'}]};
test('a sent task arrives with its name and runs by it',()=>{
  const packed=file.pack(entry);assert.equal(packed.file,'tidy-lines.talbytask');
  const got=file.unpack(packed.text),list=moves.cleanMoves([got.entry]);
  assert.equal(moves.named(list,'do my tidy lines').app,'notes');
  assert.ok(moves.recall(list,'turn on line wrapping','notes'));
  assert.equal(file.steps(got.recipe.moves),'1. Click “View”\n2. Click “Wrap lines”');
});
test('nothing personal is sent, and a tampered or risky file is refused',()=>{
  assert.equal(file.pack({...entry,key:'email my boss|notes'}),null);
  const text=file.pack(entry).text;
  for(const bad of [text.replace('Wrap lines"','Delete all"'),text.replace('"talbytask": 1','"talbytask": 2'),'{}','x'.repeat(file.MAX_BYTES+1)])assert.equal(file.unpack(bad),null);
});
test('learned tasks chain only when every part is a task name',()=>{
  const list=[entry,{...entry,key:'start again|notes',alias:'clean slate'}];
  assert.deepEqual(moves.chain(list,'Do my tidy lines, then clean slate.').map(t=>t.alias),['tidy lines','clean slate']);
  assert.equal(moves.chain(list,'tidy lines then make coffee'),null);
  assert.equal(moves.chain(list,'tidy lines'),null);
});
test('fixing a step changes only that step, and never to something risky',()=>{
  const list=moves.mend([{...entry,misses:2}],entry.key,1,{do:'click',name:'Word wrap',kind:'MenuItem'});
  assert.deepEqual(list[0].moves.map(m=>m.name),['View','Word wrap']);assert.equal(list[0].misses,undefined);
  assert.equal(moves.mend([entry],entry.key,1,{do:'click',name:'Delete all',kind:'Button'}),null);
  assert.equal(moves.mend([entry],entry.key,5,{do:'click',name:'Word wrap',kind:'MenuItem'}),null);
});
