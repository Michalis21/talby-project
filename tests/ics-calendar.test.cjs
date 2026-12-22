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

// ---- Adding an event (opens a filled-in event for the person to save) ----
{
  const {parseAddEvent,addEventLinks,describeNewEvent,validateCalendarStep}=require('../src/core/ics-calendar.cjs');
  const {parseIntent}=require('../src/core/intent.cjs');
  const wed=new Date(2026,11,9,8,0);// Wednesday 9 December 2026, 08:00
  const add=s=>parseAddEvent(s.toLowerCase(),wed,s);
  test('Early 24-hour times survive calendar parsing and ICS export',()=>{
    const step=add('Add Talby smoke event on 14 December at 01:00 for 30 minutes to my calendar');
    assert.equal(step.time,'01:00');
    const event=addEventLinks(step,'');
    assert.equal(event.startAt.getTime(),new Date(2026,11,14,1).getTime());
    const from=event.startAt.getTime(),to=event.endAt.getTime();
    assert.equal(c.eventsBetween(c.parseICS(event.ics),from,to)[0].start,from);
    const feed=require('node:fs').readFileSync(require.resolve('./fixtures/talby-test-calendar.ics'),'utf8');
    const utc=Date.UTC(2026,11,13,23);
    const clock=new Date(utc).toLocaleTimeString('en-GB',{hourCycle:'h23',hour:'2-digit',minute:'2-digit'});
    const day=new Date(utc).getDate();
    const meeting=addEventLinks(add(`Add test on ${day} December at ${clock} to my calendar`),'');
    assert.equal(c.eventsBetween(c.parseICS(feed),+meeting.startAt,+meeting.endAt)[0].start,utc);
    assert.equal(add('Schedule a meeting tomorrow from 06:30 to 07:00').minutes,30);
    assert.equal(add('Schedule a meeting tomorrow at 01:00 pm').time,'13:00');
  });
  test('“Add lunch with Sara tomorrow at 1 PM to my calendar” fills name, day, time and a one-hour default',()=>{
    assert.deepEqual(add('Add lunch with Sara tomorrow at 1 PM to my calendar'),{type:'calendar',op:'add',title:'Lunch with Sara',date:'2026-12-10',time:'13:00',minutes:60});
  });
  test('Weekdays, durations, ranges, dates and all-day events',()=>{
    assert.deepEqual(add('Schedule a meeting with the design team on Friday at 3 for 30 minutes'),{type:'calendar',op:'add',title:'Meeting with the design team',date:'2026-12-11',time:'15:00',minutes:30});
    assert.deepEqual(add('Book an appointment called Haircut next Tuesday from 4 to 5:30'),{type:'calendar',op:'add',title:'Haircut',date:'2026-12-15',time:'16:00',minutes:90});
    assert.deepEqual(add('Put dentist on 15 December at 10:30 am in my calendar'),{type:'calendar',op:'add',title:'Dentist',date:'2026-12-15',time:'10:30',minutes:60});
    assert.deepEqual(add('Add Mum’s birthday on 20 December to my calendar'),{type:'calendar',op:'add',title:'Mum’s birthday',date:'2026-12-20'});
    assert.equal(add('Add yoga on 3 March at 7 pm to my calendar').date,'2027-03-03','a past date this year means next year');
    assert.equal(add('Add a meeting tomorrow afternoon').time,'15:00');
    assert.equal(add('Set up a call with Alex tomorrow at 4').time,'16:00','a bare 4 means the afternoon');
    assert.equal(add('Add yoga on Wednesday at 7 am to my calendar').date,'2026-12-16','a time already past today moves to next week');
    assert.equal(add('Add standup at 7 am to my calendar').date,'2026-12-10','a time already past today with no day means tomorrow');
    assert.equal(add('Add lunch with Sara for an hour and a half tomorrow at 1 to my calendar').minutes,90);
  });
  test('No day or time asks when; impossible dates are refused',()=>{
    assert.equal(add('Schedule a meeting').type,'clarify');
    assert.match(add('Add party on 31 February to my calendar').message,/doesn’t exist/);
  });
  test('Everyday phrases that aren’t events stay out',()=>{
    assert.notEqual(parseIntent('Make a call to Mom').type,'calendar');
    assert.equal(parseIntent('Add milk to my shopping list').type,'task');
    assert.equal(parseIntent('add calendar').op,'connect');
    assert.equal(parseIntent('Add lunch with Sara tomorrow at 1 PM to my calendar').op,'add');
  });
  test('Google and Outlook links open a pre-filled event; others get a valid .ics',()=>{
    const step={type:'calendar',op:'add',title:'Lunch, with Sara',date:'2026-12-10',time:'13:00',minutes:60};
    const g=new URL(addEventLinks(step,'https://calendar.google.com/calendar/ical/x/private-abc/basic.ics').web);
    assert.equal(g.origin+g.pathname,'https://calendar.google.com/calendar/render');assert.equal(g.searchParams.get('action'),'TEMPLATE');assert.equal(g.searchParams.get('text'),'Lunch, with Sara');assert.match(g.searchParams.get('dates'),/^\d{8}T\d{6}Z\/\d{8}T\d{6}Z$/);
    assert.equal(new URL(addEventLinks(step,'https://outlook.office365.com/owa/calendar/x/reachcalendar.ics').web).origin,'https://outlook.office.com');
    assert.equal(new URL(addEventLinks(step,'https://outlook.live.com/owa/calendar/x/calendar.ics').web).origin,'https://outlook.live.com');
    const other=addEventLinks(step,'https://p01-caldav.icloud.com/x.ics');assert.equal(other.web,null);
    assert.match(other.ics,/^BEGIN:VCALENDAR\r\n/);assert.match(other.ics,/SUMMARY:Lunch\\, with Sara\r\n/);assert.match(other.ics,/DTSTART:\d{8}T\d{6}Z/);
    const day=addEventLinks({type:'calendar',op:'add',title:'Holiday',date:'2026-12-24'},'');assert.match(day.ics,/DTSTART;VALUE=DATE:20261224\r\nDTEND;VALUE=DATE:20261225/);
    assert.equal(describeNewEvent(step,wed),'“Lunch, with Sara” tomorrow, 13:00–14:00');
  });
  test('Planner steps for adding an event are validated',()=>{
    assert.deepEqual(validateCalendarStep({type:'calendar',op:'add',title:' Gym ',date:'2026-12-10',time:'18:00',minutes:45}),{type:'calendar',op:'add',title:'Gym',date:'2026-12-10',time:'18:00',minutes:45});
    for(const bad of [{title:''},{title:'x'.repeat(121)},{date:'10/12/2026'},{time:'25:00'},{minutes:0},{time:undefined},{extra:1},{title:'a\nb'}])
      assert.throws(()=>validateCalendarStep({type:'calendar',op:'add',title:'Gym',date:'2026-12-10',time:'18:00',minutes:45,...bad}));
  });
}

