'use strict';
const {quoteUntrusted,dataRule}=require('./untrusted.cjs');
// "Summarize report.pdf" / "Translate contract.docx into Greek": Talby reads the named file
// from a connected folder on this PC, then hands its text to the chosen AI with a clear task.
// Requests that are too long for one answer are trimmed honestly and the reply says so.
const {LANGUAGES}=require('./clipboard-tools.cjs');

const BUDGET=5200; // fits the smallest cloud plan and on-device models with room for the task
const EXT='pdf|docx|xlsx|txt|md|csv|tsv|json';
const fold=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
const GREEK_LANG={αγγλικα:'english',ελληνικα:'greek',γερμανικα:'german',γαλλικα:'french',ισπανικα:'spanish',ιταλικα:'italian',πορτογαλικα:'portuguese',ολλανδικα:'dutch',τουρκικα:'turkish',ρωσικα:'russian',κινεζικα:'chinese',ιαπωνικα:'japanese',αραβικα:'arabic'};

// File name with a known document extension, optionally quoted, optionally "in/from <folder>".
const FILE=`["“]?([^"“”\\n]{1,200}?\\.(?:${EXT}))["”]?`;
const FOLDER=`(?:\\s+(?:in|from|στον φακελο|στο φακελο|απο τον φακελο|απο το φακελο|απο το|απο|στο)\\s+["“]?([^"“”\\n]{1,60}?)["”]?(?:\\s+folder)?)?`;
const SUMMARY=new RegExp(`^(?:please\\s+)?(?:summari[sz]e|give me (?:a |the )?summary of|what(?:['’]s| is) in|sum up|συνοψισε|συνοψε|κανε (?:μου )?(?:μια )?περιληψη(?: του| της| για το)?|περιληψη(?: του| της)?|τι λεει)\\s+(?:the |my |this |το |την |τη |του |της )?${FILE}${FOLDER}[.?!]?$`,'i');
// "Show me what's inside report.pdf" / "Δείξε μου τι έχει το report.pdf": an instant look, no AI.
const PREVIEW=new RegExp(`^(?:please\\s+)?(?:(?:show|tell) me what(?:['’]s| is) (?:inside|in)|what(?:['’]s| is) inside|preview|show (?:me )?(?:the )?(?:contents? of|inside of)|peek (?:in|into|at)|read|δειξε (?:μου )?τι (?:εχει|περιεχει|λεει)|τι περιεχει|προεπισκοπηση(?: του| της)?)\\s+(?:the |my |this |το |την |τη |του |της )?${FILE}${FOLDER}[.?!]?$`,'i');
// "Compare draft.docx and final.docx" / "What changed between v1.txt and v2.txt?"
const COMPARE=new RegExp(`^(?:please\\s+)?(?:compare|diff|what(?:['’]s| has)? changed between|what(?:['’]s| is| are) (?:the )?differen(?:ce|ces) between|συγκρινε|τι αλλαξε αναμεσα σ(?:το|την|τα)|ποιες (?:ειναι οι )?διαφορες (?:αναμεσα σ|μεταξυ )(?:το|την|του|της)?)\\s+(?:the |my |το |την |τη )?${FILE}\\s+(?:and|with|to|against|vs\\.?|versus|και|με|προς)\\s+(?:the |my |το |την |τη |του |της )?${FILE}${FOLDER}[.?!]?$`,'i');
// Asked about "this PDF" or "these two versions" with no file name: ask for the names.
const UNNAMED_PREVIEW=/^(?:please\s+)?(?:(?:show|tell) me what(?:['’]s| is) (?:inside|in)|what(?:['’]s| is) inside|preview) (?:this|that|the) (?:pdf|file|document|word file|excel file|spreadsheet)[.?!]?$/i;
const UNNAMED_COMPARE=/^(?:please\s+)?compare (?:these|those|the) two (?:versions|files|documents)(?: and tell me what changed)?[.?!]?$|^what changed between (?:these|those|the) two (?:versions|files|documents)[.?!]?$/i;
const TRANSLATE=new RegExp(`^(?:please\\s+)?(?:translate|μεταφρασε)\\s+(?:the |my |this |το |την |τη )?${FILE}${FOLDER}(?:\\s+(?:in|into|to|σε|στα)\\s+(\\p{L}+))?[.?!]?$`,'iu');

