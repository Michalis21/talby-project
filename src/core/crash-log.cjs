'use strict';
// P4 Crash report you control. When Talby, its window or a helper process crashes, a short record
// (what failed, where in Talby's code, version) is written on this PC. On the next start Talby says
// so once and offers to open the person's own email app with the report filled in; nothing is ever
// sent by Talby. Records hold no conversations, files or audio, and paths, user names, email
// addresses and keys are hidden (feedback.redact). At most 5 records, each kept 30 days.
const fs=require('node:fs');const path=require('node:path');
const {redact}=require('./feedback.cjs');
const LIMIT=5,KEEP_MS=30*86400000;
const fold=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[’']/g,"'").replace(/[.!?]+$/,'').replace(/\s+/g,' ').trim();
// Only the function names and Talby file names of the top frames: enough to find the bug, nothing personal.
function frames(stack){
  return String(stack||'').split('\n').slice(1).map(l=>l.trim()).filter(l=>l.startsWith('at ')).slice(0,6)
    .map(l=>l.replace(/\((?:[A-Za-z]:)?[^()]*[\\/]([^\\/()]+:\d+:\d+)\)/,'($1)').replace(/ (?:[A-Za-z]:)?\S*[\\/]([^\\/\s]+:\d+:\d+)$/,' $1'));
}
function entry({where='main',kind='error',error,detail}={},{version='',now=Date.now(),home='',username=''}={}){
  const message=redact(String(error?.message||detail||kind).slice(0,300),{home,username});
  return {at:now,version:String(version).slice(0,40),where:String(where).slice(0,20),kind:String(kind).slice(0,40),message,stack:frames(error?.stack).map(f=>redact(f,{home,username}).slice(0,160))};
}
class CrashLog{
  constructor(file,{now=()=>Date.now()}={}){this.file=file;this.now=now;}
  read(){try{const d=JSON.parse(fs.readFileSync(this.file,'utf8'));const t=this.now();return {offeredAt:Number(d.offeredAt)||0,entries:(Array.isArray(d.entries)?d.entries:[]).filter(e=>e&&Number.isFinite(e.at)&&t-e.at<KEEP_MS).slice(-LIMIT)};}catch{return {offeredAt:0,entries:[]};}}
  write(data){try{fs.mkdirSync(path.dirname(this.file),{recursive:true});fs.writeFileSync(this.file,JSON.stringify(data));}catch{}}
  record(item,context){const d=this.read();d.entries.push(entry(item,{...context,now:this.now()}));d.entries=d.entries.slice(-LIMIT);this.write(d);}
  // Records not yet mentioned to the person; marks them mentioned.
  takeNew(){const d=this.read();const fresh=d.entries.filter(e=>e.at>d.offeredAt);if(fresh.length){d.offeredAt=this.now();this.write(d);}return fresh;}
  clear(){try{fs.rmSync(this.file,{force:true});}catch{}}
}
function offerMessage(fresh){
  if(!fresh?.length)return null;
  const last=fresh.at(-1);const when=new Date(last.at).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const where=last.where==='window'?'Talby’s window':last.where==='helper'?'a Talby helper':'Talby';
  return `${where} stopped unexpectedly on ${when}${fresh.length>1?` (${fresh.length} times)`:''}. Nothing was sent anywhere. To help fix it, say “Send the crash report” and your email app opens with the details for you to read before sending, or say “Delete the crash report”.`;
}
function reportText(entries){
  return entries.map(e=>[`${new Date(e.at).toISOString()} · Talby ${e.version} · ${e.where} · ${e.kind}`,e.message,...e.stack.map(f=>'  '+f)].join('\n')).join('\n\n');
}
function parseCrashAsk(text){
  const t=fold(text);
  if(/^(?:send|email|mail) (?:the |that |a )?crash (?:report|details|log)$/.test(t))return {type:'help',topic:'crash-send'};
  if(/^(?:show|open|read)(?: me)? (?:the |that )?crash (?:report|details|log)$/.test(t))return {type:'help',topic:'crash-show'};
  if(/^(?:delete|clear|remove|forget|discard) (?:the |that )?crash (?:report|details|log)s?$/.test(t))return {type:'help',topic:'crash-delete'};
  return null;
}
module.exports={CrashLog,entry,frames,offerMessage,reportText,parseCrashAsk,LIMIT};
