'use strict';
// "Pause the music in 20 minutes", "Open YouTube at 9", "Mute for ten minutes" (CAT-A386): the request is kept with its
// time next to the timers, where it can be seen and cancelled, and runs by itself when the time comes.
// Signature: "for ten minutes" does it now and puts it back by itself, also when Talby was restarted in between.
// Only things that lose no work may run with nobody watching. The words are read and checked again at that moment.
const {humanDuration}=require('./everyday-commands.cjs');
const LENGTH="(?:(?:\\d+(?:\\.\\d+)?|an?|half an?|[a-z]+(?:[ -][a-z]+)?)(?: and a half)?) (?:seconds?|secs?|minutes?|mins?|hours?|hrs?)(?: and (?:a half|(?:\\d+|[a-z]+(?:[ -][a-z]+)?) (?:minutes?|mins?|seconds?|secs?)))?";
const CLOCK="(?:(?:half past|quarter past|quarter to) )?(?:\\d{1,2}(?:[:.]\\d{2})?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|noon|midday|midnight)(?: ?(?:am|pm|a\\.m\\.|p\\.m\\.|o'?clock))?(?: (?:tonight|tomorrow(?: (?:morning|afternoon|evening|night))?|in the (?:morning|afternoon|evening)))?";
const LEAD=/^(?:(?:hey |ok |okay )?talby[,:]? )?(?:(?:can|could|would) you )?(?:please )?/i;
const TAIL=/(?:,? (?:please|thanks|thank you))*[.!?]*$/i;
const AFTER=new RegExp(`^(.{3,80}?),? (?:in|after) (${LENGTH})(?: from now)?$`,'i'),FIRST=new RegExp(`^(?:in|after) (${LENGTH}),? (.{3,80})$`,'i');
const AT=new RegExp(`^(.{3,80}?),? at (${CLOCK})$`,'i'),AT_FIRST=new RegExp(`^at (${CLOCK}),? (.{3,80})$`,'i'),DURING=new RegExp(`^(.{3,80}?),? for (?:the next |about |another )?(${LENGTH})$`,'i');
const UNTIL=new RegExp(`^(.{3,80}?),? (?:until|till) (${CLOCK})$`,'i');