// "Analyze report.csv and identify important patterns": a table, with figures computed on this PC.
const TABLE='csv|tsv|xlsx';
const ANALYZE=new RegExp(`^(?:please\\s+)?(?:analy[sz]e|find (?:the )?(?:patterns|trends) in|what are the (?:main |key |important )?(?:patterns|trends) in|look for (?:patterns|trends) in)\\s+(?:the |my |this )?["“]?([^"“”\\n]{1,200}?\\.(?:${TABLE}))["”]?${FOLDER}(?:,?\\s+and\\s+(?:identify|find|show(?: me)?|tell me|highlight|list)\\s+(?:the |any )?(?:important |key |main |interesting )?(?:patterns|trends|insights|findings))?[.?!]?$`,'iu');
// "Create one brief from notes.txt, report.csv and plan.docx" / "Combine a.txt and b.pdf into one brief".
const NAMES=`((?:["“]?[^"“”\\n,]{1,200}?\\.(?:${EXT})["”]?(?:,\\s*|,?\\s+and\\s+)){1,4}["“]?[^"“”\\n,]{1,200}?\\.(?:${EXT})["”]?)`;
const BRIEF=new RegExp(`^(?:please\\s+)?(?:(?:create|make|write|prepare|put together|give me|draft)\\s+(?:me\\s+)?(?:a |one |a single )?(?:short |combined )?(?:brief|briefing|summary|overview)(?: document| note)?\\s+(?:from|of|combining|that combines|using|based on)\\s+${NAMES}|(?:combine|merge|bring together)\\s+${NAMES}\\s+into\\s+(?:a |one |a single )?(?:short )?(?:brief|briefing|summary|overview))${FOLDER}[.?!]?$`,'iu');
const splitNames=list=>list.split(/,\s*(?:and\s+)?|\s+and\s+/i).map(n=>n.replace(/^["“]|["”]$/g,'').trim()).filter(Boolean);

