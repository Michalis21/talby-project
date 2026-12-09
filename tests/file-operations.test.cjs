'use strict';
const {makeTempDir,removeTempDir}=require('../scripts/safe-temp.cjs');
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),fss=require('node:fs'),os=require('node:os'),path=require('node:path');
const {FolderAccess}=require('../src/core/folder-access.cjs');
const {FileOperations,parseFileCommand,validateFileStep}=require('../src/core/file-operations.cjs');
const {writeZip,readZip,entryData,crc32,safeName}=require('../src/core/zip.cjs');
const {parseIntent,validatePlanStep}=require('../src/core/intent.cjs');
const {validateActionResult,actionReview}=require('../src/core/action-registry.cjs');

// Real folders on disk, a real FolderAccess, and a Recycle Bin that is just another folder.
async function fixture(t,modes={Work:'organize'}){
  const temp=makeTempDir('files');t.after(()=>removeTempDir(temp));
  const data=new Map(),access=new FolderAccess({load:async id=>structuredClone(data.get(id)||null),save:async(id,v)=>data.set(id,structuredClone(v))});
  const roots={};
  for(const [name,mode] of Object.entries(modes)){const root=path.join(temp,name);await fs.mkdir(root);roots[name]=await fs.realpath(root);await access.connect('local',{root,name,mode});}
  const bin=path.join(temp,'bin');await fs.mkdir(bin);const trashed=[];
  const revealed=[];
  const ops=new FileOperations({access,trash:async file=>{trashed.push(file);await fs.rename(file,path.join(bin,path.basename(file)+'-'+trashed.length));},reveal:async file=>revealed.push(file),now:()=>new Date(2026,10,28,12).getTime()});
  return {temp,roots,access,ops,trashed,revealed,bin,run:a=>ops.run('local',a)};
}
const read=p=>fs.readFile(p,'utf8');
const exists=p=>fs.access(p).then(()=>true,()=>false);

test('English and Greek file requests',()=>{
  const cases=[
    ['Create a folder called Talby Research.',{op:'mkdir',name:'Talby Research'}],['Create a folder called Talby Research in Work',{op:'mkdir',name:'Talby Research',folder:'Work'}],
    ['Rename budget.xlsx to Final Budget',{op:'rename',name:'budget.xlsx',to:'Final Budget'}],['Copy report.pdf to Archive',{op:'copy',name:'report.pdf',to:'Archive'}],
    ['Move notes.txt from Inbox to Projects',{op:'move',name:'notes.txt',to:'Projects',folder:'Inbox'}],['Compress the Photos folder into a ZIP file.',{op:'zip',name:'Photos'}],
    ['Extract archive.zip',{op:'extract',name:'archive.zip'}],['Show me the files I edited yesterday.',{op:'recent',days:1,only:true}],['Show my recent files',{op:'recent',days:3}],
    ['Show me where report.pdf is stored.',{op:'reveal',name:'report.pdf'}],['Undo the last file change',{op:'undo'}],
    ['Δημιούργησε φάκελο Έρευνα',{op:'mkdir',name:'Έρευνα'}],['Μετονόμασε το budget.xlsx σε Τελικός',{op:'rename',name:'budget.xlsx',to:'Τελικός'}],
    ['Αντίγραψε το report.pdf στον φάκελο Archive',{op:'copy',name:'report.pdf',to:'Archive'}],['Μετακίνησε το notes.txt στο Projects',{op:'move',name:'notes.txt',to:'Projects'}],
    ['Συμπίεσε τον φάκελο Photos',{op:'zip',name:'Photos'}],['Αποσυμπίεσε το archive.zip',{op:'extract',name:'archive.zip'}],['Δείξε μου τα αρχεία που άλλαξα χθες',{op:'recent',days:1,only:true}],
  ];
  for(const [text,want] of cases)assert.deepEqual(parseIntent(text),{type:'files',...want},text);
  for(const text of ['Rename this file to Final Report.','Copy this document to my Talby folder.','Move this PDF into my Chemistry folder.','Extract this ZIP file.'])assert.equal(parseIntent(text).type,'clarify',text);
  assert.notEqual(parseIntent('Move the meeting to Friday').type,'files');
  assert.notEqual(parseIntent('Move this window to the left').type,'files');
  assert.notEqual(parseIntent('Where is the Eiffel Tower').type,'files');
  assert.equal(parseIntent('Read report.csv from Work').type,'folder-read');
});

