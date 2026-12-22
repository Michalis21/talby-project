const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const np=require('../src/core/nudge-policy.cjs'),{parseIntent}=require('../src/core/intent.cjs');
const card=()=>{const ctx={window:{}};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/ui/brief-card.js'),'utf8'),ctx);return ctx.window.TalbyBriefCard;};
test('“What did you hold back?” routes to Tolby in several phrasings and nothing else',()=>{
  for(const t of ['What did you hold back?','Tolby, what did you hold back today','what have you held back','What did Tolby keep quiet about','what are you not telling me'])assert.equal(parseIntent(t).topic,'tolby-held',t);
  assert.notEqual(parseIntent('what did you hold back from the meeting notes').topic,'tolby-held');
});
test('the answer says what was held and why, or that nothing was',()=>{
  assert.match(np.describeHeld([],'Pip'),/Pip hasn’t held anything back today/);
  const text=np.describeHeld([{text:'Download finished: “a.pdf”',reason:'You are in a meeting, so Tolby waits.'},{text:'Meeting at 15:00',reason:'You asked Tolby to be quiet until 12:00.'}],'Pip');
  assert.match(text,/^Pip held back 2 things today:\n1\. Download finished: “a\.pdf” \(You are in a meeting, so Tolby waits\)/);
  assert.match(text,/Say “What did I miss\?”/);
});
test('the answer becomes a card with Pip asleep and chips Talby understands',()=>{
  const c=card(),text=np.describeHeld([{text:'x',reason:'You are in a meeting, so Tolby waits.'}],'Pip');
  assert.equal(c.isHeld(text),true);assert.equal(c.isHeld('Pip hasn’t held anything back today.'),false);
  const chips=c.chipsFor(text);assert.equal(chips.map(x=>x.say).join('|'),'What did I miss?|Tolby, quiet for 2 hours');
  for(const x of chips)assert.notEqual(parseIntent(x.say).type,'ai',x.say);
  const main=fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8');assert.match(main,/intent\.topic==='tolby-held'/);assert.match(main,/noteHeld\(f\.id,f\.text,verdict\.reason\)/);
});
test('when a focus session runs out Tolby says once what it held back (code shape)',()=>{
  const src=require('node:fs').readFileSync(require('node:path').join(__dirname,'../src/main.cjs'),'utf8');
  assert.match(src,/Your focus session is over\. \$\{policy\.describeHeld/);assert.match(src,/pollTolbyEvents\.focusEnd/);
});
