'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const rm=require('../src/core/remind-moment.cjs'),{RuleWatch,cleanRules,toldMessage,addedMessage}=require('../src/core/rules.cjs');
const {validateCalendarStep,parseICS,eventsBetween}=require('../src/core/ics-calendar.cjs'),{restoreQuestion}=require('../src/core/interaction.cjs');
const {parseClockReminder}=require('../src/core/everyday-commands.cjs');
const MIN=60000,tuesday=new Date(2026,11,22,10,0),read=(t,now=tuesday)=>interpretRequest(t,{now:now.getTime()});

test('a reminder with no time asks once, in the person’s own words, and a short answer is enough (CAT-A418)',t=>{
  // Set at midday: before dawn “tomorrow at nine” rightly asks which morning is meant, and this is about other things.
  t.mock.timers.enable({apis:['Date'],now:new Date(2026,11,2,12,0,0).getTime()});
  for(const t of ['Remind me to call Sara','Don’t let me forget to call Sara','Set a reminder to call Sara','I need to remember to call Sara','Remember to call Sara']){
    const got=read(t);assert.equal(got.type,'clarify',t);assert.match(got.message,/^When should I remind you to call Sara\?/);assert.deepEqual(got.clarification,{kind:'timer',slots:{reminder:'call Sara'}});}
  const answer=t=>rm.answerWhen(t,'call Sara',words=>read(words));
  assert.equal(answer('ten minutes').seconds,600);assert.equal(answer('in an hour').seconds,3600);assert.match(answer('at 11:30 am').label,/^call Sara \(.*11:30\)$/);
  assert.match(answer('tomorrow morning').label,/^call Sara \(.*09:00\)$/);assert.match(answer('Friday').label,/^call Sara \(.*09:00\)$/);
  assert.deepEqual(answer('when I get back').rule,{on:'back',tell:'call Sara',every:false});
  assert.equal(answer('a purple elephant'),null);assert.equal(answer(''),null);
  const kept=restoreQuestion({conversationId:'c',kind:'timer',scope:'s',taskId:'t',question:'q',answered:false,slots:{reminder:'call Sara',other:1}},'c');assert.deepEqual(kept.slots,{reminder:'call Sara'});
});
test('moments of the day and named days get a time that is said back',()=>{
  const at=t=>{const got=rm.parseMoment(t,w=>({type:'timer',said:w}),tuesday);return got?.said;};
  assert.equal(at('Remind me after lunch to call the Bank'),'Remind me at 2 pm to call the Bank');
  assert.equal(at('remind me to lock up before I go to bed'),'Remind me at 10 pm to lock up');
  assert.equal(at('remind me on friday to pay rent'),'Remind me on Friday at 9 am to pay rent');
  assert.equal(at('remind me this weekend to clean'),'Remind me on Saturday at 10 am to clean');
  assert.equal(at('remind me next week to pay rent'),'Remind me on Monday at 9 am to pay rent');
  assert.equal(at('remind me in three days to pay rent'),'Remind me on Friday at 9 am to pay rent');
  assert.equal(at('remind me later to stretch'),'Remind me in 120 minutes to stretch');
  assert.equal(rm.parseMoment('remind me later to stretch',w=>({type:'timer',said:w}),new Date(2026,11,22,22,30)).said,'Remind me tomorrow at 9 am to stretch');
  // Further off than a reminder can be: the older, honest answer stays.
  assert.equal(at('remind me in two weeks to pay rent'),undefined);
  // A time that was said is never replaced by a default.
  assert.equal(at('remind me on friday at 4 to call after lunch'),undefined);
});
test('“at 5”, asked in the evening, is five in the afternoon; a night owl’s “at 1” is tonight',()=>{
  const at=(t,h)=>parseClockReminder(t,new Date(2026,11,22,h,0)).label;
  assert.equal(at('remind me at 5 to call mum',18),'call mum (tomorrow 17:00)');assert.equal(at('remind me at 5 to call mum',10),'call mum (17:00)');
  assert.equal(at('remind me at 1 to sleep',23),'sleep (01:00)');assert.equal(at('remind me at 5 am to call mum',18),'call mum (tomorrow 05:00)');assert.equal(at('remind me at 05:00 to call mum',18),'call mum (tomorrow 05:00)');
});
test('leaving can’t be seen coming, and a question stays a question',()=>{
  assert.match(read('Remind me before I leave to take my keys').message,/^I can’t see that coming, so give me a time to remind you to take my keys\./);
  for(const t of ['tell me a joke','what are my reminders','remind me every hour to drink water','remind me to call mum in five minutes'])assert.notEqual(read(t).type,'clarify',t);
  assert.equal(read('remind me what 12 times 12 is').type,read('what 12 times 12 is').type);
});
test('“when I’m back” waits for a real absence, says welcome back, and happens once',()=>{
  for(const t of ['Remind me when I get back to call mum','When I’m back, remind me to call mum','Remind me to call mum when I get home','Remind me to call mum when I’m back from lunch']){
    const got=read(t);assert.deepEqual(got.rule,{on:'back',tell:'call mum',every:false},t);}
  assert.equal(read('when I’m back online tell me').rule.on,'online');assert.equal(read('whenever I’m back, play music').rule.every,true);
  const rule={id:'a',on:'back',tell:'call mum',every:false},w=new RuleWatch();assert.deepEqual(cleanRules([rule]),[rule]);
  assert.equal(w.back([rule],1000).length,0);assert.equal(w.back([rule],4*MIN).length,0);assert.equal(w.back([rule],0).length,0,'four minutes of reading is not away');
  assert.equal(w.back([rule],6*MIN).length,0);assert.equal(w.back([rule],500).length,1);assert.equal(w.back([rule],500).length,0);
  w.leave();assert.equal(w.back([rule],500).length,1,'after a lock');
  assert.equal(toldMessage(rule),'Welcome back. You wanted a reminder: call mum.');assert.equal(addedMessage(rule),'When you’re back at this PC, I’ll remind you: call mum.');
});
test('reminders about meetings are read whichever way round they are said',()=>{
  const got=t=>{const {type,op,...rest}=read(t);assert.equal(type+op,'calendarremind',t);return rest;};
  assert.deepEqual(got('Remind me half an hour before my meeting to print the Slides'),{edge:'start',lead:30,tell:'print the Slides'});
  assert.deepEqual(got('Tell me 10 minutes before my next meeting'),{edge:'start',lead:10,next:true});
  assert.deepEqual(got('Remind me to call Alex when this meeting ends'),{edge:'end',lead:0,tell:'call Alex'});
  assert.deepEqual(got('Remind me before my call with Sam to eat'),{edge:'start',lead:10,title:'sam',tell:'eat'});
  assert.deepEqual(got('Remind me about the design review meeting'),{edge:'start',lead:10,title:'design review'});
  assert.throws(()=>validateCalendarStep({type:'calendar',op:'remind',edge:'middle',lead:5}));assert.throws(()=>validateCalendarStep({type:'calendar',op:'remind',edge:'start',lead:5000}));
});
const now=tuesday.getTime(),ev=(title,from,to,more={})=>({title,start:now+from*MIN,end:now+to*MIN,allDay:false,...more});
test('the right meeting: the next one before, the running one after; too late is said now',()=>{
  const list=[ev('Standup',-20,10),ev('Budget',60,120),ev('Lunch',30,90,{free:true}),ev('Review',1500,1530)];
  assert.equal(rm.pickEvent(list,{edge:'start',lead:10},now).at,now+50*MIN);assert.equal(rm.pickEvent(list,{edge:'end',lead:0},now).event.title,'Standup');
  assert.equal(rm.pickEvent(list,{edge:'end',lead:0,next:true},now).event.title,'Budget');assert.equal(rm.pickEvent(list,{edge:'start',lead:10,title:'review'},now).event.title,'Review');
  const late=rm.pickEvent([ev('Budget',4,60)],{edge:'start',lead:10},now);assert.equal(rm.soonMessage(late.soon,{tell:'print the slides'},now),'Budget starts in 4 minutes, so here it is now: print the slides.');
  assert.deepEqual(rm.pickEvent([],{edge:'start',lead:10},now),{});
  const m={title:'Budget',edge:'start',lead:10,tell:'print my slides'};
  assert.equal(rm.meetingLabel(m,now+50*MIN,now),'print my slides (10 minutes before Budget, 10:50)');assert.equal(rm.meetingLabel({...m,tell:undefined},now+50*MIN,now),'10 minutes before Budget (10:50)');
  assert.equal(rm.meetingMessage(m,list[1],now+50*MIN,now),'I’ll remind you to print your slides 10 minutes before Budget, at 10:50. If it moves, so does the reminder.');
});
test('when the meeting moves, the reminder moves; an empty calendar or next week’s meeting changes nothing',()=>{
  const kept={title:'Budget',start:now+60*MIN,end:now+120*MIN,edge:'start',lead:10,uid:'b'};
  assert.equal(rm.moved(kept,[ev('Budget',60,120,{uid:'b'})],now),null);assert.equal(rm.moved(kept,[],now),null);assert.equal(rm.moved(kept,[ev('Other',90,120,{uid:'x'})],now),null);
  const got=rm.moved(kept,[ev('Budget',180,240,{uid:'b'})],now);assert.equal(got.at,now+170*MIN);assert.equal(rm.movedMessage(got,got.at,now),'Budget moved to 13:00, so your reminder moved too: 12:50.');
  assert.equal(rm.moved(kept,[ev('Budget',60+7*1440,120+7*1440,{uid:'b',repeats:true})],now),null,'next week’s occurrence');
  assert.equal(rm.moved(kept,[ev('Budget',90,150,{uid:'b',repeats:true,usual:now+60*MIN})],now).at,now+80*MIN);
  const end={...kept,edge:'end',lead:0};assert.equal(rm.moved(end,[ev('Budget',60,120,{uid:'b'})],now),null);
  const longer=rm.moved(end,[ev('Budget',60,150,{uid:'b'})],now);assert.equal(rm.movedMessage(longer,longer.at,now),'Budget now ends at 12:30, so your reminder moved too: 12:30.');
  assert.equal(rm.cleanMeeting({title:'x',start:'soon',edge:'start',lead:1}),null);assert.deepEqual(rm.cleanMeeting(kept),kept);
  const z=ms=>new Date(ms).toISOString().replace(/[-:]|\.\d+/g,''),ics=parseICS(`BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:q1\nSUMMARY:Budget\nDTSTART:${z(now)}\nDTEND:${z(now+MIN)}\nEND:VEVENT\nEND:VCALENDAR`);
  assert.equal(eventsBetween(ics,now-1,now+MIN,{ids:true})[0].uid,'q1');assert.equal('uid' in eventsBetween(ics,now-1,now+MIN)[0],false);
});
test('the answer names the time first, then what',()=>{
  const at=(label,seconds)=>rm.setMessage({label,seconds},now);
  assert.equal(at('call Alex',1200),'I’ll remind you at 10:20, in 20 minutes: call Alex.');assert.equal(at('stretch',5400),'I’ll remind you at 11:30, in 1 hour and 30 minutes: stretch.');
  assert.equal(at('take my pills (tomorrow 09:00)',82800),'I’ll remind you tomorrow at 09:00: take your pills.');assert.equal(at('pay rent (Friday 9:00 AM)',9e4),'I’ll remind you on Friday at 9:00 AM: pay rent.');
  assert.equal(at('Reminder (18:00)',28800),'I’ll remind you at 18:00.');assert.equal(at('look up',30),'I’ll remind you in 30 seconds: look up.');
});
test('“this” gets the name of the page or document in front, and only an exact page is kept',()=>{
  assert.deepEqual(rm.windowName('(3) Cheap flights to Rome and 4 more pages - Personal - Microsoft\u200b Edge'),{name:'Cheap flights to Rome',web:true});
  assert.deepEqual(rm.windowName('*Budget 2027.xlsx - Excel'),{name:'Budget 2027.xlsx',web:false});
  assert.deepEqual(rm.windowName('Untitled - Notepad','Notepad'),{name:'the Notepad window',web:false});assert.equal(rm.windowName('New Tab - Google Chrome','Chrome').name,'the Chrome window');
  assert.equal(rm.nameThis('this (tomorrow 09:00)','Cheap flights'),'Cheap flights (tomorrow 09:00)');assert.equal(rm.nameThis('read this article','Cheap flights'),'read “Cheap flights”');
  for(const t of ['this','it (tomorrow 09:00)','finish this','reply to this email'])assert.equal(rm.wantsThis(t),true,t);
  for(const t of ['call mum','this is a test','do it all','buy this and that'])assert.equal(rm.wantsThis(t),false,t);
  const pages=[{title:'Cheap flights',url:'https://a.example/1',at:1},{title:'Cheap flights',url:'https://a.example/2',at:5},{title:'Cheap flights to Oslo',url:'https://a.example/3',at:9},{title:'Bad',url:'file:///c',at:9}];
  assert.equal(rm.pageFor('Cheap flights',pages),'https://a.example/2');assert.equal(rm.pageFor('Cheap',pages),null);assert.equal(rm.pageFor('Bad',pages),null);
  assert.equal(rm.cleanAbout({name:'x',url:'javascript:alert(1)'}),null);assert.deepEqual(rm.cleanAbout({name:'x',url:'https://a.example/',y:1}),{name:'x',url:'https://a.example/'});
  assert.match('Open it',rm.OPEN_IT);assert.doesNotMatch('Open it in Word',rm.OPEN_IT);
});
test('between 4 and 6 a.m. “remind me about this tomorrow” says which morning can be set',t=>{
  t.mock.timers.enable({apis:['Date'],now:new Date(2026,11,2,4,30,0).getTime()});
  assert.match(require('../src/core/intent.cjs').parseIntent('Remind me about this tomorrow').message,/^Before dawn.*“Remind me at .+ about this”/);
});
