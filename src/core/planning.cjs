'use strict';
// Daily briefing and day/week plans from what Talby really knows on this PC: your tasks,
// repeating reminders, running timers and (if you saved a home place) the weather.
// Calendar and email are not connected yet, and the briefing says so instead of guessing.
const {describeDue}=require('./productivity.cjs');

const fold=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim().replace(/[.!?;]+$/,'').replace(/\s+/g,' ');
const pad=n=>String(n).padStart(2,'0');
const isoDay=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;

function parsePlanning(text){
  const s=fold(text);
  if(/^(?:(?:give|read) me )?(?:my |a |the )?(?:daily |morning |today's )?briefing(?: for today)?(?: please)?$|^brief me(?: on (?:my |the )?day| for today)?$|^(?:give me a briefing of today's (?:schedule|tasks).*)$|^what(?:'s| is| does) my day look like$|^what do i have (?:on )?today$|^what should i (?:do|work on|focus on) (?:today|first|now)$|^what(?:'s| is) (?:my )?(?:plan|schedule) for today$|^(?:catch me up|morning update)$|^good morning(?:,? talby)?$|^καλημερα(?:,? ταλμπι)?$|^(?:ενημερωσε με|κανε μου ενημερωση)(?: για (?:τη μερα|σημερα))?$|^(?:πρωινη|ημερησια) ενημερωση$|^τι εχω σημερα$/.test(s))return {type:'briefing'};
  if(/^(?:plan|organi[sz]e|schedule) my (?:day|today)(?: based on .*)?$|^(?:make|create|build|give me) (?:me )?(?:a )?(?:realistic )?plan for (?:my day|today)$|^(?:οργανωσε|σχεδιασε) (?:τη μερα μου|το σημερα)$|^(?:κανε|φτιαξε) μου (?:ενα )?(?:πλανο|προγραμμα) για σημερα$/.test(s))return {type:'plan-ask',span:'day'};
  if(/^(?:plan|organi[sz]e) my (?:week|next week)$|^(?:make|create|build|give me) (?:me )?(?:a )?(?:realistic )?(?:weekly )?plan for (?:the |my )?(?:next |this )?week$|^(?:create|make) (?:a )?(?:realistic )?weekly plan$|^(?:οργανωσε|σχεδιασε) (?:την εβδομαδα μου|την επομενη εβδομαδα)$|^(?:κανε|φτιαξε) μου (?:ενα )?(?:πλανο|προγραμμα) για (?:την )?(?:επομενη )?εβδομαδα$/.test(s))return {type:'plan-ask',span:'week'};
  return null;
}
const open=tasks=>(Array.isArray(tasks)?tasks:[]).filter(t=>t&&!t.done&&typeof t.title==='string');
const timeOf=ms=>{const d=new Date(ms);return `${pad(d.getHours())}:${pad(d.getMinutes())}`;};

// weather: the forecast message, or null. timers: [{label, remainingMs}].
function buildBriefing({now=new Date(),tasks=[],reminders=[],timers=[],weather=null,weatherNote='',calendar=null,greek=false}){
  const today=isoDay(now),end=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1).getTime();
  const list=open(tasks),overdue=list.filter(t=>t.due&&t.due<today),due=list.filter(t=>t.due===today),later=list.filter(t=>!t.due||t.due>today);
  const todays=(Array.isArray(reminders)?reminders:[]).filter(r=>Number.isFinite(r.next)&&r.next<end).sort((a,b)=>a.next-b.next);
  const date=now.toLocaleDateString(greek?'el-GR':'en-GB',{weekday:'long',day:'numeric',month:'long'});
  const L=greek?{tasks:'Εργασίες',over:'εκπρόθεσμες',today:'για σήμερα',none:'καμία για σήμερα',empty:'Η λίστα εργασιών σου είναι άδεια.',rem:'Υπενθυμίσεις σήμερα',timers:'Χρονόμετρα σε λειτουργία',open:'ανοιχτές συνολικά',left:'λεπτά ακόμα',conn:'Το ημερολόγιο και το email δεν έχουν συνδεθεί ακόμα, οπότε δεν περιλαμβάνονται.'}
    :{tasks:'Tasks',over:'overdue',today:'due today',none:'nothing due today',empty:'Your task list is empty.',rem:'Reminders today',timers:'Timers running',open:'open in total',left:'min left',conn:'Calendar and email aren’t connected yet, so they’re not included.'};
  const out=[date.charAt(0).toUpperCase()+date.slice(1)+'.'];
  if(weather)out.push(weather);else if(weatherNote)out.push(weatherNote);
  if(calendar)out.push(calendar);
  if(!list.length)out.push(L.empty);
  else{
    const head=[overdue.length?`${overdue.length} ${L.over}`:'',due.length?`${due.length} ${L.today}`:''].filter(Boolean).join(', ');
    out.push(`${L.tasks}: ${head||L.none} (${list.length} ${L.open}).`);
    [...overdue,...due].slice(0,8).forEach((t,i)=>out.push(`${i+1}. ${t.title}${t.due?` · ${greek?'λήξη':'due'} ${describeDue(t.due,now)}`:''}`));
    if(!overdue.length&&!due.length)later.slice(0,3).forEach((t,i)=>out.push(`${i+1}. ${t.title}${t.due?` · ${greek?'λήξη':'due'} ${describeDue(t.due,now)}`:''}`));
  }
  if(todays.length)out.push(`${L.rem}: `+todays.slice(0,6).map(r=>`${timeOf(r.next)} ${r.text}`).join('; ')+'.');
  const active=(Array.isArray(timers)?timers:[]).filter(t=>Number.isFinite(t.remainingMs)&&t.remainingMs>0);
  if(active.length)out.push(`${L.timers}: `+active.slice(0,4).map(t=>`${t.label} (${Math.ceil(t.remainingMs/60000)} ${L.left})`).join(', ')+'.');
  out.push(calendar?(greek?'Το email δεν έχει συνδεθεί ακόμα.':'Email isn’t connected yet, so it’s not included.'):L.conn);
  return out.join('\n');
}

