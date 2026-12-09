'use strict';
// "What's on my calendar today?" without Google app verification: the person pastes their calendar's
// private iCal link once (Google: "Secret address in iCal format"; Outlook: "Publish a calendar" > ICS).
// Talby keeps the link encrypted on this PC, downloads the feed straight from the calendar provider and
// reads it here. Read-only: Talby never adds, moves or deletes events.

const MAX_FEED_BYTES=8*1024*1024,MAX_OCCURRENCES=2000;
const DAY=86400000;

// A private calendar link, as pasted. webcal:// becomes https://. Only https feeds are accepted.
function feedUrl(text){
  const raw=String(text||'').trim().replace(/^<|>$/g,'');
  if(!/^(?:https|webcal):\/\/\S+$/i.test(raw)||raw.length>2000)return null;
  let url;try{url=new URL(raw.replace(/^webcal:/i,'https:'));}catch{return null;}
  if(url.protocol!=='https:'||url.username||url.password)return null;
  const host=url.hostname.toLowerCase(),file=url.pathname.toLowerCase();
  const known=host==='calendar.google.com'&&/^\/calendar\/ical\//.test(file)||/(^|\.)outlook\.(?:live|office365|office)\.com$/.test(host)&&/\/owa\/calendar\//.test(file)||/(^|\.)icloud\.com$/.test(host);
  if(!known&&!/\.ics$/.test(file))return null;
  return url.toString();
}
// Where the link came from, for messages; never the link itself, which works like a password.
function feedLabel(url){
  try{const host=new URL(url).hostname;return host==='calendar.google.com'?'Google Calendar':/outlook/.test(host)?'Outlook':/icloud/.test(host)?'iCloud':host;}catch{return 'your calendar';}
}