test('file plans from a model are checked',()=>{
  assert.deepEqual(validatePlanStep({type:'files',op:'mkdir',name:'A',folder:'Work'}),{type:'files',op:'mkdir',name:'A',folder:'Work'});
  for(const bad of [{type:'files',op:'delete',name:'a'},{type:'files',op:'mkdir'},{type:'files',op:'copy',name:'a'},{type:'files',op:'recent',days:400},{type:'files',op:'undo',name:'x'},{type:'files',op:'mkdir',name:'a',folder:'../x'},{type:'files',op:'mkdir',name:'a',overwrite:true}])
    assert.throws(()=>validatePlanStep(bad),JSON.stringify(bad));
  assert.match(actionReview({type:'files',op:'copy',name:'a.txt',to:'B'}).data,/never replaced/);
});

test('make a folder, read it back, and undo it to the Recycle Bin',async t=>{
  const f=await fixture(t);
  const r=await f.run({type:'files',op:'mkdir',name:'Talby Research'});
  assert.ok(fss.statSync(path.join(f.roots.Work,'Talby Research')).isDirectory());assert.equal(r.evidence.state,'verified');
  validateActionResult('files',r,{type:'files',op:'mkdir',name:'Talby Research'});
  await assert.rejects(f.run({type:'files',op:'mkdir',name:'Talby Research'}),/already has/);
  await assert.rejects(f.run({type:'files',op:'mkdir',name:'../escape'}),/plain name|relative/);
  const u=await f.run({type:'files',op:'undo'});assert.match(u.message,/Recycle Bin/);
  assert.equal(await exists(path.join(f.roots.Work,'Talby Research')),false);assert.equal(f.trashed.length,1);
});

test('a copy never replaces a file and matches the original',async t=>{
  const f=await fixture(t);await fs.mkdir(path.join(f.roots.Work,'Archive'));
  await fs.writeFile(path.join(f.roots.Work,'report.txt'),'original');await fs.writeFile(path.join(f.roots.Work,'Archive','report.txt'),'keep me');
  const r=await f.run({type:'files',op:'copy',name:'report.txt',to:'Archive'});
  assert.equal(await read(path.join(f.roots.Work,'Archive','report.txt')),'keep me');
  assert.equal(await read(path.join(f.roots.Work,'Archive','report (2).txt')),'original');
  assert.match(r.message,/as “report \(2\)\.txt”, because that name was taken/);
});

test('undo leaves a copy alone if it was edited since',async t=>{
  const f=await fixture(t);await fs.mkdir(path.join(f.roots.Work,'Archive'));await fs.writeFile(path.join(f.roots.Work,'a.txt'),'one');
  await f.run({type:'files',op:'copy',name:'a.txt',to:'Archive'});
  await fs.writeFile(path.join(f.roots.Work,'Archive','a.txt'),'edited by the person');
  await assert.rejects(f.run({type:'files',op:'undo'}),/edited since/);
  assert.equal(await read(path.join(f.roots.Work,'Archive','a.txt')),'edited by the person');assert.equal(f.trashed.length,0);
});

test('copy between two connected folders respects their access levels',async t=>{
  const f=await fixture(t,{Work:'organize',Shared:'read',Out:'create'});
  await fs.writeFile(path.join(f.roots.Work,'plan.md'),'# Plan');
  await assert.rejects(f.run({type:'files',op:'copy',name:'plan.md',to:'Shared',folder:'Work'}),/read only/);
  await f.run({type:'files',op:'copy',name:'plan.md',to:'Out',folder:'Work'});
  assert.equal(await read(path.join(f.roots.Out,'plan.md')),'# Plan');
});

