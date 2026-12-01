'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {makeTempDir,removeTempDir}=require('../scripts/safe-temp.cjs');
const {parseIntent}=require('../src/core/intent.cjs');
const {validateAction,actionReview}=require('../src/core/action-registry.cjs');
const {parseHistorySearch,windowFor,readHistory,searchHistory,runHistorySearch}=require('../src/core/browser-history.cjs');

const NOW=new Date(2026,11,1,15,0).getTime(),D=86400000;
const chromeTime=ms=>(BigInt(Math.floor(ms/1000))+11644473600n)*1000000n;
function fakeProfile(root,browserDir,rows){
  const dir=path.join(root,browserDir,'Default');fs.mkdirSync(dir,{recursive:true});
  const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync(path.join(dir,'History'));
  db.exec('CREATE TABLE urls(id INTEGER PRIMARY KEY,url LONGVARCHAR,title LONGVARCHAR,visit_count INTEGER DEFAULT 0 NOT NULL,typed_count INTEGER DEFAULT 0 NOT NULL,last_visit_time INTEGER NOT NULL,hidden INTEGER DEFAULT 0 NOT NULL)');
  const insert=db.prepare('INSERT INTO urls(url,title,visit_count,last_visit_time,hidden) VALUES (?,?,?,?,?)');
  for(const r of rows)insert.run(r.url,r.title,r.visits||1,chromeTime(r.at),r.hidden?1:0);
  db.close();
}

test('people describe a page they visited in their own words',()=>{
  const cases={
    'Find the website I visited last week about AI.':{query:'ai',when:'2weeks'},
    'Find the site I was on yesterday about flights':{query:'flights',when:'yesterday'},
    'Search my browser history for pasta recipes':{query:'pasta recipes'},
    'Find the article about electric cars I read yesterday':{query:'electric cars',when:'yesterday'},
    'What was that page I saw about solar panels?':{query:'solar panels'},
    'Open the video I watched about guitar chords today':{query:'guitar chords',when:'today'},
    'Find solar panels in my history':{query:'solar panels'}
  };
  for(const [text,want] of Object.entries(cases))assert.deepEqual(parseIntent(text),{type:'history-search',...want},text);
  for(const text of ['Open the website I usually use','Find the page I visited','Find my saved design references','Open the website where I manage my projects','Search my history'])
    assert.notEqual(parseHistorySearch(text)?.type,'history-search',text);
});

test('a history search is checked and the review says nothing is sent',()=>{
  assert.deepEqual(validateAction({type:'history-search',query:' ai ',when:'2weeks'}),{type:'history-search',query:'ai',when:'2weeks'});
  assert.throws(()=>validateAction({type:'history-search',query:''}));
  assert.throws(()=>validateAction({type:'history-search',query:'ai',when:'forever'}));
  assert.throws(()=>validateAction({type:'history-search',query:'a\u0000i'}));
});

test('remembered times become sensible windows, and "last week" reaches back two weeks',()=>{
  const [from,to]=windowFor('yesterday',NOW);assert.equal(new Date(from).getDate(),30);assert.equal(to-from,D);
  assert.ok(NOW-windowFor('2weeks',NOW)[0]===14*D);assert.ok(NOW-windowFor(undefined,NOW)[0]>=90*D);
});

test('history is read from a private copy with exact times, hidden pages skipped, and the copy removed',async()=>{
  const root=makeTempDir('hist'),tmp=makeTempDir('hist-tmp');
  try{
    fakeProfile(root,'Google/Chrome/User Data',[
      {url:'https://example.test/ai-agents',title:'How AI agents work',at:NOW-3*D,visits:4},
      {url:'https://old.example.test/ai',title:'Old AI page',at:NOW-200*D},
      {url:'https://hidden.example.test/',title:'Hidden AI',at:NOW-D,hidden:true},
      {url:'chrome://settings',title:'Settings AI',at:NOW-D}]);
    fakeProfile(root,'Microsoft/Edge/User Data',[{url:'https://news.example.test/flights',title:'Cheap flights to Athens',at:NOW-D+3600000}]);
    const r=await readHistory({...Object.fromEntries(['from','to'].map((k,i)=>[k,windowFor(undefined,NOW)[i]])),localAppData:root,tmp});
    assert.equal(r.browsers,2);
    assert.deepEqual(r.pages.map(p=>p.title).sort(),['Cheap flights to Athens','How AI agents work']);
    const ai=r.pages.find(p=>p.title==='How AI agents work');assert.equal(ai.at,NOW-3*D);assert.equal(ai.visits,4);assert.equal(ai.browser,'Chrome');
    assert.deepEqual(fs.readdirSync(tmp).filter(n=>n.startsWith('talby-history-')),[],'temporary copies are deleted');
  }finally{removeTempDir(root);removeTempDir(tmp);}
});

test('no browsers, or no SQLite, answer plainly',async()=>{
  assert.deepEqual(await readHistory({from:0,to:1,localAppData:path.join(os.tmpdir(),'talby-no-such-folder-'+process.pid)}),{pages:[],browsers:0,locked:0});
  await assert.rejects(readHistory({from:0,to:1,localAppData:os.tmpdir(),sqlite:()=>{throw new Error('missing');}}),e=>e.notStarted===true&&/Update Talby/.test(e.message));
});

const pages=[
  {url:'https://example.test/ai-agents',title:'How AI agents work',visits:4,at:NOW-3*D,browser:'Chrome'},
  {url:'https://www.google.com/search?q=ai+agents',title:'ai agents - Google Search',visits:1,at:NOW-3*D,browser:'Chrome'},
  {url:'https://recipes.test/pasta',title:'Creamy pasta recipe',visits:1,at:NOW-D,browser:'Edge'},
  {url:'https://recipes.test/pasta-bake',title:'Pasta bake recipe',visits:1,at:NOW-2*D,browser:'Edge'}
];

test('one clear match opens; several matches are listed as links; search pages rank last',async()=>{
  let opened=null;
  const one=await runHistorySearch({type:'history-search',query:'ai agents',when:'2weeks'},{history:async()=>({pages,browsers:1}),open:async u=>{opened=u;},now:NOW});
  assert.equal(opened,'https://example.test/ai-agents');assert.equal(one.evidence.method,'browser-url-handoff');
  assert.match(one.message,/^Opened \[How AI agents work\]\(https:\/\/example\.test\/ai-agents\) \(example\.test\), which you visited Saturday\.$/);
  opened=null;
  const many=await runHistorySearch({type:'history-search',query:'pasta recipe'},{history:async()=>({pages,browsers:1}),open:async u=>{opened=u;},now:NOW});
  assert.equal(opened,null);assert.equal(many.evidence.state,'verified');
  assert.match(many.message,/^2 pages you visited in the last three months match “pasta recipe”:\n1\. \[Creamy pasta recipe\]\(https:\/\/recipes\.test\/pasta\) — recipes\.test · yesterday \d\d:\d\d\n2\. /);
  assert.equal(searchHistory('ai agents',pages,NOW).at(-1).search,true);
});

test('nothing found suggests a wider search; no history says so',async()=>{
  const none=await runHistorySearch({type:'history-search',query:'quantum',when:'yesterday'},{history:async()=>({pages,browsers:1}),now:NOW});
  assert.match(none.message,/No page you visited yesterday matches “quantum”\. Try without the time/);assert.equal(none.evidence.state,'unchanged');
  const empty=await runHistorySearch({type:'history-search',query:'ai'},{history:async()=>({pages:[],browsers:0}),now:NOW});
  assert.match(empty.message,/found no browser history/);
});