// "what's on my calendar today", "what meetings do I have tomorrow", "when is my next meeting".
// s: folded lower-case text from intent.cjs.
function parseCalendarCommand(s){
  const span=w=>/tomorrow/.test(w)?'tomorrow':/week/.test(w)?'week':'today';
  let m;
  if(/^(?:connect|link|add|set up|hook up|sync)(?: my| a)? (?:google |outlook |icloud )?calendar(?: to talby)?$|^(?:how (?:do|can) i )?(?:connect|link) (?:my )?calendar$/.test(s))return {type:'calendar',op:'connect'};
  if((m=s.match(/^(?:τι (?:εχω|ραντεβου εχω) (?:στο ημερολογιο(?: μου)?)?|τι ραντεβου εχω|δειξε (?:μου )?το ημερολογιο(?: μου)?)( σημερα| αυριο| αυτη την εβδομαδα)?[;?]?$/)))return {type:'calendar',op:'list',span:/αυριο/.test(m[1]||'')?'tomorrow':/εβδομαδα/.test(m[1]||'')?'week':'today'};
  if((m=s.match(/^(?:when am i free|when(?:'s| is) my free time|find (?:me )?(?:some )?free time|what(?:'s| is) my free time|when do i have (?:free time|time)|do i have (?:any )?free time)( today| tomorrow| this week)?$/)))return {type:'calendar',op:'free',span:span(m[1]||'')};
  if((m=s.match(/^(?:do i have (?:any )?(?:overlapping|conflicting|clashing) (?:events|meetings)|(?:are there |any )?(?:calendar )?(?:conflicts|clashes|overlaps)(?: on my calendar)?|am i double[- ]?booked|check (?:my calendar )?for (?:conflicts|clashes|overlaps))( today| tomorrow| this week)?$/)))return {type:'calendar',op:'conflicts',span:m[1]?span(m[1]):'week'};
  if(/^(?:disconnect|unlink|remove|forget)(?: my)? (?:google |outlook )?calendar(?: link)?$/.test(s))return {type:'calendar',op:'disconnect'};
  if(/^(?:when(?:'s| is)|what(?:'s| is)) my next (?:meeting|event|appointment|call)$|^(?:do i have|what is) (?:a |any )?(?:meeting|event|call) (?:next|soon|coming up)$|^what(?:'s| is) next on my calendar$/.test(s))return {type:'calendar',op:'list',span:'next'};
  if((m=s.match(/^(?:check|show|open|see|read)(?: me)? my (?:calendar|schedule|agenda)( for)?( today| tomorrow| this week)?$|^(?:what['’]?s|what is) (?:on )?my (?:calendar|schedule|agenda)(?: for| like)?( today| tomorrow| this week)?$|^(?:what|which) (?:meetings|events|appointments) do i have( today| tomorrow| this week)?$|^do i have (?:any )?(?:meetings|events|appointments)( today| tomorrow| this week)?$|^(?:what do i have|what have i got|what's happening)( today| tomorrow| this week)$|^am i (?:free|busy)( today| tomorrow| this afternoon| this morning)?$/))){
    const w=(m[1]||'')+(m[2]||'')+(m[3]||'')+(m[4]||'')+(m[5]||'')+(m[6]||'')+(m[7]||'');
    return {type:'calendar',op:'list',span:span(w)};
  }
  return null;
}
function validateCalendarStep(step){
  if(!step||step.type!=='calendar')return null;
  const keys=Object.keys(step).filter(k=>k!=='type');
  if(['list','free','conflicts'].includes(step.op)){if(!['today','tomorrow','week','next'].includes(step.span)||keys.some(k=>!['op','span'].includes(k)))throw new Error('Choose today, tomorrow, this week or your next meeting.');return {type:'calendar',op:step.op,span:step.span};}
  if(step.op==='connect'){if(step.url!==undefined&&!feedUrl(step.url)||keys.some(k=>!['op','url'].includes(k)))throw new Error('That isn’t a calendar link Talby can read.');return {type:'calendar',op:'connect',...(step.url?{url:feedUrl(step.url)}:{})};}
  if(step.op==='disconnect'){if(keys.length!==1)throw new Error('Disconnecting takes no details.');return {type:'calendar',op:'disconnect'};}
  throw new Error('This calendar action is not supported.');
}

// ---- iCalendar (RFC 5545) reading: the parts calendars actually use ----
function unfold(text){return String(text).replace(/\r\n/g,'\n').replace(/\r/g,'\n').replace(/\n[ \t]/g,'');}
function unescape(v){return String(v).replace(/\\n/gi,' ').replace(/\\([,;\\])/g,'$1').replace(/\s+/g,' ').trim();}
function property(line){
  const colon=line.search(/:(?=(?:[^"]*"[^"]*")*[^"]*$)/);if(colon<0)return null;
  const head=line.slice(0,colon),value=line.slice(colon+1),[name,...params]=head.split(';');
  const p={};for(const x of params){const i=x.indexOf('=');if(i>0)p[x.slice(0,i).toUpperCase()]=x.slice(i+1).replace(/^"|"$/g,'');}
  return {name:name.toUpperCase(),params:p,value};
}
// Offset of a time zone at a moment, in minutes, from the operating system's zone data.
function zoneOffset(tz,ms){
  try{
    const f=new Intl.DateTimeFormat('en-US',{timeZone:tz,hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'});
    const v=Object.fromEntries(f.formatToParts(new Date(ms)).map(p=>[p.type,p.value]));
    return (Date.UTC(+v.year,+v.month-1,+v.day,+v.hour,+v.minute,+v.second)-ms)/60000;
  }catch{return null;}
}
// Wall-clock time in a zone → epoch ms. Floating times (no zone) are this PC's local time.
function wallToMs(w,tz){
  if(w.utc)return Date.UTC(w.y,w.mo,w.d,w.h,w.mi,w.s);
  if(!tz||zoneOffset(tz,Date.now())===null)return new Date(w.y,w.mo,w.d,w.h,w.mi,w.s).getTime();
  const guess=Date.UTC(w.y,w.mo,w.d,w.h,w.mi,w.s);
  let ms=guess-zoneOffset(tz,guess)*60000;ms=guess-zoneOffset(tz,ms)*60000;return ms;
}
function parseWall(value){
  const m=String(value).match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);if(!m)return null;
  return {y:+m[1],mo:+m[2]-1,d:+m[3],h:+(m[4]||0),mi:+(m[5]||0),s:+(m[6]||0),utc:!!m[7],date:!m[4]};
}
function parseDuration(v){
  const m=String(v).match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);if(!m)return null;
  return (m[1]==='-'?-1:1)*(((+m[2]||0)*7+(+m[3]||0))*DAY+((+m[4]||0)*3600+(+m[5]||0)*60+(+m[6]||0))*1000);
}
function parseRule(v){const r={};for(const part of String(v).split(';')){const [k,x]=part.split('=');if(k&&x)r[k.toUpperCase()]=x.toUpperCase();}return r;}

function parseICS(text){
  const events=[];let cur=null,depth=0;
  for(const line of unfold(text).split('\n')){
    if(/^BEGIN:VEVENT$/i.test(line)){cur={exdates:[]};depth=0;continue;}
    if(!cur)continue;
    if(/^BEGIN:/i.test(line)){depth++;continue;}
    if(/^END:VEVENT$/i.test(line)){if(cur.start)events.push(cur);cur=null;continue;}
    if(/^END:/i.test(line)){depth--;continue;}
    if(depth>0)continue; // inside VALARM
    const p=property(line);if(!p)continue;
    if(p.name==='SUMMARY')cur.summary=unescape(p.value);
    else if(p.name==='LOCATION')cur.location=unescape(p.value);
    else if(p.name==='UID')cur.uid=p.value;
    else if(p.name==='STATUS')cur.status=p.value.toUpperCase();
    else if(p.name==='DTSTART'){const w=parseWall(p.value);if(w)cur.start={w,tz:p.params.TZID};}
    else if(p.name==='DTEND'){const w=parseWall(p.value);if(w)cur.end={w,tz:p.params.TZID};}
    else if(p.name==='DURATION')cur.duration=parseDuration(p.value);
    else if(p.name==='RRULE')cur.rule=parseRule(p.value);
    else if(p.name==='EXDATE')for(const v of p.value.split(',')){const w=parseWall(v);if(w)cur.exdates.push(w.date?Date.UTC(w.y,w.mo,w.d):wallToMs(w,p.params.TZID));}
    else if(p.name==='RECURRENCE-ID'){const w=parseWall(p.value);if(w)cur.recurrenceId=w.date?Date.UTC(w.y,w.mo,w.d):wallToMs(w,p.params.TZID);}
  }
  return events;
}

const WEEKDAYS=['SU','MO','TU','WE','TH','FR','SA'];
function addWall(w,{days=0,months=0}){const d=new Date(Date.UTC(w.y,w.mo+months,w.d+days));return {...w,y:d.getUTCFullYear(),mo:d.getUTCMonth(),d:d.getUTCDate()};}
function occurrenceStarts(ev,to){
  const base=ev.start.w,tz=ev.start.tz,startMs=w=>w.date?new Date(w.y,w.mo,w.d).getTime():wallToMs(w,tz);
  if(!ev.rule)return [startMs(base)];
  const r=ev.rule,interval=Math.max(1,Number(r.INTERVAL)||1),count=Number(r.COUNT)||Infinity;
  const until=r.UNTIL?(()=>{const w=parseWall(r.UNTIL);return w?(w.date?new Date(w.y,w.mo,w.d,23,59,59).getTime():wallToMs(w,tz)):Infinity;})():Infinity;
  const out=[];let n=0;
  const push=w=>{const ms=startMs(w);if(ms<startMs(base))return true;if(ms>until||n>=count)return false;n++;if(ms<=to)out.push(ms);return ms<=to&&out.length<MAX_OCCURRENCES;};
  if(r.FREQ==='WEEKLY'){
    const days=(r.BYDAY?r.BYDAY.split(',').map(x=>WEEKDAYS.indexOf(x.slice(-2))).filter(x=>x>=0):[new Date(Date.UTC(base.y,base.mo,base.d)).getUTCDay()]).sort((a,b)=>a-b);
    const dow=new Date(Date.UTC(base.y,base.mo,base.d)).getUTCDay();
    for(let week=0;week<5200;week+=interval){
      const sunday=addWall(base,{days:week*7-dow});
      for(const d of days)if(!push(addWall(sunday,{days:d})))return out;
    }
    return out;
  }
  const step=r.FREQ==='DAILY'?{days:1}:r.FREQ==='MONTHLY'?{months:1}:r.FREQ==='YEARLY'?{months:12}:null;
  if(!step)return [startMs(base)];
  for(let i=0;i<20000;i++){
    const w=addWall(base,{days:(step.days||0)*i*interval,months:(step.months||0)*i*interval});
    if(step.months&&w.d!==base.d)continue; // no 31 February
    if(!push(w))break;
  }
  return out;
}
// Every event that overlaps [from, to), with recurring events expanded, moved ones moved and cancelled ones left out.
function eventsBetween(events,from,to){
  const moved=new Map();for(const e of events)if(e.recurrenceId!==undefined&&e.uid)moved.set(e.uid+'|'+e.recurrenceId,e);
  const out=[];
  const length=e=>e.end?(e.end.w.date?new Date(e.end.w.y,e.end.w.mo,e.end.w.d).getTime():wallToMs(e.end.w,e.end.tz||e.start.tz))-(e.start.w.date?new Date(e.start.w.y,e.start.w.mo,e.start.w.d).getTime():wallToMs(e.start.w,e.start.tz)):e.duration??(e.start.w.date?DAY:0);
  for(const e of events){
    if(e.recurrenceId!==undefined||e.status==='CANCELLED')continue;
    const len=Math.max(0,length(e));
    for(const start of occurrenceStarts(e,to)){
      const key=e.start.w.date?Date.UTC(new Date(start).getFullYear(),new Date(start).getMonth(),new Date(start).getDate()):start;
      if(e.exdates.includes(key))continue;
      const swap=e.uid&&moved.get(e.uid+'|'+key);
      if(swap){if(swap.status==='CANCELLED')continue;const s=swap.start.w.date?new Date(swap.start.w.y,swap.start.w.mo,swap.start.w.d).getTime():wallToMs(swap.start.w,swap.start.tz),l=Math.max(0,length(swap));if(s<to&&s+Math.max(l,1)>from)out.push({title:swap.summary||e.summary||'(No title)',location:swap.location||'',start:s,end:s+l,allDay:!!swap.start.w.date});continue;}
      if(start<to&&start+Math.max(len,1)>from)out.push({title:e.summary||'(No title)',location:e.location||'',start,end:start+len,allDay:!!e.start.w.date});
    }
  }
  return out.sort((a,b)=>Number(b.allDay)-Number(a.allDay)||a.start-b.start);
}

function spanRange(span,now=new Date()){
  const day=new Date(now.getFullYear(),now.getMonth(),now.getDate()).getTime();
  if(span==='tomorrow')return {from:day+DAY,to:day+2*DAY};
  if(span==='week')return {from:now.getTime(),to:day+7*DAY};
  if(span==='next')return {from:now.getTime(),to:day+31*DAY};
  return {from:day,to:day+DAY};
}
const clock=ms=>new Date(ms).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
const dayName=ms=>new Date(ms).toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'});
function line(e){return (e.allDay?'All day':clock(e.start)+(e.end>e.start?'–'+clock(e.end):''))+' · '+e.title+(e.location?` (${e.location})`:'');}
function until(ms,now){const m=Math.round((ms-now)/60000);if(m<1)return 'now';if(m<60)return `in ${m} minute${m===1?'':'s'}`;const h=Math.floor(m/60),r=m%60;if(h<24)return `in ${h} hour${h===1?'':'s'}${r?` ${r} min`:''}`;const d=Math.round(m/1440);return `in ${d} day${d===1?'':'s'}`;}

function calendarAnswer(events,span,now=new Date()){
  const {from,to}=spanRange(span,now),list=eventsBetween(events,from,to);
  if(span==='next'){
    const next=list.find(e=>!e.allDay&&e.start>=now.getTime()-5*60000);
    if(!next)return 'Nothing is coming up on your calendar in the next month.';
    const same=new Date(next.start).toDateString()===now.toDateString(),tomorrow=new Date(next.start).toDateString()===new Date(now.getTime()+DAY).toDateString();
    return `Your next event is ${next.title} at ${clock(next.start)}${same?'':tomorrow?' tomorrow':' on '+dayName(next.start)} (${until(next.start,now)})${next.location?`, at ${next.location}`:''}.`;
  }
  const when=span==='today'?'today':span==='tomorrow'?'tomorrow':'in the next 7 days';
  if(!list.length)return `Your calendar is clear ${when}.`;
  if(span==='week'){
    const byDay=new Map();for(const e of list){const k=new Date(e.start).toDateString();if(!byDay.has(k))byDay.set(k,[]);byDay.get(k).push(e);}
    return `You have ${list.length} ${list.length===1?'event':'events'} ${when}:\n`+[...byDay.values()].map(d=>dayName(d[0].start)+'\n'+d.map(e=>'  '+line(e)).join('\n')).join('\n');
  }
  const timed=list.filter(e=>!e.allDay),free=span==='today'?timed.filter(e=>e.end>now.getTime()):timed;
  const tail=span==='today'&&timed.length&&!free.length?'\nThat’s everything for today; the rest of your day is free.':'';
  return `You have ${list.length} ${list.length===1?'event':'events'} ${when}:\n`+list.map(line).join('\n')+tail;
}

// Free time between 9:00 and 18:00 on each day, around timed events; gaps under 30 minutes don't count.
function freeAnswer(events,span,now=new Date()){
  const days=span==='week'?5:1,first=new Date(now.getFullYear(),now.getMonth(),now.getDate()+(span==='tomorrow'?1:0));
  const lines=[];
  for(let i=0;i<days;i++){
    const d=new Date(first.getFullYear(),first.getMonth(),first.getDate()+i);
    let from=new Date(d.getFullYear(),d.getMonth(),d.getDate(),9).getTime();const to=new Date(d.getFullYear(),d.getMonth(),d.getDate(),18).getTime();
    if(to<=now.getTime())continue;from=Math.max(from,Math.ceil(now.getTime()/900000)*900000);
    const busy=eventsBetween(events,from,to).filter(e=>!e.allDay).map(e=>[Math.max(e.start,from),Math.min(Math.max(e.end,e.start+1),to)]).sort((a,b)=>a[0]-b[0]);
    const gaps=[];let t=from;for(const [s,e] of busy){if(s-t>=30*60000)gaps.push([t,s]);t=Math.max(t,e);}if(to-t>=30*60000)gaps.push([t,to]);
    const label=span==='week'?dayName(d.getTime()):span==='tomorrow'?'Tomorrow':'Today';
    lines.push(gaps.length?`${label}: ${gaps.map(([a,b])=>`${clock(a)}–${clock(b)}`).join(', ')}`:`${label}: no free time between 9:00 and 18:00`);
  }
  if(!lines.length)return 'The working day is over. Ask “When am I free tomorrow?”.';
  return 'Free between 9:00 and 18:00 (30 minutes or more):\n'+lines.join('\n');
}
function conflictsAnswer(events,span,now=new Date()){
  const {from,to}=spanRange(span==='next'?'week':span,now),list=eventsBetween(events,from,to).filter(e=>!e.allDay&&e.end>e.start);
  const pairs=[];for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length&&list[j].start<list[i].end;j++)pairs.push([list[i],list[j]]);
  const when=span==='today'?'today':span==='tomorrow'?'tomorrow':'in the next 7 days';
  if(!pairs.length)return `No overlapping events ${when}.`;
  return `${pairs.length} ${pairs.length===1?'clash':'clashes'} ${when}:\n`+pairs.slice(0,10).map(([a,b])=>`${dayName(a.start)}: ${a.title} (${clock(a.start)}–${clock(a.end)}) overlaps ${b.title} (${clock(b.start)}–${clock(b.end)})`).join('\n');
}

const CONNECT_HELP='Paste your calendar’s private link here and Talby will read it on this PC.\n'+
  '• Google Calendar: Settings › your calendar › Integrate calendar › copy “Secret address in iCal format”.\n'+
  '• Outlook.com: Settings › Calendar › Shared calendars › Publish a calendar › copy the ICS link.\n'+
  'The link is stored encrypted on this PC and only used to read your events; Talby never changes them.';

async function fetchFeed(url,{fetch,signal}){
  const res=await fetch(url,{signal:signal?AbortSignal.any([signal,AbortSignal.timeout(15000)]):AbortSignal.timeout(15000),headers:{accept:'text/calendar, */*;q=0.5'}});
  if(res.status===401||res.status===403||res.status===404)throw Object.assign(new Error('Your calendar link no longer works (it may have been reset). Copy the private link again and paste it here.'),{notStarted:true,stale:true});
  if(!res.ok)throw Object.assign(new Error(`Your calendar didn’t answer (error ${res.status}). Try again in a minute.`),{notStarted:true});
  const text=await res.text();
  if(text.length>MAX_FEED_BYTES)throw Object.assign(new Error('That calendar is too large to read.'),{notStarted:true});
  if(!/BEGIN:VCALENDAR/i.test(text.slice(0,2000)))throw Object.assign(new Error('That link didn’t return a calendar. Copy the iCal (.ics) link, not the web address of the calendar page.'),{notStarted:true,stale:true});
  return text;
}

module.exports={freeAnswer,conflictsAnswer,feedUrl,feedLabel,parseCalendarCommand,validateCalendarStep,parseICS,eventsBetween,occurrenceStarts,calendarAnswer,spanRange,wallToMs,zoneOffset,fetchFeed,CONNECT_HELP};
