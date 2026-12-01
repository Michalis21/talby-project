'use strict';
const {makeTempDir,removeTempDir}=require('../scripts/safe-temp.cjs');
const test=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {FolderAccess}=require('../src/core/folder-access.cjs');
const {FileOperations}=require('../src/core/file-operations.cjs');
const {parseDocumentAsk,validateDocumentAsk,documentPrompt,BUDGET}=require('../src/core/document-ask.cjs');
const {parseIntent}=require('../src/core/intent.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const PDF=path.join(__dirname,'fixtures','report-el-en.pdf');

test('English and Greek requests to summarize or translate a named document',()=>{
  const cases=[
    ['Summarize report.pdf',{op:'summarize',name:'report.pdf'}],
    ['Summarise the Q3 Report.PDF from "Work"',{op:'summarize',name:'Q3 Report.PDF',folder:'Work'}],
    ['What is in budget.xlsx?',{op:'summarize',name:'budget.xlsx'}],
    ['Translate contract.docx into Greek',{op:'translate',name:'contract.docx',language:'greek'}],
    ['Translate memo.docx from Work into French',{op:'translate',name:'memo.docx',folder:'Work',language:'french'}],
    ['translate notes.md',{op:'translate',name:'notes.md'}],
    ['Σύνοψε το Αναφορά.pdf',{op:'summarize',name:'Αναφορά.pdf'}],
    ['Κάνε μου περίληψη του report.pdf από τον φάκελο Δουλειά',{op:'summarize',name:'report.pdf',folder:'Δουλειά'}],
    ['Μετάφρασε το Συμβόλαιο.pdf στα αγγλικά',{op:'translate',name:'Συμβόλαιο.pdf',language:'english'}],
  ];
  for(const [text,want] of cases){assert.deepEqual(parseIntent(text),{type:'document-ask',...want},text);assert.deepEqual(interpretRequest(text),{type:'document-ask',...want},text);}
  // Other requests keep their meaning.
  assert.equal(parseIntent('Summarize what I copied').type,'clipboard-ask');
  assert.equal(parseIntent('Create a PDF report').type,'report');
  assert.equal(parseIntent('Open report.pdf').type,'files');
  assert.equal(parseIntent('Read report.csv from "Smoke Project"').type,'folder-read');
  assert.equal(parseDocumentAsk('Summarize this article'),null);
  assert.equal(parseDocumentAsk('Translate memo.docx into Klingon')?.type,'clarify');
});

test('document steps are validated strictly',()=>{
  for(const bad of [{type:'document-ask',op:'delete',name:'a.pdf'},{type:'document-ask',op:'summarize',name:'a.exe'},{type:'document-ask',op:'summarize',name:'../a.pdf'},{type:'document-ask',op:'translate',name:'a.pdf',language:'klingon'},{type:'document-ask',op:'summarize',name:'a.pdf',folder:''}])
    assert.throws(()=>validateDocumentAsk(bad),JSON.stringify(bad));
});

test('the AI request carries the document text, and long documents are trimmed with a note',()=>{
  const short=documentPrompt({op:'summarize',name:'a.pdf'},{name:'a.pdf',text:'Revenue grew 12%.'});
  assert.equal(short.type,'ai');assert.ok(short.fromDocument);assert.match(short.text,/Summarize the document "a\.pdf"/);assert.match(short.text,/Revenue grew 12%/);assert.equal(short.note,undefined);
  const paras=Array.from({length:400},(_,i)=>`Section ${i}. This paragraph explains point ${i} in detail. It goes on with more words that a summary does not need, and then it carries on for a while longer so that the paragraph is clearly longer than one line.`).join('\n\n');
  const long=documentPrompt({op:'summarize',name:'big.pdf'},{name:'big.pdf',text:paras});
  assert.ok(long.text.length<BUDGET+400);assert.match(long.text,/Section 0\./);assert.match(long.text,/Section 3\d\d\./,'excerpts reach the end of the document');
  assert.doesNotMatch(long.text,/does not need/);assert.match(long.note,/excerpts from across the whole document/);
  // Translation: target is English for Greek text, Greek otherwise, unless named.
  assert.match(documentPrompt({op:'translate',name:'g.pdf'},{name:'g.pdf',text:'Καλημέρα σε όλους.'}).text,/into English/);
  assert.match(documentPrompt({op:'translate',name:'e.pdf'},{name:'e.pdf',text:'Good morning.'}).text,/into Greek/);
  assert.match(documentPrompt({op:'translate',name:'e.pdf',language:'french'},{name:'e.pdf',text:'Good morning.'}).text,/into French/);
  const lt=documentPrompt({op:'translate',name:'big.pdf'},{name:'big.pdf',text:paras});
  assert.ok(lt.text.length<BUDGET+300);assert.match(lt.note,/translation of the first [\d,]+ characters only/);
  assert.equal(documentPrompt({op:'summarize',name:'x.pdf'},{name:'x.pdf',text:'  '}).type,'clarify');
});

test('a named PDF is found in connected folders, read, and searched',async t=>{
  const temp=makeTempDir('docask');t.after(()=>removeTempDir(temp));
  const root=path.join(temp,'Work');await fs.mkdir(path.join(root,'Reports'),{recursive:true});
  await fs.copyFile(PDF,path.join(root,'Reports','Q3 report.pdf'));await fs.writeFile(path.join(root,'notes.txt'),'nothing here');
  const data=new Map(),access=new FolderAccess({load:async id=>structuredClone(data.get(id)||null),save:async(id,v)=>data.set(id,structuredClone(v))});
  await access.connect('local',{root,name:'Work',mode:'read'});
  const ops=new FileOperations({access});
  const file=await ops.readNamed('local',{name:'Q3 report.pdf'},undefined);
  assert.equal(file.document,'pdf');assert.match(file.text,/Συμπέρασμα: οι πωλήσεις αυξήθηκαν/);
  const ask=documentPrompt({op:'summarize',name:'Q3 report.pdf'},file);assert.match(ask.text,/Θεσσαλονίκη 3,100/);
  await assert.rejects(ops.readNamed('local',{name:'missing.pdf'},undefined),/missing\.pdf|find|isn’t/i);
  const found=await ops.run('local',{type:'files',op:'search',query:'Θεσσαλονίκη'});
  assert.match(found.message,/Q3 report\.pdf/);assert.doesNotMatch(found.message,/PDFs aren’t searched/);
});
