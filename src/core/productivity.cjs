'use strict';
const {clockTime,clockOf:readClock}=require('./clock.cjs');
// Personal productivity kept on this computer: a task list with deadlines,
// reminders that repeat (every day, every Sunday…), and reusable text snippets.
// Everything is plain local data in Talby's profile; nothing is sent anywhere.
const crypto=require('node:crypto');

const fold=v=>String(v).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
const LIMITS=Object.freeze({tasks:500,reminders:50,snippets:100,title:200,snippet:4000});
const WEEKDAYS={sunday:0,monday:1,tuesday:2,wednesday:3,thursday:4,friday:5,saturday:6,κυριακη:0,δευτερα:1,τριτη:2,τεταρτη:3,πεμπτη:4,παρασκευη:5,σαββατο:6};
const WEEKDAY_GENITIVE={κυριακης:0,δευτερας:1,τριτης:2,τεταρτης:3,πεμπτης:4,παρασκευης:5,σαββατου:6,κυριακες:0,δευτερες:1,τριτες:2,τεταρτες:3,πεμπτες:4,παρασκευες:5,σαββατα:6};
const MONTHS={january:0,february:1,march:2,april:3,may:4,june:5,july:6,august:7,september:8,october:9,november:10,december:11,jan:0,feb:1,mar:2,apr:3,jun:5,jul:6,aug:7,sep:8,sept:8,oct:9,nov:10,dec:11,
  ιανουαριου:0,φεβρουαριου:1,μαρτιου:2,απριλιου:3,μαιου:4,ιουνιου:5,ιουλιου:6,αυγουστου:7,σεπτεμβριου:8,οκτωβριου:9,νοεμβριου:10,δεκεμβριου:11};
const NUM={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,a:1,an:1,ενα:1,μια:1,δυο:2,τρεις:3,τρια:3,τεσσερις:4,πεντε:5};
const pad=n=>String(n).padStart(2,'0');
const isoDay=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const dayStart=d=>new Date(d.getFullYear(),d.getMonth(),d.getDate());
const addDays=(d,n)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()+n);

// Turns "next Wednesday", "tomorrow", "December 5", "5/12", "την Παρασκευή" into YYYY-MM-DD.
function dueDate(text,now=new Date()){
  const s=fold(text).replace(/[.!?;]+$/,'').replace(/^(?:by|on|for|until|due|this|την|τη|το|μεχρι (?:την |τη |το )?|ως (?:την |τη )?|για (?:την |τη |το )?)\s*/,'').replace(/^(?:the|this|την|τη)\s+/,'').trim();
  const today=dayStart(now);let m;
  if(/^(?:today|tonight|end of (?:the )?day|σημερα|αποψε)$/.test(s))return isoDay(today);
  if(/^(?:tomorrow|αυριο)$/.test(s))return isoDay(addDays(today,1));
  if(/^(?:the day after tomorrow|μεθαυριο)$/.test(s))return isoDay(addDays(today,2));
  if(/^(?:end of (?:the )?week|this weekend|weekend|τελος (?:της )?εβδομαδας|σαββατοκυριακο)$/.test(s))return isoDay(addDays(today,((5-today.getDay())+7)%7||7));
  if((m=s.match(/^(?:in )?(\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|a|an) (days?|weeks?)(?: from now)?$|^(?:σε |μεσα σε )?(\d{1,3}|μια|μια|δυο|τρεις|τεσσερις|πεντε) (μερες|ημερες|εβδομαδες|εβδομαδα|μερα)$/))){
    const n=Number(m[1]||m[3])||NUM[m[1]||m[3]];const unit=m[2]||m[4];return isoDay(addDays(today,n*(/week|εβδομαδ/.test(unit)?7:1)));
  }
  if((m=s.match(/^(next |this |coming |επομενη |την επομενη |αυτη την )?([a-zα-ω]+)$/))&&Object.hasOwn(WEEKDAYS,m[2])){
    let diff=(WEEKDAYS[m[2]]-today.getDay()+7)%7;if(diff===0)diff=7;
    return isoDay(addDays(today,diff));
  }
  const year=y=>y?Number(y)<100?2000+Number(y):Number(y):null;
  const build=(d,mo,y)=>{let date=new Date(y??today.getFullYear(),mo,d);if(date.getMonth()!==mo||date.getDate()!==d)return null;if(y==null&&date<today)date=new Date(today.getFullYear()+1,mo,d);return isoDay(date);};
  if((m=s.match(/^([a-zα-ω]+) (\d{1,2})(?:st|nd|rd|th)?(?:,? (\d{4}))?$/))&&Object.hasOwn(MONTHS,m[1]))return build(Number(m[2]),MONTHS[m[1]],year(m[3]));
  if((m=s.match(/^(\d{1,2})(?:st|nd|rd|th)?(?: of)? ([a-zα-ω]+)(?:,? (\d{4}))?$/))&&Object.hasOwn(MONTHS,m[2]))return build(Number(m[1]),MONTHS[m[2]],year(m[3]));
  // Day/month, the order used in Greece and the UK.
  if((m=s.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/)))return build(Number(m[1]),Number(m[2])-1,year(m[3]));
  if((m=s.match(/^(\d{4})-(\d{2})-(\d{2})$/)))return build(Number(m[3]),Number(m[2])-1,Number(m[1]));
  return null;
}
function describeDue(due,now=new Date()){
  if(!due)return '';const [y,mo,d]=due.split('-').map(Number);const date=new Date(y,mo-1,d),diff=Math.round((date-dayStart(now))/86400000);
  if(diff===0)return 'today';if(diff===1)return 'tomorrow';if(diff===-1)return 'yesterday';
  const label=date.toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'});
  return diff<0?`${label}, ${-diff} days ago`:diff<7?label:label;
}

