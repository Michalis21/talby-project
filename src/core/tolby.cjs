'use strict';
const {clockTime,clockOf:readClock}=require('./clock.cjs');
// Tolby: Talby's quiet second pair of eyes. Talby does what you ask; Tolby notices what
// you might have missed, using only what Talby already keeps on this PC (your tasks,
// reminders, timers, the calendar link you connected, free disk space and the Downloads
// folder). Nothing is sent anywhere, nothing runs while the PC is off, and every finding
// says how Tolby knew.
//
// Permission levels (setting `tolby`):
//   off      Tolby looks at nothing.
//   observe  Tolby answers only when asked ("What did I miss?") and adds a line to the briefing.
//   suggest  As observe, and each finding comes with the exact words to say to act on it.
//   execute  As suggest, and "Tolby, do them" runs the prepared steps that are easy to undo
//            (reminders) after you say so. Anything consequential is never prepared.
// Pure functions only: main.cjs gathers the signals and runs approved steps through the
// normal request path, so permission checks and "undo that" still apply.

const LEVELS=Object.freeze(['off','observe','suggest','execute']);
const DEFAULT_LEVEL='observe';
const DAY=86400000,HOUR=3600000,MIN=60000;
const pad=n=>String(n).padStart(2,'0');
const isoDay=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const clock=ms=>clockTime(ms);
const clip=(s,n=70)=>{s=String(s||'').replace(/\s+/g,' ').trim();return s.length>n?s.slice(0,n-1)+'…':s;};
const fold=s=>String(s||'').toLowerCase().replace(/[’‘]/g,"'").replace(/[^a-z0-9Ͱ-Ͽ' ]+/g,' ').replace(/\s+/g,' ').trim();
const plural=(n,one,many=one+'s')=>n+' '+(n===1?one:many);
const INSTALLER=/\.(?:exe|msi|msix|msixbundle|appx|iso|dmg)$/i;
// Kinds of step Tolby may prepare. Only reversible, local ones: a reminder can be undone
// with "undo that" or "cancel all reminders".
const PREPARABLE=Object.freeze(new Set(['reminder','carry']));

// What “do them” will do, in plain words: reminders are added, open tasks due today or earlier move to tomorrow.
function stepWords(steps){const r=steps.filter(x=>x.kind==='reminder').length,c=steps.some(x=>x.kind==='carry'),parts=[];if(r)parts.push('add '+(r===1?'that reminder':r+' reminders'));if(c)parts.push('move your open tasks that are due today or earlier to tomorrow');return parts.join(' and ');}
// “on Sunday” within the last week, otherwise “5 December”: never a computer date.
function dueWords(iso,now){const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso));if(!m)return String(iso);const d=new Date(+m[1],+m[2]-1,+m[3]),days=Math.round((new Date(now.getFullYear(),now.getMonth(),now.getDate())-d)/DAY);
  return days===1?'yesterday':days>1&&days<7?'on '+d.toLocaleDateString('en-GB',{weekday:'long'}):'on '+d.toLocaleDateString('en-GB',{day:'numeric',month:'long',...(d.getFullYear()===now.getFullYear()?{}:{year:'numeric'})});}
function normalizeLevel(value){return LEVELS.includes(value)?value:DEFAULT_LEVEL;}

