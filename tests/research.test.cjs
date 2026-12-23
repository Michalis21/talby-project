'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {parseIntent}=require('../src/core/intent.cjs');
const {runResearch,validateResearchStep,researchPrompt}=require('../src/core/research.cjs');
const {validateActionResult}=require('../src/core/action-registry.cjs');

test('research and fact-check requests are recognised without taking over other commands',()=>{
  const cases=[
    ['Research the history of the euro.',{type:'research',mode:'brief',topic:'the history of the euro'}],
    ['Create a research brief with source links about solar panels',{type:'research',mode:'brief',topic:'solar panels'}],
    ['Research the Raspberry Pi using several reliable sources',{type:'research',mode:'brief',topic:'the Raspberry Pi'}],
    ['What do reliable sources say about intermittent fasting?',{type:'research',mode:'brief',topic:'intermittent fasting'}],
    ['Check whether the Great Wall of China is visible from space',{type:'research',mode:'verify',topic:'the Great Wall of China is visible from space'}],
    ['Fact-check that the moon is made of cheese',{type:'research',mode:'verify',topic:'the moon is made of cheese'}],
    ['Ερεύνησε την ιστορία της Κρήτης',{type:'research',mode:'brief',topic:'την ιστορία της Κρήτης'}]
  ];
  for(const [text,want] of cases)assert.deepEqual(parseIntent(text),want,text);
  assert.equal(parseIntent('Research this subject using several reliable sources.').type,'clarify');
  assert.deepEqual(parseIntent('Check for updates'),{type:'system',control:'settings',page:'update'});
  for(const text of ['Research today’s Windows news and cite sources.','research the latest Windows release','check if spotify is open','Check whether my timer is done','Is it true that bats are blind?'])assert.notEqual(parseIntent(text).type,'research',text);
  assert.throws(()=>validateResearchStep({type:'research',mode:'brief',topic:'x'.repeat(200)}));
  assert.throws(()=>validateResearchStep({type:'research',mode:'essay',topic:'cats'}));
});

// A fake Wikipedia: search then extracts, the way the real API answers.
function wiki(pages,seen=[]){
  return async(url,options)=>{seen.push({url,options});const u=new URL(url);
    if(u.searchParams.get('list')==='search')return {ok:true,json:async()=>({query:{search:pages.map(p=>({pageid:p.pageid,title:p.title}))}})};
    return {ok:true,json:async()=>({query:{pages:pages.map(p=>({pageid:p.pageid,title:p.title,extract:p.extract,fullurl:p.fullurl??`https://en.wikipedia.org/wiki/${encodeURIComponent(p.title)}`}))}})};};
}
const PAGES=[
  {pageid:1,title:'Euro',extract:'The euro is the official currency of 20 of the 27 member states of the European Union. It was introduced in 1999.'},
  {pageid:2,title:'History of the euro',extract:'The euro was established by the Maastricht Treaty. Notes and coins began circulating in 2002.'},
  {pageid:3,title:'Fake',extract:'Should be dropped.',fullurl:'https://evil.example/wiki/Fake'}
];

test('a brief is written from numbered sources by the person’s own AI and lists every link',async()=>{
  const seen=[];let prompt=null;
  const r=await runResearch({type:'research',mode:'brief',topic:'history of the euro'},{fetch:wiki(PAGES,seen),ask:async p=>{prompt=p;return 'The euro launched in 1999 [1] and cash followed in 2002 [2].';}});
  assert.equal(r.message,'The euro launched in 1999 [1] and cash followed in 2002 [2].\n\nSources:\n[1] Euro — https://en.wikipedia.org/wiki/Euro\n[2] History of the euro — https://en.wikipedia.org/wiki/History%20of%20the%20euro');
  validateActionResult('research',r,{type:'research',mode:'brief',topic:'history of the euro'});
  assert.match(prompt,/^Write a short research brief on "history of the euro"/);assert.match(prompt,/\[2\] History of the euro\n/);assert.doesNotMatch(prompt,/Should be dropped/);
  assert.ok(seen.every(s=>s.url.startsWith('https://en.wikipedia.org/w/api.php?')&&/Talby/.test(s.options.headers['User-Agent'])));
  assert.equal(new URL(seen[0].url).searchParams.get('srsearch'),'history of the euro');
});

test('without AI, or with an uncited answer, the sources speak for themselves',async()=>{
  for(const ask of [undefined,async()=>null,async()=>'The euro is great.',async()=>{throw new Error('used up');}]){
    const r=await runResearch({type:'research',mode:'brief',topic:'euro'},{fetch:wiki(PAGES),ask});
    assert.match(r.message,/^Here is what the sources say about “euro”:\n• The euro is the official currency of 20 of the 27 member states of the European Union\. It was introduced in 1999\. \[1\]\n• /);
    assert.match(r.message,/Sources:\n\[1\] Euro — https:\/\/en\.wikipedia\.org\/wiki\/Euro/);assert.match(r.message,/Turn on on-device AI for a written brief\.$/);
    validateActionResult('research',r,{type:'research',mode:'brief',topic:'euro'});
  }
  const v=await runResearch({type:'research',mode:'verify',topic:'the euro started in 1999'},{fetch:wiki(PAGES)});
  assert.match(v.message,/^I couldn’t check “the euro started in 1999” with AI right now/);
  assert.match(researchPrompt({mode:'verify',topic:'x'},[{n:1,title:'T',extract:'E'}]),/Start with one verdict word: Supported, Not supported, or Unclear/);
});

