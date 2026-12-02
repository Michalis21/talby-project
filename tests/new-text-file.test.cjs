'use strict';
const {makeTempDir,removeTempDir}=require('../scripts/safe-temp.cjs');
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path');
const {FolderAccess}=require('../src/core/folder-access.cjs');
const {FileOperations}=require('../src/core/file-operations.cjs');
const {parseIntent}=require('../src/core/intent.cjs');
const {actionReview}=require('../src/core/action-registry.cjs');

async function fixture(t,mode='create'){
  const temp=makeTempDir('newfile');t.after(()=>removeTempDir(temp));
  const data=new Map(),access=new FolderAccess({load:async id=>structuredClone(data.get(id)||null),save:async(id,v)=>data.set(id,structuredClone(v))});
  const root=path.join(temp,'Work');await fs.mkdir(root);await access.connect('local',{root,name:'Work',mode});
  const trashed=[];const ops=new FileOperations({access,trash:async file=>{trashed.push(file);await fs.rm(file);},reveal:async()=>{}});
  return {root:await fs.realpath(root),trashed,run:a=>ops.run('local',a)};
}

test('“Create a text file called …” and “a note called …” make a named file, not a quick note',()=>{
  const cases=[
    ['Create a text file called meeting notes.',{type:'files',op:'newfile',name:'meeting notes'}],
    ['Create a note called meeting notes',{type:'files',op:'newfile',name:'meeting notes'}],
    ['Make a new document named Plan in Work',{type:'files',op:'newfile',name:'Plan',folder:'Work'}],
    ['Create a markdown file called Ideas that says ship on Friday',{type:'files',op:'newfile',name:'Ideas.md',text:'ship on Friday'}],
    ['Create a file called todo.txt with: milk, eggs',{type:'files',op:'newfile',name:'todo.txt',text:'milk, eggs'}],
  ];
  for(const [text,want] of cases)assert.deepEqual(parseIntent(text),want,text);
  // Quick notes are unchanged.
  assert.deepEqual(parseIntent('Make a note that the train leaves at 9'),{type:'note',text:'the train leaves at 9'});
  assert.deepEqual(parseIntent('Take a note: call mom'),{type:'note',text:'call mom'});
  // Folders still mean folders.
  assert.equal(parseIntent('Create a folder called Drafts').op,'mkdir');
});

test('the new file is created exclusively, read back, never replaces, and undo removes it',async t=>{
  const f=await fixture(t);
  const made=await f.run({type:'files',op:'newfile',name:'meeting notes',text:'Agenda\nBudget'});
  assert.match(made.message,/Created “meeting notes\.txt” in Work with your text/);
  assert.equal(await fs.readFile(path.join(f.root,'meeting notes.txt'),'utf8'),'Agenda\r\nBudget\r\n');
  const again=await f.run({type:'files',op:'newfile',name:'meeting notes'});
  assert.match(again.message,/“meeting notes \(2\)\.txt”.*because “meeting notes\.txt” was taken/);
  assert.equal(await fs.readFile(path.join(f.root,'meeting notes (2).txt'),'utf8'),'');
  assert.equal(await fs.readFile(path.join(f.root,'meeting notes.txt'),'utf8'),'Agenda\r\nBudget\r\n');
  await f.run({type:'files',op:'undo'});
  assert.deepEqual(f.trashed.map(x=>path.basename(x)),['meeting notes (2).txt']);
  await assert.rejects(f.run({type:'files',op:'newfile',name:'Budget.xlsx'}),/plain text files/);
  await assert.rejects(f.run({type:'files',op:'newfile',name:'a/b'}),/plain name/);
  assert.match(actionReview({type:'files',op:'newfile',name:'Plan',text:'x'}).data,/Create the new text file “Plan” with the text below/);
});

test('a read-only folder is refused before anything is written',async t=>{
  const f=await fixture(t,'read');
  await assert.rejects(f.run({type:'files',op:'newfile',name:'x'}),/read only|Read & create/);
  assert.deepEqual(await fs.readdir(f.root),[]);
});

test('“and” inside the spoken file text stays in the file, not a second step',()=>{
  const {interpretRequest}=require('../src/core/request-routing.cjs');
  assert.deepEqual(interpretRequest('Create a note called groceries in Work that says milk and eggs'),{type:'files',op:'newfile',name:'groceries',folder:'Work',text:'milk and eggs'});
  // Without file text, a real second action still becomes a plan.
  assert.equal(interpretRequest('Create a text file called plan in Work and open Notepad').type,'plan');
});