// signals: {now, tasks, reminders, events (from ics eventsBetween: {title,start,end,allDay}),
//   disk: {free,total,drive}|null, downloads: [{name,size,mtimeMs}]|null, calendarConnected}
function scan(signals={}){
  const now=signals.now instanceof Date?signals.now:new Date(signals.now||Date.now()),t=now.getTime(),today=isoDay(now);
  const findings=[];
  const tasks=(Array.isArray(signals.tasks)?signals.tasks:[]).filter(x=>x&&!x.done&&typeof x.title==='string');
  const reminders=(Array.isArray(signals.reminders)?signals.reminders:[]).filter(r=>r&&Number.isFinite(r.next));
  // Only real commitments: not all-day notes, and not time marked “show as free”.
  const events=(Array.isArray(signals.events)?signals.events:[]).filter(e=>e&&Number.isFinite(e.start)&&!e.allDay&&!e.free);
  const dayWord=ms=>{const d=isoDay(new Date(ms));return d===today?'today':d===isoDay(new Date(now.getFullYear(),now.getMonth(),now.getDate()+1))?'tomorrow':'on '+new Date(ms).toLocaleDateString('en-GB',{weekday:'long'});};

  // 1. Overdue tasks, oldest first.
  const overdue=tasks.filter(x=>x.due&&x.due<today).sort((a,b)=>String(a.due).localeCompare(String(b.due)));
  if(overdue.length)findings.push({id:'overdue',rank:1,
    text:plural(overdue.length,'task')+' '+(overdue.length===1?'is':'are')+' overdue, the oldest is “'+clip(overdue[0].title)+'” (due '+dueWords(overdue[0].due,now)+').',
    why:'Your task list on this PC.',say:'Plan my day',step:{kind:'carry',request:'Move them to tomorrow'}});

  // 2. A meeting soon with no reminder near it. Not the ones you go to every day or week anyway.
  for(const e of events.filter(e=>!e.repeats&&!e.unanswered&&e.start>t+15*MIN&&e.start<t+4*HOUR).slice(0,2)){
    const covered=reminders.some(r=>Math.abs(r.next-(e.start-10*MIN))<=20*MIN);
    if(covered)continue;
    const at=e.start-10*MIN;
    findings.push({id:'soon:'+e.start,rank:2,
      text:'“'+clip(e.title)+'” starts at '+clock(e.start)+' and you have no reminder before it.',
      why:'Your connected calendar and your reminders.',say:'Remind me at '+clock(at)+' to get ready for '+clip(e.title,50),
      step:{kind:'reminder',request:'Remind me at '+clock(at)+' to get ready for '+clip(e.title,50)}});
  }

  // 3. Overlapping meetings in the next 36 hours: every pair is looked at, the first two clashes are told.
  const window=events.filter(e=>(Number.isFinite(e.end)?e.end:e.start)>t&&e.start<t+36*HOUR).sort((a,b)=>a.start-b.start);let clashes=0;
  for(let i=0;i<window.length&&clashes<2;i++)for(let j=i+1;j<window.length&&clashes<2;j++){
    const a=window[i],b=window[j];if(!Number.isFinite(a.end)||b.start>=a.end)break;
    clashes++;findings.push({id:'clash:'+a.start+':'+b.start,rank:1.5,
      text:'“'+clip(a.title,40)+'” and “'+clip(b.title,40)+'” overlap '+dayWord(b.start)+' at '+clock(b.start)+'.'+(a.unanswered!==b.unanswered?' You have not answered “'+clip((a.unanswered?a:b).title,40)+'” yet.':''),
      why:'Your connected calendar.',say:null});
  }

  // 3a. An invitation that is about to happen and still has no answer (a clash already says so).
  const clashing=new Set(findings.filter(f=>f.id.startsWith('clash:')).flatMap(f=>f.id.split(':').slice(1).map(Number)));
  const invited=events.filter(e=>e.unanswered&&!e.repeats&&e.start>t&&e.start<t+36*HOUR).sort((a,b)=>a.start-b.start),invite=invited.find(e=>!clashing.has(e.start));
  if(invite)findings.push({id:'invite:'+invite.start,rank:2,
    text:'You have not answered the invitation to “'+clip(invite.title)+'”, '+dayWord(invite.start)+' at '+clock(invite.start)+'.',
    why:'Your connected calendar.',say:'Open Google Calendar'});

  // 3b. A repeating meeting that is not at its usual time: the one habit walks you past.
  const moved=events.find(e=>Number.isFinite(e.usual)&&e.start>t&&e.start<t+36*HOUR);
  if(moved){const same=isoDay(new Date(moved.usual))===isoDay(new Date(moved.start));
    findings.push({id:'moved:'+moved.start,rank:1.5,
      text:'“'+clip(moved.title)+'” is '+dayWord(moved.start)+' at '+clock(moved.start)+(same?', not at its usual '+clock(moved.usual)+'.':'. It was moved from '+new Date(moved.usual).toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'})+'.'),
      why:'Your connected calendar: this one was moved out of its series.',say:null});}

  // 4. In the evening, an early start tomorrow.
  if(now.getHours()>=17){
    const tomorrow=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1);
    const early=events.find(e=>isoDay(new Date(e.start))===isoDay(tomorrow)&&new Date(e.start).getHours()<9);
    if(early){
      // An hour before is enough for a meeting, never for a flight.
      const alarm=early.start-(/\b(?:flight|fly(?:ing)? to|boarding)\b/i.test(early.title)?3:1)*HOUR,ahead=isoDay(new Date(alarm))===isoDay(tomorrow);
      findings.push({id:'early:'+early.start,rank:3,
        text:'Early start tomorrow: “'+clip(early.title)+'” at '+clock(early.start)+'.',
        why:'Your connected calendar.',...(alarm>t?{say:'Set an alarm for '+clock(alarm),
        step:{kind:'reminder',request:'Set an alarm for '+clock(alarm)+(ahead?' tomorrow':'')}}:{say:null})});}
  }

  // 5. A reminder that fires during a meeting.
  for(const r of reminders.filter(r=>r.next>t&&r.next<t+24*HOUR)){
    const during=events.find(e=>Number.isFinite(e.end)&&r.next>=e.start&&r.next<e.end);
    if(during){findings.push({id:'reminder-in-meeting:'+r.next,rank:3,
      text:'Your reminder “'+clip(r.text,50)+'” at '+clock(r.next)+' goes off during “'+clip(during.title,40)+'”.',
      why:'Your reminders and your connected calendar.',say:null});break;}
  }

  // 6. The same task saved twice.
  const seen=new Map();
  for(const x of tasks){const k=fold(x.title);if(!k)continue;if(seen.has(k)){findings.push({id:'duplicate:'+k,rank:4,
    text:'“'+clip(x.title)+'” is on your task list twice.',why:'Your task list on this PC.',say:'Show my tasks'});break;}seen.set(k,x);}

  // 7. Tasks without a date that have been waiting for weeks.
  const stale=tasks.filter(x=>!x.due&&Number.isFinite(x.createdAt)&&t-x.createdAt>21*DAY);
  if(stale.length)findings.push({id:'stale',rank:5,
    text:plural(stale.length,'task')+' without a date '+(stale.length===1?'has':'have')+' waited over three weeks, like “'+clip(stale[0].title)+'”. Still needed?',
    why:'When you added them to your task list.',say:'Show my tasks'});

  // 8. Disk nearly full.
  const disk=signals.disk;
  if(disk&&disk.total>0&&Number.isFinite(disk.free)){
    const pct=disk.free/disk.total*100;
    if(pct<10||disk.free<5e9)findings.push({id:'disk',rank:3,
      text:'Drive '+(disk.drive||'C:')+' has only '+gb(disk.free)+' free ('+Math.max(0,Math.round(pct))+'%). Windows slows down and updates can fail when it’s this full.',
      why:'Free space Windows reports for the drive.',say:'Free up space'});
  }

  // 9. Old installers piling up in Downloads.
  const old=(Array.isArray(signals.downloads)?signals.downloads:[]).filter(f=>f&&INSTALLER.test(f.name||'')&&Number.isFinite(f.mtimeMs)&&t-f.mtimeMs>14*DAY);
  if(old.length>=3){
    const size=old.reduce((s,f)=>s+(Number.isFinite(f.size)?f.size:0),0);
    findings.push({id:'installers',rank:6,
      text:plural(old.length,'old installer')+' in Downloads take '+gb(size)+'. Once a program is installed, its installer is usually safe to delete.',
      why:'File names and dates in your Downloads folder (not their contents).',say:'Open my Downloads folder'});
  }

  for(const f of routineFindings(signals.routineRuns,now))findings.push(f);
  findings.sort((a,b)=>a.rank-b.rank);
  return findings;
}

