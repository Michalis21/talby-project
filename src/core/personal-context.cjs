'use strict';
// What Talby can truthfully say about this person from what is already on this PC: their open
// tasks, timers and reminders, and their own past requests. Used for the opening screen, the
// message box hint and the greeting, so that no line is one another app could show unchanged.
// Every line carries `why`, the signal it came from, so the person can always ask how Talby knew.
// Pure: no I/O, no clock of its own. Nothing here leaves the PC.

const HOUR=3600000,DAY=24*HOUR;
const isoDay=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const clip=(text,max)=>{const t=String(text||'').replace(/\s+/g,' ').trim();return t.length>max?t.slice(0,max-1).trimEnd()+'…':t;};
// "Mark send the invoice done": a title's capital reads wrong mid-sentence (but keep "Mark NASA form done").
const lower=t=>/^[A-Z][a-z]/.test(t)?t[0].toLowerCase()+t.slice(1):t;
const plural=(n,word)=>`${n} ${word}${n===1?'':'s'}`;
// A weekday reads naturally within a week either way; further out, a date is clearer than "Monday".
const weekday=(iso,today)=>{const d=new Date(iso+'T12:00'),days=Math.abs(Math.round((d-new Date((today||iso)+'T12:00'))/86400000));return days<=6?d.toLocaleDateString('en-GB',{weekday:'long'}):d.toLocaleDateString('en-GB',{day:'numeric',month:'short'});};

