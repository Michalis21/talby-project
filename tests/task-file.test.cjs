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
