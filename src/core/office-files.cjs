'use strict';
// Word, Excel and PowerPoint files written directly as Office Open XML, with no outside
// library. Content comes in as simple Markdown (headings, paragraphs, lists, tables) or as
// rows of cells. Spreadsheet formulas are limited to a safe set of functions so a file Talby
// makes can never fetch data, open links or run commands when it is opened.
const {writeZip}=require('./zip.cjs');

const esc=s=>String(s??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const XML='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const zip=(files,now)=>writeZip(Object.entries(files).map(([name,text])=>({name,data:Buffer.from(text,'utf8'),mtime:now})));
const core=(title,now)=>XML+`<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(title)}</dc:title><dc:creator>Talby</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${new Date(now).toISOString().replace(/\.\d+Z$/,'Z')}</dcterms:created></cp:coreProperties>`;
const RELS_NS='http://schemas.openxmlformats.org/package/2006/relationships';
const OFFDOC='http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument';
const CORE_REL='http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties';

// ---- Markdown -----------------------------------------------------------------
// Inline **bold**, *italic* and `code` become runs: [{text,bold,italic,code}]
function runs(text){
  const out=[];const re=/(\*\*([^*]+)\*\*|__([^_]+)__|\*([^*\s][^*]*)\*|_([^_\s][^_]*)_|`([^`]+)`|\[([^\]]+)\]\([^)]+\))/g;let last=0,m;
  const s=String(text||'');
  while((m=re.exec(s))){if(m.index>last)out.push({text:s.slice(last,m.index)});
    if(m[2]||m[3])out.push({text:m[2]||m[3],bold:true});else if(m[4]||m[5])out.push({text:m[4]||m[5],italic:true});else if(m[6])out.push({text:m[6],code:true});else out.push({text:m[7]});last=re.lastIndex;}
  if(last<s.length)out.push({text:s.slice(last)});
  return out.filter(r=>r.text);
}
const plain=text=>runs(text).map(r=>r.text).join('');
function splitRow(line){return line.trim().replace(/^\||\|$/g,'').split('|').map(c=>c.trim());}
// Blocks: {type:'heading',level,text} | {type:'para',text} | {type:'bullet'|'number',level,text} | {type:'table',rows} | {type:'code',text}
function markdownBlocks(md){
  const lines=String(md||'').replace(/\r\n?/g,'\n').split('\n');const out=[];let para=[];
  const flush=()=>{if(para.length){out.push({type:'para',text:para.join(' ')});para=[];}};
  for(let i=0;i<lines.length;i++){
    const line=lines[i];let m;
    if(/^\s*```/.test(line)){flush();const body=[];for(i++;i<lines.length&&!/^\s*```/.test(lines[i]);i++)body.push(lines[i]);out.push({type:'code',text:body.join('\n')});continue;}
    if(!line.trim()){flush();continue;}
    if((m=/^(#{1,6})\s+(.*?)\s*#*$/.exec(line))){flush();out.push({type:'heading',level:m[1].length,text:m[2]});continue;}
    if(/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(line)){flush();out.push({type:'rule'});continue;}
    if(/^\s*\|.*\|\s*$/.test(line)&&i+1<lines.length&&/^\s*\|?\s*:?-{2,}/.test(lines[i+1])){
      flush();const rows=[splitRow(line)];i++;
      while(i+1<lines.length&&/^\s*\|.*\|\s*$/.test(lines[i+1])){i++;rows.push(splitRow(lines[i]));}
      out.push({type:'table',rows});continue;}
    if((m=/^(\s*)[-*•+]\s+(.*)$/.exec(line))){flush();out.push({type:'bullet',level:Math.min(2,Math.floor(m[1].length/2)),text:m[2]});continue;}
    if((m=/^(\s*)\d{1,3}[.)]\s+(.*)$/.exec(line))){flush();out.push({type:'number',level:Math.min(2,Math.floor(m[1].length/2)),text:m[2]});continue;}
    para.push(line.trim());
  }
  flush();return out;
}

// ---- Word ---------------------------------------------------------------------
function wRuns(text,extra=''){
  return runs(text).map(r=>`<w:r><w:rPr>${extra}${r.bold?'<w:b/>':''}${r.italic?'<w:i/>':''}${r.code?'<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>':''}</w:rPr><w:t xml:space="preserve">${esc(r.text)}</w:t></w:r>`).join('');
}
function makeDocx(md,{title='Document',now=Date.now()}={}){
  const blocks=markdownBlocks(md);let body='';
  for(const b of blocks){
    if(b.type==='heading')body+=`<w:p><w:pPr><w:pStyle w:val="${b.level===1?'Title':'Heading'+Math.min(3,b.level-1||1)}"/></w:pPr>${wRuns(b.text)}</w:p>`;
    else if(b.type==='para')body+=`<w:p>${wRuns(b.text)}</w:p>`;
    else if(b.type==='bullet'||b.type==='number')body+=`<w:p><w:pPr><w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="${b.level}"/><w:numId w:val="${b.type==='bullet'?1:2}"/></w:numPr></w:pPr>${wRuns(b.text)}</w:p>`;
    else if(b.type==='code')body+=b.text.split('\n').map(l=>`<w:p><w:pPr><w:pStyle w:val="Code"/></w:pPr><w:r><w:t xml:space="preserve">${esc(l)}</w:t></w:r></w:p>`).join('');
    else if(b.type==='rule')body+='<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="C9D2CC"/></w:pBdr></w:pPr></w:p>';
    else if(b.type==='table'){
      const cols=Math.max(...b.rows.map(r=>r.length));const w=Math.floor(9000/cols);
      body+=`<w:tbl><w:tblPr><w:tblStyle w:val="TalbyTable"/><w:tblW w:w="5000" w:type="pct"/></w:tblPr><w:tblGrid>${'<w:gridCol w:w="'+w+'"/>'.repeat(cols)}</w:tblGrid>`+
        b.rows.map((row,ri)=>`<w:tr>${Array.from({length:cols},(_,ci)=>`<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${ri===0?'<w:shd w:val="clear" w:color="auto" w:fill="E8EFEA"/>':''}</w:tcPr><w:p>${wRuns(row[ci]||'',ri===0?'<w:b/>':'')}</w:p></w:tc>`).join('')}</w:tr>`).join('')+'</w:tbl><w:p/>';
    }
  }
  const lvl=(n,fmt,text)=>`<w:lvl w:ilvl="${n}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720+n*360}" w:hanging="360"/></w:pPr></w:lvl>`;
  const W='xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  return zip({
    '[Content_Types].xml':XML+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>',
    '_rels/.rels':XML+`<Relationships xmlns="${RELS_NS}"><Relationship Id="rId1" Type="${OFFDOC}" Target="word/document.xml"/><Relationship Id="rId2" Type="${CORE_REL}" Target="docProps/core.xml"/></Relationships>`,
    'word/_rels/document.xml.rels':XML+`<Relationships xmlns="${RELS_NS}"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/></Relationships>`,
    'word/document.xml':XML+`<w:document ${W}><w:body>${body||'<w:p/>'}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1300" w:bottom="1440" w:left="1300" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`,
    'word/styles.xml':XML+`<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:color w:val="1F2A24"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="288" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`+
      '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>'+
      '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="240"/></w:pPr><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:sz w:val="48"/><w:color w:val="1E3A34"/></w:rPr></w:style>'+
      [1,2,3].map(n=>`<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="${360-n*60}" w:after="100"/><w:outlineLvl w:val="${n-1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${36-n*4}"/><w:color w:val="2F5D50"/></w:rPr></w:style>`).join('')+
      '<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="60"/></w:pPr></w:style>'+
      '<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0"/></w:pPr><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="20"/></w:rPr></w:style>'+
      '<w:style w:type="table" w:styleId="TalbyTable"><w:name w:val="Talby Table"/><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:color="C9D2CC"/><w:left w:val="single" w:sz="4" w:color="C9D2CC"/><w:bottom w:val="single" w:sz="4" w:color="C9D2CC"/><w:right w:val="single" w:sz="4" w:color="C9D2CC"/><w:insideH w:val="single" w:sz="4" w:color="C9D2CC"/><w:insideV w:val="single" w:sz="4" w:color="C9D2CC"/></w:tblBorders><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>',
    'word/numbering.xml':XML+`<w:numbering ${W}><w:abstractNum w:abstractNumId="0">${[0,1,2].map(n=>lvl(n,'bullet',['•','◦','▪'][n])).join('')}</w:abstractNum><w:abstractNum w:abstractNumId="1">${[0,1,2].map(n=>lvl(n,['decimal','lowerLetter','lowerRoman'][n],`%${n+1}.`)).join('')}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num></w:numbering>`,
    'docProps/core.xml':core(title,now),
  },now);
}

