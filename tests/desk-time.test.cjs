'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {DeskTime,span}=require('../src/core/desk-time.cjs');
const {cleanRules,addedMessage,toldMessage,ruleText}=require('../src/core/rules.cjs');
const MIN=60000,T0=new Date(2026,11,22,9,0).getTime();
const at=(d,from,to,idle=()=>0)=>{for(let m=from;m<=to;m++)d.look(idle(m),T0+m*MIN);};

test('asked about time at the PC, or for breaks',()=>{
  for(const text of ['How long have I been working?','How long have I been on this computer?','What’s my screen time?','How much time did I spend on my PC today?','When did I last take a break?','Do I need a break?','How long have I been sitting here?'])assert.equal(interpretRequest(text).topic,'desk-time',text);
  const rule=text=>{const a=interpretRequest(text);return a.topic==='rules'?[a.rule.on,a.rule.at,a.rule.tell].join(' '):a.type;};
  for(const [text,want] of [['Remind me to take a break every hour','desk 60 take a break'],['Remind me to stretch every 45 minutes','desk 45 stretch'],['Make sure I take breaks','desk 60 take a break'],['Remind me to take breaks','desk 60 take a break'],['Tell me to stand up every half hour','desk 30 stand up'],['Tell me when I’ve been working for two hours','desk 120 take a break'],['Remind me to rest my eyes every 20 minutes','desk 20 rest my eyes']])assert.equal(rule(text),want,text);
  assert.equal(rule('Remind me to take a break every 5 minutes'),'clarify');
  assert.equal(rule('Remind me to drink water every hour'),'recurring');assert.equal(rule('Remind me to take a break in 20 minutes'),'timer');
  for(const text of ['How long has my computer been on?','How long have I been learning Spanish?','How long does it take to walk to work?','Remind me to stretch'])assert.notEqual(interpretRequest(text).topic,'desk-time',text);
});
test('only time at the PC counts, and five quiet minutes are a break',()=>{
  const d=new DeskTime({now:T0});at(d,0,50);assert.equal(d.working(T0+50*MIN),50*MIN);
  // Away from 9:50 to 10:05: the fifth quiet minute ends the stretch, and the break began at 9:50.
  at(d,51,65,m=>(m-50)*MIN);assert.equal(d.working(T0+65*MIN),0);assert.equal(d.breakAt,T0+50*MIN);
  at(d,66,76);assert.equal(d.working(T0+76*MIN),10*MIN);
  assert.match(d.message(T0+76*MIN),/^You’ve been at it for 10 minutes without a break\. Your last break started at 09:50\. Today it’s an hour and 1 minute at this PC, counting from 09:00, when I started\./);
});
test('reading for four minutes is still working; sleep and the lock screen are breaks',()=>{
  const d=new DeskTime({now:T0});at(d,0,30,m=>(m%5)*MIN);assert.equal(d.working(T0+30*MIN),30*MIN);
  d.look(0,T0+200*MIN);assert.equal(d.working(T0+200*MIN),0,'the PC slept');at(d,201,210);assert.equal(d.working(T0+210*MIN),10*MIN);
  d.away(T0+211*MIN);assert.equal(d.working(T0+212*MIN),0);assert.match(d.message(T0+212*MIN),/^You just got here\. Your last break started at 12:31\./);
  d.look(0,T0+24*60*MIN);assert.ok(d.today<MIN,'a new day starts at nothing');
});
test('it speaks up once per hour of work, and never for time spent at lunch',()=>{
  const d=new DeskTime({now:T0}),rule={id:'a',...interpretRequest('Remind me to take a break every hour').rule},said=[];
  for(let m=0;m<=300;m++){d.look(m>90&&m<=150?(m-90)*MIN:0,T0+m*MIN);for(const r of d.due([rule],T0+m*MIN))said.push([m,toldMessage(r)]);}
  assert.deepEqual(said,[[60,'You’ve been at it for an hour. Time to take a break.'],[211,'You’ve been at it for an hour. Time to take a break.'],[271,'You’ve been at it for 2 hours. Time to take a break.']]);
  // Held back during a call: said when it is over, once.
  const held=new DeskTime({now:T0});at(held,0,130);assert.equal(held.due([rule],T0+130*MIN).length,1);assert.equal(held.due([rule],T0+131*MIN).length,0);
  const late=new DeskTime({now:T0});at(late,0,130);late.learn(rule,T0+130*MIN);assert.equal(late.due([rule],T0+130*MIN).length,0,'a new rule does not go off at once');at(late,131,180);assert.equal(late.due([rule],T0+180*MIN).length,1);
});
test('the rule is kept, listed and explained like the others',()=>{
  const rule={id:'a',...interpretRequest('Remind me to stretch every 45 minutes').rule};assert.deepEqual(cleanRules([rule]),[rule]);assert.deepEqual(cleanRules([{...rule,at:3}]),[]);
  assert.equal(ruleText(rule),'Every time you have worked for 45 minutes: remind you: stretch');assert.match(addedMessage(rule),/^I’ll tell you to stretch after every 45 minutes you really work\. Five minutes away/);
  assert.deepEqual([1,59,60,61,122].map(n=>span(n*MIN)),['1 minute','59 minutes','an hour','an hour and 1 minute','2 hours and 2 minutes']);
});
