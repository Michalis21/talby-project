'use strict';
// "Open what I just closed" (CAT-A399). A browser can bring back a tab and nothing else on Windows can bring back the rest.
// Every few seconds Talby notes which window is in front (its title and app, the last 15, in memory only). When asked,
// it checks which of those are gone, newest first, and opens the same document, folder, browser window or app again.
// Never noted: private browser windows, password managers, and anything while privacy mode is on or the PC is locked.
const path=require('node:path');
const {labelFor}=require('./window-control.cjs');
const {REOPEN}=require('./lost-found.cjs');
const KEEP=15,MIN=60000,TOGETHER=2*MIN;
const BROWSERS=new Set(['chrome','msedge','firefox','brave','opera','vivaldi']);
const NEVER=/^(?:consent|credentialuibroker|logonui|lockapp|winlogon|securityhealthhost|keepass|keepassxc|1password|bitwarden|dashlane|lastpass|protonpass|searchhost|searchapp|startmenuexperiencehost|shellexperiencehost|textinputhost|talby|electron)$/i;
const SHELL=/^(?:Progman|WorkerW|Shell_TrayWnd|Shell_SecondaryTrayWnd|#32770|MultitaskingViewFrame|XamlExplorerHostIslandWindow|ForegroundStaging)$/;
const SECRET=/\bincognito\b|\binprivate\b|private browsing|\bprivate (?:window|tab)\b/i;
const fold=v=>String(v||'').toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim();
const LEAD=/^(?:(?:hey |ok |okay )?talby[,:]? )?(?:(?:oo+ps|oh no|wait|no)[,.!]? )?(?:(?:can|could|would) you )?(?:please )?/,END=/(?:,? (?:please|again|by accident|by mistake|accidentally|a (?:moment|minute|second) ago))*[.!?]*$/;
const THING='(?:window|app|application|program|thing|document|doc|file|folder|one|project|spreadsheet|presentation)';
const CLOSED='(?:that )?i(?: have|\'ve)? (?:just |accidentally |mistakenly |last )*closed(?: last| just now)?';

function parseJustClosed(text){
  const s=fold(text).replace(LEAD,'').replace(END,'');if(!s||s.length>90)return null;
  if(new RegExp(`^what (?:did|have) i (?:just |last )?closed?(?: last| just now)?$|^what (?:was )?(?:the )?(?:last )?${THING} ${CLOSED}$|^(?:what|which) ${THING}s? (?:did|have) i (?:just |last )?closed?$`).test(s))return {type:'help',topic:'just-closed',op:'ask'};
  if(new RegExp(`^(?:re-?open|open|bring back|restore|get back|give me back|undo closing) (?:(?:the|that) (?:last )?${THING}s? ${CLOSED}|what(?:ever)? i (?:just |accidentally )?closed|(?:the |my )?(?:last|most recently|just) closed ${THING}|the last (?:window|app|program)|the ${THING} i closed last)$`).test(s)
    ||/^i (?:didn'?t mean to|did not mean to) close (?:it|that|this|that (?:window|app|file|document|one))$|^i (?:accidentally|mistakenly|just accidentally) closed (?:it|that|the (?:window|app|file|document)|something|my (?:work|document|file|window))$|^i closed the wrong (?:window|app|one|file|document|thing)$|^undo (?:the |that )?(?:close|closing)$/.test(s)
    // "I closed it" can be an answer to "close it first"; only an accident asks for it back.
    ||/^i closed (?:it|that|my (?:document|file|work|window)|something)$/.test(s)&&/\b(?:accident|mistake|accidentally|oo+ps|oh no)\b/.test(fold(text)))return {type:'help',topic:'just-closed',op:'open'};
  return null;
}

const appOf=w=>/^applicationframehost$/i.test(w.app||'')?String(w.title||'').trim().slice(0,40):labelFor(w.app);
const mine=w=>!!w&&!!w.handle&&!!String(w.title||'').trim()&&!!w.app&&!NEVER.test(w.app)&&!SHELL.test(w.className||'')&&!SECRET.test(w.title);
class JustClosed{
  constructor({now=Date.now}={}){this.now=now;this.seen=new Map();}
  // The window in front, looked at every few seconds. The title is kept fresh, because it names the document.
  look(w){
    if(!w?.handle)return;const id=w.handle+':'+w.pid;
    // A window that turned private is forgotten, not kept under its old name.
    if(!mine(w)){this.seen.delete(id);return;}
    this.seen.delete(id);this.seen.set(id,{id,app:w.app,title:String(w.title).slice(0,300),className:w.className||'',at:this.now()});
    while(this.seen.size>KEEP)this.seen.delete(this.seen.keys().next().value);
  }
  // Newest first: those no longer among the open windows. A list Windows couldn't give proves nothing.
  gone(open){if(!Array.isArray(open)||!open.length)return [];const there=new Set(open.map(w=>w.handle+':'+w.pid));return [...this.seen.values()].filter(x=>!there.has(x.id)).reverse();}
  forget(id){if(id)this.seen.delete(id);else this.seen.clear();}
}

// "Budget 2027.xlsx - Excel", "● notes.txt - Notepad", "*report - Word": the document is named first.
const named=title=>fold(title).replace(/^[*●•\s]+/,'');
const starts=(title,name)=>title.startsWith(name)&&(title.length===name.length||/^\s*(?:[-–—|*●(\[]|$)/.test(title.slice(name.length)));
// The recent file or folder this window showed. Windows may hide the ending, so "report" also means report.docx, if only one fits.
function documentOf(entry,recent=[]){
  if(BROWSERS.has(fold(entry.app)))return null;
  const title=named(entry.title),folder=fold(entry.app)==='explorer';
  const list=recent.filter(r=>!!r.folder===folder);
  if(folder){const name=title.replace(/ - file explorer$/,'').replace(/ and \d+ more tabs?$/,'');return list.find(r=>fold(r.name)===name)||null;}
  const whole=list.find(r=>starts(title,fold(r.name)));if(whole)return whole;
  const bare=list.filter(r=>{const stem=fold(path.parse(r.name).name);return stem.length>1&&starts(title,stem);});
  return bare.length===1||bare.length&&bare[0].time-bare[1].time>MIN?bare[0]:null;
}
// What can be brought back, newest first. An app that is still open and showed no known file has nothing to bring back.
function choices(gone,{recent=[],open=[]}={}){
  const running=new Set(open.map(w=>fold(w.app))),out=[],apps=new Set();
  for(const entry of gone){
    const app=fold(entry.app);
    // Word closes with its dialog last: the document that closed with it is what was meant.
    const doc=documentOf(entry,recent)||(app==='explorer'?null:gone.filter(g=>fold(g.app)===app&&Math.abs(g.at-entry.at)<=TOGETHER).map(g=>documentOf(g,recent)).find(Boolean));
    if(doc){if(!out.some(o=>o.file===doc))out.push({kind:doc.folder?'folder':'file',file:doc,name:doc.name,entry});continue;}
    if(BROWSERS.has(app)){if(!apps.has(app)){apps.add(app);out.push({kind:'browser',name:appOf(entry),entry});}continue;}
    if(app==='explorer'||apps.has(appOf(entry))||running.has(app)&&app!=='applicationframehost')continue;
    apps.add(appOf(entry));out.push({kind:'app',name:appOf(entry),entry});
  }
  return out;
}
const ago=ms=>{const m=Math.round(ms/MIN);return m<1?'just now':m===1?'a minute ago':m<60?`${m} minutes ago`:m<120?'an hour ago':`${Math.floor(m/60)} hours ago`;};
const quoted=c=>c.kind==='file'||c.kind==='folder'?`“${c.name}”`:c.kind==='browser'?`a ${c.name} window`:c.name;
function askMessage(list,now=Date.now()){
  if(!list.length)return NOTHING;
  const [first,...rest]=list.slice(0,4);
  return `${quoted(first).replace(/^a /,'A ')}, ${first.entry&&now-first.entry.at<MIN?'just now':'about '+ago(now-first.entry.at)}.${rest.length?` Before that: ${rest.map(quoted).join(', ')}.`:''} Say “Open what I just closed” to get it back.`;
}
const NOTHING='I haven’t seen you close anything since I started. I only notice windows you had in front, and I never keep private ones.';
module.exports={parseJustClosed,JustClosed,documentOf,choices,askMessage,NOTHING,BROWSERS,KEEP,fileKinds:REOPEN};
