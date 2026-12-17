const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {parseIntent}=require('../src/core/intent.cjs');
const load=()=>{const ctx={window:{}};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/ui/brief-card.js'),'utf8'),ctx);return ctx.window.TalbyBriefCard;};
test('only briefs get a card, with chips that fit what the brief says',()=>{
  const c=load();assert.equal(c.chipsFor('Hello there').length,0);
  const wrap='Tolby’s evening wrap.\n• Still open: “a”. Say “Move them to tomorrow” to carry them.';
  const chips=c.chipsFor(wrap);assert.equal(chips[0].say,'Move them to tomorrow');assert.ok(chips.length<=4);
  assert.ok(c.chipsFor('Tolby’s morning brief for Monday.\n• Follow-up: call mum').some(x=>x.say==='Tolby, do them'));
});
test('every chip says something Talby already understands',()=>{
  const c=load();for(const x of c.chipsFor('Tolby’s evening wrap.\n• Still open: “a”. Say “Move them to tomorrow” to carry them.\n• Follow-up: x')){const i=parseIntent(x.say);assert.ok(i&&i.type!=='ai'||/Move them/.test(x.say),x.say+' → '+(i&&i.type));}
});
test('Pip settles for the evening wrap and stays up for the morning brief, with any Tolby name',()=>{
  const c=load();
  assert.equal(c.isEvening('Tolby’s evening wrap.\n• x'),true);
  assert.equal(c.isEvening('Iggy’s evening wrap.\n• x'),true);
  assert.equal(c.isEvening('Tolby’s morning brief.\n• x'),false);
  assert.equal(c.isEvening('hello'),false);
});

test('a refusal that names the closest working commands becomes one-tap chips',()=>{
  const card=load();
  const chips=card.tryChips('That action is not connected to a Talby tool yet. Closest things I can do: “Show my desktop” or “Take a screenshot”.');
  assert.equal(JSON.stringify(chips.map(c=>c.say)),JSON.stringify(['Show my desktop','Take a screenshot']));
  assert.equal(card.tryChips('Anything else').length,0);
});
test('an email line in the brief adds a one-tap “Who emailed?” and “Not useful” always stays',()=>{
  const c=load(),parse=require('../src/core/intent.cjs').parseIntent;
  const chips=c.chipsFor('Tolby’s morning brief for Monday.\n• Follow-up: call mum\n• Email: 3 unread emails, newest from Ann.\n• Tasks: 1 open');
  assert.equal(chips.length,4);assert.equal(chips.some(x=>x.label==='Who emailed?'),true);assert.equal(chips.at(-1).label,'Not useful');
  const mail=chips.find(x=>x.label==='Who emailed?');assert.ok(parse(mail.say).type!=='ai',mail.say+' should be understood');
});
test('a saved workspace reply becomes a card with its apps and a start chip',()=>{
  const c=load();
  const w=c.workspace('Saved “work mode”: Chrome, Notepad. I left out 1 other window I can’t reopen by name. Say “Start work mode” any time to open them together. Only app names are kept, never what’s inside the windows.');
  assert.deepEqual(JSON.parse(JSON.stringify(w)),{name:'work mode',apps:['Chrome','Notepad']});
  assert.equal(c.workspace('Saved as “focus time”: Calculator. Say “focus time” any time to do it all at once.'),null);
  assert.equal(c.workspace('Hello'),null);
});
