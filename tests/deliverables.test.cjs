'use strict';
const {makeTempDir,removeTempDir}=require('../scripts/safe-temp.cjs');
const test=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {parseDeliverable,deliverablePrompt,buildDeliverable}=require('../src/core/deliverables.cjs');
const {makeXlsx,withSummary,safeFormula,parseCsv,markdownBlocks,slidesFromMarkdown}=require('../src/core/office-files.cjs');
const {chartData,buildChartSvg}=require('../src/core/charts.cjs');
const {extractDocumentText}=require('../src/core/document-text.cjs');
const {readZip,entryData}=require('../src/core/zip.cjs');
const {parseIntent}=require('../src/core/intent.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {FolderAccess}=require('../src/core/folder-access.cjs');
const {FileOperations}=require('../src/core/file-operations.cjs');
const {validateAction,validateActionResult}=require('../src/core/action-registry.cjs');

test('requests for Word, Excel and PowerPoint files, and for charts and spreadsheets from data',()=>{
  const cases=[['Create a polished document using these notes.',{type:'deliverable',format:'docx',topic:'these notes'}],['Create a document for this meeting.',{type:'deliverable',format:'docx',topic:'this meeting'}],
    ['Create a Word document about our Q3 plan',{type:'deliverable',format:'docx',topic:'our Q3 plan'}],['Turn this information into a structured spreadsheet.',{type:'deliverable',format:'xlsx',topic:''}],
    ['Build a spreadsheet with working formulas and summary metrics.',{type:'deliverable',format:'xlsx',topic:'working formulas and summary metrics'}],['Turn this research into a professional presentation.',{type:'deliverable',format:'pptx',topic:''}],
    ['Make a presentation about solar power',{type:'deliverable',format:'pptx',topic:'solar power'}],['Φτιάξε μου μια παρουσίαση για την ηλιακή ενέργεια',{type:'deliverable',format:'pptx',topic:'την ηλιακή ενέργεια'}],
    ['Φτιάξε ένα υπολογιστικό φύλλο για τον προϋπολογισμό',{type:'deliverable',format:'xlsx',topic:'τον προϋπολογισμό'}],
    ['Create charts that explain sales.csv',{type:'files',op:'chart',name:'sales.csv'}],['Turn sales.csv into an Excel file',{type:'files',op:'spreadsheet',name:'sales.csv'}]];
  for(const [t,want] of cases){assert.deepEqual(parseIntent(t),want,t);assert.deepEqual(interpretRequest(t),want,t);if(want.type==='files')validateAction(want);}
  for(const t of ['Create a PDF report','Create a folder called Docs','Write a quick message','Create a note saying hi'])assert.notEqual(parseIntent(t).type,'deliverable',t);
  const p=deliverablePrompt({type:'deliverable',format:'xlsx',topic:'my budget'});assert.equal(p.type,'ai');assert.deepEqual(p.deliver,{format:'xlsx',topic:'my budget'});assert.match(p.text,/=SUM/);
  assert.match(deliverablePrompt({type:'deliverable',format:'pptx',topic:''}).text,/conversation so far/);
  assert.match(deliverablePrompt({type:'deliverable',format:'docx',topic:'x'},{greek:true}).text,/in Greek/);
});

test('Greek data-file requests keep the file name, and a chart without a data file asks for one',()=>{
  assert.deepEqual(parseIntent('Φτιάξε υπολογιστικό φύλλο από το Sales.csv'),{type:'files',op:'spreadsheet',name:'Sales.csv'});
  assert.deepEqual(parseIntent('Φτιάξε γράφημα από το Sales.csv'),{type:'files',op:'chart',name:'Sales.csv'});
  for(const t of ['Create charts that explain this dataset.','Make me a pie chart','Φτιάξε μου ένα γράφημα'])assert.equal(parseIntent(t).type,'clarify',t);
  assert.match(parseIntent('Φτιάξε μου ένα γράφημα').message,/CSV/);
});

test('only safe spreadsheet formulas are written as formulas',()=>{
  for(const ok of ['=SUM(B2:B5)','=AVERAGE(B2:B5)*2','=IF(B2>10,"high","low")','=ROUND(C2/B2,2)'])assert.ok(safeFormula(ok),ok);
  for(const bad of ['=HYPERLINK("http://x")','=WEBSERVICE("http://x")','=cmd|" /c calc"!A0','=Sheet2!A1','=[book.xlsx]S!A1','=INDIRECT(A1)','=SUM(A1)+foo','=DDE("x")'])assert.equal(safeFormula(bad),null,bad);
  const x=makeXlsx([{name:'S',rows:[['A','B'],['x',1],['y',{formula:'=WEBSERVICE("http://evil")'}],['t',{formula:'=SUM(B2:B3)'}]]}]);
  assert.equal(x.formulas,1);assert.equal(x.refused,1);
  const sheet=entryData(x.data,readZip(x.data).find(e=>e.name==='xl/worksheets/sheet1.xml')).toString();
  assert.match(sheet,/<f>SUM\(B2:B3\)<\/f>/);assert.doesNotMatch(sheet,/<f>WEBSERVICE/);
});

test('AI answers become real documents that open again',()=>{
  const md='# Q3 Plan\n\nWe will **grow** sales.\n\n## Goals\n\n- Athens\n- Θεσσαλονίκη\n\n| Region | Sales |\n|---|---|\n| Athens | 4,200 |';
  const doc=buildDeliverable({format:'docx',topic:'q3'},md);assert.equal(doc.ext,'.docx');assert.equal(doc.title,'Q3 Plan');
  const text=extractDocumentText('.docx',doc.data);assert.match(text,/Q3 Plan/);assert.match(text,/We will grow sales\./);assert.match(text,/Θεσσαλονίκη/);
  const deck=buildDeliverable({format:'pptx',topic:'solar'},'# Solar\n\n## Why\n- Cheap\n- Clean\n\n## How\n- Panels');
  assert.equal(deck.detail,'3 slides');const names=readZip(deck.data).map(e=>e.name);for(const n of ['ppt/presentation.xml','ppt/slides/slide3.xml','ppt/theme/theme1.xml','[Content_Types].xml'])assert.ok(names.includes(n),n);
  assert.throws(()=>buildDeliverable({format:'pptx',topic:'x'},'Just one paragraph.'),/didn’t have slides/);
  const sheet=buildDeliverable({format:'xlsx',topic:'budget with totals'},'## Budget\n\n| Item | Cost |\n|---|---|\n| Rent | 800 |\n| Food | 300 |');
  assert.match(sheet.detail,/1 sheet, 4 formulas/);assert.match(extractDocumentText('.xlsx',sheet.data),/Sheet: Budget\nItem\tCost\nRent\t800/);
  assert.throws(()=>buildDeliverable({format:'xlsx',topic:'x'},'No table here.'),/didn’t contain a table/);
  assert.deepEqual(markdownBlocks('- a\n  - b').map(b=>b.level),[0,1]);assert.equal(slidesFromMarkdown('# T\n\nintro\n\n## A\n- x').slides.length,2);
});

test('summary rows, CSV parsing and chart drawing',()=>{
  assert.deepEqual(parseCsv('a;b\n"x;1";2\n'),[['a','b'],['x;1','2']]);assert.deepEqual(parseCsv('a,b\r\n1,"2,5"'),[['a','b'],['1','2,5']]);
  const rows=withSummary([['Region','Q1','Note'],['Athens','4,200','big'],['Patras','1200','small']]);
  assert.deepEqual(rows.at(-4),['Total',{formula:'SUM(B2:B3)'},'']);assert.deepEqual(rows.at(-1),['Max',{formula:'MAX(B2:B3)'},'']);
  const d=chartData([['Region','Q1','Q2'],['Athens',4200,5000],['Patras',1200,1500]]);assert.deepEqual(d.labels,['Athens','Patras']);assert.deepEqual(d.series.map(s=>s.name),['Q1','Q2']);
  const svg=buildChartSvg({title:'Sales <Q>',...d});assert.match(svg,/^<svg/);assert.match(svg,/Sales &lt;Q&gt;/);assert.equal((svg.match(/<rect [^>]*rx="3" fill="#/g)||[]).length,4+2);
  assert.throws(()=>chartData([['a','b'],['x','y']]),/no number columns/);
});

test('spreadsheets and charts from a CSV are saved as new files beside it',async t=>{
  const temp=makeTempDir('office');t.after(()=>removeTempDir(temp));
  const root=path.join(temp,'Work');await fs.mkdir(root);await fs.writeFile(path.join(root,'sales.csv'),'Region,Q1,Q2\nAthens,4200,5000\nPatras,1200,1500\n');
  const data=new Map(),access=new FolderAccess({load:async id=>structuredClone(data.get(id)||null),save:async(id,v)=>data.set(id,structuredClone(v))});
  await access.connect('local',{root,name:'Work',mode:'create'});const trashed=[];
  const rendered=[];const ops=new FileOperations({access,trash:async f=>{trashed.push(f);await fs.rm(f);},renderChart:async(svg,size)=>{rendered.push(size);return Buffer.from('PNGDATA');}});
  let r=await ops.run('local',{type:'files',op:'spreadsheet',name:'sales.csv'});
  assert.match(r.message,/Made “sales\.xlsx” from sales\.csv: 2 rows, with Total, Average, Min and Max formulas/);validateActionResult('files',r,{type:'files',op:'spreadsheet',name:'sales.csv'});
  assert.match(extractDocumentText('.xlsx',await fs.readFile(path.join(root,'sales.xlsx'))),/Athens\t4200\t5000/);
  r=await ops.run('local',{type:'files',op:'spreadsheet',name:'sales.csv'});assert.match(r.message,/sales \(2\)\.xlsx/,'never replaces');
  r=await ops.run('local',{type:'files',op:'chart',name:'sales.csv'});assert.match(r.message,/bar chart of Q1, Q2 by 2 rows\. Saved as “sales chart\.png”/);
  assert.equal((await fs.readFile(path.join(root,'sales chart.png'))).toString(),'PNGDATA');assert.deepEqual(rendered,[{width:1200,height:720}]);
  await ops.run('local',{type:'files',op:'undo'});assert.match(trashed[0],/sales chart\.png$/);
  await assert.rejects(ops.run('local',{type:'files',op:'chart',name:'notes.txt'}),/CSV or TSV/);
});

test('notes written into the request are the whole source: no earlier chat, no invented facts',()=>{
  const {deliverablePrompt}=require('../src/core/deliverables.cjs');
  const inline=deliverablePrompt({type:'deliverable',format:'docx',topic:'these notes: kickoff on 3 March, budget 12,000 euros, Anna leads design'});
  assert.equal(inline.selfContained,true);assert.match(inline.text,/Use only the notes given here/);assert.doesNotMatch(inline.text,/conversation so far/);
  const topic=deliverablePrompt({type:'deliverable',format:'pptx',topic:'solar power for homes'});
  assert.equal(topic.selfContained,undefined);
});
