'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {validateAction}=require('../src/core/action-registry.cjs');

test('a new folder can be named with its place first or last',()=>{
  for(const t of ['Create a new folder on the desktop called Taxes','make a folder in my desktop named Taxes','create a folder called Taxes on the desktop'])
    assert.deepEqual(interpretRequest(t),{type:'files',op:'mkdir',name:'Taxes',folder:'desktop'},t);
  assert.deepEqual(interpretRequest('create a folder called Taxes'),{type:'files',op:'mkdir',name:'Taxes'});
});
test('the Start menu and the Windows key open the Start menu',()=>{
  for(const t of ['open the start menu','open start','press windows key','press the windows key','start menu'])assert.deepEqual(interpretRequest(t),{type:'start-menu'},t);
  assert.deepEqual(validateAction({type:'start-menu'}),{type:'start-menu'});
  assert.throws(()=>validateAction({type:'start-menu',extra:1}));
});
test('restart an app closes it and opens it again, a computer restart stays a power action',()=>{
  const r=interpretRequest('restart chrome');assert.equal(r.type,'plan');assert.deepEqual(r.steps.map(s=>s.type),['window','app']);
  assert.equal(interpretRequest('restart the computer').type,'power');
  assert.notEqual(interpretRequest('restart foobarbaz').type,'plan');
});
test('files can be found by name',()=>{
  for(const t of ['find files named invoice','find invoice files'])assert.deepEqual(interpretRequest(t),{type:'files',op:'search',query:'invoice'},t);
  assert.equal(interpretRequest('find large files').op,'largest');
});
test('messages are drafted, never sent',()=>{
  const m=interpretRequest('WhatsApp george hi');assert.equal(m.type,'ai');assert.match(m.text,/george: hi/);
  assert.equal(interpretRequest('Email Anna about lunch tomorrow').type,'ai');
  const ask=interpretRequest('email anna');assert.equal(ask.type,'clarify');assert.match(ask.message,/never sends/);
  assert.equal(interpretRequest('message me later').type,'ai');
});
test('install opens the Store search instead of refusing',()=>{
  assert.deepEqual(interpretRequest('install vlc'),{type:'address',host:'apps.microsoft.com',url:'https://apps.microsoft.com/search?query=vlc'});
  assert.equal(interpretRequest('install it').type,'blocked');
});
test('two apps side by side, with or without a verb',()=>{
  for(const t of ['chrome and notepad side by side','put chrome and notepad next to each other'])assert.equal(interpretRequest(t).clarification.kind,'desktop-split',t);
});
test('a refusal names the closest thing that works',()=>{
  const r=interpretRequest('delete my photos from onedrive');assert.equal(r.type,'blocked');assert.match(r.message,/not connected to a Talby tool yet/);
});

test('more everyday phrasings that used to fall to chat',(t)=>{t.mock.timers.enable({apis:['Date'],now:new Date(2026,11,16,14,0,0).getTime()});
  assert.equal(interpretRequest('remind me tomorrow to buy milk').label,'buy milk (tomorrow 09:00)');
  assert.equal(interpretRequest('remind me tomorrow').type,'clarify');
  assert.deepEqual(interpretRequest('close tab'),{type:'keys',combo:'ctrl+w',repeat:1});
  assert.deepEqual(interpretRequest('open a new window'),{type:'keys',combo:'ctrl+n',repeat:1});
  assert.deepEqual(interpretRequest('open the last file i downloaded'),{type:'files',op:'open',kind:'file',folder:'downloads'});
  assert.equal(interpretRequest('make it brighter').control,'brightness-up');
  assert.equal(interpretRequest('make it dimmer').control,'brightness-down');
  assert.equal(interpretRequest('set a stopwatch').type,'stopwatch');
  assert.equal(interpretRequest('move chrome to the left half').clarification.kind,'desktop-position');
  const w=interpretRequest('next window');assert.equal(w.type,'clarify');assert.match(w.message,/Switch to Chrome/);
  assert.equal(interpretRequest('next song').type,'media');
});

test('typed typos still run the command, questions are never rewritten',()=>{
  assert.deepEqual(interpretRequest('opne chrome'),{type:'app',target:'chrome'});
  assert.equal(interpretRequest('set a timmer for 5 minutes').type,'timer');
  assert.equal(interpretRequest('turn the volum up').type,'system');
  assert.equal(interpretRequest('screnshot').type,'screenshot');
  assert.equal(interpretRequest('pls open chrome').type,'app');
  for(const q of ['what is a timer','explain volume knobs','the cat sat','how do I open a bank account'])assert.equal(interpretRequest(q).type,'ai',q);
});

test('files, windows and folders: more everyday phrasings',()=>{
  assert.deepEqual(interpretRequest('what files changed today'),{type:'files',op:'recent',days:0});
  assert.deepEqual(interpretRequest('which files did i edit this week'),{type:'files',op:'recent',days:7});
  assert.deepEqual(interpretRequest('bring chrome to the front'),{type:'window',op:'focus',app:'chrome'});
  assert.deepEqual(interpretRequest('focus chrome'),{type:'window',op:'focus',app:'chrome'});
  assert.deepEqual(interpretRequest('clean up my downloads'),{type:'files',op:'sort',name:'downloads'});
  assert.equal(interpretRequest('organize my thoughts').type,'ai');
  assert.equal(interpretRequest('clean up my room').type,'ai');
});

