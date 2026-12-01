'use strict';
// The desktop half of Talby's intelligence modes. The gateway applies the same
// names (server/intelligence.cjs); this file decides what stays on the PC.
const MODES=Object.freeze(['auto','quality','fast','cost','local','manual']);
const LEGACY=Object.freeze({free:'local',best:'quality'});
function normalizeMode(mode){const value=LEGACY[mode]??mode;return MODES.includes(value)?value:'auto';}
// "on-device" or a gateway model id such as "anthropic:claude-haiku-5-5".
function normalizeManualRoute(value){
  if(value==='on-device')return value;
  return typeof value==='string'&&/^[a-z]{2,20}:[A-Za-z0-9_.:/-]{1,120}$/.test(value)?value:null;
}
const HISTORY_TURNS=12,HISTORY_BYTES=6000;
// Recent question-and-answer turns for a cloud answer, newest kept first.
// Earlier turns are dropped whole rather than cut mid-sentence.
function cloudHistory(messages=[]){
  const kept=[];let bytes=0;
  for(const m of [...messages].reverse()){
    if(!['user','assistant'].includes(m?.role)||typeof m.text!=='string'||!m.text.trim()||m.status==='interrupted')continue;
    const size=Buffer.byteLength(m.text);
    if(kept.length>=HISTORY_TURNS*2||bytes+size>HISTORY_BYTES)break;
    bytes+=size;kept.unshift({role:m.role,text:m.text});
  }
  return kept;
}
// Multi-step planning benefits from a stronger model even when it reads simply.
// Mirrors the gateway classifier's planning category, in English and Greek.
function advancedTask(text){
  const s=String(text).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  return /\b(?:plan|schedule|organi[sz]e|map out)\b.{0,40}\b(?:my )?(?:week|month|trip|project|studies|study|exams?|budget|move|wedding|launch)\b/.test(s)||
    /\b(?:itinerary|roadmap|strategy)\b/.test(s)||/(?:σχεδιασε|οργανωσε|προγραμματισε|φτιαξε (?:ενα )?(?:προγραμμα|πλανο)).{0,40}(?:εβδομαδα|μηνα|ταξιδι|εργο|διαβασμα|εξετασεις|προυπολογισμο)/.test(s);
}
// Who may propose an action plan. The on-device model goes first when it can;
// cloud is a second opinion when it fails, or goes first in Quality priority and
// in Fast while the local model is still asleep. Local only never uses cloud.
function planRoute(account,{mode='auto',manualRoute=null,localReady=false,localWarm=false}={}){
  const m=normalizeMode(mode),manual=m==='manual'?normalizeManualRoute(manualRoute):null;
  const remote=m!=='local'&&!!(account?.configured&&account.signedIn&&account.plans?.[account.usage?.plan]?.cloudAvailable!==false);
  if(m==='local'||manual==='on-device')return {order:localReady?['local']:[],mode:m};
  if(m==='manual')return {order:manual&&remote?['cloud']:[],mode:m,route:manual};
  const cloudFirst=m==='quality'||m==='fast'&&!localWarm;
  const order=[...(cloudFirst&&remote?['cloud']:[]),...(localReady?['local']:[]),...(!cloudFirst&&remote?['cloud']:[])];
  return {order,mode:m};
}
module.exports={planRoute,advancedTask,MODES,normalizeMode,normalizeManualRoute,cloudHistory,HISTORY_TURNS,HISTORY_BYTES};
