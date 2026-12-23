'use strict';
const {randomUUID}=require('node:crypto');
const {spokenNumbers}=require('./desktop-commands.cjs');
const {appKey,appMatchesProcess}=require('./app-catalog.cjs');
const fold=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[.!?,]/g,'').trim();
function appendMessage(chat,{role,text,kind,taskId=null,contentType,source,utteranceId,status='completed',fix},now=Date.now()){
  const message={id:randomUUID(),conversationId:chat.id,taskId,role,text,kind,...(fix?{fix}:{}),contentType:contentType||(role==='user'?'user-message':kind==='error'?'recovery':kind==='action-needed'?'permission':kind==='clarification'?'clarification':'response'),status,revision:1,time:now,updatedAt:now,sequence:(chat.sequence||0)+1,...(source?{source}:{}),...(utteranceId?{utteranceId}:{})};
  chat.sequence=message.sequence;chat.messages.push(message);chat.messages=chat.messages.slice(-300);return message;
}
function interactionView(chat,scope,task){
  const pending=chat?.pendingClarification?.scope===scope?chat.pendingClarification:null;
  const paused=chat?.pausedClarification?.scope===scope?chat.pausedClarification:null;
  return {conversationId:chat?.id||null,sequence:chat?.sequence||0,pending,paused,task:task&&(!pending||task.taskId===pending.taskId)?task:null,recent:chat?.messages.slice(-12)||[]};
}
function setQuestion(chat,{scope,taskId,kind,question,slots={},needsWindowAccess=false}){
  chat.pendingClarification={id:randomUUID(),conversationId:chat.id,scope,taskId,kind,question,slots,needsWindowAccess,answered:false,createdAt:Date.now()};return chat.pendingClarification;
}
function restoreQuestion(value,chatId){
  if(!value||value.conversationId!==chatId||!['desktop-split','desktop-position','timer','note','open','command','player','meant'].includes(value.kind)||typeof value.scope!=='string'||typeof value.taskId!=='string'||typeof value.question!=='string'||value.question.length>4000||value.answered!==false)return null;
  // Restarts retain the question, never a window capability or queued side effect.
  const requested=value.slots?.requested;
  if(value.kind==='desktop-position'){
    if(!positionRequest(requested))return null;
    return {...value,slots:{requested:{name:requested.name,position:requested.position}},restored:true};
  }
  // The guess is asked again after a restart only if its words came through whole.
  if(value.kind==='meant')return typeof value.slots?.command==='string'&&value.slots.command.length<=60?{...value,slots:{command:value.slots.command,...(typeof value.slots.heard==='string'&&value.slots.heard.length<=60?{heard:value.slots.heard}:{})},restored:true}:null;
  if(value.kind==='player')return {...value,slots:typeof value.slots?.request==='string'&&value.slots.request.length<=300?{request:value.slots.request}:{},restored:true};
  if(value.kind==='timer'&&typeof value.slots?.reminder==='string'&&value.slots.reminder.length<=240)return {...value,slots:{reminder:value.slots.reminder},restored:true};
  const names=requested&&[requested.left,requested.right].every(v=>typeof v==='string'&&v.trim()&&v.length<=120)?{requested:{left:requested.left,right:requested.right}}:{};
  return {...value,slots:names,restored:true};
}
function matchingWindows(raw,windows){
  const text=fold(raw).replace(/^(?:the )?(?:window |παραθυρο |το )?/,'');
  const numeric=spokenNumbers(text);
  if(/^\d+$/.test(numeric))return windows.filter(w=>String(w.index)===numeric);
  if(!text)return [];
  const app=appKey(text);
  if(app)return windows.filter(window=>appMatchesProcess(app,window.app));
  return windows.filter(window=>{
    const process=typeof window.app==='string'?fold(window.app).replace(/\.exe$/i,''):'';
    const title=typeof window.title==='string'?fold(window.title):'';
    const parts=title.split(/ (?:-|–|\|) /);
    return process===text||title===text||parts[0]===text||parts.at(-1)===text;
  });
}
function windowChoice(raw,windows){
  const matches=matchingWindows(raw,windows);
  return matches.length===1?matches[0]:null;
}
const manageable=windows=>windows.filter(w=>(w.mode==='manage'||w.mode==='control')&&w.expiresAt>Date.now());
const continueReply=/^(?:yes|yeah|ok|okay|continue|try again|ναι|υεσ|συνεχισε)[.!]?$/i;
function positionRequest(requested){
  return typeof requested?.name==='string'&&requested.name.trim()&&requested.name.length<=120&&['left','right'].includes(requested.position);
}
function resolveNamedPosition(requested,raw,windows){
  if(!positionRequest(requested))return {question:'Name a connected window and the side of the screen.',slots:{}};
  const matches=matchingWindows(requested.name,manageable(windows));
  const selected=!raw.trim()||continueReply.test(raw.trim())?(matches.length===1?matches[0]:null):windowChoice(raw,matches);
  if(selected)return {intent:{type:'desktop-position',index:selected.index,position:requested.position}};
  const slots={requested};
  if(!matches.length)return {question:`Open ${requested.name} if needed. In Access & extensions, connect its window with Focus & positioning, then say “continue”.`,slots,needsWindowAccess:true};
  return {question:`Which ${requested.name} window should I put on the ${requested.position}? `+matches.map(w=>`${w.index}. ${w.title}`).join(' · '),slots};
}
function resolveSplit(pending,raw,windows){
  const available=manageable(windows);
  const requested=pending.slots?.requested;
  const left=pending.slots?.left;
  // A saved index is usable only while its original capability still exists.
  const boundLeft=left&&available.find(w=>w.index===left.index&&w.id===left.id);
  if(requested){
    const matches=[matchingWindows(requested.left,available),matchingWindows(requested.right,available)];
    const selected=raw.trim()&&!continueReply.test(raw.trim())?windowChoice(raw,available):null;
    const waitingSide=pending.slots?.chooseSide;
    if(!waitingSide&&boundLeft&&selected&&selected.id!==boundLeft.id)return {intent:{type:'desktop-split',left:boundLeft.index,right:selected.index}};
    const fixed=boundLeft&&matches[0].some(window=>window.id===boundLeft.id)?boundLeft:null;
    const a=waitingSide==='left'&&matches[0].some(window=>window.id===selected?.id)?selected:fixed||(matches[0].length===1?matches[0][0]:null);
    const b=waitingSide==='right'&&matches[1].some(window=>window.id===selected?.id)?selected:matches[1].length===1?matches[1][0]:null;
    if(a&&b&&a.id!==b.id)return {intent:{type:'desktop-split',left:a.index,right:b.index}};
    const others=exclude=>available.filter(w=>!exclude.some(x=>x&&x.id===w.id)).slice(0,6).map(w=>w.index+'. '+(w.title||w.app));
    if(a&&b&&a.id===b.id){const list=others([a]);return {question:`“${requested.left}” and “${requested.right}” are the same window (${a.title||a.app}). ${list.length?'Which other window should go beside it? '+list.join(' · '):'Connect another window with Focus & positioning in Access & extensions, then say “continue”.'}`,slots:{left:{index:a.index,id:a.id}}};}
    const missing=[!matches[0].length&&requested.left,!matches[1].length&&requested.right].filter(Boolean);
    if(missing.length){const list=others([a,b]);return {question:`Talby can’t move ${missing.map(m=>'“'+m+'”').join(' or ')} yet, because ${missing.length>1?'they aren’t':'it isn’t'} connected. Connect ${missing.length>1?'them':'it'} with Focus & positioning in Access & extensions, then say “continue”${list.length?', or choose another window: '+list.join(' · '):'.'}`,slots:{requested,...(missing.length===1&&(a||b)?{left:{index:(a||b).index,id:(a||b).id}}:{})},needsWindowAccess:true};}
    if(!a||!b){
      const side=a?'right':'left';
      const candidates=(side==='left'?matches[0]:matches[1]).filter(window=>window.id!==a?.id);
      return {question:'Which window should go on the '+side+'? '+candidates.map(window=>window.index+'. '+window.title).join(' · '),
        slots:{requested,chooseSide:side,...(a?{left:{index:a.index,id:a.id}}:{})}};
    }
  }
  const pieces=raw.split(/\s+(?:and|και)\s+/i);
  const choice=piece=>windowChoice(fold(piece).replace(/\s+(?:on (?:the )?(?:left|right)|στα (?:αριστερα|δεξια))\s*$/i,''),available);
  const currentLeft=piece=>/^(?:keep (?:my |the )?current task on the left|κρατα το τρεχον παραθυρο στα αριστερα)$/i.test(fold(piece));
  if(boundLeft&&pieces.length===2&&pieces.some(currentLeft)){const right=choice(pieces.find(piece=>!currentLeft(piece)));if(right&&right.id!==boundLeft.id)return {intent:{type:'desktop-split',left:boundLeft.index,right:right.index}};}
  if(pieces.length===2){let a=choice(pieces[0]),b=choice(pieces[1]);if(/on (?:the )?right|στα δεξια/i.test(pieces[0]))[a,b]=[b,a];if(a&&b&&a.id!==b.id)return {intent:{type:'desktop-split',left:a.index,right:b.index}};}
  const right=choice(raw);
  if(boundLeft&&right&&boundLeft.id!==right.id)return {intent:{type:'desktop-split',left:boundLeft.index,right:right.index}};
  if(!available.length)return {question:'Connect two windows with Focus & positioning in Access & extensions. Which connected windows should I place side by side?',slots:requested?{requested}:{},needsWindowAccess:true};
  return {question:(boundLeft?'Which connected window should I place on the right?':'Which two connected windows should I place side by side?')+' '+available.map(w=>w.index+': '+w.title).join('; '),slots:{...(requested?{requested}:{}),...(boundLeft?{left:{index:boundLeft.index,id:boundLeft.id}}:{})}};
}
module.exports={appendMessage,interactionView,setQuestion,restoreQuestion,resolveSplit,resolveNamedPosition,windowChoice};
