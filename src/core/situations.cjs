'use strict';
// "I'm on a call", "Movie time", "Be right back" (CAT-A388): say what is happening, not which settings to change.
// Signature: "I'm back" or "The meeting's over" puts back only what Talby changed, and only if it is still that way.
// Music that was already paused stays paused, and dark mode that was already on stays on. Also after a restart.
// Nothing here closes, sends, locks or mutes anything: a call needs its sound.
const HOUR=3600000,KEEP_MS=14*HOUR;
const KINDS=Object.freeze({
  call:{pause:true,silent:true,hours:1,over:'the call'},
  present:{pause:true,silent:true,awake:true,hours:2,over:'your presentation'},
  movie:{silent:true,dark:true,awake:true,hours:3,over:'the movie'},
  away:{pause:true,hours:1,over:'your break'},
  sleep:{pause:true,over:'the night'}
});
const IM="(?:i'm|i am|im|we're|we are)(?: (?:just|now|about to be))?";
const START=[
  ['call',new RegExp(`^(?:${IM} (?:(?:on|in|joining|getting on|going (?:into|to)|entering|starting) (?:a|an|my|the|another) (?:(?:video|phone|team|teams|zoom|work|quick|short|online|google|conference) )?(?:call|meeting|interview|video ?conference)|on the phone)|(?:my|the|a) (?:call|meeting|interview) (?:is starting|starts now|just started|has started)|meeting (?:time|mode))$`)],
  ['present',new RegExp(`^(?:${IM} (?:presenting|giving (?:a|my|the) (?:presentation|talk)|(?:about to|going to) present|sharing my screen)|presentation (?:time|mode))$`)],
  ['movie',new RegExp(`^(?:${IM} (?:watching|going to watch|about to watch) (?:a|the|my|an) (?:movie|film|show|series|episode)|(?:it's |its )?(?:movie|film) (?:time|night|mode)|(?:let's|lets) watch a (?:movie|film)|cinema mode)$`)],
  ['away',new RegExp(`^(?:(?:i'll |i will |ill )?be right back|brb|(?:i'll|i will|ill) be back(?: soon| in a (?:minute|bit|moment|second))?|back(?: in a (?:minute|bit|moment|second))?|${IM} (?:stepping (?:away|out)|heading out|going out|leaving(?: (?:now|my desk|the desk|the house))?|off to lunch|(?:going|off) (?:to|for|on) (?:lunch|dinner|breakfast|a walk|a break|a coffee|my break|my lunch)|having (?:lunch|dinner|breakfast)|(?:taking|on) a (?:break|walk|lunch break)))$`)],
  ['sleep',new RegExp(`^(?:${IM} (?:going|off|heading) to (?:bed|sleep)|bed ?time|(?:it's |its )?time for bed|sleep mode)$`)]
];
// "Get me ready for a meeting", "set me up for a movie": the same situations, asked the other way round (CAT-A630).
const READY=/^(?:(?:can|could) you )?(?:(?:get|make) (?:me )?(?:ready|set up)|set (?:me )?up) for (?:(?:a|an|my|the) )?((?:(?:video|phone|team|teams|zoom|work|online|google|conference) )?(?:call|meeting|interview)|presentation|talk|movie|film|bed|sleep)$/;
const READY_KIND=[[/call|meeting|interview/,'call'],[/presentation|talk/,'present'],[/movie|film/,'movie'],[/bed|sleep/,'sleep']];
const OVER="(?:is over|'s over|s over|over|is done|'s done|is finished|'s finished|finished|ended|has ended|just ended)";
const END=new RegExp(`^(?:(?:the |my |our )?(?:call|meeting|interview|presentation|talk|movie|film|show|episode|break)(?: |(?='))${OVER}|(?:i'm|i am|im) (?:done|finished) (?:with )?(?:(?:the|my) )?(?:call|meeting|interview|presentation|presenting|movie|film|talk)|(?:i'm|i am|im) (?:off the (?:phone|call)|out of (?:the|my) (?:meeting|call|interview))|(?:exit|end|leave|stop) (?:movie|meeting|call|presentation|cinema|sleep) mode)$`);
const LEAD=/^(?:(?:hey |ok |okay )?talby[,:]? )?(?:(?:ok|okay|so|hey|alright|well),? )?/,TAIL=/(?:,? (?:now|please|thanks|thank you|talby|guys))*[.!]*$/;
const TIMED=/^(.{3,60}),? (for(?: about| the next)?|until|till|in) (.{2,40})$/;