test('rename keeps the extension, refuses to replace, and can be undone',async t=>{
  const f=await fixture(t);await fs.writeFile(path.join(f.roots.Work,'draft.docx'),'doc');await fs.writeFile(path.join(f.roots.Work,'Taken.docx'),'other');
  const r=await f.run({type:'files',op:'rename',name:'draft.docx',to:'Final Report'});
  assert.equal(await read(path.join(f.roots.Work,'Final Report.docx')),'doc');assert.match(r.message,/Final Report\.docx/);
  await assert.rejects(f.run({type:'files',op:'rename',name:'Final Report.docx',to:'Taken'}),/never replaces/);
  assert.equal(await read(path.join(f.roots.Work,'Taken.docx')),'other');
  await f.run({type:'files',op:'undo'});
  assert.equal(await read(path.join(f.roots.Work,'draft.docx')),'doc');assert.equal(await exists(path.join(f.roots.Work,'Final Report.docx')),false);
});

test('renaming and moving need organize access',async t=>{
  const f=await fixture(t,{Work:'create'});await fs.writeFile(path.join(f.roots.Work,'a.txt'),'x');
  await assert.rejects(f.run({type:'files',op:'rename',name:'a.txt',to:'b',folder:'Work'}),e=>/organize/.test(e.message)&&e.notStarted);
  await assert.rejects(f.run({type:'files',op:'rename',name:'a.txt',to:'b'}),/organize/);
  assert.equal(await read(path.join(f.roots.Work,'a.txt')),'x');
});

test('move finds a file by name in subfolders, refuses to replace, and can be undone',async t=>{
  const f=await fixture(t);await fs.mkdir(path.join(f.roots.Work,'Inbox','2026'),{recursive:true});await fs.mkdir(path.join(f.roots.Work,'Chemistry'));
  await fs.writeFile(path.join(f.roots.Work,'Inbox','2026','lab.pdf'),'pdf');
  const r=await f.run({type:'files',op:'move',name:'lab.pdf',to:'Chemistry'});
  assert.equal(await read(path.join(f.roots.Work,'Chemistry','lab.pdf')),'pdf');assert.equal(await exists(path.join(f.roots.Work,'Inbox','2026','lab.pdf')),false);
  validateActionResult('files',r,{type:'files',op:'move',name:'lab.pdf',to:'Chemistry'});
  await fs.writeFile(path.join(f.roots.Work,'Inbox','lab.pdf'),'another');
  await assert.rejects(f.run({type:'files',op:'move',name:'Inbox/lab.pdf',to:'Chemistry'}),/never replaces/);
  await f.run({type:'files',op:'undo'});
  assert.equal(await read(path.join(f.roots.Work,'Inbox','2026','lab.pdf')),'pdf');
});

test('an unclear or missing name asks instead of guessing',async t=>{
  const f=await fixture(t);await fs.mkdir(path.join(f.roots.Work,'A'));await fs.mkdir(path.join(f.roots.Work,'B'));
  await fs.writeFile(path.join(f.roots.Work,'A','notes.txt'),'1');await fs.writeFile(path.join(f.roots.Work,'B','notes.txt'),'2');
  await assert.rejects(f.run({type:'files',op:'rename',name:'notes.txt',to:'x'}),e=>e.code==='clarify'&&/A\/notes\.txt/.test(e.message));
  await assert.rejects(f.run({type:'files',op:'rename',name:'missing.txt',to:'x'}),e=>e.code==='not_found');
  await assert.rejects(f.run({type:'files',op:'mkdir',name:'X',folder:'Nope'}),/isn’t a connected folder/);
});

test('with several folders Talby asks which one',async t=>{
  const f=await fixture(t,{Work:'create',Home:'create'});
  await assert.rejects(f.run({type:'files',op:'mkdir',name:'X'}),e=>e.code==='clarify'&&/Which folder/.test(e.message));
});

test('links are never followed',async t=>{
  const f=await fixture(t);const outside=path.join(f.temp,'outside');await fs.mkdir(outside);await fs.writeFile(path.join(outside,'secret.txt'),'s');
  try{await fs.symlink(outside,path.join(f.roots.Work,'link'),'dir');}catch{t.skip('symlinks unavailable');return;}
  await assert.rejects(f.run({type:'files',op:'copy',name:'link/secret.txt',to:'Work'}),/couldn’t find|Linked/);
});