function language(word){
  if(!word)return null;const w=fold(word);
  if(LANGUAGES[w])return w;if(GREEK_LANG[w])return GREEK_LANG[w];
  return undefined; // a language Talby doesn't list
}
function parseDocumentAsk(text){
  // Match against an accent-free copy of the same length, then take names from the original.
  const original=String(text||'').trim().replace(/\s+/g,' ');
  const clean=original.split('').map(c=>{const f=fold(c);return f.length===1?f:c.toLowerCase().length===1?c.toLowerCase():c;}).join('');
  const pick=(m,i)=>{if(!m||m[i]==null)return null;const at=m.index+m[0].indexOf(m[i]);return original.slice(at,at+m[i].length).trim();};
  if(UNNAMED_PREVIEW.test(clean))return {type:'clarify',message:'Which file? Say its name, for example “Show me what’s inside report.pdf”. I look for it in your connected folders.',clarification:{kind:'command'}};
  if(UNNAMED_COMPARE.test(clean))return {type:'clarify',message:'Which two files? Say both names, for example “Compare draft.docx and final.docx”. I look for them in your connected folders.',clarification:{kind:'command'}};
  let m=COMPARE.exec(clean);
  if(m)return {type:'document-ask',op:'compare',name:pick(m,1),other:pick(m,2),...(m[3]?{folder:pick(m,3)}:{})};
  m=ANALYZE.exec(clean);
  if(m)return {type:'document-ask',op:'analyze',name:pick(m,1),...(m[2]?{folder:pick(m,2)}:{})};
  m=BRIEF.exec(clean);
  if(m){const names=splitNames(pick(m,1)||pick(m,2));return {type:'document-ask',op:'brief',name:names[0],others:names.slice(1),...(m[3]?{folder:pick(m,3)}:{})};}
  m=PREVIEW.exec(clean);
  if(m)return {type:'document-ask',op:'preview',name:pick(m,1),...(m[2]?{folder:pick(m,2)}:{})};
  m=SUMMARY.exec(clean);
  if(m){
    // "Summarize notes.txt in five sentences": a length, not a folder called "five sentences".
    const folder=m[2]?pick(m,2):null,size=folder&&summaryLength(folder);
    return {type:'document-ask',op:'summarize',name:pick(m,1),...(size?{length:size}:folder?{folder}:{})};
  }
  m=TRANSLATE.exec(clean);
  if(m){
    let folder=m[2]?pick(m,2):null,lang=null;
    // "into Greek" can land in the folder slot when no folder is named.
    if(folder&&!m[3]){const parts=/^(.*?)\s*(?:in|into|to|σε|στα)\s+(\p{L}+)$/iu.exec(folder);const asLang=language(folder);if(asLang!==undefined&&asLang){lang=asLang;folder=null;}else if(parts&&language(parts[2])){lang=language(parts[2]);folder=parts[1]||null;}}
    if(m[3]){lang=language(m[3]);if(lang===undefined)return {type:'clarify',message:`I can translate into ${Object.values(LANGUAGES).join(', ')}.`,clarification:{kind:'command'}};}
    return {type:'document-ask',op:'translate',name:pick(m,1),...(folder?{folder}:{}),...(lang?{language:lang}:{})};
  }
  return null;
}
const COUNTS={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,a:1};
const UNITS={sentence:'sentence',sentences:'sentence',bullet:'bullet point',bullets:'bullet point','bullet point':'bullet point','bullet points':'bullet point',point:'bullet point',points:'bullet point',paragraph:'paragraph',paragraphs:'paragraph',line:'line',lines:'line',word:'word',words:'word'};
function summaryLength(text){
  const m=/^(?:about |up to |no more than )?(\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|a)\s+(sentences?|bullets?|bullet points?|points?|paragraphs?|lines?|words?)$/i.exec(String(text).trim());
  if(!m)return null;const count=/^\d/.test(m[1])?Number(m[1]):COUNTS[m[1].toLowerCase()],unit=UNITS[m[2].toLowerCase()];
  return count>=1&&count<=(unit==='word'?300:20)?{count,unit}:null;
}
function validateDocumentAsk(step){
  if(!step||step.type!=='document-ask'||!['summarize','translate','preview','compare','analyze','brief'].includes(step.op))throw new Error('Unsupported document request.');
  if(typeof step.name!=='string'||!new RegExp(`\\.(?:${EXT})$`,'i').test(step.name)||step.name.length>200||/(^|[\\/])\.\.([\\/]|$)/.test(step.name))throw new Error('Name a PDF, Word, Excel or text file.');
  const out={type:'document-ask',op:step.op,name:step.name};
  if(step.op==='compare'){if(typeof step.other!=='string'||!new RegExp(`\\.(?:${EXT})$`,'i').test(step.other)||step.other.length>200||/(^|[\\/])\.\.([\\/]|$)/.test(step.other))throw new Error('Name two PDF, Word, Excel or text files.');out.other=step.other;}
  const fileName=n=>typeof n==='string'&&new RegExp(`\\.(?:${EXT})$`,'i').test(n)&&n.length<=200&&!/(^|[\\/])\.\.([\\/]|$)/.test(n);
  if(step.op==='analyze'&&!new RegExp(`\\.(?:${TABLE})$`,'i').test(step.name))throw new Error('Name a CSV, TSV or Excel file to analyze.');
  if(step.op==='brief'){if(!Array.isArray(step.others)||step.others.length<1||step.others.length>4||!step.others.every(fileName)||new Set([step.name,...step.others].map(n=>n.toLowerCase())).size!==step.others.length+1)throw new Error('Name two to five different files for one brief.');out.others=[...step.others];}
  if(step.folder!=null){if(typeof step.folder!=='string'||!step.folder.trim()||step.folder.length>60)throw new Error('Invalid folder.');out.folder=step.folder;}
  if(step.language!=null){if(!LANGUAGES[step.language])throw new Error('Unsupported language.');out.language=step.language;}
  if(step.length!=null){if(step.op!=='summarize'||!step.length||!Number.isInteger(step.length.count)||step.length.count<1||step.length.count>300||!Object.values(UNITS).includes(step.length.unit))throw new Error('Invalid summary length.');out.length={count:step.length.count,unit:step.length.unit};}
  return out;
}

