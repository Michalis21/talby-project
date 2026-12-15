'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {parseWorkstreams,runWorkstreams,workstreamPrompt}=require('../src/core/workstreams.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {validateAction}=require('../src/core/action-registry.cjs');

test('multi-step research requests become workstreams with the file they ask for',()=>{
  assert.deepEqual(parseWorkstreams('Research Notion, Obsidian and Evernote, compare them, and prepare the final information in a document.'),
    {type:'workstreams',streams:['Notion','Obsidian','Evernote'],compare:true,format:'docx',parallel:false});
  assert.deepEqual(parseWorkstreams('Research the competitors of Notion, analyze the note-taking app market, and prepare the presentation as separate workstreams.'),
    {type:'workstreams',streams:['the competitors of Notion','the note-taking app market'],compare:false,format:'pptx',parallel:true});
  assert.deepEqual(parseWorkstreams('Compare Python and JavaScript by features and limitations and put it in a spreadsheet'),
    {type:'workstreams',streams:['Python','JavaScript'],compare:true,format:'xlsx',parallel:false,aspects:'features and limitations'});
  assert.deepEqual(parseWorkstreams('Ερεύνησε το Notion και το Obsidian, σύγκρινέ τα και φτιάξε ένα έγγραφο').streams,['Notion','Obsidian']);
  // The catalogue's own wording names no options or product: Talby asks instead of guessing.
  assert.equal(parseWorkstreams('Research these options, compare them, and prepare the final information in a document.').type,'clarify');
  assert.match(parseWorkstreams('Research the competitors, analyze the market, and prepare the presentation as separate workstreams.').message,/Which product or market/);
  assert.equal(parseWorkstreams('Research A, B, C, D and E, compare them, and prepare a document').type,'workstreams');
  for(const other of ['Research solar power and then write a report','Research my project files and prepare a document','Open Spotify and play music','Research the history of the euro','Create a presentation about solar power'])
    assert.equal(parseWorkstreams(other),null,other);
});
test('the router keeps workstreams whole and the action contract accepts them',()=>{
  const intent=interpretRequest('Research Notion and Obsidian, compare them, and prepare a presentation.');
  assert.equal(intent.type,'workstreams');assert.deepEqual(validateAction(intent),intent);
  assert.equal(interpretRequest('Research these options, compare them, and prepare the final information in a document.').type,'clarify');
});

