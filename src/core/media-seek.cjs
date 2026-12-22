'use strict';
// Moving inside what is playing (CAT-A369): “Rewind 30 seconds”, “Skip to 2:30”, “Start it over”, and, when you missed a
// line, simply “What did he say?”. It works in any player that shares its timeline with Windows, the new place is read
// back from Windows before Talby says it moved, and “Undo that” returns to the exact spot you left.
const MAX=24*3600,MISSED=15,LITTLE=10;
const fold=v=>String(v).normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/’/g,"'").toLowerCase().trim().replace(/[.!?;]+$/,'');
const IN='(?: (?:in|of|on) (?:the |this |my )?(?:video|movie|film|song|track|episode|podcast|show))?';
const MEDIA='(?:the |this |that |my )?(?:video|movie|film|song|track|episode|podcast|show|it|that|this|music)';
const TIME='(\\d+(?:\\.\\d+)? (?:hours?|hrs?|minutes?|mins?|seconds?|secs?)(?:(?: and)? \\d+(?:\\.\\d+)? (?:minutes?|mins?|seconds?|secs?|hours?))*)';
const RX={
  back:new RegExp(`^(?:please )?(?:rewind|back|go back|back up|skip back(?:wards?)?|jump back(?:wards?)?|move back|wind back|take (?:me|it) back|scrub back)(?: ${MEDIA})?(?: by| about)? ${TIME}${IN}$`),
  ahead:new RegExp(`^(?:please )?(?:fast ?forward|forward|go forward|go ahead|skip(?: (?:ahead|forward|the next))?|jump(?: (?:ahead|forward))?|move forward|scrub forward)(?: ${MEDIA})?(?: by| about)? ${TIME}${IN}$`),
  alittle:new RegExp(`^(?:please )?(?:rewind|go back|skip back|jump back|back up)(?: ${MEDIA})? (?:a (?:little|bit|few seconds|little bit|moment)|slightly)${IN}$|^rewind(?: ${MEDIA})?$`),
  onlittle:new RegExp(`^(?:please )?(?:fast ?forward|skip ahead|skip forward|jump ahead|jump forward)(?: ${MEDIA})?(?: a (?:little|bit|few seconds|little bit|moment)| slightly)?${IN}$`),
  clock:new RegExp(`^(?:please )?(?:go|skip|jump|seek|fast ?forward|rewind|scrub|move)(?: ${MEDIA})? (?:back |ahead |forward )?to (?:minute )?(\\d{1,2}):([0-5]\\d)(?::([0-5]\\d))?( ?[ap]\\.?m\\.?)?${IN}$`),
  at:new RegExp(`^(?:please )?(?:skip|jump|seek|fast ?forward|rewind|scrub|go)(?: ${MEDIA})? (?:back |ahead |forward )?to (?:the )?(?:${TIME}(?: mark| in)?|minute (\\d{1,3}))${IN}$`),
  middle:new RegExp(`^(?:please )?(?:go|skip|jump|fast ?forward|rewind)(?: ${MEDIA})? (?:back |ahead |forward )?to (?:the )?(?:middle|halfway(?: point)?|half ?way)${IN}$`),
  start:new RegExp(`^(?:please )?(?:(?:start|play) (?:the |this |that )?(?:video|movie|film|episode|podcast|show) (?:over|again|from the (?:start|beginning|top))|(?:start|play) (?:it|this|that) (?:over|from the (?:start|beginning|top))|(?:go|skip|jump|rewind)(?: ${MEDIA})? (?:back )?to (?:the )?(?:start|beginning) of (?:the |this )?(?:video|movie|film|song|track|episode|podcast|show)|rewind(?: ${MEDIA})? to (?:the )?(?:start|beginning)|(?:restart|replay) (?:the |this )?(?:video|movie|film|episode|podcast|show))$`),
  missed:/^(?:wait,? |sorry,? |hang on,? )?(?:what did (?:he|she|they|that (?:guy|man|woman|person)) (?:just )?say|what was that he said|what was that she said|i missed (?:that|what (?:he|she|they) (?:just )?said)|(?:play|run) that (?:bit|part|line|scene) (?:again|back)|replay (?:that|the last) (?:bit|part|line|scene))$/,
};
const seconds=text=>[...text.matchAll(/(\d+(?:\.\d+)?) (h|m|s)/g)].reduce((sum,[,n,u])=>sum+Number(n)*(u==='h'?3600:u==='m'?60:1),0);
// The words as numbers: “a minute and a half” is read by the same reader timers use.
function parseSeek(clean){
  if(typeof clean!=='string'||clean.length>120)return null;
  const s=fold(clean);if(!/^(?:please|from|rewind|back|go|skip|jump|move|wind|take|scrub|fast|forward|seek|start|play|restart|replay|repeat|run|wait|sorry|hang|what|i missed)\b/.test(s))return null;
  if(RX.missed.test(s))return {type:'media',key:'seek',by:-MISSED};
  if(/^(?:start (?:over|again)|play (?:that|it|this) (?:again|over)|replay(?: (?:that|it|this))?|(?:play |start )?from the (?:start|beginning|top))$/.test(s))return {type:'media',key:'seek',at:0};
  if(RX.start.test(s))return {type:'media',key:'seek',at:0};
  if(RX.middle.test(s))return {type:'media',key:'seek',part:0.5};
  if(RX.alittle.test(s))return {type:'media',key:'seek',by:-LITTLE};
  if(RX.onlittle.test(s))return {type:'media',key:'seek',by:LITTLE*3};
  let m=RX.clock.exec(s);
  if(m){if(m[4])return null;const at=m[3]?+m[1]*3600+ +m[2]*60+ +m[3]:+m[1]*60+ +m[2];return at<=MAX?{type:'media',key:'seek',at}:null;}
  if(!/second|sec\b|minute|\bmin|hour/.test(s))return null;
  const t=require('./intent.cjs').durationNumbers(s).replace(/\s+/g,' ');
  if((m=RX.back.exec(t)))return step({by:-seconds(m[1])});
  if((m=RX.at.exec(t)))return step({at:m[1]?seconds(m[1]):+m[2]*60});
  if((m=RX.ahead.exec(t)))return step({by:seconds(m[1])});
  return null;
}
function step(move){
  const [name,value]=Object.entries(move)[0],n=Math.round(value);
  return Math.abs(n)<=MAX&&(name==='at'||n)?{type:'media',key:'seek',[name]:n}:null;
}
function validateSeek(value){
  const moves=['by','at','part'].filter(k=>value[k]!==undefined);
  if(moves.length!==1)throw new Error('Say how far to go, or where to.');
  const n=value[moves[0]],ok=moves[0]==='by'?Number.isInteger(n)&&n!==0&&Math.abs(n)<=MAX:moves[0]==='at'?Number.isInteger(n)&&n>=0&&n<=MAX:Number.isFinite(n)&&n>0&&n<1;
  if(!ok)throw new Error('That is not a place in a video or song.');
  return {type:'media',key:'seek',[moves[0]]:n,...(value.app?{app:value.app}:{})};
}
const clock=ms=>{const s=Math.max(0,Math.round(ms/1000)),h=Math.floor(s/3600),m=Math.floor(s%3600/60),x=String(s%60).padStart(2,'0');return h?`${h}:${String(m).padStart(2,'0')}:${x}`:`${m}:${x}`;};
const span=s=>{const m=Math.floor(s/60),x=s%60;return [m&&`${m} minute${m===1?'':'s'}`,x&&`${x} second${x===1?'':'s'}`].filter(Boolean).join(' and ');};
// What to say once Windows has read the new place back.
function seekMessage(a,{from,to,length},what){
  if(to<1500)return `Back to the start of ${what}.`;
  if(length&&length-to<1500)return `Went to the end of ${what}.`;
  const moved=Math.round(Math.abs(to-from)/1000);
  if(a.by&&Math.abs(moved-Math.abs(a.by))<=3)return `Went ${a.by<0?'back':'ahead'} ${span(Math.abs(a.by))}, to ${clock(to)} in ${what}.`;
  return `Now at ${clock(to)} in ${what}.`;
}
module.exports={parseSeek,validateSeek,seekMessage,clock};
