'use strict';
const {clockTime}=require('./clock.cjs');
// The shore log: Tolby's activity view. Dots have an "Activity View" to follow what they did between chats; Tolby's is a
// short, plain list kept on this PC: what it noticed, what it ran for you, what you told it, each with when and why.
// At most 60 lines of at most 160 characters; no file contents, no screen words, nothing sent anywhere.
const MAX=60,KINDS=['noticed','ran','checked','rule','feedback','name'];
const ICON={noticed:'👀',ran:'▶',checked:'🔎',rule:'📏',feedback:'👍',name:'🏷'};
const clip=(s,n)=>String(s??'').replace(/[\r\n\t]+/g,' ').replace(/\s+/g,' ').trim().slice(0,n);
function clean(list){
  if(!Array.isArray(list))return [];
  return list.filter(e=>e&&KINDS.includes(e.kind)&&Number.isFinite(e.at)&&typeof e.text==='string').slice(0,MAX).map(e=>({kind:e.kind,at:e.at,text:clip(e.text,160),why:clip(e.why,160)}));
}
function add(list,entry,now=Date.now()){
  const e={kind:KINDS.includes(entry.kind)?entry.kind:'noticed',at:now,text:clip(entry.text,160),why:clip(entry.why,160)};
  if(!e.text)return clean(list);
  const cur=clean(list);if(cur[0]&&cur[0].kind===e.kind&&cur[0].text===e.text&&now-cur[0].at<60000)return cur;
  return [e,...cur].slice(0,MAX);
}
const two=n=>String(n).padStart(2,'0');
function render(list,{now=Date.now(),name='Tolby',limit=12}={}){
  const cur=clean(list);if(!cur.length)return `${name}’s log is empty. When ${name} notices something, runs a routine or follows a rule, it shows up here with the reason.`;
  const day=d=>new Date(d).toDateString(),today=day(now);
  const lines=cur.slice(0,limit).map(e=>{const d=new Date(e.at),when=(day(e.at)===today?'':d.toLocaleDateString('en-GB',{weekday:'short'})+' ')+clockTime(d);return `${when}  ${ICON[e.kind]} ${e.text}${e.why?`\n         why: ${e.why}`:''}`;});
  return `${name}’s log (newest first):\n${lines.join('\n')}${cur.length>limit?`\n…and ${cur.length-limit} older.`:''}\nSay “Clear Tolby’s log” to erase it.`;
}
function parse(text){
  const s=String(text||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[’']/g,'').replace(/[^a-z ]+/g,' ').replace(/\s+/g,' ').trim().replace(/^(?:hey )?(?:talby|tolby) /,'').replace(/^tolby /,'');
  if(/^(?:show|open|see|read) (?:me )?(?:tolbys |the )?(?:tolby )?(?:log|activity|shore log)$|^what did tolby (?:do|check|notice|run)(?: today| lately| recently| while i was away)?$|^what has tolby been (?:doing|up to)$/.test(s))return {type:'help',topic:'tolby-log'};
  if(/^(?:clear|erase|delete|empty) (?:tolbys |the )?(?:tolby )?(?:log|activity)$/.test(s))return {type:'help',topic:'tolby-log-clear'};
  return null;
}
module.exports={MAX,KINDS,clean,add,render,parse};
