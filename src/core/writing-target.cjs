'use strict';
// Distinguish an explicit destination from prose about an application.
const clean=s=>String(s||'').trim().replace(/^(?:(?:can|could|would) you |please )+/i,'').replace(/[.!?]+$/,'');
const unsent=/\b(?:do not send|don['’]t send|leave (?:it )?unsent|keep (?:it )?as a draft)\b/i;
function mailTarget(text){
  if(typeof text!=='string'||text.length>300||/[\r\n@]/.test(text))return null;
  const s=clean(text);
  if(!unsent.test(s)||!/^(?:(?:write|create|compose|prepare) (?:me )?(?:a |an )?(?:new )?(?:(?:email |mail )?draft|e-?mail)|draft (?:me )?(?:an? )?(?:new )?e-?mail)\b/i.test(s))return null;
  const rest=s.replace(unsent,'').replace(/\b(?:asking|need|want|like|requesting) to (?=[a-z])/ig,'');
  if(/\b(?:to|subject|attach\w*|cc|bcc|recipient|send|forward|publish|delete|schedule|instead|without|then)\b/i.test(rest))return null;
  const apps=[...new Set((s.toLowerCase().match(/\b(?:gmail|outlook)\b/g)||[]))];
  if(apps.length>1)return null;
  return {app:apps[0]||null};
}
function documentPrompt(text){
  if(typeof text!=='string'||text.length>300||/[\r\n@;:]/.test(text))return null;
  const s=clean(text);
  if(/\b(?:do not|don['’]t|never|instead|without|then|delete|replace|overwrite|send|share|publish|save|upload|attach|selected|summari[sz]e|rewrite|translate|based on|above|below)\b/i.test(s))return null;
  const dest='(?:in|into) (?:this|the (?:current|open)) document';
  const m=new RegExp('^(?:'+dest+',? (.+)|(.+) '+dest+')$','i').exec(s);
  const prompt=m&&(m[1]||m[2]);
  return prompt&&/^(?:write|draft|compose|generate) (?:an? )?(?:short |brief |one[- ]paragraph )?(?:summary|brief|paragraph|introduction|outline|description|note|overview|headline|title|poem|report) (?:about|on|for|of) .+/i.test(prompt)?prompt:null;
}
// Explicit launch requests may only use an untitled, unmodified Notepad window.
function notepadPrompt(text){
  if(typeof text!=='string'||text.length>300||/[\r\n]/.test(text))return null;
  const m=/^(?:open|launch|start) (?:windows )?notepad,? (?:and then|then|and|to) (.+)$/i.exec(clean(text));
  if(!m||/\b(?:and (?:open|launch|click|type|run|close|press|copy|paste|write|print)|in (?:word|excel|chrome|gmail|outlook)|from (?:my|this|the)|clipboard|my files?)\b/i.test(m[1]))return null;
  return documentPrompt(m[1]+' in this document');
}
function newNote(w){
  return /^notepad(?:\.exe)?$/i.test(w?.app||'')&&/^(?:Untitled - Notepad|Χωρίς τίτλο - Σημειωματάριο)$/iu.test(w.title||'');
}
function editor(frame){
  const app=frame.window?.app?.replace(/\.exe$/i,'').toLowerCase();
  if(!['notepad','winword','wordpad','soffice','soffice.bin'].includes(app))return null;
  const fields=frame.items.filter(i=>i.state==='focused');
  if(fields.length!==1||!fields[0].ref)return null;
  const f=fields[0];
  return f.kind==='Document'||app==='notepad'&&f.kind==='Edit'&&/^(?:text editor|text area|editor)$/i.test(f.name)?f:null;
}
module.exports={notepadPrompt,newNote,documentPrompt,mailTarget,editor};