const greekShare=t=>{const letters=t.match(/\p{L}/gu)||[];if(!letters.length)return 0;return letters.filter(c=>/\p{Script=Greek}/u.test(c)).length/letters.length;};
// For a long document, keeps headings and the opening of each paragraph from across the
// whole file, so a summary reflects all of it rather than only the first pages.
function excerpts(text,budget){
  const paras=text.split(/\n{2,}|\n(?=\S)/).map(p=>p.replace(/\s+/g,' ').trim()).filter(Boolean);
  const lead=p=>p.length<=160?p:(/^(.{40,240}?[.!;;?])\s/.exec(p)?.[1]||p.slice(0,200)+'…');
  const picked=paras.map(lead);let total=picked.reduce((n,p)=>n+p.length+1,0);
  if(total<=budget)return picked.join('\n');
  const step=total/budget;const out=[];let used=0;
  for(let i=0;i<picked.length;i+=Math.max(1,Math.floor(step))){if(used+picked[i].length+1>budget)break;out.push(picked[i]);used+=picked[i].length+1;}
  return out.join('\n');
}
// file: a folder-access read result {name, text, document?}. Returns an AI request.
function documentPrompt(intent,file){
  const text=String(file?.text||'').replace(/\n\[Text limited to 256,000 characters\]$/,'').trim();
  if(!text)return {type:'clarify',message:`${file?.name||'That file'} has no text I can read.`,clarification:{kind:'command'}};
  const name=file.name,size=text.length.toLocaleString('en-US');
  if(intent.op==='summarize'){
    const long=text.length>BUDGET,body=long?excerpts(text,BUDGET):text;
    return {type:'ai',fromDocument:true,document:name,
      text:`Summarize the document "${name}" ${intent.length?`in ${intent.length.unit==='word'?'at most ':''}${intent.length.count} ${intent.length.unit}${intent.length.count===1?'':'s'}`:'in a few short bullet points'}, in the language it is written in.${long?' The text below is excerpts taken from across the whole document (headings and the start of each paragraph).':''} ${dataRule('document')}\n\n${quoteUntrusted(body,{open:'"""',close:'"""'})}`,
      ...(intent.length?.unit==='sentence'?{sentenceLimit:intent.length.count}:{}),
      ...(long?{note:`Note: ${name} is long (${size} characters), so this summary is based on excerpts from across the whole document, not every sentence.`}:{})};
  }
  const target=intent.language?LANGUAGES[intent.language]:greekShare(text)>0.4?'English':'Greek';
  const long=text.length>BUDGET;let body=text;
  if(long){const cut=text.lastIndexOf('\n',BUDGET);body=text.slice(0,cut>BUDGET*0.6?cut:BUDGET);}
  return {type:'ai',fromDocument:true,document:name,
    text:`Translate the document "${name}" into ${target}. Keep its headings and paragraphs. Reply with the translation only. ${dataRule('document')}\n\n${quoteUntrusted(body,{open:'"""',close:'"""'})}`,
    ...(long?{note:`Note: ${name} is long (${size} characters), so this is a translation of the first ${body.length.toLocaleString('en-US')} characters only.`}:{})};
}

