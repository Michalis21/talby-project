'use strict';
// Tolby as a scheduled agent: routines, catch-up after the PC was off, follow-ups, the brief text.
const test=require('node:test'),assert=require('node:assert/strict');
const A=require('../src/core/tolby-agent.cjs');
const {validateScheduleStep,runSchedule}=require('../src/core/scheduled.cjs');
const at=(d,h,m=0)=>new Date(2027,0,d,h,m).getTime();

test('routine phrasings become ordinary safe schedule steps',()=>{
  const cases=[
    ['Tolby, brief me every morning at 7:30',{text:'Tolby morning brief',rule:{freq:'daily',time:'07:30'}}],
    ['Toby brief me every morning',{text:'Tolby morning brief',rule:{freq:'daily',time:'08:00'}}],
    ['Tolby morning brief at 8 on weekdays',{text:'Tolby morning brief',rule:{freq:'weekdays',time:'08:00'}}],
    ['Every morning at 7, Tolby brief me',{text:'Tolby morning brief',rule:{freq:'daily',time:'07:00'}}],
    ['Tolby, wrap up my day at 6',{text:'Tolby evening wrap',rule:{freq:'daily',time:'18:00'}}],
    ['Tolby, wrap up my day at 6 pm',{text:'Tolby evening wrap',rule:{freq:'daily',time:'18:00'}}],
    ['Tolby evening wrap at 17:45',{text:'Tolby evening wrap',rule:{freq:'daily',time:'17:45'}}],
  ];
  for(const [say,want] of cases){const r=A.parseRoutine(say);assert.equal(r?.type,'schedule',say);assert.equal(r.op,'add',say);assert.equal(r.text,want.text,say);assert.deepEqual(r.rule,want.rule,say);
    assert.ok(validateScheduleStep(r),'valid schedule step: '+say);}
});

test('run-now, stop and list forms; unrelated speech is left alone',()=>{
  assert.deepEqual(A.parseRoutine('Tolby, brief me'),{type:'help',topic:'tolby-brief',kind:'brief'});
  assert.deepEqual(A.parseRoutine('Tolby morning brief'),{type:'help',topic:'tolby-brief',kind:'brief'});
  assert.deepEqual(A.parseRoutine('Tolby evening wrap'),{type:'help',topic:'tolby-brief',kind:'wrap'});
  assert.deepEqual(A.parseRoutine('Tolby, wrap up my day'),{type:'help',topic:'tolby-brief',kind:'wrap'});
  // Existing commands keep their meaning: these still go to “close the day” and the briefing.
  assert.equal(A.parseRoutine('Wrap up my day'),null);assert.equal(A.parseRoutine('Brief me'),null);
  assert.deepEqual(A.parseRoutine('Stop my morning brief'),{type:'schedule',op:'stop',match:'Tolby morning brief'});
  assert.deepEqual(A.parseRoutine('Tolby, stop the evening wrap'),{type:'schedule',op:'stop',match:'Tolby evening wrap'});
  assert.deepEqual(A.parseRoutine('Tolby routines'),{type:'schedule',op:'list'});
  assert.equal(A.parseRoutine('Tolby, brief me every morning at 25')?.type,'clarify');
  for(const s of ['Brief the team on the plan','Write a brief for the client','What did I miss?','Wrap this text in quotes'])assert.equal(A.parseRoutine(s),null,s);
});

test('a routine scheduled through the store names itself and can be stopped by name',()=>{
  const now=new Date(at(5,10));
  let r=runSchedule(A.parseRoutine('Tolby, brief me every morning at 7:30'),{schedules:[],now});
  assert.match(r.message,/Tolby morning brief/);assert.equal(new Date(r.schedules[0].next).getHours(),7);
  r=runSchedule(A.parseRoutine('Stop my morning brief'),{schedules:r.schedules,now});
  assert.equal(r.schedules.length,0);
});

test('catch-up: a missed brief runs later the same day, but not after 14:00 or the next day',()=>{
  const item={text:'Tolby morning brief',next:at(5,8)};
  assert.equal(A.catchUp(item,new Date(at(5,11))),true);
  assert.equal(A.catchUp(item,new Date(at(5,14,30))),false);
  assert.equal(A.catchUp(item,new Date(at(6,8,30))),false);
  assert.equal(A.catchUp({text:'give me my briefing',next:at(5,8)},new Date(at(5,9))),false,'other schedules keep the 3-hour rule');
  assert.equal(A.catchUp({text:'Tolby evening wrap',next:at(5,18)},new Date(at(5,22))),true);
});

