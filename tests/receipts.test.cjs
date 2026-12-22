const test=require('node:test'),assert=require('node:assert/strict');
const {parseReceipts,buildReceipts}=require('../src/core/receipts.cjs');
test('parses receipt requests only',()=>{
  for(const t of ['Show my receipts','What did you just do?','Prove it','Show me proof','Tolby, what have you done today'])assert.equal(parseReceipts(t)?.topic,'receipts',t);
  for(const t of ['Show my files','What did I miss?','Open the receipt folder'])assert.equal(parseReceipts(t),null,t);
});
test('lists newest first with proof and timing',()=>{
  const now=Date.UTC(2026,11,16,12,0);
  const out=buildReceipts([{at:now-60000,stage:'result',tool:'talby.app',outcome:'verified',verification:'win32-window',elapsedMs:420},{at:now-1000,stage:'result',tool:'talby.timer',outcome:'verified',verification:'timer-read-back',elapsedMs:1500},{at:now-99999999,stage:'result',tool:'talby.app',outcome:'verified'}],{now,locale:'en-GB'});
  assert.match(out,/Set a timer · Confirmed \(your timers show it\) · 1\.5 s/);assert.match(out,/Opened an app · Confirmed \(Windows confirmed the window\) · 420 ms/);
  assert.ok(out.indexOf('Set a timer')<out.indexOf('Opened an app'));assert.equal((out.match(/·/g)||[]).length>=6,true);
});
test('says so when there is nothing yet',()=>{assert.match(buildReceipts([],{now:1}),/no receipts yet/);});

test('"Why did that fail?" explains the newest failed step in plain words',()=>{
  const {parseReceipts,explainFailure}=require('../src/core/receipts.cjs');
  assert.equal(parseReceipts('Why did that fail?').op,'why');
  assert.equal(parseReceipts("why didn't that work").op,'why');
  assert.equal(parseReceipts('what went wrong').op,'why');
  assert.equal(parseReceipts('what happened in 1969'),null);
  const now=Date.now();
  const said=explainFailure([{at:now-5*60000,stage:'result',tool:'talby.app',outcome:'verified'},{at:now-2*60000,stage:'error',tool:'talby.click',reason:'precondition',outcome:'failed'}],{now});
  assert.match(said,/2 minutes ago, “clicked” did not work because something it needed was not ready/);
  assert.match(explainFailure([],{now}),/Nothing has failed in the last hour/);
  assert.match(explainFailure([{at:now-4*3600000,stage:'error',tool:'talby.click',reason:'timeout',outcome:'failed'}],{now}),/Nothing has failed/);
});

test('"Did that work?" is answered honestly from the log',()=>{
  const {parseReceipts,didItWork}=require('../src/core/receipts.cjs');
  assert.equal(parseReceipts('did that work?').op,'worked');
  assert.equal(parseReceipts('is it done').op,'worked');
  const n=Date.now();
  assert.match(didItWork([{stage:'result',tool:'talby.app',outcome:'verified',verification:'win32-window',at:n}],{now:n}),/^Yes\./);
  assert.match(didItWork([{stage:'result',tool:'talby.click',outcome:'handoff',at:n}],{now:n}),/^Probably\./);
  assert.match(didItWork([{stage:'result',tool:'talby.click',outcome:'uncertain',at:n}],{now:n}),/^I’m not sure\./);
  assert.match(didItWork([{stage:'error',tool:'talby.app',reason:'timeout',at:n}],{now:n}),/^No\./);
  assert.match(didItWork([],{now:n}),/nothing from the last hour/);
});