test('zip a folder and extract it again, byte for byte',async t=>{
  const f=await fixture(t);const photos=path.join(f.roots.Work,'Photos');await fs.mkdir(path.join(photos,'trip'),{recursive:true});
  const big=Buffer.alloc(200000,'a');await fs.writeFile(path.join(photos,'a.txt'),'hello');await fs.writeFile(path.join(photos,'trip','big.bin'),big);await fs.writeFile(path.join(photos,'trip','Ελλάδα.txt'),'γεια');
  const z=await f.run({type:'files',op:'zip',name:'Photos'});
  assert.match(z.message,/3 files/);assert.ok(await exists(path.join(f.roots.Work,'Photos.zip')));
  validateActionResult('files',z,{type:'files',op:'zip',name:'Photos'});
  await fs.rename(photos,path.join(f.roots.Work,'Photos-old'));
  const x=await f.run({type:'files',op:'extract',name:'Photos.zip'});
  assert.match(x.message,/3 files/);
  const out=path.join(f.roots.Work,'Photos','Photos');
  assert.equal(await read(path.join(out,'a.txt')),'hello');assert.ok((await fs.readFile(path.join(out,'trip','big.bin'))).equals(big));assert.equal(await read(path.join(out,'trip','Ελλάδα.txt')),'γεια');
  // Extracting again makes a new folder rather than writing into the old one.
  await f.run({type:'files',op:'extract',name:'Photos'});assert.ok(await exists(path.join(f.roots.Work,'Photos (2)')));
});

test('dangerous archives are refused before anything is written',async t=>{
  const evil=writeZip([{name:'ok.txt',data:Buffer.from('fine')},{name:'../../escape.txt',data:Buffer.from('bad')}]);
  assert.throws(()=>readZip(evil),/unsafe path/);
  for(const name of ['C:/Windows/x.txt','/etc/passwd','a/../../b','con.txt','a\\..\\..\\b'])assert.equal(safeName(name),null,name);
  const bomb=writeZip([{name:'zeros.bin',data:Buffer.alloc(50*1024*1024)}]);
  assert.throws(()=>readZip(bomb),/expands suspiciously/);
  const f=await fixture(t);await fs.writeFile(path.join(f.roots.Work,'evil.zip'),evil);
  await assert.rejects(f.run({type:'files',op:'extract',name:'evil.zip'}),/unsafe path/);
  assert.deepEqual((await fs.readdir(f.roots.Work)).sort(),['evil.zip']);
  assert.equal(await exists(path.join(f.temp,'escape.txt')),false);
});

test('a damaged archive entry is caught by its checksum',()=>{
  const zip=writeZip([{name:'a.txt',data:Buffer.from('hello world hello world')}]);
  const e=readZip(zip)[0];const copy=Buffer.from(zip);copy[30+5+2]^=0xff;
  assert.throws(()=>entryData(copy,e),/damaged/);
  assert.equal(crc32(Buffer.from('123456789')),0xcbf43926);
});

test('recent files lists only what changed in the window asked for',async t=>{
  const f=await fixture(t);const now=new Date(2026,10,28,12);
  const touch=async(rel,date)=>{const p=path.join(f.roots.Work,rel);await fs.mkdir(path.dirname(p),{recursive:true});await fs.writeFile(p,'x');await fs.utimes(p,date,date);};
  await touch('today.txt',new Date(2026,10,28,9));await touch('sub/yesterday.txt',new Date(2026,10,27,15));await touch('old.txt',new Date(2026,10,1));await touch('~$lock.docx',new Date(2026,10,28,10));
  let r=await f.run({type:'files',op:'recent',days:1,only:true});
  assert.match(r.message,/sub\/yesterday\.txt/);assert.doesNotMatch(r.message,/today\.txt|old\.txt/);
  r=await f.run({type:'files',op:'recent',days:0});assert.match(r.message,/today\.txt/);assert.doesNotMatch(r.message,/lock/);
  r=await f.run({type:'files',op:'recent',days:3});assert.match(r.message,/2 files/);
  validateActionResult('files',r,{type:'files',op:'recent',days:3});
  void now;
});

