'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const tolby=require('../src/core/tolby.cjs');
const {parseIntent}=require('../src/core/intent.cjs');

const H=3600000,D=86400000;
const now=new Date(2026,11,15,10,0,0);// Tuesday 10:00 local
const t=now.getTime();

test('a quiet day says so, and mentions the calendar only when one is connected',()=>{
  const r=tolby.report(tolby.scan({now,tasks:[],reminders:[],events:[]}),{level:'suggest'});
  assert.match(r.text,/^Nothing slipped through/);
  assert.match(r.text,/Connect your calendar link/);
  assert.doesNotMatch(tolby.report([],{level:'suggest',calendarConnected:true}).text,/Connect your calendar/);
});

test('overdue tasks, oldest first, with how Tolby knew',()=>{
  const tasks=[{title:'Pay rent',due:'2026-12-14',done:false},{title:'Send invoice',due:'2026-12-10',done:false},{title:'Done one',due:'2026-12-01',done:true}];
  const f=tolby.scan({now,tasks});
  assert.equal(f[0].id,'overdue');
  assert.match(f[0].text,/^2 tasks are overdue, the oldest is “Send invoice” \(due on Thursday\)/);
  const r=tolby.report(f,{level:'observe'});
  assert.match(r.text,/\(Your task list on this PC\)/);
  assert.doesNotMatch(r.text,/Say “Plan my day”/,'observe never adds instructions');
  assert.match(r.text,/Let Tolby suggest/);
});

test('a meeting soon with no reminder is found, and covered meetings are not',()=>{
  const events=[{title:'Standup',start:t+2*H,end:t+2.5*H,allDay:false}];
  const f=tolby.scan({now,events,reminders:[]});
  const soon=f.find(x=>x.id.startsWith('soon:'));
  assert.ok(soon);assert.match(soon.text,/“Standup” starts at 12:00/);
  assert.equal(soon.say,'Remind me at 11:50 to get ready for Standup');
  assert.equal(soon.step.kind,'reminder');
  const covered=tolby.scan({now,events,reminders:[{text:'Standup',next:t+2*H-10*60000}]});
  assert.ok(!covered.some(x=>x.id.startsWith('soon:')));
});

test('the reminder Tolby suggests is understood by Talby as a real reminder',()=>{
  const f=tolby.scan({now:new Date(),events:[{title:'Design review',start:Date.now()+2*H,end:Date.now()+3*H,allDay:false}]});
  const soon=f.find(x=>x.id.startsWith('soon:'));
  const intent=parseIntent(soon.step.request);
  assert.equal(intent.type,'timer');
  assert.ok(intent.seconds>60*60&&intent.seconds<2*60*60,'about 1 h 50 min from now, got '+intent.seconds);
});

test('overlapping meetings and a reminder during a meeting are reported',()=>{
  const events=[{title:'Client call',start:t+5*H,end:t+6*H,allDay:false},{title:'Dentist',start:t+5.5*H,end:t+6.5*H,allDay:false}];
  const f=tolby.scan({now,events,reminders:[{text:'Call mum',next:t+5.25*H}]});
  assert.ok(f.some(x=>/“Client call” and “Dentist” overlap today at 15:30/.test(x.text)));
  assert.ok(f.some(x=>/“Call mum” at 15:15 goes off during “Client call”/.test(x.text)));
});

test('in the evening, an early start tomorrow gets an alarm suggestion',t=>{
  t.mock.timers.enable({apis:['Date'],now:new Date(2026,11,15,20,0,0)});// the alarm request reads the real clock; before dawn it asks a question
  const evening=new Date(2026,11,15,20,0,0),tomorrow7=new Date(2026,11,16,7,30).getTime();
  const f=tolby.scan({now:evening,events:[{title:'Flight',start:tomorrow7,end:tomorrow7+2*H,allDay:false}]});
  const early=f.find(x=>x.id.startsWith('early:'));
  assert.match(early.text,/Early start tomorrow: “Flight” at 07:30/);
  assert.equal(early.say,'Set an alarm for 04:30');
  assert.equal(parseIntent(early.step.request).type,'timer');
});