const KIND={pdf:'PDF',docx:'Word document',xlsx:'Excel workbook',csv:'CSV table',tsv:'TSV table',json:'JSON file',md:'Markdown file',txt:'text file'};
const sizeText=n=>n<1024?`${n} bytes`:n<1048576?`${Math.round(n/1024)} KB`:`${(n/1048576).toFixed(1)} MB`;
const plainText=file=>String(file?.text||'').replace(/\n\[Text limited to 256,000 characters\]$/,'').replace(/\r\n?/g,'\n');
const wordCount=t=>(t.match(/[\p{L}\p{N}]+/gu)||[]).length;
const PREVIEW_CHARS=900;
// An instant look inside a file: what it is, how big, where, and its opening text. No AI.
function documentPreview(file){
  const text=plainText(file).replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
  const ext=(/\.([a-z0-9]+)$/i.exec(file.name)?.[1]||'').toLowerCase(),where=file.folder?` in ${[file.folder,...String(file.relative||'').split(/[\\/]/).slice(0,-1)].join(' › ')}`:'';
  const words=wordCount(text),head=`${file.name} · ${KIND[ext]||'file'} · ${sizeText(file.size||0)} · ${words.toLocaleString('en-US')} ${words===1?'word':'words'}${where}`;
  if(!text)return {message:`${head}\n\nIt has no text I can read${ext==='pdf'?' (it may be a scanned PDF)':''}.`,kind:'file',evidence:{state:'verified',method:'folder-scoped-read'}};
  let shown=text;if(text.length>PREVIEW_CHARS){const cut=text.lastIndexOf('\n',PREVIEW_CHARS),space=text.lastIndexOf(' ',PREVIEW_CHARS);shown=text.slice(0,cut>PREVIEW_CHARS*0.5?cut:space>0?space:PREVIEW_CHARS).trimEnd()+' …';}
  const rest=wordCount(text)-wordCount(shown.replace(/ …$/,''));
  return {message:`${head}\n\n${shown}${rest>0?`\n\n(${rest.toLocaleString('en-US')} more ${rest===1?'word':'words'}. Say “Summarize ${file.name}” for a summary.)`:''}`,kind:'file',evidence:{state:'verified',method:'folder-scoped-read'}};
}
// Line-by-line comparison of two documents' text (longest common subsequence), with
// neighbouring removed/added lines paired up as changes. Deterministic and offline.
const MAX_LINES=3000,LISTED=15;
const unitsOf=text=>plainText({text}).split('\n').map(l=>l.replace(/\s+/g,' ').trim()).filter(Boolean);
// Myers' O(ND) diff: fast when two versions differ in a few places. Gives up (null) past
// MAX_EDITS edits, and the caller then lists the two texts as replaced wholesale.
const MAX_EDITS=1500;
function myers(x,y){
  const n=x.length,m=y.length,max=Math.min(n+m,MAX_EDITS),off=max+1,trace=[];let v=new Int32Array(2*max+3);
  for(let d=0;d<=max;d++){
    trace.push(v.slice());
    for(let k=-d;k<=d;k+=2){
      let i=k===-d||(k!==d&&v[off+k-1]<v[off+k+1])?v[off+k+1]:v[off+k-1]+1,j=i-k;
      while(i<n&&j<m&&x[i]===y[j]){i++;j++;}
      v[off+k]=i;
      if(i>=n&&j>=m){
        const ops=[];let ci=n,cj=m;
        for(let e=d;e>0;e--){
          const pv=trace[e],ck=ci-cj,prevK=ck===-e||(ck!==e&&pv[off+ck-1]<pv[off+ck+1])?ck+1:ck-1,pi=pv[off+prevK],pj=pi-prevK;
          while(ci>pi&&cj>pj){ops.push(['=',x[--ci]]);cj--;}
          if(ci===pi)ops.push(['+',y[--cj]]);else ops.push(['-',x[--ci]]);
        }
        while(ci>0&&cj>0){ops.push(['=',x[--ci]]);cj--;}
        return ops.reverse();
      }
    }
  }
  return null;
}
function diffLines(a,b){
  let start=0;while(start<a.length&&start<b.length&&a[start]===b[start])start++;
  let endA=a.length,endB=b.length;while(endA>start&&endB>start&&a[endA-1]===b[endB-1]){endA--;endB--;}
  const x=a.slice(start,endA),y=b.slice(start,endB),ops=myers(x,y)||[...x.map(l=>['-',l]),...y.map(l=>['+',l])];
  // Group each run of removals and additions; pair them in order as "changed".
  const changes=[];let same=start+(a.length-endA);
  for(let k=0;k<ops.length;){
    if(ops[k][0]==='='){same++;k++;continue;}
    const del=[],add=[];while(k<ops.length&&ops[k][0]!=='='){(ops[k][0]==='-'?del:add).push(ops[k][1]);k++;}
    const n=Math.min(del.length,add.length);
    for(let q=0;q<n;q++)changes.push({type:'changed',from:del[q],to:add[q]});
    for(const l of del.slice(n))changes.push({type:'removed',from:l});for(const l of add.slice(n))changes.push({type:'added',to:l});
  }
  return {changes,same};
}
const clip=(t,n=140)=>t.length>n?t.slice(0,n-1).trimEnd()+'…':t;
// Shows only the words that differ inside a changed line, when the line is long.
function changedWords(from,to){
  const a=from.split(' '),b=to.split(' ');let s=0;while(s<a.length&&s<b.length&&a[s]===b[s])s++;
  let ea=a.length,eb=b.length;while(ea>s&&eb>s&&a[ea-1]===b[eb-1]){ea--;eb--;}
  const pre=s>3?'… ':a.slice(0,s).join(' ')+(s?' ':''),ctxA=a.slice(Math.max(0,s-3),s).join(' '),post=ea<a.length?' '+a.slice(ea,ea+3).join(' ')+(ea+3<a.length?' …':''):'';
  const lead=s>3?'… '+ctxA+' ':pre;
  return [clip(lead+a.slice(s,ea).join(' ')+post),clip(lead+b.slice(s,eb).join(' ')+post)];
}
function documentCompare(first,second){
  const a=unitsOf(first.text).slice(0,MAX_LINES),b=unitsOf(second.text).slice(0,MAX_LINES);
  const verified={state:'verified',method:'folder-scoped-read'};
  if(!a.length||!b.length)return {message:`${!a.length?first.name:second.name} has no text I can read, so I can’t compare them.`,kind:'file',evidence:verified};
  const {changes,same}=diffLines(a,b);
  if(!changes.length)return {message:`${first.name} and ${second.name} have the same text (${a.length.toLocaleString('en-US')} ${a.length===1?'line':'lines'} checked).${first.size!==second.size?' The files differ only in formatting or layout.':''}`,kind:'file',evidence:verified};
  const count=t=>changes.filter(c=>c.type===t).length,parts=[['changed','changed'],['added','added'],['removed','removed']].map(([t,w])=>count(t)?`${count(t)} ${w}`:'').filter(Boolean);
  const lines=changes.slice(0,LISTED).map((c,i)=>{
    if(c.type==='changed'){const [f,t]=c.from.length>140||c.to.length>140?changedWords(c.from,c.to):[clip(c.from),clip(c.to)];return `${i+1}. Changed: “${f}” → “${t}”`;}
    return `${i+1}. ${c.type==='added'?'Added':'Removed'}: “${clip(c.type==='added'?c.to:c.from)}”`;
  });
  const more=changes.length>LISTED?`\n…and ${changes.length-LISTED} more.`:'',capped=unitsOf(first.text).length>MAX_LINES||unitsOf(second.text).length>MAX_LINES?`\nOnly the first ${MAX_LINES.toLocaleString('en-US')} lines of each file were compared.`:'';
  return {message:`From ${first.name} to ${second.name}: ${changes.length} ${changes.length===1?'difference':'differences'} (${parts.join(', ')}), ${same.toLocaleString('en-US')} ${same===1?'line':'lines'} the same.\n${lines.join('\n')}${more}${capped}`,kind:'file',evidence:verified};
}