test('show in File Explorer hands off without changing anything',async t=>{
  const f=await fixture(t);await fs.writeFile(path.join(f.roots.Work,'report.pdf'),'x');
  const r=await f.run({type:'files',op:'reveal',name:'report.pdf'});
  assert.deepEqual(f.revealed,[path.join(f.roots.Work,'report.pdf')]);assert.equal(r.evidence.state,'handoff');
  validateActionResult('files',r,{type:'files',op:'reveal',name:'report.pdf'});
});

test('nothing to undo is said plainly',async t=>{
  const f=await fixture(t);
  await assert.rejects(f.run({type:'files',op:'undo'}),/no file change to undo/);
});

// ---- Batch 6: open, search inside files, duplicates, numbering, sorting ----
test('more file requests in English and Greek',()=>{
  const cases=[['Open my latest presentation.',{op:'open',kind:'presentation'}],['Open budget.xlsx',{op:'open',name:'budget.xlsx'}],
    ['Find the document that mentions the Talby roadmap.',{op:'search',query:'the Talby roadmap'}],['Find duplicate documents in this folder.',{op:'duplicates'}],['Find duplicates in Downloads',{op:'duplicates',name:'Downloads'}],
    ['Number the photos in Holiday',{op:'number',name:'Holiday',kind:'images'}],['Sort Downloads by type',{op:'sort',name:'Downloads'}],['Go ahead',{op:'confirm'}],
    ['Άνοιξε την τελευταία παρουσίαση',{op:'open',kind:'presentation'}],['Βρες το έγγραφο που αναφέρει τον προϋπολογισμό',{op:'search',query:'τον προϋπολογισμό'}],
    ['Ταξινόμησε τα αρχεία στον φάκελο Downloads ανά τύπο',{op:'sort',name:'Downloads'}]];
  for(const [text,want] of cases)assert.deepEqual(parseIntent(text),{type:'files',...want},text);
  for(const text of ['Rename these images using sequential numbers.','Organize these documents by file type.'])assert.equal(parseIntent(text).type,'clarify',text);
  assert.notEqual(parseIntent('Open youtube.com').type,'files');
  assert.notEqual(parseIntent('Open setup.exe').type,'files');
  assert.equal(parseIntent('Search for cheap flights').type,'search');
});

async function opsWithOpen(t,modes){const f=await fixture(t,modes);const opened=[];f.ops.openFile=async file=>{opened.push(file);return '';};f.opened=opened;return f;}

test('open the newest file of a kind, and never a program',async t=>{
  const f=await opsWithOpen(t);
  const put=async(rel,date)=>{const p=path.join(f.roots.Work,rel);await fs.mkdir(path.dirname(p),{recursive:true});await fs.writeFile(p,'x');await fs.utimes(p,date,date);};
  await put('old.pptx',new Date(2026,0,1));await put('decks/new.pptx',new Date(2026,10,20));await put('setup.exe',new Date(2026,10,27));
  const r=await f.run({type:'files',op:'open',kind:'presentation'});
  assert.deepEqual(f.opened,[path.join(f.roots.Work,'decks','new.pptx')]);assert.equal(r.evidence.state,'handoff');
  validateActionResult('files',r,{type:'files',op:'open',kind:'presentation'});
  await assert.rejects(f.run({type:'files',op:'open',name:'setup.exe'}),/doesn’t open \.exe/);
  assert.equal(f.opened.length,1);
});

test('search inside text, Word and Excel files',async t=>{
  const f=await fixture(t);
  await fs.writeFile(path.join(f.roots.Work,'notes.md'),'Meeting notes\nThe Talby roadmap is due in March.');
  await fs.writeFile(path.join(f.roots.Work,'other.txt'),'nothing here');await fs.writeFile(path.join(f.roots.Work,'image.png'),'Talby roadmap');
  const r=await f.run({type:'files',op:'search',query:'the Talby roadmap'});
  assert.match(r.message,/1 file mentioning/);assert.match(r.message,/notes\.md: “…Meeting notes The Talby roadmap is due/);assert.doesNotMatch(r.message,/image\.png|other\.txt/);
  const none=await f.run({type:'files',op:'search',query:'quarterly budget'});assert.match(none.message,/No document in Work is named or mentions/);
  // A matching file name counts without its contents: "find my resume".
  await fs.writeFile(path.join(f.roots.Work,'Resume 2026.md'),'Work history');
  const named=await f.run({type:'files',op:'search',query:'resume'});assert.match(named.message,/Resume 2026\.md \(name matches\)/);
});

