'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {UndoJournal,parseUndoCommand,validateUndoStep,snapshot,changedFields,labelFrom,MAX_AGE_MS}=require('../src/core/undo-journal.cjs');
const {parseIntent}=require('../src/core/intent.cjs');

test('"undo that" and its everyday forms are one universal undo',()=>{
  for(const s of ['Undo that','undo','Undo.','Undo the last thing','Undo what you just did','take that back','Put it back the way it was','Never mind, undo that','Talby, undo that','Αναίρεσε το','Αναίρεσε'])assert.deepEqual(parseIntent(s),{type:'undo'},s);
  // Specific undos and cancelling keep their own meaning.
  assert.equal(parseIntent('Undo the clipboard change').type,'clipboard');
  assert.equal(parseIntent('Undo the last file change').type,'files');
  assert.equal(parseIntent('Cancel that').type,'cancel');
  assert.equal(parseIntent('Undo the shutdown').type,'power');
  for(const s of ['How do I undo a git commit?','undo send in Gmail','Can you undo emails?'])assert.equal(parseUndoCommand(s),null,s);
  assert.throws(()=>validateUndoStep({type:'undo',extra:1}));
  assert.equal(validateUndoStep({type:'keys'}),null);
});
test('the journal gives back the most recent change, only for 30 minutes',()=>{
  let now=1000;const j=new UndoJournal({now:()=>now});
  j.record({label:'first',run:async()=>'a'});j.record({label:'second',run:async()=>'b'});
  assert.equal(j.take().label,'second');assert.equal(j.take().label,'first');assert.equal(j.take(),null);
  j.record({label:'old'});now+=MAX_AGE_MS+1;assert.equal(j.take(),null);
  for(let i=0;i<15;i++)j.record({label:'x'+i});assert.equal(j.entries.length,10);
});
test('saved fields are compared so a change made since is never overwritten',()=>{
  const db={tasks:[{title:'a'}],settings:{x:1}};
  const before=snapshot(db,['tasks','settings']);db.tasks=[{title:'a'},{title:'b'}];
  const changed=changedFields(before,db,['tasks','settings']);
  assert.deepEqual(Object.keys(changed),['tasks']);assert.deepEqual(changed.tasks.before,[{title:'a'}]);
  assert.equal(changedFields(snapshot(db,['tasks']),db,['tasks']),null);
});
test('labels come from the action’s own first sentence',()=>{
  assert.equal(labelFrom('Added to your tasks: “Buy milk”. 3 open tasks.'),'Added to your tasks: “Buy milk”.');
  assert.equal(labelFrom('Volume is at 40%.'),'Volume is at 40%.');
  assert.equal(labelFrom('',''),'the last change');
  assert.ok(labelFrom('x'.repeat(200)).length<=90);
});
test('system changes carry how to put them back',async()=>{
  const {runSystemAction}=require('../src/core/system-controls.cjs');
  const host={call:async p=>p.action==='volume'?{volume:{level:40},before:{level:70}}:{brightness:30,before:30}};
  assert.deepEqual((await runSystemAction({type:'system',control:'volume-set',level:40},{host})).undo,{type:'system',control:'volume-set',level:70});
  assert.equal((await runSystemAction({type:'system',control:'brightness-set',level:30},{host})).undo,undefined);
});
test('the speed badge shows measured time only',()=>{
  const src=require('node:fs').readFileSync(require('node:path').join(__dirname,'../src/ui/app.js'),'utf8');
  const seconds=new Function(src.match(/const seconds=(ms=>[^;]+);/)[0]+'return seconds;')();
  const speedLabel=new Function('seconds',src.match(/function speedLabel\(message,provenance=''\)\{[\s\S]*?\n\}/)[0]+'return speedLabel;')(seconds);
  assert.equal(speedLabel({doneMs:412}),'Done in 0.4 s');
  assert.equal(speedLabel({doneMs:30}),'Done in 0.1 s');
  assert.equal(speedLabel({doneMs:2300},'Answered on this PC'),'Answered on this PC in 2.3 s');
  assert.equal(speedLabel({doneMs:2300,firstWordMs:640},'Answered on this PC'),'Answered on this PC · first words in 0.6 s');
  assert.equal(speedLabel({doneMs:2300},'Answered on this PC without cloud AI. Double-check important details.'),'Answered on this PC without cloud AI. Double-check important details. Took 2.3 s.');
  assert.equal(speedLabel({doneMs:14500}),'Done in 15 s');
  assert.equal(speedLabel({}),'');assert.equal(speedLabel({doneMs:90000},'Answered on this PC'),'Answered on this PC');
});
