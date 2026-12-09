'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const c=require('../src/core/ics-calendar.cjs');
const {parseIntent}=require('../src/core/intent.cjs');

const ICS=['BEGIN:VCALENDAR','VERSION:2.0',
 'BEGIN:VEVENT','UID:standup','DTSTART;TZID=Europe/Athens:20261207T093000','DTEND;TZID=Europe/Athens:20261207T094500','RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR','EXDATE;TZID=Europe/Athens:20261210T093000','SUMMARY:Team standup','BEGIN:VALARM','SUMMARY:ignore me','END:VALARM','END:VEVENT',
 'BEGIN:VEVENT','UID:standup','RECURRENCE-ID;TZID=Europe/Athens:20261211T093000','DTSTART;TZID=Europe/Athens:20261211T110000','DTEND;TZID=Europe/Athens:20261211T111500','SUMMARY:Team standup (moved)','END:VEVENT',
 'BEGIN:VEVENT','UID:lunch','DTSTART:20261209T110000Z','DTEND:20261209T120000Z','SUMMARY:Lunch with Anna','LOCATION:Café Roma\\, Athens','END:VEVENT',
 'BEGIN:VEVENT','UID:bday','DTSTART;VALUE=DATE:20261209','DTEND;VALUE=DATE:20261210','SUMMARY:Mike’s birthday','RRULE:FREQ=YEARLY','END:VEVENT',
 'BEGIN:VEVENT','UID:gone','DTSTART:20261209T150000Z','DTEND:20261209T160000Z','STATUS:CANCELLED','SUMMARY:Cancelled call','END:VEVENT',
 'BEGIN:VEVENT','UID:long','DTSTART:20261209T160000Z','DURATION:PT1H30M','SUMMARY:Design review with a very long','  title that folds','END:VEVENT',
 'END:VCALENDAR'].join('\r\n');
const evs=c.parseICS(ICS);
const ms=(iso)=>Date.parse(iso);

