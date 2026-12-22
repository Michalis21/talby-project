'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {checkCitations,figureNote}=require('../src/core/citations.cjs');
const {runResearch}=require('../src/core/research.cjs');
const SOURCES=[
  {n:1,title:'Motorized scooter',url:'https://en.wikipedia.org/wiki/Motorized_scooter',extract:'A motorized scooter is a stand-up scooter powered by a small engine. Electric models have outsold petrol models since 2000.'},
  {n:2,title:'Scooter-sharing system',url:'https://en.wikipedia.org/wiki/Scooter-sharing_system',extract:'Scooter sharing began in San Francisco. By 2018 operators reported 38.5 million trips in the United States.'},
  {n:3,title:'Segway',url:'https://en.wikipedia.org/wiki/Segway',extract:'Segway was founded by Dean Kamen. Ninebot acquired the company for 1,250 dollars a share.'},
];
const text=(written,sources=SOURCES)=>checkCitations(written,sources)?.text??null;

test('every way a model writes a citation becomes one form',()=>{
  for(const [written,want] of [
    ['A fact [1, 2].','A fact [1][2].'],['A fact [1-3].','A fact [1][2][3].'],['A fact [1 and 2].','A fact [1][2].'],
    ['A fact (Source 1).','A fact [1].'],['A fact (sources 1 and 2).','A fact [1][2].'],['A fact [Source 1].','A fact [1].'],
    ['A fact 【1】.','A fact [1].'],['A fact [1](https://made.up/link).','A fact [1].'],
  ])assert.equal(text(written),want,written);
});

test('a source that does not exist is removed and leaves no gap',()=>{
  assert.equal(text('One [1]. Two [9].'),'One [1]. Two.');
  assert.equal(text('Two [9].'),null,'nothing left to cite');
  assert.equal(text('Sold in [2024] and [12] cities [1].'),'Sold in [2024] and cities [1].');
});

test('sources are numbered in the order the reader meets them, and unused ones come last',()=>{
  const r=checkCitations('Trips grew [3]. Then they fell [2]. And grew [3].',SOURCES);
  assert.equal(r.text,'Trips grew [1]. Then they fell [2]. And grew [1].');
  assert.deepEqual(r.sources.map(s=>[s.n,s.title]),[[1,'Segway'],[2,'Scooter-sharing system'],[3,'Motorized scooter']]);
  assert.equal(r.used,2);
  assert.deepEqual(SOURCES.map(s=>s.n),[1,2,3],'the caller’s sources are untouched');
});

test('a sentence that clearly comes from one source gets it; a vague one, a heading or a table does not',()=>{
  assert.equal(text('## Overview\nScooter sharing operators reported 38.5 million trips in the United States by 2018. People like them.'),
    '## Overview\nScooter sharing operators reported 38.5 million trips in the United States by 2018 [1]. People like them.');
  assert.equal(text('Scooters are popular.'),null);
  assert.equal(text('# Operators reported 38.5 million trips in the United States'),null);
  // The same words in two sources: neither is named.
  assert.equal(text('Segway was founded by Dean Kamen, the American inventor.',[SOURCES[2],{...SOURCES[2],n:2}]),null);
});

test('figures the sources do not contain are named once, in one quiet line',()=>{
  const figures=written=>checkCitations(written,SOURCES,{topic:'scooters in 1999'}).figures;
  assert.deepEqual(figures('In 2018 there were 38.5 million trips at 1250 dollars [2].'),{checked:3,missing:[]});
  assert.deepEqual(figures('In 2031 there were 99 million trips in 5 cities [2]. Since 1999, 99 of them.').missing,['2031','99']);
  assert.deepEqual(figures('1. First [1]\n13. Thirteenth [2]').missing,[],'list numbers are not figures');
  assert.equal(figureNote({missing:[]}),'');
  assert.equal(figureNote({missing:['99']}),'Check this figure: 99 isn’t in the sources.');
  assert.match(figureNote({missing:['20','21','22','23','24','25']}),/^Check these figures: 20, 21, 22, 23, 24 and 1 more aren’t in the sources\.$/);
});

test('a report whose AI cited only the second source still starts at 1 and lists that source first',async()=>{
  let saved='';
  const fetch=async url=>new URL(url).searchParams.get('list')==='search'
    ?{ok:true,json:async()=>({query:{search:SOURCES.map(s=>({pageid:s.n,title:s.title}))}})}
    :{ok:true,json:async()=>({query:{pages:SOURCES.map(s=>({pageid:s.n,title:s.title,extract:s.extract,fullurl:s.url}))}})};
  await runResearch({type:'research',mode:'report',topic:'electric scooter market'},{fetch,ask:async()=>'## Overview\nSharing grew quickly [2]. It reached 77 cities [2, 7].',saveReport:async(name,markdown)=>{saved=markdown;return {name};}});
  assert.match(saved,/Sharing grew quickly \[1\]\. It reached 77 cities \[1\]\.\n\n_Check this figure: 77 isn’t in the sources\._\n\n## Sources\n\n1\. \[Scooter-sharing system\]/);
});

test('a very long answer is checked in a moment',()=>{
  const began=process.hrtime.bigint();
  checkCitations('Scooter sharing operators reported many trips in the United States . '.repeat(2000)+'a.b'.repeat(5000),SOURCES);
  assert.ok(Number(process.hrtime.bigint()-began)/1e6<1500);
});
