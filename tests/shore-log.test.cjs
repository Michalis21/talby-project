const test=require('node:test'),assert=require('node:assert/strict');
const log=require('../src/core/shore-log.cjs');const {parseIntent}=require('../src/core/intent.cjs');
const t0=new Date(2026,11,16,9,5).getTime();
test('adds newest first, bounds length and size, drops empty and repeated lines',()=>{
  let l=[];l=log.add(l,{kind:'noticed',text:'You usually start “focus time” around 09:00.',why:'Times you ran it before.'},t0);
  l=log.add(l,{kind:'noticed',text:'You usually start “focus time” around 09:00.'},t0+1000);assert.equal(l.length,1);
  l=log.add(l,{kind:'ran',text:'x'.repeat(400)},t0+2000);assert.equal(l[0].text.length,160);assert.equal(l[0].kind,'ran');
  l=log.add(l,{kind:'ran',text:'   '},t0+3000);assert.equal(l.length,2);
  for(let i=0;i<100;i++)l=log.add(l,{kind:'checked',text:'check '+i},t0+i*120000);assert.equal(l.length,log.MAX);
});
test('cleans untrusted stored data',()=>{assert.deepEqual(log.clean([{kind:'bad',at:1,text:'x'},{kind:'ran',at:'z',text:'x'},{kind:'ran',at:5,text:'ok\nline'},null,7]).map(e=>e.text),['ok line']);assert.deepEqual(log.clean('no'),[]);});
test('renders times, reasons, an empty state and the erase hint',()=>{
  assert.match(log.render([],{name:'Iggy'}),/Iggy’s log is empty/);
  const l=log.add([],{kind:'noticed',text:'Disk is nearly full.',why:'Free space on C:'},t0);
  const out=log.render(l,{now:t0+3600000,name:'Iggy'});assert.match(out,/09:05  👀 Disk is nearly full\./);assert.match(out,/why: Free space on C:/);assert.match(out,/Clear Tolby’s log/);
});
test('voice phrases',()=>{
  assert.equal(log.parse('Show Tolby’s log').topic,'tolby-log');assert.equal(log.parse('What did Tolby do today?').topic,'tolby-log');assert.equal(log.parse('Clear Tolby’s log').topic,'tolby-log-clear');assert.equal(log.parse('show my files'),null);
  assert.equal(parseIntent('Show Tolby’s log').topic,'tolby-log');
});
