'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const G=require('../src/ui/pill-glance.js'),{project}=require('../src/ui/pill-presenter.js');
const now=1_800_000_000_000;
const user={id:'u',role:'user',text:'x',time:now-1000};
const reply=(text,kind,extra={})=>({id:'a',role:'assistant',text,kind,contentType:'response',status:'completed',time:now,...extra});
const state=(messages,extra={})=>({state:'idle',message:'',settings:{},mic:{state:'ready'},voice:{phase:'wake'},interaction:{compact:false},active:'c',timers:[],messages:[user,...messages],...extra});
const card=(s,at=now)=>G.derive(s,project(s),at);

test('a new timer shows the real time left from the snapshot, not from the reply text',()=>{
  const s=state([reply('Timer set for 25 minutes.','timer')],{timers:[{id:'t1',label:'25 minute timer',reminder:false,seconds:1500,due:now+1_490_000,fired:false}]});
  const c=card(s);
  assert.equal(c.type,'timer');assert.equal(c.id,'t1');assert.equal(G.clock(c.due-now),'24:50');assert.ok(c.progress<1&&c.progress>.99);
  assert.match(G.describe(c,now),/^Timer, 24 minutes left$/);
  // The same reply with a timer created long before is not this timer: no card is invented.
  assert.equal(card(state([reply('Timer set for 25 minutes.','timer')],{timers:[{id:'old',seconds:1500,due:now+60_000,fired:false}]})),null);
  // A fired or cancelled timer gives no ring.
  assert.equal(card(state([reply('Timer set for 25 minutes.','timer')],{timers:[{id:'t1',seconds:1500,due:now+1_490_000,fired:true}]})),null);
});

test('reminders, alarms and a timer list become rows, soonest first and paused last',()=>{
  const timers=[{id:'a',label:'Call mum',reminder:true,seconds:1200,due:now+900_000},{id:'b',label:'',seconds:600,due:now+60_000},{id:'c',label:'Tea',reminder:true,seconds:240,due:now+1,paused:true,remainingMs:30_000}];
  const c=card(state([reply('Call mum — 900 seconds left.\nTimer — 60 seconds left.\nTea — 30 seconds left · paused.','timer',{time:now-120_000})],{timers}));
  assert.equal(c.type,'timers');assert.deepEqual(c.items.map(i=>i.id),['b','a','c']);assert.equal(c.caption,'');
  assert.equal(G.timerList({timers:[{id:'x',label:'Alarm (07:30)',reminder:false,seconds:3600,due:now+5000}]},now)[0].label,'Alarm (07:30)');
});

test('the resting pill keeps the next running timer, and nothing when only paused timers remain',()=>{
  assert.deepEqual(G.mini({timers:[{id:'p',seconds:60,due:now,paused:true,remainingMs:5000},{id:'r',seconds:300,due:now+200_000}]},now),{id:'r',due:now+200_000,seconds:300,label:'Timer',reminder:false});
  assert.equal(G.mini({timers:[{id:'p',seconds:60,due:now,paused:true,remainingMs:5000}]},now),null);
  assert.equal(G.mini({timers:'nope'},now),null);
});

test('weather replies become a glyph, a range, a place and a rain gauge',()=>{
  const c=card(state([reply('Today, Athens, Greece: partly cloudy, 12–21°C, chance of rain up to 20%.\nSource: Open-Meteo.','weather')]));
  assert.deepEqual({type:c.type,icon:c.icon,low:c.low,high:c.high,rain:c.rain,place:c.place},{type:'weather',icon:'partly',low:12,high:21,rain:20,place:'Athens, Greece'});
  assert.equal(c.caption,'Today, Athens, Greece: partly cloudy, 12–21°C, chance of rain up to 20%.');
  const rain=card(state([reply('Yes, rain is likely. Tomorrow morning in London, United Kingdom: chance of rain up to 80%, light rain, 7–11°C.','weather')]));
  assert.equal(rain.icon,'rain');assert.equal(rain.place,'London, United Kingdom');assert.equal(rain.rain,80);
  const week=card(state([reply('Next 7 days in Oslo, Norway:\nWed 2: snow, -4–1°C, rain 40%\nThu 3: clear sky, -6–-1°C, rain 0%\nFri 4: thunderstorm, 2–8°C, rain 90%\nSource: Open-Meteo.','weather')]));
  assert.equal(week.type,'forecast');assert.equal(week.place,'Oslo, Norway');assert.deepEqual(week.days.map(d=>[d.icon,d.low,d.high]),[['snow',-4,1],['sun',-6,-1],['storm',2,8]]);
  // A place confirmation without numbers draws nothing.
  assert.equal(card(state([reply('Got it. I’ll use Athens, Greece for the weather.','weather')])),null);
});

