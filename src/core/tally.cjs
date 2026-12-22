'use strict';
// “How much did you do without AI?” Talby keeps a plain count of what it finished and where: by itself on this PC,
// with a live web lookup, with the AI on this PC, or with cloud AI. Only numbers are kept, never a request or an answer.
const ROUTES=['pc','web','device','cloud'];
const WEB=new Set(['search','website','weather','news','define','research','address','site-find']);
const SILENT=new Set(['help','cancel','clarify','blocked','preference','listen','tally','repeat','speak']);
const whole=v=>Number.isFinite(v)&&v>=0?Math.min(Math.round(v),1e12):0;
function clean(value){
  if(!value||typeof value!=='object'||!Number.isFinite(value.since))return null;
  return {since:value.since,ms:whole(value.ms),...Object.fromEntries(ROUTES.map(r=>[r,whole(value[r])]))};
}
// The place a finished request was done, or null when it isn't something to count.
function routeOf(type,answered){
  if(SILENT.has(type))return null;
  if(type==='ai')return answered==='cloud'||answered==='openrouter'?'cloud':'device';
  return WEB.has(type)?'web':'pc';
}
function add(tally,route,ms,now=Date.now()){
  const next=clean(tally)||{since:now,ms:0,pc:0,web:0,device:0,cloud:0};
  if(!ROUTES.includes(route))return next;
  next[route]++;if(route==='pc')next.ms+=whole(ms);
  return next;
}
function parseTally(s){
  if(/^ποσα εκανες χωρις ai;?$/.test(s))return {type:'tally'};
  return /^(?:how (?:much|many(?: things| requests)?) (?:have you (?:done|handled)|did you (?:do|handle)) (?:for free|without (?:an? )?ai|on (?:this|my) (?:pc|computer))|what (?:have you done|did you do) (?:for free|without (?:an? )?ai)|how much have you (?:done|saved) (?:for )?me(?: for free| without ai)?|show (?:me )?(?:my |the )?free (?:count|actions|score))$/.test(s)?{type:'tally'}:null;
}
const count=(n,one,many=one+'s')=>n.toLocaleString('en-US')+' '+(n===1?one:many);
function report(tally,now=Date.now()){
  const t=clean(tally),total=t?ROUTES.reduce((sum,r)=>sum+t[r],0):0;
  if(!total)return 'I haven’t counted anything yet. Ask me for something, like “open Notepad” or “set a timer for 5 minutes”, then ask again.';
  const sameDay=new Date(t.since).toDateString()===new Date(now).toDateString();
  const since=sameDay?'Today':'Since '+new Date(t.since).toLocaleDateString('en-GB',{day:'numeric',month:'long'});
  const average=t.pc?t.ms/t.pc:0,speed=!t.pc?'':average<1000?', in '+Math.max(1,Math.round(average))+' ms on average':', in '+(average/1000).toFixed(1)+' s on average';
  const lines=[since+', out of '+count(total,'request')+':',
    '• '+count(t.pc,'done','done')+' by Talby itself on this PC, no AI and free'+speed+'.'];
  if(t.web)lines.push('• '+count(t.web,'live lookup','live lookups')+' on the web, free.');
  if(t.device)lines.push('• '+count(t.device,'answer')+' from the AI on this PC, free and private.');
  lines.push(t.cloud?'• '+count(t.cloud,'answer')+' from cloud AI.':'• Nothing went to cloud AI.');
  return lines.join('\n');
}
module.exports={clean,routeOf,add,parseTally,report};