// --- Big calendars (CAT-A403) ---
{const C=require('../src/core/ics-calendar.cjs'),H=3600000,D=24*H,wrap=(...events)=>C.parseICS('BEGIN:VCALENDAR\r\n'+events.map(e=>'BEGIN:VEVENT\r\n'+e.join('\r\n')+'\r\nEND:VEVENT\r\n').join('')+'END:VCALENDAR');
test('a daily meeting that began more than 2,000 days ago is still found, and a finished or counted-out one is not',()=>{
  const at=Date.UTC(2026,11,22),daily=rule=>wrap(['UID:a','SUMMARY:Standup','DTSTART;TZID=Europe/Athens:20180101T093000','DTEND;TZID=Europe/Athens:20180101T094500','RRULE:FREQ=DAILY'+rule]);
  const hit=C.eventsBetween(daily(''),at,at+D);assert.deepEqual(hit.map(e=>[e.title,e.start]),[['Standup',Date.UTC(2026,11,22,7,30)]]);
  assert.equal(C.eventsBetween(daily(';UNTIL=20261221T235959Z'),at,at+D).length,0);
  const days=Math.round((at-Date.UTC(2018,0,1))/D);assert.equal(C.eventsBetween(daily(';COUNT='+days),at,at+D).length,0);assert.equal(C.eventsBetween(daily(';COUNT='+(days+1)),at,at+D).length,1);
});
test('summer time still moves a repeating meeting, seen from the far end of a long series',()=>{
  const e=wrap(['UID:a','SUMMARY:Call','DTSTART;TZID=America/New_York:20200106T090000','DURATION:PT1H','RRULE:FREQ=WEEKLY;BYDAY=MO']);
  assert.equal(C.eventsBetween(e,Date.UTC(2026,0,5),Date.UTC(2026,0,6))[0].start,Date.UTC(2026,0,5,14));assert.equal(C.eventsBetween(e,Date.UTC(2026,6,6),Date.UTC(2026,6,7))[0].start,Date.UTC(2026,6,6,13));
});
test('an occurrence moved forward from after the window is shown on its new day; a cancelled or leftover one is not',()=>{
  const base=['UID:a','SUMMARY:Review','DTSTART:20261201T100000Z','DTEND:20261201T110000Z','RRULE:FREQ=WEEKLY'],day=Date.UTC(2026,11,23),moved=(id,...more)=>['UID:a','RECURRENCE-ID:'+id,'DTSTART:20261223T150000Z','DTEND:20261223T160000Z',...more];
  assert.deepEqual(C.eventsBetween(wrap(base,moved('20261229T100000Z')),day,day+D).map(e=>[e.title,e.start]),[['Review',day+15*H]]);
  assert.equal(C.eventsBetween(wrap(base,moved('20261229T100000Z')),Date.UTC(2026,11,29),Date.UTC(2026,11,30)).length,0,'and no longer on the old day');
  assert.equal(C.eventsBetween(wrap(base,moved('20261229T100000Z','STATUS:CANCELLED')),day,day+D).length,0);assert.equal(C.eventsBetween(wrap(base,moved('20261230T100000Z')),day,day+D).length,0);
});
test('a long event that began well before the window still counts, in any zone',()=>{
  const e=wrap(['UID:a','SUMMARY:Trip','DTSTART;TZID=Asia/Tokyo:20261210T090000','DTEND;TZID=America/New_York:20261224T090000'],['UID:b','SUMMARY:Holiday','DTSTART;VALUE=DATE:20261220','DTEND;VALUE=DATE:20261228'],['UID:c','SUMMARY:Old','DTSTART:20261210T090000Z','DTEND:20261210T100000Z']),at=Date.UTC(2026,11,22,12);
  assert.deepEqual(C.eventsBetween(e,at,at+H).map(x=>x.title).sort(),['Holiday','Trip']);
});
test('each time zone is prepared once, however many events use it',()=>{
  const real=Intl.DateTimeFormat;let made=0;Intl.DateTimeFormat=function(...a){made++;return new real(...a);};
  try{const e=wrap(...Array.from({length:300},(_,i)=>['UID:z'+i,'SUMMARY:Z','DTSTART;TZID=Pacific/Auckland:202612'+String(1+i%28).padStart(2,'0')+'T090000','DURATION:PT1H']));assert.ok(C.eventsBetween(e,Date.UTC(2026,11,1),Date.UTC(2026,11,31)).length>280);}finally{Intl.DateTimeFormat=real;}
  assert.ok(made<=1,made+' formatters');
});
test('an unchanged calendar is not read twice, and its events are dropped with it',()=>{
  const main=require('node:fs').readFileSync(require('node:path').join(__dirname,'../src/main.cjs'),'utf8');
  assert.match(main,/events:had\?\.url===url&&had\.text===text\?had\.events:null/);assert.match(main,/write\(null\);calendarCache=null;/);assert.doesNotMatch(main,/calendarCache=\{url(?!,text,at:Date\.now\(\),events)/);
});}