// A routine you taught and usually start around this time of day: needs 3 runs on 3 different days in the last 30 days,
// the current time within 45 minutes of the median, and not yet run today. Only run times are kept, never what you did.
function routineFindings(runs,now){
  if(!runs||typeof runs!=='object')return [];
  const out=[],t=now.getTime(),today=isoDay(now),mod=d=>d.getHours()*60+d.getMinutes();
  for(const [name,list] of Object.entries(runs)){
    if(!Array.isArray(list)||typeof name!=='string')continue;
    const times=list.filter(x=>Number.isFinite(x)&&x>t-30*24*HOUR&&x<=t);
    const days=new Set(times.map(x=>isoDay(new Date(x))));
    if(times.length<3||days.size<3||days.has(today))continue;
    const mins=times.map(x=>mod(new Date(x))).sort((a,b)=>a-b),median=mins[Math.floor(mins.length/2)];
    if(Math.abs(mod(now)-median)>45)continue;
    const hh=String(Math.floor(median/60)).padStart(2,'0')+':'+String(median%60).padStart(2,'0');
    out.push({id:'routine:'+name,rank:3,text:'You usually start “'+clip(name,50)+'” around '+readClock(hh)+'.',why:'Times you ran it before, kept on this PC (no details of what you did).',say:name});
  }
  return out.slice(0,2);
}
function gb(bytes){const g=bytes/1e9;return g>=10?Math.round(g)+' GB':g>=1?g.toFixed(1)+' GB':Math.max(1,Math.round(bytes/1e6))+' MB';}