test('duplicates are found by content and nothing is deleted',async t=>{
  const f=await fixture(t);await fs.mkdir(path.join(f.roots.Work,'a'));
  await fs.writeFile(path.join(f.roots.Work,'report.pdf'),'same bytes');await fs.writeFile(path.join(f.roots.Work,'a','report copy.pdf'),'same bytes');
  await fs.writeFile(path.join(f.roots.Work,'different.pdf'),'same bytez');
  const r=await f.run({type:'files',op:'duplicates'});
  assert.match(r.message,/1 set of identical files/);assert.match(r.message,/report\.pdf/);assert.match(r.message,/a\/report copy\.pdf/);assert.doesNotMatch(r.message,/different/);
  assert.match(r.message,/hasn’t deleted anything/);assert.equal(f.trashed.length,0);
});

test('numbering is previewed, runs only after go-ahead, and can be undone',async t=>{
  const f=await fixture(t);const dir=path.join(f.roots.Work,'Holiday');await fs.mkdir(dir);
  const put=async(n,d)=>{await fs.writeFile(path.join(dir,n),n);await fs.utimes(path.join(dir,n),d,d);};
  await put('IMG_9.JPG',new Date(2026,6,2));await put('IMG_1.jpg',new Date(2026,6,1));await put('notes.txt',new Date(2026,6,3));
  const p=await f.run({type:'files',op:'number',name:'Holiday',kind:'images'});
  assert.match(p.message,/Nothing has changed yet/);assert.match(p.message,/IMG_1\.jpg → Holiday 001\.jpg/);assert.match(p.message,/IMG_9\.JPG → Holiday 002\.jpg/);
  assert.deepEqual((await fs.readdir(dir)).sort(),['IMG_1.jpg','IMG_9.JPG','notes.txt']);
  const r=await f.run({type:'files',op:'confirm'});assert.match(r.message,/^Done\. Numbered/);
  assert.deepEqual((await fs.readdir(dir)).sort(),['Holiday 001.jpg','Holiday 002.jpg','notes.txt']);
  assert.equal(await read(path.join(dir,'Holiday 001.jpg')),'IMG_1.jpg');
  await assert.rejects(f.run({type:'files',op:'confirm'}),/no file change waiting/);
  await f.run({type:'files',op:'undo'});
  assert.deepEqual((await fs.readdir(dir)).sort(),['IMG_1.jpg','IMG_9.JPG','notes.txt']);
});

test('a go-ahead expires after two minutes',async t=>{
  const f=await fixture(t);const dir=path.join(f.roots.Work,'Pics');await fs.mkdir(dir);await fs.writeFile(path.join(dir,'a.png'),'a');
  let now=1000;f.ops.now=()=>now;
  await f.run({type:'files',op:'number',name:'Pics',kind:'images'});now+=121000;
  await assert.rejects(f.run({type:'files',op:'confirm'}),/no file change waiting/);
  assert.deepEqual(await fs.readdir(dir),['a.png']);
});

test('sorting by type puts files into folders and never replaces one',async t=>{
  const f=await fixture(t);const dir=path.join(f.roots.Work,'Downloads');await fs.mkdir(dir);
  for(const n of ['a.pdf','b.docx','c.jpg','d.xyz','e.zip'])await fs.writeFile(path.join(dir,n),n);
  const p=await f.run({type:'files',op:'sort',name:'Downloads'});assert.match(p.message,/PDFs \(1\)/);assert.match(p.message,/Other \(1\)/);
  await f.run({type:'files',op:'confirm'});
  assert.equal(await read(path.join(dir,'PDFs','a.pdf')),'a.pdf');assert.equal(await read(path.join(dir,'Images','c.jpg')),'c.jpg');assert.equal(await read(path.join(dir,'Other','d.xyz')),'d.xyz');
  await f.run({type:'files',op:'undo'});assert.equal(await read(path.join(dir,'a.pdf')),'a.pdf');
  // A clash stops the plan before anything moves.
  await fs.mkdir(path.join(dir,'Images'),{recursive:true});await fs.writeFile(path.join(dir,'Images','c.jpg'),'existing');
  await assert.rejects(f.run({type:'files',op:'sort',name:'Downloads'}),/already taken/);
  assert.equal(await read(path.join(dir,'c.jpg')),'c.jpg');
});

