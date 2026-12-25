'use strict';
const {clockTime}=require('./clock.cjs');
const {dateFormat}=require('./intl-cache.cjs');
// Everyday timing commands built on the existing timer action: focus sessions,
// reminders at a clock time, several timers at once, and a stopwatch.
// Input to the parsers is accent-free lower case (intent.cjs normalize()).

const MAX_SECONDS=86400;
// Reminders and alarms at a clock time may reach into the coming week, so “Remind me tomorrow at 9”
// and “Remind me on Friday at 10” work. Plain timers stay within 24 hours.
const CLOCK_MAX_SECONDS=7*86400+3600;

// "6 pm", "6:30pm", "18:30", "6", "στις 6 το απογευμα"
function parseClock(text){
  const t=text.trim().replace(/\s+/g,' ').replace(/\./g,'');
  let m=t.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm|a m|p m|πμ|μμ)?(?: (?:o'?clock|η ωρα))?(?: (?:in the |το |τη |την )?(morning|afternoon|evening|tonight|night|πρωι|μεσημερι|απογευμα|βραδυ))?$/);
  if(!m)m=t.match(/^(noon|midday|midnight|μεσημερι|μεσανυχτα)()()()$/);
  if(!m)return null;
  if(/^(noon|midday|μεσημερι)$/.test(m[1]))return {hour:12,minute:0,fixed:true};
  if(/^(midnight|μεσανυχτα)$/.test(m[1]))return {hour:0,minute:0,fixed:true};
  let hour=+m[1],minute=m[2]===undefined?0:+m[2];if(hour>23||minute>59)return null;
  const ampm=(m[3]||'').replace(' ',''),part=m[4]||'';
  const pm=/pm|μμ/.test(ampm)||/afternoon|evening|tonight|night|απογευμα|βραδυ/.test(part)||(/μεσημερι/.test(part)&&hour<5);
  const am=/am|πμ/.test(ampm)||/morning|πρωι/.test(part);
  if((pm||am)&&(hour<1||hour>12))return null;
  if(pm&&hour<12)hour+=12;if(am&&hour===12)hour=0;
  // A leading zero ("09:50", "07:30") is how a 24-hour clock is written, so it is never moved to the evening.
  return {hour,minute,fixed:pm||am||hour>12||hour===0||m[2]!==undefined&&hour>=13||/^0\d$/.test(m[1])};
}
// Seconds from now until the next occurrence. A bare "6" means whichever of
// 06:00 and 18:00 comes first.
function secondsUntil(clock,now=new Date(),dayOffset=0){
  const at=(h)=>{const d=new Date(now);d.setSeconds(0,0);d.setHours(h,clock.minute,0,0);d.setDate(d.getDate()+dayOffset);if(!dayOffset&&d<=now)d.setDate(d.getDate()+1);return d;};
  const options=[at(clock.hour)];if(!clock.fixed&&clock.hour<12)options.push(at(clock.hour+12));
  const target=options.sort((a,b)=>a-b)[0];
  return {seconds:Math.ceil((target-now)/1000),target};// rounded up: “at nine” never rings at 8:59:59
}
function clockLabel(date,greek){return clockTime(date,{},greek?'el-GR':'en-GB');}
// "tomorrow 09:00" when the time falls on the next calendar day; a time after midnight but before
// 5 AM stays plain ("tonight at 12:30" is still tonight to the person).
function dayClockLabel(date,now,greek){
  const days=Math.round((new Date(date).setHours(0,0,0,0)-new Date(now).setHours(0,0,0,0))/86400000);
  if(days<=0||days===1&&date.getHours()<5)return clockLabel(date,greek);
  if(days===1)return (greek?'αύριο ':'tomorrow ')+clockLabel(date,greek);
  return dateFormat(greek?'el-GR':'en-GB',{weekday:'long'}).format(date)+' '+clockLabel(date,greek);
}
// "on Friday", "next Monday", "this Sunday": days until that weekday (1–7; the same weekday is a week away).
const WEEKDAYS=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
function weekdayOffset(word,now){const i=WEEKDAYS.indexOf(word);if(i<0)return null;const d=(i-now.getDay()+7)%7;return d||7;}
// Before dawn, "tomorrow at 6" may mean this morning: Talby asks instead of guessing a day.
function predawnAmbiguous(clock,now,tomorrow){if(!tomorrow||now.getHours()>=6)return false;const today=secondsUntil(clock,now,0);return today.target.getDate()===now.getDate()&&today.seconds>0;}

// "remind me to study at 6 pm", "remind me at 6 to study", "θυμισε μου στις 6 να διαβασω"
// Map a span of accent-free text back to the user's own spelling.
function original(clean,folded,span){
  if(typeof clean!=='string')return span;
  const chars=[...clean.normalize('NFC')],map=[];let f='';
  for(let i=0;i<chars.length;i++){const c=chars[i].normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();for(const _ of c)map.push(i);f+=c;}
  const at=f.indexOf(span);if(at<0)return span;
  return chars.slice(map[at],map[at+span.length-1]+1).join('');
}
function parseClockReminder(s,now=new Date(),clean){
  const greek=/[Ͱ-Ͽ]/.test(s);
  // A part of the day without a clock time gets a stated default, shown in the reminder:
  // morning 09:00, afternoon 15:00, evening 19:00, tonight 20:00.
  const PARTS={'tomorrow morning':'tomorrow at 9 am','this morning':'at 9 am','in the morning':'at 9 am','this afternoon':'at 3 pm','tomorrow afternoon':'tomorrow at 3 pm','in the afternoon':'at 3 pm','this evening':'at 7 pm','tomorrow evening':'tomorrow at 7 pm','in the evening':'at 7 pm','tonight':'at 8 pm','tomorrow night':'tomorrow at 8 pm','αυριο το πρωι':'αυριο στις 9 το πρωι','το πρωι':'στις 9 το πρωι','το απογευμα':'στις 3 το απογευμα','αυριο το απογευμα':'αυριο στις 3 το απογευμα','το βραδυ':'στις 8 το βραδυ','αποψε':'στις 8 το βραδυ','αυριο το βραδυ':'αυριο στις 8 το βραδυ'};
  if(!/(?:^|\s)(?:at|στις)\s/.test(s)){
    const keys=Object.keys(PARTS).sort((a,b)=>b.length-a.length);
    for(const k of keys){const re=new RegExp(`^((?:remind me|(?:υπεν)?θυμισε(?: μου)?)) ${k} ((?:to|about|να|για) .+)$|^((?:remind me|(?:υπεν)?θυμισε(?: μου)?) (?:to|about|να|για) .+?) ${k}$`);const m=s.match(re);
      if(m){s=m[1]?`${m[1]} ${PARTS[k]} ${m[2]}`:`${m[3]} ${PARTS[k]}`;break;}}
  }
  // A weekday with a clock time rings that day: "remind me on Friday at 10 to pay rent".
  let weekday=null;
  if(/^remind me /.test(s)&&/ at /.test(s)){const w=s.match(/ (?:on )?(?:(?:this |next )?coming |this |next )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)(?= |$)/);
    if(w){weekday=weekdayOffset(w[1],now);s=s.slice(0,w.index)+' tomorrow'+s.slice(w.index+w[0].length);s=s.replace(/\s+/g,' ').trim();}}
  let m=s.match(/^remind me (?:to |about )(.+?) (tomorrow |today |tonight )?at (.+?)( tomorrow| today| tonight)?$/)||s.match(/^remind me (tomorrow |today |tonight )?at (.+?) (?:to|about) (.+)$/);
  let label,clockText,day;
  if(m&&/^remind me (?:to|about) /.test(s)){label=m[1];day=(m[2]||m[4]||'').trim();clockText=m[3];}
  else if(m){day=(m[1]||'').trim();clockText=m[2];label=m[3];}
  // "Set a reminder for tomorrow at 9 am" names no task: it still rings, as "Reminder".
  else if((m=s.match(/^remind me (tomorrow |today |tonight )?at (.+?)( tomorrow| today| tonight)?$/))&&!/ (?:to|about) /.test(m[2])){day=(m[1]||m[3]||'').trim();clockText=m[2];label='Reminder';}
  // "remind me at 9 tomorrow to call the bank": the day word follows the time.
  if(m&&clockText){const after=clockText.match(/^(.+?) (tomorrow|today|tonight)$/);if(after){clockText=after[1];day=day||after[2];}}
  if(!m){
    m=s.match(/^(?:υπενθυμισε|θυμισε)(?: μου)? (?:να |για )(.+?) (αυριο )?στις (.+)$/)||s.match(/^(?:υπενθυμισε|θυμισε)(?: μου)? (αυριο )?στις (.+?) (?:να|για) (.+)$/);
    if(!m)return null;
    if(/ (?:να|για) /.test(s.split(' στις ')[0])){label=m[1];day=(m[2]||'').trim();clockText=m[3];}else{day=(m[1]||'').trim();clockText=m[2];label=m[3];}
  }
  const clock=parseClock(clockText);
  if(!clock)return {type:'clarify',message:greek?'Δεν κατάλαβα την ώρα. Πες π.χ. «στις 6 το απόγευμα» ή «στις 18:30».':'I couldn’t read that time. Try “at 6 PM” or “at 18:30”.',clarification:{kind:'timer'}};
  // "tonight at 8" is 20:00, never 08:00 tomorrow.
  if(day==='tonight'&&!clock.fixed){if(clock.hour>=1&&clock.hour<12)clock.hour+=12;else if(clock.hour===12)clock.hour=0;clock.fixed=true;}
  const tomorrow=/tomorrow|αυριο/.test(day);
  let next=secondsUntil(clock,now,weekday||(tomorrow?1:0));
  // “At 5”, asked in the evening, is five tomorrow afternoon, not five in the morning (CAT-A418). A night owl's “at 1” is still tonight.
  if(!clock.fixed&&now.getHours()>=6&&clock.hour>=1&&clock.hour<=6&&next.target.getHours()===clock.hour&&next.seconds>4*3600){clock.hour+=12;clock.fixed=true;next=secondsUntil(clock,now,weekday||(tomorrow?1:0));}
  // Said early on that same weekday, next week is further off than a reminder reaches: it means today (CAT-A544).
  if(weekday===7&&next.seconds>CLOCK_MAX_SECONDS){const today=secondsUntil(clock,now,0);if(today.target.getDate()===now.getDate()){next=today;weekday=0;}}
  // Just after midnight, "tomorrow at 9" means the coming morning.
  if(tomorrow&&!weekday&&now.getHours()<4){const today=secondsUntil(clock,now,0);if(today.target.getDate()===now.getDate())next=today;}
  const {seconds,target}=next;
  if(seconds<1||seconds>CLOCK_MAX_SECONDS||!weekday&&seconds>2*86400||seconds>MAX_SECONDS&&!weekday&&predawnAmbiguous(clock,now,tomorrow)){
    const today=tomorrow&&!weekday&&secondsUntil(clock,now,0);const soon=today&&today.target.getDate()===now.getDate()?clockLabel(today.target,greek):null;
    return {type:'clarify',message:greek?'Μπορώ να ορίσω υπενθυμίσεις έως αύριο.':(soon?`Before dawn, “tomorrow” could mean this morning. For ${soon} today, say “Remind me at ${soon} to ${label.trim()}”. For the next morning, ask again after 6 AM.`:'Talby reminders at a time can be for today or tomorrow. Pick a time within the next two days.'),clarification:{kind:'timer'}};
  }
  return {type:'timer',seconds,label:(original(clean,s,label.trim())+' ('+dayClockLabel(target,now,greek)+')').slice(0,240)};
}

