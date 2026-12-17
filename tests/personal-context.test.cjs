'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {personalContext,ownPhrases,closeDay}=require('../src/core/personal-context.cjs');
const at=s=>new Date(s).getTime(),H=3600000,D=24*H;
const chat=(...pairs)=>({messages:pairs.flatMap(([text,time,kind='action'])=>[{role:'user',text,time},{role:'assistant',text:'ok',kind,time:time+400,doneMs:400}])});

test('a person with nothing yet gets no invented greeting, opening or examples',()=>{
  const c=personalContext({now:at('2026-12-10T09:00'),shortcut:'Ctrl + Alt + Space'});
  assert.equal(c.greeting,'');assert.equal(c.opening,'');assert.deepEqual(c.says,[]);
  assert.equal(c.composerHint,'Ask Talby, or press Ctrl + Alt + Space and talk');
});
test('the message box hint is a real next step: a paused timer first, then an overdue task',()=>{
  const now=at('2026-12-10T09:00');
  const c=personalContext({now,tasks:[{title:'Send the invoice to Nikos',due:'2026-12-08'}],timers:[{paused:true,seconds:1500}]});
  assert.equal(c.composerHint,'Resume the timer?');assert.equal(c.facts[0].kind,'timer');
  const t=personalContext({now,tasks:[{title:'Send the invoice to Nikos',due:'2026-12-08'}]});
  assert.equal(t.opening,'“Send the invoice to Nikos” was due Tuesday.');assert.match(t.composerHint,/^“Mark send the invoice to Nikos done” or ask anything$/);
  assert.equal(t.facts[0].why,'From your task list on this PC.');
});
test('done tasks and far-away reminders are not mentioned',()=>{
  const c=personalContext({now:at('2026-12-10T09:00'),tasks:[{title:'Old',due:'2026-12-01',done:true}],reminders:[{text:'Dentist',next:at('2026-12-11T09:00')}]});
  assert.equal(c.opening,'');
});
test('greeting only after time away, and never more than the facts allow',()=>{
  const now=at('2026-12-10T09:00');
  assert.equal(personalContext({now,name:'Mike',chats:[chat(['Open Notepad',now-2*H])]}).greeting,'');
  assert.equal(personalContext({now,name:'Mike',chats:[chat(['Open Notepad',now-12*H])]}).greeting,'Good morning, Mike.');
  assert.equal(personalContext({now,name:'Mike',chats:[chat(['Open Notepad',now-3*D])]}).greeting,'Welcome back, Mike. It’s been 3 days.');
  assert.equal(personalContext({now,name:'Mike'}).greeting,'Hi Mike.');
});
test('"Your usual" is built from the person’s own requests that worked, twice or more',()=>{
  const now=at('2026-12-10T09:00');
  const chats=[chat(['Open Spotify',now-D],['open spotify.',now-2*D],['Set a timer for 25 minutes',now-D],['Set a timer for 25 minutes',now-3*D],['Set a timer for 25 minutes',now-4*D],['Open Discord',now-D,'error'],['Open Discord',now-2*D,'error'],['what is my password for the bank',now-D],['what is my password for the bank',now-2*D])];
  const says=personalContext({now,chats}).says;
  assert.deepEqual(says.map(s=>s.say),['Set a timer for 25 minutes','Open Spotify']);
  assert.equal(says[0].result,'You’ve asked this 3 times.');
  assert.deepEqual(ownPhrases([chat(['Open Spotify',now-40*D],['Open Spotify',now-41*D])],now),[],'older than 30 days is forgotten');
});
test('today’s numbers are real: count and typical time of finished requests today',()=>{
  const now=at('2026-12-10T09:00');
  const c=personalContext({now,chats:[chat(['Open Notepad',now-H],['Open Notepad',now-26*H])]});
  assert.deepEqual(c.today,{done:1,typicalMs:400});
});
test('late at night Talby knows to be brief',()=>{
  assert.equal(personalContext({now:at('2026-12-10T01:30')}).late,true);
  assert.equal(personalContext({now:at('2026-12-10T14:00')}).late,false);
});
test('a task overdue by more than a week names the date, not an ambiguous weekday',()=>{
  assert.equal(personalContext({now:at('2026-12-10T09:00'),tasks:[{title:'Tax form',due:'2026-11-20'}]}).opening,'“Tax form” was due 20 Nov.');
});
const {explain}=require('../src/core/personal-context.cjs');
test('a request said at about the same time on 3+ days is noticed, with its reason, and can be forgotten',()=>{
  const now=at('2026-12-10T12:00'),day=n=>at(`2026-12-0${n}T09:10`);
  const chats=[chat(['Open Outlook',day(5)],['Open Outlook',day(7)],['Open Outlook',day(8)])];
  const c=personalContext({now,chats});
  assert.equal(c.noticed[0].line,'You often say “Open Outlook” around 9 AM.');assert.equal(c.noticed[0].why,'Seen on 3 different days in the last 2 weeks.');
  assert.deepEqual(personalContext({now,chats,forgotten:[c.noticed[0].key]}).noticed,[]);
  assert.deepEqual(personalContext({now,chats:[chat(['Open Outlook',day(5)],['Open Outlook',day(7)])]}).noticed,[],'twice is not a routine');
});
test('asking for shorter answers twice makes Talby brief without a setting',()=>{
  const now=at('2026-12-10T12:00');
  const c=personalContext({now,chats:[chat(['Shorter please',now-3*H],['too long',now-D])]});
  assert.equal(c.short,true);assert.match(c.noticed[0].why,/2 times/);
  assert.equal(personalContext({now,chats:[chat(['Shorter',now-3*H])]}).short,false);
});
test('"How did you know?" names every signal, or says nothing personal is in use',()=>{
  const now=at('2026-12-10T09:00');
  const text=explain(personalContext({now,tasks:[{title:'Tax form',due:'2026-12-10'}]}));
  assert.match(text,/“Tax form” is due today\. From your task list on this PC\./);assert.match(text,/Forget/);
  assert.match(explain(personalContext({now})),/not using anything personal/);
});
test('the first visit of a new morning is a morning page (up to three facts)',()=>{
  const now=at('2026-12-10T08:30');
  const c=personalContext({now,chats:[chat(['Open Notepad',at('2026-12-09T18:00')])],tasks:[{title:'A',due:'2026-12-09'},{title:'B',due:'2026-12-10'}]});
  assert.equal(c.morning,true);assert.equal(c.facts.length,2);
});