// interpret reads the length or the clock time with the same words timers and alarms use.
function parseSituation(text,interpret){
  if(typeof text!=='string'||text.length>120)return null;
  const said=text.toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim().replace(LEAD,'').replace(TAIL,'');
  if(END.test(said))return {type:'help',topic:'situation',op:'end'};
  const ready=READY.exec(said)?.[1],asked=ready&&READY_KIND.find(([re])=>re.test(ready))[1];
  if(asked)return {type:'help',topic:'situation',op:'start',name:asked};
  const kindOf=words=>START.find(([,re])=>re.test(words))?.[0];
  const whole=said!=='back'&&kindOf(said);if(whole)return {type:'help',topic:'situation',op:'start',name:whole};
  const m=TIMED.exec(said),name=m&&kindOf(m[1].replace(/,$/,''));
  if(!name)return null;
  // "I'm going to bed in ten minutes" is not now; only "back in ten minutes" says how long.
  if(m[2]==='in'&&!(name==='away'&&/back$/.test(m[1])))return null;
  let timer=null;try{timer=interpret((/^(?:until|till)$/.test(m[2])?'set an alarm for ':'set a timer for ')+m[3].replace(/^hour$/,'an hour'));}catch{}
  const seconds=timer?.type==='timer'&&timer.seconds;
  return seconds>=60&&seconds<=12*3600?{type:'help',topic:'situation',op:'start',name,seconds:Math.round(seconds)}:null;
}
const clock=at=>require('./clock.cjs').clockTime(at);
function untilOf(name,seconds,now){
  if(seconds)return now+seconds*1000;
  if(name!=='sleep')return now+KINDS[name].hours*HOUR;
  const d=new Date(now);if(d.getHours()>=8)d.setDate(d.getDate()+1);d.setHours(8,0,0,0);return d.getTime();
}
// Saved with the settings, so it is checked like anything read from disk.
function cleanSituation(value,now=Date.now()){
  if(!value||typeof value!=='object'||!Object.hasOwn(KINDS,value.name)||!Number.isFinite(value.at)||!Number.isFinite(value.until)||value.at>now+60000||now-value.at>KEEP_MS||value.until-value.at>KEEP_MS)return null;
  const quiet=value.quiet;
  return {name:value.name,at:value.at,until:value.until,paused:typeof value.paused==='string'?value.paused.slice(0,200):'',dark:value.dark===true,awake:value.awake===true,
    quiet:quiet&&Number.isFinite(quiet.set)&&Number.isFinite(quiet.was)?{set:quiet.set,was:quiet.was}:null};
}
// Talby answers in writing, not aloud.
function silent(value,now=Date.now()){const s=cleanSituation(value,now);return !!s&&KINDS[s.name].silent===true&&now<s.until;}

const list=parts=>parts.length<2?parts.join(''):parts.slice(0,-1).join(', ')+' and '+parts.at(-1);
const sentence=s=>s.charAt(0).toUpperCase()+s.slice(1)+'.';
// deps: playing() → the app that is playing or '', pause(), resume(app) → bool, dark(on) → {before,now}, isDark(), awake(minutes),
// isAwake(), quietUntil. Each part is optional: a PC without one still gets the rest.
async function start({name,seconds},deps,previous=null,now=Date.now()){
  const kind=KINDS[name],until=untilOf(name,seconds,now),done=[],attempt=async work=>{try{return await work();}catch(error){if(error?.name==='AbortError')throw error;return null;}};
  // "Movie time" during "be right back": what the first one changed is still remembered.
  const old=cleanSituation(previous,now),state={name,at:now,until,paused:old?.paused||'',dark:old?.dark||false,awake:old?.awake||false,quiet:{set:Math.max(until,deps.quietUntil||0),was:old?.quiet&&old.quiet.set===deps.quietUntil?old.quiet.was:deps.quietUntil||0}};
  const [app,theme]=await Promise.all([kind.pause?attempt(async()=>{const playing=await deps.playing();return playing&&await deps.pause()?playing:null;}):null,kind.dark?attempt(()=>deps.dark(true)):null]);
  if(app){state.paused=app;done.push('paused '+deps.nameOf(app));}
  if(theme?.now===true&&theme.before===false){state.dark=true;done.push('turned dark mode on');}
  if(kind.awake&&!deps.isAwake()&&await attempt(()=>{deps.awake(Math.min(720,Math.max(1,Math.ceil((until-now)/60000))));return true;})){state.awake=true;done.push('kept the screen on');}
  const held=`${done.length?'I':'I’ll'} ${done.length?list(done)+', and I’ll ':''}`;
  const calm=kind.silent?`stay quiet and answer in writing until ${clock(until)}`:`hold nudges until ${clock(until)}`;
  const close={call:'Say “The call’s over” when you’re done.',present:'Say “I’m done presenting” when you finish.',movie:'Enjoy it. “The movie’s over” puts everything back.',away:'Say “I’m back” when you return.',sleep:'Sleep well.'}[name];
  return {state,message:`${held}${calm}. ${close}`};
}
async function end(value,deps,now=Date.now()){
  const s=cleanSituation(value,now);if(!s)return null;
  const done=[],attempt=async work=>{try{return await work();}catch(error){if(error?.name==='AbortError')throw error;return null;}};
  // Music comes back after a call or a break, not hours later and not on waking up.
  const [music,theme]=await Promise.all([s.paused&&s.name!=='sleep'&&now-s.at<=3*HOUR?attempt(async()=>!(await deps.playing())&&await deps.resume(s.paused)):null,s.dark?attempt(async()=>(await deps.isDark())===true&&(await deps.dark(false)).now===false):null]);
  if(music)done.push(deps.nameOf(s.paused)+' is playing again');
  if(theme)done.push('light mode is back');
  if(s.awake&&deps.isAwake())await attempt(()=>deps.awake(0));
  const quietUntil=s.quiet&&deps.quietUntil===s.quiet.set?(s.quiet.was>now?s.quiet.was:0):deps.quietUntil||0;
  return {quietUntil,message:done.length?sentence(list(done)):'Everything is as you left it.',changed:done.length>0,name:s.name};
}
module.exports={parseSituation,cleanSituation,silent,start,end,KINDS,KEEP_MS};