test('numbering and sorting need organize access',async t=>{
  const f=await fixture(t,{Work:'create'});await fs.mkdir(path.join(f.roots.Work,'P'));await fs.writeFile(path.join(f.roots.Work,'P','a.png'),'a');
  await assert.rejects(f.run({type:'files',op:'number',name:'P',kind:'images',folder:'Work'}),/organize/);
});

test('files of one kind are listed from any time or a time asked for, only in connected folders',async t=>{
  const f=await fixture(t,{Work:'read',Downloads:'read'});
  const touch=async(root,rel,date)=>{const p=path.join(f.roots[root],rel);await fs.mkdir(path.dirname(p),{recursive:true});await fs.writeFile(p,'x');await fs.utimes(p,date,date);};
  await touch('Downloads','invoice.pdf',new Date(2025,0,3));await touch('Downloads','scans/Lease.PDF',new Date(2026,10,26));await touch('Downloads','photo.jpg',new Date(2026,10,27));await touch('Work','plan.pdf',new Date(2026,10,28,9));
  for(const [text,want] of [['Find all PDFs in my Downloads folder.',{op:'recent',kind:'pdf',folder:'Downloads'}],['Show me the PDFs I saved this week',{op:'recent',kind:'pdf',days:7}],['Show my recent spreadsheets',{op:'recent',kind:'spreadsheet'}],['List the presentations in Work',{op:'recent',kind:'presentation',folder:'Work'}],['Find my PDFs',{op:'recent',kind:'pdf'}]])
    assert.deepEqual(parseIntent(text),{type:'files',...want},text);
  // "Show me my photos" still opens the Pictures folder.
  assert.deepEqual(parseIntent('show me my photos'),{type:'known-folder',folder:'pictures'});
  let r=await f.run({type:'files',op:'recent',kind:'pdf',folder:'Downloads'});
  assert.match(r.message,/^2 PDFs in Downloads:\n1\. scans\/Lease\.PDF/);assert.match(r.message,/invoice\.pdf/);assert.doesNotMatch(r.message,/photo\.jpg|plan\.pdf|changed/);
  validateActionResult('files',r,{type:'files',op:'recent',kind:'pdf',folder:'Downloads'});
  r=await f.run({type:'files',op:'recent',kind:'pdf',days:7});assert.match(r.message,/^2 PDFs in your 2 connected folders changed in the last 7 days/);assert.doesNotMatch(r.message,/invoice/);
  r=await f.run({type:'files',op:'recent',kind:'video'});assert.equal(r.message,'No videos in your 2 connected folders.');
  await assert.rejects(f.run({type:'files',op:'recent',kind:'pdf',folder:'Desktop'}),/isn’t a connected folder/);
  for(const bad of [{type:'files',op:'recent',kind:'virus'},{type:'files',op:'recent'},{type:'files',op:'recent',kind:'pdf',only:true}])assert.throws(()=>validateFileStep(bad),JSON.stringify(bad));
});

test('find files by a specific type: CSV, text and ZIP files, with or without a folder',async t=>{
  for(const [text,want] of [
    ['Find all CSV files',{op:'recent',kind:'csv'}],['List the CSV files in Work',{op:'recent',kind:'csv',folder:'Work'}],
    ['Show me all text files',{op:'recent',kind:'text'}],['Find all ZIP files in Work',{op:'recent',kind:'archive',folder:'Work'}],
    ['Open my latest CSV',{op:'open',kind:'csv'}],['Find all PDFs in my Downloads folder.',{op:'recent',kind:'pdf',folder:'Downloads'}],
  ])assert.deepEqual(parseIntent(text),{type:'files',...want},text);
  const f=await fixture(t);
  for(const [name,body] of [['a.csv','x,y'],['b.txt','note'],['c.md','# c'],['d.zip','PK'],['e.pdf','%PDF-']])await fs.writeFile(path.join(f.roots.Work,name),body);
  const csv=await f.run(parseIntent('Find all CSV files'));assert.match(csv.message,/^1 CSV file in Work/);assert.match(csv.message,/a\.csv/);assert.doesNotMatch(csv.message,/b\.txt|e\.pdf/);
  const text=await f.run(parseIntent('Show me all text files'));assert.match(text.message,/^2 text files/);assert.doesNotMatch(text.message,/a\.csv/);
  const zips=await f.run(parseIntent('Find all ZIP files in Work'));assert.match(zips.message,/^1 archive in Work/);
  assert.deepEqual(validateFileStep({type:'files',op:'recent',kind:'csv'}),{type:'files',op:'recent',kind:'csv'});
  assert.throws(()=>validateFileStep({type:'files',op:'recent',kind:'exe'}));
});