test('a pasted private calendar link is recognised; other links are not',()=>{
  assert.equal(c.feedUrl('https://calendar.google.com/calendar/ical/me%40gmail.com/private-abc123/basic.ics'),'https://calendar.google.com/calendar/ical/me%40gmail.com/private-abc123/basic.ics');
  assert.equal(c.feedUrl('webcal://p01-caldav.icloud.com/published/2/ABC'),'https://p01-caldav.icloud.com/published/2/ABC');
  assert.ok(c.feedUrl('https://outlook.live.com/owa/calendar/00000000-0000/abc/cid-1/calendar.ics'));
  assert.equal(c.feedUrl('https://calendar.google.com/calendar/u/0/r'),null);
  assert.equal(c.feedUrl('http://example.com/cal.ics'),null);
  assert.equal(c.feedUrl('https://user:pw@example.com/cal.ics'),null);
  assert.equal(c.feedLabel('https://calendar.google.com/calendar/ical/x/basic.ics'),'Google Calendar');
});
test('calendar questions route to the calendar reader',()=>{
  const cases={'What’s on my calendar today?':{op:'list',span:'today'},'What meetings do I have tomorrow':{op:'list',span:'tomorrow'},'Check my calendar for this week':{op:'list',span:'week'},
    'When is my next meeting?':{op:'list',span:'next'},'Am I free this afternoon?':{op:'list',span:'today'},'Connect my calendar':{op:'connect'},'Disconnect my calendar':{op:'disconnect'},'Do I have any meetings today?':{op:'list',span:'today'}};
  for(const [t,want] of Object.entries(cases))assert.deepEqual(parseIntent(t),{type:'calendar',...want},t);
  assert.deepEqual(parseIntent('Open Google Calendar').type,'website');
});
test('events are read with time zones, repeats, skipped and moved days, cancellations and all-day events',()=>{
  // Wednesday 9 Dec 2026 in Athens (UTC+2).
  const day=c.eventsBetween(evs,ms('2026-12-08T22:00:00Z'),ms('2026-12-09T22:00:00Z'));
  assert.deepEqual(day.map(e=>[e.title,e.allDay?'all':new Date(e.start).toISOString()]),[
    ['Mike’s birthday','all'],['Team standup','2026-12-09T07:30:00.000Z'],['Lunch with Anna','2026-12-09T11:00:00.000Z'],['Design review with a very long title that folds','2026-12-09T16:00:00.000Z']]);
  assert.equal(day[2].location,'Café Roma, Athens');
  assert.equal(day[3].end-day[3].start,90*60000);
  const thu=c.eventsBetween(evs,ms('2026-12-09T22:00:00Z'),ms('2026-12-10T22:00:00Z'));
  assert.ok(!thu.some(e=>/standup/.test(e.title)),'EXDATE skips Thursday');
  const fri=c.eventsBetween(evs,ms('2026-12-10T22:00:00Z'),ms('2026-12-11T22:00:00Z'));
  assert.deepEqual(fri.map(e=>[e.title,new Date(e.start).toISOString()]),[['Team standup (moved)','2026-12-11T09:00:00.000Z']]);
  const sat=c.eventsBetween(evs,ms('2026-12-11T22:00:00Z'),ms('2026-12-12T22:00:00Z'));assert.equal(sat.length,0,'weekdays only');
  // Summer time: the 09:30 Athens standup is 06:30 UTC in June.
  const june=c.eventsBetween(evs,ms('2027-06-06T21:00:00Z'),ms('2027-06-07T21:00:00Z'));
  assert.equal(new Date(june.find(e=>/standup/.test(e.title)).start).toISOString(),'2027-06-07T06:30:00.000Z');
  assert.ok(c.eventsBetween(evs,ms('2027-12-08T22:00:00Z'),ms('2027-12-09T22:00:00Z')).some(e=>e.title==='Mike’s birthday'),'yearly repeat');
});
test('answers read like a person would say them',()=>{
  const now=new Date(2026,11,9,8,0);
  const today=c.calendarAnswer(evs,'today',now);
  assert.match(today,/^You have \d events today:\nAll day · Mike’s birthday\n/);
  assert.match(today,/Lunch with Anna \(Café Roma, Athens\)/);
  assert.doesNotMatch(today,/Cancelled call/);
  assert.match(c.calendarAnswer(evs,'next',now),/^Your next event is /);
  assert.equal(c.calendarAnswer([], 'tomorrow',now),'Your calendar is clear tomorrow.');
  assert.match(c.calendarAnswer(evs,'week',now),/^You have \d+ events in the next 7 days:\n/);
});
test('a broken or reset link explains what to do',async()=>{
  await assert.rejects(c.fetchFeed('https://x.example/a.ics',{fetch:async()=>({ok:false,status:404,text:async()=>''})}),/no longer works/);
  await assert.rejects(c.fetchFeed('https://x.example/a.ics',{fetch:async()=>({ok:true,status:200,text:async()=>'<html>'})}),/didn’t return a calendar/);
  assert.match(await c.fetchFeed('https://x.example/a.ics',{fetch:async()=>({ok:true,status:200,text:async()=>ICS})}),/^BEGIN:VCALENDAR/);
});
test('the daily briefing includes today’s events once a calendar is connected',()=>{
  const {buildBriefing}=require('../src/core/planning.cjs');
  const with_=buildBriefing({now:new Date(2026,11,9,8),calendar:'Calendar: you have 1 event today:\n09:30–09:45 · Team standup'});
  assert.match(with_,/Calendar: you have 1 event today/);assert.match(with_,/Email isn’t connected yet/);assert.doesNotMatch(with_,/Calendar and email aren’t connected/);
  assert.match(buildBriefing({now:new Date(2026,11,9,8)}),/Calendar and email aren’t connected yet/);
});
test('free time and clashes are worked out from the same events',()=>{
  const ics=['BEGIN:VCALENDAR','BEGIN:VEVENT','UID:a','DTSTART:20261210T090000','DTEND:20261210T103000','SUMMARY:Planning','END:VEVENT',
    'BEGIN:VEVENT','UID:b','DTSTART:20261210T100000','DTEND:20261210T110000','SUMMARY:Dentist','END:VEVENT',
    'BEGIN:VEVENT','UID:c','DTSTART:20261210T140000','DTEND:20261210T174500','SUMMARY:Workshop','END:VEVENT','END:VCALENDAR'].join('\n');
  const ev=c.parseICS(ics),now=new Date(2026,11,9,20,0);
  assert.equal(c.freeAnswer(ev,'tomorrow',now),'Free between 9:00 and 18:00 (30 minutes or more):\nTomorrow: 11:00–14:00');
  assert.match(c.freeAnswer(ev,'today',now),/working day is over/);
  assert.match(c.conflictsAnswer(ev,'week',now),/^1 clash in the next 7 days:\n.*Planning \(09:00–10:30\) overlaps Dentist \(10:00–11:00\)/);
  assert.equal(c.conflictsAnswer([],'today',now),'No overlapping events today.');
  for(const [t,op] of [['When am I free tomorrow?','free'],['Do I have any overlapping events?','conflicts'],['Am I double booked?','conflicts']])assert.equal(parseIntent(t).op,op,t);
});