// What the person sees. Dismissed finding ids are left out.
function report(findings,{level=DEFAULT_LEVEL,dismissed=[],calendarConnected=false,calendarRead=true,looked={disk:true,downloads:true},brief=false}={}){
  level=normalizeLevel(level);
  if(level==='off')return {text:'Tolby is off, so it isn’t looking at anything. Say “Turn on Tolby” to let it notice things you might miss. It only reads what Talby already keeps on this PC.',steps:[],shown:[]};
  const hidden=new Set(dismissed),shown=findings.filter(f=>!hidden.has(f.id)).slice(0,brief?3:6);
  if(!shown.length){
    if(brief)return {text:'',steps:[],shown:[]};
    // Only what was really looked at is called fine.
    const fine=['tasks','reminders',calendarConnected&&'calendar',looked.disk&&'disk',looked.downloads&&'Downloads'].filter(Boolean);
    return {text:'Nothing slipped through. Your '+(fine.length>2?fine.slice(0,-1).join(', ')+' and '+fine.at(-1):fine.join(' and '))+' look fine.'+(calendarConnected||!calendarRead?'':' Connect your calendar link and Tolby can also catch clashes and meetings with no reminder.'),steps:[],shown:[]};
  }
  const steps=[];
  const lines=shown.map((f,i)=>{
    let line=(brief?'• ':(i+1)+'. ')+f.text;
    if(!brief){
      if(level!=='observe'&&f.say)line+=' Say “'+f.say+'”.';
      if(level==='execute'&&f.step&&PREPARABLE.has(f.step.kind)){steps.push({n:i+1,id:f.id,...f.step});}
      line+=' ('+f.why.replace(/\.$/,'')+')';
    }
    return line;
  });
  const head=brief?'Tolby noticed:':'Tolby noticed '+plural(shown.length,'thing')+':';
  const tail=brief?'':steps.length?'\nSay “Tolby, do them” to '+stepWords(steps)+', or “Tolby, do '+steps[0].n+'” for one. “Undo that” takes it back.':level==='observe'?'\nTolby is set to observe. Say “Let Tolby suggest” to get the words to act on each one.':'';
  return {text:head+'\n'+lines.join('\n')+tail+(brief?'':'\nSay “Tolby, forget number 1” to stop seeing one.'),steps,shown};
}