test('every discovery suggestion on the opening screen runs a real local action',()=>{
  const src=require('node:fs').readFileSync(require.resolve('../src/ui/app.js'),'utf8');
  const says=[...src.matchAll(/\{say:'([^']+)',result:/g)].map(m=>m[1]);
  assert.ok(says.length>=6);
  for(const say of says){const r=interpretRequest(say);assert.ok(!['ai','blocked'].includes(r.type),say+' -> '+r.type);}
});

test('trailing please, thanks and question marks never end up inside a name; questions keep their words',()=>{
  assert.equal(interpretRequest('switch to word please').app,'word');
  assert.equal(interpretRequest('rename todo.txt to shopping.txt?').to,'shopping.txt');
  assert.equal(interpretRequest('Could you please open Notepad for me?').target,'notepad');
  assert.equal(interpretRequest('What is the capital of France?').text,'What is the capital of France?');
  assert.equal(interpretRequest('organize my desktop?').op,'sort');
});

test('spoken clock times are clocks, not sums ("eight fifteen" is 8:15, not 23)',(t)=>{t.mock.timers.enable({apis:['Date'],now:new Date(2026,11,16,6,0,0).getTime()});
  const label=t=>interpretRequest(t).label;
  assert.equal(label('set an alarm for six thirty'),'Alarm (06:30)');
  assert.equal(label('set an alarm for six oh five'),'Alarm (06:05)');
  assert.match(label('remind me tomorrow at eight fifteen to call'),/tomorrow 08:15/);
  assert.match(label('remind me at six thirty to call mom'),/06:30/);
  assert.match(label('remind me at half past five to stretch'),/17:30/);
  assert.equal(interpretRequest('set a timer for one hour thirty minutes').seconds,5400);
  assert.equal(interpretRequest('remind me in twenty five minutes to call').seconds,1500);
  assert.equal(interpretRequest('volume sixty five').level,65);
});

test('browser tab and page shortcuts by name',()=>{
  const combo=t=>interpretRequest(t).combo;
  assert.equal(combo('next tab'),'ctrl+tab');assert.equal(combo('previous tab'),'ctrl+shift+tab');
  assert.equal(combo('go to the second tab'),'ctrl+2');assert.equal(combo('go to the last tab'),'ctrl+9');
  assert.equal(combo('go to tab 3'),'ctrl+3');assert.equal(combo('show my browsing history'),'ctrl+h');
  assert.equal(combo('clear my browsing history'),'ctrl+shift+delete');assert.equal(combo('open the downloads page'),'ctrl+j');
  assert.equal(combo('open a new tab in chrome'),'ctrl+t');
  assert.equal(interpretRequest('show my downloads').type,'known-folder');
});
test('"new line" while dictating presses Enter',()=>{
  for(const t of ['new line','new paragraph','add a new line'])assert.deepEqual(interpretRequest(t),{type:'keys',combo:'enter',repeat:1},t);
});
test('dictation helpers: spoken punctuation, scratch that, stop dictating',()=>{
  assert.deepEqual(interpretRequest('write dear john comma'),{type:'keys',text:'dear john,',repeat:1});
  assert.deepEqual(interpretRequest('type thanks period'),{type:'keys',text:'thanks.',repeat:1});
  assert.equal(interpretRequest('write an email to my boss').type===undefined||interpretRequest('write an email to my boss').type!=='keys',true);
  assert.equal(interpretRequest('scratch that').combo,'ctrl+z');assert.equal(interpretRequest('delete that').combo,'ctrl+z');
  assert.equal(interpretRequest('stop dictating').topic,'command-mode');
});
test('messages to "my landlord/dad" are drafted, never sent',()=>{
  for(const t of ['email my landlord that rent is late','text my dad I will be late']){const r=interpretRequest(t);assert.equal(r.type,'ai',t);assert.equal(r.fromWrite,true);}
  assert.notEqual(interpretRequest('email my invoices to bob').type,'ai');
});
test('monitor moves are done and "what is using my CPU" is answered',()=>{
  for(const t of ['move this to my second monitor','move chrome to the other screen']){const r=interpretRequest(t);assert.deepEqual([r.type,r.op,r.to],['window','screen','other'],t);}
  for(const t of ["what's using my cpu",'which app uses the most memory','what is eating my ram'])assert.deepEqual(interpretRequest(t),{type:'system',control:'health'},t);
});
test('focus mode and focus timer start a focus session, not a window switch',()=>{
  assert.deepEqual(interpretRequest('set focus mode for 25 minutes'),{type:'timer',seconds:1500,label:'Focus session'});
  assert.deepEqual(interpretRequest('focus timer 45 minutes'),{type:'timer',seconds:2700,label:'Focus session'});
  assert.equal(interpretRequest('focus chrome').type,'window');
});
test('deleting a file is never silent; muting a tab explains Chrome; "file named" is stripped',()=>{
  const d=interpretRequest('delete the file named old notes');assert.equal(d.type,'clarify');assert.match(d.message,/Find files named old notes/);assert.equal(interpretRequest('delete all reminders').type,'timer-cancel');
  assert.match(interpretRequest('mute this tab').message,/Mute site/);
  assert.equal(interpretRequest('move the file named taxes to documents').name,'taxes');
});
test('"check the box" clicks a checkbox; "type X in the first field" explains instead of typing the sentence',()=>{
  assert.deepEqual(interpretRequest('check the box'),{type:'click',name:'checkbox',want:'on'});
  assert.deepEqual(interpretRequest('tick the second checkbox'),{type:'click',name:'checkbox',want:'on',pick:2});
  const r=interpretRequest('type my name in the first field');assert.equal(r.type,'clarify');assert.match(r.message,/Click the field first/);
  assert.equal(interpretRequest('type hello world').text,'hello world');
});
test('right-click and double-click by name reach the sight click with how',async()=>{
  assert.deepEqual(interpretRequest('double click Archive now'),{type:'click',name:'archive now',how:'double'});
  assert.deepEqual(interpretRequest('right click the second item'),{type:'click',name:'item',how:'right',pick:2});
  assert.equal(validateAction({type:'click',name:'Save',how:'right'}).how,'right');
  assert.throws(()=>validateAction({type:'click',name:'Save',how:'middle'}));
  const {clickBySight}=require('../src/core/click-by-sight.cjs');let seen;
  const win={handle:'1F',bounds:{x:0,y:0,width:100,height:100},app:'notepad',pid:5};
  const r=await clickBySight('Archive now',{how:'double',front:async()=>win,capture:async()=>({file:'x',cleanup:async()=>{}}),
    ocr:async()=>({width:100,height:100,lines:[{text:'Archive now',words:[{text:'Archive',x:10,y:10,width:20,height:10},{text:'now',x:32,y:10,width:15,height:10}]}]}),
    click:async p=>{seen=p;return {window:win};}});
  assert.equal(seen.how,'double');assert.equal(r.sight,true);
});
test('"what is in my documents", "undo the last move" and "snooze for 10 minutes" do what they say',()=>{
  assert.deepEqual(interpretRequest("show me what's in my documents"),{type:'known-folder',folder:'documents'});
  assert.deepEqual(interpretRequest("what's in my downloads folder?"),{type:'known-folder',folder:'downloads'});
  assert.deepEqual(interpretRequest('undo the last move'),{type:'files',op:'undo'});
  assert.deepEqual(interpretRequest('put the file back'),{type:'files',op:'undo'});
  assert.deepEqual(interpretRequest('snooze for 10 minutes'),{type:'timer',seconds:600,label:'Snooze'});
});
test('"shut up", "quiet" and "that\'s enough" stop Talby speaking',()=>{
  for(const t of ['shut up','quiet','quiet down',"that's enough"])assert.deepEqual(interpretRequest(t),{type:'speak',op:'stop'},t);
});
test('"schedule lunch with Tom on Friday at noon" is a calendar event without saying "calendar"',()=>{
  const r=interpretRequest('schedule lunch with Tom on Friday at noon');
  assert.equal(r.type,'calendar');assert.equal(r.op,'add');assert.equal(r.title,'Lunch with Tom');assert.equal(r.time,'12:00');
  assert.notEqual(interpretRequest('book a flight to Rome tomorrow').type,'calendar');
});
test('last note reads, and list or note removal points to the safe route',()=>{
  assert.deepEqual(interpretRequest('read my last note'),{type:'notes',op:'list'});
  assert.match(interpretRequest('remove buy bread from my list').message,/Mark buy bread as done/);
  assert.match(interpretRequest('delete my last note').message,/Open my notes/);
});
test('browser view shortcuts, night light suffix, notes and reminders questions',()=>{
  const combo=t=>interpretRequest(t).combo;
  assert.equal(combo('hard refresh'),'ctrl+shift+r');assert.equal(combo('full screen'),'f11');assert.equal(combo('exit full screen'),'f11');assert.equal(combo('view page source'),'ctrl+u');
  assert.equal(interpretRequest('night light on').control,'nightlight-settings');
  assert.deepEqual(interpretRequest('what notes do I have'),{type:'notes',op:'list'});
  assert.equal(interpretRequest('what are my reminders for today').type,'timer-list');
});
test('"copy the URL" selects the address bar and copies it',()=>{
  const r=interpretRequest('copy the url');assert.equal(r.type,'plan');assert.deepEqual(r.steps.map(x=>x.combo),['ctrl+l','ctrl+c']);
  for(const step of r.steps)assert.equal(validateAction(step).type,'keys');
});
test('screen chores said as goals click the named button; closing is never guessed',()=>{
  assert.deepEqual(interpretRequest('accept the cookies'),{type:'click',name:'accept'});
  assert.deepEqual(interpretRequest('go to the next page'),{type:'click',name:'next'});
  assert.deepEqual(interpretRequest('submit the form'),{type:'click',name:'submit'});
  assert.notEqual(interpretRequest('close the popup').name,'close');
});
test('"try again" repeats the last action and "open the other one" asks for a name',()=>{
  for(const t of ['try again','retry','try that again'])assert.deepEqual(interpretRequest(t),{type:'undo',op:'again'});
  const r=interpretRequest('open the other one');assert.equal(r.type,'clarify');assert.match(r.message,/Open Chrome/);
});
test('"click the last link" and "fill in my email" explain what works instead of guessing',()=>{
  assert.match(interpretRequest('click the last link').message,/words on them/);
  assert.match(interpretRequest('fill in my email').message,/Click the email box/);
  assert.equal(interpretRequest('click the second button').pick,2);
});
test('cancelling or moving a calendar event is explained, not guessed',()=>{
  for(const t of ['cancel my meeting','move my meeting to 4pm','reschedule my dentist appointment','delete the event tomorrow'])
    assert.match(interpretRequest(t).message,/can’t change or cancel/);
  assert.equal(interpretRequest('delete my reminders').type,'timer-cancel');
});
test('editing shortcuts said in words: cut, bold, italic, underline, delete word, select all and copy',()=>{
  const k=t=>interpretRequest(t).combo;
  assert.equal(k('cut that'),'ctrl+x');assert.equal(k('make it bold'),'ctrl+b');assert.equal(k('italic'),'ctrl+i');
  assert.equal(k('underline this'),'ctrl+u');assert.equal(k('undo typing'),'ctrl+z');assert.equal(k('delete that word'),'ctrl+backspace');
  const r=interpretRequest('select all and copy');assert.equal(r.type,'plan');assert.deepEqual(r.steps.map(x=>x.combo),['ctrl+a','ctrl+c']);
  for(const step of r.steps)assert.equal(validateAction(step).type,'keys');
});
test('"wifi status" runs the connection check, and "which wifi am I on" gives its name',()=>{
  for(const t of ['wifi status',"what's my wifi"])assert.deepEqual(interpretRequest(t),{type:'system',control:'internet'});
  assert.deepEqual(interpretRequest('which wifi am I on'),{type:'system',control:'state',what:'wifi-name'});
  assert.equal(interpretRequest('turn off wifi').control,'wifi-settings');
});
test('searching quick notes finds matching lines; clearing a list is explained',async()=>{
  assert.deepEqual(interpretRequest('search my notes for budget'),{type:'notes',op:'search',query:'budget'});
  assert.equal(interpretRequest('find notes about the trip').query,'trip');
  assert.match(interpretRequest('clear my shopping list').message,/Mark milk as done/);
  const {runNotes}=require('../src/core/quick-notes.cjs');
  const fs={readFile:async()=>'# Notes\n- 2026-12-01 09:00 · Budget meeting with Anna\n- 2026-12-02 10:00 · Call dentist\n'};
  const hit=await runNotes({type:'notes',op:'search',query:'budget'},{file:'x',fs});
  assert.match(hit.message,/1 note mentions “budget”[\s\S]*Budget meeting/);
  const miss=await runNotes({type:'notes',op:'search',query:'zebra'},{file:'x',fs});
  assert.match(miss.message,/No note mentions “zebra”/);
});
test('folder size: asked in words, adds up sizes only, stops on huge folders',async()=>{
  assert.deepEqual(interpretRequest('how big is my downloads folder'),{type:'known-folder',folder:'downloads',size:true});
  assert.deepEqual(interpretRequest('how much space does my desktop take'),{type:'known-folder',folder:'desktop',size:true});
  assert.equal(validateAction({type:'known-folder',folder:'music',size:true}).size,true);
  assert.equal(interpretRequest('open my downloads').size,undefined);
  const {runFolderSize,folderSize}=require('../src/core/folder-size.cjs');
  const os=require('node:os'),fsx=require('node:fs'),path=require('node:path');
  const dir=fsx.mkdtempSync(path.join(os.tmpdir(),'fs-'));fsx.mkdirSync(path.join(dir,'sub'));
  fsx.writeFileSync(path.join(dir,'a.txt'),'x'.repeat(2048));fsx.writeFileSync(path.join(dir,'sub','b.bin'),'y'.repeat(4096));
  const r=await runFolderSize(dir,'Downloads');
  assert.match(r.message,/is 6 KB in 2 files\. The biggest is b\.bin \(4 KB\)/);
  assert.equal((await folderSize(dir,{maxFiles:1})).partial,true);
  assert.match((await runFolderSize(fsx.mkdtempSync(path.join(os.tmpdir(),'fs-')),'Desktop')).message,/is empty/);
});
test('folder size evidence is accepted by the result check',()=>{
  const {validateActionResult}=require('../src/core/action-registry.cjs');
  assert.doesNotThrow(()=>validateActionResult('known-folder',{message:'Your Downloads folder is 6 KB in 2 files.',kind:'file',evidence:{state:'verified',method:'file-size-scan'}},{type:'known-folder',folder:'downloads',size:true}));
});
test('"sort downloads by date" teaches the column header instead of guessing',()=>{
  assert.match(interpretRequest('sort downloads by date').message,/Open my downloads[\s\S]*Date modified/);
  assert.match(interpretRequest('sort my documents by size').message,/Size column/);
});
test('"is Chrome open?" checks the window list and answers yes or no',async()=>{
  assert.deepEqual(interpretRequest('is chrome open'),{type:'window',op:'check',app:'chrome'});
  assert.equal(interpretRequest('is the internet working').type,'system');
  const {runWindowAction}=require('../src/core/window-control.cjs');
  const host={call:async()=>({windows:[{app:'chrome',pid:9,handle:1,title:'x'},{app:'chrome',pid:9,handle:2,title:'y'}]})};
  assert.match((await runWindowAction({type:'window',op:'check',app:'chrome'},{host})).message,/^Yes, .*Chrome.* is open \(2 windows\)/);
  assert.match((await runWindowAction({type:'window',op:'check',app:'notepad'},{host})).message,/^No, .*Notepad.* isn’t open/);
});
test('"pomodoro" starts a 25 minute focus timer and "egg timer" asks how runny',()=>{
  assert.deepEqual(interpretRequest('pomodoro'),{type:'timer',seconds:1500,label:'Focus session'});
  assert.match(interpretRequest('egg timer').message,/6 minutes/);
  assert.notEqual(interpretRequest('what is the pomodoro technique').type,'timer');
});

test('"download this file" is not sent to the Microsoft Store, "download vlc" still is',()=>{
  const r=require('../src/core/request-routing.cjs');
  assert.notEqual(r.previewRoute('download this file').host,'apps.microsoft.com');
  assert.equal(r.previewRoute('download vlc').host,'apps.microsoft.com');
});

test('more ways to ask Talby to draw on the screen all find the control',()=>{
  const r=require('../src/core/request-routing.cjs');
  for(const [t,q] of [['box the send button','send'],['put a ring around file','file'],['draw a circle around the volume icon','volume'],['cross out the close button','close'],['draw a line under the heading','heading']]){
    const x=r.previewRoute(t);assert.equal(x.type,'numbers',t);assert.equal(x.query,q,t);
  }
  assert.notEqual(r.previewRoute('mark my words').type,'numbers');
});

test('"screen brightness" wording works like "brightness"',()=>{
  const r=require('../src/core/request-routing.cjs');
  assert.equal(r.previewRoute('turn the screen brightness up').control,'brightness-up');
  assert.equal(r.previewRoute('screen brightness down').control,'brightness-down');
  assert.equal(r.previewRoute('set screen brightness to 40').level,40);
});

test('typed words keep a closing "thank you"',()=>{
  const r=require('../src/core/request-routing.cjs');
  assert.equal(r.interpretRequest('write dear sir comma new line thank you').text,'dear sir, new line thank you');
  assert.equal(r.interpretRequest('type hello thanks').text,'hello thanks');
  assert.equal(r.interpretRequest('open notepad please').target,'notepad');
});

test('"wake me up at 6:30" means the morning, 6:30 pm still works',()=>{
  const r=require('../src/core/request-routing.cjs');
  assert.match(r.previewRoute('wake me up at 6:30').label,/06:30/);
  assert.match(r.previewRoute('wake me up at 6:30 pm').label,/18:30/);
});

test('"read my emails", "summarize my inbox" and "who emailed me" use the email glance',()=>{
  for(const t of ['read my emails','summarize my inbox','who emailed me'])assert.deepEqual(interpretRequest(t),{type:'help',topic:'mail-unread'});
});
test('questions about Talby itself get short true answers: version, contact, who, privacy',()=>{
  const {parseAbout,aboutAnswer}=require('../src/core/about-talby.cjs');
  assert.equal(parseAbout('what version are you'),'version');assert.equal(parseAbout('report a bug'),'contact');
  assert.equal(parseAbout('who made you'),'who');assert.equal(parseAbout('is my data private'),'privacy');
  assert.equal(parseAbout('what version of python is installed'),null);assert.equal(parseAbout('what is a bug'),null);
  assert.match(interpretRequest('contact support').message,/librys2026@gmail\.com/);
  assert.match(interpretRequest('what version are you').message,/^I’m Talby \d/);
  assert.match(aboutAnswer('privacy'),/stay on this PC/);
});

test('calendar: "am I free tomorrow afternoon" and "what time is my first meeting" stay on the PC',()=>{
  const r=require('../src/core/request-routing.cjs');
  assert.deepEqual([r.previewRoute('am I free tomorrow afternoon').op,r.previewRoute('am I free tomorrow afternoon').span],['free','tomorrow']);
  assert.deepEqual([r.previewRoute('what time is my first meeting tomorrow').op,r.previewRoute('what time is my first meeting tomorrow').span],['list','tomorrow']);
});
test('voice setup questions (wake word, shortcut, microphone, spoken answers) point to the right Settings section',()=>{
  const {parseAbout}=require('../src/core/about-talby.cjs');
  assert.equal(parseAbout('turn off the wake word'),'wake');assert.equal(parseAbout('what is the shortcut'),'shortcut');
  assert.equal(parseAbout('change my microphone'),'mic');assert.equal(parseAbout('turn off sound effects'),'spoken');for(const t of ['stop reading answers','read answers out loud','turn on spoken answers','use a different voice','mute your voice'])assert.equal(interpretRequest(t).type,'speak',t);
  assert.match(interpretRequest('change my microphone').message,/Microphone and language/);
  assert.equal(interpretRequest('stop talking').type,'speak');
  assert.equal(parseAbout('turn off the lights'),null);
});

test('"open apps and features" is one Settings page, not two apps',()=>{
  const r=require('../src/core/request-routing.cjs');
  for(const t of ['open apps and features','open programs and features']){const x=r.previewRoute(t);assert.equal(x.type,'system',t);assert.equal(x.page,'apps',t);}
  assert.equal(r.previewRoute('open chrome and notepad').route,'workflow');
});

test('chat shorthand and typos: "can u open spotify", "lock the computr", "maximse the window"',()=>{
  const r=require('../src/core/request-routing.cjs');
  assert.equal(r.previewRoute('can u open spotify').target,'spotify');
  assert.equal(r.previewRoute('lock the computr').control,'lock');
  assert.equal(r.previewRoute('maximse the window').op,'maximize');
  assert.equal(r.previewRoute('what is u').route,'answer');
});

test('accessibility settings by word: captions, animations, bigger mouse open the right Settings page',()=>{
  const pg=t=>{const r=interpretRequest(t);assert.equal(r.type,'system',t);assert.equal(r.control,'settings',t);return r.page;};
  assert.equal(pg('turn on captions'),'captions');assert.equal(pg('sticky keys settings'),'sticky-keys');assert.equal(interpretRequest('turn on sticky keys').control,'tweak');
  assert.equal(pg('turn off animations'),'visual-effects');assert.equal(pg('make the mouse bigger'),'pointer');
  for(const t of ['turn on captions','reduce motion'])assert.equal(validateAction(interpretRequest(t)).type,'system');
});
test('sunrise and sunset come from the forecast service, never from a guess',async()=>{
  const {runWeather,parseWeatherCommand}=require('../src/core/weather.cjs');
  assert.equal(parseWeatherCommand('when is sunset').question,'sun');assert.equal(parseWeatherCommand('sunrise tomorrow').day,'tomorrow');
  assert.equal(parseWeatherCommand('what is sunset'),null);
  const home={name:'Athens',country:'Greece',lat:37.98,lon:23.72};
  const body=(withSun)=>({daily:{time:['2026-12-17','2026-12-18'],...(withSun?{sunrise:['2026-12-17T07:21','2026-12-18T07:22'],sunset:['2026-12-17T17:03','2026-12-18T17:03']}:{}),weather_code:[1,1],temperature_2m_max:[15,15],temperature_2m_min:[8,8],precipitation_probability_max:[0,0]},hourly:{time:['2026-12-17T12:00','2026-12-18T12:00'],temperature_2m:[12,12],precipitation_probability:[0,0],weather_code:[1,1]}});
  const mk=b=>async()=>({ok:true,status:200,json:async()=>b,text:async()=>JSON.stringify(b)});
  const r=await runWeather({type:'weather',op:'forecast',day:'tomorrow',question:'sun'},{fetch:mk(body(true)),home});
  assert.match(r.message,/Tomorrow in Athens, Greece: sunrise 07:22, sunset 17:03/);
  await assert.rejects(()=>runWeather({type:'weather',op:'forecast',day:'today',question:'sun'},{fetch:mk(body(false)),home}),/sunrise and sunset|couldn|reach|weather/i);
});
test('workspaces: "save my open apps as work mode" keeps app names only and "start work mode" finds it',async()=>{
  const {parseWorkspace,stepsFromWindows,runWorkspace}=require('../src/core/workspaces.cjs');
  assert.deepEqual(interpretRequest('save my open apps as work mode'),{type:'teach',name:'work mode',from:'open-apps'});
  assert.equal(parseWorkspace('save my notes as work'),null);assert.equal(parseWorkspace('save the pdf as report'),null);
  assert.deepEqual(validateAction({type:'teach',name:'work mode',from:'open-apps'}),{type:'teach',name:'work mode',from:'open-apps'});
  const wins=[{app:'chrome',pid:1,title:'Secret bank page'},{app:'notepad',pid:2,title:'passwords.txt'},{app:'explorer',pid:3},{app:'weirdapp',pid:4},{app:'chrome',pid:5}];
  const got=stepsFromWindows(wins,{talbyPid:9});assert.deepEqual(got.steps,[{type:'app',target:'chrome'},{type:'app',target:'notepad'}]);
  let saved=null;const r=await runWorkspace({type:'teach',name:'work mode',from:'open-apps'},{host:{call:async()=>({windows:wins})},talbyPid:9,save:async(n,s)=>{saved={n,s};}});
  assert.match(r.message,/Saved “work mode”: Chrome, Notepad\. I left out 1 other window/);assert.match(r.message,/never what’s inside/);
  assert.equal(JSON.stringify(saved).includes('Secret'),false);assert.equal(JSON.stringify(saved).includes('passwords'),false);
  const none=await runWorkspace({type:'teach',name:'work mode',from:'open-apps'},{host:{call:async()=>({windows:[]})},talbyPid:9,save:async()=>{throw new Error('should not save');}});
  assert.match(none.message,/don’t see any open apps/);
  const {PersonalMemory}=require('../src/core/personal-memory.cjs');const disk=new Map();
  const m=new PersonalMemory({sessionId:'s',now:()=>1800000000000,load:async id=>disk.has(id)?structuredClone(disk.get(id)):null,save:async(id,d)=>disk.set(id,structuredClone(d))});
  await m.putShortcut('local',{name:'work mode',steps:saved.s});
  for(const say of ['work mode','Start work mode','run my work mode','launch the work mode'])assert.equal((await m.resolve('local',say))?.name,'work mode',say);
  assert.equal(await m.resolve('local','open chrome'),null);
});

test('clipboard history: search by topic and bring back an older copy',()=>{
  const r=require('../src/core/request-routing.cjs');
  const a=r.previewRoute('what did I copy about pricing');assert.deepEqual([a.type,a.op,a.query],['clip-history','find','pricing']);
  assert.equal(r.previewRoute('copy my second last copy').item,2);
  assert.equal(r.previewRoute('copy my third copy').item,3);
});

test('"save my workspace as X" is Teach by doing',()=>{
  const r=require('../src/core/request-routing.cjs');
  assert.deepEqual([r.previewRoute('save my workspace as morning setup').type,r.previewRoute('save my workspace as morning setup').name],['teach','morning setup']);
});

test('repeating reminders are stopped by naming what they were for, and minute intervals get an honest answer',()=>{
  assert.deepEqual(interpretRequest('stop the water reminders'),{type:'recurring',op:'stop',match:'water'});
  assert.deepEqual(interpretRequest('stop reminding me to drink water'),{type:'recurring',op:'stop',match:'drink water'});
  assert.deepEqual(interpretRequest('no more stretch reminders'),{type:'recurring',op:'stop',match:'stretch'});
  assert.notEqual(interpretRequest('stop the timer reminders').type,'recurring');
  const m=interpretRequest('remind me to check the oven every 30 minutes');
  assert.equal(m.type,'clarify');assert.match(m.message,/every hour/);assert.match(m.message,/timer for 30 minutes/);
  // A break is different: it counts the time really worked (CAT-A398).
  assert.equal(interpretRequest('remind me to stretch every 30 minutes').rule.on,'desk');
  assert.equal(interpretRequest('remind me to stretch every 2 hours').type,'recurring');
  assert.equal(interpretRequest('remind me to drink water every hour').type,'recurring');
});

test('"close this window" and "quit this app" close the window in front; a bare "close it" still asks',()=>{
  for(const t of ['close this window','close that window','quit this app','close the window'])assert.deepEqual(interpretRequest(t),{type:'window',op:'close',target:'current'},t);
  assert.equal(interpretRequest('close it').type,'clarify');
});

test('group window commands are never guessed as an app called "all other windows"',()=>{
  const r=require('../src/core/request-routing.cjs');
  for(const t of ['hide all windows except this one','close all other windows','close everything except chrome'])assert.equal(interpretRequest(t).op,'only',t);
  assert.equal(r.previewRoute('close notepad').op,'close');
});

test('"give me a tour", "show me examples", "what should I try" open the help',()=>{
  const r=require('../src/core/request-routing.cjs');
  for(const t of ['show me examples','give me a tour','teach me your commands','what should I try'])assert.equal(r.previewRoute(t).type,'help',t);
});

test('"show the latest file in downloads" lists the newest downloads',()=>{
  const r=require('../src/core/request-routing.cjs');
  const x=r.previewRoute('show the latest file in downloads');assert.deepEqual([x.op,x.folder],['recent','downloads']);
});

test('bare "maximize"/"minimize" act on the window in front and "show all windows" lists them',()=>{
  assert.deepEqual(interpretRequest('maximize'),{type:'window',op:'maximize',target:'current'});
  assert.deepEqual(interpretRequest('Minimise.'.replace('s','z')),{type:'window',op:'minimize',target:'current'});
  assert.deepEqual(interpretRequest('show all windows'),{type:'window',op:'list'});
});

test('"plan my day" is the briefing; "mute notifications for an hour" opens the notifications page',()=>{
  const r=require('../src/core/request-routing.cjs');
  assert.equal(r.previewRoute('what should I do today').type,'briefing');
  assert.equal(r.previewRoute('mute notifications for an hour').page,'notifications');
});

test('short forms: "save this as a pdf" is the page, "take me back" is Back, "take a photo" opens the camera',()=>{
  const r=require('../src/core/request-routing.cjs');
  assert.equal(r.previewRoute('save this as a pdf').mode,'pdf');
  assert.equal(r.previewRoute('take me back').combo,'alt+left');
  assert.equal(r.previewRoute('take a photo').name,'camera');
  assert.equal(r.previewRoute('save this as a snippet called hello').type,'snippet');
});

test('every screen skill listed in the Commands dialog really routes to a Talby skill, not a chat answer',()=>{
  const fs=require('node:fs'),path=require('node:path');
  const src=fs.readFileSync(path.join(__dirname,'..','src','ui','app.js'),'utf8');
  const block=src.slice(src.indexOf('const SCREEN_SKILLS='),src.indexOf('function explore(){'));
  const examples=[...block.matchAll(/example:'([^']+)'/g)].map(m=>m[1]);
  assert.ok(examples.length>=7);
  const r=require('../src/core/request-routing.cjs');
  for(const e of examples)assert.notEqual(r.previewRoute(e).route,'answer',e);
});

test('case changes act on the selected text, and find-and-replace gets a true how-to instead of a chat guess',()=>{
  assert.deepEqual(interpretRequest('capitalize that'),{type:'click',name:'the selection',how:'select',edit:'tidy',put:'title'});assert.equal(interpretRequest('make it uppercase').put,'upper');
  // One word is now changed right where it stands (CAT-A602); the app's own tool is explained when asked for by name.
  assert.deepEqual(interpretRequest('replace hello with hi'),{type:'click',name:'hello',how:'select',edit:'replace',put:'hi'});
  const m=interpretRequest('find and replace hello with hi');
  assert.equal(m.type,'clarify');assert.match(m.message,/Ctrl\+H/);assert.match(m.message,/Type hello/);
});

test('"what apps are using the most memory" checks the PC health instead of asking the AI',()=>{
  for(const t of ['what apps are using the most memory','which program is using the most cpu'])assert.deepEqual(interpretRequest(t),{type:'system',control:'health'},t);
});

test('courtesy, days, songs, articles and places are handled at once, not by the AI (CAT-A368)',()=>{
  const {quickAnswer}=require('../src/core/quick-answers.cjs'),now=new Date(2026,11,31,12),say=text=>quickAnswer(text,{now,pick:()=>0})?.result;
  assert.equal(say('Thank you!'),'You’re welcome.');assert.equal(say('OK, thanks a lot.'),'You’re welcome.');
  assert.equal(say('thank you note for mum'),undefined);assert.equal(say('later'),undefined);
  assert.equal(say('What day is it tomorrow?'),'Tomorrow is Friday, 1 January 2027.');
  assert.equal(say('what was yesterday’s date'),'Yesterday was Wednesday, 30 December 2026.');
  assert.equal(say('what day will it be the day after tomorrow'),'The day after tomorrow is Saturday, 2 January 2027.');
  assert.equal(say('what month is it'),'It’s December 2026.');
  for(const t of ['who sings this','what’s this song','what am I listening to'])assert.equal(interpretRequest(t).type,'now-playing',t);
  for(const t of ['who sings Bohemian Rhapsody','who is playing tonight'])assert.notEqual(interpretRequest(t).type,'now-playing',t);
  for(const t of ['summarize this article','tl;dr','give me the gist of this page','what does this article say'])assert.deepEqual(interpretRequest(t),{type:'browser-capture',mode:'brief'},t);
  assert.equal(interpretRequest('what’s the temperature outside').type,'weather');
  assert.equal(interpretRequest('what is temperature').type,'ai');
  assert.deepEqual(interpretRequest('look up the best pizza near me'),{type:'search',query:'best pizza near me',site:'maps'});
  assert.deepEqual(interpretRequest('where can I get coffee'),{type:'search',query:'coffee near me',site:'maps'});
  assert.deepEqual(interpretRequest('find me a hotel near the airport'),{type:'search',query:'hotel near the airport',site:'maps'});
  for(const t of ['where can I find my downloads folder','where do I find the settings menu'])assert.notEqual(interpretRequest(t).site,'maps',t);
  assert.equal(interpretRequest('reopen that tab').combo,'ctrl+shift+t');
});
test('check, show, tell and give ask the same question',()=>{
  const r=t=>interpretRequest(t);
  for(const t of ['check the news','show the news','read me the headlines'])assert.equal(r(t).type,'news',t);
  for(const t of ['check the time','say the time'])assert.match(r(t).result||'',/\d{1,2}:\d{2}/,t);
  for(const t of ['show the time in London','check the time in London','tell me the time in London'])assert.match(r(t).result||'',/in London/,t);
  assert.ok(r('give me the date').result);assert.equal(r('check my timers').type,'timer-list');assert.equal(r('check my battery').control,'battery');
});
test('short forms of small questions are answered on this PC',()=>{
  const r=t=>interpretRequest(t);
  for(const t of ["what's the date in 3 weeks",'what day is it in 10 days'])assert.match(r(t).result||'',/\d{4}\.$/,t);
  assert.match(r('heads or tails').result,/^(?:Heads|Tails)\.$/);assert.match(r('random number').result,/^\d+\.$/);assert.match(r('are you listening?').result,/here/);
  assert.equal(require('../src/core/intent-chip.cjs').liveChip('heads or tails').label,'Ready when you are','the pill never shows a draw early');
  assert.deepEqual(r('pause everything'),{type:'media',key:'pause'});assert.equal(r('open incognito').combo,'ctrl+shift+n');assert.equal(r('lower the music').control,'volume-down');
});

test('sleep, tabs and "mute me" mean what people mean by them',()=>{
  const go=t=>interpretRequest(t);
  for(const t of ['go to sleep','Talby, sleep']){const r=go(t);assert.equal(r.type,'clarify',t);assert.match(r.message,/The PC or me\?/);}
  for(const t of ['hibernate','hibernate the computer','put the computer to sleep'])assert.deepEqual(go(t),{type:'power',op:'sleep'},t);
  assert.deepEqual(go('mute me'),{type:'click',name:'mute'});assert.deepEqual(go('unmute me'),{type:'click',name:'unmute'});
  assert.equal(go('mute my mic').type,'mic-off');assert.equal(go('open the last tab').combo,'ctrl+shift+t');
  assert.equal(go('close all tabs').type,'clarify');assert.equal(go('close this tab').combo,'ctrl+w');
});
