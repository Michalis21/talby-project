'use strict';
// "Send feedback": builds a report the person reads before it goes anywhere. Talby never sends it
// itself. The person copies it, saves it, or opens their own email app with it filled in.
// Contents: their own words (optional) and, if they leave the box ticked, the technical summary
// that Settings > Diagnostics already exposes (version, Windows, voice and on-device AI state,
// recent action outcomes). No conversations, memory, account, files or audio. A last pass hides
// the Windows user name, the home folder path and anything shaped like an email address or key.
const MAX_MESSAGE=4000;
const MAILTO_LIMIT=1800;

function escapeRegExp(text){return text.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');}
function redact(text,{home='',username=''}={}){
  let out=String(text);
  for(const h of new Set([home,home.replace(/\\/g,'/'),home.replace(/\//g,'\\')].filter(v=>v&&v.length>3)))out=out.replace(new RegExp(escapeRegExp(h),'gi'),'~');
  if(username&&username.length>=3)out=out.replace(new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(username)}(?=$|[^\\p{L}\\p{N}])`,'giu'),'$1<user>');
  // Any other account's profile folder too (C:\Users\name, /home/name, /Users/name).
  out=out.replace(/\b([A-Za-z]:[\\/](?:Users|Documents and Settings)[\\/])[^\\/\s:*?"<>|]+/gi,'$1<user>').replace(/(^|[\s("'=])(\/(?:home|Users)\/)[^/\s:]+/g,'$1$2<user>');
  out=out.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,'<email>');
  out=out.replace(/\b(?:sk|pk|rk|ghp|gho|xox[abp])[-_][A-Za-z0-9_-]{12,}\b/g,'<hidden key>');
  out=out.replace(/\b[A-Za-z0-9+/_-]{48,}={0,2}/g,'<hidden>');
  return out;
}

function summaryLines(d={}){
  const v=d.voice||{};
  return [
    `Talby ${d.version||'unknown'}${d.build?` (${d.build})`:''}`,
    `Windows: ${d.os||d.platform||'unknown'} ${d.architecture||''}`.trim(),
    `Install: ${d.install||'unknown'}`,
    `Voice: ${v.enabled?'on':'off'}${v.ready?', ready':''}${v.running?', running':''}`,
    `On-device AI: ${d.onDeviceAI?.state||'unknown'}`,
    ...(d.check?[`Check Talby: ${d.check.summary}`,...d.check.items.filter(i=>i.status==='problem'||i.status==='warning').map(i=>`  - ${i.title}`)]:[]),
  ];
}

function buildReport({message='',diagnostics={},includeDetails=true,home='',username=''}={}){
  const words=String(message||'').slice(0,MAX_MESSAGE).trim();
  const summary=summaryLines(diagnostics).join('\n');
  const details=includeDetails?JSON.stringify(diagnostics,null,2):'';
  const parts=[words||'(No message written.)','','--- Talby summary ---',summary];
  if(includeDetails)parts.push('','--- Technical details (no conversations, memory, files or account) ---',details);
  const text=redact(parts.join('\n'),{home,username});
  const subject=redact(`Talby feedback · ${diagnostics.version||''}`.trim(),{home,username});
  return {text,subject,summary:redact(summary,{home,username})};
}

// mailto: only for an address the owner configured. Long technical details don't fit in a mailto
// link, so the email carries the summary and asks the person to paste the copied details.
function mailtoLink(email,report,{detailsCopied=false}={}){
  if(typeof email!=='string'||!/^[^@\s<>"]+@[^@\s<>"]+\.[A-Za-z]{2,}$/.test(email))return null;
  let body=report.text;
  if(body.length>MAILTO_LIMIT){
    const head=body.split('\n--- Technical details')[0];
    body=`${head.slice(0,MAILTO_LIMIT-200)}\n\n${detailsCopied?'The technical details are on your clipboard. Paste them here.':'(Technical details left out because they are long.)'}`;
  }
  return `mailto:${email}?subject=${encodeURIComponent(report.subject)}&body=${encodeURIComponent(body)}`;
}

function formLink(formUrl){
  try{const u=new URL(formUrl);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}
}

module.exports={buildReport,redact,mailtoLink,formLink,summaryLines,MAX_MESSAGE};
