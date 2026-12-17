const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const np=require('../src/core/nudge-policy.cjs'),{parseIntent}=require('../src/core/intent.cjs');
const at=(h,m=0)=>new Date(2026,11,17,h,m).getTime();
test('quiet time: hours, minutes, a clock time, tomorrow, and ending it',()=>{
  const now=at(10);
  assert.equal(np.parseQuiet('Tolby, quiet for 2 hours',now).until,now+2*3600000);
  assert.equal(np.parseQuiet('Tolby, be quiet for 45 minutes',now).until,now+45*60000);
  assert.equal(np.parseQuiet('Tolby quiet for an hour',now).until,now+3600000);
  assert.equal(np.parseQuiet('Tolby, quiet until 3 pm',now).until,at(15));
  assert.equal(np.parseQuiet('Tolby, quiet until 9',now).until,at(9)+86400000,'a time already past means tomorrow');
  assert.equal(np.parseQuiet('Tolby, quiet until 3:30 pm',now).until,at(15,30));
  assert.equal(np.parseQuiet('Tolby, quiet until tomorrow',now).until,new Date(2026,11,18,8).getTime());
  assert.equal(np.parseQuiet('Tolby, you can talk again',now).until,0);
  assert.equal(np.parseQuiet('Tolby, back on',now).until,0);
});
test('quiet time refuses silly or unprefixed requests',()=>{
  const now=at(10);
  assert.equal(np.parseQuiet('quiet for 2 hours',now),null);
  assert.equal(np.parseQuiet('Tolby, quiet for 3 minutes',now),null);
  assert.equal(np.parseQuiet('Tolby, quiet for 99 hours',now),null);
  assert.equal(np.parseQuiet('Tolby, quiet until 25',now),null);
  assert.equal(np.parseQuiet('Tolby, quiet until 13 pm',now),null);
});
test('Talby routes it, nudges wait while it lasts, and “What did I miss?” is unaffected',()=>{
  assert.equal(parseIntent('Tolby, quiet for 2 hours').topic,'tolby-quiet');
  const now=at(10),until=at(12);
  const held=np.allow({id:'event:download:a.pdf',now,stats:{},shown:null,context:{quietUntil:until}});
  assert.equal(held.ok,false);assert.match(held.reason,/quiet until 12:00/);
  assert.equal(np.allow({id:'event:download:a.pdf',now:at(12,1),stats:{},shown:null,context:{quietUntil:until}}).ok,true);
  assert.match(np.describeRules({level:'suggest',stats:{},quietUntil:Date.now()+3600000}),/Quiet time: Tolby is holding nudges until/);
  assert.match(np.describeRules({level:'suggest',stats:{}}),/Quiet time: none/);
  const main=fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8');
  assert.match(main,/intent\.topic==='tolby-quiet'/);assert.match(main,/quietUntil:db\.settings\.tolbyQuietUntil\|\|0/);
});
test('a running focus session holds nudges until it ends, and says why',()=>{
  const now=at(10),until=at(10,25);
  const v=np.allow({id:'event:download:a.pdf',now,stats:{},shown:null,context:{focusUntil:until}});
  assert.equal(v.ok,false);assert.match(v.reason,/focus session runs until 10:25, so Tolby waits/);
  assert.equal(np.allow({id:'event:download:a.pdf',now:at(10,26),stats:{},shown:null,context:{focusUntil:until}}).ok,true);
  const main=fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8');
  assert.match(main,/function focusUntil\(\)/);assert.match(main,/\^Focus session/);assert.match(main,/focusUntil:focusUntil\(\)/);
});
