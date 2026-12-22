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
test('a what’s-next answer becomes a card with a focus chip, plus a tasks chip when tasks are waiting',()=>{
  const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),ctx={window:{},self:{}};vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/ui/brief-card.js'),'utf8'),ctx);const c=ctx.window.TalbyBriefCard||ctx.self.TalbyBriefCard;
  const t=n.nextUp({now,events:[{title:'Standup',start:now.getTime()+20*60000}],tasks:[{title:'Taxes',due:'2026-12-21'}]}).text;
  assert.equal(c.isNext(t),true);assert.equal(Array.from(c.chipsFor(t)).map(x=>x.say).join('|'),'Start a 25 minute focus session|What should I do next?');
  assert.equal(Array.from(c.chipsFor(n.nextUp({now,events:[{title:'Standup',start:now.getTime()+20*60000}]}).text)).map(x=>x.say).join('|'),'Start a 25 minute focus session');
  for(const q of ['Start a 25 minute focus session','What should I do next?'])assert.notEqual(p(q).type,'ai',q);
});

test("“I'm back” and “catch me up” run the same check as “What did I miss?”",()=>{
  const parse=require('../src/core/tolby.cjs').parseTolby;
  for(const p of ["Tolby, I'm back","I'm back","I am back now","Tolby catch me up","catch me up"])assert.deepEqual(parse(p),{type:'help',topic:'tolby-missed'},p);
});