// A Wikipedia stand-in: each topic has one article; search calls can be held to prove they overlap.
function wiki({hold=false,missing=[]}={}){
  const started=[],release=[];let id=0;const ids=new Map();
  const reply=body=>({ok:true,json:async()=>body});
  const fetch=async url=>{
    const u=new URL(url);
    if(u.searchParams.get('list')==='search'){const topic=u.searchParams.get('srsearch');started.push(topic);if(hold)await new Promise(r=>release.push(r));
      if(missing.includes(topic))return reply({query:{search:[]}});const pid=++id;ids.set(pid,topic);return reply({query:{search:[{pageid:pid}]}});}
    const pid=Number(u.searchParams.get('pageids'));const topic=ids.get(pid);
    return reply({query:{pages:[{pageid:pid,title:topic,fullurl:`https://en.wikipedia.org/wiki/${encodeURIComponent(topic)}`,extract:`${topic} is a note-taking app.`}]}});
  };
  return {fetch,started,release};
}
test('every workstream reads its sources at the same time, then one cited file is saved and reported step by step',async()=>{
  const w=wiki({hold:true}),progress=[];let prompt='',saved=null;
  const run=runWorkstreams({type:'workstreams',streams:['Notion','Obsidian'],compare:true,format:'docx',parallel:true},{
    fetch:w.fetch,progress:t=>progress.push(t),
    ask:async p=>{prompt=p;return '# Notion vs Obsidian\n\n## Notion\nCloud notes [1].\n\n## Obsidian\nLocal files [2].\n\n## Comparison\n| App | Storage |\n|---|---|\n| Notion | Cloud [1] |\n| Obsidian | Local [2] |\n\n## Recommendation\nPick by storage [1][2].';},
    save:async(deliver,answer)=>{saved={deliver,answer};return 'Saved as Comparison of Notion and Obsidian.docx.';}});
  while(w.started.length<2)await new Promise(r=>setImmediate(r));
  assert.deepEqual(w.started,['Notion','Obsidian'],'both searches start before either finishes');
  w.release.forEach(r=>r());
  const result=await run;
  assert.match(progress[0],/^Step 1 of 3: reading sources for Notion and Obsidian/);assert.match(progress[2],/^Step 3 of 3/);
  assert.match(prompt,/\[1\] Notion/);assert.match(prompt,/\[2\] Obsidian/);assert.match(prompt,/## Comparison/);assert.match(prompt,/Don't invent prices/);
  assert.equal(saved.deliver.format,'docx');assert.match(saved.answer,/## Sources\n\n1\. \[1\] Notion — https:\/\/en\.wikipedia\.org\/wiki\/Notion/);
  assert.match(result.message,/^Done: 3 steps\.\n1\. Read 2 sources for 2 workstreams at the same time/);
  assert.match(result.message,/3\. Saved as Comparison of Notion and Obsidian\.docx, read back to confirm/);
  assert.deepEqual(result.evidence,{state:'verified',method:'file-read-back'});
});
test('a workstream with no sources is named, and the others still make the file',async()=>{
  const w=wiki({missing:['Zzyzx']});
  const result=await runWorkstreams({type:'workstreams',streams:['Notion','Zzyzx'],compare:true,format:'xlsx'},{fetch:w.fetch,ask:async()=>'| Option | Storage | Sources |\n|---|---|---|\n| Notion | Cloud | [1] |',save:async()=>'Saved as x.xlsx.'});
  assert.match(result.message,/nothing found for “Zzyzx”/);
});
test('without sources or AI nothing is saved and the reason is plain',async()=>{
  const w=wiki({missing:['A','B']});let saves=0;
  await assert.rejects(runWorkstreams({type:'workstreams',streams:['A','B'],format:'docx'},{fetch:w.fetch,ask:async()=>'x',save:async()=>{saves++;}}),/no article/);
  await assert.rejects(runWorkstreams({type:'workstreams',streams:['Notion'],format:'docx'},{fetch:wiki().fetch,ask:async()=>null,save:async()=>{saves++;}}),/needs AI/);
  await assert.rejects(runWorkstreams({type:'workstreams',streams:['my bank account'],format:'docx'},{fetch:wiki().fetch,ask:async()=>'x',save:async()=>{saves++;}}),/looks personal/);
  assert.equal(saves,0);
});
test('a failed save is reported as step 3 and keeps the written content',async()=>{
  const result=await runWorkstreams({type:'workstreams',streams:['Notion'],format:'pptx'},{fetch:wiki().fetch,ask:async()=>'# Notion\n\n## Overview\n- Notes [1]',save:async()=>'No file was saved: disk full'});
  assert.match(result.message,/^Stopped at step 3: 3 steps\./);assert.match(result.message,/No file was saved: disk full/);assert.match(result.message,/## Overview/);
  assert.equal(result.evidence.state,'partial');
  assert.match(workstreamPrompt({streams:['Notion'],format:'pptx',compare:false},[{topic:'Notion',sources:[]}]),/\(no sources found\)/);
});

test('research agent shortcut collects topic progress and rejects unknown references before saving',async()=>{
  const action=interpretRequest('Research agent, compare Notion and Obsidian in a document');
  assert.equal(action.type,'workstreams');
  assert.deepEqual(action.streams,['Notion','Obsidian']);
  const topics=[];let saves=0;
  await assert.rejects(runWorkstreams(action,{fetch:wiki().fetch,onTopic:data=>topics.push(data),
    ask:async()=>'Draft [999]',save:async()=>saves++}),{code:'unknown-citation'});
  assert.equal(saves,0);assert.deepEqual(topics.map(t=>t.completed),[1,2]);
  const controller=new AbortController();
  await assert.rejects(runWorkstreams(action,{fetch:wiki().fetch,signal:controller.signal,
    ask:async()=>{controller.abort();return 'Draft [1]';},save:async()=>saves++}),{name:'AbortError'});
  assert.equal(saves,0);
});
