'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {makeTempDir,removeTempDir}=require('../scripts/safe-temp.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {JustClosed,documentOf,choices,askMessage,NOTHING,KEEP}=require('../src/core/just-closed.cjs');
const {readRecent}=require('../src/core/lost-found.cjs');
const w=(handle,app,title,className='x')=>({handle,pid:7,app,title,className});
const op=t=>{const a=interpretRequest(t);return a.topic==='just-closed'?a.op:a.type+':'+(a.topic||a.op||'');};

test('the everyday ways to ask for what was closed',()=>{
  for(const t of ['Open what I just closed','Reopen the window I just closed','open the app I closed','Bring back the document I accidentally closed','Can you reopen the last closed window?','I closed the wrong window','I didn’t mean to close that','I accidentally closed my document','Oh no, I closed it by accident','open the thing i just closed','Undo close','reopen the folder I closed','Bring back the window I closed'])assert.equal(op(t),'open',t);
  for(const t of ['What did I just close?','which app did I just close','What was the last window I closed?'])assert.equal(op(t),'ask',t);
});
test('tabs, files from earlier and closing itself stay what they were',()=>{
  assert.equal(interpretRequest('reopen the last closed tab').type,'keys');
  assert.equal(interpretRequest('reopen the tab I just closed').type,'keys');
  assert.equal(interpretRequest('what file did I close an hour ago').topic,'lost-found');
  assert.equal(interpretRequest('reopen the last file').topic,'work-again');
  assert.equal(interpretRequest('close this window').op,'close');
  assert.notEqual(interpretRequest('I closed it').topic,'just-closed');
  assert.notEqual(interpretRequest('open spotify').topic,'just-closed');
});
test('only windows that are gone count, newest first, with their latest title',()=>{
  let now=1000;const j=new JustClosed({now:()=>now});
  j.look(w('A','winword','Draft - Word'));now=2000;j.look(w('B','spotify','Spotify'));now=3000;j.look(w('A','winword','Budget.docx - Word'));
  assert.deepEqual(j.gone([w('C','code','x')]).map(x=>x.title),['Budget.docx - Word','Spotify']);
  assert.deepEqual(j.gone([w('A','winword','Budget.docx - Word')]).map(x=>x.title),['Spotify']);
  // The same number can be given to a new window of another app.
  assert.equal(j.gone([{...w('A','x','y'),pid:9}]).length,2);
  // No list from Windows is not proof that everything was closed.
  assert.deepEqual(j.gone([]),[]);assert.deepEqual(j.gone(undefined),[]);
  for(let i=0;i<40;i++)j.look(w('H'+i,'app'+i,'t'));assert.equal(j.seen.size,KEEP);
});
test('private windows, password managers, dialogs and the desktop are never noted',()=>{
  const j=new JustClosed();
  for(const x of [w('1','chrome','Gifts - Google Chrome (Incognito)'),w('2','msedge','News - [InPrivate] - Microsoft Edge'),w('3','firefox','Mozilla Firefox Private Browsing'),w('4','KeePassXC','Vault'),w('5','Bitwarden','Bitwarden'),w('6','explorer','Program Manager','Progman'),w('7','winword','Save As','#32770'),w('8','notepad',''),w('9','Talby','Talby'),null,{}])j.look(x);
  assert.equal(j.seen.size,0);
  j.look(w('1','chrome','News - Google Chrome'));j.look(w('1','chrome','New Incognito tab - Google Chrome (Incognito)'));assert.equal(j.seen.size,0);
});
const recent=[{name:'Budget 2027.xlsx',time:9e6},{name:'notes.txt',time:8e6},{name:'notes.md',time:8e6-1000},{name:'Holiday',time:7e6,folder:true},{name:'Report.docx',time:6e6}];
test('the title names the document, with or without its ending; an unsure match is no match',()=>{
  const doc=(app,title)=>documentOf({app,title},recent)?.name;
  assert.equal(doc('excel','Budget 2027.xlsx - Excel'),'Budget 2027.xlsx');
  assert.equal(doc('winword','Report - Word'),'Report.docx');
  assert.equal(doc('notepad','*notes.txt - Notepad'),'notes.txt');
  assert.equal(doc('code','● notes.md - project - Visual Studio Code'),'notes.md');
  assert.equal(doc('notepad','notes - Notepad'),undefined);
  assert.equal(doc('winword','Report card - Word'),undefined);
  assert.equal(doc('explorer','Holiday - File Explorer'),'Holiday');
  assert.equal(doc('explorer','Holiday and 2 more tabs - File Explorer'),'Holiday');
  assert.equal(doc('winword','Holiday - Word'),undefined);
  // A web page called like a file is not that file.
  assert.equal(doc('chrome','Report - Google Chrome'),undefined);
});
test('a document comes back as the document, a browser as its window, an app only if it is really gone',()=>{
  const at=Date.now(),e=(app,title,ms=0)=>({id:app+title,app,title,at:at-ms});
  const list=choices([e('winword','Find and Replace'),e('winword','Report - Word',5000),e('chrome','News - Google Chrome',9000),e('ApplicationFrameHost','Calculator',10000),e('code','Welcome - Visual Studio Code',11000),e('spotify','Song',12000)],{recent,open:[w('Z','Code','other')]});
  assert.deepEqual(list.map(x=>[x.kind,x.name]),[['file','Report.docx'],['browser','Chrome'],['app','Calculator'],['app','Spotify']]);
  assert.match(askMessage(list,at),/^“Report\.docx”, just now\. Before that: a Chrome window, Calculator, Spotify\. Say “Open what I just closed”/);
  assert.match(askMessage(choices([e('chrome','x',5*60000)],{}),at),/^A Chrome window, about 5 minutes ago\./);
  assert.equal(askMessage([]),NOTHING);
});
test('every kind that is brought back has a way to do it',()=>{
  const plan=interpretRequest('open Google Chrome and reopen the last closed tab',{messages:[]});
  assert.deepEqual(plan.steps.map(s=>s.type),['app','keys']);
  assert.equal(interpretRequest('open Calculator',{messages:[]}).type,'app');
  assert.equal(interpretRequest('open Discord',{messages:[]}).type,'start-app');
});
test('folders are read from the recent list only when asked for',async()=>{
  const dir=makeTempDir('closed');
  try{for(const n of ['Holiday.lnk','a.txt.lnk','setup.exe.lnk','v1.2 files.lnk'])fs.writeFileSync(path.join(dir,n),'');
    assert.deepEqual((await readRecent({dir})).map(x=>x.name),['a.txt']);
    const all=await readRecent({dir,folders:true});assert.equal(all.length,4);assert.deepEqual(all.filter(x=>!x.folder).map(x=>x.name),['a.txt']);
  }finally{removeTempDir(dir);}
});