test('personal topics are never sent, and no match or no connection is said plainly',async()=>{
  let called=false;const spy=async()=>{called=true;throw new Error('not reached');};
  await assert.rejects(runResearch({type:'research',mode:'brief',topic:'my salary options'},{fetch:spy}),/looks personal/);
  await assert.rejects(runResearch({type:'research',mode:'brief',topic:'ann@example.com'},{fetch:spy}),/looks personal/);
  assert.equal(called,false);
  const none=await runResearch({type:'research',mode:'brief',topic:'qwxzy'},{fetch:wiki([])});
  assert.match(none.message,/^Wikipedia has no article that matches “qwxzy”/);validateActionResult('research',none,{type:'research',mode:'brief',topic:'qwxzy'});
  await assert.rejects(runResearch({type:'research',mode:'brief',topic:'euro'},{fetch:async()=>({ok:false})}),/Wikipedia did not answer/);
});

test('Greek topics use the Greek Wikipedia',async()=>{
  const seen=[];await runResearch({type:'research',mode:'brief',topic:'Κρήτη'},{fetch:wiki([{pageid:9,title:'Κρήτη',extract:'Η Κρήτη είναι νησί.',fullurl:'https://el.wikipedia.org/wiki/K'}],seen)});
  assert.ok(seen[0].url.startsWith('https://el.wikipedia.org/w/api.php?'));
});

test('a research report is recognised only for public topics and asks for sources explicitly',()=>{
  assert.deepEqual(parseIntent('Research the history of the euro and create a detailed report with sources.'),{type:'research',mode:'report',topic:'the history of the euro'});
  assert.deepEqual(parseIntent('Write a research report about the Roman Empire'),{type:'research',mode:'report',topic:'the Roman Empire'});
  assert.deepEqual(parseIntent('Create a detailed report on solar panels with sources'),{type:'research',mode:'report',topic:'solar panels'});
  // Plain writing and the person's own material stay with the AI.
  for(const text of ['Create a detailed report on solar panels','Write a report on my meeting','Make a report about sales in Q3'])assert.equal(parseIntent(text).type,'ai',text);
  assert.equal(parseIntent('Research this topic and create a detailed report with sources.').type,'clarify');
});

