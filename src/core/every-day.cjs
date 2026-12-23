'use strict';
// "Open Outlook every weekday at 9", "Turn on dark mode every evening at 8", "Every morning, open my news" (CAT-A411).
// A repeating request is kept as one of the person's rules, so "Show my rules" and "Stop that rule" work for it too.
// Signature: "every morning" without a clock time means when you first sit down that morning, not a guess like 09:00.
// And if the PC was off at nine, what still helps (opening an app) is done when you are back, up to two hours later.
// Only what loses no work may run (mayRunLater), and it is checked again each time.
const {mayRunLater,asPromise,plainWords}=require('./later.cjs');
const DAY=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'],WORK=[1,2,3,4,5],REST=[0,6],ALL=[0,1,2,3,4,5,6];
const LATE_MS=2*3600000,ON_TIME_MS=2*60000,FIRST_FROM=5;
const HOURS={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12};
const HOUR=`(?:\\d{1,2}|${Object.keys(HOURS).join('|')})`;
const CLOCK=`(?:(?:half past|quarter past|quarter to) ${HOUR}|${HOUR}(?:[:.]\\d{2}| (?:fifteen|thirty|forty[ -]five|15|30|45))?|noon|midday|midnight)(?: ?(?:am|pm|a\\.m\\.?|p\\.m\\.?|o'?clock))?(?: (?:in the (?:morning|afternoon|evening)|at night))?`;
const NAMES=`(?:${DAY.map(d=>d+'s?').join('|')})`;
const DAYS=`(?:(?:every|each) (?:single )?(?:day|morning|afternoon|evening|night|weekday|work ?day|weekend|${NAMES}(?:,? (?:and |& )?${NAMES}){0,5})(?: (?:morning|afternoon|evening|night))?|daily|on (?:weekdays|work ?days|weekends|${DAY.map(d=>d+'s').join('|')})(?:,? (?:and )?(?:on )?(?:${DAY.map(d=>d+'s').join('|')})){0,5})`;
const WHEN=`(?:(${DAYS})(?:,? (?:at|around) (${CLOCK}))?|(?:at|around) (${CLOCK}),? (${DAYS}))`;
const FIRST=new RegExp(`^(?:from now on,? )?${WHEN}(?:,| )\\s*(?:then |please |i want you to |you should |can you |could you )*(.{3,80})$`),LAST=new RegExp(`^(.{3,80}?),? ${WHEN}$`);
const LEAD=/^(?:(?:hey |ok |okay )?talby[,:]? )?(?:(?:can|could|would) you )?(?:please )?/,TAIL=/(?:,? (?:please|thanks|thank you|from now on))*[.!?]*$/;
const pad=n=>String(n).padStart(2,'0');

