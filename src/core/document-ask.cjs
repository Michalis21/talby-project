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
const SUMMARY=new RegExp(`^(?:please\\s+)?(?:summari[sz]e|give me (?:a |the )?summary of|what(?:'s| is) in|sum up|συνοψισε|συνοψε|κανε (?:μου )?(?:μια )?περιληψη(?: του| της| για το)?|περιληψη(?: του| της)?|τι λεει)\\s+(?:the |my |this |το |την |τη |του |της )?${FILE}${FOLDER}[.?!]?$`,'i');
const TRANSLATE=new RegExp(`^(?:please\\s+)?(?:translate|μεταφρασε)\\s+(?:the |my |this |το |την |τη )?${FILE}${FOLDER}(?:\\s+(?:in|into|to|σε|στα)\\s+(\\p{L}+))?[.?!]?$`,'iu');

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
  let m=SUMMARY.exec(clean);
  if(m)return {type:'document-ask',op:'summarize',name:pick(m,1),...(m[2]?{folder:pick(m,2)}:{})};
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
function validateDocumentAsk(step){
  if(!step||step.type!=='document-ask'||!['summarize','translate'].includes(step.op))throw new Error('Unsupported document request.');
  if(typeof step.name!=='string'||!new RegExp(`\\.(?:${EXT})$`,'i').test(step.name)||step.name.length>200||/(^|[\\/])\.\.([\\/]|$)/.test(step.name))throw new Error('Name a PDF, Word, Excel or text file.');
  const out={type:'document-ask',op:step.op,name:step.name};
  if(step.folder!=null){if(typeof step.folder!=='string'||!step.folder.trim()||step.folder.length>60)throw new Error('Invalid folder.');out.folder=step.folder;}
  if(step.language!=null){if(!LANGUAGES[step.language])throw new Error('Unsupported language.');out.language=step.language;}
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
      text:`Summarize the document "${name}" in a few short bullet points, in the language it is written in.${long?' The text below is excerpts taken from across the whole document (headings and the start of each paragraph).':''} ${dataRule('document')}\n\n${quoteUntrusted(body,{open:'"""',close:'"""'})}`,
      ...(long?{note:`Note: ${name} is long (${size} characters), so this summary is based on excerpts from across the whole document, not every sentence.`}:{})};
  }
  const target=intent.language?LANGUAGES[intent.language]:greekShare(text)>0.4?'English':'Greek';
  const long=text.length>BUDGET;let body=text;
  if(long){const cut=text.lastIndexOf('\n',BUDGET);body=text.slice(0,cut>BUDGET*0.6?cut:BUDGET);}
  return {type:'ai',fromDocument:true,document:name,
    text:`Translate the document "${name}" into ${target}. Keep its headings and paragraphs. Reply with the translation only. ${dataRule('document')}\n\n${quoteUntrusted(body,{open:'"""',close:'"""'})}`,
    ...(long?{note:`Note: ${name} is long (${size} characters), so this is a translation of the first ${body.length.toLocaleString('en-US')} characters only.`}:{})};
}

module.exports={parseDocumentAsk,validateDocumentAsk,documentPrompt,excerpts,BUDGET};
