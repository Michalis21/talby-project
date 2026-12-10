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

test('preview and compare requests name their files, in English and Greek',()=>{
  const {documentPreview,documentCompare}=require('../src/core/document-ask.cjs');void documentPreview;void documentCompare;
  const cases=[
    ['Show me what’s inside report.pdf',{op:'preview',name:'report.pdf'}],
    ["Show me what's inside Q3 Report.PDF from Work",{op:'preview',name:'Q3 Report.PDF',folder:'Work'}],
    ['Preview budget.xlsx',{op:'preview',name:'budget.xlsx'}],
    ['Read notes.md',{op:'preview',name:'notes.md'}],
    ['Δείξε μου τι έχει το Αναφορά.pdf',{op:'preview',name:'Αναφορά.pdf'}],
    ['Compare draft.docx and final.docx',{op:'compare',name:'draft.docx',other:'final.docx'}],
    ['What changed between plan v1.txt and plan v2.txt?',{op:'compare',name:'plan v1.txt',other:'plan v2.txt'}],
    ['Compare a.csv with b.csv in Work',{op:'compare',name:'a.csv',other:'b.csv',folder:'Work'}],
    ['Σύγκρινε το a.docx με το b.docx',{op:'compare',name:'a.docx',other:'b.docx'}],
  ];
  for(const [text,want] of cases)assert.deepEqual(parseIntent(text),{type:'document-ask',...want},text);
  // No file named: ask for it instead of letting the AI guess.
  assert.match(parseIntent('Show me what\'s inside this PDF.').message,/Which file\?/);
  assert.match(parseIntent('Compare these two versions and tell me what changed.').message,/Which two files\?/);
  assert.equal(parseIntent('What is in budget.xlsx?').op,'summarize');
  assert.equal(parseIntent('Read report.csv from "Smoke Project"').type,'folder-read');
  assert.throws(()=>validateDocumentAsk({type:'document-ask',op:'compare',name:'a.txt'}));
  assert.throws(()=>validateDocumentAsk({type:'document-ask',op:'compare',name:'a.txt',other:'../b.txt'}));
});

test('a preview shows what the file is and its opening, without AI',()=>{
  const {documentPreview}=require('../src/core/document-ask.cjs');
  const r=documentPreview({name:'a.pdf',folder:'Work',relative:'Reports/a.pdf',size:34000,document:'pdf',text:'Quarterly report\n\n'+'Sales grew in every region. '.repeat(80)});
  assert.match(r.message,/^a\.pdf · PDF · 33 KB · [\d,]+ words in Work › Reports\n\nQuarterly report/);
  assert.match(r.message,/more words\. Say “Summarize a\.pdf” for a summary\.\)$/);assert.equal(r.evidence.state,'verified');
  assert.ok(r.message.length<1300);
  const short=documentPreview({name:'n.txt',folder:'Work',relative:'n.txt',size:5,text:'Hello'});
  assert.equal(short.message,'n.txt · text file · 5 bytes · 1 word in Work\n\nHello');
  assert.match(documentPreview({name:'s.pdf',size:10,text:''}).message,/no text I can read \(it may be a scanned PDF\)/);
});

test('comparing two documents lists changed, added and removed lines',()=>{
  const {documentCompare,diffLines}=require('../src/core/document-ask.cjs');
  const r=documentCompare({name:'v1.txt',size:1,text:'Intro\nPrice is 10 euro.\nOld line\nEnd'},{name:'v2.txt',size:2,text:'Intro\nPrice is 12 euro.\nEnd\nNew closing line'});
  assert.equal(r.message,'From v1.txt to v2.txt: 3 differences (1 changed, 1 added, 1 removed), 2 lines the same.\n1. Changed: “Price is 10 euro.” → “Price is 12 euro.”\n2. Removed: “Old line”\n3. Added: “New closing line”');
  assert.match(documentCompare({name:'a.docx',size:1,text:'Same\ntext'},{name:'b.docx',size:2,text:'Same \n text'}).message,/same text \(2 lines checked\)\. The files differ only in formatting/);
  assert.match(documentCompare({name:'a.pdf',size:1,text:''},{name:'b.pdf',size:1,text:'x'}).message,/a\.pdf has no text/);
  // Long changed lines show just the differing words with a little context.
  const base='The supplier will deliver all ordered goods to the main warehouse within thirty days of the signed purchase order, and any delay must be reported in writing to the buyer.';
  const msg=documentCompare({name:'a.txt',size:1,text:base},{name:'b.txt',size:1,text:base.replace('thirty','fourteen')}).message;
  assert.match(msg,/Changed: “… main warehouse within thirty days of the …” → “… main warehouse within fourteen days of the …”/);
  // Many changes are capped, and large inputs stay fast.
  const many=documentCompare({name:'a.txt',size:1,text:Array.from({length:40},(_,i)=>'a'+i).join('\n')},{name:'b.txt',size:1,text:Array.from({length:40},(_,i)=>'b'+i).join('\n')}).message;
  assert.match(many,/40 differences \(40 changed\)/);assert.match(many,/…and 25 more\.$/);
  const big=Array.from({length:3000},(_,i)=>'line '+i),t=performance.now();
  const d=diffLines(big,big.map((l,i)=>i%500===0?l+' edited':l));assert.equal(d.changes.length,6);assert.ok(performance.now()-t<1000);
});

test('a computed file preview or comparison is routed as a local control, not an unknown tool',()=>{
  const {routeMetadata}=require('../src/core/request-routing.cjs');
  assert.deepEqual(routeMetadata({type:'document-result',result:{message:'x',kind:'file'}},{}),{route:'control',category:'control',reason:'local-control'});
});
test('a summary length is a length, not a folder',()=>{
  const {parseIntent}=require('../src/core/intent.cjs');const {documentPrompt}=require('../src/core/document-ask.cjs');
  assert.deepEqual(parseIntent('Summarize notes.txt in five sentences.'),{type:'document-ask',op:'summarize',name:'notes.txt',length:{count:5,unit:'sentence'}});
  assert.deepEqual(parseIntent('Summarize report.pdf in 3 bullet points').length,{count:3,unit:'bullet point'});
  assert.equal(parseIntent('Summarize report.pdf in Projects').folder,'Projects');
  assert.match(documentPrompt({op:'summarize',length:{count:2,unit:'sentence'}},{name:'a.txt',text:'Hello there.'}).text,/in 2 sentences/);
});
test('a summary keeps to the number of sentences asked for',()=>{
  const {limitSentences,documentPrompt}=require('../src/core/document-ask.cjs');
  assert.equal(limitSentences('One. Two! Three?',2),'One. Two!');
  assert.equal(limitSentences('One. Two.',2),'One. Two.');
  assert.equal(limitSentences('- a\n- b',1),'- a\n- b');
  assert.equal(documentPrompt({op:'summarize',length:{count:2,unit:'sentence'}},{name:'a.txt',text:'Hello there.'}).sentenceLimit,2);
});
