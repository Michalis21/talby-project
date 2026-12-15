'use strict';
const {makeTempDir,removeTempDir}=require('../scripts/safe-temp.cjs');
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {FolderAccess}=require('../src/core/folder-access.cjs'),{parseIntent}=require('../src/core/intent.cjs'),{parseLocalPlan}=require('../src/core/plans.cjs'),{TaskRuntime}=require('../src/core/runtime.cjs');
async function fixture(t){
  const temp=makeTempDir('folder-tests'),root=path.join(temp,'project'),outside=path.join(temp,'outside');await fs.mkdir(root);await fs.mkdir(outside);
  t.after(async()=>{assert.equal(require('node:fs').realpathSync(path.dirname(temp)),require('node:fs').realpathSync(os.tmpdir()));assert.ok(path.basename(temp).startsWith('talby-folder-tests-'));removeTempDir(temp);});
  const data=new Map(),load=async id=>structuredClone(data.get(id)||null),save=async(id,value)=>data.set(id,structuredClone(value));
  return {temp,root,outside,data,load,save,broker:new FolderAccess({load,save})};
}
test('connected folders perform real bounded reads and exclusive creates with durable scoped grants',async t=>{
  const f=await fixture(t),grant=await f.broker.connect('local',{root:f.root,name:'Έργο'});await fs.writeFile(path.join(f.root,'στοιχεία.csv'),'Item,Value\nOne,12');
  assert.equal((await f.broker.list('local',grant.id)).entries[0].name,'στοιχεία.csv');assert.equal((await f.broker.read('local','Έργο','στοιχεία.csv')).text,'Item,Value\nOne,12');
  await assert.rejects(f.broker.create('local',grant.id,'note.txt','hello'),/reading only/);await assert.rejects(fs.stat(path.join(f.root,'note.txt')),/ENOENT/);
  await f.broker.change('local',{id:grant.id,mode:'create'});const result=await f.broker.create('local',grant.id,'note.txt','Μην ανοίξεις το GitHub.');assert.equal(result.created,true);assert.equal(await fs.readFile(path.join(f.root,'note.txt'),'utf8'),'Μην ανοίξεις το GitHub.');
  await assert.rejects(f.broker.create('local',grant.id,'note.txt','replace'),/already exists/);assert.equal(await fs.readFile(path.join(f.root,'note.txt'),'utf8'),'Μην ανοίξεις το GitHub.');
  const restored=new FolderAccess(f);assert.equal((await restored.view('local')).folders[0].mode,'create');assert.equal((await restored.view('account:other')).folders.length,0);await assert.rejects(restored.read('account:other',grant.id,'note.txt'),/Connect that folder/);
  await restored.revoke('local',grant.id);await assert.rejects(restored.read('local',grant.id,'note.txt'),/Connect that folder/);assert.equal((await new FolderAccess(f).view('local')).folders.length,0);
});
test('relative traversal, Windows streams, reserved names and links cannot expand folder access',async t=>{
  const f=await fixture(t),grant=await f.broker.connect('local',{root:f.root,name:'Work',mode:'create'});await fs.writeFile(path.join(f.outside,'secret.txt'),'outside');
  for(const relative of ['../outside/secret.txt','..\\outside\\secret.txt','C:\\Windows\\secret.txt','/etc/passwd','file.txt:stream','CON.txt','CON .txt','COM¹.txt','LPT².csv','CONIN$.txt','sub/../secret.txt','note.txt.','note.txt ','sub//file.txt'])await assert.rejects(f.broker.read('local',grant.id,relative),relative);
  await fs.symlink(f.outside,path.join(f.root,'escape'),process.platform==='win32'?'junction':'dir');await assert.rejects(f.broker.read('local',grant.id,'escape/secret.txt'),/Linked/);await assert.rejects(f.broker.create('local',grant.id,'escape/new.txt','no'),/Linked/);await assert.rejects(fs.stat(path.join(f.outside,'new.txt')),/ENOENT/);
  await fs.link(path.join(f.outside,'secret.txt'),path.join(f.root,'hard.txt'));await assert.rejects(f.broker.read('local',grant.id,'hard.txt'),/hard links/);
});
test('a replacement root, oversized data and binary/invalid text are rejected rather than guessed',async t=>{
  const f=await fixture(t),grant=await f.broker.connect('local',{root:f.root,name:'Work'});
  await fs.writeFile(path.join(f.root,'large.txt'),Buffer.alloc(256001));await assert.rejects(f.broker.read('local',grant.id,'large.txt'),/256 KB/);
  await fs.writeFile(path.join(f.root,'binary.txt'),Buffer.from([0x61,0,0x62]));await assert.rejects(f.broker.read('local',grant.id,'binary.txt'),/binary/);
  await fs.writeFile(path.join(f.root,'bad.txt'),Buffer.from([0xff]));await assert.rejects(f.broker.read('local',grant.id,'bad.txt'));
  await fs.rename(f.root,path.join(f.temp,'previous'));await fs.mkdir(f.root);await assert.rejects(f.broker.list('local',grant.id),/changed or is unavailable/);
});
test('permission changes serialize, failed saves retain the previous grant, and revoked requests cannot run',async t=>{
  const f=await fixture(t),grant=await f.broker.connect('local',{root:f.root,name:'Work'});await fs.writeFile(path.join(f.root,'one.txt'),'one');
  f.broker.save=async()=>{throw new Error('encrypted save unavailable');};await assert.rejects(f.broker.change('local',{id:grant.id,mode:'create'}),/encrypted save/);assert.equal((await f.broker.view('local')).folders[0].mode,'read');
  f.broker.save=f.save;const revoked=f.broker.revoke('local',grant.id),next=f.broker.read('local',grant.id,'one.txt');await revoked;await assert.rejects(next,/Connect that folder/);
  await assert.rejects(f.broker.view(null),/verified profile/);await assert.rejects(f.broker.connect('local',{root:path.parse(f.root).root,name:'Drive'}),/specific working folder/);
});
test('cancel before creation has no side effect; a verified committed file is not reported as undone',async t=>{
  const f=await fixture(t),grant=await f.broker.connect('local',{root:f.root,name:'Work',mode:'create'}),cancel=new AbortController();cancel.abort();await assert.rejects(f.broker.create('local',grant.id,'cancelled.txt','none',cancel.signal));await assert.rejects(fs.stat(path.join(f.root,'cancelled.txt')),/ENOENT/);
  const runtime=new TaskRuntime(),result=await runtime.run(async signal=>{await f.broker.create('local',grant.id,'finished.txt','saved',signal);runtime.cancel();return {message:'Created finished.txt.',committed:true};});assert.equal(result.cancelledAfterCommit,true);assert.equal(runtime.state,'success');assert.match(runtime.message,/saved before cancellation/);assert.equal(await fs.readFile(path.join(f.root,'finished.txt'),'utf8'),'saved');
});
test('folder commands preserve exact filenames, aliases, literal note bodies and shared request prefixes',()=>{
  const cases=[['Show connected folders',{type:'folder-connections'}],['List files in "Έργο"',{type:'folder-list',folder:'Έργο'}],['Read "Σύνολο.csv" from "Έργο"',{type:'folder-read',relative:'Σύνολο.csv',folder:'Έργο'}],['Save note "Do not open calculator and delete files" as "note.txt" in "Έργο"',{type:'folder-create',text:'Do not open calculator and delete files',relative:'note.txt',folder:'Έργο'}]];
  for(const prefix of ['','Please ','Could you please ','I want you to ',"I'd like you to ",'I would like to ','Can you kindly '])for(const [text,expected] of cases)assert.deepEqual(parseIntent(prefix+text),expected);
  assert.deepEqual(parseIntent('Διάβασε "Σύνολο.csv" από τον φάκελο "Έργο"'),cases[2][1]);assert.deepEqual(parseIntent('Δείξε μου τα αρχεία στον φάκελο "Έργο"'),cases[1][1]);assert.equal(parseIntent('Αποθήκευσε σημείωση "Καλημέρα" ως "note.txt" στον φάκελο "Έργο"').text,'Καλημέρα');
  assert.equal(parseLocalPlan(cases[3][0]),null);assert.equal(parseIntent('Do not read "secret.txt" from "Έργο"').type,'ai');assert.equal(parseIntent('Explain how to list files in "Έργο"').type,'ai');
  assert.equal(parseIntent('Open calculator from the taskbar').type,'clarify');assert.equal(parseIntent('Άνοιξε Gmail από Chrome').type,'clarify');
});
