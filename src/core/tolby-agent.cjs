'use strict';
// Tolby as a scheduled agent (Premium): a morning brief and an evening wrap at times you
// pick, page watches folded into the brief, and follow-ups on things you said you'd do.
//
// Compared with ChatGPT's scheduled agent ("dots"): Tolby runs on this PC from what Talby
// already keeps (tasks, reminders, timers, the calendar link you connected, page watches,
// your own words in Talby), so nothing is uploaded to build the brief. If the PC was off at
// brief time, the brief arrives once when Talby next starts that day, marked as late, instead
// of being lost. Every line says how Tolby knew, and Tolby never acts without your OK.
//
// Pure functions: main.cjs stores routines in the ordinary schedule list ("Tolby morning
// brief" / "Tolby evening wrap" as requests that change nothing), so "Show my scheduled
// tasks" and "Stop my Tolby morning brief" keep working.

const pad=n=>String(n).padStart(2,'0');
const isoDay=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const clock=ms=>{const d=new Date(ms);return `${pad(d.getHours())}:${pad(d.getMinutes())}`;};
const clip=(s,n=60)=>{s=String(s||'').replace(/\s+/g,' ').trim();return s.length>n?s.slice(0,n-1)+'…':s;};
const fold=s=>String(s||'').toLowerCase().replace(/[’‘]/g,"'").replace(/[^a-z0-9' :.]+/g,' ').replace(/\s+/g,' ').trim();
const plural=(n,one,many=one+'s')=>n+' '+(n===1?one:many);
const DAY=86400000,HOUR=3600000;

const ROUTINES=Object.freeze({brief:'Tolby morning brief',wrap:'Tolby evening wrap'});
const DEFAULT_TIME=Object.freeze({brief:'08:00',wrap:'18:00'});
// A routine that was due while Talby was closed still runs the same day, up to this late.
const CATCH_UP_UNTIL=Object.freeze({brief:'14:00',wrap:'23:30'});

// "8", "8am", "8:30 pm", "18:00", "07.15" → "HH:MM", or null.
function clockFrom(text){
  const m=/^(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?$/.exec(String(text||'').trim().toLowerCase());if(!m)return null;
  let h=Number(m[1]);const min=Number(m[2]||0),ap=m[3]?m[3][0]:'';
  if(min>59||h>23||(ap&&(h<1||h>12)))return null;
  if(ap==='p'&&h<12)h+=12;if(ap==='a'&&h===12)h=0;
  return pad(h)+':'+pad(min);
}

// Built once: routine phrasings are checked on every request, so they must cost nothing.
const time='(?: (?:at|around|by) ([0-9]{1,2}(?:[:.][0-9]{2})?(?: ?(?:am|pm|a\\.m\\.|p\\.m\\.))?))?';
const days='(?: (?:on )?(weekdays|every weekday|on weekdays|monday to friday|every day|daily|each day))?';
const BRIEF_SET=new RegExp('^(?:(?:every|each) (?:morning|day|weekday)'+time+',? )?(?:tolby,? )?(?:brief me|give me (?:a |my )?(?:morning )?brief|(?:send|do|give) (?:me )?(?:a |my |the )?(?:morning |daily )?(?:brief|briefing|summary|rundown)|morning brief|daily brief)(?: (?:every|each) (?:morning|day|weekday))?'+time+days+'$');
const WRAP_SET=new RegExp('^(?:(?:every|each) (?:evening|night)'+time+',? )?(?:tolby,? )?(?:wrap up my day|wrap (?:up )?the day|(?:send|do|give) (?:me )?(?:an |my )?evening wrap|evening wrap|daily wrap)(?: (?:every|each) (?:evening|day|weekday))?'+time+days+'$');
const MUST_SAY=/^tolby |^(?:every|each) (?:morning|day|weekday|evening|night)/;

// Routines and "brief me now". Returns an ordinary schedule step for set/stop/list, so the
// existing schedule store, "undo that" and the scheduled-tasks list all apply.
function parseRoutine(text){
  let s=fold(text).replace(/\b(?:toby|tolbi|tolbee|tollby|tolbie)\b/g,'tolby').replace(/^(?:hey |ok |okay )?(?:talby|tolby)[, ]+/,'tolby ').replace(/[.!?]+$/,'').trim();
  let m;
  // Run now.
  if(/^(?:tolby (?:brief me|give me (?:my |the |a )?(?:morning )?brief)|give me (?:my |the )?(?:tolby |morning )brief|(?:run|start) (?:my |the )?(?:tolby )?morning brief)(?: now)?$/.test(s)||s==='tolby morning brief'||s==='tolby brief')return {type:'help',topic:'tolby-brief',kind:'brief'};
  if(/^(?:tolby (?:wrap up my day|wrap (?:up )?(?:the|my) day)|give me (?:my |the )?(?:tolby )?evening wrap|(?:run|start) (?:my |the )?(?:tolby )?evening wrap)(?: now)?$/.test(s)||s==='tolby evening wrap'||s==='tolby wrap')return {type:'help',topic:'tolby-brief',kind:'wrap'};
  // Stop.
  if((m=/^(?:tolby )?(?:stop|cancel|turn off|remove|delete|no more)(?: my| the)? (?:tolby )?(morning brief|daily brief|brief|evening wrap|wrap up|daily wrap|wrap)(?:s| schedule)?$/.exec(s)))return {type:'schedule',op:'stop',match:/brief/.test(m[1])?ROUTINES.brief:ROUTINES.wrap};
  // Another time, on the same days as before: "Move my morning brief to 9".
  if((m=/^(?:tolby )?(?:move|change|set|switch|push|shift|put) (?:my |the )?(?:tolby )?(morning brief|daily brief|brief|briefing|evening wrap|daily wrap|wrap)(?: time)? (?:back |forward )?(?:to|for|at|until) ([0-9]{1,2}(?:[:.][0-9]{2})?(?: ?(?:am|pm|a\.m\.|p\.m\.))?)$/.exec(s))){
    const kind=/brief/.test(m[1])?'brief':'wrap',set=parseRoutine((kind==='brief'?'tolby brief me every day at ':'tolby wrap up my day every day at ')+m[2]);
    return set?.type==='schedule'?{...set,match:KEEP_DAYS}:set;}
  // List.
  if(/^(?:tolby )?(?:what(?:'s| is) (?:scheduled|tolby'?s? schedule)|show (?:me )?(?:my )?tolby(?:'s)? (?:schedule|routines)|tolby routines|tolby schedule)$/.test(s))return {type:'schedule',op:'list'};
  // Set: "Tolby, brief me every morning at 7:30", "Tolby morning brief at 8 on weekdays",
  // "Every morning at 8, Tolby brief me", "Tolby, wrap up my day at 6 pm".
  const mustSay=MUST_SAY;
  for(const [kind,re] of [['brief',BRIEF_SET],['wrap',WRAP_SET]]){
    if(!(m=re.exec(s)))continue;
    if(!mustSay.test(s)&&!/ (?:every|each) /.test(s)&&!m[1]&&!m[2])return null; // plain "morning brief" is the run-now form above
    const said=m[1]||m[2];const at=said?clockFrom(said):DEFAULT_TIME[kind];
    if(said&&!at)return {type:'clarify',message:'What time should Tolby '+(kind==='brief'?'brief you':'wrap up your day')+'? For example “at 7:30 am”.',clarification:{kind:'command'}};
    // A bare hour reads as morning for the brief and evening for the wrap: "wrap up at 6" is 18:00.
    let hhmm=at;if(said&&!/am|pm|a\.m|p\.m/.test(said)&&!/^\d{2}:/.test(said)&&kind==='wrap'&&Number(at.slice(0,2))<12)hhmm=pad(Number(at.slice(0,2))+12)+at.slice(2);
    const weekdays=/\bweekdays?\b|monday to friday/.test(s);
    return {type:'schedule',op:'add',text:ROUTINES[kind],rule:{freq:weekdays?'weekdays':'daily',time:hhmm}};
  }
  return null;
}
const KEEP_DAYS='same days';
function keepDays(step,schedules){
  if(step?.match!==KEEP_DAYS)return step;const {match,...rest}=step,old=(schedules||[]).find(x=>x.text===step.text);
  return old?.rule?.freq?{...rest,rule:{...step.rule,freq:old.rule.freq,...(old.rule.freq==='weekly'?{weekday:old.rule.weekday}:{})}}:rest;}
const isRoutine=text=>Object.values(ROUTINES).includes(String(text||''));
const routineKind=text=>String(text)===ROUTINES.wrap?'wrap':'brief';

// A routine that was due while Talby was closed: run it once if it is still the same day
// and not too late for it to be useful.
function catchUp(item,now=new Date()){
  if(!isRoutine(item?.text)||!Number.isFinite(item?.next))return false;
  const due=new Date(item.next);if(isoDay(due)!==isoDay(now)||now.getTime()<item.next)return false;
  const [h,m]=CATCH_UP_UNTIL[routineKind(item.text)].split(':').map(Number);
  return now.getHours()*60+now.getMinutes()<=h*60+m;
}

// Follow-ups: things you said you'd do, in your own words in Talby, with no task or
// reminder for them. Only user messages from the last 7 days, never AI text.
const PROMISE=/\b(?:i(?:'ll| will| need to| have to| must| should| gotta| got to| promised to)|i'm going to|remind me to|don't let me forget to|i must not forget to)\s+((?:call|phone|ring|email|e-mail|text|message|reply to|answer|send|pay|book|buy|order|renew|cancel|submit|finish|file|fix|check|return|schedule|sign|post|print|pick up|collect|write)\b[^.!?\n]{2,70})/i;
const STOP=new Set(['the','a','an','to','my','me','for','on','at','in','of','and','with','about','this','that','it','up','back','her','him','them','his','their','our','your','today','tomorrow','later','soon','tonight','week','next']);
const keyWords=t=>fold(t).split(' ').filter(w=>w.length>2&&!STOP.has(w));
function findPromises(messages,{now=new Date(),tasks=[],reminders=[],limit=3}={}){
  const t=now.getTime(),out=[],seen=new Set();
  const have=[...(Array.isArray(tasks)?tasks:[]).filter(x=>x&&typeof x.title==='string').map(x=>x.title),...(Array.isArray(reminders)?reminders:[]).map(r=>r?.text||'')].map(keyWords);
  const list=(Array.isArray(messages)?messages:[]).filter(m=>m&&m.role==='user'&&typeof m.text==='string'&&Number.isFinite(m.time)&&m.time<=t&&t-m.time<7*DAY&&t-m.time>10*60000);
  for(const msg of list.slice(-300).sort((a,b)=>b.time-a.time)){
    // "Remind me to …" that Talby already turned into a reminder is covered below by the reminder text.
    const hit=PROMISE.exec(msg.text.replace(/[’‘]/g,"'"));if(!hit)continue;
    const what=hit[1].replace(/\s+(?:later|soon|today|tonight|tomorrow|this week|next week|please)$/i,'').trim();
    const words=keyWords(what);if(words.length<2)continue;
    const key=words.slice(0,4).join(' ');if(seen.has(key))continue;seen.add(key);
    // Covered when a task or reminder shares most of its key words.
    if(have.some(h=>words.filter(w=>h.includes(w)).length>=Math.min(2,words.length)))continue;
    const said=clip(what,60),when=new Date(msg.time),dayName=isoDay(when)===isoDay(now)?'earlier today':t-msg.time<2*DAY&&isoDay(new Date(t-DAY))===isoDay(when)?'yesterday':'on '+when.toLocaleDateString('en-GB',{weekday:'long'});
    const request='Remind me tomorrow at 9 am to '+said.replace(/…$/,'');
    out.push({id:'promise:'+key,rank:2,text:'You said you’d '+said+' ('+dayName+'), and there’s no task or reminder for it.',why:'Your own words in Talby on this PC.',say:request,step:{kind:'reminder',request}});
    if(out.length>=limit)break;
  }
  return out;
}

// Pages that changed since the last brief, from the watch notes Talby already posted.
function watchChanges(messages,{since=0,now=Date.now()}={}){
  return (Array.isArray(messages)?messages:[]).filter(m=>m&&m.role==='assistant'&&m.kind==='schedule'&&Number.isFinite(m.time)&&m.time>since&&m.time<=now&&/^\S+ changed\. New: /.test(m.text||''))
    .map(m=>({host:m.text.split(' ')[0],summary:clip(m.text.replace(/^\S+ changed\. New: /,'').split('\n')[0],90),at:m.time})).slice(-3);
}

function eventsOn(events,day){return (Array.isArray(events)?events:[]).filter(e=>e&&Number.isFinite(e.start)&&isoDay(new Date(e.start))===day).sort((a,b)=>a.start-b.start);}

// The single most useful thing to do first, chosen by fixed rules so it is explainable.
function oneThing({kind,now,overdue,dueToday,todays,findings,promises}){
  const t=now.getTime();
  const soon=todays.find(e=>!e.allDay&&!e.free&&e.start>t&&e.start-t<3*HOUR);
  if(kind==='brief'&&soon)return 'get ready for “'+clip(soon.title,40)+'” at '+clock(soon.start);
  if(overdue.length)return 'clear “'+clip(overdue[0].title,40)+'”, it’s overdue';
  if(promises.length)return promises[0].text.replace(/^You said you’d (.*?) \(.*$/,'$1');
  if(dueToday.length)return '“'+clip(dueToday[0].title,40)+'”, due today';
  const clash=findings.find(f=>/^clash/.test(f.id));if(clash)return 'sort out the overlapping meetings';
  return '';
}

// The brief or wrap text. late: ms the routine ran after its time (Talby was closed).
function composeBrief({kind='brief',skip=[],now=new Date(),tasks=[],reminders=[],timers=[],events=[],calendarConnected=false,findings=[],promises=[],changes=[],late=0,mail=null,weather=null,news=[],missing=''}={}){
  const today=isoDay(now),tomorrowDate=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1),tomorrow=isoDay(tomorrowDate),t=now.getTime();
  const open=(Array.isArray(tasks)?tasks:[]).filter(x=>x&&!x.done&&typeof x.title==='string');
  const overdue=open.filter(x=>x.due&&x.due<today),dueToday=open.filter(x=>x.due===today),dueTomorrow=open.filter(x=>x.due===tomorrow);
  const rem=(Array.isArray(reminders)?reminders:[]).filter(r=>r&&Number.isFinite(r.next)).sort((a,b)=>a.next-b.next);
  const todays=eventsOn(events,today),tomorrows=eventsOn(events,tomorrow).filter(e=>!e.allDay&&!e.free);
  const lines=[];
  const date=now.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'});
  const lateNote=late>15*60000?' (late: Talby wasn’t running at '+clock(t-late)+')':'';
  if(kind==='brief'){
    lines.push('Tolby’s morning brief for '+date+lateNote+'.');
    if(!skip.includes('email')&&mail&&mail.count>0)lines.push('• Email: '+plural(mail.count,'unread email')+(mail.items?.length?', newest from '+[...new Set(mail.items.slice(0,3).map(i=>i.from))].join(', '):'')+'. Say “Any unread email?” for subjects.');
    if(!skip.includes('weather')&&typeof weather==='string'&&weather.trim())lines.push('• Weather: '+clip(weather.trim(),160));
    // Meetings are counted; all-day notes (a birthday, working from home) are named; time marked free is left out.
    const left=todays.filter(e=>!e.allDay&&!e.free&&e.start>t-30*60000),dayStart=new Date(now.getFullYear(),now.getMonth(),now.getDate()).getTime(),notes=(Array.isArray(events)?events:[]).filter(e=>e?.allDay&&e.start<tomorrowDate.getTime()&&Math.max(e.end||0,e.start+1)>dayStart);
    if(skip.includes('calendar')){}
    else if(left.length||notes.length)lines.push('• Calendar: '+[left.length?plural(left.length,'event')+', first “'+clip(left[0].title,40)+'” at '+clock(left[0].start):'nothing at a set time',notes.length?'all day: '+notes.slice(0,2).map(e=>'“'+clip(e.title,30)+'”').join(' and ')+(notes.length>2?' and '+(notes.length-2)+' more':''):''].filter(Boolean).join('; ')+'.');
    else if(calendarConnected)lines.push('• Calendar: nothing else today.');
    if(!skip.includes('tasks')&&(overdue.length||dueToday.length))lines.push('• Tasks: '+[overdue.length?plural(overdue.length,'overdue task'):'',dueToday.length?plural(dueToday.length,'task')+' due today':''].filter(Boolean).join(', ')+'.');
    const remToday=rem.filter(r=>isoDay(new Date(r.next))===today&&r.next>t);
    if(!skip.includes('reminders')&&remToday.length)lines.push('• Reminders today: '+remToday.slice(0,3).map(r=>'“'+clip(r.text,36)+'” at '+clock(r.next)).join(', ')+(remToday.length>3?' and '+(remToday.length-3)+' more':'')+'.');
  }else{
    lines.push('Tolby’s evening wrap'+lateNote+'.');
    const done=(Array.isArray(tasks)?tasks:[]).filter(x=>x?.done&&Number.isFinite(x.completedAt)&&isoDay(new Date(x.completedAt))===today);
    lines.push('• Done today: '+(done.length?done.slice(0,3).map(x=>'“'+clip(x.title,36)+'”').join(', ')+(done.length>3?' and '+(done.length-3)+' more':''):'nothing ticked off, and that’s fine')+'.');
    const carry=[...overdue,...dueToday];
    if(carry.length)lines.push('• Still open: '+carry.slice(0,3).map(x=>'“'+clip(x.title,36)+'”').join(', ')+(carry.length>3?' and '+(carry.length-3)+' more':'')+'. Say “Move them to tomorrow” to carry them.');
    const first=tomorrows[0],remTomorrow=rem.find(r=>isoDay(new Date(r.next))===tomorrow);
    if(first||dueTomorrow.length||remTomorrow)lines.push('• Tomorrow: '+[first?'“'+clip(first.title,36)+'” at '+clock(first.start):'',dueTomorrow.length?plural(dueTomorrow.length,'task')+' due':'',remTomorrow?'reminder “'+clip(remTomorrow.text,30)+'” at '+clock(remTomorrow.next):''].filter(Boolean).join(', ')+'.');
    const running=(Array.isArray(timers)?timers:[]).filter(x=>x&&!x.fired).length;
    if(running)lines.push('• '+plural(running,'timer')+' still running.');
  }
  if(!skip.includes('pages')&&changes.length)lines.push('• Pages you watch: '+changes.map(c=>c.host+' changed ('+c.summary+')').join('; ')+'.');
  if(!skip.includes('news')&&news.length)lines.push('• News you follow: '+news.map(n=>n.topic+', “'+clip(n.title,90)+'”'+(n.outlets>1?' ('+n.outlets+' outlets)':'')).join('; ')+'.');
  for(const p of promises.slice(0,2))lines.push('• Follow-up: '+p.text);
  const extra=findings.filter(f=>!/^(?:overdue|stale|duplicate)/.test(f.id)).slice(0,2);
  for(const f of extra)lines.push('• Noticed: '+f.text);
  if(missing)lines.push('• '+missing);
  const first=oneThing({kind,now,overdue,dueToday,todays,findings,promises});
  if(lines.length===1)lines.push(kind==='brief'?'Nothing needs you yet. Enjoy the quiet start.':'Nothing is left hanging. Good night.');
  else if(first&&kind==='brief')lines.push('If you do one thing first: '+first+'.');
  if(kind==='wrap'&&lines.length>1&&!/Good night\.$/.test(lines.at(-1)))lines.push('Good night.');
  lines.push('Built on this PC from your tasks, reminders'+(calendarConnected?', calendar':'')+(mail&&mail.count>0?', the senders of your unread email':'')+(changes.length?', page watches':'')+' and your words in Talby. '+lookedUp(kind==='brief'&&!skip.includes('weather')&&!!weather,!skip.includes('news')&&news.length>0));
  return lines.join('\n');
}

// The closing line stays true when a line of the brief came from the web.
function lookedUp(weather,news){return weather||news?'Only '+[weather?'your saved city':'',news?'the topics you follow':''].filter(Boolean).join(' and ')+' '+(news?'were':'was')+' looked up online.':'Nothing was sent anywhere.';}

// “Tolby, leave the email out of my brief” / “put the calendar back in my brief”: which parts of the morning brief you see. Only the part names are kept.
const BRIEF_PARTS={weather:'weather',news:'news you follow',email:'email',calendar:'calendar',tasks:'tasks',reminders:'reminders',pages:'watched pages'};
function parseBriefSkip(text){
  const s=String(text||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[’']/g,'').replace(/[^a-z ]+/g,' ').replace(/\s+/g,' ').trim().replace(/^(?:hey )?tolby /,'');
  const part=w=>/\b(?:weather|forecast)\b/.test(w)?'weather':/\b(?:news|headlines|topics?)\b/.test(w)?'news':/\bemails?\b|\bmail\b|\binbox\b/.test(w)?'email':/\bcalendar\b|\bmeetings?\b|\bevents?\b/.test(w)?'calendar':/\btasks?\b|\bto ?dos?\b/.test(w)?'tasks':/\breminders?\b/.test(w)?'reminders':/\b(?:pages?|watch(?:es|ed)?)\b/.test(w)?'pages':null;
  let m=/^(?:leave|take|keep|drop) (?:out )?(?:the |my )?(.{3,30}?) out of (?:my |the )?(?:morning )?brief$|^(?:leave|take|drop) out (?:the |my )?(.{3,30}?) (?:from|of) (?:my |the )?(?:morning )?brief$|^(?:stop|dont) (?:putting|including|showing) (?:the |my )?(.{3,30}?) in (?:my |the )?(?:morning )?brief$/.exec(s);
  if(m){const p=part(m[1]||m[2]||m[3]);if(p)return {type:'help',topic:'tolby-brief-skip',part:p,skip:true};}
  m=/^(?:put|add|bring) (?:the |my )?(.{3,30}?) back (?:in|into|to) (?:my |the )?(?:morning )?brief$|^(?:include|show) (?:the |my )?(.{3,30}?) in (?:my |the )?(?:morning )?brief again$/.exec(s);
  if(m){const p=part(m[1]||m[2]);if(p)return {type:'help',topic:'tolby-brief-skip',part:p,skip:false};}
  return null;
}
// Premium: scheduled routines are part of Talby Premium. During early access (before
// Checkout opens) everyone has them; PREMIUM_EARLY_ACCESS turns that off at launch.
const PREMIUM_EARLY_ACCESS=true;
function routinesAllowed(account){return PREMIUM_EARLY_ACCESS||account?.usage?.plan==='premium';}
const UPSELL='Scheduled Tolby briefs are part of Talby Premium (€9.99 a month, or €89.99 a year). “What did I miss?” stays free, any time you ask.';

module.exports={keepDays,ROUTINES,DEFAULT_TIME,CATCH_UP_UNTIL,clockFrom,parseRoutine,isRoutine,routineKind,catchUp,findPromises,watchChanges,composeBrief,parseBriefSkip,BRIEF_PARTS,routinesAllowed,UPSELL,PREMIUM_EARLY_ACCESS};