// Turns "plan my day/week" into an AI request carrying the real task list.
function planPrompt({span,now=new Date(),tasks=[],reminders=[],greek=false}){
  const list=open(tasks).slice(0,60),today=isoDay(now);
  // Each task carries its status in words, so a small on-device model can't mistake next week for today.
  const days=due=>Math.round((new Date(due+'T12:00')-new Date(today+'T12:00'))/86400000);
  const status=t=>!t.due?'no due date':t.due<today?`OVERDUE, was due ${t.due}`:t.due===today?'DUE TODAY':`due ${t.due}, in ${days(t.due)} day${days(t.due)===1?'':'s'}${span==='day'?', not due today':''}`;
  const rank=t=>!t.due?3:t.due<today?0:t.due===today?1:2;
  const lines=[...list].sort((a,b)=>rank(a)-rank(b)||String(a.due||'').localeCompare(String(b.due||''))).map(t=>`- ${t.title} (${status(t)})`).join('\n');
  // Reminder times in the person's own time zone, not UTC.
  const local=ms=>{const d=new Date(ms);return `${isoDay(d)} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;};
  const rem=(Array.isArray(reminders)?reminders:[]).slice(0,20).map(r=>`- ${r.text} (next ${local(r.next)})`).join('\n');
  const when=span==='day'?`today, ${now.toDateString()} (${today})`:`the week starting ${new Date(now.getFullYear(),now.getMonth(),now.getDate()+((8-now.getDay())%7||7)).toDateString()}`;
  // A week plan gets a draft that already places every task on a weekday, so a small on-device model
  // reshapes a schedule instead of deciding there is nothing to plan (seen once on 8 Dec, CAT-A149).
  const draft=span==='week'&&list.length?weekDraft(list,now):'';
  const text=`Make a realistic plan for ${when}${greek?', written in Greek':''}. Use only the tasks and reminders below; do not invent meetings or events. Put overdue and due items first, group small tasks, leave breaks, and keep it short.${span==='week'?' Spread the work across the weekdays.':''}\n\nTasks:\n${lines||'- (none)'}\n\nRepeating reminders:\n${rem||'- (none)'}${draft?`\n\nEvery task above must appear in the plan. Start from this draft and improve it:\n${draft}`:''}`;
  return {type:'ai',fromTasks:true,text,...(draft?{planDraft:{draft,titles:list.map(t=>t.title)}}:{}),note:list.length?(greek?'Το ημερολόγιό σου δεν έχει συνδεθεί, οπότε το πλάνο βασίζεται μόνο στις εργασίες και τις υπενθυμίσεις σου.':'Your calendar isn’t connected, so this plan uses only your tasks and reminders.'):(greek?'Η λίστα εργασιών σου είναι άδεια. Πρόσθεσε εργασίες με «Πρόσθεσε … στις εργασίες μου».':'Your task list is empty. Add tasks with “Add … to my tasks” for a more useful plan.')};
}
// Monday to Friday of the coming week: overdue and undated work fills the earliest, lightest days;
// a task due that week goes on (or before) its due day; later tasks get a start on Friday.
function weekDraft(tasks,now){
  const start=new Date(now.getFullYear(),now.getMonth(),now.getDate()+((8-now.getDay())%7||7));
  const days=Array.from({length:5},(_,i)=>{const d=new Date(start.getFullYear(),start.getMonth(),start.getDate()+i);return {iso:isoDay(d),name:d.toLocaleDateString('en-GB',{weekday:'long'}),items:[]};});
  const lightest=upTo=>days.slice(0,upTo+1).reduce((a,b)=>b.items.length<a.items.length?b:a);
  const sorted=[...tasks].sort((a,b)=>String(a.due||'9').localeCompare(String(b.due||'9')));
  for(const t of sorted){
    if(t.due&&t.due>=days[0].iso&&t.due<=days[4].iso){const i=days.findIndex(d=>d.iso===t.due);lightest(i).items.push(`${t.title} (due ${days[i].name})`);}
    else if(t.due&&t.due>days[4].iso)days[4].items.push(`start ${t.title} (due ${t.due})`);
    else if(t.due&&t.due<days[0].iso)days[0].items.push(`${t.title} (overdue)`);
    else lightest(4).items.push(t.title);
  }
  return days.map(d=>`- ${d.name}: ${d.items.join('; ')||'catch-up and buffer time'}`).join('\n');
}
module.exports={parsePlanning,buildBriefing,planPrompt,weekDraft};