test('a report reads more sources, is saved as a new Markdown file, and cites every source',async()=>{
  let prompt='',saved=null,seen=[];
  const r=await runResearch({type:'research',mode:'report',topic:'history of the euro'},{fetch:wiki(PAGES,seen),now:new Date('2026-12-01T10:00:00Z'),
    ask:async p=>{prompt=p;return '## Overview\nThe euro launched in 1999 [1].\n\n## Summary\nCash followed in 2002 [2].';},
    saveReport:async(name,markdown)=>{saved={name,markdown};return {name,path:'C:\\x\\'+name};}});
  assert.match(prompt,/detailed research report/);assert.match(prompt,/## Key facts/);
  assert.ok(seen.some(s=>/srlimit=6/.test(s.url)),'asks Wikipedia for six sources');
  assert.equal(saved.name,'history of the euro.md');
  assert.match(saved.markdown,/^# History of the euro\n\n_Research report by Talby, 2026-12-01\./);
  assert.match(saved.markdown,/## Overview\nThe euro launched in 1999 \[1\]\./);
  assert.match(saved.markdown,/## Sources\n\n1\. \[[^\]]+\]\(https:\/\/en\.wikipedia\.org\/wiki\/[^)]+\)/);
  assert.match(r.message,/^Saved your report on “history of the euro” to Documents › Talby reports › history of the euro\.md \(\d+ words, \d sources\)\./);
  validateActionResult('research',r,{type:'research',mode:'report',topic:'history of the euro'});
  // Without AI the report is still saved, built from the sources' own lines, and says so.
  const plain=await runResearch({type:'research',mode:'report',topic:'euro'},{fetch:wiki(PAGES),saveReport:async(name,markdown)=>{saved={name,markdown};return {name};}});
  assert.match(saved.markdown,/Written without AI/);assert.match(plain.message,/without AI\)/);
  const {safeFileName}=require('../src/core/research.cjs');
  assert.equal(safeFileName('a/b: c?*'),'a b c');assert.equal(safeFileName('...'),'Research report');assert.equal(safeFileName('x'.repeat(200)).length,80);
});

test('market and research report requests keep the real topic and ask when it is vague',()=>{
  const {parseIntent}=require('../src/core/intent.cjs');
  for(const [text,topic] of [['Research the electric scooter market and produce a detailed report with evidence','the electric scooter market'],['Create a market research report on electric scooters','electric scooters'],
    ['Write a market report about solar panels','solar panels'],['Research solar panels and write a report with sources','solar panels'],['Analyze the coffee market and put together a report','the coffee market']])
    assert.deepEqual(parseIntent(text),{type:'research',mode:'report',topic},text);
  for(const text of ['Research this market and produce a detailed report with evidence.','Research these options','Research this topic'])assert.equal(parseIntent(text).type,'clarify',text);
});

test('Long sources are cut to the sentences that match the topic so on-device AI always gets the prompt, faster',async()=>{
  const {fitSources,researchPrompt,runResearch,PROMPT_BUDGET}=require('../src/core/research.cjs');
  const para=n=>[...Array(n)].map((_,i)=>i%3===0?`Electric scooters are a growing market in city ${i}. `:`Unrelated filler about weather and sport number ${i}. `).join('');
  const sources=[...Array(6)].map((_,i)=>({n:i+1,title:'Source '+i,url:'https://en.wikipedia.org/wiki/S'+i,extract:para(40)}));
  const a={type:'research',topic:'the electric scooter market',mode:'report'};
  assert.ok(Buffer.byteLength(researchPrompt(a,sources))>8000);
  const fitted=fitSources(a,sources);const size=Buffer.byteLength(researchPrompt(a,fitted));
  assert.ok(size<=PROMPT_BUDGET&&size>PROMPT_BUDGET*0.85,String(size));
  for(const f of fitted){assert.match(f.extract,/^Electric scooters are a growing market in city 0\./);assert.equal((f.extract.match(/Electric scooters/g)||[]).length,14);assert.ok((f.extract.match(/Unrelated/g)||[]).length<26);}
  const short=[{n:1,title:'S',url:'u',extract:'One short fact.'}];assert.equal(fitSources(a,short),short);
  // A single huge opening sentence is shortened rather than overflowing.
  const huge=[{n:1,title:'S',url:'u',extract:'word '.repeat(4000)+'.'}];assert.ok(Buffer.byteLength(researchPrompt(a,fitSources(a,huge)))<=PROMPT_BUDGET);
  let asked='';const fetch=async url=>({ok:true,json:async()=>/list=search/.test(url)?{query:{search:sources.map(s=>({title:s.title}))}}:{query:{pages:Object.fromEntries(sources.map((s,i)=>[i,{title:s.title,extract:s.extract,fullurl:s.url}]))}}});
  await runResearch({type:'research',topic:'the electric scooter market',mode:'brief'},{fetch,ask:async p=>{asked=p;return 'Facts [1].';}}).catch(()=>{});
  if(asked)assert.ok(Buffer.byteLength(asked)<=PROMPT_BUDGET);
});

test('an empty search falls back to the title search once',async()=>{
  const {findSources}=require('../src/core/research.cjs');
  const urls=[];
  const fetchFn=async url=>{urls.push(String(url));const u=new URL(url);const a=u.searchParams.get('action'),l=u.searchParams.get('list');
    if(l==='search')return {ok:true,json:async()=>({query:{search:[]}})};
    if(a==='opensearch')return {ok:true,json:async()=>(['x',['History of the euro'],[],[]])};
    return {ok:true,json:async()=>({query:{pages:[{pageid:7,title:'History of the euro',fullurl:'https://en.wikipedia.org/wiki/History_of_the_euro',extract:'The euro was introduced in 1999.'}]}})};};
  const out=await findSources('the history of the euro',{fetch:fetchFn});
  assert.equal(out.length,1);assert.equal(out[0].title,'History of the euro');
  assert.ok(urls.some(u=>u.includes('opensearch')));
});

test('a search that failed at Wikipedia is asked once more, and is never reported as "no article"',async()=>{
  const {findSources}=require('../src/core/research.cjs'),broken={error:{code:'search-backend-error'}},page={pageid:7,title:'Bat',fullurl:'https://en.wikipedia.org/wiki/Bat',extract:'Bats can see.'};
  const wikiWith=(searches,titles)=>async url=>{const u=new URL(url),a=u.searchParams.get('action');
    if(u.searchParams.get('list')==='search')return {ok:true,json:async()=>searches.shift()??broken};
    if(a==='opensearch')return {ok:true,json:async()=>titles};
    return {ok:true,json:async()=>({query:{pages:[page]}})};};
  assert.equal((await findSources('bats are blind',{fetch:wikiWith([broken,{query:{search:[{pageid:7}]}}],['x',[]])}))[0].title,'Bat');
  await assert.rejects(findSources('bats are blind',{fetch:wikiWith([broken,broken],['x',[]])}),/search is not working right now/);
  assert.deepEqual(await findSources('qwxzy',{fetch:wikiWith([{query:{search:[]}},{query:{search:[]}}],['x',[]])}),[]);
});