// "8" with "evening" is 20:00, "11" with "night" is 23:00. A bare "6" is six in the evening: few people start at 06:00.
function clockTime(words,period=''){
  let s=String(words).toLowerCase().trim(),h,m=0,guessed=false;
  const said=/(?:in the |at )(morning|afternoon|evening|night)$/.exec(s);if(said){period=said[1];s=s.slice(0,said.index).trim();}
  const half=/ ?(a|p)\.?m\.?$/.exec(s);s=s.replace(/ ?(?:[ap]\.?m\.?|o'?clock)$/,'').trim();
  if(s==='midnight')return {time:'00:00',guessed};if(s==='noon'||s==='midday')return {time:'12:00',guessed};
  const past=/^(half past|quarter past|quarter to) (.+)$/.exec(s),plain=/^(\S+?)(?:[:. ](\S+(?:[ -]five)?))?$/.exec(past?past[2]:s);if(!plain)return null;
  h=HOURS[plain[1]]??Number(plain[1]);
  if(plain[2])m={fifteen:15,thirty:30,'forty five':45,'forty-five':45}[plain[2]]??Number(plain[2]);
  if(past){m=past[1]==='half past'?30:past[1]==='quarter past'?15:45;if(past[1]==='quarter to')h=h===1?12:h-1;}
  if(!Number.isInteger(h)||!Number.isInteger(m)||h>23||m>59||half&&(h<1||h>12))return null;
  if(half){if(half[1]==='p'&&h<12)h+=12;if(half[1]==='a'&&h===12)h=0;}
  else if(h<=12&&h>0){
    if(/afternoon|evening/.test(period))h=h===12?(period==='evening'?0:12):h+12;
    else if(period==='night')h=h===12?0:h<=5?h:h+12;
    else if(period!=='morning'&&h<=6){h+=12;guessed=true;}
  }
  return {time:`${pad(h)}:${pad(m)}`,guessed};
}
function daysOf(words){
  if(/weekday|work ?day/.test(words))return WORK;if(/weekend/.test(words))return REST;
  const named=DAY.map((d,i)=>words.includes(d)?i:-1).filter(i=>i>=0);return named.length?named:ALL;
}
const periodOf=words=>/morning|afternoon|evening|night/.exec(words)?.[0]||'';
const USUAL={afternoon:'14:00',evening:'19:00',night:'22:00'};
// "every weekday morning at 9", "daily" → {days, time | first}. first: the first use of the PC that day.
function readWhen(words,clock){
  const days=daysOf(words),period=periodOf(words);
  if(clock){const t=clockTime(clock,period);return t&&{days,time:t.time,...(t.guessed?{guessed:true}:{})};}
  return {days,time:USUAL[period]||'first'};
}
// Things only a person should start: they get a reminder instead, in words that work.
const NOT_DEEDS=new Set(['ai','help','clarify','cancel','blocked','preference','calculation','define','listen','task','recurring','timer','schedule','undo','speak','repeat']);
// Questions that change nothing already run on a schedule (scheduled.cjs), whichever way round they are said.
const ASKS=new Set(['briefing','weather','news','now-playing','timer-list']);
function parseEveryDay(text,interpret){
  if(typeof text!=='string'||text.length>170||!/\b(?:every|each|daily|on [a-z]+days|on weekends)\b/i.test(text))return null;
  const clean=text.replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim(),said=clean.toLowerCase().replace(LEAD,'').replace(TAIL,'');
  if(/^(?:remind|notify|alert|what|when|how|why|who|is|are|do i|did|does|add|create|schedule|stop|cancel|delete|show) /.test(said))return null;
  let m=FIRST.exec(said),act,words,clock;
  if(m){words=m[1]||m[4];clock=m[2]||m[3];act=m[5];}
  else if((m=LAST.exec(said))){act=m[1];words=m[2]||m[5];clock=m[3]||m[4];}
  if(!m||/^(?:at|remind me|let me know|notify me) ?/.test(act))return null;
  const when=readWhen(words,clock);if(!when)return null;
  act=act.replace(/,$/,'').replace(/^always /,'');
  const at=clean.toLowerCase().indexOf(act),run=plainWords(at<0?act:clean.slice(at,at+act.length));
  let action=null;try{action=interpret(run);}catch{return null;}
  if(!mayRunLater(action)){
    if(ASKS.has(action?.type)&&!FIRST.test(said)){try{return interpret(`${when.days.length===1?'every '+DAY[when.days[0]]:same(when.days,WORK)?'every weekday':'every day'} at ${when.time==='first'?'09:00':when.time}, ${run}`);}catch{return null;}}
    if(!action||NOT_DEEDS.has(action.type)||ASKS.has(action.type))return null;
    // Only a sentence that really works is offered.
    const instead=`Remind me ${when.time==='first'?whenText({...when,time:'09:00'}):whenText(when)} to ${run.charAt(0).toLowerCase()+run.slice(1)}`;let works=false;try{works=interpret(instead)?.type==='recurring';}catch{}
    return {type:'clarify',message:`That isn’t something I do on my own, with nobody watching. ${works?`Say “${instead}” and you decide then.`:'Say it when you want it, and I’ll do it right away.'}`};
  }
  const {guessed,...kept}=when;
  return {type:'help',topic:'rules',op:'add',rule:{on:'clock',...kept,run:run.charAt(0).toUpperCase()+run.slice(1),every:true},...(guessed?{guessed:true}:{})};
}
const same=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
const cap=s=>s.charAt(0).toUpperCase()+s.slice(1);
function dayText(days){
  if(same(days,ALL))return 'every day';if(same(days,WORK))return 'every weekday';if(same(days,REST))return 'every Saturday and Sunday';
  const names=[...days].sort((a,b)=>(a||7)-(b||7)).map(d=>cap(DAY[d]));return 'every '+(names.length>1?names.slice(0,-1).join(', ')+' and '+names.at(-1):names[0]);
}
const whenText=({days,time})=>`${dayText(days)}${time==='first'?', when you first use your PC':` at ${require('./clock.cjs').clockOf(time)}`}`;
const valid=r=>Array.isArray(r.days)&&r.days.length>0&&r.days.length<=7&&r.days.every((d,i)=>Number.isInteger(d)&&d>=0&&d<=6&&(i===0||d>r.days[i-1]))&&(r.time==='first'||/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(r.time||''));

const dayKey=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const dueAt=(rule,now)=>{const [h,m]=rule.time.split(':').map(Number),d=new Date(now);d.setHours(h,m,0,0);return d;};
// Made at ten in the morning, "every day at nine" starts tomorrow, and "every morning" never fires on the spot.
function begin(rule,now=new Date()){return rule.time==='first'||dueAt(rule,now)<=now?{...rule,last:dayKey(now)}:rule;}
function firstDay(rule,now=new Date()){
  for(let i=0;i<=7;i++){const d=new Date(now);d.setDate(d.getDate()+i);if(rule.days.includes(d.getDay())&&!(i===0&&rule.last===dayKey(now)))return i===0?'today':i===1?'tomorrow':'on '+cap(DAY[d.getDay()]);}
  return '';
}
// Opening something, or how the screen looks, is still wanted a while later. Locking, muting or playing is not.
function lateIsFine(action){
  if(!action)return false;if(action.type==='plan')return action.steps.every(lateIsFine);
  return ['app','start-app','website','address','known-folder'].includes(action.type)||action.type==='system'&&/^(?:dark-mode|brightness-set|wifi-settings|bluetooth-settings)$/.test(action.control);
}
// Which rules run now, and every rule that is settled for today. here: somebody is at this PC.
function dueNow(rules,{now=new Date(),here=true,read=()=>null}={}){
  const run=[],settled=[],today=dayKey(now);
  for(const rule of rules){
    if(rule.on!=='clock'||rule.last===today||!rule.days.includes(now.getDay()))continue;
    if(rule.time==='first'){if(here&&now.getHours()>=FIRST_FROM){run.push(rule);settled.push(rule.id);}continue;}
    const late=now-dueAt(rule,now);if(late<0)continue;
    if(late<=ON_TIME_MS){run.push(rule);settled.push(rule.id);continue;}
    let action=null;try{action=read(rule.run);}catch{}
    if(late>LATE_MS||!lateIsFine(action)){settled.push(rule.id);continue;}
    if(here){run.push(rule);settled.push(rule.id);}
  }
  return {run,settled,today};
}
function addedMessage(rule,{guessed,late,now=new Date()}={}){
  const start=firstDay(rule,now),hour=+rule.time.slice(0,2);
  return `${cap(whenText(rule))}, I’ll ${asPromise(rule.run)}, starting ${start}.${guessed?` Say “${hour-12} am” if you meant the morning.`:''}${late?' If your PC is off then, I’ll do it when you’re back, up to two hours later.':''} Say “Stop that rule” to end it.`;
}
module.exports={parseEveryDay,clockTime,readWhen,valid,whenText,begin,firstDay,lateIsFine,dueNow,addedMessage,dayKey,LATE_MS,ON_TIME_MS};
