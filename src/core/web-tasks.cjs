'use strict';
// Two page tasks for Talby Chrome:
//  - Fill in a form from what the person said ("Fill in this form with my name Anna Example and
//    email anna@example.com", or "…using the information I provided" from the conversation).
//    Values come only from the person's own words; one approval names every field and value;
//    passwords, card and code fields are never touched; Talby never presses submit.
//  - Download a public file the page links to ("Download the PDF from this page"), saved as a new
//    file in Downloads and read back (size and type checked) before Talby says it is done.
const fold=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
const clean=s=>String(s||'').replace(/[\x00-\x1f\x7f]/g,' ').replace(/\s+/g,' ').trim();

// ---- Parsing ---------------------------------------------------------------------------------
const FILL=/^(?:please |can you |could you )?(?:fill(?: in| out)?|complete|populate)(?: in| out)? (?:this|the|that|my) (?:web ?)?(?:form|page|application|sign[- ]?up|registration|checkout|booking)(?: form)?(?: for me)?(?:(?:,| -|:)? ?(?:using|with|from|based on) (.+))?$/i;
const GR_FILL=/^(?:συμπληρωσε|συμπληρωσε μου) (?:τη |την |αυτη τη |αυτην την )?φορμα(?: (?:με|χρησιμοποιωντας) (.+))?$/;
const PROVIDED=/^(?:the |my )?(?:information|info|details|data)(?: (?:i|i've|i have) (?:gave|given|provided|told you|shared|sent)(?: you)?)?(?: (?:above|earlier|before))?$/i;
function parseFill(text){
  const t=clean(text).replace(/[.!]+$/,'');if(!t||t.length>1500)return null;
  let m=t.match(FILL);
  if(m)return {type:'browser-fill',...(m[1]&&!PROVIDED.test(m[1].trim())?{info:m[1].trim().slice(0,1500)}:{})};
  m=fold(t).match(GR_FILL);
  if(m){const info=m[1]?t.slice(t.length-m[1].length).trim():'';return {type:'browser-fill',...(info&&!/^(?:τα στοιχεια|τις πληροφοριες)(?: που σου (?:εδωσα|ειπα))?$/.test(fold(info))?{info:info.slice(0,1500)}:{})};}
  return null;
}
const ORD={first:1,'1st':1,second:2,'2nd':2,third:3,'3rd':3,fourth:4,'4th':4,fifth:5,'5th':5,last:-1};
function parseDownload(text){
  const f=fold(clean(text)).replace(/[.!?]+$/,'');if(!f||f.length>200)return null;
  let m=f.match(/^(?:please )?(?:download|save|get|grab)(?: me)? (?:the |this |that )?(?:(first|second|third|fourth|fifth|last|1st|2nd|3rd|4th|5th) )?(pdf|file|document|attachment|brochure|report|paper|manual|datasheet|spreadsheet)s?(?: (?:called|named|about|for|titled) ["“]?(.+?)["”]?)?(?: (?:from|on|in|linked (?:on|from)) (?:this|the|that) (?:page|site|website|article|tab))?$/);
  if(m&&(m[3]||/(?:from|on|in|linked) (?:this|the|that) (?:page|site|website|article|tab)$/.test(f)||m[2]==='pdf'))
    return {type:'browser-download',...(m[1]?{pick:ORD[m[1]]}:{}),...(m[2]==='pdf'?{kind:'pdf'}:{}),...(m[3]?{match:clean(m[3]).slice(0,80)}:{})};
  m=f.match(/^(?:κατεβασε|αποθηκευσε)(?: μου)? (?:το |αυτο το )?(pdf|αρχειο|εγγραφο)(?: (?:απο|σε) (?:αυτη τη|τη|την) σελιδα)?$/);
  if(m)return {type:'browser-download',...(m[1]==='pdf'?{kind:'pdf'}:{})};
  return null;
}
function validateWebTask(step){
  if(!step||!['browser-fill','browser-download'].includes(step.type))return null;
  if(step.type==='browser-fill'){
    if(Object.keys(step).some(k=>!['type','info'].includes(k))||step.info!==undefined&&(typeof step.info!=='string'||!step.info.trim()||step.info.length>1500))throw new Error('Say what to fill in, for example “Fill in this form with my name Anna Example and email anna@example.com”.');
    return {type:'browser-fill',...(step.info?{info:step.info.trim()}:{})};
  }
  if(Object.keys(step).some(k=>!['type','pick','kind','match'].includes(k))||step.pick!==undefined&&!(Number.isInteger(step.pick)&&(step.pick===-1||step.pick>=1&&step.pick<=20))||step.kind!==undefined&&step.kind!=='pdf'||step.match!==undefined&&(typeof step.match!=='string'||!step.match.trim()||step.match.length>80))
    throw new Error('Say which file to download, for example “Download the PDF from this page”.');
  return {type:'browser-download',...(step.pick!==undefined?{pick:step.pick}:{}),...(step.kind?{kind:step.kind}:{}),...(step.match?{match:step.match.trim()}:{})};
}

// ---- Form fill -------------------------------------------------------------------------------
// What a field is for, from its label. Order matters: more specific first.
const SLOTS=[
  ['first',/\b(?:first|given|fore) ?name\b|\bonoma\b|ονομα(?!τεπωνυμο)/],['last',/\b(?:last|family|sur) ?name\b|\bsurname\b|επωνυμο/],
  ['email',/e-?mail|ηλεκτρονικο ταχυδρομειο/],['phone',/phone|mobile|telephone|\btel\b|τηλεφωνο|κινητο/],
  ['company',/company|organi[sz]ation|business|employer|εταιρεια/],['title',/job title|position|role/],
  ['website',/website|web site|\burl\b|homepage/],['postcode',/post ?code|postal|\bzip\b|ταχυδρομικος κωδικας|\bτκ\b/],
  ['city',/\bcity\b|\btown\b|πολη/],['country',/country|χωρα/],['address',/address|street|διευθυνση|οδος/],
  ['subject',/subject|topic|θεμα/],['message',/message|comment|note|question|enquiry|inquiry|details|how can we help|μηνυμα|σχολια/],
  ['date',/\bdate\b|ημερομηνια/],['time',/\btime\b|\bωρα\b/],['guests',/guests|people|party size|number of (?:people|guests)|ατομα/],
  ['name',/\bname\b|ονοματεπωνυμο|ονομα/]
];
const slotOf=label=>{const f=fold(label);for(const [slot,re] of SLOTS)if(re.test(f))return slot;return null;};
// Facts from the person's words: "label: value" pairs, "my X is Y", and recognisable values.
function extractFacts(text){
  const t=clean(text);const facts=new Map();facts.explicit=new Set();const put=(slot,value,explicit)=>{value=clean(value).replace(/^["“']|["”'.,;]$/g,'').trim();if(slot&&value&&value.length<=300&&(!facts.has(slot)||explicit)&&!(facts.explicit.has(slot)&&!explicit)){facts.set(slot,value);if(explicit)facts.explicit.add(slot);}};
  for(const part of t.split(/\s*[;\n]\s*|,\s+(?=[\p{L} ]{2,30}\s*[:=])/u)){
    const m=part.match(/^([\p{L}][\p{L} .'-]{1,40}?)\s*[:=]\s*(.+)$/u);if(m)put(slotOf(m[1])||'label:'+fold(m[1]).trim(),m[2],true);
  }
  const email=t.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/);if(email)put('email',email[0]);
  const phone=t.match(/(?:\+\d{1,3}[\s-]?)?(?:\(?\d{2,4}\)?[\s-]?){2,4}\d{2,4}/);if(phone&&phone[0].replace(/\D/g,'').length>=7&&!/^\d{4}-\d{2}-\d{2}$/.test(phone[0].trim()))put('phone',phone[0].trim());
  const url=t.match(/\bhttps?:\/\/[^\s,;]+|\bwww\.[^\s,;]+/i);if(url)put('website',url[0]);
  const said=(slot,re)=>{const m=t.match(re);if(m)put(slot,m[1]);};
  const STOP='(?=,| and (?:my |the |email|phone|e-mail)| (?:my|email|phone)\\b|$)';
  said('name',new RegExp(`\\b(?:my (?:full )?name is|name(?: is)?|i am|i'm|called)\\s+([\\p{Lu}][\\p{L}'.-]+(?: [\\p{Lu}][\\p{L}'.-]+){0,3})`,'u'));
  for(const [slot,words] of [['email','e-?mail(?: address)?'],['phone','(?:phone|mobile|telephone)(?: number)?'],['company','company'],['address','address'],['city','city|town'],['postcode','post ?code|zip(?: code)?'],['country','country'],['title','job title|role'],['message','message'],['subject','subject']])
    said(slot,new RegExp(`\\b(?:my |the )?(?:${words})(?: is|:)?\\s+(.+?)${STOP}`,'iu'));
  // "with my name Anna Example and email anna@example.com"
  const nameWith=t.match(/\bname\s+([\p{Lu}][\p{L}'.-]+(?: [\p{Lu}][\p{L}'.-]+){0,3})/u);if(nameWith)put('name',nameWith[1]);
  const name=facts.get('name');if(name&&/\s/.test(name)){const parts=name.split(' ');if(!facts.has('first'))facts.set('first',parts[0]);if(!facts.has('last'))facts.set('last',parts.slice(1).join(' '));}
  return facts;
}
// Pair each empty editable field with a fact. Fields already holding text are left alone unless
// the person named that field explicitly.
function planFill(elements,facts,{filled=new Set()}={}){
  const entries=[],used=new Set(),missing=[];
  elements.forEach((el,i)=>{
    if(!el.editable)return;
    const label=el.label,folded=fold(label).trim(),slot=slotOf(label);
    const explicit=facts.get('label:'+folded)||(slot&&facts.explicit?.has(slot)?facts.get(slot):undefined);
    let value=explicit;
    if(!value&&slot){value=facts.get(slot);if(!value&&slot==='name'&&facts.get('first'))value=[facts.get('first'),facts.get('last')].filter(Boolean).join(' ');}
    if(!value)for(const [key,v] of facts)if(key.startsWith('label:')&&(folded.includes(key.slice(6))||key.slice(6).includes(folded))){value=v;break;}
    if(!value){missing.push(label);return;}
    if(filled.has(fold(label).trim())&&!explicit)return;
    if(slot&&used.has(slot)&&!explicit)return;
    if(slot)used.add(slot);
    entries.push({index:i+1,label,value});
  });
  return {entries,missing};
}
// The person's own AI may match the remaining fields, but only with values that appear word for
// word in what the person said.
async function aiFill(ask,{elements,info,taken,signal}){
  const open=elements.map((e,i)=>({...e,index:i+1})).filter(e=>e.editable&&!taken.has(e.index));
  if(!open.length||typeof ask!=='function')return [];
  const prompt=`Match the person's information to the form fields. Use only values the person wrote, copied exactly. Answer with JSON only: {"Field label":"value"}. Leave out fields the information doesn't cover.\n\nForm fields:\n${open.map(e=>'- '+e.label).join('\n')}\n\nThe person's information:\n<<<\n${info.slice(0,3000)}\n>>>`;
  let answer;try{answer=await ask(prompt,{signal,privateOnly:true});}catch(error){if(signal?.aborted)throw error;return [];}
  const json=String(answer||'').match(/\{[\s\S]*\}/);if(!json)return [];
  let map;try{map=JSON.parse(json[0]);}catch{return [];}
  const haystack=fold(info);const out=[];
  for(const e of open){const v=map?.[e.label];if(typeof v==='string'&&v.trim()&&v.length<=300&&haystack.includes(fold(v.trim())))out.push({index:e.index,label:e.label,value:v.trim()});}
  return out;
}
async function runFill(action,{browser,resource,signal,checkPermission,ask,context=''}){
  const {checkBrowserTarget}=require('./action-target.cjs');
  const id=checkBrowserTarget(browser,resource?.browser);browser.select(id);
  const info=[action.info,context].filter(Boolean).join('\n').trim();
  if(!info)throw Object.assign(new Error('Tell Talby what to put in the form, for example “Fill in this form with my name Anna Example and email anna@example.com”.'),{notStarted:true});
  const page=await browser.read(id,signal,checkPermission);
  const filledLabels=new Set((page.form?.fields||[]).filter(f=>f.filled).map(f=>fold(f.label).trim()));
  const plan=planFill(page.elements,extractFacts(info),{filled:filledLabels});
  const extra=await aiFill(ask,{elements:page.elements,info,taken:new Set([...plan.entries.map(e=>e.index),...page.elements.map((e,i)=>filledLabels.has(fold(e.label).trim())?i+1:0)]),signal});
  const entries=[...plan.entries,...extra].sort((a,b)=>a.index-b.index);
  checkBrowserTarget(browser,resource.browser);
  if(!entries.length)throw Object.assign(new Error(`None of the form’s empty fields matched what you said${page.elements.some(e=>e.editable)?' ('+page.elements.filter(e=>e.editable).slice(0,6).map(e=>e.label).join(', ')+')':''}. Say the values with their field names, for example “Email: anna@example.com”.`),{notStarted:true});
  const result=await browser.fill(id,entries.map(({index,value})=>({index,value})),signal,checkPermission);
  const done=result.fields.filter(f=>f.ok),failed=result.fields.filter(f=>!f.ok);
  // Read the form again: what is still empty, and what the page itself flags.
  let after=null;try{after=await browser.read(id,signal,checkPermission);}catch{}
  const required=(after?.form?.fields||[]).filter(f=>f.required&&!f.filled).map(f=>f.label);
  const lines=[`Filled ${done.length} ${done.length===1?'field':'fields'} on “${page.title}” and read ${done.length===1?'it':'them'} back:`,...done.map(f=>`- **${f.label}**: ${f.value}`)];
  if(failed.length)lines.push('',`The page didn’t keep ${failed.map(f=>f.label).join(', ')}. Check ${failed.length===1?'that field':'those fields'}.`);
  if(required.length)lines.push('',`Still empty and required: ${required.join(', ')}.`);
  lines.push('',`Talby didn’t submit anything.${after?.form?.submit?` When it looks right, press “${after.form.submit}” yourself.`:''}`);
  return {message:lines.join('\n'),kind:'browser',committed:done.length>0,commitMessage:'Some fields were already filled before cancellation completed.',evidence:{state:failed.length?'handoff':'verified',method:'chrome-field-read-back'}};
}

// ---- Download --------------------------------------------------------------------------------
const TYPES={pdf:['application/pdf'],docx:['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],doc:['application/msword'],xlsx:['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],xls:['application/vnd.ms-excel'],pptx:['application/vnd.openxmlformats-officedocument.presentationml.presentation'],ppt:['application/vnd.ms-powerpoint'],csv:['text/csv','text/plain'],zip:['application/zip','application/x-zip-compressed'],epub:['application/epub+zip'],odt:['application/vnd.oasis.opendocument.text'],ods:['application/vnd.oasis.opendocument.spreadsheet'],txt:['text/plain']};
const extOf=url=>{try{return (new URL(url).pathname.match(/\.([a-z0-9]{2,4})$/i)||[])[1]?.toLowerCase()||'';}catch{return '';}};
function chooseFile(files,action){
  let list=files.filter(f=>!action.kind||extOf(f.url)==='pdf'||/pdf/i.test(f.label));
  if(!list.length)return {error:action.kind==='pdf'?'This page doesn’t link to a PDF.':'This page doesn’t link to a file Talby can download (PDF, Word, Excel, PowerPoint, CSV or ZIP).'};
  if(action.match){const want=fold(action.match).split(/\s+/).filter(w=>w.length>1);const hits=list.filter(f=>want.every(w=>fold(f.label+' '+decodeURIComponent(f.url)).includes(w)));if(!hits.length)return {error:`No ${action.kind==='pdf'?'PDF':'file'} on this page matches “${action.match}”. It links to: ${list.slice(0,6).map(f=>f.label).join(' · ')}.`};list=hits;}
  if(action.pick)return list[action.pick===-1?list.length-1:action.pick-1]?{file:list[action.pick===-1?list.length-1:action.pick-1]}:{error:`This page links to ${list.length} ${list.length===1?'file':'files'}.`};
  if(list.length>1&&new Set(list.map(f=>f.url)).size>1)return {error:`This page links to ${list.length} ${action.kind==='pdf'?'PDFs':'files'}: ${list.slice(0,6).map((f,i)=>`${i+1}. ${f.label}`).join(' · ')}. Say “Download the first ${action.kind==='pdf'?'PDF':'file'}” or name it.`};
  return {file:list[0]};
}
const safeName=(name,ext)=>{let base=clean(name).replace(/[<>:"/\\|?*\x00-\x1f]/g,' ').replace(/\s+/g,' ').replace(/\s+\./g,'.').replace(/^[. ]+|[. ]+$/g,'').slice(0,80)||'Download';if(/^(?:con|prn|aux|nul|com\d|lpt\d)$/i.test(base))base='_'+base;return base.toLowerCase().endsWith('.'+ext)?base:base+'.'+ext;};
function magicOK(ext,bytes){
  const head=bytes.subarray(0,8).toString('latin1');
  if(ext==='pdf')return head.startsWith('%PDF-');
  if(['docx','xlsx','pptx','zip','epub','odt','ods'].includes(ext))return head.startsWith('PK');
  if(['doc','xls','ppt'].includes(ext))return bytes.subarray(0,4).toString('hex')==='d0cf11e0';
  return !bytes.subarray(0,4096).includes(0);
}
async function runDownload(action,{browser,resource,signal,checkPermission,fetch,downloads,fs=require('node:fs/promises'),path=require('node:path'),maxBytes=200e6}){
  const {checkBrowserTarget}=require('./action-target.cjs');
  const id=checkBrowserTarget(browser,resource?.browser);browser.select(id);
  const page=await browser.read(id,signal,checkPermission);
  const choice=chooseFile(page.files||[],action);
  if(choice.error)throw Object.assign(new Error(choice.error),{notStarted:true});
  const file=choice.file,url=new URL(file.url);
  checkBrowserTarget(browser,resource.browser);checkPermission?.();
  let response;
  try{response=await fetch(url.href,{signal,redirect:'follow',headers:{accept:'*/*'}});}
  catch(error){if(signal?.aborted)throw error;throw Object.assign(new Error('Talby couldn’t reach '+url.hostname+'. Nothing was saved.'),{notStarted:true});}
  if(!response.ok)throw Object.assign(new Error(response.status===401||response.status===403?`${url.hostname} only gives this file to signed-in visitors. Open it in Talby Chrome and save it from there.`:`${url.hostname} answered with an error (${response.status}). Nothing was saved.`),{notStarted:true});
  const finalURL=new URL(response.url||url.href);if(!['http:','https:'].includes(finalURL.protocol))throw Object.assign(new Error('The download went somewhere Talby doesn’t follow. Nothing was saved.'),{notStarted:true});
  const declared=Number(response.headers.get('content-length'));if(declared>maxBytes)throw Object.assign(new Error(`That file is ${Math.round(declared/1e6)} MB. Talby downloads files up to ${Math.round(maxBytes/1e6)} MB.`),{notStarted:true});
  const type=String(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
  let ext=extOf(finalURL.href)||extOf(url.href);if(!TYPES[ext])ext=Object.keys(TYPES).find(k=>TYPES[k].includes(type))||'';
  if(!ext||type==='text/html')throw Object.assign(new Error(`That link opens a web page, not a file${ext?'':' Talby can save'}. Nothing was saved.`),{notStarted:true});
  const chunks=[];let size=0;
  for await(const chunk of response.body){size+=chunk.length;if(size>maxBytes)throw Object.assign(new Error(`That file is larger than ${Math.round(maxBytes/1e6)} MB. Nothing was saved.`),{notStarted:true});chunks.push(Buffer.from(chunk));}
  const bytes=Buffer.concat(chunks);
  if(!bytes.length||!magicOK(ext,bytes))throw Object.assign(new Error(`The file from ${url.hostname} isn’t a real ${ext.toUpperCase()}. Nothing was saved.`),{notStarted:true});
  checkPermission?.();signal?.throwIfAborted();
  await fs.mkdir(downloads,{recursive:true});
  const base=safeName(decodeURIComponent(finalURL.pathname.split('/').pop()||'')||file.label,ext).replace(/\.[^.]+$/,'');
  let name,handle;
  for(let n=1;n<100&&!handle;n++){name=`${base}${n>1?` (${n})`:''}.${ext}`;try{handle=await fs.open(path.join(downloads,name),'wx');}catch(error){if(error.code!=='EEXIST')throw error;}}
  if(!handle)throw new Error('Downloads already has 99 files with that name.');
  try{await handle.writeFile(bytes);}finally{await handle.close();}
  const saved=path.join(downloads,name),back=await fs.readFile(saved);
  if(back.length!==bytes.length||!back.equals(bytes))throw Object.assign(new Error('The saved file didn’t read back correctly. Check '+saved+'.'),{mayHaveRun:true});
  const kb=bytes.length<1e6?Math.max(1,Math.round(bytes.length/1024))+' KB':(bytes.length/1e6).toFixed(1)+' MB';
  return {message:`Saved “${name}” (${kb}) to your Downloads folder and checked it is a real ${ext.toUpperCase()}.\nFrom: ${page.title}\n${finalURL.origin+finalURL.pathname}`,kind:'file',committed:true,path:saved,evidence:{state:'verified',method:'file-read-back'}};
}
module.exports={parseFill,parseDownload,validateWebTask,extractFacts,planFill,aiFill,runFill,chooseFile,runDownload,safeName,slotOf};