const CONTROLS=new Set(['volume-set','volume-up','volume-down','mute','unmute','brightness-set','brightness-up','brightness-down','dark-mode','wifi-settings','bluetooth-settings','screen-off','lock','sound-device']);
const OPENS=new Set(['app','start-app','website','address','known-folder','screenshot','show-desktop']);
// Nothing here closes a window, writes, sends, types or clicks.
function mayRunLater(action){
  if(!action)return false;
  // Letting the PC sleep again only takes back Talby's own request to stay awake.
  if(action.type==='system'&&action.control==='keep-awake')return action.minutes===0;
  if(action.type==='system')return CONTROLS.has(action.control)&&!(/^(?:wifi|bluetooth)-settings$/.test(action.control)&&!action.state);
  if(action.type==='media')return ['pause','play','next','previous','stop'].includes(action.key)&&Object.keys(action).length===2;
  // “Open Spotify and turn the volume to 30”: each step on its own must be allowed.
  if(action.type==='plan')return Array.isArray(action.steps)&&action.steps.length>0&&action.steps.length<=4&&action.steps.every(step=>step?.type!=='plan'&&mayRunLater(step));
  return OPENS.has(action.type);
}
// With nobody there to say which player, “play music” means going on with what was playing.
function plainWords(words){return words.replace(/^(?:play|start|put on) (?:some |the |my )?(?:music|songs?|tunes)$/i,'Resume the music');}
// What puts it back. Only a change with one plain opposite has one.
function putBack(action){
  if(action?.type==='media')return action.key==='pause'?'Resume the music':null;
  if(action?.type!=='system')return null;
  const {control,state}=action,other=state==='on'?'off':'on';
  if(control==='mute')return 'Unmute the sound';
  if(control==='keep-awake'&&action.minutes>0)return 'Let my PC sleep';
  if(control==='wifi-settings'&&state)return `Turn ${other} Wi-Fi`;
  if(control==='bluetooth-settings'&&state)return `Turn ${other} Bluetooth`;
  if(control==='dark-mode')return `Turn ${other} dark mode`;
  const step=/^(volume|brightness)-(up|down)$/.exec(control);
  return step?`Turn the ${step[1]} ${step[2]==='up'?'down':'up'}${action.step?` by ${action.step}%`:''}`:null;
}
// interpret reads one plain request; the times are read by the same words timers and alarms use.
function parseLater(text,interpret){
  if(typeof text!=='string'||text.length>160||!/ (?:in|after|at|for|until|till) |^(?:in|after|at) /i.test(text))return null;
  const said=text.replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim().replace(LEAD,'').replace(TAIL,'');
  const read=words=>{try{return interpret(words);}catch{return null;}};
  const seconds=words=>{const t=read('set a timer for '+words);return t?.type==='timer'&&!t.label?t.seconds:null;};
  const until=words=>{const t=read('set an alarm for '+words);return t?.type==='timer'?t.seconds:null;};
  const tidy=words=>plainWords(words.replace(LEAD,'').replace(/^(?:then |and )/i,'').trim());
  const later=(words,wait,when)=>{
    const run=tidy(words),action=wait&&read(run);
    if(action?.type==='window'&&action.op==='close')return {type:'clarify',message:`I don’t close windows on my own, because unsaved work could be lost. Say “Remind me ${when} to ${asPromise(run)}” and I’ll tell you when it’s time.`};
    return mayRunLater(action)?{type:'timer',seconds:Math.max(1,Math.round(wait)),label:run.charAt(0).toUpperCase()+run.slice(1),run}:null;
  };
  let m;
  // “Mute until five”, “Keep the screen on until 6” (CAT-A408).
  if((m=UNTIL.exec(said))){
    const run=tidy(m[1]),action=read(run),wait=putBack(action)&&until(m[2]);if(!wait)return null;
    if(action.control==='keep-awake')return wait<=12*3600?{...action,minutes:Math.max(1,Math.ceil(wait/60))}:{type:'clarify',message:'I can keep this PC awake for up to 12 hours at a time.'};
    const back=putBack(action);return mayRunLater(action)?{type:'plan',steps:[action,{type:'timer',seconds:wait,label:back,run:back,back:true}]}:null;
  }
  if((m=DURING.exec(said))){
    const run=tidy(m[1]),action=read(run),back=mayRunLater(action)?putBack(action):null,wait=back&&seconds(m[2]);
    return wait?{type:'plan',steps:[action,{type:'timer',seconds:wait,label:back,run:back,back:true}]}:null;
  }
  if((m=AFTER.exec(said)))return later(m[1],seconds(m[2]),'in '+m[2]);
  if((m=FIRST.exec(said)))return later(m[2],seconds(m[1]),'in '+m[1]);
  if((m=AT.exec(said)))return later(m[1],until(m[2]),'at '+m[2]);
  if((m=AT_FIRST.exec(said)))return later(m[2],until(m[1]),'at '+m[1]);
  return null;
}
const clock=at=>`${String(at.getHours()).padStart(2,'0')}:${String(at.getMinutes()).padStart(2,'0')}`;
const asPromise=label=>(label.charAt(0).toLowerCase()+label.slice(1)).replace(/\bmy\b/gi,'your');
function laterMessage({label,seconds},now=new Date()){
  const at=new Date(now.getTime()+seconds*1000),tomorrow=at.toDateString()!==now.toDateString();
  return `I’ll ${asPromise(label)} in ${humanDuration(seconds)}${seconds>=60?`, at ${clock(at)}${tomorrow?' tomorrow':''}`:''}.`;
}
// Late because the PC slept or Talby was closed: putting something back is still right, starting something new is not.
const LATE_MS=2*60*1000;
function due(timer,now=Date.now()){return timer.back===true||now-timer.due<=LATE_MS?'run':'missed';}
const missedMessage=timer=>`I didn’t ${asPromise(timer.label)} at ${clock(new Date(timer.due))}, because this PC was asleep or Talby was closed.`;
module.exports={parseLater,asPromise,plainWords,mayRunLater,putBack,laterMessage,due,missedMessage,LATE_MS};
