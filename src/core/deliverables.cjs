'use strict';
// "Create a Word document about our Q3 plan", "Make a presentation about solar power",
// "Build a spreadsheet with formulas for my budget": the AI writes the content, then Talby
// turns it into a real .docx, .pptx or .xlsx file and saves it in a connected folder (or
// Documents\Talby documents). The file is read back before Talby says it was saved.
const {makeDocx,makeXlsx,makePptx,slidesFromMarkdown,tablesFromText,withSummary,markdownBlocks,plain,runs}=require('./office-files.cjs');

const fold=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim().replace(/[.!?;]+$/,'').replace(/\s+/g,' ');
const FORMATS=Object.freeze({docx:'Word document',xlsx:'Excel spreadsheet',pptx:'PowerPoint presentation',pdf:'PDF document'});
const VERB=String.raw`(?:please )?(?:create|make|build|write|prepare|draft|produce|generate|put together|design|(?:turn|convert|make) (?:this|these|that|it|the|my|our)(?: [a-z]{1,20}){0,3} (?:in)?to|φτιαξε|δημιουργησε|ετοιμασε|γραψε|κανε)(?: (?:me|μου))?`;
const ART=String.raw`(?:an? |the |one |ενα |μια |μία |το |την )?(?:(?:short|polished|professional|formal|simple|detailed|structured|clean|nice|basic|new|συντομο|συντομη|επαγγελματικο|επαγγελματικη|απλο|απλη|νεο|νεα) ){0,2}`;
const TOPIC=String.raw`(?:\s+(?:about|on|for|using|from|with|of|covering|explaining|that explains|describing|summari[sz]ing|on the topic of|για|με|απο|σχετικα με|που εξηγει)\s+(.{2,300}))?`;
const PDFN=String.raw`(?:pdf(?: file| document| report| guide)?|αρχειο pdf|εγγραφο pdf)`;
const DOC=String.raw`(?:word (?:document|doc|file)|document|doc|docx|memo|report document|εγγραφο(?: word)?|αρχειο word)`;
const DECK=String.raw`(?:presentation|slide ?deck|deck|slideshow|slides|powerpoint(?: presentation| deck| file)?|pptx|παρουσιαση(?: powerpoint)?|διαφανειες)`;
const SHEET=String.raw`(?:spreadsheet|excel (?:file|sheet|spreadsheet|workbook)|excel|workbook|xlsx|υπολογιστικο φυλλο|αρχειο excel|excel)`;

