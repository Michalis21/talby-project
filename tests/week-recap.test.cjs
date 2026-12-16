const test=require('node:test'),assert=require('node:assert/strict');
const {parseWeek,weekRecap}=require('../src/core/week-recap.cjs'),{parseIntent}=require('../src/core/intent.cjs');
const DAY=864e5,now=Date.UTC(2026,11,16,12);
test('phrasings route to the recap and ordinary talk does not',()=>{
  for(const t of ['How was my week?','Tolby, recap my week','What did I get done this week','My week in review'])assert.equal(parseIntent(t).topic,'tolby-week',t);
  assert.equal(parseWeek('How was my day'),null);assert.equal(parseWeek('Set a timer for a week'),null);
});
test('the recap counts only this week, names the favourite routine and the nudge feedback',()=>{
  const tasks=[1,1,1,2,9].map((d,i)=>({done:true,title:'t'+i,completedAt:now-d*DAY/2}));
  const log=[{kind:'ran',at:now-DAY,text:'You started “focus time”.'},{kind:'ran',at:now-2*DAY,text:'You started “focus time”.'},{kind:'noticed',at:now-DAY,text:'x'},{kind:'ran',at:now-20*DAY,text:'You started “old”.'}];
  const r=weekRecap({tasks,shoreLog:log,stats:{useful:{a:2},dismissed:{b:1}},now});
  assert.match(r,/Finished: 5 tasks/);assert.match(r,/most often started “focus time” \(2 times\)/);assert.match(r,/spoke up 1 time; you marked 2 useful and 1 not useful/);assert.match(r,/Nothing was sent anywhere/);assert.ok(!/old/.test(r));
});
test('an empty week says so plainly',()=>{assert.match(weekRecap({now}),/isn’t enough from this week yet/);});
