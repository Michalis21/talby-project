'use strict';
// "Remind me when I'm back", "Ten minutes before my meeting", "On Friday", "After lunch", "Later" (CAT-A418).
// People name a moment, not a clock time. Each one gets a plain time that is said back, or the moment itself is watched for.
// Signature: a reminder about a meeting follows the meeting. When it moves on the calendar, the reminder moves with it.
// And "Remind me about this tomorrow" keeps the page or document in front, so "Open it" brings it back when it is due.
const MIN=60000,LEAD_MIN=10,MOST_LEAD=240;
const HELLO=/^(?:(?:hey |ok |okay )?talby[,:]? )?(?:(?:can|could|would|will) you )?(?:please )?/,TAIL=/(?:,? (?:please|thanks|thank you))*[.!?]*$/;
// The ways a request for a reminder starts. "Don't let me forget to" means the same.
const START=/^(?:remind me|remember(?= to )|i (?:need|have|want|must) (?:to )?remember(?= to )|(?:give|send) me a reminder|(?:set|create|make|add) (?:me )?a reminder(?: for me)?|(?:don't|do not) (?:let me|you dare let me) forget|make sure i (?:don't|do not) forget)(?= |$)/;
const NUMBER={a:1,an:1,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,fifteen:15,twenty:20,thirty:30,'forty five':45,'forty-five':45,'a couple of':2,'a few':3};
const COUNT=`(?:\\d{1,3}|${Object.keys(NUMBER).join('|')})`,SPAN=`(half an hour|${COUNT} (?:minutes?|mins?|hours?))`;
const minutesOf=s=>{if(s==='half an hour')return 30;const m=/^(.+) ([mh])\w*$/.exec(s);const n=NUMBER[m[1]]??Number(m[1]);return m[2]==='h'?n*60:n;};
const DAY=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'],cap=s=>s[0].toUpperCase()+s.slice(1);
// Moments of an ordinary day. The answer always shows the time, so a different habit is one sentence away.
const MOMENTS=[
  ['first thing(?: in the morning)?','tomorrow at 9 am'],['at breakfast(?: time)?|with breakfast','at 8 am'],['after breakfast','at 9 am'],
  ['before (?:my )?lunch','at 12 pm'],['at lunch(?: ?time)?|(?:on|during) my lunch(?: break)?|over lunch','at 12:30 pm'],['after (?:my )?lunch','at 2 pm'],
  ['(?:at|before) the end of (?:the|my) (?:work ?)?day|(?:at|by) close of business','at 5 pm'],['after (?:i finish )?work','at 6 pm'],
  ['before dinner','at 6 pm'],['at dinner(?: ?time)?','at 7 pm'],['after dinner','at 8:30 pm'],['before (?:i go to )?(?:bed|sleep)|at bed ?time|before i (?:go to )?sleep','at 10 pm']
];
const SOON={'in a (?:little )?(?:bit|moment)|soon|shortly':10,'in a (?:little |short )?while':30,'later(?: on)?(?: today)?':120};
const WHEN=[...MOMENTS.map(([re])=>re),...Object.keys(SOON)].join('|');
const DAYS=`(?:on |by |for |this |next |this coming |on the )*(?:${DAY.join('|')})|(?:at |on |over |during )?(?:this|the|next) weekend|next week|in ${COUNT} days?(?:' time)?|the day after tomorrow|day after tomorrow`;
const DATED=/\b(?:at|around) (?:\d|noon|midday|midnight|half|quarter|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)|\b(?:\d{1,2} ?(?:am|pm)|\d{1,2}:\d{2}|o'?clock)\b/;
const THING="(?:meeting|call|video ?call|appointment|interview|class|lesson|session|webinar|event)";
const MEETING=`(?:(?:my|the|this|our) )?(?:(next|current|upcoming|first) )?(?:([\\p{L}\\p{N}&'-]+(?: [\\p{L}\\p{N}&'-]+){0,3}?) )?${THING}(?: with ([\\p{L}\\p{N}&'-]+(?: [\\p{L}\\p{N}&'-]+)??))?`;
const EDGE=`(?:(?:${SPAN} )?(before|after) ${MEETING}(?: (?:starts|begins|ends|is over))?|(?:when|once|as soon as) ${MEETING} (starts|begins|ends|is over|finishes|is done|is finished))`;

// The words as they were said: "Sara", not "sara".
function cased(original,lower){const at=original.toLowerCase().indexOf(lower);return at<0?lower:original.slice(at,at+lower.length);}
function weekdayIn(n,now){const d=new Date(now);d.setDate(d.getDate()+n);return DAY[d.getDay()];}
// "next week", "in three days", "this weekend" → "on Monday". null when it is further away than a reminder can be.
function dayOf(words,now){
  const named=DAY.find(d=>words.endsWith(d));
  // "Next Friday" on a Monday could be either one: the coming one is offered and named, never a silent guess a week off.
  if(named)return cap(named);
  if(/weekend/.test(words)){if(/next/.test(words)&&[0,6].includes(now.getDay()))return 'Saturday';if(/next/.test(words))return null;return now.getDay()===6&&now.getHours()<9?'today':now.getDay()===6?'Sunday':'Saturday';}
  if(/next week/.test(words))return 'Monday';
  if(/day after tomorrow/.test(words))return cap(weekdayIn(2,now));
  const n=/^in (.+?) days?/.exec(words),count=n&&(NUMBER[n[1]]??Number(n[1]));
  if(!count||count>7)return null;return count===1?'tomorrow':cap(weekdayIn(count,now));
}
const clean=text=>String(text).replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim();
const ask=what=>({type:'clarify',message:`When should I remind you${what?` ${/^about /.test(what)?'':'to '}${what}`:''}? Say a time, “tomorrow morning”, or “when I’m back”.`,clarification:{kind:'timer',...(what?{slots:{reminder:what}}:{})}});

// interpret reads one plain request. now: a Date.
function parseMoment(text,interpret,now=new Date()){
  if(typeof text!=='string'||text.length>240)return null;
  const said=clean(text),plain=said.toLowerCase().replace(HELLO,'').replace(TAIL,'');
  const tell=/^(?:tell|notify|alert|warn|ping|nudge|buzz) me /.exec(plain),start=START.exec(plain);
  if(!tell&&!start)return null;
  let body=plain.slice((tell||start)[0].length).trim(),m;
  const own=what=>cased(said,what.trim());
  // ---- Meetings: "ten minutes before my meeting to print the slides", "to call Sam when this meeting ends" ----
  const meet=new RegExp(`^${EDGE}(?:,? (?:to|about|that) (.{2,120}))?$`,'u').exec(body),behind=!meet&&new RegExp(`^(?:to|about|that) (.{2,120}?),? ${EDGE}$`,'u').exec(body);
  if(meet||behind){
    const g=meet?meet.slice(1,10):behind.slice(2,11),what=meet?meet[10]:behind[1];
    const [span,side,next1,name1,with1,next2,name2,with2,ends]=g,after=side==='after'||/end|over|finish|done/.test(ends||'');
    const name=(name1||name2||with1||with2||'').replace(/^(?:next|current|upcoming|the|my) /,''),lead=span?minutesOf(span):ends?0:side==='before'?LEAD_MIN:0;
    if(lead<=MOST_LEAD&&!/^(?:a|an|any|every|each|all|another)\b/.test(name)&&!/^(?:every|each)\b/.test(body))
      return {type:'calendar',op:'remind',edge:after?'end':'start',lead:after?0-lead:lead,...(name&&name.length>1?{title:name}:{}),...(what?{tell:own(what)}:{}),...((next1||next2)==='next'?{next:true}:{})};
  }
  if(!start)return null;
  // "Remind me about my meeting": in time to get there.
  if((m=new RegExp(`^(?:about|of|for) ${MEETING}$`,'u').exec(body))&&!/^(?:about|of|for) (?:a|an|every|each|all)\b/.test(body)){
    const name=m[2]||m[3]||'';return {type:'calendar',op:'remind',edge:'start',lead:LEAD_MIN,...(name.length>1?{title:name}:{}),...(m[1]==='next'?{next:true}:{})};
  }
  // "Remind me what time my meeting is" is a question.
  if((m=/^(?:again )?((?:who|what|where|how|why|which) .{3,})$/.exec(body))&&/^remind me/.test(plain)){let r=null;try{r=interpret(own(m[1]).replace(/^./,c=>c.toUpperCase()));}catch{}return r;}
  // "Set a reminder" and "don't let me forget to" are read like "remind me".
  const usual=/^remind me/.test(plain);
  body=body.replace(/^for (?=tomorrow|tonight|today|this |next |on |(?:mon|tues|wednes|thurs|fri|satur|sun)day)/,'').replace(new RegExp(`^for (?=${SPAN}\\b)`),'in ').replace(/^for (?=\d|noon|midnight|midday)/,'at ')
    // Where somebody is can't be seen, but coming back to this PC can, and the answer says that is what it waits for.
    .replace(/\b(when|once|as soon as|whenever) i(?:'m| am| get| come| arrive) (?:back )?home\b/,'$1 i get back');
  const again=(when,what)=>{let r=null;try{r=interpret(`Remind me ${when}${what?(/^about /.test(what)?' ':' to ')+what:''}`);}catch{}return r&&!['ai','blocked'].includes(r.type)?r:null;};
  const split=re=>{let x=new RegExp(`^(${re})(?:,? (to|about|that) (.{2,160}))?$`).exec(body);if(x)return {when:x[1],what:x[x.length-1]?(x[x.length-2]==='about'?'about ':'')+own(x[x.length-1]):''};
    x=new RegExp(`^(to|about|that) (.{2,160}?),? (${re})$`).exec(body);return x?{when:x[3],what:(x[1]==='about'?'about ':'')+own(x[2])}:null;};
  if(!DATED.test(body)){
    let at=split(WHEN);
    if(at){
      const soon=Object.entries(SOON).find(([re])=>new RegExp(`^(?:${re})$`).test(at.when)),spot=MOMENTS.find(([re])=>new RegExp(`^(?:${re})$`).test(at.when));
      if(soon){
        const wait=soon[1],then=new Date(now.getTime()+wait*MIN);
        // "Later" at half past ten at night is tomorrow, not after midnight.
        return again(wait>=120&&(then.getDate()!==now.getDate()||then.getHours()>=23)?'tomorrow at 9 am':`in ${wait} minutes`,at.what||'about this');
      }
      return again(spot[1],at.what||'about this');
    }
    if((at=split(`(?:${MOMENTS.map(([re])=>re).join('|')}) tomorrow|tomorrow (?:${MOMENTS.map(([re])=>re).join('|')})`))){
      const words=at.when.replace(/^tomorrow | tomorrow$/g,''),spot=MOMENTS.find(([re])=>new RegExp(`^(?:${re})$`).test(words));return again('tomorrow '+spot[1].replace(/^tomorrow /,''),at.what||'about this');
    }
    if((at=split(DAYS))&&at.what){const day=dayOf(at.when,now);if(day)return again(day==='today'?'at 10 am':day==='tomorrow'?'tomorrow at 9 am':`on ${day} at ${/^S/.test(day)?10:9} am`,at.what);}
    // Leaving can't be noticed in time; the clock can.
    if((at=split("(?:before|when) i (?:leave|go(?: home| out)?|head (?:out|home)|finish(?: up| work)?|(?:shut|turn) (?:down|off)(?: (?:the|my) (?:pc|computer|laptop))?)(?: (?:the house|the office|work|home|for the day))?"))&&at.what)
      return {type:'clarify',message:`I can’t see that coming, so give me a time to remind you ${/^about /.test(at.what)?'':'to '}${at.what}. “At 5 PM” is enough.`,clarification:{kind:'timer',slots:{reminder:at.what}}};
  }
  // "In an hour about this", "tomorrow at nine about the invoice".
  if((m=/^((?:in|at|on|tomorrow|tonight|this|next) ?.{0,40}?) about (.{2,160})$/.exec(body))&&!/ to /.test(m[1]))return again(m[1],own(m[2]));
  if((m=new RegExp(`^about (.{2,160}?) (?:in|after) ${SPAN}$`).exec(body)))return again(`in ${m[2]}`,'about '+own(m[1]));
  // Nothing but the task: one short question, and the answer is enough ("at five").
  if((m=/^(?:to|about|that) (.{2,160})$/.exec(body))&&!/\b(?:when|whenever|once|as soon as|every|each|until|before|after|if|next time|in|at|on|by|tomorrow|tonight|today|daily|weekly|monday|tuesday|wednesday|thursday|friday|saturday|sunday|morning|afternoon|evening|night|noon|midnight|\d+)\b/.test(m[1]))
    return ask((/^about /.test(body)?'about ':'')+own(m[1]));
  if((!usual||/ get back/.test(body)&&/ home\b/.test(plain))&&body)return reread(body,said,interpret);
  return null;
}
function reread(body,said,interpret){let r=null;try{r=interpret('Remind me '+cased(said,body));}catch{}return r&&r.type!=='ai'?r:null;}
// The answer to that question: "at five", "ten minutes", "tomorrow", "Friday", "when I get back".
function answerWhen(reply,what,interpret,now=new Date()){
  let when=clean(reply).toLowerCase().replace(HELLO,'').replace(TAIL,'').replace(/^(?:um+,? |uh+,? |well,? |maybe |let's say |make it |say |how about )+/,'').trim();
  if(!when||when.length>60||!what)return null;
  if(new RegExp(`^(?:${COUNT}|half an) (?:minutes?|mins?|hours?|days?|hour)$`).test(when))when='in '+when;
  else if(/^(?:\d{1,2}(?:[:.]\d{2})?|noon|midday|midnight|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|half past .+|quarter (?:past|to) .+)(?: ?(?:am|pm|a\.m|p\.m|o'?clock))?(?: (?:today|tomorrow|tonight|in the \w+))?$/.test(when))when='at '+when;
  else if(DAY.includes(when.split(' ')[0]))when='on '+when;
  else if(/^i(?:'m| am| get| come)? back/.test(when))when='when '+when;
  let r=null;try{r=interpret(`Remind me ${when} ${/^about /.test(what)?'':'to '}${what}`);}catch{}
  return r&&(r.type==='timer'||r.type==='recurring'||r.type==='calendar'||r.type==='help'&&r.topic==='rules')?r:null;
}

// "I’ll remind you at 20:34, in 20 minutes: call Alex." The time first: it is what people check.
function longSpan(seconds){
  const h=Math.floor(seconds/3600),m=Math.floor(seconds%3600/60),s=Math.round(seconds%60),n=(x,w)=>`${x} ${w}${x===1?'':'s'}`;
  return [h&&n(h,'hour'),m&&n(m,'minute'),!h&&s&&n(s,'second')].filter(Boolean).join(' and ')||'a moment';
}
function setMessage({label,seconds},now=Date.now()){
  const at=/^(.*?) \((?:(tomorrow|[A-Z]\w+day) )?(\d{1,2}:\d\d(?: [AP]M)?)\)$/s.exec(label),words=(at?at[1]:label).trim(),what=/^(?:your )?reminder$/i.test(words)?'':`: ${words.replace(/\bmy\b/g,'your')}`;
  const when=at?`${at[2]?at[2]==='tomorrow'?'tomorrow ':`on ${at[2]} `:''}at ${at[3]}`:seconds<60?`in ${longSpan(seconds)}`:`at ${clock(now+seconds*1000)}, in ${longSpan(seconds)}`;
  return `I’ll remind you ${when}${what}${/[.!?]$/.test(what)?'':'.'}`;
}
// ---- Which meeting, and when ----
const fold=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const clock=at=>require('./clock.cjs').clockTime(at);
const dayWord=(ms,now)=>{const n=Math.round((new Date(ms).setHours(0,0,0,0)-new Date(now).setHours(0,0,0,0))/86400000);return n<=0?'':n===1?'tomorrow ':new Date(ms).toLocaleDateString('en-GB',{weekday:'long'})+' ';};
// events: from eventsBetween. → {event, at} or {soon: event} (too late for that lead) or {}.
function pickEvent(events,{edge,lead,title,next},now=Date.now()){
  let list=events.filter(e=>!e.allDay&&e.end>e.start&&!e.free);
  if(title){const want=fold(title).split(' ');list=list.filter(e=>{const has=fold(e.title);return want.every(w=>has.includes(w));});}
  const rank=(a,b)=>(a.unanswered?1:0)-(b.unanswered?1:0)||a.start-b.start;
  if(edge==='end'){
    // "After my meeting" during a meeting is this one; otherwise the next.
    const on=list.filter(e=>e.start<=now&&e.end>now).sort((a,b)=>rank(a,b)||a.end-b.end)[0],event=!next&&on||list.filter(e=>e.start>now).sort((a,b)=>a.start-b.start||rank(a,b))[0]||on;
    return event?{event,at:event.end-lead*MIN}:{};
  }
  const event=list.filter(e=>e.start>now).sort((a,b)=>a.start-b.start||rank(a,b))[0];if(!event)return {};
  const at=event.start-lead*MIN;return at>now+30000?{event,at}:{soon:event};
}
const spanText=min=>min%60===0&&min>0?min===60?'an hour':`${min/60} hours`:min===1?'a minute':`${min} minutes`;
function place(edge,lead,title){const m=Math.abs(lead);return edge==='end'?m?`${spanText(m)} after ${title}`:`when ${title} ends`:m?`${spanText(m)} before ${title}`:`when ${title} starts`;}
const short=title=>String(title).replace(/\s+/g,' ').trim().slice(0,60);
function meetingLabel({tell,edge,lead,title},at,now=Date.now()){const where=place(edge,lead,short(title));return `${tell||where.charAt(0).toUpperCase()+where.slice(1)} (${tell?where+', ':''}${dayWord(at,now)}${clock(at)})`.slice(0,240);}
function meetingMessage({tell,edge,lead},event,at,now=Date.now()){return `I’ll remind you${tell?` to ${tell.replace(/\bmy\b/gi,'your')}`:''} ${place(edge,lead,short(event.title))}, ${dayWord(at,now)||'at '}${clock(at)}. If it moves, so does the reminder.`.replace(/ (tomorrow|[A-Z]\w+day) (\d{1,2}:\d\d(?: [AP]M)?)\. If/,' $1 at $2. If');}
function soonMessage(event,{tell},now=Date.now()){const m=Math.max(1,Math.round((event.start-now)/MIN));return `${short(event.title)} starts in ${m===1?'a minute':m+' minutes'}, so here it is now${tell?`: ${tell}`:''}.`;}
// Kept with the timer, so the meeting can be found again. Checked like anything read from disk.
function cleanMeeting(m){
  return m&&typeof m==='object'&&typeof m.title==='string'&&m.title.length<=200&&Number.isFinite(m.start)&&['start','end'].includes(m.edge)&&Number.isInteger(m.lead)&&Math.abs(m.lead)<=MOST_LEAD
    ?{title:m.title,start:m.start,...(Number.isFinite(m.end)?{end:m.end}:{}),edge:m.edge,lead:m.lead,...(typeof m.uid==='string'&&m.uid.length<=300?{uid:m.uid}:{}),...(typeof m.tell==='string'?{tell:m.tell.slice(0,120)}:{})}:null;
}
// Has the meeting of this reminder moved? → {at, event} for the new time, or null: nothing changed, or it can't be found
// (a calendar that came back empty proves nothing, so a reminder is never dropped).
function moved(kept,events,now=Date.now()){
  const mine=events.filter(e=>!e.allDay&&(kept.uid?e.uid===kept.uid:e.title===kept.title)),same=mine.find(e=>e.start===kept.start);
  // Still there: only a new end matters, and only to a reminder about the end.
  if(same)return kept.edge==='end'&&Number.isFinite(kept.end)&&same.end!==kept.end?{at:same.end-kept.lead*MIN,event:same,longer:true}:null;
  const list=mine.filter(e=>e.end>now),usual=list.find(e=>e.usual===kept.start);
  // Another day of a weekly meeting is not this one moved.
  const event=usual||list.filter(e=>!e.repeats).sort((a,b)=>Math.abs(a.start-kept.start)-Math.abs(b.start-kept.start))[0];
  return event?{event,at:(kept.edge==='end'?event.end:event.start)-kept.lead*MIN}:null;
}
const movedMessage=({event,longer},at,now=Date.now())=>`${short(event.title)} ${longer?`now ends at ${clock(event.end)}`:`moved to ${dayWord(event.start,now)}${clock(event.start)}`}, so your reminder moved too: ${dayWord(at,now)}${clock(at)}.`;

// ---- "this": the page or document in front ----
const THIS=/^(?:about )?(?:(?:read|finish|check|look at|come back to|get back to|return to|open|watch|reply to|answer|review|continue|go through|deal with) )?(?:this|that|it)(?: (?:page|article|video|email|e-mail|mail|message|document|doc|file|site|website|thing|pdf|spreadsheet|later))?$/i;
const BROWSER=/^(.*?)(?: and \d+ more pages?)?(?: - (?:Profile \d+|Personal|Work|Person \d+))? ?[-—–] ?(?:Google Chrome|Microsoft.{0,3} ?Edge|Brave|Mozilla Firefox|Opera|Vivaldi)$/u;
const wantsThis=label=>THIS.test(String(label).replace(/ \([^()]*\d{1,2}:\d\d(?: [AP]M)?\)$/,''));
// "Invoice 2027 - Google Chrome" → {name:"Invoice 2027", web:true}
const NOBODY=/^(?:untitled|default|new tab|start page|home|about:blank|document ?\d*|book ?\d*|presentation ?\d*|program manager|)$/i;
function windowName(title,app=''){const got=nameOf(title);return NOBODY.test(got.name)?{name:app?`the ${app} window`:'',web:false}:got;}
function nameOf(title){const t=String(title||'').replace(/^[*●•\s]+/,'').replace(/^\(\d+\) /,'').replace(/\s+/g,' ').trim(),web=BROWSER.exec(t);return web?{name:web[1].trim().slice(0,120),web:true}:{name:t.replace(/ [-–—] (?:Word|Excel|PowerPoint|Notepad|Adobe Acrobat.*|WordPad|Paint)$/,'').slice(0,120),web:false};}
// The page with that title that was open last. Only http(s), and only an exact title: a near miss is somebody else's page.
function pageFor(name,pages){const want=fold(name),hit=want.length>1&&pages.filter(p=>fold(p.title)===want&&/^https?:\/\//.test(p.url)).sort((a,b)=>b.at-a.at)[0];return hit?hit.url:null;}
// "this (tomorrow 09:00)" → "Invoice 2027 (tomorrow 09:00)"; "read this" → "read “Invoice 2027”".
function nameThis(label,name){const at=/ \([^()]*\d{1,2}:\d\d(?: [AP]M)?\)$/.exec(label)?.[0]||'',words=label.slice(0,label.length-at.length).replace(/^about /i,'');return (/^(?:this|that|it)(?: \w+)?$/i.test(words)?name:words.replace(/\b(?:this|that|it)(?: \w+)?$/i,`“${name}”`))+at;}
function cleanAbout(a){return a&&typeof a==='object'&&typeof a.name==='string'&&a.name.length<=120&&(typeof a.url==='string'&&/^https?:\/\/[^\s]{3,2000}$/.test(a.url)||typeof a.link==='string'&&a.link.length<=500)?{name:a.name,...(a.url?{url:a.url}:{link:a.link,...(a.folder===true?{folder:true}:{})})}:null;}
const OPEN_IT=/^(?:(?:ok|okay|yes|yeah|sure),? )?(?:please )?(?:open|show(?: me)?|take me to|go (?:back )?to|bring up) (?:it|that|this|that one|the (?:page|document|file|thing))(?: (?:now|please|again|up))?[.!]*$/i;
module.exports={setMessage,parseMoment,answerWhen,pickEvent,meetingLabel,meetingMessage,soonMessage,cleanMeeting,moved,movedMessage,wantsThis,windowName,pageFor,nameThis,cleanAbout,OPEN_IT,LEAD_MIN};
