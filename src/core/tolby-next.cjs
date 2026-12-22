'use strict';
// “Tolby, what’s next?”: the one thing that comes next, from your own calendar link, reminders, timers and tasks. Instant and on this PC;
// it replaces a trip to the cloud for the most common question of the day. One line, plus the single tap that fits it.
const clock=ms=>{const d=new Date(ms);return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');};
const clip=(s,n)=>String(s||'').replace(/\s+/g,' ').trim().slice(0,n);
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
function parseNext(text){
  const s=String(text||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[’']/g,'').replace(/[^a-z ]+/g,' ').replace(/\s+/g,' ').trim();
  const t=s.replace(/^(?:hey )?(?:tolby|talby) /,'');
  return t!==s&&/^(?:whats next|what is next|whats coming up|what is coming up|whats up next|what comes next|what next)$/.test(t)?{type:'help',topic:'tolby-next'}:null;
}
// Returns {text, say?} for the earliest upcoming thing within 24 h; tasks due today count when nothing timed is left.
function nextUp({now=new Date(),events=[],reminders=[],timers=[],tasks=[],name='Tolby'}={}){
  const t=now.getTime(),horizon=t+24*3600000,items=[];
  for(const e of Array.isArray(events)?events:[])if(e&&!e.allDay&&Number.isFinite(e.start)&&e.start>t-5*60000&&e.start<=horizon&&typeof e.title==='string')items.push({at:e.start,kind:'meeting',free:e.free===true,label:clip(e.title,50)});
  for(const r of Array.isArray(reminders)?reminders:[])if(r&&Number.isFinite(r.next)&&r.next>t&&r.next<=horizon)items.push({at:r.next,kind:'reminder',label:clip(r.text,50)});
  for(const m of Array.isArray(timers)?timers:[])if(m&&!m.fired&&Number.isFinite(m.due)&&m.due>t&&m.due<=horizon)items.push({at:m.due,kind:'timer',label:clip(m.label||'Timer',40)});
  items.sort((a,b)=>a.at-b.at);
  // Time marked free (focus time, a hold) is only “next” when nothing real is coming.
  const first=items.find(x=>!x.free)||items[0],mins=first?Math.max(1,Math.round((first.at-t)/60000)):0;
  const when=first?(mins<60?`in ${mins} min`:`${iso(new Date(first.at))===iso(now)?'':'tomorrow '}at ${clock(first.at)}`):'';
  const open=(Array.isArray(tasks)?tasks:[]).filter(x=>x&&!x.done&&typeof x.title==='string'&&x.due&&x.due<=iso(now));
  if(first){
    const lead=first.kind==='meeting'?`Next: “${first.label}” ${when}.`:first.kind==='reminder'?`Next: reminder “${first.label}” ${when}.`:`Next: ${first.label.toLowerCase().startsWith('timer')?'your timer':'timer “'+first.label+'”'} ${when}.`;
    return {text:lead+(open.length?` ${iso(new Date(first.at))===iso(now)?'After that':'Before that'}, ${open.length} task${open.length===1?'':'s'} due today${open.some(x=>x.due<iso(now))?' or overdue':''}.`:''),say:open.length?'What should I do next?':undefined};
  }
  if(open.length)return {text:`Nothing timed is coming up. ${open.length} task${open.length===1?' is':'s are'} due today or overdue, starting with “${clip(open[0].title,50)}”.`,say:'What should I do next?'};
  return {text:`Nothing is coming up in the next 24 hours. ${name} has nothing waiting for you.`};
}
module.exports={parseNext,nextUp};
