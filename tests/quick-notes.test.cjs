'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs');
const {parseIntent}=require('../src/core/intent.cjs');
const {runQuickNote,runNotes,readNotes,appendNote,validateNotesStep}=require('../src/core/quick-notes.cjs');
const {validateActionResult}=require('../src/core/action-registry.cjs');
const {makeTempDir,removeTempDir}=require('../scripts/safe-temp.cjs');

test('everyday note phrases save the words after them',()=>{
  const cases=[
    ['Note that I need to finish the physics assignment.','I need to finish the physics assignment.'],
    ['Make a note that I need milk','I need milk'],['Jot down buy eggs','buy eggs'],['Note: buy milk','buy milk'],
    ['Save note Call the designer tomorrow','Call the designer tomorrow'],['I want you to make me a note saying Call the designer','Call the designer'],
    ['Write down the train leaves at 9','the train leaves at 9']
  ];
  for(const [text,want] of cases)assert.deepEqual(parseIntent(text),{type:'note',text:want},text);
  assert.deepEqual(parseIntent('Show my notes'),{type:'notes',op:'list'});
  assert.deepEqual(parseIntent('Open my notes'),{type:'notes',op:'open'});
  assert.deepEqual(parseIntent('Δείξε μου τις σημειώσεις'),{type:'notes',op:'list'});
  assert.equal(parseIntent('Open Notepad').type,'app');
  assert.notEqual(parseIntent('Note that').type,'note');
  assert.throws(()=>validateNotesStep({type:'notes',op:'delete'}));
});

test('a quick note is one dated line, read back, with no file picker',async()=>{
  const dir=makeTempDir('notes');const file=path.join(dir,'docs','Talby notes.md');
  try{
    let r=await runQuickNote('Call Anna\nabout the trip',{file,now:new Date(2026,11,1,9,5)});
    assert.equal(r.message,'Noted: “Call Anna / about the trip”. It’s in Documents › Talby notes.md.');
    validateActionResult('note',r,{type:'note',text:'Call Anna\nabout the trip'});
    await runQuickNote('Buy milk',{file,now:new Date(2026,11,1,10,0)});
    const text=fs.readFileSync(file,'utf8');
    assert.ok(text.startsWith('# Talby notes\n'));assert.ok(text.endsWith('- 2026-12-01 09:05 · Call Anna / about the trip\n- 2026-12-01 10:00 · Buy milk\n'));
    // A file the person edited without a final newline still gets a clean new line.
    fs.writeFileSync(file,fs.readFileSync(file,'utf8')+'my own line');
    await appendNote(file,'Third',{now:new Date(2026,11,2,8,0)});
    assert.ok(fs.readFileSync(file,'utf8').endsWith('my own line\n- 2026-12-02 08:00 · Third\n'));
    await assert.rejects(runQuickNote('   ',{file}),/What would you like to note/);
    await assert.rejects(runQuickNote('x'.repeat(5000),{file}),/too long for a quick note/);
  }finally{removeTempDir(dir);}
});

test('show and open my notes read the real file and say so when there are none',async()=>{
  const dir=makeTempDir('notes');const file=path.join(dir,'Talby notes.md');
  try{
    let r=await runNotes({type:'notes',op:'list'},{file});
    assert.equal(r.message,'You have no notes yet. Say “Note that …” to start.');validateActionResult('notes',r,{type:'notes',op:'list'});
    r=await runNotes({type:'notes',op:'open'},{file,openPath:async()=>{throw new Error('not reached');}});
    assert.match(r.message,/no notes yet/);
    for(let i=1;i<=12;i++)await appendNote(file,'Note '+i,{now:new Date(2026,11,1,9,i)});
    r=await runNotes({type:'notes',op:'list'},{file});
    assert.match(r.message,/^Your 10 newest notes of 12:\n1\. Note 3 \(2026-12-01 09:03\)/);assert.match(r.message,/10\. Note 12 /);
    validateActionResult('notes',r,{type:'notes',op:'list'});
    let opened=null;r=await runNotes({type:'notes',op:'open'},{file,openPath:async f=>{opened=f;return '';}});
    assert.equal(opened,file);assert.equal(r.message,'Opened Talby notes.md.');validateActionResult('notes',r,{type:'notes',op:'open'});
    await assert.rejects(runNotes({type:'notes',op:'open'},{file,openPath:async()=>'No app'}),/could not open your notes: No app/);
    assert.equal((await readNotes(file,{limit:3})).notes.length,3);
  }finally{removeTempDir(dir);}
});