// ---- Parsing ----------------------------------------------------------------
function splitDue(text,now){
  // "finish the report by Friday" -> title + due date.
  const m=text.match(/^(.+?)\s+(?:by|due|before|until|on|for|μεχρι|εως|ως|για)\s+(.+)$/iu);
  if(m){const due=dueDate(m[2],now);if(due)return {title:m[1].trim(),due};}
  const t=text.match(/^(.+?)\s+(today|tomorrow|σημερα|σήμερα|αυριο|αύριο)$/iu);if(t)return {title:t[1].trim(),due:dueDate(t[2],now)};
  // "email Sara next Monday", "renew in 3 days": a trailing date phrase without a connector word.
  const w=text.match(/^(.+?)\s+((?:next|this|coming)\s+\S+|in\s+\S+\s+(?:days?|weeks?)|in\s+a\s+week|this\s+weekend)$/iu);if(w){const due=dueDate(w[2],now);if(due)return {title:w[1].trim(),due};}
  return {title:text.trim()};
}
const cleanTitle=v=>v.replace(/^["“']|["”']$/g,'').replace(/[.!;]+$/,'').trim().slice(0,LIMITS.title);
function parseTaskCommand(clean,now=new Date()){
  if(typeof clean!=='string')return null;
  const t=clean.trim().replace(/[.!;?]+$/,''),s=fold(t);let m;
  // Add: "add finish the Talby design to my tasks", "add a task: call Anna", "new task call Anna tomorrow".
  // A shopping list lives in the task list as "Buy eggs", so it reads well next to other tasks.
  if((m=t.match(/^(?:add|put)\s+(.{1,120}?)\s+(?:to|on|in)\s+(?:my\s+|the\s+)?(?:shopping|grocery|groceries)(?: list)?$/i))){const item=cleanTitle(m[1]);if(item)return {type:'task',op:'add',title:(/^(?:buy|get|pick up)\s/i.test(item)?item:'Buy '+item).slice(0,LIMITS.title)};}
  if((m=t.match(/^(?:πρ[οό]σθεσε|β[αά]λε)\s+(.{1,120}?)\s+στη λ[ιί]στα (?:για ψ[ωώ]νια|(?:των )?αγορ[ωώ]ν|του σο[υύ]περ ?μ[αά]ρκετ)$/i))){const item=cleanTitle(m[1]);if(item)return {type:'task',op:'add',title:('Ψώνια: '+item).slice(0,LIMITS.title)};}
  if((m=t.match(/^(?:add|put)\s+(.{1,200}?)\s+(?:to|on|in)\s+(?:my\s+|the\s+)?(?:tasks?|task list|to[- ]?do(?: list)?|to[- ]?dos|list)$/i))||(m=t.match(/^(?:add|create|make|new)(?: a)?(?: new)? (?:task|to-?do)(?: to)?[:,]?\s+(.{1,200})$/i))||
     (m=t.match(/^(?:πρ[οό]σθεσε|β[αά]λε)\s+(?:στις εργασ[ιί]ες μου|στη λ[ιί]στα μου|στις δουλει[εέ]ς μου)\s+(?:να\s+)?(.{1,200})$/i))||(m=t.match(/^(?:πρ[οό]σθεσε|β[αά]λε)\s+(.{1,200}?)\s+(?:στις εργασ[ιί]ες μου|στη λ[ιί]στα(?: μου)?|στις δουλει[εέ]ς μου)$/i))||(m=t.match(/^(?:ν[εέ]α εργασ[ιί]α)[:,]?\s+(.{1,200})$/i))){
    const {title,due}=splitDue(cleanTitle(m[1]),now);if(!title)return null;
    return {type:'task',op:'add',title,...(due?{due}:{})};
  }
  // Deadline: "set the deadline for next Wednesday", "set the deadline for the report to Friday", "the report is due Friday".
  if((m=s.match(/^(?:set|change|move|make)(?: the| its| a)? (?:deadline|due date)(?: of| for)? (.+?) (?:to|for|as) (.+)$/))){const due=dueDate(m[2],now);if(due)return {type:'task',op:'due',ref:refOf(m[1],t),due};}
  if((m=s.match(/^(?:set|change|move|make)(?: the| its| a)? (?:deadline|due date)(?: (?:for|to|on|as))? (.+)$/))){const due=dueDate(m[1],now);if(due)return {type:'task',op:'due',ref:'last',due};return {type:'clarify',message:'When is it due? Say a day, for example “next Wednesday” or “December 5”.',clarification:{kind:'command'}};}
  if((m=s.match(/^(?:βαλε|ορισε|αλλαξε) (?:(?:την )?προθεσμια|(?:την )?ημερομηνια λη[ξψ]ης) (?:για |σε |την |στις )?(.+)$/))){const due=dueDate(m[1],now);if(due)return {type:'task',op:'due',ref:'last',due};}
  // Done: "mark that task as finished", "I finished the report", "mark call Anna as done".
  if((m=s.match(/^(?:mark|set|check off|tick off|complete|finish)(?: the)? (.+?)(?: as)? (?:done|finished|complete|completed)$/))||(m=s.match(/^(?:check off|tick off|complete) (.+)$/))||(m=s.match(/^i(?:'ve| have)? (?:finished|completed|done) (?:the task )?(.+)$/))){
    return {type:'task',op:'done',ref:refOf(m[1],t)};
  }
  if((m=s.match(/^(?:σημειωσε|σημαδεψε)(?: (?:την|τη|το))? (.+?) (?:ως|σαν) (?:ολοκληρωμεν[ηο]|τελειωμεν[ηο]|εγινε)$/))||(m=s.match(/^(?:ολοκληρωσα|τελειωσα|εκανα) (?:την εργασια )?(.+)$/)))return {type:'task',op:'done',ref:refOf(m[1],t)};
  if(/^(?:finish|complete)(?: the| my)? (?:last|that|this) (?:task|to-?do)$/.test(s))return {type:'task',op:'done',ref:'last'};
  if(/^how many (?:tasks|to-?dos|things) (?:do i have|are (?:there|left|open))(?: left| to do)?(?: on my list)?$/.test(s))return {type:'task',op:'list',filter:'open'};
  if(/^what(?:'s| is) due(?: today)?$|^what do i have due(?: today)?$/.test(s))return {type:'task',op:'list',filter:'today'};
  // Lists.
  if(/^(?:show|list|what are|what's)(?: me)?(?: all| everything)? (?:(?:my|the) )?(?:overdue|late)(?: tasks| things| items)?$|^(?:show|list)(?: me)? everything (?:that's |that is )?overdue$|^what(?:'s| is) overdue$|^(?:δειξε|ποιες ειναι)(?: μου)? (?:τις )?(?:εκπροθεσμες|καθυστερημενες) (?:εργασιες)?$/.test(s))return {type:'task',op:'list',filter:'overdue'};
  if(/^(?:show|list|read|what(?:'s| is) on|open|check)(?: me)?(?: my| the)? (?:shopping|grocery|groceries)(?: list)?$|^what(?:'s| is| do i have) (?:on|in) (?:my|the) (?:shopping|grocery) list$|^what do i need to buy$/.test(s))return {type:'task',op:'list',filter:'shopping'};
  // "Move them to tomorrow" (after closing the day): everything open and due today or earlier moves to tomorrow.
  if(/^(?:move|push|carry|shift) (?:them|those|it all|everything|(?:all )?(?:my |the )?(?:open |unfinished |remaining |overdue )?(?:tasks|to-?dos|things)(?: (?:due|for) today| left)?) (?:over )?(?:to|until|till) tomorrow$|^carry (?:them|everything|it) over$/.test(s))return {type:'task',op:'carry'};
  if(/^(?:show|list|read|what are|what's on|open)(?: me)?(?: all)? (?:my |the )?(?:tasks|task list|to[- ]?dos?(?: list)?)(?: for today)?$|^(?:what do i (?:have|need) to do(?: today)?)$|^what(?:'s| is) (?:on )?my (?:list|to[- ]?do list|plate)(?: today)?$|^what(?:'s| is) left (?:on my list|to do)(?: today)?$|^(?:δειξε|διαβασε|ποιες ειναι)(?: μου)? (?:τις )?(?:εργασιες|δουλειες) μου$|^τι (?:εχω|πρεπει) να κανω(?: σημερα)?$/.test(s))return {type:'task',op:'list',filter:/today|σημερα/.test(s)?'today':'open'};
  if((m=s.match(/^(?:which|what)(?: (\d|one|two|three|four|five))? (?:tasks?|things?) should i (?:do|work on|start with|focus on)(?: first| next| today)?$|^what should i (?:do|work on) (?:first|next)$|^(?:prioriti[sz]e|rank) (?:my )?tasks$|^(?:ποιες|ποια)(?: (\d|δυο|τρεις|τρια))? (?:εργασιες|δουλειες) (?:να κανω|πρεπει να κανω) πρωτα$/))){
    const n=Number(m[1]||m[2])||NUM[m[1]||m[2]]||3;return {type:'task',op:'prioritize',count:Math.min(10,n)};
  }
  return null;
}
// "that task", "it" -> the last task touched; anything else names a task.
function refOf(foldedText,original){
  const r=foldedText.replace(/^(?:the|my|την|τη|το)\s+/,'').trim();
  if(/^(?:that|this|it|that one|the last one|last task|that task|this task|the task|αυτη|αυτο|αυτην|αυτη την εργασια|εργασια|την τελευταια)$/.test(r))return 'last';
  // Keep the person's spelling where we can find it.
  const i=fold(original).indexOf(r);return i>=0?original.slice(i,i+r.length).trim():r;
}

// Recurring reminders: "remind me every Sunday to review my week", "every day at 9 remind me to stretch".
function parseClock(text){
  const s=fold(text).trim();let m;
  if(/^(?:noon|midday|μεσημερι)$/.test(s))return '12:00';
  if((m=s.match(/^(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|π\.?μ\.?|μ\.?μ\.?|in the morning|in the evening|at night|το πρωι|το βραδυ)?$/))){
    let h=Number(m[1]),min=Number(m[2]||0);const ap=m[3]||'';
    if(/pm|μ\.?μ|evening|night|βραδυ/.test(ap)&&h<12)h+=12;if(/am|π\.?μ|morning|πρωι/.test(ap)&&h===12)h=0;
    if(h>23||min>59)return null;return `${pad(h)}:${pad(min)}`;
  }
  return null;
}
// "Every evening at 8" is 20:00, and "every night at 11" is 23:00: nobody means the morning.
function evening(clock,when,said=''){
  const h=+clock.slice(0,2);if(!/evening|night/.test(when)||/am|morning/.test(said))return clock;
  if(h===12)return '00'+clock.slice(2);return h<12&&h>0&&!(/night/.test(when)&&h<=5)?pad(h+12)+clock.slice(2):clock;
}
function parseRecurring(clean){
  if(typeof clean!=='string')return null;
  const t=clean.trim().replace(/[.!;?]+$/,''),s=fold(t);let m;
  const en=s.match(/^remind me (every (?:day|weekday|morning|evening|night|week|(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)s?)|on (?:sundays|mondays|tuesdays|wednesdays|thursdays|fridays|saturdays)|daily|weekly)(?: at ([^ ]+(?: ?[ap]m)?))? (?:to |about |that )(.+)$/)||s.match(/^(every (?:day|weekday|morning|evening|night|week|(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)))(?: at ([^ ]+(?: ?[ap]m)?))?,? remind me (?:to |about )(.+)$/)||
    (m=s.match(/^remind me (?:to |about )(.+?) (every (?:day|weekday|morning|evening|night|week|(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)s?)|daily|weekly|on (?:sundays|mondays|tuesdays|wednesdays|thursdays|fridays|saturdays))(?: at ([^ ]+(?: ?[ap]m)?))?$/))&&[null,m[2],m[3],m[1]];
  const el=s.match(/^(?:υπενθυμισε μου|θυμισε μου) (καθε (?:μερα|πρωι|βραδυ|εβδομαδα|(?:κυριακη|δευτερα|τριτη|τεταρτη|πεμπτη|παρασκευη|σαββατο))|καθημερινα)(?: (?:στις|τις) ([0-9:.]+))? (?:να |για )(.+)$/)||
    ((m=s.match(/^(?:υπενθυμισε μου|θυμισε μου) (?:να |για )(.+?) (καθε (?:μερα|πρωι|βραδυ|εβδομαδα|(?:κυριακη|δευτερα|τριτη|τεταρτη|πεμπτη|παρασκευη|σαββατο))|καθημερινα)(?: (?:στις|τις) ([0-9:.]+))?$/))&&[null,m[2],m[3],m[1]]);
  // "remind me every hour to drink water", "remind me to stretch every 2 hours", "θύμισέ μου κάθε ώρα να πιω νερό".
  const N={a:1,an:1,one:1,two:2,three:3,four:4,five:5,six:6,ενα:1,μια:1,δυο:2,τρεις:3,τεσσερις:4,πεντε:5,εξι:6};
  // “Take a break reminder every hour”: the same repeating reminder, said as its name.
  const named=s.match(/^(?:(?:set(?: up)?|give me|add|create|i need)(?: me)? )?(?:a |an )?(break|stretch|water|posture)(?: break)? reminder every (.+)$|^take a (break) reminder every (.+)$/);
  if(named){const what=named[1]||named[3];return parseRecurring(`Remind me every ${named[2]||named[4]} to ${{break:'take a break',stretch:'stretch',water:'drink water',posture:'check my posture'}[what]}`)||{type:'clarify',message:'Repeating reminders ring every hour or more, between 08:00 and 22:00, so they never nag. Say the same with “every hour”.',clarification:{kind:'command'}};}
  const hourly=s.match(/^remind me every (?:(\d{1,2}|an?|one|two|three|four|five|six) )?hours? (?:to |about )(.+)$/)||(m=s.match(/^remind me (?:to |about )(.+?) every (?:(\d{1,2}|an?|one|two|three|four|five|six) )?hours?$/))&&[m[0],m[2],m[1]]||
    s.match(/^(?:υπενθυμισε|θυμισε) μου καθε (?:(\d{1,2}|δυο|τρεις|τεσσερις|πεντε|εξι) )?ωρ(?:α|ες) (?:να |για )(.+)$/)||(m=s.match(/^(?:υπενθυμισε|θυμισε) μου (?:να |για )(.+?) καθε (?:(\d{1,2}|δυο|τρεις|τεσσερις|πεντε|εξι) )?ωρ(?:α|ες)$/))&&[m[0],m[2],m[1]];
  if(hourly){
    const every=hourly[1]===undefined?1:/^\d+$/.test(hourly[1])?Number(hourly[1]):N[hourly[1]];
    if(!Number.isInteger(every)||every<1||every>12)return {type:'clarify',message:'Hourly reminders can repeat every 1 to 12 hours.',clarification:{kind:'command'}};
    const now=new Date(),time=`${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const start=fold(t).lastIndexOf(hourly[2]);const text=(start>=0?t.slice(start,start+hourly[2].length):hourly[2]).trim();
    return {type:'recurring',op:'add',text:text.slice(0,LIMITS.title),rule:{freq:'hourly',every,time}};
  }
  const hit=en||el;if(!hit)return null;
  const when=hit[1],clock=hit[2]?parseClock(hit[2]):null;
  if(hit[2]&&!clock)return {type:'clarify',message:'What time should the reminder go off? For example “at 9 am”.',clarification:{kind:'command'}};
  const day=Object.entries({...WEEKDAYS}).find(([k])=>when.includes(k));
  const rule=/weekday/.test(when)?{freq:'weekdays'}:day?{freq:'weekly',weekday:day[1]}:/week|εβδομαδα|weekly/.test(when)?{freq:'weekly',weekday:new Date().getDay()}:{freq:'daily'};
  rule.time=(clock&&evening(clock,when,hit[2]))||(/evening|night|βραδυ/.test(when)?'19:00':/sunday|κυριακη|saturday|σαββατο|week|εβδομαδα/.test(when)&&!/morning|πρωι/.test(when)?'10:00':'09:00');
  // Keep the person's own wording for the reminder text.
  const textStart=fold(t).lastIndexOf(hit[3]);const text=(textStart>=0?t.slice(textStart,textStart+hit[3].length):hit[3]).trim();
  return {type:'recurring',op:'add',text:text.slice(0,LIMITS.title),rule};
}
function parseRecurringManage(clean){
  const s=fold(clean).replace(/[.!?;]+$/,'');
  if(/^(?:show|list|what are)(?: me)?(?: my)? (?:recurring|repeating|regular) reminders$|^(?:δειξε|ποιες ειναι)(?: μου)? (?:τις )?επαναλαμβανομενες υπενθυμισεις(?: μου)?$/.test(s))return {type:'recurring',op:'list'};
  let m;if((m=s.match(/^(?:stop|cancel|turn off|remove) (?:the |my )?(?:recurring |repeating )?reminder (?:to |about )?(.+)$/))&&!/timer/.test(m[1]))return {type:'recurring',op:'stop',match:m[1].trim()};
  // "stop the water reminders", "stop reminding me to drink water", "no more stretch reminders"
  if(!/timer|alarm/.test(s)){
    if((m=s.match(/^(?:stop|cancel|turn off|remove|delete|end) (?:the |my )?(?:recurring |repeating )?([a-z0-9' -]{2,40}?) reminders?$/))&&!/^(?:all|every|recurring|repeating|regular|daily|hourly|my|the)$/.test(m[1]))return {type:'recurring',op:'stop',match:m[1].trim()};
    if((m=s.match(/^(?:stop|quit) reminding me (?:to |about |of )(.+)$/))||(m=s.match(/^no more ([a-z0-9' -]{2,40}?) reminders?$/)))return {type:'recurring',op:'stop',match:m[1].trim()};
  }
  return null;
}
// Hourly reminders keep to waking hours: they ring from 08:00 to 22:00, at the minute they were set.
const AWAKE_FROM=8,AWAKE_UNTIL=22;
function nextOccurrence(rule,after=new Date()){
  const [h,m]=rule.time.split(':').map(Number);
  if(rule.freq==='hourly'){
    const step=rule.every*3600000;let d=new Date(after);d.setHours(h,m,0,0);
    while(d.getTime()-step>after.getTime())d=new Date(d.getTime()-step);
    while(d<=after)d=new Date(d.getTime()+step);
    for(let i=0;i<200;i++){const hour=d.getHours()+d.getMinutes()/60;if(hour>=AWAKE_FROM&&hour<=AWAKE_UNTIL)return d.getTime();
      // Night: the first ring of the next morning, at the reminder's own minute.
      const morning=new Date(d);if(hour>AWAKE_UNTIL)morning.setDate(morning.getDate()+1);morning.setHours(AWAKE_FROM,m,0,0);d=morning;}
    throw new Error('Invalid reminder schedule.');
  }
  for(let i=0;i<=8;i++){
    const d=addDays(dayStart(after),i);d.setHours(h,m,0,0);
    if(d<=after)continue;
    if(rule.freq==='daily')return d.getTime();
    if(rule.freq==='weekdays'&&d.getDay()>=1&&d.getDay()<=5)return d.getTime();
    if(rule.freq==='weekly'&&d.getDay()===rule.weekday)return d.getTime();
  }
  throw new Error('Invalid reminder schedule.');
}
const DAYNAME=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
function describeRule(rule){if(rule.freq==='hourly')return (rule.every===1?'every hour':`every ${rule.every} hours`)+` from ${readClock('08:00')} to ${readClock('22:00')}`;return (rule.freq==='daily'?'every day':rule.freq==='weekdays'?'every weekday':`every ${DAYNAME[rule.weekday]}`)+' at '+readClock(rule.time);}

// Snippets: "save the copied text as my email intro snippet", "copy my email intro snippet".
function parseSnippetCommand(clean){
  if(typeof clean!=='string')return null;
  const t=clean.trim().replace(/[.!;?]+$/,''),s=fold(t);let m;
  const nameAt=(re)=>{const mm=t.match(re);return mm?mm[1].replace(/^["“']|["”']$/g,'').trim():null;};
  if((m=s.match(/^save (?:the copied text|what i copied|this|that|the last answer|your last answer|that answer) as (?:my |a )?(?:snippet )?(?:(?:called|named) )?(.{1,60}?)(?: snippet)?$/))){
    const source=/answer/.test(s.split(' as ')[0])?'last-answer':'clipboard';
    const name=nameAt(/ as (?:my |a )?(?:snippet )?(?:(?:called|named) )?(.{1,60}?)(?: snippet)?$/i);return {type:'snippet',op:'save',name:normName(name),source};
  }
  if((m=s.match(/^αποθηκευσε (?:το αντιγραμμενο κειμενο|αυτο που αντεγραψα|αυτο|την τελευταια απαντηση) ως (?:το )?(?:αποσπασμα |snippet )?(.{1,60})$/))){
    const source=/απαντηση/.test(s)?'last-answer':'clipboard';return {type:'snippet',op:'save',name:normName(nameAt(/ ως (?:το )?(?:απ[οό]σπασμα |snippet )?(.{1,60})$/i)),source};
  }
  if((m=s.match(/^(?:copy|paste|insert|use|give me) (?:my |the )?(.{1,60}?) snippet$|^(?:copy|paste|insert) (?:my |the )?snippet (.{1,60})$|^(?:αντιγραψε|επικολλησε|βαλε) (?:το )?(?:αποσπασμα|snippet) (.{1,60})$/)))return {type:'snippet',op:'use',name:normName(m[1]||m[2]||m[3])};
  if(/^(?:show|list)(?: me)?(?: my)? snippets$|^(?:δειξε|ποια ειναι)(?: μου)? (?:τα )?(?:αποσπασματα|snippets)(?: μου)?$/.test(s))return {type:'snippet',op:'list'};
  return null;
}
const normName=v=>String(v||'').replace(/^(?:my|the|το)\s+/i,'').trim().slice(0,60);

function parseRepeat(clean){
  const s=fold(clean).replace(/[.!?;]+$/,'');
  if(/^(?:repeat(?: that| it| the last (?:answer|response|thing you said))?|say (?:that|it) again|(?:what did you say|come again|pardon)|επαναλαβε(?: το| αυτο)?|ξαναπες το|πες το ξανα|τι ειπες)$/.test(s))return {type:'repeat'};
  return null;
}

function validateProductivityStep(step){
  if(!step||!['task','recurring','snippet','repeat'].includes(step.type))return null;
  const keys=Object.keys(step).filter(k=>k!=='type');const only=(...allowed)=>{if(keys.some(k=>!allowed.includes(k)))throw new Error('Invalid action.');};
  const str=(v,max)=>typeof v==='string'&&v.trim()&&v.length<=max&&!/[\x00-\x1f]/.test(v);
  const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v));
  if(step.type==='repeat'){only();return {type:'repeat'};}
  if(step.type==='task'){
    if(step.op==='add'){only('op','title','due');if(!str(step.title,LIMITS.title)||step.due!==undefined&&!date(step.due))throw new Error('Name the task in up to 200 characters.');return {type:'task',op:'add',title:step.title.trim(),...(step.due?{due:step.due}:{})};}
    if(step.op==='due'){only('op','ref','due');if(!str(step.ref,LIMITS.title)||!date(step.due))throw new Error('Name the task and a date.');return {type:'task',op:'due',ref:step.ref,due:step.due};}
    if(step.op==='done'){only('op','ref');if(!str(step.ref,LIMITS.title))throw new Error('Name the task.');return {type:'task',op:'done',ref:step.ref};}
    if(step.op==='list'){only('op','filter');if(!['open','overdue','today','shopping'].includes(step.filter))throw new Error('Invalid task list.');return {type:'task',op:'list',filter:step.filter};}
    if(step.op==='carry'){only('op');return {type:'task',op:'carry'};}
    if(step.op==='prioritize'){only('op','count');if(!Number.isInteger(step.count)||step.count<1||step.count>10)throw new Error('Choose 1 to 10 tasks.');return {type:'task',op:'prioritize',count:step.count};}
    throw new Error('This task action is not supported.');
  }
  if(step.type==='recurring'){
    if(step.op==='add'){only('op','text','rule');const r=step.rule;
      if(r&&typeof r==='object'&&r.freq==='hourly'){
        if(!str(step.text,LIMITS.title)||!Number.isInteger(r.every)||r.every<1||r.every>12||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(r.time)||Object.keys(r).some(k=>!['freq','time','every'].includes(k)))throw new Error('Choose every 1 to 12 hours.');
        return {type:'recurring',op:'add',text:step.text.trim(),rule:{freq:'hourly',every:r.every,time:r.time}};
      }
      if(!str(step.text,LIMITS.title)||!r||typeof r!=='object'||!['daily','weekdays','weekly'].includes(r.freq)||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(r.time)||(r.freq==='weekly'?!Number.isInteger(r.weekday)||r.weekday<0||r.weekday>6:r.weekday!==undefined)||Object.keys(r).some(k=>!['freq','time','weekday'].includes(k)))throw new Error('Choose a daily, weekday or weekly time.');
      return {type:'recurring',op:'add',text:step.text.trim(),rule:{freq:r.freq,time:r.time,...(r.freq==='weekly'?{weekday:r.weekday}:{})}};}
    if(step.op==='list'){only('op');return {type:'recurring',op:'list'};}
    if(step.op==='stop'){only('op','match');if(!str(step.match,LIMITS.title))throw new Error('Name the reminder to stop.');return {type:'recurring',op:'stop',match:step.match};}
    throw new Error('This reminder action is not supported.');
  }
  if(step.op==='save'){only('op','name','source');if(!str(step.name,60)||!['clipboard','last-answer'].includes(step.source))throw new Error('Name the snippet in up to 60 characters.');return {type:'snippet',op:'save',name:step.name.trim(),source:step.source};}
  if(step.op==='use'){only('op','name');if(!str(step.name,60))throw new Error('Name the snippet.');return {type:'snippet',op:'use',name:step.name.trim()};}
  if(step.op==='list'){only('op');return {type:'snippet',op:'list'};}
  throw new Error('This snippet action is not supported.');
}

// ---- Stores (pure: take the saved list, return the new list and a message) -----
function cleanTasks(list){return (Array.isArray(list)?list:[]).filter(t=>t&&typeof t.id==='string'&&typeof t.title==='string'&&t.title.length<=LIMITS.title&&typeof t.done==='boolean'&&Number.isFinite(t.createdAt)&&(t.due==null||/^\d{4}-\d{2}-\d{2}$/.test(t.due))).slice(-LIMITS.tasks);}
// Talby repeats the person's own words back to them: "review my week" becomes "review your week".
// The saved reminder keeps their exact wording; only the confirmation is turned around. English only.
function yours(text){
  if(/[\u0370-\u03ff]/.test(text))return text;
  const swap={my:'your',me:'you',i:'you',myself:'yourself',mine:'yours',"i'm":'you’re','i’m':'you’re',"i've":'you’ve','i’ve':'you’ve',"i'll":'you’ll','i’ll':'you’ll'};
  return text.replace(/\b(?:i['’](?:m|ve|ll)|myself|mine|my|me|i)\b/gi,w=>{const r=swap[w.toLowerCase()];return w[0]===w[0].toUpperCase()&&w!=='I'&&!/^I['’]/.test(w)?r[0].toUpperCase()+r.slice(1):r;});
}
function cleanReminders(list){return (Array.isArray(list)?list:[]).filter(r=>{try{return r&&typeof r.id==='string'&&Number.isFinite(r.next)&&validateProductivityStep({type:'recurring',op:'add',text:r.text,rule:r.rule});}catch{return false;}}).slice(-LIMITS.reminders);}
function cleanSnippets(list){return (Array.isArray(list)?list:[]).filter(s=>s&&typeof s.name==='string'&&s.name.length<=60&&typeof s.text==='string'&&s.text.length<=LIMITS.snippet).slice(-LIMITS.snippets);}

function findTask(tasks,ref,lastId){
  const open=tasks.filter(t=>!t.done);
  if(ref==='last'){const t=tasks.find(x=>x.id===lastId)||open.at(-1);if(!t)throw Object.assign(new Error('There are no tasks yet. Say “Add … to my tasks”.'),{notStarted:true});return t;}
  const want=fold(String(ref).replace(/(?:…|\.\.\.)$/,"").trim());const exact=open.filter(t=>fold(t.title)===want);if(exact.length===1)return exact[0];
  const partial=open.filter(t=>fold(t.title).includes(want));
  if(partial.length===1)return partial[0];
  if(partial.length>1)throw Object.assign(new Error(`More than one task matches “${ref}”: ${partial.slice(0,4).map(t=>'“'+t.title+'”').join(', ')}. Say more of the name.`),{notStarted:true,code:'clarify'});
  throw Object.assign(new Error(`I couldn’t find an open task called “${ref}”.`),{notStarted:true,code:'not_found'});
}
// Order: overdue first (oldest deadline first), then by deadline, then oldest added.
function ranked(tasks,now=new Date()){const today=isoDay(now);return tasks.filter(t=>!t.done).sort((a,b)=>{const ao=!!(a.due&&a.due<today),bo=!!(b.due&&b.due<today);if(ao!==bo)return ao?-1:1;if(a.due&&b.due&&a.due!==b.due)return a.due<b.due?-1:1;if(!!a.due!==!!b.due)return a.due?-1:1;return a.createdAt-b.createdAt;});}
function line(t,now){return `${t.title}${t.due?` · due ${describeDue(t.due,now)}`:''}`;}

function runTask(action,{tasks,lastId,now=new Date()}){
  const a=validateProductivityStep(action);const list=cleanTasks(tasks).map(t=>({...t}));const today=isoDay(now);
  if(a.op==='add'){
    if(list.filter(t=>!t.done).length>=LIMITS.tasks)throw Object.assign(new Error('You have 500 open tasks. Finish some first.'),{notStarted:true});
    const task={id:crypto.randomUUID(),title:a.title,done:false,createdAt:now.getTime(),...(a.due?{due:a.due}:{})};list.push(task);
    return {tasks:list,lastId:task.id,message:`Added to your tasks: “${task.title}”${task.due?`, due ${describeDue(task.due,now)}`:''}.`};
  }
  if(a.op==='carry'){
    const tomorrow=isoDay(new Date(now.getFullYear(),now.getMonth(),now.getDate()+1)),moved=list.filter(t=>!t.done&&t.due&&t.due<=today);
    if(!moved.length)return {tasks:list,lastId,message:'Nothing is due today or earlier, so nothing needs moving.',unchanged:true};
    for(const t of moved)t.due=tomorrow;
    return {tasks:list,lastId:moved.at(-1).id,message:`Moved ${moved.length===1?`“${moved[0].title}”`:`${moved.length} tasks`} to tomorrow. Say “Undo that” to put ${moved.length===1?'it':'them'} back.`};
  }
  if(a.op==='due'){const t=findTask(list,a.ref,lastId);t.due=a.due;return {tasks:list,lastId:t.id,message:`“${t.title}” is now due ${describeDue(a.due,now)} (${a.due}).`};}
  if(a.op==='done'){const t=findTask(list,a.ref,lastId);t.done=true;t.completedAt=now.getTime();const left=list.filter(x=>!x.done).length;return {tasks:list,lastId:t.id,message:`Marked “${t.title}” as done. ${left?`${left} open ${left===1?'task':'tasks'} left.`:'Nothing else is open.'}`};}
  const open=ranked(list,now);
  if(a.op==='list'){
    // The shopping list lives in the task list as "Buy eggs" ("Ψώνια: αυγά" in Greek).
    const shown=a.filter==='overdue'?open.filter(t=>t.due&&t.due<today):a.filter==='today'?open.filter(t=>t.due&&t.due<=today):a.filter==='shopping'?open.filter(t=>/^(?:Buy|Ψώνια:)\s/.test(t.title)):open;
    if(!shown.length)return {tasks:list,lastId,message:a.filter==='overdue'?'Nothing is overdue.':a.filter==='today'?'Nothing is due today.':a.filter==='shopping'?'Your shopping list is empty.':'Your task list is empty.'};
    return {tasks:list,lastId,message:`${a.filter==='overdue'?'Overdue':a.filter==='today'?'Due today or earlier':a.filter==='shopping'?'Your shopping list':'Your open tasks'} (${shown.length}):\n`+shown.slice(0,30).map((t,i)=>`${i+1}. ${line(t,now)}`).join('\n')};
  }
  if(!open.length)return {tasks:list,lastId,message:'Your task list is empty, so there is nothing to prioritize.'};
  const top=open.slice(0,a.count);
  return {tasks:list,lastId,message:`Start with these, ordered by deadline (overdue first, then soonest, then oldest added):\n`+top.map((t,i)=>`${i+1}. ${line(t,now)}`).join('\n')};
}

function runRecurring(action,{reminders,now=new Date()}){
  const a=validateProductivityStep(action);const list=cleanReminders(reminders).map(r=>({...r}));
  if(a.op==='add'){
    if(list.length>=LIMITS.reminders)throw Object.assign(new Error('You have 50 repeating reminders. Stop one first.'),{notStarted:true});
    if(list.some(r=>fold(r.text)===fold(a.text)&&JSON.stringify(r.rule)===JSON.stringify(a.rule)))return {reminders:list,message:'That reminder is already set.',unchanged:true};
    const next=nextOccurrence(a.rule,now);list.push({id:crypto.randomUUID(),text:a.text,rule:a.rule,next,createdAt:now.getTime()});
    return {reminders:list,message:`I’ll remind you ${describeRule(a.rule)} to ${yours(a.text)}. The first one is ${clockTime(next,{weekday:'long',day:'numeric',month:'short'})}. Talby needs to be running to remind you.`};
  }
  if(a.op==='list')return {reminders:list,message:list.length?'Repeating reminders:\n'+list.map((r,i)=>`${i+1}. ${r.text} · ${describeRule(r.rule)}`).join('\n'):'You have no repeating reminders.'};
  const want=fold(a.match),hits=list.filter(r=>fold(r.text).includes(want));
  if(!hits.length)throw Object.assign(new Error(`I couldn’t find a repeating reminder about “${a.match}”.`),{notStarted:true});
  if(hits.length>1)throw Object.assign(new Error(`More than one reminder matches: ${hits.map(r=>'“'+r.text+'”').join(', ')}. Say more of it.`),{notStarted:true,code:'clarify'});
  return {reminders:list.filter(r=>r!==hits[0]),message:`Stopped the reminder to ${yours(hits[0].text)} (${describeRule(hits[0].rule)}).`};
}
// Called on a clock tick: returns reminders that are due and the list with their next times.
function dueReminders(reminders,now=new Date()){
  const fired=[];const list=cleanReminders(reminders).map(r=>{if(r.next<=now.getTime()){fired.push(r);return {...r,next:nextOccurrence(r.rule,now)};}return r;});
  return {fired,reminders:list};
}

module.exports={evening,dueDate,describeDue,parseTaskCommand,parseRecurring,parseRecurringManage,parseSnippetCommand,parseRepeat,validateProductivityStep,runTask,runRecurring,dueReminders,nextOccurrence,describeRule,cleanTasks,cleanReminders,cleanSnippets,parseClock,LIMITS};