test('duplicates, stale undated tasks, a full disk and old installers',()=>{
  const tasks=[{title:'Renew passport',done:false,createdAt:t-30*D},{title:'renew  passport!',done:false,createdAt:t-D}];
  const downloads=[1,2,3].map(i=>({name:'setup'+i+'.exe',size:200e6,mtimeMs:t-20*D})).concat([{name:'new.exe',size:1e6,mtimeMs:t-D},{name:'photo.jpg',size:5e6,mtimeMs:t-90*D}]);
  const f=tolby.scan({now,tasks,disk:{drive:'C:',free:4e9,total:256e9},downloads});
  const ids=f.map(x=>x.id.split(':')[0]);
  for(const id of ['duplicate','stale','disk','installers'])assert.ok(ids.includes(id),id);
  assert.match(f.find(x=>x.id==='disk').text,/Drive C: has only 4\.0 GB free \(2%\)/);
  assert.match(f.find(x=>x.id==='installers').text,/^3 old installers in Downloads take 600 MB/);
  assert.match(f.find(x=>x.id==='installers').why,/not their contents/);
  assert.deepEqual(tolby.scan({now,downloads:downloads.slice(0,2)}).filter(x=>x.id==='installers'),[]);
});

test('levels: off looks at nothing, suggest adds words, execute prepares only reminders and carrying tasks over',()=>{
  const findings=tolby.scan({now,tasks:[{title:'Old',due:'2026-12-01',done:false}],events:[{title:'Standup',start:t+2*H,end:t+3*H,allDay:false}],disk:{free:1e9,total:100e9}});
  assert.match(tolby.report(findings,{level:'off'}).text,/^Tolby is off/);
  const suggest=tolby.report(findings,{level:'suggest'});
  assert.match(suggest.text,/Say “Plan my day”/);assert.equal(suggest.steps.length,0);
  const execute=tolby.report(findings,{level:'execute'});
  assert.equal(JSON.stringify(execute.steps.map(x=>x.kind).sort()),JSON.stringify(['carry','reminder']));
  assert.match(execute.text,/Say “Tolby, do them” to add that reminder and move your open tasks that are due today or earlier to tomorrow/);
  for(const s of execute.steps)assert.ok(tolby.PREPARABLE.has(s.kind));
  assert.equal(tolby.normalizeLevel('root'),'observe');
});

test('dismissed findings stay hidden, and the briefing version is short',()=>{
  const findings=tolby.scan({now,disk:{free:1e9,total:100e9},tasks:[{title:'Old',due:'2026-12-01',done:false}]});
  const r=tolby.report(findings,{level:'suggest',dismissed:['disk']});
  assert.doesNotMatch(r.text,/Drive/);
  const brief=tolby.report(findings,{level:'suggest',brief:true});
  assert.match(brief.text,/^Tolby noticed:\n• /);assert.doesNotMatch(brief.text,/Say “/);
  assert.equal(tolby.report([],{level:'observe',brief:true}).text,'');
});

test('"do them" runs only what was just offered, only at the execute level, within 10 minutes',()=>{
  const offer={at:1000,level:'execute',steps:[{n:2,kind:'reminder',request:'Remind me at 11:50 to get ready for Standup'}]};
  assert.equal(tolby.pickSteps(offer,'all',2000).steps.length,1);
  assert.equal(tolby.pickSteps(offer,2,2000).steps[0].n,2);
  assert.match(tolby.pickSteps(offer,1,2000).error,/Number 1 isn’t something Tolby can do/);
  assert.match(tolby.pickSteps(offer,'all',1000+tolby.OFFER_TTL+1).error,/nothing from Tolby waiting/);
  assert.match(tolby.pickSteps({...offer,level:'suggest'},'all',2000).error,/set to suggest/);
  assert.match(tolby.pickSteps(null,'all').error,/What did I miss/);
});

