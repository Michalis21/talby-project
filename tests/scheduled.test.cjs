'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {parseSchedule,validateScheduleStep,cleanSchedules,runSchedule,dueSchedules,pageText,compareWatch,SAFE}=require('../src/core/scheduled.cjs');
const {parseIntent}=require('../src/core/intent.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {validateAction,validateActionResult,actionReview}=require('../src/core/action-registry.cjs');
const now=new Date(2026,10,28,8,0); // Saturday 08:00

test('scheduled requests parse in English and Greek, only for requests that change nothing',()=>{
  const a=parseIntent('Every Monday at 9, give me my briefing');
  assert.deepEqual(a,{type:'schedule',op:'add',text:'give me my briefing',rule:{freq:'weekly',weekday:1,time:'09:00'}});
  assert.deepEqual(parseIntent('Every weekday at 8am: plan my day').rule,{freq:'weekdays',time:'08:00'});
  assert.deepEqual(parseIntent('Every day at 7:30 what is the weather').rule,{freq:'daily',time:'07:30'});
  const g=parseIntent('Κάθε πρωί στις 8 πρωινή ενημέρωση');assert.equal(g.type,'schedule');assert.equal(g.rule.time,'08:00');
  for(const t of ['Every day delete my downloads','Every Monday at 9 empty the recycle bin','Every day at 5 move report.pdf to Archive']){const r=parseIntent(t);assert.equal(r.type,'clarify',t);}
  assert.notEqual(parseIntent('Every day remind me to drink water').type,'schedule','reminders keep their own command');
  assert.equal(parseIntent('Every Monday at 9, give me my briefing').text,'give me my briefing');
  for(const t of ['Show my scheduled tasks','List my watches'])assert.deepEqual(parseIntent(t),{type:'schedule',op:'list'},t);
  assert.deepEqual(parseIntent('Stop the scheduled task for briefing'),{type:'schedule',op:'stop',match:'briefing'});
  assert.equal(parseIntent('Monitor this topic for important changes').type,'clarify');
  for(const type of SAFE)assert.ok(!['files','app','window','system','media'].includes(type));
});

test('page watches accept one http(s) address and nothing else',()=>{
  assert.deepEqual(parseIntent('Watch https://example.com/prices and tell me when it changes'),{type:'schedule',op:'watch',url:'https://example.com/prices',interval:'daily'});
  assert.equal(parseIntent('Watch https://example.com/news hourly').interval,'hourly');
  assert.equal(parseIntent('Stop watching example.com').type,'schedule');
  assert.throws(()=>validateScheduleStep({type:'schedule',op:'watch',url:'file:///etc/passwd',interval:'daily'}));
  assert.throws(()=>validateScheduleStep({type:'schedule',op:'watch',url:'https://u:p@example.com/',interval:'daily'}));
  assert.throws(()=>validateScheduleStep({type:'schedule',op:'add',text:'x',rule:{freq:'hourly',time:'09:00'}}));
  assert.throws(()=>validateScheduleStep({type:'schedule',op:'add',text:'x',rule:{freq:'daily',time:'09:00'},extra:1}));
});

test('add, list, stop and the clock tick',()=>{
  let r=runSchedule({type:'schedule',op:'add',text:'give me my briefing',rule:{freq:'weekly',weekday:1,time:'09:00'}},{schedules:[],now});
  assert.equal(r.schedules.length,1);assert.equal(new Date(r.schedules[0].next).getDay(),1);assert.equal(new Date(r.schedules[0].next).getHours(),9);assert.match(r.message,/Scheduled/);
  r=runSchedule({type:'schedule',op:'watch',url:'https://example.com/',interval:'daily'},{schedules:r.schedules,now});assert.equal(r.schedules.length,2);
  assert.equal(runSchedule({type:'schedule',op:'watch',url:'https://example.com/',interval:'daily'},{schedules:r.schedules,now}).unchanged,true);
  const list=runSchedule({type:'schedule',op:'list'},{schedules:r.schedules,now});assert.equal(list.unchanged,true);assert.match(list.message,/briefing/);assert.match(list.message,/example\.com/);
  assert.equal(cleanSchedules([...r.schedules,{id:'bad'},null]).length,2);
  const tick=dueSchedules(r.schedules,new Date(now.getTime()+3*86400000));assert.equal(tick.due.length,2);
  assert.ok(tick.schedules.every(x=>x.next>now.getTime()+3*86400000));
  assert.equal(dueSchedules(r.schedules,now).due.length,0);
  const stopped=runSchedule({type:'schedule',op:'stop',match:'briefing'},{schedules:r.schedules,now});assert.equal(stopped.schedules.length,1);
  assert.throws(()=>runSchedule({type:'schedule',op:'stop',match:'nothing like this'},{schedules:r.schedules,now}),e=>e.notStarted);
  const many=Array.from({length:30},(_,i)=>({id:'s'+i,kind:'request',text:'brief me '+i,rule:{freq:'daily',time:'09:00'},next:now.getTime()+1}));
  assert.throws(()=>runSchedule({type:'schedule',op:'add',text:'brief me',rule:{freq:'daily',time:'09:00'}},{schedules:many,now}),e=>e.notStarted);
});

test('page change detection ignores markup and reports new sentences',()=>{
  assert.equal(pageText('<html><style>a{}</style><script>x()</script><p>Price: 10&nbsp;€.</p></html>'),'Price: 10 €.');
  const first=compareWatch(null,'<p>Price is 10 euro. Stock is low.</p>');assert.equal(first.first,true);assert.equal(first.changed,false);
  assert.equal(compareWatch(first,'<div>Price is 10 euro.   Stock is low.</div>').changed,false);
  const changed=compareWatch(first,'<p>Price is 8 euro. Stock is low.</p>');assert.equal(changed.changed,true);assert.match(changed.summary,/8 euro/);
});

test('the schedule action fits the registry, and routing keeps unsafe schedules out',()=>{
  for(const a of [{type:'schedule',op:'list'},{type:'schedule',op:'add',text:'give me my briefing',rule:{freq:'weekly',weekday:1,time:'09:00'}},{type:'schedule',op:'watch',url:'https://example.com/',interval:'hourly'},{type:'schedule',op:'stop',match:'briefing'}]){validateAction(a);assert.ok(actionReview(a).data);}
  validateActionResult('schedule',{message:'Nothing is scheduled.',kind:'schedule',evidence:{state:'unchanged',method:'local-state'}},{type:'schedule',op:'list'});
  assert.equal(interpretRequest('Every day delete my downloads').type,'clarify');
  assert.equal(interpretRequest('delete my downloads').type,'blocked','a scheduled text is re-checked through routing before it is saved');
  assert.equal(interpretRequest('Every Monday at 9, give me my briefing').type,'schedule');
});

test('a schedule can be stopped in everyday words, and vague calendar phrases never delete one',()=>{
  const {schedules}=runSchedule(parseIntent('Every Monday at 9, give me my briefing'),{schedules:[],now});
  for(const text of ['Stop my briefing schedule','Stop the schedule to give me my briefing','Remove the weather schedule']){const i=parseIntent(text);assert.equal(i.type,'schedule',text);assert.equal(i.op,'stop',text);}
  assert.equal(runSchedule(parseIntent('Stop my briefing schedule'),{schedules,now}).schedules.length,0);
  for(const text of ['Cancel my schedule','Delete my work schedule','Cancel the whole schedule','Cancel this schedule','Cancel my schedule for tomorrow','Clear my schedule'])assert.notEqual(parseIntent(text).type,'schedule',text);
});
test('phrase watch parses, validates, and tells once with the sentence',()=>{
  const s=require('../src/core/scheduled.cjs'),i=s.parseSchedule('Watch https://shop.example/x and tell me when it mentions back in stock hourly');
  assert.deepEqual(i.when,{op:'mentions',text:'back in stock'});assert.equal(i.interval,'hourly');
  assert.deepEqual(s.validateScheduleStep(i).when,{op:'mentions',text:'back in stock'});
  assert.throws(()=>s.validateScheduleStep({...i,when:{op:'mentions',text:'x'}}));
  assert.throws(()=>s.validateScheduleStep({...i,when:{op:'mentions',text:'ok ok',extra:1}}));
  const r=s.checkMention(i.when,'Hi. The kettle is back in stock now. Bye.',{text:'Sold out.'});
  assert.equal(r.notify,true);assert.equal(r.quote,'The kettle is back in stock now.');
  assert.equal(s.checkMention(i.when,'back in stock',{text:'back in stock'}).notify,false);
  assert.equal(s.checkMention(i.when,'sold out',{text:'sold out'}).notify,false);
  assert.equal(s.checkMention(i.when,'back in stock',null).first,true);
});
