'use strict';
// Everyday words for Tolby and the calendar (CAT-A406).
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs'),{everyday,talking}=require('../src/core/tolby-everyday.cjs'),np=require('../src/core/nudge-policy.cjs'),agent=require('../src/core/tolby-agent.cjs'),C=require('../src/core/ics-calendar.cjs');
const now=new Date(2026,11,22,10,0).getTime(),read=(text,messages=[])=>interpretRequest(text,{messages,now}),short=i=>[i.type,i.topic||i.op,i.span].filter(Boolean).join(':');
const same=(want,list)=>{for(const text of list.split('|'))assert.equal(short(read(text)),want,text);};
test('the day, the week and the calendar, the way people ask',()=>{
  same('briefing','How does my day look?|How’s my day looking?|Give me a rundown of my day|What’s the plan for today?|Walk me through my day|Tell me about my day|How busy am I today?|What’s on for today?');
  same('calendar:list:week','How’s my week looking?|What does my week look like?|What do I have going on this week?|How busy is this week?');
  same('calendar:list:tomorrow','What do I have going on tomorrow?|How’s tomorrow looking?|Do I have anything on tomorrow?|When’s my first meeting tomorrow?|Is my calendar full tomorrow?|What have I got tomorrow?');
  same('calendar:list:next','How long until my next meeting?|How much time do I have before my next meeting?|When does my next meeting start?|How long till my next call?');
  same('calendar:free:today','Do I have time for lunch?');same('calendar:conflicts:week','Do any of my meetings clash?|Is anything clashing this week?');
  same('calendar:invitations:week','Which invitations haven’t I answered?|Do I have any invitations?|Any invites waiting for me?|Are there invitations I haven’t replied to?');
  same('calendar:moved:week','Did any of my meetings move?|Were any meetings rescheduled this week?|Has my standup moved?|Did my 1:1 get moved?');
});
test('what matters now, without saying Tolby',()=>{
  same('help:tolby-missed','Anything urgent?|What needs my attention?|Did I forget anything?|What am I missing?|Anything new?|Fill me in|Is there anything I need to deal with today?|Have I missed anything important?|What do I need to know today?');
  same('help:tolby-next','What’s next?|Whats coming up?|What’s up next?');same('task:prioritize','What should I focus on?|What should I tackle first?|What’s the most important thing today?');
  same('help:tolby-why','Why are you telling me this?');same('help:tolby-feedback','That’s not helpful');same('help:tolby-level','Turn Tolby off');
});
test('in the middle of a conversation an open question stays in it; a clear one does not',()=>{
  const chat=(at,kind='ai')=>[{role:'user',text:'How do I bake bread?',kind,time:at},{role:'assistant',text:'First mix flour and water.',kind,time:at}];
  for(const text of ['What’s next?','Anything new?','What am I missing?','That’s not helpful','Keep me posted on SpaceX'])assert.equal(read(text,chat(now-60000)).type,'ai',text);
  assert.equal(short(read('Leave me alone until 3',chat(now-60000))),'help:tolby-quiet');
  assert.equal(short(read('What’s next?',chat(now-3600000))),'help:tolby-next','an hour later it is about your day again');
  assert.equal(short(read('What’s next?',chat(now-60000,'timer'))),'help:tolby-next');assert.equal(talking([]),false);assert.equal(talking(null),false);
  assert.equal(interpretRequest('What’s next?',{messages:[],now,pending:true}).type,'ai','an answer to Talby’s own question is not taken over');
});
test('peace and quiet: a time, a while, or none; a bare “until 3” is the next three o’clock',()=>{
  const until=(text,at=now)=>{const m=/^(?:Tolby, )(.*)$/.exec(everyday(text,{now:at})||'');assert.ok(m,text);return new Date(np.parseQuiet('Tolby, '+m[1],at).until);},hm=d=>d.getDate()+' '+d.getHours()+':'+String(d.getMinutes()).padStart(2,'0');
  for(const [text,want] of [['Don’t bother me for an hour','22 11:00'],['Leave me alone until 3','22 15:00'],['Leave me alone','22 12:00'],['Do not disturb me for 45 minutes','22 10:45'],['Don’t disturb me for the next 2 hours','22 12:00'],['Please leave me alone for a bit','22 11:00'],['Stop bothering me today','23 8:00'],['Do not disturb until tomorrow','23 8:00'],['Don’t interrupt me until lunch','22 12:00'],['I’m on a call until 5:30','22 17:30'],['I’m busy until 11','22 11:00']])assert.equal(hm(until(text)),want,text);
  assert.equal(hm(until('Don’t interrupt me until lunch',new Date(2026,11,22,13).getTime())),'22 15:00');
  assert.equal(new Date(np.parseQuiet('Tolby, quiet until 3',new Date(2026,11,22,1).getTime()).until).getHours(),3,'at one in the night, three is three');
  assert.equal(read('You can talk again').until,0);
});
test('the morning brief: every weekday is weekdays only, and a new time keeps the days',()=>{
  const rule=text=>{const i=read(text);assert.equal(i.text,'Tolby morning brief',text);return i.rule.freq+' '+i.rule.time;};
  assert.equal(rule('Brief me every weekday at 8'),'weekdays 08:00');assert.equal(rule('Every weekday at 8, brief me'),'weekdays 08:00');assert.equal(rule('Send me a summary every morning'),'daily 08:00');
  assert.equal(rule('Give me a briefing every weekday at 7:15'),'weekdays 07:15');assert.equal(rule('Every weekday give me a summary'),'weekdays 08:00');assert.equal(rule('Send me a daily summary at 7'),'daily 07:00');assert.equal(rule('Brief me every day at 8'),'daily 08:00');
  assert.equal(short(read('Stop briefing me')),'schedule:stop');
  const move=read('Move my morning brief to 9'),kept=agent.keepDays(move,[{text:'Tolby morning brief',rule:{freq:'weekdays',time:'08:00'}}]);
  assert.deepEqual(kept,{type:'schedule',op:'add',text:'Tolby morning brief',rule:{freq:'weekdays',time:'09:00'}});assert.deepEqual(agent.keepDays(move,[]).rule,{freq:'daily',time:'09:00'});assert.equal(agent.keepDays(move,[]).match,undefined);
});
test('nothing else is taken over',()=>{
  for(const text of ['Leave me alone by Green Day lyrics','What’s next in the recipe?','How does my day job affect taxes?','Don’t disturb my files','Did any of my files move?','Keep me posted on my order','Keep me posted on this','What did I miss in the lecture?','I’m in a meeting with my boss tomorrow','Not now'])assert.equal(read(text).type,'ai',text);
  assert.equal(short(read('Move my brief to Documents')),'files:move');assert.equal(short(read('Move brief to 9 folder')),'files:move');assert.equal(read('Turn on do not disturb').type,'system');assert.equal(read('What’s new in Windows 11?').type,'news');assert.equal(short(read('Be quiet')),'speak:stop');assert.equal(read('How much time is left?').type,'timer-list');
});
test('invitations and moved meetings are answered in one look, and honestly when the link cannot tell',()=>{
  const day=new Date(now),me='ada@gmail.com',ev=(uid,title,from,...more)=>['BEGIN:VEVENT','UID:'+uid,'SUMMARY:'+title,'DTSTART:'+from,'DURATION:PT30M',...more,'END:VEVENT'].join('\r\n'),ask='ATTENDEE;PARTSTAT=NEEDS-ACTION:mailto:'+me;
  const e=C.parseICS(['BEGIN:VCALENDAR',ev('1','Budget review','20261223T100000',ask),ev('2','Choir','20261201T190000','RRULE:FREQ=WEEKLY',ask),ev('3','Standup','20261201T093000','RRULE:FREQ=DAILY'),ev('3','Standup','20261224T110000','RECURRENCE-ID:20261224T093000'),'END:VCALENDAR'].join('\r\n'),me);
  const said=C.invitationsAnswer(e,true,day);assert.match(said,/^2 invitations are waiting for your answer:/);assert.equal(said.match(/Choir/g).length,1);assert.match(said,/Wednesday,? 23 December · 10:00–10:30 · Budget review/);
  assert.match(C.invitationsAnswer([],true,day),/^You have answered every invitation/);assert.match(C.invitationsAnswer(e,false,day),/doesn’t say which invitations you answered/);
  assert.match(C.movedAnswer(e,day),/^1 repeating meeting has moved in the next 7 days:\nStandup: Thursday,? 24 December at 11:00, usually 09:30$/);assert.match(C.movedAnswer([],day),/^None of your repeating meetings has moved/);
});
test('looking for everyday words takes no time',()=>{const from=performance.now();for(let i=0;i<2000;i++)everyday('please tell me something quite different number '+i,{now});assert.ok(performance.now()-from<400,'2,000 sentences in '+Math.round(performance.now()-from)+' ms');});
