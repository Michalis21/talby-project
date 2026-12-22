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

// Whose calendar it is: a Google link names its account, so your own reply can be told from the other guests'. Used on this PC only.
function feedOwner(url){
  try{const u=new URL(url),m=u.hostname==='calendar.google.com'&&/^\/calendar\/ical\/([^/]+)\//.exec(u.pathname),a=m?decodeURIComponent(m[1]).toLowerCase():'';return /^[^@\s]+@[^@\s]+$/.test(a)&&!/@(?:group|import|resource)\.calendar\.google\.com$/.test(a)?a:'';}catch{return '';}
}
// Gmail reads j.doe+work@gmail.com and jdoe@googlemail.com as one mailbox.
function mailbox(address){const [name,host]=String(address).trim().toLowerCase().replace(/^mailto:/,'').split('@');return /^(?:gmail|googlemail)\.com$/.test(host||'')?name.replace(/\+.*$/,'').replace(/\./g,'')+'@gmail.com':name+'@'+(host||'');}

// "what's on my calendar today", "what meetings do I have tomorrow", "when is my next meeting".
// s: folded lower-case text from intent.cjs.
function parseCalendarCommand(s){
  const span=w=>/tomorrow/.test(w)?'tomorrow':/week/.test(w)?'week':'today';
  let m;
  if(/^(?:connect|link|add|set up|hook up|sync)(?: my| a)? (?:google |outlook |icloud )?calendar(?: to talby)?$|^(?:how (?:do|can) i )?(?:connect|link) (?:my )?calendar$/.test(s))return {type:'calendar',op:'connect'};
  if((m=s.match(/^(?:τι (?:εχω|ραντεβου εχω) (?:στο ημερολογιο(?: μου)?)?|τι ραντεβου εχω|δειξε (?:μου )?το ημερολογιο(?: μου)?)( σημερα| αυριο| αυτη την εβδομαδα)?[;?]?$/)))return {type:'calendar',op:'list',span:/αυριο/.test(m[1]||'')?'tomorrow':/εβδομαδα/.test(m[1]||'')?'week':'today'};
  // "Am I free at 3 pm?": shows today's free windows, so the answer to the clock time is visible at once.
  if(/^(?:am i|are we) (?:free|available|busy) (?:at|around|after|before) \d{1,2}(?::\d{2})? ?(?:am|pm)?(?: today)?$/.test(s))return {type:'calendar',op:'free',span:'today'};
  // "Am I free tomorrow afternoon?" shows that day's free windows; "what time is my first meeting" lists the day.
  if((m=s.match(/^(?:am i|are we) (?:free|available|busy)( today| tomorrow| this week)?(?: (?:this |in the )?(?:morning|afternoon|evening))?$/))&&m[1])return {type:'calendar',op:'free',span:span(m[1])};
  if((m=s.match(/^(?:what time|when) (?:is|does) my (?:first|last|earliest) (?:meeting|event|appointment|call)(?: start)?( today| tomorrow)?$/)))return {type:'calendar',op:'list',span:span(m[1]||'')};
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
  if(['list','free','conflicts','invitations','moved'].includes(step.op)){if(!['today','tomorrow','week','next'].includes(step.span)||keys.some(k=>!['op','span'].includes(k)))throw new Error('Choose today, tomorrow, this week or your next meeting.');return {type:'calendar',op:step.op,span:step.span};}
  if(step.op==='connect'){if(step.url!==undefined&&!feedUrl(step.url)||keys.some(k=>!['op','url'].includes(k)))throw new Error('That isn’t a calendar link Talby can read.');return {type:'calendar',op:'connect',...(step.url?{url:feedUrl(step.url)}:{})};}
  if(step.op==='add'){
    if(keys.some(k=>!['op','title','date','time','minutes'].includes(k))||typeof step.title!=='string'||!step.title.trim()||step.title.length>120||/[\x00-\x1f]/.test(step.title)||!/^\d{4}-\d{2}-\d{2}$/.test(step.date||'')||isNaN(new Date(step.date+'T00:00'))||(step.time!==undefined)!==(step.minutes!==undefined)||step.time!==undefined&&(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(step.time)||!Number.isInteger(step.minutes)||step.minutes<1||step.minutes>1440))throw new Error('Give the event a name, a day and, if you like, a time.');
    return {type:'calendar',op:'add',title:step.title.trim(),date:step.date,...(step.time?{time:step.time,minutes:step.minutes}:{})};
  }
  if(step.op==='join'){if(keys.some(k=>!['op','title','time','early'].includes(k))||step.title!==undefined&&(typeof step.title!=='string'||step.title.length<2||step.title.length>60)||step.time!==undefined&&!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(step.time)||step.early!==undefined&&step.early!==true)throw new Error('Say which meeting to join.');return {type:'calendar',op:'join',...(step.title?{title:step.title}:{}),...(step.time?{time:step.time}:{}),...(step.early?{early:true}:{})};}
  if(step.op==='remind'){if(keys.some(k=>!['op','edge','lead','title','tell','next'].includes(k))||!['start','end'].includes(step.edge)||!Number.isInteger(step.lead)||Math.abs(step.lead)>240||step.title!==undefined&&(typeof step.title!=='string'||step.title.length<2||step.title.length>60)||step.tell!==undefined&&(typeof step.tell!=='string'||!step.tell.trim()||step.tell.length>120)||step.next!==undefined&&step.next!==true)throw new Error('Say which meeting to remind you about.');return {type:'calendar',op:'remind',edge:step.edge,lead:step.lead,...(step.title?{title:step.title}:{}),...(step.tell?{tell:step.tell}:{}),...(step.next?{next:true}:{})};}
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
// Making a zone formatter is slow (a calendar with 1,000 events once made tens of thousands of them), so each zone's is made once.
const zoneFormats=new Map();
function zoneFormat(tz){
  if(zoneFormats.has(tz))return zoneFormats.get(tz);
  let f=null;try{f=new Intl.DateTimeFormat('en-US',{timeZone:tz,hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'});}catch{}
  if(zoneFormats.size>=200)zoneFormats.clear();zoneFormats.set(tz,f);return f;
}
function zoneOffset(tz,ms){
  const f=zoneFormat(tz);if(!f)return null;
  try{
    const v=Object.fromEntries(f.formatToParts(new Date(ms)).map(p=>[p.type,p.value]));
    return (Date.UTC(+v.year,+v.month-1,+v.day,+v.hour,+v.minute,+v.second)-ms)/60000;
  }catch{return null;}
}
// Wall-clock time in a zone → epoch ms. Floating times (no zone) are this PC's local time.
function wallToMs(w,tz){
  if(w.utc)return Date.UTC(w.y,w.mo,w.d,w.h,w.mi,w.s);
  if(!tz||!zoneFormat(tz))return new Date(w.y,w.mo,w.d,w.h,w.mi,w.s).getTime();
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

const WANTED=/^(?:SUMMARY|LOCATION|UID|STATUS|DTSTART|DTEND|DURATION|RRULE|EXDATE|RECURRENCE-ID|TRANSP|X-MICROSOFT-CDO-BUSYSTATUS)[;:]/i;
// The lines a meeting link can be in, best first (CAT-A415). A description is only searched for a known service's link.
const LINK_LINE=/^(X-GOOGLE-CONFERENCE|X-MICROSOFT-(?:SKYPETEAMSMEETINGURL|ONLINEMEETINGEXTERNALLINK)|URL|LOCATION|DESCRIPTION)[;:]/i,LINK_RANK={LOCATION:1,DESCRIPTION:2};
const {linkIn}=require('./join-meeting.cjs');
function parseICS(text,owner=''){
  const events=[],me=owner?mailbox(owner):'';let cur=null,depth=0;
  for(const line of unfold(text).split('\n')){
    if(/^BEGIN:VEVENT$/i.test(line)){cur={exdates:[]};depth=0;continue;}
    if(!cur)continue;
    if(/^BEGIN:/i.test(line)){depth++;continue;}
    if(/^END:VEVENT$/i.test(line)){
      // Outlook keeps a meeting its organiser called off, renamed “Canceled: …”.
      if(/^cancell?ed: /i.test(cur.summary||''))cur.status='CANCELLED';
      if(cur.start)events.push(cur);cur=null;continue;}
    if(/^END:/i.test(line)){depth--;continue;}
    if(depth>0)continue; // inside VALARM
    // Of the guest list only your own line is used, and only a “no” or a missing answer matters.
    if(me&&/^ATTENDEE[;:]/i.test(line)&&/PARTSTAT=(?:DECLINED|NEEDS-ACTION)/i.test(line)){
      const g=property(line);if(g&&mailbox(g.value)===me)cur[/^DECLINED$/i.test(g.params.PARTSTAT||'')?'declined':'unanswered']=true;continue;}
    const at=/https:\/\//i.test(line)&&LINK_LINE.exec(line)?.[1].toUpperCase(),rank=at?LINK_RANK[at]||0:9;
    if(at&&rank<(cur.linkRank??9)){const link=linkIn(line);if(link){cur.link=link;cur.linkRank=rank;}}
    if(!WANTED.test(line))continue; // long descriptions are never kept
    const p=property(line);if(!p)continue;
    if(p.name==='SUMMARY')cur.summary=unescape(p.value);
    else if(p.name==='LOCATION')cur.location=unescape(p.value);
    else if(p.name==='UID')cur.uid=p.value;
    else if(p.name==='STATUS')cur.status=p.value.trim().toUpperCase();
    // Marked “show as free” (or working elsewhere): on the calendar, but not a commitment.
    else if(p.name==='TRANSP'){if(/^TRANSPARENT$/i.test(p.value.trim()))cur.free=true;}
    else if(p.name==='X-MICROSOFT-CDO-BUSYSTATUS'){if(/^(?:FREE|WORKINGELSEWHERE)$/i.test(p.value.trim()))cur.free=true;}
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
// The clock time read as if it were UTC: never more than SLACK away from the real moment in any zone, and free to work out.
const SLACK=26*3600000,roughMs=w=>Date.UTC(w.y,w.mo,w.d,w.h,w.mi,w.s);
// from: occurrences that are over by then are counted but left out, so a daily meeting that began years ago costs next to nothing.
function occurrenceStarts(ev,to,from=-Infinity,length=0){
  const base=ev.start.w,tz=ev.start.tz,startMs=w=>w.date?new Date(w.y,w.mo,w.d).getTime():wallToMs(w,tz),first=startMs(base),firstRough=roughMs(base),over=from-Math.max(length,1);
  if(!ev.rule)return [first];
  const r=ev.rule,interval=Math.max(1,Number(r.INTERVAL)||1),count=Number(r.COUNT)||Infinity;
  const until=r.UNTIL?(()=>{const w=parseWall(r.UNTIL);return w?(w.date?new Date(w.y,w.mo,w.d,23,59,59).getTime():wallToMs(w,tz)):Infinity;})():Infinity;
  const out=[];let n=0;
  const push=w=>{
    const rough=roughMs(w);if(rough+SLACK<=over&&rough-2*SLACK>=firstRough&&rough+SLACK<=until&&n<count){n++;return true;}
    const ms=startMs(w);if(ms<first)return true;if(ms>until||n>=count)return false;n++;if(ms<=to&&ms>over)out.push(ms);return ms<=to&&out.length<MAX_OCCURRENCES;};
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
// Start and length of an event. Kept for events with a named zone or UTC; a floating time follows this PC's zone, which can change on a trip.
const spans=new WeakMap();
function spanOf(e){
  const kept=spans.get(e);if(kept)return kept;
  const at=(w,tz)=>w.date?new Date(w.y,w.mo,w.d).getTime():wallToMs(w,tz),start=at(e.start.w,e.start.tz);
  const value={start,length:Math.max(0,e.end?at(e.end.w,e.end.tz||e.start.tz)-start:e.duration??(e.start.w.date?DAY:0))};
  const fixed=x=>!x.w.date&&(x.w.utc||!!x.tz&&!!zoneFormat(x.tz));if(fixed(e.start)&&(!e.end||fixed(e.end)))spans.set(e,value);
  return value;
}
// Surely outside the window, told from the clock times alone.
function farAway(e,from,to){const start=roughMs(e.start.w),end=e.end?roughMs(e.end.w):start+Math.max(0,e.duration??DAY);return start-SLACK>=to||Math.max(start,end)+SLACK+1<=from;}
// Every event that overlaps [from, to), with recurring events expanded, moved ones moved and cancelled ones left out.
function eventsBetween(events,from,to,{ids=false}={}){
  const moved=new Map(),series=new Map(),out=[];
  for(const e of events)if(e.recurrenceId!==undefined&&e.uid)moved.set(e.uid+'|'+e.recurrenceId,e);
  // free: not a commitment. repeats: part of a series. usual: when a moved occurrence would normally have been.
  const add=(e,title,start,length,more)=>{if(start<to&&start+Math.max(length,1)>from)out.push({title:title||'(No title)',location:e.location||'',start,end:start+length,allDay:!!e.start.w.date,...(e.free?{free:true}:{}),...(e.unanswered?{unanswered:true}:{}),...(e.link?{link:e.link}:{}),...(ids&&e.uid?{uid:e.uid}:{}),...more});};
  for(const e of events){
    if(e.recurrenceId!==undefined||e.status==='CANCELLED')continue;
    if(moved.size&&e.uid&&!series.has(e.uid))series.set(e.uid,e);
    if(e.declined)continue; // you said no; a single day of it you said yes to still shows below
    if(!e.rule&&farAway(e,from,to)||e.rule&&roughMs(e.start.w)-SLACK>=to)continue;
    const {start:first,length}=spanOf(e);
    for(const start of e.rule?occurrenceStarts(e,to,from,length):[first]){
      const day=new Date(start),key=e.start.w.date?Date.UTC(day.getFullYear(),day.getMonth(),day.getDate()):start;
      if(e.exdates.includes(key)||e.uid&&moved.has(e.uid+'|'+key))continue;
      add(e,e.summary,start,length,e.rule?{repeats:true}:null);
    }
  }
  // A moved occurrence is shown where it was moved to, whether it came from before, inside or after the window.
  for(const e of moved.values()){
    const own=series.get(e.uid);if(!own||e.status==='CANCELLED'||e.declined||own.exdates.includes(e.recurrenceId)||farAway(e,from,to))continue;
    const {start,length}=spanOf(e),id=e.recurrenceId;if(start>=to||start+Math.max(length,1)<=from)continue;
    // Only when the series really has that occurrence: a leftover from a shortened series is not shown.
    const real=(own.rule?occurrenceStarts(own,id+SLACK,id-SLACK):[spanOf(own).start]).some(ms=>{const d=new Date(ms);return (own.start.w.date?Date.UTC(d.getFullYear(),d.getMonth(),d.getDate()):ms)===id;});
    if(real)add(e,e.summary||own.summary,start,length,{repeats:true,...(!e.link&&own.link?{link:own.link}:{}),...(start!==id&&!e.start.w.date&&!own.start.w.date?{usual:id}:{})});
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
    const busy=eventsBetween(events,from,to).filter(e=>!e.allDay&&!e.free).map(e=>[Math.max(e.start,from),Math.min(Math.max(e.end,e.start+1),to)]).sort((a,b)=>a[0]-b[0]);
    const gaps=[];let t=from;for(const [s,e] of busy){if(s-t>=30*60000)gaps.push([t,s]);t=Math.max(t,e);}if(to-t>=30*60000)gaps.push([t,to]);
    const label=span==='week'?dayName(d.getTime()):span==='tomorrow'?'Tomorrow':'Today';
    lines.push(gaps.length?`${label}: ${gaps.map(([a,b])=>`${clock(a)}–${clock(b)}`).join(', ')}`:`${label}: no free time between 9:00 and 18:00`);
  }
  if(!lines.length)return 'The working day is over. Ask “When am I free tomorrow?”.';
  return 'Free between 9:00 and 18:00 (30 minutes or more):\n'+lines.join('\n');
}
function conflictsAnswer(events,span,now=new Date()){
  const {from,to}=spanRange(span==='next'?'week':span,now),list=eventsBetween(events,from,to).filter(e=>!e.allDay&&!e.free&&e.end>e.start);
  const pairs=[];for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length&&list[j].start<list[i].end;j++)pairs.push([list[i],list[j]]);
  const when=span==='today'?'today':span==='tomorrow'?'tomorrow':'in the next 7 days';
  if(!pairs.length)return `No overlapping events ${when}.`;
  return `${pairs.length} ${pairs.length===1?'clash':'clashes'} ${when}:\n`+pairs.slice(0,10).map(([a,b])=>`${dayName(a.start)}: ${a.title} (${clock(a.start)}–${clock(a.end)}) overlaps ${b.title} (${clock(b.start)}–${clock(b.end)})`).join('\n');
}

// Invitations still waiting for your answer in the next 14 days; a repeating one is named once.
function invitationsAnswer(events,known,now=new Date()){
  if(!known)return 'Your calendar link doesn’t say which invitations you answered. A Google Calendar link does; open your calendar to see them.';
  const seen=new Set(),list=eventsBetween(events,now.getTime(),now.getTime()+14*DAY).filter(e=>e.unanswered&&(!e.repeats||!seen.has(e.title)&&seen.add(e.title))).sort((a,b)=>a.start-b.start);
  if(!list.length)return 'You have answered every invitation for the next 14 days.';
  return `${list.length===1?'1 invitation is':list.length+' invitations are'} waiting for your answer:\n`+list.slice(0,10).map(e=>dayName(e.start)+' · '+line(e)).join('\n')+(list.length>10?`\nand ${list.length-10} more`:'')+'\nSay “Open Google Calendar” to answer.';
}
// Repeating meetings that are not at their usual time in the next 7 days.
function movedAnswer(events,now=new Date()){
  const list=eventsBetween(events,now.getTime(),now.getTime()+7*DAY).filter(e=>Number.isFinite(e.usual)&&e.start>now.getTime());
  if(!list.length)return 'None of your repeating meetings has moved in the next 7 days. A one-off meeting doesn’t say where it was before.';
  return `${list.length===1?'1 repeating meeting has':list.length+' repeating meetings have'} moved in the next 7 days:\n`+list.slice(0,10).map(e=>`${e.title}: ${dayName(e.start)} at ${clock(e.start)}, usually ${new Date(e.usual).toDateString()===new Date(e.start).toDateString()?'':dayName(e.usual)+' at '}${clock(e.usual)}`).join('\n');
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

// ---- Adding an event: Talby fills in the event and opens it in the person's own calendar ----
// Talby never writes to the calendar itself: Google or Outlook (from the connected link) opens
// a pre-filled event, any other calendar gets a standard .ics file Windows opens in its calendar
// app. The person clicks Save there, so nothing is added without them seeing it.
const DAY_NAMES=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
const MONTHS=['january','february','march','april','may','june','july','august','september','october','november','december'];
const CLOCK='(?:\\d{1,2}(?::\\d{2})?(?: ?[ap] ?m)?|noon|midday|midnight)(?: in the (?:morning|afternoon|evening))?';
const ADD_VERB=/^(?:please )?(?:add|put|schedule|create|book|set up|make|plan)(?: me)? /;
const CAL_WORD=/ ?\b(?:to|on|in|into) (?:my |the )?(?:google |outlook |icloud )?calendar\b/g;
const pad=n=>String(n).padStart(2,'0');
const isoDate=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
function eventClock(text){
  const {parseClock}=require('./everyday-commands.cjs');const c=parseClock(text);if(!c)return null;
  // A bare "at 3" for an event means the afternoon; "at 9" means the morning.
  if(!c.fixed&&c.hour>=1&&c.hour<=7)c.hour+=12;return c;
}
function parseAddEvent(s,now=new Date(),clean){
  if(!ADD_VERB.test(s))return null;
  const onCalendar=/\b(?:to|on|in|into) (?:my |the )?(?:google |outlook |icloud )?calendar\b/.test(s);
  const kind=(s.match(/^(?:please )?(?:schedule|book|set up|create|add|plan)(?: me)? (?:a |an )?(?:new )?(meeting|appointment|event|call)\b/)||[])[1];
  // "Schedule lunch with Tom on Friday at noon": scheduling with a day or time is a calendar event, no need to say "calendar".
  const sched=/^(?:please )?(?:schedule|book)(?: me)? /.test(s)&&/\b(?:today|tonight|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|noon|at \d)/.test(s)&&!/\b(?:flight|ticket|table|hotel|taxi|ride|uber|appointment with the doctor online)\b/.test(s);
  if(!onCalendar&&!kind&&!sched)return null;
  let rest=' '+s.replace(ADD_VERB,'').replace(CAL_WORD,' ')+' ',start=null,end=null,minutes=null,day=null,m;
  const cut=re=>{const x=rest.match(re);if(x)rest=rest.replace(x[0],' ');return x;};
  if((m=cut(new RegExp(` (?:from|between) (${CLOCK}) (?:to|until|till|and|-) (${CLOCK}) `)))){start=eventClock(m[1]);end=eventClock(m[2]);if(!start||!end)return {type:'clarify',message:'I couldn’t read those times. Try “from 2 PM to 3 PM”.'};}
  else if((m=cut(new RegExp(` at (${CLOCK}) `)))){start=eventClock(m[1]);if(!start)return {type:'clarify',message:'I couldn’t read that time. Try “at 2 PM” or “at 14:30”.'};}
  if((m=cut(/ for (\d{1,3}) ?(minutes?|mins?|hours?|hrs?|h) /)))minutes=+m[1]*(/^h/.test(m[2])?60:1);
  else if((m=cut(/ for (?:an|one|1) hour and a half | for (?:an|one|1) and a half hours? /)))minutes=90;
  else if((m=cut(/ for half an hour /)))minutes=30;
  else if((m=cut(/ for (?:an|one|a) hour /)))minutes=60;
  else if((m=cut(/ (?:all day|for the whole day|for the day) /)))minutes='day';
  const today=new Date(now);today.setHours(0,0,0,0);const plus=n=>{const d=new Date(today);d.setDate(d.getDate()+n);return d;};
  if((m=cut(/ (?:the )?day after tomorrow /)))day=plus(2);
  else if((m=cut(/ (today|tonight|tomorrow)(?: (morning|afternoon|evening|night))? /))){day=m[1]==='tomorrow'?plus(1):plus(0);if(!start&&m[2])start={hour:{morning:9,afternoon:15,evening:19,night:20}[m[2]],minute:0};if(m[1]==='tonight'&&!start)start={hour:20,minute:0};if(m[1]==='tonight'&&start&&start.hour<12)start.hour+=12;}
  else if((m=cut(new RegExp(` (?:on |this |next |coming )?(${DAY_NAMES.join('|')}) `)))){const want=DAY_NAMES.indexOf(m[1]);let n=(want-today.getDay()+7)%7;if(n===0&&(/next/.test(m[0])||!start||start.hour*60+start.minute<=now.getHours()*60+now.getMinutes()))n=7;day=plus(n);}
  else if((m=cut(new RegExp(` on (?:the )?(\\d{1,2})(?:st|nd|rd|th)?(?: of)? (${MONTHS.join('|')}) | on (${MONTHS.join('|')}) (?:the )?(\\d{1,2})(?:st|nd|rd|th)? `)))){
    const date=+(m[1]||m[4]),month=MONTHS.indexOf(m[2]||m[3]);let d=new Date(today.getFullYear(),month,date);if(d.getMonth()!==month)return {type:'clarify',message:'That date doesn’t exist. Check the day and month.'};if(d<today)d=new Date(today.getFullYear()+1,month,date);day=d;}
  if(!day&&!start)return {type:'clarify',message:'When should it be? For example: “Add lunch with Sara tomorrow at 1 PM to my calendar”.'};
  if(!day){day=plus(0);if(start.hour*60+start.minute<=now.getHours()*60+now.getMinutes())day=plus(1);}
  // Whatever is left is the event's name, in the person's own spelling.
  let title=rest.replace(/\s+/g,' ').trim().replace(/^(?:a |an |the )/,'').replace(/^(?:new )?(?:event|appointment|meeting|call) (?:called|named|titled) /,'').replace(/^(?:new )?(?:event|appointment) (?:for|about) /,'').replace(/^(?:new )?event$/,'').replace(/[.!?]+$/,'').trim();
  if(title){const {original}=require('./everyday-commands.cjs');title=original(clean,s,title);}
  title=(title||(kind?kind[0].toUpperCase()+kind.slice(1):'Event')).slice(0,120);title=title[0].toUpperCase()+title.slice(1);
  const step={type:'calendar',op:'add',title,date:isoDate(day)};
  if(minutes==='day'||!start)return step;
  let length=minutes||(end?(end.hour*60+end.minute)-(start.hour*60+start.minute):60);if(length<=0)length+=24*60;
  return {...step,time:`${pad(start.hour)}:${pad(start.minute)}`,minutes:Math.min(length,24*60)};
}
function addEventLinks(step,feed){
  const [y,mo,d]=step.date.split('-').map(Number),allDay=!step.time;
  const startAt=allDay?new Date(y,mo-1,d):new Date(y,mo-1,d,...step.time.split(':').map(Number)),endAt=allDay?new Date(y,mo-1,d+1):new Date(startAt.getTime()+step.minutes*60000);
  const utc=t=>t.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,''),day=t=>isoDate(t).replace(/-/g,'');
  const host=(()=>{try{return new URL(feed).hostname;}catch{return '';}})();
  const esc=v=>String(v).replace(/[\;,]/g,x=>'\\'+x).replace(/\r?\n/g,'\\n');
  const ics=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Talby//Calendar//EN','METHOD:PUBLISH','BEGIN:VEVENT',`UID:${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}@talby.local`,`DTSTAMP:${utc(new Date())}`,
    allDay?`DTSTART;VALUE=DATE:${day(startAt)}`:`DTSTART:${utc(startAt)}`,allDay?`DTEND;VALUE=DATE:${day(endAt)}`:`DTEND:${utc(endAt)}`,`SUMMARY:${esc(step.title)}`,'END:VEVENT','END:VCALENDAR'].join('\r\n')+'\r\n';
  let web=null,app='your calendar app';
  if(host==='calendar.google.com'){app='Google Calendar';web='https://calendar.google.com/calendar/render?'+new URLSearchParams({action:'TEMPLATE',text:step.title,dates:allDay?`${day(startAt)}/${day(endAt)}`:`${utc(startAt)}/${utc(endAt)}`});}
  else if(/outlook\.(?:live|office|office365)\.com$/.test(host)){const base=/live/.test(host)?'https://outlook.live.com':'https://outlook.office.com';app='Outlook';web=base+'/calendar/0/deeplink/compose?'+new URLSearchParams({path:'/calendar/action/compose',rru:'addevent',subject:step.title,startdt:allDay?step.date:startAt.toISOString(),enddt:allDay?isoDate(endAt):endAt.toISOString(),...(allDay?{allday:'true'}:{})});}
  return {web,ics,app,startAt,endAt,allDay};
}
function describeNewEvent(step,now=new Date()){
  const {startAt,endAt,allDay}=addEventLinks(step,'');
  const today=new Date(now);today.setHours(0,0,0,0);const diff=Math.round((new Date(startAt).setHours(0,0,0,0)-today)/86400000);
  const when=diff===0?'today':diff===1?'tomorrow':startAt.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'});
  const hm=t=>t.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  return `“${step.title}” ${when}${allDay?', all day':`, ${hm(startAt)}–${hm(endAt)}`}`;
}

module.exports={invitationsAnswer,movedAnswer,parseAddEvent,addEventLinks,describeNewEvent,freeAnswer,conflictsAnswer,feedUrl,feedLabel,parseCalendarCommand,validateCalendarStep,parseICS,feedOwner,eventsBetween,occurrenceStarts,calendarAnswer,spanRange,wallToMs,zoneOffset,fetchFeed,CONNECT_HELP};