test('closing the day counts what got done, offers to carry the rest, and names tomorrow',()=>{
  const now=new Date('2026-12-09T21:00');const ms=now.getTime();
  const tasks=[{title:'Send invoice',done:true,doneAt:ms-H,due:'2026-12-09'},{title:'Call the bank',done:false,due:'2026-12-09'},{title:'Book dentist',done:false,due:'2026-12-10'}];
  const text=closeDay({now,tasks,timers:[],reminders:[]});
  assert.match(text,/Call the bank/);assert.match(text,/tomorrow/i);assert.match(text,/Good night/);
});
test('closing an empty day stays short and invents nothing',()=>{
  const text=closeDay({now:new Date('2026-12-09T21:00'),tasks:[],timers:[],reminders:[]});
  assert.ok(text.length<160,text);assert.doesNotMatch(text,/undefined|NaN/);
});
test('"Close the day" is the day summary and "Start my day" is the briefing, while "Close Notepad" still closes a window',()=>{
  const {parseIntent}=require('../src/core/intent.cjs');
  assert.deepEqual(parseIntent('Close the day'),{type:'help',topic:'close-day'});
  assert.deepEqual(parseIntent('Wrap up my day'),{type:'help',topic:'close-day'});
  assert.deepEqual(parseIntent('Start my day'),{type:'briefing'});
  assert.equal(parseIntent('Close Notepad').type,'window');
});
test('first-run examples come from apps installed on this PC, and give way to the person’s own phrases',()=>{
  const {installedStarters,explain}=require('../src/core/personal-context.cjs');
  const s=installedStarters(['Microsoft Edge','Spotify','Microsoft Word','Google Chrome']);
  assert.deepEqual(s.map(x=>x.say),['Open Spotify','Set a timer for 25 minutes','Open Chrome']);assert.match(s[0].why,/installed on this PC/);
  assert.deepEqual(installedStarters(['Notepad','Calculator']),[]);
  const c=personalContext({now:at('2026-12-10T09:00'),apps:['Spotify','Slack']});assert.deepEqual(c.starters.map(x=>x.say),['Open Spotify','Set a timer for 25 minutes','Open Slack']);
  assert.match(explain(c),/“Open Spotify” is suggested: Spotify is installed on this PC/);
  for(const x of c.starters)assert.notEqual(require('../src/core/intent.cjs').parseIntent(x.say).type,'ai',x.say);
});
test('the next thing within 10 minutes is named for the tray, and the warm icon keeps transparency',()=>{
  const now=at('2026-12-10T09:52');
  const c=personalContext({now,reminders:[{text:'Stand-up call',next:at('2026-12-10T10:00')}],timers:[{label:'Tea',due:now+60000,reminder:false}]});
  assert.deepEqual(c.soon,{label:'Stand-up call',at:at('2026-12-10T10:00'),line:'Stand-up call at 10:00'});
  assert.equal(personalContext({now,reminders:[{text:'Later',next:now+30*60000}]}).soon,null);
  const {warmBitmap}=require('../src/core/tray-tint.cjs');const px=warmBitmap(Buffer.from([0,0,0,255,9,9,9,0]));assert.equal(px[3],255);assert.ok(px[2]>px[0]);assert.deepEqual([...px.subarray(4)],[9,9,9,0]);
});
test('a learned short or late-night style never shortens a request that asks for detail',()=>{
  const {contextMessages}=require('../src/core/local-ai.cjs');
  const sys=(t,p)=>JSON.stringify(contextMessages(t,[],p));
  assert.match(sys('What is DNS?',{short:true}),/shorter answers/);
  assert.doesNotMatch(sys('Expand what I copied into a detailed explanation',{short:true,late:true}),/shorter answers|late at night/);
});
