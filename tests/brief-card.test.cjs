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
test('an unread-email answer gets “Reply to X later” chips that Talby understands',()=>{
  const c=load(),parse=require('../src/core/intent.cjs').parseIntent,mail=require('../src/core/imap-mail.cjs');
  const text=mail.describe({count:3,items:[{from:'Ann Lee',subject:'Invoice'},{from:'Bob',subject:'Hi'},{from:'Ann Lee',subject:'Again'}]});
  const chips=c.mailChips(text);assert.equal(JSON.stringify(chips.map(x=>x.label)),JSON.stringify(['Reply to Ann Lee later','Reply to Bob later']));
  for(const x of chips){const i=parse(x.say);assert.equal(i.type,'timer');assert.equal(i.seconds,7200);}
  assert.equal(c.mailChips('No unread email. Nothing was marked read or sent.').length,0);
  assert.equal(c.mailChips('3 unread emails:\n• x: y').length,0,'only the engine’s own answer qualifies');
});
test('after “Tolby, do them” a done card offers Undo and receipts, with Pip nodding (done state)',()=>{
  const c=load(),text='Tolby’s tidy-up is done: 2 steps. “Undo that” takes back the last one.';
  assert.equal(c.isDone(text),true);assert.equal(c.isDone('Tolby’s morning brief.'),false);
  const chips=c.chipsFor(text);assert.equal(chips.map(x=>x.say).join('|'),'Undo that|Show my receipts');
  for(const x of chips)assert.notEqual(parseIntent(x.say).type,'ai',x.say);
  const pip=fs.readFileSync(path.join(__dirname,'../src/ui/pip.js'),'utf8'),css=fs.readFileSync(path.join(__dirname,'../src/ui/pip.css'),'utf8');
  assert.match(pip,/'done'\]/);assert.match(css,/data-state=done\] \.pip-tick/);assert.doesNotMatch(css,/font-size/);
  assert.match(fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8'),/tidy-up is done: \$\{ok\} step/);
});
test('after two “not useful” in a row Tolby offers quiet time with one-tap chips Talby understands',()=>{
  const c=load(),text='Noted: Tolby will say fewer things like that. Tolby can be quiet for a while. Say “Tolby, quiet for 2 hours”.';
  assert.equal(c.isQuietOffer(text),true);assert.equal(c.isQuietOffer('Noted: Tolby will say fewer things like that.'),false);
  const chips=c.chipsFor(text);assert.equal(chips.map(x=>x.say).join('|'),'Tolby, quiet for 2 hours|Tolby, quiet until tomorrow');
  for(const x of chips)assert.equal(parseIntent(x.say).topic,'tolby-quiet',x.say);
  assert.match(fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8'),/recentDismissals\.length>=2/);
});
test('“Show my watches” gets a card with one-tap Stop chips that Talby understands',()=>{
  const c=load(),text='Scheduled:\n1. watching your downloads folder for new files\n2. watching https://example.com/p for a price below 80 (every hour)\n3. “weather in Athens” every day at 07:30\n4. watching https://example.org (once a day)';
  assert.equal(c.isList(text),true);assert.equal(c.isList('Nothing is scheduled.'),false);
  const chips=c.chipsFor(text);assert.equal(chips.length,3);
  assert.equal(chips.map(x=>x.say).join('|'),'Stop watching downloads|Stop watching https://example.com/p|Stop scheduled task weather in Athens');
  for(const x of chips){const i=parseIntent(x.say);assert.equal(i.type,'schedule',x.say);assert.equal(i.op,'stop',x.say);}
});
test('the week recap gets a card whose chips lead to the log, the receipts and what you missed',()=>{
  const c=load(),text='Your week, from what Talby keeps on this PC:\n• Finished: 3 tasks.\nCounted only on this PC. Nothing was sent anywhere.';
  assert.equal(c.isRecap(text),true);assert.equal(c.isRecap('Hello'),false);
  const chips=c.chipsFor(text);assert.equal(chips.length,3);
  for(const x of chips.filter(x=>!x.quiet))assert.notEqual(parseIntent(x.say).type,'ai',x.say);
  assert.equal(parseIntent('Show Tolby’s log').topic,'tolby-log');
});
test('“What did I miss?” gets one-tap chips for doing it, its own words, and forgetting number 1',()=>{
  const c=load(),text='Tolby noticed 2 things:\n1. You have a meeting at 15:00 with no reminder. Say “Remind me before my 3 pm meeting”. (from your calendar)\n2. 2 tasks are overdue. Say “Move them to tomorrow”. (task due dates)\nSay “Tolby, do them” to add that reminder, or “Tolby, do 1” for one. “Undo that” takes it back.\nSay “Tolby, forget number 1” to stop seeing one.';
  assert.equal(c.isMissed(text),true);assert.equal(c.isMissed('Nothing slipped through.'),false);
  const chips=c.chipsFor(text);assert.equal(chips.map(x=>x.say).join('|'),'Tolby, do them|Remind me before my 3 pm meeting|Tolby, forget number 1');
  for(const x of chips)assert.notEqual(parseIntent(x.say).type,'ai',x.say);
  assert.equal(c.chipsFor('Tolby noticed 1 thing:\n1. a (b)').length,0);
});
test('each kind of card names its chips for a screen reader',()=>{
  const c=load();
  assert.equal(c.cardLabel('Tolby’s morning brief for Monday.'),'Quick replies');
  assert.equal(c.cardLabel('Tolby’s evening wrap.'),'Evening wrap quick replies');
  assert.equal(c.cardLabel('Pip’s tidy-up is done: 2 steps. “Undo that” takes back the last one.'),'Undo or see receipts');
  assert.equal(c.cardLabel('Scheduled:\n1. “a” every day'),'Stop a watch');
  assert.equal(c.cardLabel('Your week, from what Talby keeps on this PC:\nx'),'Week recap actions');
  assert.equal(c.cardLabel('Tolby held back 1 thing today:\n1. x (y)'),'See or quiet what Tolby held back');
});
test('a saved workspace reply becomes a card with its apps and a start chip',()=>{
  const c=load();
  const w=c.workspace('Saved “work mode”: Chrome, Notepad. I left out 1 other window I can’t reopen by name. Say “Start work mode” any time to open them together. Only app names are kept, never what’s inside the windows.');
  assert.deepEqual(JSON.parse(JSON.stringify(w)),{name:'work mode',apps:['Chrome','Notepad']});
  assert.equal(c.workspace('Saved as “focus time”: Calculator. Say “focus time” any time to do it all at once.'),null);
  assert.equal(c.workspace('Hello'),null);
});
test('“what do you know about me” gets a card whose chips forget habits and show rules and the log',()=>{
  const c=load(),k=require('../src/core/tolby-knows.cjs'),text=k.describeKnows({settings:{}});
  assert.equal(c.isKnows(text),true);assert.equal(c.isKnows('Hello'),false);
  const chips=c.chipsFor(text);assert.equal(chips.map(x=>x.say).join('|'),'Tolby, forget my habits|Show Tolby’s rules|Show Tolby’s log');
  assert.equal(parseIntent('Tolby, forget my habits').topic,'tolby-habits');assert.equal(parseIntent('Show Tolby’s rules').topic,'tolby-rules');assert.equal(parseIntent('Show Tolby’s log').topic,'tolby-log');
  assert.match(c.cardLabel(text),/forget/);
});
test('“What can Tolby do?” becomes a live tour card whose chips all run real Tolby commands',()=>{
  const c=load(),intro=require('../src/core/tolby-intro.cjs'),text=intro.introText('Tolby');
  assert.equal(intro.parseIntro('What can Tolby do?').topic,'tolby-intro');assert.equal(intro.parseIntro('what can you do'),null);
  assert.equal(parseIntent('What can Tolby do?').topic,'tolby-intro');
  assert.equal(c.isIntro(text),true);const chips=c.chipsFor(text);assert.equal(chips.length,4);
  assert.equal(parseIntent('Tolby, brief me now').topic,'tolby-brief');assert.equal(parseIntent('What did I miss?').topic,'tolby-missed');
  for(const x of chips)assert.notEqual(parseIntent(x.say).type,'ai',x.say);
});
test('a followed topic gets a card: more, what is waiting, and stop; the list can stop it too',()=>{
  const c=load(),text='News on World Cup, which you follow:\n1. [Final moved](https://a.example.com/1) — BBC · 1 h ago · ✓ 4 outlets';
  assert.equal(c.isBrief(text),true);assert.equal(c.cardLabel(text),'More on this topic');assert.deepEqual(Array.from(c.chipsFor(text),x=>x.say),['What’s the latest on World Cup','Tolby, what’s waiting?','Stop following World Cup']);
  assert.equal(c.isTopicStart('Following World Cup. Nothing new in the last two days yet, so you’ll hear from Tolby when there is.'),true);assert.equal(c.isTopic('Following the steps. Done.'),false);
  assert.deepEqual(Array.from(c.chipsFor('Scheduled:\n1. following news on World Cup (every hour)'),x=>x.say),['Stop following World Cup']);
  const {parseIntent}=require('../src/core/intent.cjs');for(const x of c.chipsFor(text))assert.notEqual(parseIntent(x.say).type,'ai',x.say);
});
