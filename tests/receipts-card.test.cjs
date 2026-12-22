const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const load=()=>{const ctx={window:{}};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/ui/receipts-card.js'),'utf8'),ctx);return ctx.window.TalbyReceipts;};
const {buildReceipts}=require('../src/core/receipts.cjs');
test('the card parses exactly what the receipts command writes',()=>{
  const R=load(),now=Date.UTC(2026,11,16,12,0);
  const text=buildReceipts([{at:now-60000,stage:'result',tool:'talby.app',outcome:'verified',verification:'win32-window',elapsedMs:420},{at:now-1000,stage:'result',tool:'talby.timer',outcome:'failed',elapsedMs:1500}],{now,locale:'en-US'});
  assert.ok(R.isReceipts(text));const rows=R.rows(text);assert.equal(rows.length,2);
  assert.equal(rows[0].name,'Set a timer');assert.equal(rows[0].good,false);assert.equal(rows[0].took,'1.5 s');
  assert.equal(rows[1].proof,'Windows confirmed the window');assert.equal(rows[1].good,true);
  assert.equal(R.isReceipts('Receipts are great'),false);
});
test('read chip parses the Ask the screen provenance line',()=>{
  const R=load();assert.deepEqual({...R.readChip('Total is 42.\n\n_Read 18 words from your notepad window on this PC. The picture was deleted; only these words were used._')},{words:18,app:'notepad'});
  assert.equal(R.readChip('Hello'),null);
});
test('rehearsal card parses what Rehearse writes',()=>{
  const R=load(),{buildRehearsal}=require('../src/core/rehearse.cjs'),{interpretRequest}=require('../src/core/request-routing.cjs'),{actionReview}=require('../src/core/action-registry.cjs');
  const m=buildRehearsal('Open Spotify and set a timer for 25 minutes',{interpret:interpretRequest,review:actionReview}).message;
  assert.ok(R.isRehearsal(m));const steps=R.rehearsalSteps(m);assert.equal(steps.length,2);assert.equal(steps[1].n,2);assert.match(steps[1].what,/1500-second timer/);assert.match(steps[0].touches,/spotify/i);
});

test('a card replaces the words on screen only when it shows all of them',()=>{
  const R=load(),steps='Rehearsal for “x” (nothing has run):\n1. Timer: set 5 minutes. Touches: Talby’s timers. You can undo it.';
  assert.equal(R.rehearsalComplete(steps),true);
  assert.equal(R.rehearsalComplete(steps+'\n2. Something the card cannot read'),false);
  const {build,message}=require('../src/core/screen-xray.cjs');
  const full=R.xray(message(build('a@x.com and 3 4 5'),'notepad.exe'));
  assert.equal(full.app,'notepad');assert.equal(full.complete,true);
  assert.equal(R.xray(message(build('hello'),'notepad.exe')).complete,true);
  assert.equal(R.xray('Screen X-ray of your notepad window: 3 words\nEmails (1): a@x.com\nan unexpected line').complete,false);
});