test('file lists keep the type visible, shorten long names from the middle and count the rest',()=>{
  const long='Very long quarterly financial planning workbook final FINAL v12 (copy).xlsx';
  const c=card(state([reply(`5 files in Downloads:\n1. ${long} · 1.2 MB\n2. Invoice.pdf · 40 KB\n3. Notes\n4. a.png\n5. b.png`,'file')]));
  assert.equal(c.type,'list');assert.equal(c.variant,'files');assert.equal(c.caption,'5 files in Downloads');assert.equal(c.more,2);
  assert.ok(c.items[0].name.endsWith('(copy).xlsx')&&c.items[0].name.includes('…')&&Array.from(c.items[0].name).length<=64);
  assert.deepEqual(c.items.map(i=>i.kind),['sheet','pdf','file']);
  assert.equal(card(state([reply('Moved Notes.txt to Documents.','file')])),null,'a single result is words, not a list');
});

test('research sources are grouped by site and the citations stay readable',()=>{
  const c=card(state([reply('Athens is the capital [1]. It is old [2].\n\nSources:\n[1] Athens — https://en.wikipedia.org/wiki/Athens\n[2] History — https://en.wikipedia.org/wiki/History\n[3] Acropolis — https://www.britannica.com/x','research')]));
  assert.equal(c.type,'sources');assert.deepEqual(c.items.map(i=>[i.host,i.count]),[['en.wikipedia.org',2],['britannica.com',1]]);
  assert.equal(c.caption,'Athens is the capital. It is old.');assert.match(G.describe(c),/^3 sources from en\.wikipedia\.org, britannica\.com$/);
  // Only web links count as sources.
  assert.equal(card(state([reply('Text.\n\nSources:\n[1] Local — file:///C:/x','research')])),null);
});

test('sites, apps, window layouts, writing and media get their own cards',()=>{
  const web=card(state([reply('Opened and verified in Talby Chrome: Wikipedia\nhttps://www.wikipedia.org/','browser')]));
  assert.deepEqual([web.type,web.host,web.title,web.verified],['web','wikipedia.org','Wikipedia',true]);
  const app=card(state([reply('Opened Spotify. Windows confirmed its window.','app')]));assert.deepEqual([app.type,app.name,app.verified],['app','Spotify',true]);
  assert.equal(card(state([reply('Asked Windows to open Paint. Its window hasn’t appeared yet.','app')])).verb,'Opening');
  assert.deepEqual(card(state([reply('Placed Word on the left and Chrome on the right.','desktop')])).regions,[{pos:'left',name:'Word'},{pos:'right',name:'Chrome'}]);
  assert.deepEqual(card(state([reply('Only part of the layout was confirmed. Window 3 is on the left and verified. Window 5 was not confirmed on the right: moved.','desktop')])).regions,[{pos:'left',name:'Window 3'}],'an unconfirmed position is not drawn');
  const media=card(state([reply('From the open windows:\nSpotify — Song · Artist','media')]));assert.deepEqual([media.type,media.playing,media.caption],['media',true,'']);
  const report=card(state([reply('Saved your report on “Bees” to Documents › Talby reports › Bees.docx (812 words, 4 sources).','research')]));
  assert.deepEqual([report.type,report.words,report.where],['writing',812,'Bees.docx']);
});

test('dictation results show the words typed and where',()=>{
  const s=state([],{state:'idle',message:'Typed 42 words into Word.',dictation:{active:false}});
  const c=card(s);assert.deepEqual([c.type,c.words,c.where,c.verb],['writing',42,'Word','Typed']);
});

test('multi-step work shows real steps only, never a guessed progress',()=>{
  const running=state([],{state:'executing',requestPending:true,interaction:{compact:false,task:{kind:'research',status:'running',step:{current:2,total:4,completed:1},message:'Reading sources'}}});
  const c=card(running);assert.deepEqual([c.type,c.current,c.total,c.done,c.label],['steps',2,4,1,'Reading sources']);
  for(const step of [null,{current:1,total:1},{current:5,total:4},{current:0,total:3},{current:1,total:99}])assert.equal(card(state([],{state:'executing',requestPending:true,interaction:{compact:false,task:{status:'running',step}}})),null);
});

