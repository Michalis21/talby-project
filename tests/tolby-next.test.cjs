'use strict';
const test=require('node:test'),assert=require('node:assert');
const n=require('../src/core/tolby-next.cjs'),p=require('../src/core/intent.cjs').parseIntent;
const now=new Date(2026,11,21,9,0);
test('“Tolby, what’s next?” parses locally, and only with the name',()=>{
  assert.equal(p('Tolby, what’s next?').topic,'tolby-next');assert.equal(p('Tolby, whats coming up').topic,'tolby-next');
  assert.notEqual(p('what is next').topic,'tolby-next');
});
test('the earliest upcoming thing wins; tasks follow; empty day says so',()=>{
  const t=now.getTime();
  const r=n.nextUp({now,events:[{title:'Standup',start:t+20*60000}],reminders:[{text:'Call mum',next:t+3600000}],tasks:[{title:'Taxes',due:'2026-12-21'}]});
  assert.match(r.text,/^Next: “Standup” in 20 min\. After that, 1 task due today\./);assert.equal(r.say,'What should I do next?');
  assert.match(n.nextUp({now,reminders:[{text:'Call mum',next:t+3*3600000}]}).text,/reminder “Call mum” at 12:00/);
  assert.match(n.nextUp({now,timers:[{label:'Tea',due:t+5*60000}]}).text,/timer “Tea” in 5 min/);
  assert.match(n.nextUp({now,tasks:[{title:'Taxes',due:'2026-12-20'}]}).text,/Nothing timed is coming up\. 1 task is due today or overdue, starting with “Taxes”/);
  assert.match(n.nextUp({now}).text,/^Nothing is coming up in the next 24 hours/);
  assert.match(n.nextUp({now,events:[{title:'Tomorrow-ish',start:t+30*3600000}]}).text,/^Nothing is coming up/);
});
