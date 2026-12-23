'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const st=require('../src/core/self-test.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const interpret=t=>interpretRequest(t,{messages:[]});

test('asking Talby to test itself is understood',()=>{
  for(const said of ['Test yourself','test your actions.','Run a self-test','Check all your actions'])assert.deepEqual([interpret(said).type,interpret(said).topic],['help','self-test'],said);
  assert.notEqual(interpret('Test yourself on French verbs').topic,'self-test');
});
test('every check is still understood as something that only looks',async()=>{
  const ran=[],rows=await st.run({interpret,execute:async i=>ran.push(i)});
  assert.deepEqual(rows.filter(r=>!r.ok),[]);assert.equal(rows.length,st.CASES.length);
  for(const i of ran)assert.ok(['system','app-search','timer-list','task','stopwatch','now-playing','folder-connections'].includes(i.type),i.type);
});
test('a request that changes meaning is never run, and the report holds no findings',async()=>{
  let ran=0;const rows=await st.run({interpret:t=>t.startsWith('Show my timers')?{type:'timer-cancel'}:interpret(t),execute:async i=>{ran++;if(i.type==='now-playing')throw new Error('Media controls are unavailable.\nSecret song');return {message:'private words'};},limit:50});
  const text=st.report(rows);
  assert.match(text,/^10 of 12 checks worked/);assert.match(text,/Timers: not understood/);assert.match(text,/Seeing what’s playing: Media controls are unavailable\./);assert.doesNotMatch(text,/private words|Secret song/);assert.equal(ran,7);
});
test('a check that never answers is given up on',async()=>{
  const rows=await st.run({interpret,execute:()=>new Promise(()=>{}),limit:5});
  assert.ok(rows.some(r=>r.why==='no answer in time'));
});