// "set an alarm for 7 am", "wake me up at 6:30 tomorrow", "ξυπνα με στις 7 το πρωι".
// An alarm rings at the next occurrence of that time (tomorrow when it has passed today),
// as a labelled timer, so it can reach into tomorrow, up to 48 hours ahead.
function parseClockAlarm(rest,greek,now=new Date()){
  if(typeof rest!=='string')return null;
  let t=rest.trim().replace(/\s+/g,' '),tomorrow=false;
  t=t.replace(/(^|\s)(?:tomorrow|αυριο)(?=\s|$)/,(m,a)=>{tomorrow=true;return a;}).replace(/\s+/g,' ').trim();
  t=t.replace(/^(?:(?:for|at|στις|για τις|για)\s+)+/,'').replace(/\s+(?:please|παρακαλω)$/,'').trim();
  if(tomorrow&&/^(?:morning|πρωι|το πρωι)\s/.test(t))t=t.replace(/^(?:morning|πρωι|το πρωι)\s+(?:at\s+|στις\s+)?/,'')+(greek?' το πρωι':' in the morning');
  const clock=parseClock(t);if(!clock)return null;
  let next=secondsUntil(clock,now,tomorrow?1:0);
  // Just after midnight, "tomorrow at 7" means the coming morning, not the day after.
  if(tomorrow&&now.getHours()<4){const today=secondsUntil(clock,now,0);if(today.target.getDate()===now.getDate())next=today;}
  const {seconds,target}=next;
  if(seconds<1||seconds>CLOCK_MAX_SECONDS||seconds>MAX_SECONDS&&predawnAmbiguous(clock,now,tomorrow)){
    // Awake before dawn, "tomorrow at 6" often means this morning: say which one Talby can set.
    const today=tomorrow&&secondsUntil(clock,now,0);const soon=today&&today.target.getDate()===now.getDate()?clockLabel(today.target,greek):null;
    return {type:'clarify',message:greek?'Μπορώ να βάλω ξυπνητήρι έως αύριο.'+(soon?` Για σήμερα στις ${soon}, πες «Ξύπνα με στις ${soon}».`:''):(soon?`Before dawn, “tomorrow” could mean this morning. For ${soon} this morning, say “Wake me up at ${soon}”. For the next morning, ask again after 6 AM.`:'Talby alarms can be for today or tomorrow. Pick a time within the next two days.'),clarification:{kind:'timer',slots:{alarm:true}}};
  }
  return {type:'timer',seconds,label:(greek?'Ξυπνητήρι':'Alarm')+' ('+clockLabel(target,greek)+')'};
}