// "What did I miss?", level changes, "Tolby, do them", "Tolby, forget number 2".
function parseTolby(text){
  const s=fold(text).replace(/\b(?:toby|tolbi|tolbee|tollby|tolbie)\b/g,'tolby').replace(/^(?:hey |ok |okay )?(?:talby|tolby)[, ]+(?=\S)/,m=>/tolby/.test(m)?'tolby ':'');
  if(/^(?:tolby )?(?:what did i miss|what have i missed|did i miss anything|anything i(?: might)? have missed|anything i should know(?: about)?|what should i know|what (?:did|have) you notice[d]?|what did tolby notice|(?:tolby )?(?:i'?m|i am) back(?: now)?|(?:tolby )?catch me up|tolby|tolby what did i miss|tolby anything new)(?: today)?(?: please)?$/.test(s))return {type:'help',topic:'tolby-missed'};
  // Give your Tolby a name and a colour (dots are named and coloured; yours is too).
  const raw=String(text||'').replace(/^\s*(?:hey |ok |okay )?(?:talby|tolby)[, ]+(?=(?:call|name|rename|make))/i,'').replace(/[.!?]+\s*$/,'').trim();
  let nm=/^(?:call|name|rename) (?:my )?tolby(?: to| as)? ([\p{L}][\p{L}' -]{1,19})$/iu.exec(raw);
  if(nm&&!/^(?:something|it|that|this)$/i.test(nm[1].trim()))return {type:'help',topic:'tolby-name',name:nm[1].trim().replace(/\s+/g,' ').replace(/^./u,c=>c.toUpperCase())};
  nm=/^make (?:my )?tolby (sand|sandy|brown|blue|sky|green|moss|pink|rose|violet|purple)$/i.exec(raw);
  if(nm)return {type:'help',topic:'tolby-tone',tone:({sand:'sand',sandy:'sand',brown:'sand',blue:'sky',sky:'sky',green:'moss',moss:'moss',pink:'rose',rose:'rose',violet:'violet',purple:'violet'})[nm[1].toLowerCase()]};
  {const np=require('./nudge-policy.cjs'),fb=np.parseFeedback(text)||require('./download-ask.cjs').parseDownloadAsk(text)||require('./tolby-agent.cjs').parseBriefSkip(text)||require('./tolby-topics.cjs').parseTopic(text)||require('./habits.cjs').parseHabits(text)||require('./tolby-knows.cjs').parseKnows(text)||require('./tolby-intro.cjs').parseIntro(text)||require('./tolby-arrival.cjs').parseArrival(text)||require('./tolby-next.cjs').parseNext(text)||np.parseHeld(text)||np.parseQuiet(text)||np.parseRule(text)||require('./shore-log.cjs').parse(text)||require('./tolby-cloud-sync.cjs').parseCloudToggle(text);if(fb)return fb;}
  if(/^(?:turn off|disable|stop|switch off) tolby$|^tolby off$/.test(s))return {type:'help',topic:'tolby-level',level:'off'};
  if(/^(?:turn on|enable|start|switch on) tolby$|^tolby on$|^(?:let )?tolby (?:only )?(?:observe|watch|look)(?: only)?$/.test(s))return {type:'help',topic:'tolby-level',level:'observe'};
  if(/^(?:let )?tolby (?:make )?suggest(?:ions?)?$|^tolby suggest(?:ions)? on$/.test(s))return {type:'help',topic:'tolby-level',level:'suggest'};
  if(/^(?:let )?tolby (?:act|do things|take action)(?: with my (?:ok|okay|approval|permission))?$/.test(s))return {type:'help',topic:'tolby-level',level:'execute'};
  if(/^(?:what is|what's|who is|explain) tolby$|^how does tolby work$/.test(s))return {type:'help',topic:'tolby-about'};
  let m=s.match(/^tolby,? do (?:it|them|those|all(?: of them)?|both)$|^tolby,? go ahead$/);
  if(m)return {type:'help',topic:'tolby-do',which:'all'};
  m=s.match(/^tolby,? do (?:number )?(\d{1,2})$/);
  if(m)return {type:'help',topic:'tolby-do',which:Number(m[1])};
  m=s.match(/^tolby,? (?:forget|dismiss|ignore|hide) (?:number )?(\d{1,2})$/);
  if(m)return {type:'help',topic:'tolby-dismiss',which:Number(m[1])};
  if(/^tolby,? (?:forget|reset) (?:everything|all|what you dismissed)$/.test(s))return {type:'help',topic:'tolby-dismiss',which:'reset'};
  return null;
}

const ABOUT='Tolby is the part of Talby that notices what you might have missed: overdue tasks, a meeting with no reminder, two meetings that overlap, an early start tomorrow, a nearly full disk, old installers in Downloads. It also catches things you said you’d do that have no reminder. With Premium, Tolby briefs you on a schedule: “Tolby, brief me every morning at 8” and “Tolby, wrap up my day at 6”. It reads only what Talby already keeps on this PC, sends nothing anywhere, and never acts on its own. Levels: off, observe (answers when asked), suggest (tells you what to say), act with your OK (prepares reminders you approve with “Tolby, do them”). Ask “What did I miss?”.';
const LEVEL_TEXT={off:'Tolby is off. It won’t look at anything until you say “Turn on Tolby”.',observe:'Tolby will observe: it answers when you ask “What did I miss?” and adds a line to your briefing.',suggest:'Tolby will suggest: each thing it notices comes with the exact words to act on it.',execute:'Tolby can act with your OK: it prepares reminders, and adds them only when you say “Tolby, do them”. It never does anything consequential.'};

// Remember which steps were offered, for 10 minutes, so "do them" means what was just shown.
const OFFER_TTL=10*MIN;
function pickSteps(offer,which,now=Date.now()){
  if(!offer||!Array.isArray(offer.steps)||now-offer.at>OFFER_TTL)return {error:'There’s nothing from Tolby waiting. Ask “What did I miss?” first.'};
  if(offer.level!=='execute')return {error:'Tolby is set to '+(offer.level==='suggest'?'suggest':'observe')+', so it doesn’t act. Say “Let Tolby act with my OK” first, or say the words it suggested.'};
  const steps=which==='all'?offer.steps:offer.steps.filter(s=>s.n===which);
  if(!steps.length)return {error:which==='all'?'None of those can be done for you. Tolby only prepares reminders and carrying tasks over.':'Number '+which+' isn’t something Tolby can do for you. It only prepares reminders and carrying tasks over.'};
  return {steps:steps.filter(s=>PREPARABLE.has(s.kind))};
}

const TONES=Object.freeze(['sand','sky','moss','rose','violet']);
const toneFor=(name)=>{let h=0;for(const c of String(name||'Tolby'))h=(h*31+c.codePointAt(0))>>>0;return TONES[h%TONES.length];};
module.exports={TONES,toneFor,LEVELS,DEFAULT_LEVEL,PREPARABLE,normalizeLevel,scan,report,parseTolby,pickSteps,ABOUT,LEVEL_TEXT,OFFER_TTL};
