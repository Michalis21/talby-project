const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const agent=require('../src/core/tolby-agent.cjs'),{parseIntent}=require('../src/core/intent.cjs');
test('brief parts can be left out and put back by voice',()=>{
  const out=(t,p,skip)=>{const i=parseIntent(t);assert.equal(i.topic,'tolby-brief-skip',t);assert.equal(i.part,p,t);assert.equal(i.skip,skip,t);};
  out('Tolby, leave the email out of my brief','email',true);
  out('Tolby, leave out the calendar from my brief','calendar',true);
  out('Tolby, take the reminders out of my morning brief','reminders',true);
  out('Tolby, stop including tasks in my brief','tasks',true);
  out('Tolby, put the email back in my brief','email',false);
  out('Tolby, show the calendar in my brief again','calendar',false);
  assert.notEqual(parseIntent('leave the email out of my report').topic,'tolby-brief-skip');
});
test('a brief leaves out what you asked and keeps the rest',()=>{
  const now=new Date(2026,11,17,8,0),base={kind:'brief',now,tasks:[{title:'Taxes',due:'2026-12-16',done:false}],reminders:[{text:'call mum',next:new Date(2026,11,17,15).getTime()}],events:[{title:'Standup',start:new Date(2026,11,17,10).getTime(),allDay:false}],calendarConnected:true,mail:{count:2,items:[{from:'Ann'}]}};
  const full=agent.composeBrief(base);
  assert.match(full,/• Email:/);assert.match(full,/• Calendar:/);assert.match(full,/• Tasks:/);assert.match(full,/• Reminders today:/);
  const cut=agent.composeBrief({...base,skip:['email','calendar']});
  assert.doesNotMatch(cut,/• Email:/);assert.doesNotMatch(cut,/• Calendar:/);assert.match(cut,/• Tasks:/);assert.match(cut,/• Reminders today:/);
  assert.doesNotMatch(agent.composeBrief({...base,skip:['tasks','reminders']}),/• (?:Tasks|Reminders today):/);
});
test('main wires the skip list into the brief and keeps only known part names',()=>{
  const main=fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8');
  assert.match(main,/skip:db\.settings\.tolbyBriefSkip\|\|\[\]/);assert.match(main,/intent\.topic==='tolby-brief-skip'/);assert.match(main,/tolbyBriefSkip:Array\.isArray\(old\.tolbyBriefSkip\)/);
});
test('the brief carries one weather line when a home city is saved, and it can be left out',()=>{
  const a=require('../src/core/tolby-agent.cjs'),now=new Date(2026,11,21,8,0);
  const withW=a.composeBrief({kind:'brief',now,weather:'Athens today: 14°C, light rain after 15:00.'});
  assert.match(withW,/• Weather: Athens today: 14°C, light rain after 15:00\./);
  assert.doesNotMatch(a.composeBrief({kind:'brief',now,weather:'x',skip:['weather']}),/Weather/);
  assert.doesNotMatch(a.composeBrief({kind:'brief',now}),/Weather/);
  assert.doesNotMatch(a.composeBrief({kind:'wrap',now,weather:'x'}),/Weather/);
  assert.equal(a.parseBriefSkip('Tolby, leave the weather out of my brief').part,'weather');
});