function durationSeconds(text){
  const m=[...text.matchAll(/(\d+(?:[.,]\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s|ωρες|ωρα|λεπτα|λεπτο|δευτερολεπτα)(?![a-zα-ω])/g)];
  if(!m.length)return null;
  const total=m.reduce((sum,x)=>sum+Number(x[1].replace(',','.'))*(/^(h|ω)/.test(x[2])?3600:/^(s|δ)/.test(x[2])?1:60),0);
  return total>=1&&total<=MAX_SECONDS?Math.round(total):null;
}

// Focus sessions are labelled timers: "start a 25 minute focus session",
// "help me focus on this assignment for 40 minutes", "start a pomodoro".
function parseFocus(s){
  const greek=/[Ͱ-Ͽ]/.test(s);
  if(/^(?:(?:a|my|the) )?(?:pomodoro|pomodoro timer)$/.test(s))return {type:'timer',seconds:1500,label:'Focus session'};
  let m=s.match(/^(?:start|begin|set|run)(?: me)?(?: a| an| my)?(?: (\d+(?:[.,]\d+)?)(?:-| )?(minutes?|mins?|min|hours?|hour))? (?:focus|pomodoro|deep work|study)(?: session| timer| block| mode)?(?: (?:for|of) ([^]+?))?(?: (?:on|for) ([^]+))?$/);
  if(m){
    const seconds=m[1]?durationSeconds(m[1]+' '+m[2]):m[3]&&durationSeconds(m[3])?durationSeconds(m[3]):25*60;
    const topic=(m[4]||(m[3]&&!durationSeconds(m[3])?m[3]:'')).trim();
    return seconds?{type:'timer',seconds,label:('Focus session'+(topic?': '+topic:'')).slice(0,240)}:null;
  }
  m=s.match(/^(?:focus|study|deep work)(?: timer| session| block) (?:for )?(\d+(?:[.,]\d+)? ?(?:minutes?|mins?|min|hours?|hour))$/);
  if(m){const seconds=durationSeconds(m[1]);if(seconds)return {type:'timer',seconds,label:'Focus session'};}
  m=s.match(/^snooze(?: (?:it|the alarm|the timer|that))?(?: for)? (\d+(?:[.,]\d+)? ?(?:minutes?|mins?|min|hours?|hour|seconds?|secs?))$/);
  if(m){const seconds=durationSeconds(m[1]);if(seconds)return {type:'timer',seconds,label:'Snooze'};}
  // "Focus for 25 minutes", "Focus mode for an hour", "Study time for 45 minutes".
  m=s.match(/^(?:focus|deep work|study)(?: mode| time| session| block)? for (.+)$/);
  if(m){const seconds=durationSeconds(m[1]);if(seconds)return {type:'timer',seconds,label:'Focus session'};}
  m=s.match(/^help me (?:focus|concentrate|study)(?: on ([^]+?))? for (.+)$/)||s.match(/^(?:let me|i want to|i need to) (?:focus|concentrate)(?: on ([^]+?))? for (.+)$/);
  if(m){const seconds=durationSeconds(m[2]);return seconds?{type:'timer',seconds,label:('Focus session'+(m[1]?': '+m[1]:'')).slice(0,240)}:null;}
  m=s.match(/^(?:ξεκινα|βαλε)(?: μια| μου)? (?:συνεδρια )?(?:συγκεντρωσης|διαβασματος|pomodoro)(?: (?:για )?(.+?))?$/)||s.match(/^βοηθησε με να (?:συγκεντρωθω|διαβασω)(?: (?:στο|στην|για) (.+?))? για (.+)$/);
  if(m){const dur=m.length===4?m[2]:m[1];const topic=m.length===4?m[1]:null;const seconds=dur?durationSeconds(dur):25*60;return seconds?{type:'timer',seconds,label:('Συγκέντρωση'+(topic?': '+topic:'')).slice(0,240)}:null;}
  void greek;return null;
}

// "set one timer for 10 minutes and another for 25" → two timer steps
function parseMultipleTimers(s){
  const m=s.match(/^(?:set|start|create)(?: (?:one|a|two|three|\d))? timers? (?:for )?(.+?)(?:,| and| και) (?:another|one more|a second|a third|ενα ακομα)(?: one| timer)?(?: for| για)? (.+)$/)||s.match(/^(?:set|start) (?:two|three|[2-5]) timers(?: for)? (.+?)(?:,| and) (.+)$/);
  if(!m)return null;
  const parts=[m[1],...m[2].split(/,| and | και /)].map(x=>x.trim()).filter(Boolean);
  if(parts.length<2||parts.length>5)return null;
  const unitOf=p=>(p.match(/(hours?|hrs?|minutes?|mins?|seconds?|secs?|λεπτα|ωρες)/)||[])[1];
  const lastUnit=unitOf(parts[parts.length-1])||unitOf(parts[0])||'minutes';
  const steps=[];
  for(const p of parts){const seconds=durationSeconds(unitOf(p)?p:p+' '+lastUnit);if(!seconds)return null;steps.push({type:'timer',seconds});}
  return {type:'plan',steps};
}

const STOPWATCH_OPS=Object.freeze(['start','stop','reset','status','lap']);
function parseStopwatch(s){
  if(/^(?:start|begin|run|set|set up|open)(?: a| the| my)? stopwatch$|^(?:ξεκινα|βαλε)(?: ενα| το)? χρονομετρο αντιστροφης$|^(?:ξεκινα|βαλε) (?:το |ενα )?(?:χρονομετρο μετρησης|stopwatch)$/.test(s))return {type:'stopwatch',op:'start'};
  if(/^(?:stop|pause|end)(?: the| my)? stopwatch$|^σταματα το stopwatch$/.test(s))return {type:'stopwatch',op:'stop'};
  if(/^(?:reset|clear)(?: the| my)? stopwatch$/.test(s))return {type:'stopwatch',op:'reset'};
  if(/^(?:lap|split|mark a lap)$|^(?:add a |record a )?lap(?: on the stopwatch)?$/.test(s))return {type:'stopwatch',op:'lap'};
  if(/^(?:how long has the stopwatch been running|stopwatch(?: status| time)?|what(?:'s| is) the stopwatch(?: at| time)?|what does the stopwatch say|check (?:the )?stopwatch)$/.test(s))return {type:'stopwatch',op:'status'};
  return null;
}
function humanDuration(seconds){const h=Math.floor(seconds/3600),m=Math.floor(seconds%3600/60),s=Math.round(seconds%60);return [h&&h+' h',m&&m+' min',(!h&&s)&&s+' s'].filter(Boolean).join(' ')||'0 s';}
// A timer is named the way it was asked for: 540 seconds is a “9-minute timer”, never a “540 second timer”.
function timerName(seconds){return (seconds%3600===0?seconds/3600+'-hour':seconds%60===0?seconds/60+'-minute':seconds+'-second')+' timer';}
function formatElapsed(ms){const t=Math.max(0,Math.floor(ms/1000)),h=Math.floor(t/3600),m=Math.floor(t%3600/60),sec=t%60;return (h?h+':'+String(m).padStart(2,'0'):String(m))+':'+String(sec).padStart(2,'0');}
// Pure state transition: Talby stores {running, startedAt, elapsedMs, laps}.
function stopwatchStep(state,op,now=Date.now()){
  const s={running:false,startedAt:null,elapsedMs:0,laps:[],...(state||{})};
  const elapsed=()=>s.elapsedMs+(s.running?now-s.startedAt:0);
  if(op==='start'){if(s.running)return {state:s,message:`The stopwatch is already running: ${formatElapsed(elapsed())}.`};return {state:{...s,running:true,startedAt:now},message:s.elapsedMs?`Stopwatch resumed at ${formatElapsed(s.elapsedMs)}.`:'Stopwatch started.'};}
  if(op==='stop'){if(!s.running)return {state:s,message:s.elapsedMs?`The stopwatch is already stopped at ${formatElapsed(s.elapsedMs)}.`:'The stopwatch isn’t running.'};const total=elapsed();return {state:{...s,running:false,startedAt:null,elapsedMs:total},message:`Stopwatch stopped at ${formatElapsed(total)}.`};}
  if(op==='reset')return {state:{running:false,startedAt:null,elapsedMs:0,laps:[]},message:'Stopwatch reset.'};
  if(op==='lap'){if(!s.running)return {state:s,message:'Start the stopwatch before recording a lap.'};const laps=[...s.laps,elapsed()].slice(-50);return {state:{...s,laps},message:`Lap ${laps.length}: ${formatElapsed(laps.at(-1))}.`};}
  if(op==='status')return {state:s,message:s.running?`The stopwatch is at ${formatElapsed(elapsed())} and running.`:s.elapsedMs?`The stopwatch is stopped at ${formatElapsed(s.elapsedMs)}.`:'The stopwatch isn’t running. Say “start a stopwatch”.'};
  throw new Error('Choose start, stop, reset, lap or status.');
}
function validStopwatchState(v){return v&&typeof v==='object'&&typeof v.running==='boolean'&&(v.startedAt===null||Number.isFinite(v.startedAt))&&Number.isFinite(v.elapsedMs)&&v.elapsedMs>=0&&Array.isArray(v.laps)&&v.laps.length<=50&&v.laps.every(Number.isFinite)?{running:v.running,startedAt:v.running?v.startedAt:null,elapsedMs:v.elapsedMs,laps:v.laps}:null;}

module.exports={original,humanDuration,timerName,parseClock,secondsUntil,parseClockReminder,parseClockAlarm,parseFocus,parseMultipleTimers,parseStopwatch,stopwatchStep,validStopwatchState,formatElapsed,STOPWATCH_OPS};