test('follow-ups: own promises with no task or reminder, newest first, never AI text',()=>{
  const now=new Date(at(5,9));
  const messages=[
    {role:'user',text:'I need to call the dentist about my crown',time:at(4,15)},
    {role:'user',text:'Remind me to pay the electricity bill',time:at(4,16)},
    {role:'assistant',text:'You will need to email your landlord.',time:at(4,16)},
    {role:'user',text:'I’ll email Sarah the slides tomorrow',time:at(3,10)},
    {role:'user',text:'I should check',time:at(4,12)},
    {role:'user',text:'I have to renew my passport',time:at(5,8,55)}, // under 10 minutes old: still being handled
    {role:'user',text:'I will send the invoice to Acme',time:at(1,10)} // older than 7 days? no: 4 days
  ];
  const found=A.findPromises(messages,{now,tasks:[{title:'Send invoice to Acme',done:false}],reminders:[{text:'pay the electricity bill',next:at(6,9)}]});
  assert.deepEqual(found.map(f=>f.id),['promise:call dentist crown','promise:email sarah slides']);
  assert.match(found[0].text,/^You said you’d call the dentist about my crown \(yesterday\)/);
  assert.equal(found[0].step.kind,'reminder');assert.match(found[0].step.request,/^Remind me tomorrow at 9 am to call the dentist/);
  assert.match(found[1].text,/\(on Sunday\)/);
});

test('morning brief: calendar, tasks, reminders, watches, follow-ups and one thing first',()=>{
  const now=new Date(at(5,8));
  const text=A.composeBrief({kind:'brief',now,calendarConnected:true,
    tasks:[{title:'Tax form',due:'2027-01-03'},{title:'Water plants',due:'2027-01-05'}],
    reminders:[{text:'Stand-up notes',next:at(5,9,50)}],
    events:[{title:'Design review',start:at(5,10),end:at(5,11)}],
    changes:[{host:'shop.example',summary:'Price now €79'}],
    promises:[{id:'promise:x',text:'You said you’d call the dentist (yesterday), and there’s no task or reminder for it.'}],
    findings:[{id:'clash:1',text:'Two meetings overlap at 14:00.'},{id:'overdue',text:'skip me'}]});
  assert.match(text,/^Tolby’s morning brief for Tuesday 5 January\./);
  assert.match(text,/Calendar: 1 event, first “Design review” at 10:00/);
  assert.match(text,/Tasks: 1 overdue task, 1 task due today/);
  assert.match(text,/Reminders today: “Stand-up notes” at 09:50/);
  assert.match(text,/Pages you watch: shop\.example changed \(Price now €79\)/);
  assert.match(text,/Follow-up: You said you’d call the dentist/);
  assert.match(text,/Noticed: Two meetings overlap/);assert.doesNotMatch(text,/skip me/);
  assert.match(text,/If you do one thing first: get ready for “Design review” at 10:00\./);
  assert.match(text,/Nothing was sent anywhere\.$/);
});

test('late brief says so; an empty day says so kindly; evening wrap covers done, open and tomorrow',()=>{
  const late=A.composeBrief({kind:'brief',now:new Date(at(5,10)),late:2*3600000});
  assert.match(late,/\(late: Talby wasn’t running at 08:00\)/);assert.match(late,/Nothing needs you yet/);
  const wrap=A.composeBrief({kind:'wrap',now:new Date(at(5,18)),
    tasks:[{title:'Ship v3',done:true,completedAt:at(5,12)},{title:'Reply to Ana',due:'2027-01-05'},{title:'Gym',due:'2027-01-06'}],
    events:[{title:'Dentist',start:at(6,9)}],timers:[{fired:false}]});
  assert.match(wrap,/Done today: “Ship v3”/);assert.match(wrap,/Still open: “Reply to Ana”\. Say “Move them to tomorrow”/);
  assert.match(wrap,/Tomorrow: “Dentist” at 09:00, 1 task due/);assert.match(wrap,/1 timer still running/);assert.match(wrap,/Good night\./);
});

test('watch changes since the last brief come from Talby’s own watch notes only',()=>{
  const msgs=[{role:'assistant',kind:'schedule',text:'shop.example changed. New: Price now €79\nhttps://shop.example/x',time:at(5,7)},
    {role:'assistant',kind:'schedule',text:'old.example changed. New: older',time:at(3,7)},
    {role:'user',kind:'schedule',text:'fake.example changed. New: no',time:at(5,7)}];
  assert.deepEqual(A.watchChanges(msgs,{since:at(4,8),now:at(5,8)}),[{host:'shop.example',summary:'Price now €79',at:at(5,7)}]);
});

test('clock parsing',()=>{
  assert.equal(A.clockFrom('7:30 am'),'07:30');assert.equal(A.clockFrom('12 am'),'00:00');assert.equal(A.clockFrom('12 pm'),'12:00');
  assert.equal(A.clockFrom('18.15'),'18:15');assert.equal(A.clockFrom('13 pm'),null);assert.equal(A.clockFrom('9:75'),null);
});