test('undoing a sort also removes the folders it made, but never one that was there before or has new files',async t=>{
  const f=await fixture(t);const w=f.roots.Work;
  for(const n of ['a.jpg','b.pdf','c.txt'])await fs.writeFile(path.join(w,n),n);
  await fs.mkdir(path.join(w,'PDFs'));
  await f.run(parseIntent('Sort Work by type.'));await f.run({type:'files',op:'confirm'});
  assert.ok(fss.existsSync(path.join(w,'Images','a.jpg')));
  await f.run({type:'files',op:'undo'});
  assert.deepEqual(fss.readdirSync(w).sort(),['PDFs','a.jpg','b.pdf','c.txt']);
  await f.run(parseIntent('Sort Work by type.'));await f.run({type:'files',op:'confirm'});
  await fs.writeFile(path.join(w,'Images','new.jpg'),'n');
  await f.run({type:'files',op:'undo'});
  assert.ok(fss.existsSync(path.join(w,'Images','new.jpg')));assert.ok(!fss.existsSync(path.join(w,'Documents')));
});

test('everyday ways to ask for a file’s folder all show it in File Explorer',()=>{
  for(const [text,name] of [['Show report.txt in its folder','report.txt'],['Show me budget.xlsx in the folder','budget.xlsx'],['Open the folder that has report.pdf','report.pdf'],
    ['Open the folder containing notes.md','notes.md'],['Which folder is report.pdf in?','report.pdf'],['What folder has plan.docx','plan.docx']])
    assert.deepEqual(parseIntent(text),{type:'files',op:'reveal',name},text);
  for(const text of ['Show this file in its folder','Open the folder of this file'])assert.equal(parseIntent(text).type,'clarify',text);
  for(const text of ['Show me the file','Open the file'])assert.notEqual(parseIntent(text).op,'reveal',text);
});

test('“Find large files” lists the biggest files in connected folders, biggest first, and deletes nothing',async t=>{
  const {parseFileCommand}=require('../src/core/file-operations.cjs');
  const f=await fixture(t);await fs.mkdir(path.join(f.roots.Work,'videos'));
  await fs.writeFile(path.join(f.roots.Work,'videos','holiday.mp4'),Buffer.alloc(3*1048576));await fs.writeFile(path.join(f.roots.Work,'big.zip'),Buffer.alloc(2*1048576));await fs.writeFile(path.join(f.roots.Work,'note.txt'),'hi');
  const r=await f.run({type:'files',op:'largest'});
  assert.match(r.message,/^The 3 largest files in /);assert.match(r.message,/1\. videos\/holiday\.mp4 · 3\.0 MB\n2\. big\.zip · 2\.0 MB\n3\. note\.txt · 1 KB/);
  assert.match(r.message,/hasn’t deleted anything/);assert.match(r.message,/Show holiday\.mp4 in File Explorer/);assert.equal(f.trashed.length,0);
  const inside=await f.run({type:'files',op:'largest',name:'videos'});assert.match(inside.message,/^The largest file in videos/);
  if(typeof parseFileCommand==='function')for(const [said,step] of [['Find large files',{type:'files',op:'largest'}],['Show me the biggest files',{type:'files',op:'largest'}],['What is taking up space',{type:'files',op:'largest'}],['Find large files in Downloads',{type:'files',op:'largest',name:'Downloads'}]])assert.deepEqual(parseFileCommand(said),step,said);
});