// ---- Table figures computed on this PC -------------------------------------------
// Small models are poor at arithmetic, so totals, averages and extremes are worked out here and
// handed to the AI as facts. Handles quoted CSV fields; the first row is the header.
function parseTable(text,name){
  const sep=/\.tsv$/i.test(name)||(!/,/.test(text.split('\n')[0])&&/\t/.test(text))?'\t':',';
  const rows=[];
  for(const line of text.replace(/\r\n?/g,'\n').split('\n')){
    if(!line.trim())continue;const cells=[];let cur='',q=false;
    for(let i=0;i<line.length;i++){const c=line[i];if(q){if(c==='"'&&line[i+1]==='"'){cur+='"';i++;}else if(c==='"')q=false;else cur+=c;}else if(c==='"')q=true;else if(c===sep){cells.push(cur.trim());cur='';}else cur+=c;}
    cells.push(cur.trim());rows.push(cells);if(rows.length>5001)break;
  }
  return rows;
}
const numeric=v=>{const t=String(v).replace(/[€$£%\s]/g,'').replace(/,(?=\d{3}\b)/g,'');return t!==''&&/^-?\d+(?:\.\d+)?$/.test(t)?Number(t):null;};
const fmt=n=>Number.isInteger(n)?n.toLocaleString('en-US'):n.toLocaleString('en-US',{maximumFractionDigits:2});
function tableFacts(text,name){
  const rows=parseTable(text,name);if(rows.length<2)return null;
  const [head,...body]=rows,width=head.length;
  const label=head.findIndex((_,c)=>body.some(r=>r[c]&&numeric(r[c])===null));
  const facts=[`${body.length.toLocaleString('en-US')} rows, columns: ${head.join(', ')}.`];
  for(let c=0;c<width;c++){
    if(c===label)continue;const vals=body.map((r,i)=>({v:numeric(r[c]??''),i})).filter(x=>x.v!==null);
    if(vals.length<Math.max(1,body.length*0.6))continue;
    const sum=vals.reduce((a,x)=>a+x.v,0),max=vals.reduce((a,x)=>x.v>a.v?x:a),min=vals.reduce((a,x)=>x.v<a.v?x:a);
    const who=x=>label>=0?` (${body[x.i][label]})`:` (row ${x.i+2})`;
    facts.push(`${head[c]||'Column '+(c+1)}: total ${fmt(sum)}, average ${fmt(sum/vals.length)}, highest ${fmt(max.v)}${who(max)}, lowest ${fmt(min.v)}${who(min)}.`);
  }
  return facts.length>1?facts:null;
}
function analyzePrompt(file){
  const text=plainText(file).trim(),facts=tableFacts(text,file.name);
  if(!facts)return {type:'clarify',message:`${file.name} has no columns of numbers I can analyze. Say “Summarize ${file.name}” for a summary instead.`,clarification:{kind:'command'}};
  const body=text.length>BUDGET?text.slice(0,text.lastIndexOf('\n',BUDGET)):text;
  return {type:'ai',fromDocument:true,document:file.name,
    text:`Analyze the table "${file.name}" and name the most important patterns in a few short bullet points: what stands out, what is largest and smallest, and anything unusual. Use these figures, computed exactly on this PC, and do not recalculate them:\n${facts.map(f=>'- '+f).join('\n')}\n${dataRule('document')}\n\n${quoteUntrusted(body,{open:',close:'})}`,
    note:`Figures computed on this PC from ${file.name}:\n${facts.map(f=>'- '+f).join('\n')}${text.length>BUDGET?'\nThe AI saw the first rows only; the figures cover every row.':''}`};
}
// One brief from several files: each file gets an equal share of the room, in the order named.
function briefPrompt(files){
  const share=Math.floor(BUDGET/files.length);
  const parts=files.map(f=>{const t=plainText(f).trim();return `File "${f.name}":\n${quoteUntrusted(t.length>share?excerpts(t,share):t,{open:',close:'})}`;});
  return {type:'ai',fromDocument:true,document:files.map(f=>f.name).join(', '),
    text:`Write one short brief that brings together the ${files.length} files below: a one-line overview, then the key points as bullet points, and name the file each point comes from in brackets. Use only what the files say. ${dataRule('document')}\n\n${parts.join('\n\n')}`,
    note:`Brief from ${files.map(f=>f.name).join(', ')}.`};
}
// A small on-device model sometimes writes one sentence more than asked; keep the first N.
function limitSentences(text,n){
  const body=String(text||'').replace(/\s+/g,' ').trim();
  const parts=body.match(/[^.!?…]+(?:[.!?…]+["”’)]*|$)/g)||[];
  const sentences=parts.map(p=>p.trim()).filter(p=>/[\p{L}\p{N}]/u.test(p));
  if(!Number.isInteger(n)||n<1||sentences.length<=n||/^\s*[-*•\d]/m.test(String(text)))return text;
  return sentences.slice(0,n).join(' ');
}
module.exports={limitSentences,tableFacts,analyzePrompt,briefPrompt,parseDocumentAsk,validateDocumentAsk,documentPrompt,documentPreview,documentCompare,diffLines,excerpts,BUDGET};
