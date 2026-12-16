const test=require('node:test'),assert=require('node:assert/strict');
const p=require('../src/core/nudge-policy.cjs');const {parseIntent}=require('../src/core/intent.cjs');
const now=new Date(2026,11,16,10,0).getTime();
test('stays quiet in full-screen apps, screen sharing and meetings',()=>{
  for(const c of [{fullscreen:true},{screenShare:true},{inMeeting:true}])assert.equal(p.allow({id:'routine:focus',now,context:c}).ok,false);
  assert.equal(p.allow({id:'routine:focus',now}).ok,true);
});
test('the daily budget shrinks when you dismiss and never exceeds 5 or drops below 1',()=>{
  assert.equal(p.budget(p.cleanStats()),5);
  let s=p.cleanStats();for(let i=0;i<4;i++)s=p.mark(s,'soon:1',false);assert.equal(p.budget(s),3);
  for(let i=0;i<40;i++)s=p.mark(s,'overdue',false);assert.equal(p.budget(s),1);
  s=p.cleanStats();for(let i=0;i<9;i++)s=p.mark(s,'soon:1',true);assert.equal(p.budget(s),5);
});
test('a kind you keep calling not useful stops speaking on its own, other kinds still do',()=>{
  let s=p.cleanStats();for(let i=0;i<3;i++)s=p.mark(s,'disk',false);
  assert.equal(p.muted(s,'disk'),true);assert.equal(p.allow({id:'disk',now,stats:s}).ok,false);
  assert.equal(p.allow({id:'routine:focus',now,stats:s}).ok,true);
  for(let i=0;i<6;i++)s=p.mark(s,'disk',true);assert.equal(p.muted(s,'disk'),false);
});
test('budget counts distinct nudges per day and resets tomorrow',()=>{
  let shown;for(let i=0;i<5;i++)shown=p.remember(shown,'n'+i,now);
  assert.equal(p.allow({id:'n9',now,shown}).ok,false);assert.equal(p.allow({id:'n2',now,shown}).ok,true);
  assert.equal(p.allow({id:'n9',now:now+86400000,shown}).ok,true);
});
test('counts only: stats are cleaned and bounded',()=>{
  const s=p.cleanStats({useful:{'ok-kind':3,'BAD KEY':2,x:-1},dismissed:{a:'x'},extra:1});
  assert.deepEqual(s,{useful:{'ok-kind':3},dismissed:{}});
});
test('feedback and why phrases parse, and the explanation names the reason',()=>{
  assert.equal(p.parseFeedback('Tolby, that wasn’t useful').useful,false);assert.equal(p.parseFeedback('That was useful').useful,true);
  assert.equal(p.parseFeedback('Why did you tell me that?').topic,'tolby-why');assert.equal(p.parseFeedback('set a timer'),null);
  const text=p.explain({finding:{id:'routine:focus',text:'You usually start “focus” around 09:00.',why:'Times you ran it before.'},now});
  assert.match(text,/Why: Times you ran it before/);assert.match(text,/budget of 5/);
  assert.equal(parseIntent('Why did you tell me that?').topic,'tolby-why');assert.equal(parseIntent('Tolby, that wasn’t useful').topic,'tolby-feedback');
});

test('rules by voice: mute and unmute a kind, list the rules, and a muted kind never volunteers',()=>{
  assert.deepEqual(p.parseRule('Tolby, stop telling me about disk space'),{type:'help',topic:'tolby-rule',kind:'disk',mute:true});
  assert.deepEqual(p.parseRule('Tell me about overlapping meetings again'),{type:'help',topic:'tolby-rule',kind:'clash',mute:false});
  assert.equal(p.parseRule('What are Tolby’s rules?').topic,'tolby-rules');assert.equal(p.parseRule('stop telling me about the weather'),null);
  assert.equal(p.allow({id:'disk',now,rules:['disk']}).ok,false);assert.equal(p.allow({id:'overdue',now,rules:['disk']}).ok,true);
  const text=p.describeRules({level:'suggest',muted:['disk'],name:'Iggy'});assert.match(text,/Iggy's rules/);assert.match(text,/Stopped by you: disk space/);
  assert.equal(parseIntent('Tolby, stop telling me about disk space').topic,'tolby-rule');assert.equal(parseIntent('What are Tolby’s rules?').topic,'tolby-rules');
});
test('Tolby learns the time of day you wave a kind of nudge away and keeps the daily budget honest',()=>{
  const policy=require('../src/core/nudge-policy.cjs'),evening=new Date(2026,11,16,19,0).getTime(),morning=new Date(2026,11,17,8,0).getTime();
  let st=policy.cleanStats(null);
  for(let i=0;i<2;i++)st=policy.mark(st,'overdue:'+i,false,evening);
  assert.equal(policy.slotOf(evening),'evening');assert.equal(policy.slotOf(morning),'morning');
  assert.equal(policy.budget(st),4,'two dismissals cost one step; the time-of-day counts are not counted twice');
  const no=policy.allow({id:'overdue:x',now:evening,stats:st});assert.equal(no.ok,false);assert.match(no.reason,/wave this kind of nudge away in the evening/);
  assert.equal(policy.allow({id:'overdue:x',now:morning,stats:st}).ok,true,'still welcome in the morning');
  assert.match(policy.describeRules({level:'suggest',muted:[],stats:st}),/Times of day: .*in the evening/);
  const useful=policy.mark(policy.mark(st,'overdue:u',true,evening),'overdue:u2',true,evening);assert.equal(policy.cleanStats(useful).useful['overdue-evening'],2);
});