// Compiled once at load (they were rebuilt for every request, 8+ patterns per message).
let FORMAT_PATTERNS,WRITING_VERB;
function compilePatterns(){
  FORMAT_PATTERNS=[['pdf',PDFN],['pptx',DECK],['xlsx',SHEET],['docx',DOC]].map(([format,noun])=>({format,
    direct:new RegExp(`^${VERB}\\s+${ART}${noun}${TOPIC}$`,'i'),
    trailing:new RegExp(`^(.{4,300}?)\\s+(?:as|into|in|to)\\s+(?:an? |ενα |μια )?${noun}$`,'i')}));
  WRITING_VERB=new RegExp(`^${VERB}|^(?:write|summari[sz]e|list|put|γραψε)`,'i');
}
function parseDeliverable(text){
  if(!FORMAT_PATTERNS)compilePatterns();
  const original=String(text||'').trim().replace(/[.!?;]+$/,'');const s=fold(original);let m;
  const topicFrom=(m,i)=>{if(!m[i])return '';const at=s.indexOf(m[i]);return at>=0?original.slice(at,at+m[i].length).trim():m[i];};
  // A local data file is turned into a spreadsheet or chart directly, with no AI.
  if((m=/^(?:turn|convert|make|put)\s+(?:the |my )?(.{1,120}?\.(?:csv|tsv))\s+(?:in)?to\s+(?:an? )?(?:excel(?: file| spreadsheet| workbook)?|spreadsheet|workbook|xlsx)(?: with (?:totals|formulas|a summary))?(?:\s+in\s+(.{1,60}))?$/i.exec(original))||(m=/^(?:make|create|build)\s+(?:an? )?(?:excel(?: file)?|spreadsheet|workbook)\s+(?:from|out of|with)\s+(?:the |my )?(.{1,120}?\.(?:csv|tsv))(?:\s+in\s+(.{1,60}))?$/i.exec(original))||(m=/^(?:μετατρεψε|κανε)\s+(?:το )?(.{1,120}?\.(?:csv|tsv))\s+(?:σε )?(?:excel|υπολογιστικο φυλλο)$/i.exec(s))||(m=/^(?:φτιαξε|δημιουργησε|κανε)(?: μου)?\s+(?:ενα )?(?:υπολογιστικο φυλλο|αρχειο excel|excel)\s+(?:απο|με)\s+(?:το )?(.{1,120}?\.(?:csv|tsv))$/i.exec(s)))
    return {type:'files',op:'spreadsheet',name:topicFrom(m,1),...(m[2]?{folder:m[2].trim()}:{})};
  if((m=/^(?:create|make|draw|build|show me|plot)\s+(?:an? |some )?(?:bar |line )?(?:charts?|graphs?|plots?)(?: that explain| that shows?| of| from| for)\s+(?:the |my )?(?:data in )?(.{1,120}?\.(?:csv|tsv))(?:\s+in\s+(.{1,60}))?$/i.exec(original))||(m=/^(?:chart|graph|plot)\s+(?:the |my )?(.{1,120}?\.(?:csv|tsv))(?:\s+in\s+(.{1,60}))?$/i.exec(original))||(m=/^(?:φτιαξε|κανε)(?: μου)?\s+(?:ενα )?(?:γραφημα|διαγραμμα)\s+(?:απο|για)\s+(?:το )?(.{1,120}?\.(?:csv|tsv))$/i.exec(s)))
    return {type:'files',op:'chart',name:topicFrom(m,1),...(m[2]?{folder:m[2].trim()}:{})};
  // A chart needs real numbers from a file; Talby never draws one from invented data.
  if(/^(?:create|make|draw|build|show me|plot|generate)\s+(?:me )?(?:an? |some )?(?:bar |line |pie )?(?:charts?|graphs?|plots?)\b/i.test(original)||/^(?:φτιαξε|κανε|δημιουργησε)(?: μου)?\s+(?:ενα |μερικα )?(?:γραφημα|γραφηματα|διαγραμμα|διαγραμματα)(?:\s|$)/.test(s))
    return {type:'clarify',message:/[\u0370-\u03ff]/.test(original)?'Από ποιο αρχείο δεδομένων; Πες «Φτιάξε γράφημα από το sales.csv». Το Talby φτιάχνει γραφήματα από αρχεία CSV ή TSV σε συνδεδεμένο φάκελο.':'Which data file? Say “Make a chart from sales.csv”. Talby charts CSV or TSV files in a connected folder.',clarification:{kind:'command'}};
  for(const {format,direct,trailing} of FORMAT_PATTERNS){
    if((m=direct.exec(s))){
      // A PDF of an existing file, chat or answer is the PDF report, not new writing.
      if(format==='pdf'&&(!m[1]||/(?:from|of|απο)\s+\S/.test(s.slice(0,s.length-m[1].length).slice(-6))||/^(?:this|that|the|my|our|αυτο|το|τη|την)\s+(?:file|document|doc|chat|conversation|page|tab|answer|reply|data|results?|αρχειο|συνομιλια|απαντηση)\b|\.[a-z0-9]{2,5}$/i.test(m[1])))continue;
      return {type:'deliverable',format,topic:topicFrom(m,1)};
    }
    if((m=trailing.exec(s))&&WRITING_VERB.test(s))return {type:'deliverable',format,topic:topicFrom(m,1)};
  }
  return null;
}
const MAX_SOURCE=12000;
// Meeting notes get the shape people expect: summary, decisions, then who does what by when.
const MEETING=/\b(?:meetings?|minutes|transcript|stand-?up|call notes)\b|συναντησ|πρακτικ/;
function validateDeliverable(step){
  if(!step||step.type!=='deliverable'||!Object.hasOwn(FORMATS,step.format))throw new Error('Choose a Word, Excel or PowerPoint file.');
  if(typeof step.topic!=='string'||step.topic.length>300)throw new Error('Describe the content in up to 300 characters.');
  if(step.source!==undefined&&(typeof step.source!=='string'||!step.source.trim()||step.source.length>MAX_SOURCE))throw new Error(`Copy up to ${MAX_SOURCE.toLocaleString('en-US')} characters of text for the file.`);
  return {type:'deliverable',format:step.format,topic:step.topic.trim(),...(typeof step.folder==='string'&&step.folder.trim()?{folder:step.folder.trim().slice(0,60)}:{}),...(step.source?{source:step.source}:{})};
}
const wantsFormulas=t=>/formula|total|sum|average|metric|budget|τυπο|συνολο|προυπολογισμ/i.test(fold(t));
// The AI request: content in a shape Talby can turn into the file.
function deliverablePrompt(intent,{greek=false}={}){
  const a=validateDeliverable(intent);const about=a.topic||'what we have been discussing in this conversation';
  const lang=greek?' Write it in Greek.':'';
  let ask={
    pdf:`Write a well-structured document about ${about}.${lang} Use Markdown: start with one "# " title that names the subject, use "## " section headings, short paragraphs, bullet lists, and a table only if it helps. If the request refers to "this", use the conversation so far. Reply with the document only.`,
    docx:`Write a well-structured document about ${about}.${lang} Use Markdown: start with one "# " title, use "## " section headings, short paragraphs, bullet lists, and a table only if it helps. If the request refers to "this" or "these notes", use the conversation so far. Reply with the document only.`,
    pptx:`Write a presentation about ${about}.${lang} Use Markdown: start with one "# " deck title, then 5 to 10 slides, each starting with "## " and the slide title, followed by 3 to 5 short bullet points. If the request refers to "this research", use the conversation so far. Reply with the slides only.`,
    xlsx:`Create spreadsheet data about ${about}.${lang} Reply with one or more Markdown tables (a "## " heading before each becomes the sheet name). The first row of each table is the header. ${wantsFormulas(a.topic)?'Include working formulas where useful, written as Excel formulas starting with "=" (for example =SUM(B2:B6)); use only SUM, AVERAGE, MIN, MAX, COUNT, ROUND and IF with cell references. ':''}Use plain numbers without currency symbols. Reply with the tables only.`,
  }[a.format];
  const meeting=['docx','pdf'].includes(a.format)&&MEETING.test(fold(a.topic))?' Organise it as meeting notes: a short summary, then "## Decisions", then "## Action items" with each task, its owner and its deadline when known.':'';
  // Notes given in the request itself ("…using these notes: kickoff on 3 March…") are the whole source: earlier chat stays out.
  const selfContained=!a.source&&/:\s*\S/.test(a.topic)&&a.topic.length>=20;
  if(selfContained)ask=ask.replace(/ If the request refers to [^.]*use the conversation so far\./,' Use only the notes given here; do not add facts from elsewhere.');
  // Copied notes or a transcript: the file is written from that text only, never invented.
  const source=a.source?' Use only the facts in the text I copied below. Do not invent names, dates, decisions or tasks.\n\n"""\n'+a.source+'\n"""':'';
  if(meeting||source)ask=ask.replace(/ Reply with the [^.]+ only\.$/,m=>meeting+m)+source;
  return {type:'ai',fromDeliverable:true,...(selfContained?{selfContained:true}:{}),deliver:{format:a.format,topic:a.topic,...(a.folder?{folder:a.folder}:{})},text:ask};
}
const safeFileName=s=>String(s||'').replace(/[\\/:*?"<>|\u0000-\u001f]/g,' ').replace(/\s+/g,' ').trim().replace(/^\.+/,'').slice(0,80)||'Talby';
function titleOf(answer,fallback){const h=markdownBlocks(answer).find(b=>b.type==='heading');return plain(h?.text||'')||fallback;}
// Builds the file from the AI's answer. Returns {data, ext, title, detail} or throws.
function buildDeliverable(deliver,answer,{now=Date.now()}={}){
  const fallback=deliver.topic?deliver.topic.charAt(0).toUpperCase()+deliver.topic.slice(1,60):FORMATS[deliver.format];
  const title=titleOf(answer,fallback);
  if(deliver.format==='pdf'){if(!markdownBlocks(answer).length)throw new Error('The answer was empty, so no PDF was made.');return {html:documentHTML(answer,{title}),ext:'.pdf',title,detail:''};}
  if(deliver.format==='docx'){if(!markdownBlocks(answer).length)throw new Error('The answer was empty, so no document was made.');return {data:makeDocx(answer,{title,now}),ext:'.docx',title,detail:''};}
  if(deliver.format==='pptx'){const deck=slidesFromMarkdown(answer);if(deck.slides.length<2)throw new Error('The answer didn’t have slides, so no presentation was made.');return {data:makePptx(deck,{now}),ext:'.pptx',title:deck.title||title,detail:`${deck.slides.length+1} slides`};}
  let sheets=tablesFromText(answer);if(!sheets.length)throw new Error('The answer didn’t contain a table, so no spreadsheet was made.');
  const hasFormula=sheets.some(s=>s.rows.some(r=>r.some(c=>c&&typeof c==='object')));
  if(!hasFormula&&wantsFormulas(deliver.topic))sheets=sheets.map(s=>({...s,rows:withSummary(s.rows)}));
  const x=makeXlsx(sheets,{title,now});
  return {data:x.data,ext:'.xlsx',title,detail:`${sheets.length} ${sheets.length===1?'sheet':'sheets'}${x.formulas?`, ${x.formulas} formulas`:''}${x.refused?` (${x.refused} unsafe formulas kept as text)`:''}`};
}
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const inline=t=>runs(t).map(r=>{let h=esc(r.text);if(r.code)h=`<code>${h}</code>`;if(r.bold)h=`<strong>${h}</strong>`;if(r.italic)h=`<em>${h}</em>`;return h;}).join('');
// A printable page from the AI's Markdown: headings, paragraphs, lists and tables, no scripts or remote content.
function documentHTML(md,{title}){
  const out=[];let list=null;const close=()=>{if(list){out.push(`</${list}>`);list=null;}};
  for(const b of markdownBlocks(md)){
    if(b.type==='bullet'||b.type==='number'){const tag=b.type==='bullet'?'ul':'ol';if(list!==tag){close();out.push(`<${tag}>`);list=tag;}out.push(`<li>${inline(b.text)}</li>`);continue;}
    close();
    if(b.type==='heading')out.push(`<h${Math.min(3,b.level)}>${inline(b.text)}</h${Math.min(3,b.level)}>`);
    else if(b.type==='table')out.push(`<table><thead><tr>${b.rows[0].map(c=>`<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${b.rows.slice(1).map(r=>`<tr>${r.map(c=>`<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
    else out.push(`<p>${inline(b.text||'')}</p>`);
  }
  close();
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'"><title>${esc(title)}</title><style>@page{size:A4;margin:22mm 20mm}body{font:11pt/1.55 "Segoe UI",Arial,sans-serif;color:#1f2a2a}h1{font-size:22pt;color:#1d5c55;margin:0 0 12pt;border-bottom:2px solid #9fd3c7;padding-bottom:6pt}h2{font-size:15pt;color:#1d5c55;margin:18pt 0 6pt}h3{font-size:12.5pt;margin:12pt 0 4pt}p{margin:0 0 8pt}ul,ol{margin:0 0 8pt 18pt;padding:0}li{margin:2pt 0}table{border-collapse:collapse;width:100%;margin:8pt 0 12pt;font-size:10pt}th,td{border:1px solid #c9dcd8;padding:4pt 6pt;text-align:left;vertical-align:top}th{background:#e8f4f1}code{font-family:Consolas,monospace;background:#f1f4f4;padding:0 2pt}</style></head><body>${out.join('')}</body></html>`;
}
module.exports={documentHTML,FORMATS,parseDeliverable,validateDeliverable,deliverablePrompt,buildDeliverable,safeFileName,wantsFormulas};