// Replies that mean the request did not work: those phrasings are never offered back.
const FAILED=new Set(['error','clarification','action-needed','recovery','permission']);
// Requests worth offering back: short, a real command, not a one-off question or private text.
const OFFERABLE=/^(?:open|play|pause|start|set|turn|mute|unmute|show|split|snap|lock|find|search|launch|switch|close|minimi[sz]e|maximi[sz]e|take|add|remind|what(?:'s| is) the (?:weather|time|date)|how much (?:disk|battery))\b/i;
const PRIVATE=/\b(?:password|passcode|pin|iban|card number|ssn|social security|bank)\b/i;

function lastActive(chats){
  let at=0;
  for(const chat of Array.isArray(chats)?chats:[])for(const m of Array.isArray(chat?.messages)?chat.messages:[])if(m?.role==='user'&&Number.isFinite(m.time)&&m.time>at)at=m.time;
  return at||null;
}

// The person's own phrasings that worked, most used first (at least twice, in the last 30 days).
function ownPhrases(chats,now){
  const counts=new Map();
  for(const chat of Array.isArray(chats)?chats:[]){
    const list=Array.isArray(chat?.messages)?chat.messages:[];
    list.forEach((m,i)=>{
      if(m?.role!=='user'||typeof m.text!=='string'||!Number.isFinite(m.time)||now-m.time>30*DAY)return;
      const text=m.text.replace(/\s+/g,' ').trim().replace(/[.!]+$/,'');
      if(text.length<4||text.length>48||!OFFERABLE.test(text)||PRIVATE.test(text))return;
      const reply=list.slice(i+1).find(r=>r?.role!=='user');
      if(!reply||FAILED.has(reply.kind)||FAILED.has(reply.contentType)||reply.status==='failed')return;
      const key=text.toLowerCase(),item=counts.get(key)||{say:text[0].toUpperCase()+text.slice(1),count:0,last:0};
      item.count++;item.last=Math.max(item.last,m.time);counts.set(key,item);
    });
  }
  return [...counts.values()].filter(x=>x.count>=2).sort((a,b)=>b.count-a.count||b.last-a.last);
}

function openTasks(tasks,today){
  const list=(Array.isArray(tasks)?tasks:[]).filter(t=>t&&!t.done&&typeof t.title==='string');
  return {
    overdue:list.filter(t=>t.due&&t.due<today).sort((a,b)=>a.due.localeCompare(b.due)),
    today:list.filter(t=>t.due===today),
    soon:list.filter(t=>t.due&&t.due>today).sort((a,b)=>a.due.localeCompare(b.due)),
    all:list
  };
}

function timerName(t){return t.label?clip(t.label,24):`${Math.round((t.seconds||0)/60)||1}-minute`;}

// Requests the person repeats at about the same time of day, on 3+ different days in two weeks.
function routines(chats,now){
  const seen=new Map();
  for(const chat of Array.isArray(chats)?chats:[])for(const m of Array.isArray(chat?.messages)?chat.messages:[]){
    if(m?.role!=='user'||typeof m.text!=='string'||!Number.isFinite(m.time)||now-m.time>14*DAY)continue;
    const text=m.text.replace(/\s+/g,' ').trim().replace(/[.!]+$/,'');if(!OFFERABLE.test(text)||PRIVATE.test(text)||text.length>48)continue;
    const d=new Date(m.time),key=text.toLowerCase()+'@'+d.getHours(),item=seen.get(key)||{text:text[0].toUpperCase()+text.slice(1),hour:d.getHours(),days:new Set()};
    item.days.add(isoDay(d));seen.set(key,item);
  }
  return [...seen.entries()].filter(([,x])=>x.days.size>=3).sort((a,b)=>b[1].days.size-a[1].days.size).slice(0,3).map(([key,x])=>{
    const h=x.hour%12||12,ampm=x.hour<12?'AM':'PM';
    return {key:'routine:'+key,kind:'routine',line:`You often say “${x.text}” around ${h} ${ampm}.`,why:`Seen on ${x.days.size} different days in the last 2 weeks.`,say:x.text,hour:x.hour};
  });
}
// Someone who keeps asking for shorter answers gets them without having to find a setting.
const SHORTER=/^(?:shorter|(?:make it |be |keep it |much )?(?:shorter|brief|briefer)(?: please)?|too long|tl;? ?dr|less detail|fewer words|just the answer)[.!]*$/i;
function prefersShort(chats,now){
  let n=0;for(const chat of Array.isArray(chats)?chats:[])for(const m of Array.isArray(chat?.messages)?chat.messages:[])if(m?.role==='user'&&Number.isFinite(m.time)&&now-m.time<=30*DAY&&SHORTER.test(String(m.text||'').trim()))n++;
  return n>=2?{key:'short',kind:'short',line:'You like short answers, so Talby keeps them brief.',why:`You asked for shorter answers ${n} times in the last 30 days.`}:null;
}

// First-run examples from apps actually installed on this PC (Windows Start menu names), never a stock list.
const STARTER_APPS=[['spotify','Spotify'],['google chrome','Chrome'],['microsoft teams','Teams'],['teams','Teams'],['visual studio code','VS Code'],['word','Word'],['excel','Excel'],['powerpoint','PowerPoint'],['outlook','Outlook'],['discord','Discord'],['slack','Slack'],['zoom','Zoom'],['whatsapp','WhatsApp'],['steam','Steam'],['figma','Figma'],['photoshop','Photoshop'],['obs studio','OBS Studio']];
function installedStarters(apps){
  const names=new Set((Array.isArray(apps)?apps:[]).map(a=>String(a||'').toLowerCase().replace(/^(?:microsoft|adobe) /,'').replace(/ \(.*\)$/,'').replace(/ \d{4}$/,'').trim()).filter(Boolean));
  const found=[];for(const [start,label] of STARTER_APPS)if((names.has(start)||names.has(start.replace(/^(?:microsoft|google) /,'')))&&!found.includes(label))found.push(label);
  if(!found.length)return [];
  const out=[{key:'starter:open '+found[0].toLowerCase(),say:`Open ${found[0]}`,result:'Windows opens it.',why:`${found[0]} is installed on this PC (Windows Start menu).`},
    {key:'starter:timer',say:'Set a timer for 25 minutes',result:'A countdown starts right away.',why:'Works on every PC, offline.'}];
  if(found[1])out.push({key:'starter:open '+found[1].toLowerCase(),say:`Open ${found[1]}`,result:'Windows opens it.',why:`${found[1]} is installed on this PC (Windows Start menu).`});
  return out;
}
function clockOf(ms){const d=new Date(ms);return `${d.getHours()}:${String(d.getMinutes()).padStart(2,'0')}`;}
function personalContext({now=Date.now(),tasks=[],reminders=[],timers=[],chats=[],name='',shortcut='',native=true,forgotten=[],apps=[],tolby=[]}={}){
  const forget=new Set(Array.isArray(forgotten)?forgotten:[]);
  const date=new Date(now),today=isoDay(date),hour=date.getHours();
  const t=openTasks(tasks,today),phrases=ownPhrases(chats,now).filter(p=>!forget.has('say:'+p.say.toLowerCase()));
  const paused=(Array.isArray(timers)?timers:[]).find(x=>x&&x.paused&&!x.fired);
  // The next thing within 10 minutes (innovation 19): the tray turtle warms and its tooltip names it.
  const soonList=[...(Array.isArray(reminders)?reminders:[]).filter(r=>Number.isFinite(r?.next)).map(r=>({label:clip(r.text,40),at:r.next})),...(Array.isArray(timers)?timers:[]).filter(t=>t&&t.reminder&&!t.fired&&!t.paused&&Number.isFinite(t.due)).map(t=>({label:clip(t.label||'Reminder',40),at:t.due}))].filter(x=>x.at>now&&x.at-now<=10*60000).sort((a,b)=>a.at-b.at);
  const soon=soonList[0]?{label:soonList[0].label,at:soonList[0].at,line:`${soonList[0].label} at ${clockOf(soonList[0].at)}`}:null;
  const nextReminder=(Array.isArray(reminders)?reminders:[]).filter(r=>Number.isFinite(r?.next)&&r.next>now&&r.next-now<=3*HOUR).sort((a,b)=>a.next-b.next)[0];
  const facts=[];
  if(paused)facts.push({kind:'timer',line:`Your ${timerName(paused)} timer is paused.`,hint:'Resume the timer?',why:'A timer you paused is still waiting.'});
  if(t.overdue.length)facts.push({kind:'overdue',line:t.overdue.length===1?`“${clip(t.overdue[0].title,40)}” was due ${weekday(t.overdue[0].due,today)}.`:`${plural(t.overdue.length,'task')} are past their due date.`,hint:`“Mark ${lower(clip(t.overdue[0].title,30))} done”`,why:'From your task list on this PC.'});
  if(t.today.length)facts.push({kind:'today',line:t.today.length===1?`“${clip(t.today[0].title,40)}” is due today.`:`${plural(t.today.length,'task')} are due today.`,hint:`“Mark ${lower(clip(t.today[0].title,30))} done”`,why:'From your task list on this PC.'});
  if(nextReminder){const mins=Math.max(1,Math.round((nextReminder.next-now)/60000));facts.push({kind:'reminder',line:`“${clip(nextReminder.text,36)}” comes up in ${mins<60?plural(mins,'minute'):plural(Math.round(mins/60),'hour')}.`,hint:'“Show my reminders”',why:'From your reminders on this PC.'});}
  // Tolby at the suggest level or above (V3): one thing it noticed that the facts above don't already cover.
  {const n=(Array.isArray(tolby)?tolby:[]).find(f=>f&&typeof f.text==='string'&&!/^(?:overdue|duplicate|stale)/.test(f.id||'')&&!forget.has('tolby:'+f.id));
    if(n)facts.push({kind:'tolby',line:n.text,hint:n.say?`“${clip(n.say,40)}”`:'“What did I miss?”',why:'Tolby noticed this from '+String(n.why||'this PC.').replace(/^Your /,'your ').replace(/^(?:Free|File)/,m=>m.toLowerCase())});}
  if(!facts.length&&t.soon.length)facts.push({kind:'soon',line:`Next up: “${clip(t.soon[0].title,40)}”, due ${weekday(t.soon[0].due,today)}.`,hint:'“What’s on my list?”',why:'From your task list on this PC.'});

  // Message box hint: a real next step, else one of the person's own requests, else how to talk.
  const talk=shortcut&&native?`press ${shortcut} and talk`:native?'use the microphone':'';
  const composerHint=facts[0]?.hint?`${facts[0].hint}${facts[0].hint.startsWith('“')?' or ask anything':''}`
    :phrases[0]?`“${clip(phrases[0].say,30)}” or ask anything`
    :talk?`Ask Talby, or ${talk}`:'Ask Talby';

  // Greeting: only after time away, and with something true to say. Otherwise nothing.
  const last=lastActive(chats),away=last?now-last:null,who=clip(name,24);
  let greeting='';
  if(!last)greeting=who?`Hi ${who}.`:'';
  else if(away>=8*HOUR){
    const named=who?`, ${who}`:'';
    if(away>=2*DAY)greeting=`Welcome back${named}. It’s been ${plural(Math.floor(away/DAY),'day')}.`;
    else if(hour>=5&&hour<12&&new Date(last).getDate()!==date.getDate())greeting=`Good morning${named}.`;
    else greeting=`Welcome back${named}.`;
  }

  // "Try saying": the person's own requests once they have some; until then none (the defaults stay).
  const says=phrases.slice(0,3).map(p=>({key:'say:'+p.say.toLowerCase(),say:p.say,result:`You’ve asked this ${p.count} times.`,why:`Your own request, used ${p.count} times in the last 30 days.`}));

  // Today's real numbers, for the status line instead of a slogan.
  const times=[];
  for(const chat of Array.isArray(chats)?chats:[])for(const m of Array.isArray(chat?.messages)?chat.messages:[])if(m?.role==='assistant'&&Number.isFinite(m.doneMs)&&Number.isFinite(m.time)&&isoDay(new Date(m.time))===today)times.push(m.doneMs);
  times.sort((a,b)=>a-b);
  const todayStats=times.length?{done:times.length,typicalMs:times[Math.floor((times.length-1)/2)]}:null;

  // What Talby has noticed, for "What I know" and "How did you know?": each with its reason and a key to forget it.
  const noticed=[...routines(chats,now),prefersShort(chats,now)].filter(Boolean).filter(n=>!forget.has(n.key));
  // The first visit of a new day gets up to three facts (the morning page); later visits get one.
  const morning=Boolean(last)&&isoDay(new Date(last))!==today&&hour>=5&&hour<12;

  return {today:todayStats,composerHint,greeting,opening:facts[0]?.line||'',facts:facts.slice(0,3),says,starters:says.length>=2?[]:installedStarters(apps),soon,noticed,morning,short:noticed.some(n=>n.kind==='short'),late:hour>=23||hour<5};
}

// The answer to "How did you know?": every personal thing Talby is showing, with where it came from.
function explain(context){
  const c=context||{},lines=[];
  for(const f of c.facts||[])lines.push(`${f.line} ${f.why}`);
  for(const s of (c.starters||[]).filter(x=>x.key!=='starter:timer'))lines.push(`“${s.say}” is suggested: ${s.why}`);
  for(const s of c.says||[])lines.push(`“${s.say}” is on your opening screen because ${s.why.charAt(0).toLowerCase()+s.why.slice(1)}`);
  for(const n of c.noticed||[])lines.push(`${n.line} ${n.why}`);
  if(!lines.length)return 'Right now I’m not using anything personal: no tasks, timers or habits of yours are shown. What I notice stays on this PC.';
  return 'Here’s what I used, all from this PC:\n'+lines.map(l=>'• '+l).join('\n')+'\nTo drop any of it, open What I know and choose Forget.';
}
// "I'm done for today": what got done, what carries over, what is still running, and tomorrow's first
// thing, from this PC's own lists (innovation 10, close the day).
function closeDay({now=Date.now(),tasks=[],timers=[],reminders=[]}={}){
  const date=new Date(now),today=isoDay(date),tomorrow=isoDay(new Date(date.getFullYear(),date.getMonth(),date.getDate()+1));
  const list=Array.isArray(tasks)?tasks:[];
  const done=list.filter(t=>t?.done&&Number.isFinite(t.completedAt)&&isoDay(new Date(t.completedAt))===today);
  const carry=list.filter(t=>t&&!t.done&&t.due&&t.due<=today);
  const next=list.filter(t=>t&&!t.done&&t.due===tomorrow);
  const running=(Array.isArray(timers)?timers:[]).filter(t=>t&&!t.fired);
  const morning=(Array.isArray(reminders)?reminders:[]).filter(r=>Number.isFinite(r?.next)&&isoDay(new Date(r.next))===tomorrow).sort((a,b)=>a.next-b.next)[0];
  const out=[done.length?`Done today: ${done.slice(0,4).map(t=>`“${clip(t.title,40)}”`).join(', ')}${done.length>4?` and ${done.length-4} more`:''}.`:'Nothing was ticked off today, and that’s fine.'];
  if(carry.length)out.push(`Carrying over: ${carry.slice(0,3).map(t=>`“${clip(t.title,40)}”`).join(', ')}${carry.length>3?` and ${carry.length-3} more`:''}. Say “Move them to tomorrow” if you like.`);
  if(running.length)out.push(`Still running: ${plural(running.length,'timer')}. Say “Cancel all timers” to stop ${running.length===1?'it':'them'}.`);
  if(next.length||morning)out.push(`Tomorrow starts with ${next.length?`“${clip(next[0].title,40)}”`:''}${next.length&&morning?' and ':''}${morning?`“${clip(morning.text,40)}” at ${new Date(morning.next).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})}`:''}.`);
  out.push('Good night.');
  return out.join('\n');
}
module.exports={installedStarters,closeDay,explain,personalContext,ownPhrases,lastActive,routines,prefersShort};
