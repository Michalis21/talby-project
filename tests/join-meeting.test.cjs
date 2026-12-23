'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const j=require('../src/core/join-meeting.cjs');
const {parseICS,eventsBetween}=require('../src/core/ics-calendar.cjs');
const {validateActionResult}=require('../src/core/action-registry.cjs');
const is=(text,want)=>assert.deepEqual(interpretRequest(text),{type:'calendar',op:'join',...want},text);
const MIN=60000,now=new Date(2026,11,23,14,0).getTime(),zoom={url:'https://us02web.zoom.us/j/1',service:'Zoom'};
const ev=(title,from,to,more)=>({title,start:now+from*MIN,end:now+to*MIN,allDay:false,location:'',link:zoom,...more});

test('people ask for the meeting, not for its link',()=>{
  for(const text of ['Join my meeting','Join the call','Can you get me into my meeting, please?','Open my next meeting','Open the Zoom link for my meeting','Join it'])is(text,{});
  is('Join it now',{early:true});is('Join my 3 o’clock',{time:'03:00'});is('Join my 3 pm call',{time:'15:00'});is('Join the call with Sam',{title:'sam'});
  is('Join the standup',{title:'standup'});is('Join the design review',{title:'design review'});
  for(const text of ['Open Zoom','Open Google Meet','Join these PDFs','Join the wifi','Join a new meeting','Take meeting notes','How do I join a meeting?'])assert.notEqual(interpretRequest(text).op,'join',text);
});
test('only links of known meeting services, only their meeting pages',()=>{
  for(const [url,service] of [['https://us02web.zoom.us/j/123?pwd=a','Zoom'],['https://meet.google.com/abc-defg-hij','Google Meet'],['https://teams.microsoft.com/l/meetup-join/19%3ameeting_x%40thread.v2/0?context=%7b%7d','Teams'],['https://acme.webex.com/meet/sam','Webex']])assert.equal(j.meetingLink(url)?.service,service,url);
  for(const url of ['http://zoom.us/j/1','https://zoom.us.evil.com/j/1','https://evilzoom.us/j/1','https://zoom.us/signin','https://meet.google.com/landing','https://user:x@zoom.us/j/1','https://zoom.us:8443/j/1','file:///c:/x','javascript:alert(1)'])assert.equal(j.meetingLink(url),null,url);
});
test('the link is found wherever the calendar keeps it',()=>{
  const ics=(...lines)=>parseICS(['BEGIN:VCALENDAR','BEGIN:VEVENT','UID:a','SUMMARY:Sync','DTSTART:20261223T140000Z','DTEND:20261223T143000Z',...lines,'END:VEVENT','END:VCALENDAR'].join('\r\n'));
  assert.equal(ics('DESCRIPTION:Hi\\nJoin: https://us02web.zoom.us/j/12','  3?pwd=a\\nsee https://example.com')[0].link.url,'https://us02web.zoom.us/j/12');
  assert.equal(ics('DESCRIPTION:Hi\\nJoin: https://us02web.zoom.us/j/12',' 3?pwd=a\\nsee https://example.com')[0].link.url,'https://us02web.zoom.us/j/123?pwd=a');
  assert.equal(ics('DESCRIPTION:old https://zoom.us/j/9','X-GOOGLE-CONFERENCE:https://meet.google.com/abc-defg-hij')[0].link.service,'Google Meet');
  assert.equal(ics('DESCRIPTION:<a href="https://teams.microsoft.com/l/meetup-join/x?a=1&amp;b=2">Join</a>')[0].link.url,'https://teams.microsoft.com/l/meetup-join/x?a=1&b=2');
  const none=ics('DESCRIPTION:https://phish.example/j/1')[0];assert.equal(none.link,undefined);assert.equal('description' in none,false);
  const e=ics('LOCATION:https://zoom.us/j/5');assert.equal(eventsBetween(e,Date.UTC(2026,11,23),Date.UTC(2026,11,24))[0].link.url,'https://zoom.us/j/5');
});
test('it knows which meeting you mean',()=>{
  const pick=(list,want)=>j.pickMeeting(list,want,now),title=(...a)=>pick(...a).event?.title;
  assert.equal(title([ev('Workshop',-180,60),ev('Review',4,34)]),'Review');assert.equal(title([ev('Workshop',-60,60)]),'Workshop');
  assert.equal(title([ev('Maybe',0,30,{unanswered:true}),ev('Mine',1,30)]),'Mine');assert.equal(title([ev('Room',0,30,{link:undefined}),ev('Online',2,30)]),'Online');
  assert.equal(pick([ev('A',0,30),ev('B',0,30)]).other.title,'B');
  const later=[ev('Retro',120,150)];assert.equal(pick(later).early.title,'Retro');assert.equal(title(later,{early:true}),'Retro');
  assert.equal(title([ev('Team Stand-up',2,15),ev('Review',1,15)],{title:'standup'}),'Team Stand-up');
  assert.equal(title([ev('One',0,30),ev('Three',60,90)],{time:'03:00',early:true}),'Three');
  assert.deepEqual(pick([ev('Over',-60,-30),ev('Birthday',0,1440,{allDay:true})]),{});
});
test('it says what it did in plain words',()=>{
  assert.equal(j.howLate(now-3*MIN,now),'it started 3 minutes ago');assert.equal(j.howLate(now-90*MIN,now),'it started at 12:30');assert.equal(j.howLate(now+4*MIN,now),'it starts in 4 minutes');assert.equal(j.howLate(now,now),'it’s starting now');
  assert.match(j.earlyMessage(ev('Retro',60,90),now),/Retro at 15:00, in 60 minutes\. Say “Join it now”/);assert.match(j.noLink(ev('Lunch',0,30,{location:'Room 4'})),/no meeting link in your calendar\. It says: Room 4/);
  validateActionResult('calendar',{message:'Opening',kind:'calendar',evidence:{state:'handoff',method:'browser-url-handoff'}});
});