test('phrases route to Tolby locally, including common mishearings, and ordinary words do not',()=>{
  const cases={'What did I miss?':'tolby-missed','Talby, what did I miss':'tolby-missed','Anything I should know?':'tolby-missed','Toby, do them':'tolby-do','Tolby do 2':'tolby-do','Turn off Tolby':'tolby-level','Let Tolby suggest':'tolby-level','Let Tolby act with my OK':'tolby-level','Tolby, forget number 1':'tolby-dismiss','What is Tolby?':'tolby-about'};
  for(const [p,topic] of Object.entries(cases)){const i=parseIntent(p);assert.equal(i.type,'help',p);assert.equal(i.topic,topic,p);}
  assert.equal(parseIntent('Let Tolby act with my OK').level,'execute');
  for(const p of ['do them','go ahead','I missed the bus'])assert.notEqual(parseIntent(p).topic?.startsWith?.('tolby'),true,p);
});

test('main wires Tolby with saved settings, the briefing, and steps that run as ordinary requests',()=>{
  const main=fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8');
  assert.match(main,/tolby:require\('\.\/core\/tolby\.cjs'\)\.normalizeLevel\(old\.tolby\)/);
  assert.match(main,/intent\.topic\.startsWith\('tolby-'\)/);
  assert.match(main,/runtime\.once\('settled',async\(\)=>\{let ok=0;for\(const text of queue\)\{try\{for\(let w=0;w<100&&\(commandPending\|\|runtime\.controller\);w\+\+\)await new Promise\(r=>setTimeout\(r,50\)\);[^\n]*\n\s*await command\(text,\{source:'text'\}\)/);
  assert.match(main,/Tolby adds what the briefing itself doesn't cover/);
  const map=fs.readFileSync(path.join(__dirname,'../docs/release/PRIVACY_AND_DATA_MAP.md'),'utf8');
  assert.match(map,/\| Tolby: what you might have missed/);
});

test('at suggest, the opening line can carry one thing Tolby noticed, never a task fact twice',()=>{
  const {personalContext}=require('../src/core/personal-context.cjs');
  const found=tolby.scan({now,disk:{drive:'C:',free:2e9,total:256e9},tasks:[{title:'Old',due:'2026-12-01',done:false}]});
  const c=personalContext({now:t,tasks:[{title:'Old',due:'2026-12-01',done:false}],tolby:found});
  const fact=c.facts.find(f=>f.kind==='tolby');
  assert.ok(fact);assert.match(fact.line,/^Drive C: has only 2\.0 GB free/);
  assert.equal(fact.hint,'“Free up space”');assert.match(fact.why,/^Tolby noticed this from free space Windows reports/);
  assert.equal(c.facts.filter(f=>/Old/.test(f.line)).length,1,'the overdue task appears once, from the task facts');
  assert.ok(!personalContext({now:t,tolby:[]}).facts.some(f=>f.kind==='tolby'));
  const main=fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8');
  assert.match(main,/if\(level!=='suggest'&&level!=='execute'\)return \[\];/,'observe and off never scan in the background');
});

test('Tolby offers a taught routine around the time you usually start it, once a day',()=>{
  const {scan}=require('../src/core/tolby.cjs');
  const day=86400000,base=new Date(2026,11,10,9,5).getTime(),runs={'focus time':[base,base+day,base+2*day,base+3*day]};
  const now=new Date(2026,11,14,9,20);
  const found=scan({now,tasks:[],reminders:[],events:[],routineRuns:runs}).filter(f=>f.id.startsWith('routine:'));
  assert.equal(found.length,1);assert.match(found[0].text,/focus time/);assert.equal(found[0].say,'focus time');
  assert.equal(scan({now:new Date(2026,11,14,15,0),tasks:[],reminders:[],events:[],routineRuns:runs}).filter(f=>f.id.startsWith('routine:')).length,0);
  const ranToday={'focus time':[...runs['focus time'],new Date(2026,11,14,9,10).getTime()]};
  assert.equal(scan({now,tasks:[],reminders:[],events:[],routineRuns:ranToday}).filter(f=>f.id.startsWith('routine:')).length,0);
  assert.equal(scan({now,tasks:[],reminders:[],events:[],routineRuns:{'focus time':[base,base+day]}}).filter(f=>f.id.startsWith('routine:')).length,0);
});
test('an overdue finding prepares “Move them to tomorrow” at execute level, and it parses to the task carry action',()=>{
  const t=require('../src/core/tolby.cjs'),{parseIntent}=require('../src/core/intent.cjs'),day=new Date(Date.now()-86400000).toISOString().slice(0,10);
  const f=t.scan({now:Date.now(),tasks:[{id:'1',title:'Send taxes',due:day,done:false}],reminders:[],events:[],disk:null,downloads:null,calendarConnected:false});
  const r=t.report(f,{level:'execute'});assert.equal(r.steps.length,1);assert.equal(r.steps[0].kind,'carry');
  assert.match(r.text,/move your open tasks that are due today or earlier to tomorrow/);
  const i=parseIntent(r.steps[0].request);assert.equal(i.type,'task');assert.equal(i.op,'carry');
  assert.equal(t.report(f,{level:'suggest'}).steps.length,0,'suggest level never prepares steps');
  const picked=t.pickSteps({steps:r.steps,at:Date.now(),level:'execute'},'all');assert.equal(picked.steps.length,1);
});

// --- What counts as a commitment (CAT-A404) ---
{const {parseICS,eventsBetween}=require('../src/core/ics-calendar.cjs'),{nextUp}=require('../src/core/tolby-next.cjs'),{composeBrief}=require('../src/core/tolby-agent.cjs');
// A Tuesday, in this PC's own time (floating times), so the checks hold in every zone.
const ev=(uid,title,from,to,...more)=>['BEGIN:VEVENT','UID:'+uid,'SUMMARY:'+title,(from.length===8?'DTSTART;VALUE=DATE:':'DTSTART:')+from,(to.length===8?'DTEND;VALUE=DATE:':'DTEND:')+to,...more,'END:VEVENT'].join('\r\n'),DAYS='RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR';
const week=(...events)=>(now,hours=48)=>eventsBetween(parseICS(['BEGIN:VCALENDAR',...events,'END:VCALENDAR'].join('\r\n')),now.getTime()-H,now.getTime()+hours*H);
const morning=new Date(2026,11,22,8),evening=new Date(2026,11,22,18,30);
const busy=week(ev('1','Daily standup','20250106T093000','20250106T094500',DAYS),ev('2','Focus time','20250106T090000','20250106T120000',DAYS,'TRANSP:TRANSPARENT'),ev('3','One to one','20261222T110000','20261222T113000'),ev('4','Budget review','20261222T111500','20261222T121500'),
  ev('5','Canceled: Team sync','20261222T150000','20261222T153000'),ev('6','Planning','20261222T140000','20261222T170000'),ev('7','Bank','20261222T160000','20261222T161500'),ev('8','Working from home','20261221','20261226'),ev('9','Hold','20261222T100000','20261222T110000','X-MICROSOFT-CDO-BUSYSTATUS:FREE'));
test('free time, a cancelled meeting and a daily stand-up are not commitments to warn about; every real clash is found',()=>{
  const f=tolby.scan({now:morning,events:busy(morning)}),said=f.map(x=>x.text).join('\n');
  assert.match(said,/“One to one” and “Budget review” overlap today at 11:15/);assert.match(said,/“Planning” and “Bank” overlap today at 16:00/);
  assert.doesNotMatch(said,/Focus time|Hold|Team sync|standup/);assert.match(f[0].id,/^clash:/,'a clash comes before a missing reminder');
});
test('the brief counts meetings and names all-day notes, also on the days in between',()=>{
  const text=composeBrief({now:morning,events:busy(morning),calendarConnected:true});assert.match(text,/• Calendar: 5 events, first “Daily standup” at 09:30; all day: “Working from home”\./);
  assert.match(composeBrief({now:morning,events:week(ev('1','Birthday','20261222','20261223'))(morning),calendarConnected:true}),/• Calendar: nothing at a set time; all day: “Birthday”\./);
});
test('a stand-up that is not at its usual time is pointed out, one that is stays unmentioned',()=>{
  const at=(id,from,to,...more)=>week(ev('1','Daily standup','20250106T093000','20250106T094500',DAYS),ev('1','Daily standup',from,to,'RECURRENCE-ID:'+id,...more))(evening);
  const said=events=>tolby.scan({now:evening,events}).map(x=>x.text).join('\n');
  assert.match(said(at('20261223T093000','20261223T110000','20261223T111500')),/“Daily standup” is tomorrow at 11:00, not at its usual 09:30\./);
  assert.match(said(at('20261228T093000','20261223T110000','20261223T111500')),/“Daily standup” is tomorrow at 11:00\. It was moved from Monday,? 28 December\./);
  assert.doesNotMatch(said(at('20261223T093000','20261223T093000','20261223T100000')),/usual|moved/);assert.doesNotMatch(said(at('20261223T093000','20261223T110000','20261223T111500','STATUS:CANCELLED')),/usual|moved/);
});
test('“what’s next” says tomorrow when it is tomorrow, and does not call overdue work due today',()=>{
  const tasks=[{title:'Invoice',due:'2026-12-20'},{title:'Train',due:'2026-12-22'}],events=week(ev('1','Focus','20261222T190000','20261222T200000','TRANSP:TRANSPARENT'),ev('2','Flight to London','20261223T061500','20261223T083000'))(evening);
  assert.equal(nextUp({now:evening,events,tasks}).text,'Next: “Flight to London” tomorrow at 06:15. Before that, 2 tasks due today or overdue.');
  assert.match(nextUp({now:evening,events:events.filter(e=>e.free)}).text,/^Next: “Focus” in 30 min\./,'free time is still shown when nothing else is coming');
});
test('a flight just after midnight gets an alarm for this evening, and none when that has passed',()=>{
  const flight=now=>tolby.scan({now,events:[{title:'Flight home',start:new Date(2026,11,23,1).getTime(),end:new Date(2026,11,23,3).getTime()}]}).find(x=>x.id.startsWith('early:'));
  assert.equal(flight(evening).step.request,'Set an alarm for 22:00');const late=flight(new Date(2026,11,22,22,30));assert.equal(late.say,null);assert.equal(late.step,undefined);
});
test('free time does not block a free slot or count as double booked',()=>{
  const C=require('../src/core/ics-calendar.cjs'),e=parseICS(['BEGIN:VCALENDAR',ev('1','Focus','20261222T090000','20261222T120000','TRANSP:TRANSPARENT'),ev('2','Call','20261222T100000','20261222T103000'),'END:VCALENDAR'].join('\r\n'));
  assert.match(C.freeAnswer(e,'today',morning),/Today: 09:00–10:00, 10:30–18:00/);assert.equal(C.conflictsAnswer(e,'today',morning),'No overlapping events today.');assert.match(C.calendarAnswer(e,'today',morning),/You have 2 events today/);
});}

// --- Your own reply (CAT-A405) ---
{const C=require('../src/core/ics-calendar.cjs'),now=new Date(2026,11,22,8),me='ada.byron@gmail.com',link='https://calendar.google.com/calendar/ical/ada.byron%40gmail.com/private-0/basic.ics';
const guest=(who,reply)=>`ATTENDEE;CUTYPE=INDIVIDUAL;ROLE=REQ-PARTICIPANT;PARTSTAT=${reply};CN="${who}: PARTSTAT=X";X-NUM-GUESTS=0:mailto:${who}`;
const meeting=(uid,title,hour,...more)=>['BEGIN:VEVENT','UID:'+uid,'SUMMARY:'+title,`DTSTART:20261222T${hour}0000`,`DTEND:20261222T${hour}4500`,...more,'END:VEVENT'].join('\r\n');
const read=(owner,...list)=>C.parseICS(['BEGIN:VCALENDAR',...list,'END:VCALENDAR'].join('\r\n'),owner),day=(owner,...list)=>C.eventsBetween(read(owner,...list),now.getTime(),now.getTime()+40*H);
test('a Google calendar link says whose calendar it is; shared and other calendars do not',()=>{
  assert.equal(C.feedOwner(link),me);assert.equal(C.feedOwner('https://calendar.google.com/calendar/ical/abc%40group.calendar.google.com/private-0/basic.ics'),'');
  for(const x of ['https://outlook.live.com/owa/calendar/a/b/calendar.ics','https://calendar.google.com/calendar/ical/%E0%A4%A/x.ics','',null])assert.equal(C.feedOwner(x),'');
});
test('a meeting you declined is left out; a colleague’s no, or no known owner, changes nothing',()=>{
  const list=[meeting('1','Declined by me',10,guest(me,'DECLINED'),guest('bob@x.com','ACCEPTED')),meeting('2','Declined by Bob',11,guest(me,'ACCEPTED'),guest('bob@x.com','DECLINED'))];
  assert.deepEqual(day(me,...list).map(e=>e.title),['Declined by me','Declined by Bob'].slice(1));assert.equal(day('',...list).length,2);
  assert.equal(day(me,meeting('3','Other spelling',10,guest('AdaByron+work@googlemail.com','DECLINED'))).length,0,'the same Gmail mailbox');
  assert.equal(day('a.b@firm.com',meeting('4','Not me',10,guest('ab@firm.com','DECLINED'))).length,1,'dots matter outside Gmail');
});
test('declining one day of a series hides that day only; accepting one day of a declined series shows that day only',()=>{
  const series=(reply)=>meeting('9','Weekly',10,'RRULE:FREQ=DAILY;COUNT=2',guest(me,reply)),one=reply=>meeting('9','Weekly',10,'RECURRENCE-ID:20261222T100000',guest(me,reply));
  assert.deepEqual(day(me,series('ACCEPTED'),one('DECLINED')).map(e=>new Date(e.start).getDate()),[23]);
  assert.deepEqual(day(me,series('DECLINED'),one('ACCEPTED')).map(e=>new Date(e.start).getDate()),[22]);
});
test('an unanswered invitation is pointed out once, and a clash says which one is still open',()=>{
  const say=(...list)=>tolby.scan({now,events:day(me,...list)}),alone=say(meeting('1','Budget review',10,guest(me,'NEEDS-ACTION')));
  assert.deepEqual(alone.map(x=>x.text),['You have not answered the invitation to “Budget review”, today at 10:00.']);assert.equal(alone[0].say,'Open Google Calendar');
  const both=say(meeting('1','Budget review',10,guest(me,'NEEDS-ACTION')),meeting('2','Client call',10,guest(me,'ACCEPTED'))).map(x=>x.text);
  assert.ok(both.includes('“Budget review” and “Client call” overlap today at 10:00. You have not answered “Budget review” yet.'),both.join('\n'));assert.ok(!both.some(x=>/invitation/.test(x)));
  assert.ok(!say(meeting('1','Accepted',10,guest(me,'ACCEPTED'))).some(x=>/answered/.test(x.text)));
});
test('a big guest list costs next to nothing',()=>{
  const guests=Array.from({length:100},(_,i)=>guest(`p${i}@x.com`,i%2?'ACCEPTED':'NEEDS-ACTION')),list=Array.from({length:300},(_,i)=>meeting('g'+i,'M'+i,10,...guests,guest(me,'ACCEPTED')));
  const from=performance.now();assert.equal(read(me,...list).length,300);assert.ok(performance.now()-from<1500,'30,000 guests in '+Math.round(performance.now()-from)+' ms');
});}
