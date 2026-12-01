'use strict';
const {makeTempDir,removeTempDir}=require('../scripts/safe-temp.cjs');
// Word and Excel reading in connected folders, with generated files and hostile cases.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),zlib=require('node:zlib');
const {FolderAccess}=require('../src/core/folder-access.cjs');
const {extractDocumentText}=require('../src/core/document-text.cjs');

// Minimal ZIP writer for fixtures (deflate or store), with an optional encryption flag.
function zip(files,{encrypted=false,lie=false}={}){
  const locals=[],centrals=[];let offset=0;
  for(const [name,content] of Object.entries(files)){
    const raw=Buffer.from(content),data=zlib.deflateRawSync(raw),nameBytes=Buffer.from(name);
    const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt16LE(encrypted?1:0,6);local.writeUInt16LE(8,8);local.writeUInt32LE(data.length,18);local.writeUInt32LE(lie?16:raw.length,22);local.writeUInt16LE(nameBytes.length,26);
    const central=Buffer.alloc(46);central.writeUInt32LE(0x02014b50,0);central.writeUInt16LE(20,4);central.writeUInt16LE(20,6);central.writeUInt16LE(encrypted?1:0,8);central.writeUInt16LE(8,10);central.writeUInt32LE(data.length,20);central.writeUInt32LE(lie?16:raw.length,24);central.writeUInt16LE(nameBytes.length,28);central.writeUInt32LE(offset,42);
    locals.push(local,nameBytes,data);centrals.push(central,nameBytes);offset+=30+nameBytes.length+data.length;
  }
  const cd=Buffer.concat(centrals),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(Object.keys(files).length,8);end.writeUInt16LE(Object.keys(files).length,10);end.writeUInt32LE(cd.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...locals,cd,end]);
}
const docx=body=>zip({'[Content_Types].xml':'<Types/>','word/document.xml':`<?xml version="1.0"?><w:document xmlns:w="x"><w:body>${body}</w:body></w:document>`});
const xlsx=()=>zip({'xl/workbook.xml':'<workbook><sheets><sheet name="Πωλήσεις &amp; Q1" sheetId="1" r:id="rId1"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels':'<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
  'xl/sharedStrings.xml':'<sst><si><t>Item</t></si><si><t>Τιμή</t></si><si><r><t>Tea</t></r><r><t xml:space="preserve"> pot</t></r></si></sst>',
  'xl/worksheets/sheet1.xml':'<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="C2"><v>12.5</v></c></row><row r="3"><c r="A3" t="inlineStr"><is><t>Note &lt;b&gt;</t></is></c></row></sheetData></worksheet>'});

test('Word paragraphs, tabs, Greek text and escaped characters are read as plain text',()=>{
  const text=extractDocumentText('.docx',docx('<w:p><w:r><w:t>Μηνιαία αναφορά</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve">Total </w:t></w:r><w:r><w:tab/><w:t>5 &amp; 6 &#x1F422;</w:t></w:r></w:p>'));
  assert.equal(text,'Μηνιαία αναφορά\nTotal \t5 & 6 🐢');
});

test('Excel sheets become tab-separated rows with shared and inline strings in the right columns',()=>{
  assert.equal(extractDocumentText('.xlsx',xlsx()),'Sheet: Πωλήσεις & Q1\nItem\tΤιμή\nTea pot\t\t12.5\nNote <b>');
});

test('hostile or unsupported packages fail closed with a clear message',()=>{
  assert.throws(()=>extractDocumentText('.docx',Buffer.from('not a zip at all')),/not a readable Office document/);
  assert.throws(()=>extractDocumentText('.docx',zip({'word/document.xml':'<w:p/>'},{encrypted:true})),/password protected/);
  assert.throws(()=>extractDocumentText('.docx',zip({'word/document.xml':'<w:p><w:t>'+'A'.repeat(5000)+'</w:t></w:p>'},{lie:true})),/too large or damaged|damaged/);
  assert.throws(()=>extractDocumentText('.docx',docx('<!DOCTYPE x [<!ENTITY e "boom">]><w:p><w:t>&e;</w:t></w:p>')),/unsupported XML/);
  assert.throws(()=>extractDocumentText('.xlsx',docx('<w:p><w:t>x</w:t></w:p>')),/not an Excel workbook/);
  const bomb=zip({'word/document.xml':'<w:p><w:t>'+'0'.repeat(30*1024*1024)+'</w:t></w:p>'});
  assert.ok(bomb.length<200000,'fixture is a high-ratio package');
  assert.throws(()=>extractDocumentText('.docx',bomb),/too large/);
});

test('connected folders read .docx, .xlsx and .pdf through the same scoped path, and a PDF without text says so',async t=>{
  const temp=makeTempDir('document-tests'),root=path.join(temp,'project');await fs.mkdir(root);
  t.after(()=>removeTempDir(temp));
  const data=new Map(),broker=new FolderAccess({load:async id=>structuredClone(data.get(id)||null),save:async(id,value)=>data.set(id,structuredClone(value))});
  await broker.connect('local',{root,name:'Work'});
  await fs.writeFile(path.join(root,'report.docx'),docx('<w:p><w:r><w:t>Hello from Word</w:t></w:r></w:p>'));
  await fs.writeFile(path.join(root,'sales.xlsx'),xlsx());
  await fs.writeFile(path.join(root,'scan.pdf'),'%PDF-1.7');
  const word=await broker.read('local','Work','report.docx');assert.equal(word.text,'Hello from Word');assert.equal(word.document,'docx');
  assert.match((await broker.read('local','Work','sales.xlsx')).text,/^Sheet: Πωλήσεις & Q1\nItem\tΤιμή/);
  await assert.rejects(broker.read('local','Work','scan.pdf'),/no readable text|no pages/);
  await fs.copyFile(path.join(__dirname,'fixtures','report-el-en.pdf'),path.join(root,'report.pdf'));
  const pdf=await broker.read('local','Work','report.pdf');assert.equal(pdf.document,'pdf');assert.match(pdf.text,/Θεσσαλονίκη 3,100/);
  await assert.rejects(broker.create('local','Work','new.docx','text'),/TXT, Markdown/,'creating Office files stays unsupported');
});

test('read requests name Office files in English and Greek, with articles and "in"',()=>{
  const {interpretRequest}=require('../src/core/request-routing.cjs');
  assert.deepEqual(interpretRequest('read report.docx from Work'),{type:'folder-read',folder:'Work',relative:'report.docx'});
  assert.deepEqual(interpretRequest('read sales.xlsx in Work'),{type:'folder-read',folder:'Work',relative:'sales.xlsx'});
  assert.deepEqual(interpretRequest('διάβασε το report.docx από το Work'),{type:'folder-read',folder:'Work',relative:'report.docx'});
  assert.deepEqual(interpretRequest('διάβασε το report.docx από τον φάκελο Work'),{type:'folder-read',folder:'Work',relative:'report.docx'});
  assert.notEqual(interpretRequest('open youtube in chrome').type,'folder-read');
});
