'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');const zlib=require('node:zlib');
const {extractPdfText,parseCMap}=require('../src/core/pdf-text.cjs');

// Builds a small PDF from object bodies; a body {dict, data, deflate} becomes a stream.
function buildPdf(bodies,{trailer=''}={}){
  let out='%PDF-1.7\n';const offsets=[];
  const parts=[Buffer.from(out,'latin1')];let size=parts[0].length;
  bodies.forEach((b,i)=>{
    offsets.push(size);let chunk;
    if(typeof b==='string')chunk=Buffer.from(`${i+1} 0 obj\n${b}\nendobj\n`,'latin1');
    else{const raw=Buffer.from(b.data,'latin1');const data=b.deflate?zlib.deflateSync(raw):raw;
      chunk=Buffer.concat([Buffer.from(`${i+1} 0 obj\n<<${b.dict||''}${b.deflate?'/Filter/FlateDecode':''}/Length ${data.length}>>\nstream\n`,'latin1'),data,Buffer.from('\nendstream\nendobj\n','latin1')]);}
    parts.push(chunk);size+=chunk.length;
  });
  parts.push(Buffer.from(`trailer\n<</Size ${bodies.length+1}/Root 1 0 R${trailer}>>\n%%EOF\n`,'latin1'));
  return Buffer.concat(parts);
}
const simple=(contents,extra=[])=>buildPdf([
  '<</Type/Catalog/Pages 2 0 R>>',
  `<</Type/Pages/Kids[${contents.map((_,i)=>`${4+i} 0 R`).join(' ')}]/Count ${contents.length}/Resources<</Font<</F1 3 0 R>>>>>>`,
  '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>',
  ...contents.map((_,i)=>`<</Type/Page/Parent 2 0 R/Contents ${4+contents.length+i} 0 R>>`),
  ...contents.map(c=>({data:c,deflate:true})),...extra]);

test('reads a real LibreOffice PDF with Greek, a table and mixed formatting',()=>{
  const r=extractPdfText(fs.readFileSync(path.join(__dirname,'fixtures','report-el-en.pdf')));
  assert.equal(r.pages,1);
  assert.match(r.text,/^Quarterly Report\n/);
  assert.match(r.text,/Revenue grew by 12% in Q3, according to “finance”\./);
  assert.match(r.text,/Θεσσαλονίκη 3,100/);
  assert.match(r.text,/Συμπέρασμα: οι πωλήσεις αυξήθηκαν\./);
});

test('follows the page tree order, inherited resources, and line operators',()=>{
  const pdf=simple(['BT /F1 12 Tf 14 TL 72 700 Td (First page) Tj T* (next line) Tj ET','BT /F1 12 Tf 72 700 Td [(Sec)-20(ond)-400(page)] TJ 0 -14 Td (caf\\351 \\(ok\\)) Tj ET']);
  const r=extractPdfText(pdf);
  assert.equal(r.pages,2);
  assert.equal(r.text,'First page\nnext line\n\nSecond page\ncafé (ok)');
});

test('decodes two-byte fonts through a ToUnicode map',()=>{
  const cmap='/CIDInit /ProcSet findresource begin 12 dict begin begincmap\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n2 beginbfchar\n<0001> <039A>\n<0002> <03B1>\nendbfchar\n1 beginbfrange\n<0003> <0004> <03BB>\nendbfrange\nendcmap end end';
  const pdf=buildPdf([
    '<</Type/Catalog/Pages 2 0 R>>','<</Type/Pages/Kids[3 0 R]/Count 1>>',
    '<</Type/Page/Parent 2 0 R/Resources<</Font<</G 4 0 R>>>>/Contents 6 0 R>>',
    '<</Type/Font/Subtype/Type0/BaseFont/X/ToUnicode 5 0 R>>',{data:cmap,deflate:true},{data:'BT /G 10 Tf <0001000200030002> Tj ET',deflate:true}]);
  assert.equal(extractPdfText(pdf).text,'Καλα');
  const m=parseCMap(cmap);assert.equal(m.bytes,2);assert.equal(m.map.get(4),'μ'.replace('μ','μ'));
});

test('refuses files that are not PDFs, encrypted PDFs, and explains scans',()=>{
  assert.throws(()=>extractPdfText(Buffer.from('hello world')),/not a PDF/);
  assert.throws(()=>extractPdfText(null),/not a PDF/);
  const enc=simple(['BT /F1 12 Tf (secret) Tj ET'],['<</Filter/Standard/V 2/R 3>>']);
  const encrypted=Buffer.from(enc.toString('latin1').replace('/Root 1 0 R','/Root 1 0 R/Encrypt 7 0 R'),'latin1');
  assert.throws(()=>extractPdfText(encrypted),/password-protected or encrypted/);
  const scan=simple(['q 100 0 0 100 0 0 cm /Im1 Do Q']);
  assert.throws(()=>extractPdfText(scan),e=>e.code==='no_text'&&/scan/.test(e.message));
});

test('skips inline images and limits very long text',()=>{
  const pdf=simple(['BI /W 4 /H 4 /BPC 8 /CS /G ID \u0000\u0001(Tj)ÿ EI BT /F1 12 Tf (After image) Tj ET']);
  assert.equal(extractPdfText(pdf).text,'After image');
  const long='BT /F1 12 Tf '+Array.from({length:3000},(_,i)=>`0 -14 Td (${'word '.repeat(20)}${i}) Tj`).join(' ')+' ET';
  const r=extractPdfText(simple([long]));
  assert.ok(r.text.length<=256000+60);assert.match(r.text,/Text limited to 256,000 characters/);
});