test('no card while words stream, after an error, for a question, or in the resting pill',()=>{
  assert.equal(card(state([reply('Today, Athens: clear sky, 10–18°C','weather',{status:'streaming'})])),null);
  assert.equal(card(state([reply('Today, Athens: clear sky, 10–18°C','weather',{status:'interrupted'})])),null);
  assert.equal(card(state([reply('Chrome isn’t connected.','error',{contentType:'recovery'})],{state:'error',message:'Chrome isn’t connected.'})),null);
  assert.equal(card(state([reply('Opened Spotify. Windows confirmed its window.','app')],{interaction:{compact:true}})),null);
  assert.equal(card(state([reply('Dear team, the launch moves to Friday.','ai')])),null,'a plain answer stays words');
  assert.equal(G.derive(null,null),null);
});

test('helpers: clock, spoken time and stable colours',()=>{
  assert.equal(G.clock(0),'00:00');assert.equal(G.clock(59_001),'01:00');assert.equal(G.clock(3_725_000),'1:02:05');assert.equal(G.clock(NaN),'00:00');
  assert.equal(G.spoken(90_000),'1 minute 30 seconds');assert.equal(G.spoken(3_600_000),'1 hour');
  assert.equal(G.hue('wikipedia.org'),G.hue('wikipedia.org'));assert.ok(G.hue('a')>=0&&G.hue('a')<360);
});

test('round two: quick answers, definitions, a finished timer, the day and a plan',()=>{
  const calc=card(state([{...user,text:'what is 1250*12'},reply('15000','calculation')]));
  assert.deepEqual([calc.type,calc.question,calc.value],['answer','1250 × 12','15,000']);
  assert.equal(card(state([reply('Use up to 160 characters in a calculation.','calculation')])),null,'words are not a number');
  const word=card(state([reply('**serendipity**\n*noun*: Fortunate discovery by accident.\n*verb*: 1. a 2. b\n\nSource: Wiktionary (https://en.wiktionary.org/wiki/serendipity)','define')]));
  assert.deepEqual([word.type,word.word,word.parts,word.source,word.caption],['define','serendipity',['noun','verb'],'Wiktionary','Fortunate discovery by accident.']);
  const done=card(state([reply('Your 300-second timer is complete.','timer')]));
  assert.deepEqual([done.type,done.label,done.caption],['done','5-minute timer','Your 5-minute timer is done.']);
  assert.equal(card(state([reply('Your 3600-second timer is complete.','timer')])).label,'1-hour timer');
  assert.equal(card(state([reply('Your 9-minute timer is complete.','timer')])).label,'9-minute timer');
  assert.equal(card(state([reply('Your '+require('../src/core/everyday-commands.cjs').timerName(5400)+' is complete.','timer')])).label,'90-minute timer');
  assert.deepEqual([card(state([reply('Reminder: Call mum','timer')])).label],['Call mum']);
  const day=card(state([reply('Wednesday, 2 December.\nToday, Athens: clear sky, 10–18°C.\nTasks: 1 overdue, 2 due today (6 open in total).\n1. Send invoice · due yesterday\n2. Call bank · due today\nCalendar and email aren’t connected yet.','briefing')]));
  assert.deepEqual([day.type,day.date,day.overdue,day.today,day.open,day.items.map(i=>[i.name,i.late])],['agenda','Wednesday, 2 December',1,2,6,[['Send invoice',true],['Call bank',false]]]);
  assert.equal(day.caption,'Today, Athens: clear sky, 10–18°C.');
  const planned=state([reply('Here is the plan.','ai')],{state:'waiting',plan:{id:'p',state:'review',current:0,steps:[{label:'Open app · Word',risk:'low'},{label:'Create a document',risk:'high'},{label:'a',risk:'low'},{label:'b',risk:'low'}]}});
  const p=card(planned);assert.deepEqual([p.type,p.total,p.more,p.items[1].risk],['plan',4,1,true]);
  assert.match(G.describe(p),/2\. Create a document \(changes something\)/);
});

test('pausing or resuming shows that timer, read back from the snapshot',()=>{
  const timers=[{id:'p',label:'Tea',reminder:true,seconds:600,due:now,paused:true,remainingMs:240_000},{id:'r',label:'',seconds:300,due:now+100_000}];
  assert.equal(card(state([reply('Paused “Tea” with 4 minutes left. Say “resume the timer” to continue.','timer')],{timers})).id,'p');
  assert.equal(card(state([reply('Resumed your timer. 2 minutes left.','timer')],{timers})).id,'r');
  assert.equal(card(state([reply('Resumed your timer. 2 minutes left.','timer')],{timers:[...timers,{id:'r2',seconds:300,due:now+5000}]})),null,'two running timers: no guess');
});

test('long tasks carry their start time so the card can show elapsed time',()=>{
  const c=card(state([],{state:'executing',requestPending:true,interaction:{compact:false,task:{status:'running',createdAt:now-14_000,step:{current:1,total:3},message:'Reading'}}}));
  assert.equal(c.started,now-14_000);
});
