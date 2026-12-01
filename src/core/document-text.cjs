'use strict';
// Read-only text from Word (.docx) and Excel (.xlsx) files without new dependencies.
// Both are ZIP packages of XML. Only named parts are inflated, every size is
// bounded, and XML is scanned with fixed patterns: no DTDs, no entity expansion
// beyond the five predefined entities and numeric references, no external fetches.
const zlib=require('node:zlib');

const MAX_ENTRIES=4000,MAX_PART=8*1024*1024,MAX_TOTAL=24*1024*1024;
const fail=message=>{throw Object.assign(new Error(message),{code:'document-unreadable'});};

function zipEntries(bytes){
  const min=Math.max(0,bytes.length-65557);let eocd=-1;
  for(let i=bytes.length-22;i>=min;i--)if(bytes.readUInt32LE(i)===0x06054b50){eocd=i;break;}
  if(eocd<0)fail('This file is not a readable Office document.');
  const count=bytes.readUInt16LE(eocd+10),size=bytes.readUInt32LE(eocd+12),offset=bytes.readUInt32LE(eocd+16);
  if(count===0xffff||offset===0xffffffff||count>MAX_ENTRIES||offset+size>bytes.length)fail('This Office document is too large or uses an unsupported format.');
  const entries=new Map();let p=offset;
  for(let n=0;n<count;n++){
    if(p+46>bytes.length||bytes.readUInt32LE(p)!==0x02014b50)fail('This Office document is damaged.');
    const flags=bytes.readUInt16LE(p+8),method=bytes.readUInt16LE(p+10),compressed=bytes.readUInt32LE(p+20),uncompressed=bytes.readUInt32LE(p+24);
    const nameLength=bytes.readUInt16LE(p+28),extra=bytes.readUInt16LE(p+30),comment=bytes.readUInt16LE(p+32),local=bytes.readUInt32LE(p+42);
    const name=bytes.subarray(p+46,p+46+nameLength).toString('utf8');
    entries.set(name,{flags,method,compressed,uncompressed,local});
    p+=46+nameLength+extra+comment;
  }
  return entries;
}
function part(bytes,entries,name,budget){
  const entry=entries.get(name);if(!entry)return null;
  if(entry.flags&1)fail('This document is password protected. Open it in Office and save an unprotected copy.');
  if(entry.uncompressed>MAX_PART||entry.uncompressed>budget.left)fail('This Office document is too large to read here.');
  const p=entry.local;if(p+30>bytes.length||bytes.readUInt32LE(p)!==0x04034b50)fail('This Office document is damaged.');
  const start=p+30+bytes.readUInt16LE(p+26)+bytes.readUInt16LE(p+28),data=bytes.subarray(start,start+entry.compressed);
  if(start+entry.compressed>bytes.length)fail('This Office document is damaged.');
  let out;
  if(entry.method===0)out=Buffer.from(data);
  else if(entry.method===8){try{out=zlib.inflateRawSync(data,{maxOutputLength:Math.min(MAX_PART,budget.left)});}catch{fail('This Office document is too large or damaged.');}}
  else fail('This Office document uses an unsupported compression method.');
  if(out.length!==entry.uncompressed)fail('This Office document is damaged.');
  budget.left-=out.length;
  return out.toString('utf8');
}
function decode(text){
  return text.replace(/&(?:#(\d{1,7})|#x([0-9a-fA-F]{1,6})|(amp|lt|gt|quot|apos));/g,(m,dec,hex,name)=>{
    if(name)return {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[name];
    const code=dec?Number(dec):parseInt(hex,16);return code>0&&code<=0x10ffff&&!(code>=0xd800&&code<=0xdfff)?String.fromCodePoint(code):'';
  });
}
function noDoctype(xml){if(/<!DOCTYPE|<!ENTITY/i.test(xml))fail('This document contains unsupported XML declarations.');return xml;}

function docxText(bytes){
  const entries=zipEntries(bytes),budget={left:MAX_TOTAL};
  const xml=part(bytes,entries,'word/document.xml',budget);if(xml===null)fail('This file is not a Word document.');
  noDoctype(xml);
  const paragraphs=[];
  for(const match of xml.matchAll(/<w:p[\s>][\s\S]*?<\/w:p>|<w:p\/>/g)){
    const body=match[0];
    let line='';
    for(const token of body.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\/>|<w:cr\/>/g)){
      if(token[1]!==undefined)line+=decode(token[1]);else line+=token[0]==='<w:tab/>'?'\t':'\n';
    }
    paragraphs.push(line);
  }
  return paragraphs.join('\n').replace(/\n{3,}/g,'\n\n').trim();
}
function cellIndex(ref){const letters=/^([A-Z]{1,3})\d+$/.exec(ref||'')?.[1];if(!letters)return null;let n=0;for(const c of letters)n=n*26+c.charCodeAt(0)-64;return n-1;}
function xlsxText(bytes){
  const entries=zipEntries(bytes),budget={left:MAX_TOTAL};
  const workbook=part(bytes,entries,'xl/workbook.xml',budget);if(workbook===null)fail('This file is not an Excel workbook.');
  const rels=part(bytes,entries,'xl/_rels/workbook.xml.rels',budget)||'';
  const sharedXml=part(bytes,entries,'xl/sharedStrings.xml',budget)||'';
  for(const xml of [workbook,rels,sharedXml])noDoctype(xml);
  const shared=[...sharedXml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m=>[...m[1].matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(t=>decode(t[1])).join(''));
  const targets=new Map([...rels.matchAll(/<Relationship\b[^>]*>/g)].map(m=>[/\bId="([^"]+)"/.exec(m[0])?.[1],/\bTarget="([^"]+)"/.exec(m[0])?.[1]]));
  const sheets=[...workbook.matchAll(/<sheet\b[^>]*>/g)].slice(0,50).map((m,i)=>({name:decode(/\bname="([^"]*)"/.exec(m[0])?.[1]||'Sheet '+(i+1)),target:targets.get(/\br:id="([^"]+)"/.exec(m[0])?.[1])||'worksheets/sheet'+(i+1)+'.xml'}));
  const out=[];
  for(const sheet of sheets){
    const target=sheet.target.replace(/^\/?xl\//,'').replace(/^\//,'');
    if(!/^worksheets\/[A-Za-z0-9_.-]+\.xml$/.test(target))continue;
    const xml=part(bytes,entries,'xl/'+target,budget);if(xml===null)continue;noDoctype(xml);
    const rows=[];
    for(const row of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)){
      const cells=[];
      for(const cell of row[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)){
        const attrs=cell[1],inner=cell[2]||'',index=cellIndex(/\br="([A-Z]+\d+)"/.exec(attrs)?.[1])??cells.length;
        if(index>16383)continue;
        const type=/\bt="([^"]+)"/.exec(attrs)?.[1],raw=/<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
        const value=type==='s'?shared[Number(raw)]??'':type==='inlineStr'?[...inner.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(t=>decode(t[1])).join(''):raw!==undefined?decode(raw):'';
        cells[index]=value.replace(/[\t\r\n]+/g,' ');
      }
      if(cells.length)rows.push(Array.from(cells,v=>v??'').join('\t'));
    }
    out.push('Sheet: '+sheet.name+'\n'+rows.join('\n'));
  }
  if(!out.length)fail('This workbook has no readable sheets.');
  return out.join('\n\n').trim();
}
const {extractPdfText}=require('./pdf-text.cjs');
const DOCUMENT_EXTENSIONS=new Set(['.docx','.xlsx','.pdf']);
function extractDocumentText(extension,bytes){
  const text=extension==='.docx'?docxText(bytes):extension==='.xlsx'?xlsxText(bytes):extension==='.pdf'?extractPdfText(bytes).text:fail('Unsupported document type.');
  if(!text)fail('This document has no readable text.');
  return text;
}
module.exports={extractDocumentText,DOCUMENT_EXTENSIONS};