// ---- Excel --------------------------------------------------------------------
const SAFE_FUNCTIONS=new Set(['SUM','AVERAGE','MIN','MAX','COUNT','COUNTA','ROUND','IF','ABS','MEDIAN','SUMIF','COUNTIF','AVERAGEIF','PRODUCT','IFERROR','AND','OR','NOT','LEN','UPPER','LOWER','CONCAT','TODAY']);
// Returns the formula without "=" when it only uses safe functions, cell references and arithmetic.
function safeFormula(text){
  const f=String(text||'').trim().replace(/^=/,'');
  if(!f||f.length>400)return null;
  const stripped=f.replace(/"[^"]{0,80}"/g,'""');
  // No sheet or file references (!, [ ]), no DDE (|), no names or other characters.
  if(/[^A-Za-z0-9_.,:+\-*/^()<>=&%" ]/.test(stripped))return null;
  for(const m of stripped.matchAll(/([A-Za-z_][A-Za-z0-9_.]*)\s*\(/g))if(!SAFE_FUNCTIONS.has(m[1].toUpperCase()))return null;
  for(const m of stripped.matchAll(/[A-Za-z_][A-Za-z0-9_.]*/g)){const w=m[0];if(SAFE_FUNCTIONS.has(w.toUpperCase())||/^[A-Z]{1,3}\d{1,7}$/i.test(w)||/^(?:TRUE|FALSE)$/i.test(w))continue;return null;}
  return f;
}
const colName=n=>{let s='';n++;while(n>0){const r=(n-1)%26;s=String.fromCharCode(65+r)+s;n=Math.floor((n-1)/26);}return s;};
const numberLike=v=>typeof v==='number'?v:(typeof v==='string'&&/^\s*[-+]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?\s*%?\s*$/.test(v)?(v.includes('%')?Number(v.replace(/[,%\s]/g,''))/100:Number(v.replace(/[,\s]/g,''))):null);
// sheets: [{name, rows:[[cell]]}], cell: string | number | {formula} ; first row is a header.
function makeXlsx(sheets,{title='Workbook',now=Date.now()}={}){
  const list=sheets.slice(0,20).map((s,i)=>({name:String(s.name||`Sheet${i+1}`).replace(/[\\/?*[\]:]/g,' ').slice(0,31)||`Sheet${i+1}`,rows:s.rows.slice(0,10000)}));
  const files={
    '[Content_Types].xml':XML+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+list.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')+'<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>',
    '_rels/.rels':XML+`<Relationships xmlns="${RELS_NS}"><Relationship Id="rId1" Type="${OFFDOC}" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="${CORE_REL}" Target="docProps/core.xml"/></Relationships>`,
    'xl/workbook.xml':XML+'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'+list.map((s,i)=>`<sheet name="${esc(s.name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')+'</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>',
    'xl/_rels/workbook.xml.rels':XML+`<Relationships xmlns="${RELS_NS}">`+list.map((_,i)=>`<Relationship Id="rId${i+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')+`<Relationship Id="rId${list.length+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml':XML+'<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.##"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FF1E3A34"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8EFEA"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top style="thin"><color rgb="FF9FB3A8"/></top><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyNumberFormat="1"/></cellXfs></styleSheet>',
    'docProps/core.xml':core(title,now),
  };
  let formulas=0,refused=0;
  list.forEach((sheet,si)=>{
    const cols=Math.min(200,Math.max(1,...sheet.rows.map(r=>r.length)));
    const widths=Array.from({length:cols},(_,c)=>Math.min(60,Math.max(8,...sheet.rows.map(r=>String(r[c]?.formula??r[c]??'').length+2))));
    const rows=sheet.rows.map((row,ri)=>`<row r="${ri+1}">`+row.slice(0,cols).map((cell,ci)=>{
      const ref=colName(ci)+(ri+1),total=row[0]&&/^(?:total|sum|average|mean|min|max|σύνολο|μέσος όρος)/i.test(String(row[0]));
      const style=ri===0?1:total?3:2;
      if(cell&&typeof cell==='object'&&'formula' in cell){const f=safeFormula(cell.formula);if(f){formulas++;return `<c r="${ref}" s="${ri===0?1:3}"><f>${esc(f)}</f></c>`;}refused++;return `<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${esc(String(cell.formula))}</t></is></c>`;}
      const n=ri===0?null:numberLike(cell);
      if(n!==null&&Number.isFinite(n))return `<c r="${ref}" s="${style}"><v>${n}</v></c>`;
      if(cell==null||cell==='')return '';
      return `<c r="${ref}" t="inlineStr" s="${ri===0?1:total?3:0}"><is><t xml:space="preserve">${esc(String(cell).slice(0,32000))}</t></is></c>`;
    }).join('')+'</row>').join('');
    files[`xl/worksheets/sheet${si+1}.xml`]=XML+`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows}</sheetData></worksheet>`;
  });
  return {data:zip(files,now),formulas,refused};
}
// Adds Total / Average / Min / Max rows with formulas under every numeric column.
function withSummary(rows){
  if(rows.length<2)return rows;
  const header=rows[0],body=rows.slice(1),cols=header.length,last=rows.length;
  const numeric=Array.from({length:cols},(_,c)=>c>0&&body.filter(r=>numberLike(r[c])!==null).length>=Math.max(1,body.length*0.6));
  if(!numeric.some(Boolean))return rows;
  const line=(label,fn)=>[label,...Array.from({length:cols-1},(_,i)=>numeric[i+1]?{formula:`${fn}(${colName(i+1)}2:${colName(i+1)}${last})`}:'')];
  return [...rows,[],line('Total','SUM'),line('Average','AVERAGE'),line('Min','MIN'),line('Max','MAX')];
}
// Markdown tables (or CSV text) -> sheets. Cells starting with "=" become formulas.
function tablesFromText(text){
  const sheets=[];let heading='';
  for(const b of markdownBlocks(text)){if(b.type==='heading')heading=plain(b.text);if(b.type==='table')sheets.push({name:heading||`Sheet${sheets.length+1}`,rows:b.rows.map(r=>r.map(c=>{const v=plain(c);return /^=/.test(v)?{formula:v}:v;}))});}
  return sheets;
}
function parseCsv(text){
  const rows=[];let row=[],cell='',q=false;const s=String(text||'').replace(/^﻿/,'');
  const sep=(s.split('\n')[0].match(/\t/g)||[]).length>(s.split('\n')[0].match(/,/g)||[]).length?'\t':(s.split('\n')[0].match(/;/g)||[]).length>(s.split('\n')[0].match(/,/g)||[]).length?';':',';
  for(let i=0;i<s.length;i++){const c=s[i];
    if(q){if(c==='"'&&s[i+1]==='"'){cell+='"';i++;}else if(c==='"')q=false;else cell+=c;continue;}
    if(c==='"')q=true;else if(c===sep){row.push(cell);cell='';}else if(c==='\n'||c==='\r'){if(c==='\r'&&s[i+1]==='\n')i++;row.push(cell);rows.push(row);row=[];cell='';}else cell+=c;
    if(rows.length>10000)break;}
  if(cell||row.length){row.push(cell);rows.push(row);}
  return rows.filter(r=>r.some(c=>c.trim()));
}

// ---- PowerPoint ---------------------------------------------------------------
// Markdown: "# Deck title", then "## Slide title" with bullets under it.
function slidesFromMarkdown(md){
  const slides=[];let deck='',cur=null;
  for(const b of markdownBlocks(md)){
    if(b.type==='heading'&&b.level===1&&!deck&&!slides.length){deck=plain(b.text);continue;}
    if(b.type==='heading'){cur={title:plain(b.text),bullets:[]};slides.push(cur);continue;}
    if(!cur){cur={title:deck||'Overview',bullets:[]};slides.push(cur);}
    if(b.type==='bullet'||b.type==='number')cur.bullets.push({text:plain(b.text),level:b.level});
    else if(b.type==='para')cur.bullets.push({text:plain(b.text),level:0});
    else if(b.type==='table')b.rows.forEach(r=>cur.bullets.push({text:r.map(plain).join(' · '),level:0}));
  }
  return {title:deck||slides[0]?.title||'Presentation',slides:slides.filter(s=>s.title||s.bullets.length).slice(0,60)};
}
function makePptx({title,slides},{now=Date.now()}={}){
  const P='xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
  const W=12192000,H=6858000;
  const deck=[{title,subtitle:new Date(now).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'}),cover:true},...slides];
  const text=(t,{size,bold,color='1F2A24',font})=>`<a:r><a:rPr lang="en-US" sz="${size}"${bold?' b="1"':''} dirty="0"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill>${font?`<a:latin typeface="${font}"/>`:''}</a:rPr><a:t>${esc(t)}</a:t></a:r>`;
  const shape=(id,name,x,y,w,h,paras)=>`<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr wrap="square" anchor="t"><a:normAutofit/></a:bodyPr><a:lstStyle/>${paras}</p:txBody></p:sp>`;
  const bg='<p:bg><p:bgPr><a:solidFill><a:srgbClr val="F6F4EE"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>';
  const band=`<p:sp><p:nvSpPr><p:cNvPr id="9" name="Band"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${W}" cy="120000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="2F5D50"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr></p:sp>`;
  const slideXml=s=>XML+`<p:sld ${P}><p:cSld>${bg}<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${band}`+
    (s.cover?shape(2,'Title',700000,2300000,W-1400000,1400000,`<a:p>${text(s.title,{size:4400,color:'1E3A34',font:'Georgia'})}</a:p>`)+shape(3,'Subtitle',700000,3800000,W-1400000,600000,`<a:p>${text(s.subtitle,{size:1800,color:'5A6B62'})}</a:p>`)
      :shape(2,'Title',600000,420000,W-1200000,900000,`<a:p>${text(s.title,{size:3000,bold:true,color:'1E3A34',font:'Georgia'})}</a:p>`)+
       shape(3,'Body',600000,1450000,W-1200000,H-2000000,(s.bullets.length?s.bullets.slice(0,12):[{text:' ',level:0}]).map(b=>`<a:p><a:pPr marL="${342900+b.level*342900}" indent="-285750"><a:spcBef><a:spcPts val="600"/></a:spcBef><a:buFont typeface="Arial"/><a:buChar char="${b.level?'–':'•'}"/></a:pPr>${text(b.text,{size:b.level?1600:2000})}</a:p>`).join('')))+
    '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>';
  const theme=XML+`<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Talby"><a:themeElements><a:clrScheme name="Talby"><a:dk1><a:srgbClr val="1F2A24"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="1E3A34"/></a:dk2><a:lt2><a:srgbClr val="F6F4EE"/></a:lt2><a:accent1><a:srgbClr val="2F5D50"/></a:accent1><a:accent2><a:srgbClr val="6E9A8B"/></a:accent2><a:accent3><a:srgbClr val="7FA6C9"/></a:accent3><a:accent4><a:srgbClr val="C9A66B"/></a:accent4><a:accent5><a:srgbClr val="9FB3A8"/></a:accent5><a:accent6><a:srgbClr val="5A6B62"/></a:accent6><a:hlink><a:srgbClr val="2F5D50"/></a:hlink><a:folHlink><a:srgbClr val="5A6B62"/></a:folHlink></a:clrScheme><a:fontScheme name="Talby"><a:majorFont><a:latin typeface="Georgia"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Talby"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
  const files={
    '[Content_Types].xml':XML+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>'+deck.map((_,i)=>`<Override PartName="/ppt/slides/slide${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join('')+'<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>',
    '_rels/.rels':XML+`<Relationships xmlns="${RELS_NS}"><Relationship Id="rId1" Type="${OFFDOC}" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="${CORE_REL}" Target="docProps/core.xml"/></Relationships>`,
    'ppt/presentation.xml':XML+`<p:presentation ${P} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${deck.map((_,i)=>`<p:sldId id="${256+i}" r:id="rId${i+3}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${W}" cy="${H}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
    'ppt/_rels/presentation.xml.rels':XML+`<Relationships xmlns="${RELS_NS}"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>`+deck.map((_,i)=>`<Relationship Id="rId${i+3}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i+1}.xml"/>`).join('')+'</Relationships>',
    'ppt/slideMasters/slideMaster1.xml':XML+`<p:sldMaster ${P}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`,
    'ppt/slideMasters/_rels/slideMaster1.xml.rels':XML+`<Relationships xmlns="${RELS_NS}"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/></Relationships>`,
    'ppt/slideLayouts/slideLayout1.xml':XML+`<p:sldLayout ${P} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`,
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels':XML+`<Relationships xmlns="${RELS_NS}"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>`,
    'ppt/theme/theme1.xml':theme,
    'docProps/core.xml':core(title,now),
  };
  deck.forEach((s,i)=>{files[`ppt/slides/slide${i+1}.xml`]=slideXml(s);files[`ppt/slides/_rels/slide${i+1}.xml.rels`]=XML+`<Relationships xmlns="${RELS_NS}"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/></Relationships>`;});
  return zip(files,now);
}

module.exports={markdownBlocks,runs,plain,makeDocx,makeXlsx,withSummary,tablesFromText,parseCsv,safeFormula,slidesFromMarkdown,makePptx,colName,numberLike,SAFE_FUNCTIONS};
