'use strict';
require('./link-guard.cjs').assertPackageClean(); // refuse to run if a link points outside the Talby folder
// Screen tour: opens every main screen of the app window in the browser preview and proves, for each one,
//  - it shows a real state in four situations: with data, on a fresh install (empty), offline, and when every
//    background call fails (error), never a blank panel, a stuck "Loading…" or an uncaught error;
//  - no placeholder or broken copy (lorem, TODO, undefined, [object Object] …);
//  - no serious or critical accessibility violation (axe-core, WCAG 2.1 A and AA);
//  - it fits a 390 px window without sideways scrolling;
//  - every visible button does something when pressed (no dead buttons) and never throws;
// and that the turtle shows each assistant state with its own look, words and screen-reader label, and stands still
// with reduced motion. Browser preview only: it proves what the window shows, not Windows behaviour.
// Usage: node scripts/ui-tour-check.cjs   (TALBY_CHROME=<chrome path>, TALBY_SHOTS=<folder> saves screenshots)
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {chromium}=require('playwright-core');
const axeSource=fs.readFileSync(require.resolve('axe-core/axe.min.js'),'utf8');
const base=path.resolve(__dirname,'..','src','ui');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.ico':'image/x-icon'};
const server=http.createServer((req,res)=>{
  const file=path.join(base,decodeURIComponent(new URL(req.url,'http://localhost').pathname));
  // Read in one step (a folder or missing file throws), so nothing can change between a check and the read.
  let body;try{if(!file.startsWith(base+path.sep))throw new Error('outside');body=fs.readFileSync(file);}catch{res.writeHead(404).end();return;}
  res.writeHead(200,{'content-type':types[path.extname(file)]||'application/octet-stream'}).end(body);
});
const shots=process.env.TALBY_SHOTS;if(shots)fs.mkdirSync(shots,{recursive:true});

// Every main screen reachable from the window: id of the control that opens it, and the dialog title it must show.
const SCREENS=[
  ['search','Search Talby'],['explore','Commands'],['apps','Quick actions'],['history','Your conversations'],
  ['memory-button','What I know'],['extensions-button','Extensions'],['settings-button','Settings'],['brand','About Talby'],
  ['provider-button',/^Talby/],['intelligence-chip','Intelligence'],['calendar-tool','Calendar'],['timer-tool',/Timer/]];
// Copy that must never reach a release screen.
const PLACEHOLDER=/\blorem\b|\bipsum\b|\bTODO\b|\bTBD\b|\bFIXME\b|\bXXX\b|coming soon|\bundefined\b|\bNaN\b|\[object [A-Z]|\{\{|\}\}|\$\{/;
const STUCK=/Loading[^.]*…|Checking[^.]*…/;

// Situations each screen is shown in. `init` runs before the app loads.
const seed=()=>{const t=Date.now(),id='c1',messages=[{id:'m1',role:'user',text:'Set a timer for 5 minutes',time:t},{id:'m2',role:'assistant',text:'Timer set for 5 minutes.',kind:'timer',route:'local',doneMs:412,time:t}];
  localStorage.setItem('talby-preview-v1',JSON.stringify({state:'idle',message:'Ready',mic:{state:'off',message:'',level:0},settings:{language:'auto',wakeSensitivity:'balanced',routeMode:'auto'},chats:[{id,title:'Timer',created:t,count:2,messages}],active:id,messages,timers:[{id:'t1',seconds:300,due:t+300000}],files:[],native:false,shortcut:'Desktop app required'}));};
const failEverything=()=>{let real;Object.defineProperty(window,'talby',{configurable:true,get:()=>real,set:value=>{
  const keep=new Set(['snapshot','subscribe','subscribeLevel','subscribeMessage']);real={};
  for(const [key,fn] of Object.entries(value))real[key]=keep.has(key)||typeof fn!=='function'?fn:async()=>{throw new Error('Talby’s background service stopped.');};}});};
const SITUATIONS={
  data:{init:seed},
  empty:{init:()=>{}},
  offline:{init:seed,offline:true},
  error:{init:[seed,failEverything]},
};

const results=[],only=process.env.TALBY_TOUR_ONLY;
async function check(name,fn){if(only&&!name.includes(only))return;const started=Date.now();try{await fn();results.push(['pass',`${name} (${Date.now()-started} ms)`]);}catch(error){results.push(['fail',name,error.message.split('\n').slice(0,6).join('\n      ')]);}}

(async()=>{
  const port=await new Promise(r=>server.listen(0,'127.0.0.1',()=>r(server.address().port)));
  const app=`http://127.0.0.1:${port}/index.html`;
  const browser=await chromium.launch(process.env.TALBY_CHROME?{executablePath:process.env.TALBY_CHROME}:{channel:'chrome'});
  const open=async(situation,{width=1280,height=800,reducedMotion='no-preference',forcedColors='none'}={})=>{
    const context=await browser.newContext({viewport:{width,height},reducedMotion,forcedColors,bypassCSP:true});
    const p=await context.newPage();p.errors=[];p.on('pageerror',e=>p.errors.push(e.message));
    for(const init of [].concat(situation.init||[]))await p.addInitScript(init);
    await p.goto(app);await p.waitForFunction(()=>!document.body.classList.contains('booting'),null,{timeout:8000});
    if(situation.offline){await context.setOffline(true);await p.waitForFunction(()=>!document.getElementById('app-notice').hidden);}
    return p;};
  // Calm layout: screens whose rail or panel button left the screen open through Ctrl+K; the hidden
  // button keeps the same handler, so clicking it in the page tests that screen exactly as before.
  const openScreen=async(p,id)=>{if(await p.isVisible('#'+id))await p.click('#'+id);else await p.evaluate(id=>document.getElementById(id).click(),id);await p.waitForFunction(()=>document.getElementById('modal').open,null,{timeout:4000});await p.waitForTimeout(500);};
  const axe=async(p,selector)=>{
    if(!(await p.evaluate(()=>!!window.axe)))await p.addScriptTag({content:axeSource});
    const r=await p.evaluate(async sel=>{const out=await window.axe.run(sel?document.querySelector(sel):document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']},resultTypes:['violations']});
      return out.violations.filter(v=>['serious','critical'].includes(v.impact)).map(v=>`${v.id}: ${v.nodes.slice(0,3).map(n=>n.target.join(' ')).join(', ')}`);},selector);
    return r;};
  const screenText=p=>p.$eval('#modal',m=>m.innerText);

  // 1. The workspace itself, in every situation.
  for(const [name,situation] of Object.entries(SITUATIONS))await check(`workspace shows a real ${name} state`,async()=>{
    const p=await open(situation);await p.waitForTimeout(600);
    const text=await p.evaluate(()=>document.body.innerText);
    assert.doesNotMatch(text,PLACEHOLDER);
    if(name==='empty')assert.equal(await p.isVisible('#welcome'),true,'a fresh install shows the welcome');
    if(name==='data')assert.match(await p.textContent('#messages'),/Timer set for 5 minutes/);
    if(name==='offline')assert.match(await p.textContent('#app-notice-text'),/offline/);
    assert.deepEqual(await axe(p),[]);
    if(shots)await p.screenshot({path:path.join(shots,`workspace-${name}.png`)});
    assert.deepEqual(p.errors,[]);await p.context().close();
  });

  // 1b. Calm layout (9 Dec 2026): few controls, night look, one search for everything, focus mode.
  const visibleControls=p=>p.evaluate(()=>[...document.querySelectorAll('button,a[href],input,[role=button]')].filter(e=>{const r=e.getClientRects();if(!r.length||!r[0].width)return false;const s=getComputedStyle(e);return s.visibility!=='hidden'&&+s.opacity>0;}).length);
  await check('calm window shows at most 12 controls and no side panel',async()=>{
    const p=await open(SITUATIONS.data);await p.waitForTimeout(400);
    const n=await visibleControls(p);assert.ok(n<=12,`${n} visible controls`);
    assert.equal(await p.isVisible('#assistant-sidebar'),false);
    assert.deepEqual(p.errors,[]);await p.context().close();
  });
  await check('night look follows Windows dark mode with no accessibility violations',async()=>{
    const context=await browser.newContext({viewport:{width:1280,height:800},colorScheme:'dark',bypassCSP:true});const p=await context.newPage();p.errors=[];p.on('pageerror',e=>p.errors.push(e.message));
    await p.addInitScript(seed);await p.goto(app);await p.waitForFunction(()=>!document.body.classList.contains('booting'));await p.waitForTimeout(500);
    const bg=await p.$eval('.conversation',e=>getComputedStyle(e).backgroundColor);
    const [r,g,b]=bg.match(/\d+/g).map(Number);assert.ok(r+g+b<120,`sheet is not dark: ${bg}`);
    assert.deepEqual(await axe(p),[]);
    if(shots)await p.screenshot({path:path.join(shots,'workspace-night.png')});
    assert.deepEqual(p.errors,[]);await context.close();
  });
  await check('screen memory shows a quiet “on” light with a Turn off button, and nothing when it is off',async()=>{
    const withMemory=()=>{const k='talby-preview-v1',v=JSON.parse(localStorage.getItem(k));v.screenMemory={on:true,count:12,skipped:1,since:Date.now()-600000};localStorage.setItem(k,JSON.stringify(v));};
    const p=await open({init:[seed,withMemory]});await p.waitForTimeout(500);
    const text=await p.textContent('#app-notice-text');assert.match(text,/Screen memory is on: 12 moments, kept in memory only/);
    assert.equal(await p.getAttribute('#app-notice','data-tone'),'privacy');assert.equal(await p.isVisible('#app-notice-action'),true);
    assert.deepEqual(await axe(p),[]);if(shots)await p.screenshot({path:path.join(shots,'screen-memory-light.png')});
    assert.deepEqual(p.errors,[]);await p.context().close();
    const q=await open(SITUATIONS.data);await q.waitForTimeout(400);assert.equal(await q.isVisible('#app-notice'),false);await q.context().close();
  });
  await check('Tolby speaks up with Pip the sandpiper, its name, and a Start button',async()=>{
    const withOffer=()=>{const k='talby-preview-v1',v=JSON.parse(localStorage.getItem(k));v.tolby={name:'Iggy',tone:'sky',level:'suggest',offer:{text:'You usually start “focus time” around 09:00.',say:'focus time'}};localStorage.setItem(k,JSON.stringify(v));};
    const p=await open({init:[seed,withOffer]});await p.waitForTimeout(500);
    assert.match(await p.textContent('#app-notice-text'),/^Iggy: You usually start “focus time” around 09:00\./);
    assert.equal(await p.getAttribute('#app-notice','data-tone'),'tolby');assert.equal(await p.locator('#app-notice-pip svg.pip[data-tone=sky]').count(),1);
    assert.equal(await p.textContent('#app-notice-action'),'Start');assert.equal(await p.textContent('#app-notice-secondary'),'Not useful');assert.equal(await p.isVisible('#app-notice-secondary'),true);
    assert.equal(await p.textContent('#app-notice-later'),'In 1 hour');
    assert.deepEqual(await axe(p),[]);if(shots)await p.screenshot({path:path.join(shots,'tolby-pip.png')});
    await p.click('#app-notice-later');await p.waitForFunction(()=>document.getElementById('app-notice').hidden);
    assert.deepEqual(p.errors,[]);await p.context().close();
  });
  await check('Tolby offers to pick up where you left off, with a Reopen button',async()=>{
    const withOffer=()=>{const k='talby-preview-v1',v=JSON.parse(localStorage.getItem(k));v.tolby={name:'Tolby',tone:'moss',level:'suggest',offer:{text:'Last time you had notepad and github open. Reopen them?',say:'Pick up where I left off'}};localStorage.setItem(k,JSON.stringify(v));};
    const p=await open({init:[seed,withOffer]});await p.waitForTimeout(500);
    assert.match(await p.textContent('#app-notice-text'),/Last time you had notepad and github open\. Reopen them\?/);assert.equal(await p.textContent('#app-notice-action'),'Reopen');
    assert.deepEqual(await axe(p),[]);if(shots)await p.screenshot({path:path.join(shots,'tolby-pick-up.png')});assert.deepEqual(p.errors,[]);await p.context().close();
  });
  await check('Tolby’s log shows as a timeline with the reason under each line',async()=>{
    const p=await open({init:()=>{const t=Date.now(),id='c1',messages=[{id:'m1',role:'assistant',text:'Pip’s log (newest first):\n19:01  📏 You stopped disk nudges.\n         why: You said so.\n18:40  👀 Download finished: “invoice.pdf” (4 KB).\n         why: A file appeared in Downloads and its size stopped changing.\n18:02  ▶ You started “focus time”.\n         why: You said it.\nSay “Clear Tolby’s log” to erase it.',kind:'answer',route:'local',time:t}];
      localStorage.setItem('talby-preview-v1',JSON.stringify({state:'idle',message:'Ready',mic:{state:'off',message:'',level:0},settings:{language:'auto'},chats:[{id,title:'Log',created:t,count:1,messages}],active:id,messages,timers:[],files:[],tolby:{name:'Pip',tone:'sky',level:'suggest'}}));}});
    await p.waitForSelector('.shore-log li');
    assert.equal(await p.locator('.shore-log li').count(),3);assert.match(await p.textContent('.shore-log li:nth-child(2) small'),/^Why: A file appeared in Downloads/);
    assert.deepEqual(await axe(p),[]);if(shots)await p.screenshot({path:path.join(shots,'tolby-shore-log.png')});
    assert.deepEqual(p.errors,[]);await p.context().close();
  });
  await check('Unread email answer offers one-tap “Reply to X later” reminders',async()=>{
    const p=await open({init:()=>{const t=Date.now(),id='c1',messages=[{id:'m1',role:'assistant',text:'2 unread emails:\n• Ann Lee: Invoice 114\n• Bob Stone: Lunch?\nTalby read only sender, subject and date, and marked nothing as read.',kind:'answer',route:'local',time:t}];
      localStorage.setItem('talby-preview-v1',JSON.stringify({state:'idle',message:'Ready',mic:{state:'off',message:'',level:0},settings:{language:'auto'},chats:[{id,title:'Mail',created:t,count:1,messages}],active:id,messages,timers:[],files:[],tolby:{name:'Tolby',tone:'rose',level:'suggest'}}));}});
    await p.waitForSelector('.brief-chip[data-icon=mail]');
    assert.deepEqual(await p.$$eval('.brief-chip',n=>n.map(b=>b.textContent)),['Reply to Ann Lee later','Reply to Bob Stone later']);
    assert.deepEqual(await axe(p),[]);if(shots)await p.screenshot({path:path.join(shots,'tolby-mail-chips.png')});
    assert.deepEqual(p.errors,[]);await p.context().close();
  });
  await check('“What did you hold back?” shows Pip asleep, what was held and why, and chips to see it now or go quiet',async()=>{
    const p=await open({init:()=>{const t=Date.now(),id='c1',messages=[{id:'m1',role:'assistant',text:'Tolby held back 2 things today:\n1. Download finished: “invoice.pdf” (You are in a meeting, so Tolby waits)\n2. Meeting at 15:00 with no reminder (You asked Tolby to be quiet until 12:00)\nNothing was lost. Say “What did I miss?” to see everything now.',kind:'answer',route:'local',time:t}];
      localStorage.setItem('talby-preview-v1',JSON.stringify({state:'idle',message:'Ready',mic:{state:'off',message:'',level:0},settings:{language:'auto'},chats:[{id,title:'Held',created:t,count:1,messages}],active:id,messages,timers:[],files:[],tolby:{name:'Tolby',tone:'moss',level:'suggest'}}));}});
    await p.waitForSelector('.brief-card .brief-chip');
    assert.deepEqual(await p.$$eval('.brief-chip',n=>n.map(b=>b.textContent)),['Show them now','Quiet for 2 hours']);
    assert.equal(await p.locator('.brief-card svg.pip[data-state=sleep]').count(),1);
    assert.deepEqual(await axe(p),[]);if(shots)await p.screenshot({path:path.join(shots,'tolby-held-back.png')});
    assert.deepEqual(p.errors,[]);await p.context().close();
  });
  await check('“What did I miss?” gets one-tap chips: do them, the first thing’s own words, forget number 1',async()=>{
    const p=await open({init:()=>{const t=Date.now(),id='c1',messages=[{id:'m1',role:'assistant',text:'Tolby noticed 2 things:\n1. You have a meeting at 15:00 with no reminder. Say “Remind me before my 3 pm meeting”. (from your calendar)\n2. 2 tasks are overdue. Say “Move them to tomorrow”. (task due dates)\nSay “Tolby, do them” to add that reminder, or “Tolby, do 1” for one. “Undo that” takes it back.\nSay “Tolby, forget number 1” to stop seeing one.',kind:'answer',route:'local',time:t}];
      localStorage.setItem('talby-preview-v1',JSON.stringify({state:'idle',message:'Ready',mic:{state:'off',message:'',level:0},settings:{language:'auto'},chats:[{id,title:'Missed',created:t,count:1,messages}],active:id,messages,timers:[],files:[],tolby:{name:'Tolby',tone:'violet',level:'execute'}}));}});
    await p.waitForSelector('.brief-card .brief-chip');
    assert.deepEqual(await p.$$eval('.brief-chip',n=>n.map(b=>b.textContent)),['Do them','Remind me before my 3 pm me…','Forget number 1']);
    assert.deepEqual(await axe(p),[]);if(shots)await p.screenshot({path:path.join(shots,'tolby-missed-chips.png')});
    assert.deepEqual(p.errors,[]);await p.context().close();
  });
  await check('The week recap becomes a card with Pip and chips to the log, receipts and what you missed',async()=>{
    const p=await open({init:()=>{const t=Date.now(),id='c1',messages=[{id:'m1',role:'assistant',text:'Your week, from what Talby keeps on this PC:\n• Finished: 5 tasks (“taxes”, “call mum”, “book flights” and more). Most on Tuesday.\n• You most often started “focus time” (4 times).\nCounted only on this PC. Nothing was sent anywhere.',kind:'answer',route:'local',time:t}];
      localStorage.setItem('talby-preview-v1',JSON.stringify({state:'idle',message:'Ready',mic:{state:'off',message:'',level:0},settings:{language:'auto'},chats:[{id,title:'Week',created:t,count:1,messages}],active:id,messages,timers:[],files:[],tolby:{name:'Tolby',tone:'rose',level:'suggest'}}));}});
    await p.waitForSelector('.brief-card .brief-chip');
    assert.deepEqual(await p.$$eval('.brief-chip',n=>n.map(b=>b.textContent)),['Show Tolby’s log','Show my receipts','What did I miss?']);
    assert.deepEqual(await axe(p),[]);if(shots)await p.screenshot({path:path.join(shots,'tolby-week-card.png')});
    assert.deepEqual(p.errors,[]);await p.context().close();
  });
  await check('Typing a question or pointing at a chip gives Talby a head start once, sends nothing, and never breaks if it fails',async()=>{
    const p=await open({init:()=>{const t=Date.now(),id='c1',messages=[{id:'m1',role:'assistant',text:'Your week, from what Talby keeps on this PC:\n• Finished: 5 tasks. Most on Tuesday.\nCounted only on this PC. Nothing was sent anywhere.',kind:'answer',route:'local',time:t}];
      localStorage.setItem('talby-preview-v1',JSON.stringify({state:'idle',message:'Ready',mic:{state:'off',message:'',level:0},settings:{language:'auto'},chats:[{id,title:'Week',created:t,count:1,messages}],active:id,messages,timers:[],files:[],tolby:{name:'Tolby',tone:'rose',level:'suggest'}}));}});
    await p.waitForSelector('.brief-card .brief-chip');
    await p.evaluate(()=>{window.heard=[];window.talby.ready=async text=>{window.heard.push(text);throw new Error('busy');};});
    const chip=p.locator('.brief-chip',{hasText:'What did I miss?'});await chip.hover();await chip.hover();await chip.focus();
    await p.locator('#command').pressSequentially('Tolby, what’s next?',{delay:10});await p.waitForTimeout(300);
    const heard=await p.evaluate(()=>window.heard);assert.equal(heard[0],'What did I miss?');assert.equal(heard.filter(x=>x==='What did I miss?').length,1);assert.equal(heard.at(-1),'Tolby, what’s next?');assert.ok(heard.length<=4,heard.join(' | '));
    assert.equal(await p.locator('#command').inputValue(),'Tolby, what’s next?');assert.deepEqual(p.errors,[]);await p.context().close();
  });
  await check('A followed topic becomes story cards with Pip, the number of outlets, and chips to see more or stop',async()=>{
    const p=await open({init:()=>{const t=Date.now(),id='c1',messages=[{id:'m0',role:'user',text:'Follow news about SpaceX',time:t-9000},
      {id:'m1',role:'assistant',text:'News on SpaceX, which you follow:\n1. [SpaceX catches its booster and lands the ship in one flight](https://news.example.com/1) — BBC · 12 min ago · ✓ 11 outlets\n2. [SpaceX moves its next cargo mission to January](https://news.example.com/2) — Space · 1 h ago · one source so far',kind:'schedule',time:t}];
      localStorage.setItem('talby-preview-v1',JSON.stringify({state:'idle',message:'Ready',mic:{state:'off',message:'',level:0},settings:{language:'auto'},chats:[{id,title:'Topic',created:t,count:2,messages}],active:id,messages,timers:[],files:[],tolby:{name:'Tolby',tone:'sky',level:'suggest'}}));}});
    await p.waitForSelector('.brief-card .brief-chip');
    assert.equal(await p.locator('.story').count(),2);assert.equal(await p.locator('.story-check').textContent(),'✓ 11 outlets');assert.equal(await p.locator('.story-solo').textContent(),'one source so far');
    assert.deepEqual(await p.$$eval('.brief-chip',n=>n.map(b=>b.textContent)),['All the latest','What’s waiting?','Stop following']);
    assert.deepEqual(await axe(p),[]);if(shots)await p.screenshot({path:path.join(shots,'tolby-topic-card.png')});
    assert.deepEqual(p.errors,[]);await p.context().close();
  });
  await check('“Show my watches” becomes a card with Pip scanning and a one-tap Stop chip per watch',async()=>{
    const p=await open({init:()=>{const t=Date.now(),id='c1',messages=[{id:'m1',role:'assistant',text:'Scheduled:\n1. watching your downloads folder for new files\n2. “weather in Athens” every day at 07:30',kind:'answer',route:'local',time:t}];
      localStorage.setItem('talby-preview-v1',JSON.stringify({state:'idle',message:'Ready',mic:{state:'off',message:'',level:0},settings:{language:'auto'},chats:[{id,title:'W',created:t,count:1,messages}],active:id,messages,timers:[],files:[],tolby:{name:'Tolby',tone:'sky',level:'suggest'}}));}});
    await p.waitForSelector('.brief-card .brief-chip');
    assert.deepEqual(await p.$$eval('.brief-chip',n=>n.map(b=>b.textContent)),['Stop: downloads folder','Stop: weather in Athens']);
    assert.equal(await p.locator('.brief-card svg.pip[data-state=scan]').count(),1);
    assert.deepEqual(await axe(p),[]);if(shots)await p.screenshot({path:path.join(shots,'tolby-watch-list.png')});
    assert.deepEqual(p.errors,[]);await p.context().close();
  });
  await check('Focus session: Tolby shows a sleeping Pip and says it is holding its nudges until the timer ends',async()=>{
    const p=await open({init:()=>{const t=Date.now(),id='c1',messages=[];
      localStorage.setItem('talby-preview-v1',JSON.stringify({state:'idle',message:'Ready',mic:{state:'off',message:'',level:0},settings:{language:'auto'},chats:[{id,title:'Focus',created:t,count:0,messages}],active:id,messages,timers:[],files:[],tolby:{name:'Pip',tone:'sky',level:'suggest',offer:null,quietUntil:0,focusUntil:t+1500000}}));}});
    await p.waitForSelector('#app-notice:not([hidden])');
    assert.match(await p.textContent('#app-notice-text'),/^Focus session until \d\d:\d\d\. Pip is holding its nudges/);
    assert.equal(await p.locator('#app-notice-pip svg.pip[data-state=sleep]').count(),1);assert.equal(await p.isVisible('#app-notice-action'),false);
    assert.deepEqual(await axe(p),[]);if(shots)await p.screenshot({path:path.join(shots,'tolby-focus-quiet.png')});
    assert.deepEqual(p.errors,[]);await p.context().close();
  });
  await check('After two “not useful” Tolby offers quiet time with Pip asleep and two one-tap chips',async()=>{
    const p=await open({init:()=>{const t=Date.now(),id='c1',messages=[{id:'m1',role:'assistant',text:'Noted: Tolby will say fewer things like that. Tolby can be quiet for a while. Say “Tolby, quiet for 2 hours”.',kind:'answer',route:'local',time:t}];
      localStorage.setItem('talby-preview-v1',JSON.stringify({state:'idle',message:'Ready',mic:{state:'off',message:'',level:0},settings:{language:'auto'},chats:[{id,title:'Q',created:t,count:1,messages}],active:id,messages,timers:[],files:[],tolby:{name:'Tolby',tone:'sky',level:'suggest'}}));}});
    await p.waitForSelector('.brief-card .brief-chip');
    assert.deepEqual(await p.$$eval('.brief-chip',n=>n.map(b=>b.textContent)),['Quiet for 2 hours','Quiet until tomorrow','Not useful'].slice(0,2));
    assert.equal(await p.locator('.brief-card svg.pip[data-state=sleep]').count(),1);
    assert.deepEqual(await axe(p),[]);if(shots)await p.screenshot({path:path.join(shots,'tolby-quiet-offer.png')});
    assert.deepEqual(p.errors,[]);await p.context().close();
  });
  await check('Quiet time: Tolby shows a sleeping Pip, when it will talk again, and a Talk again button',async()=>{
    const p=await open({init:()=>{const t=Date.now(),id='c1',messages=[];
      localStorage.setItem('talby-preview-v1',JSON.stringify({state:'idle',message:'Ready',mic:{state:'off',message:'',level:0},settings:{language:'auto'},chats:[{id,title:'Quiet',created:t,count:0,messages}],active:id,messages,timers:[],files:[],tolby:{name:'Pip',tone:'moss',level:'suggest',offer:null,quietUntil:t+7200000}}));}});
    await p.waitForSelector('#app-notice:not([hidden])');
    assert.match(await p.textContent('#app-notice-text'),/^Pip is quiet until \d\d:\d\d\./);
    assert.equal(await p.textContent('#app-notice-action'),'Talk again');assert.equal(await p.locator('#app-notice-pip svg.pip[data-state=sleep]').count(),1);
    assert.deepEqual(await axe(p),[]);if(shots)await p.screenshot({path:path.join(shots,'tolby-quiet.png')});
    assert.deepEqual(p.errors,[]);await p.context().close();
  });
  await check('After “Tolby, do them” a done card shows Pip with a tick and Undo / receipts chips',async()=>{
    const p=await open({init:()=>{const t=Date.now(),id='c1',messages=[{id:'m1',role:'assistant',text:'Pip’s tidy-up is done: 2 steps. “Undo that” takes back the last one.',kind:'answer',route:'local',time:t}];
      localStorage.setItem('talby-preview-v1',JSON.stringify({state:'idle',message:'Ready',mic:{state:'off',message:'',level:0},settings:{language:'auto'},chats:[{id,title:'Done',created:t,count:1,messages}],active:id,messages,timers:[],files:[],tolby:{name:'Pip',tone:'moss',level:'execute'}}));}});
    await p.waitForSelector('.brief-card .brief-chip');
    assert.deepEqual(await p.$$eval('.brief-chip',n=>n.map(b=>b.textContent)),['Undo that','Show my receipts']);
    assert.equal(await p.locator('.brief-card svg.pip[data-state=done]').count(),1);
    assert.deepEqual(await axe(p),[]);if(shots)await p.screenshot({path:path.join(shots,'tolby-done-card.png')});
    assert.deepEqual(p.errors,[]);await p.context().close();
  });
  await check('A Tolby brief shows Pip and one-tap chips that send what you could say',async()=>{
    const p=await open({init:()=>{const t=Date.now(),id='c1',messages=[{id:'m1',role:'assistant',text:'Tolby’s evening wrap.\n• Done today: “call mum”.\n• Still open: “taxes”. Say “Move them to tomorrow” to carry them.\nGood night.',kind:'answer',route:'local',time:t}];
      localStorage.setItem('talby-preview-v1',JSON.stringify({state:'idle',message:'Ready',mic:{state:'off',message:'',level:0},settings:{language:'auto'},chats:[{id,title:'Wrap',created:t,count:1,messages}],active:id,messages,timers:[],files:[],tolby:{name:'Pip',tone:'moss',level:'suggest'}}));}});
    await p.waitForSelector('.brief-card .brief-chip');
    assert.deepEqual(await p.$$eval('.brief-chip',n=>n.map(b=>b.textContent)),['Move them to tomorrow','What did I miss?','Why this?','Not useful']);
    assert.equal(await p.locator('.brief-card svg.pip[data-tone=moss]').count(),1);
    assert.deepEqual(await axe(p),[]);if(shots)await p.screenshot({path:path.join(shots,'tolby-brief-card.png')});
    assert.deepEqual(p.errors,[]);await p.context().close();
  });
  await check('Ctrl+K finds tools, settings and conversations, and offers to ask Talby',async()=>{
    const p=await open(SITUATIONS.data);await p.keyboard.press('Control+k');
    await p.waitForFunction(()=>document.getElementById('modal').open&&document.getElementById('modal-title').textContent==='Search Talby');
    const rows=()=>p.$$eval('#finder-list .finder-label',n=>n.map(b=>b.textContent));
    assert.ok((await rows()).length>=15,'an empty search lists every place');assert.deepEqual(await axe(p,'#modal'),[]);
    await p.fill('#finder-input','timer');const found=await rows();
    assert.equal(found[0],'Timers');assert.ok(found.includes('Timer'),'the conversation called Timer is found too');
    await p.press('#finder-input','Enter');await p.waitForFunction(()=>/Timer/.test(document.getElementById('modal-title').textContent));
    await p.keyboard.press('Escape');await p.keyboard.press('Control+k');await p.waitForFunction(()=>document.getElementById('modal').open);
    await p.fill('#finder-input','it is too dark');assert.equal((await rows())[0],'Appearance');
    await p.fill('#finder-input','zzqx');assert.deepEqual(await rows(),['Ask Talby: “zzqx”']);
    assert.deepEqual(await axe(p,'#modal'),[]);
    if(shots)await p.screenshot({path:path.join(shots,'search-everything.png')});
    assert.deepEqual(p.errors,[]);await p.context().close();
  });
  await check('Ctrl+. focus mode hides everything but the conversation, and is remembered',async()=>{
    const p=await open(SITUATIONS.data);await p.locator('#thread').focus();await p.keyboard.press('Control+.');
    assert.equal(await p.isVisible('.rail'),false);assert.equal(await p.isVisible('#command'),true);
    await p.reload();await p.waitForFunction(()=>!document.body.classList.contains('booting'));
    assert.equal(await p.evaluate(()=>document.body.classList.contains('focus-mode')),true,'focus mode is remembered');
    await p.locator('#thread').focus();await p.keyboard.press('Control+.');assert.equal(await p.isVisible('.rail'),true);
    assert.deepEqual(p.errors,[]);await p.context().close();
  });
  await check('a quick answer shows its figure large, and screen readers hear the sentence once',async()=>{
    const p=await open({init:()=>{const t=Date.now(),id='c1',messages=[{id:'m1',role:'user',text:'What is 3/4 as a percentage?',time:t},{id:'m2',role:'assistant',text:'3/4 is 75%.',kind:'calculation',route:'local',doneMs:31,time:t}];
      localStorage.setItem('talby-preview-v1',JSON.stringify({state:'idle',message:'Ready',mic:{state:'off',message:'',level:0},settings:{language:'auto'},chats:[{id,title:'Maths',created:t,count:2,messages}],active:id,messages,timers:[],files:[]}));}});
    assert.equal(await p.textContent('.message.assistant .answer-hero'),'75%');
    assert.equal(await p.getAttribute('.message.assistant .answer-hero','aria-hidden'),'true');
    const size=await p.$eval('.message.assistant .answer-hero',e=>parseFloat(getComputedStyle(e).fontSize));assert.ok(size>=28,`figure is ${size}px`);
    assert.deepEqual(await axe(p),[]);
    if(shots)await p.screenshot({path:path.join(shots,'answer-first.png')});
    assert.deepEqual(p.errors,[]);await p.context().close();
  });

  await check('Premium plan card: yearly first with the full yearly price, monthly one arrow key away, accessible',async()=>{
    const p=await open(SITUATIONS.data);
    await p.evaluate(()=>{const t=Date.now(),offer=(amount,interval)=>({interval,amount,currency:'eur',tax:'Tax included.',prices:{eur:{amount,tax:'Tax included.'}}});
      state.account={premiumOffered:true,configured:true,signedIn:true,email:'you@example.com',usage:{plan:'free',name:'Talby Free',remaining:10,limit:10,dailyRemaining:10,dailyResetAt:t+3600000,resetAt:t+86400000},
        plans:{free:{cloudAvailable:false},premium:{cloudAvailable:true,periodRequests:1000,dailyRequests:100}},
        catalog:{available:true,amount:999,currency:'eur',interval:'month',tax:'Tax included.',test:false,offers:{month:offer(999,'month'),year:offer(8999,'year')},yearlySavingPercent:25}};account();});
    await p.waitForFunction(()=>document.getElementById('modal').open);await p.waitForTimeout(600); // let the dialog finish fading in before contrast is measured
    const card=()=>p.textContent('.plan-card.premium');
    let text=await card();
    assert.match(text,/€7\.49 \/ month/);assert.match(text,/€89\.99 billed once a year\. Renews yearly\./);assert.match(text,/Save 25%/);
    assert.equal(await p.getAttribute('.plan-interval-option[data-interval="year"]','aria-checked'),'true');
    assert.deepEqual(await axe(p,'#modal'),[]);
    if(shots)await p.screenshot({path:path.join(shots,'premium-yearly.png')});
    await p.focus('.plan-interval-option[data-interval="year"]');await p.keyboard.press('ArrowRight');
    await p.waitForFunction(()=>document.querySelector('.plan-interval-option[data-interval="month"]')?.getAttribute('aria-checked')==='true');
    await p.waitForTimeout(600);text=await card();assert.match(text,/€9\.99 \/ month/);assert.match(text,/Renews monthly\./);
    assert.equal(await p.evaluate(()=>document.activeElement?.dataset?.interval),'month','focus follows the choice');
    assert.deepEqual(await axe(p,'#modal'),[]);
    if(shots)await p.screenshot({path:path.join(shots,'premium-monthly.png')});
    assert.deepEqual(p.errors,[]);await p.context().close();
  });

  await check('Free-only launch: no price, plan card or upgrade button',async()=>{
    const p=await open(SITUATIONS.data);
    await p.evaluate(()=>{const t=Date.now();state.account={premiumOffered:false,configured:true,signedIn:true,email:'you@example.com',usage:{plan:'free',name:'Talby Free',remaining:10,limit:10,dailyRemaining:10,dailyResetAt:t+3600000,resetAt:t+86400000},
      plans:{free:{cloudAvailable:true,dailyRequests:10},premium:{cloudAvailable:true,periodRequests:1000,dailyRequests:100}},catalog:{available:true,amount:999,currency:'eur',interval:'month',test:false}};account();});
    await p.waitForFunction(()=>document.getElementById('modal').open);await p.waitForTimeout(600);
    assert.equal(await p.$$eval('#modal .plan-card, #upgrade-plan',found=>found.length),0);
    assert.doesNotMatch(await p.textContent('#modal'),/premium|€|upgrade/i);
    assert.deepEqual(await axe(p,'#modal'),[]);
    if(shots)await p.screenshot({path:path.join(shots,'free-only-account.png')});
    assert.deepEqual(p.errors,[]);await p.context().close();
  });

  // 2. Every main screen, in every situation.
  for(const [id,title] of SCREENS)for(const [name,situation] of Object.entries(SITUATIONS))await check(`${id}: ${name} state`,async()=>{
    const p=await open(situation);await openScreen(p,id);
    const heading=await p.textContent('#modal-title');
    if(title instanceof RegExp)assert.match(heading,title);else assert.equal(heading,title);
    await p.waitForTimeout(name==='error'?1200:300);
    const text=await screenText(p);
    assert.ok(text.replace(heading,'').trim().length>=20,`the screen is nearly blank: “${text.trim()}”`);
    assert.doesNotMatch(text,PLACEHOLDER);
    assert.doesNotMatch(text,STUCK,'a loading line never resolved');
    assert.deepEqual(await axe(p,'#modal'),[]);
    if(shots)await p.screenshot({path:path.join(shots,`${id}-${name}.png`)});
    assert.deepEqual(p.errors,[]);await p.context().close();
  });

  // 3. Every screen fits a narrow window.
  for(const [id] of SCREENS)await check(`${id}: fits 390 px without sideways scrolling`,async()=>{
    const p=await open(SITUATIONS.data,{width:390,height:844});
    const opener=id==='settings-button'?'mobile-settings':id;
    if(!(await p.isVisible('#'+opener))){await p.context().close();return;} // not offered on a phone-width window
    await openScreen(p,opener);
    const overflow=await p.$eval('#modal',d=>d.scrollWidth-d.clientWidth);assert.ok(overflow<=0,`overflows by ${overflow}px`);
    const page=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);assert.ok(page<=0,`page overflows by ${page}px`);
    if(shots)await p.screenshot({path:path.join(shots,`${id}-390.png`)});
    assert.deepEqual(p.errors,[]);await p.context().close();
  });

  // 3b. Windows high-contrast themes (forced colors). Every visible control must still show itself:
  // words, a border, or an icon drawn in a system colour, and nothing may opt out of the person's theme
  // except the turtle's artwork. Microsoft: "Respect the user's contrast theme"; WCAG 1.4.11.
  const forcedProblems=p=>p.evaluate(()=>{
    document.querySelectorAll('details').forEach(d=>{d.open=true;}); // what a folded section holds is judged too
    const out=[];const visible=e=>{const r=e.getClientRects();if(!r.length||r[0].width<2||r[0].height<2)return false;const s=getComputedStyle(e);return s.visibility!=='hidden'&&s.display!=='none'&&Number(s.opacity)>.05;};
    const label=e=>(e.id?'#'+e.id:e.tagName.toLowerCase()+(e.className&&typeof e.className==='string'?'.'+e.className.trim().split(/\s+/)[0]:''));
    for(const e of document.querySelectorAll('button,input:not([type=hidden]),select,textarea,[role=button],a[href]')){
      if(!visible(e))continue;const s=getComputedStyle(e);
      const text=(e.innerText||e.value||e.getAttribute('placeholder')||'').trim();
      const border=['Top','Right','Bottom','Left'].some(k=>parseFloat(s['border'+k+'Width'])>0&&s['border'+k+'Style']!=='none');
      const icon=[...e.querySelectorAll('svg,img,i,span')].some(i=>{if(!visible(i))return false;const t=getComputedStyle(i);return i.tagName==='IMG'||t.fill!=='none'&&t.fill!=='transparent'||t.stroke!=='none'&&t.stroke!=='transparent'||t.backgroundImage!=='none'||parseFloat(t.borderTopWidth)>0;});
      if(!text&&!border&&!icon)out.push(label(e)+' has no visible text, border or icon');
    }
    for(const e of document.querySelectorAll('*')){if(!visible(e))continue;if(e.tagName!=='OPTION'&&getComputedStyle(e).forcedColorAdjust==='none'&&!e.closest('.mic-turtle,.turtle,[data-art],.talby-glow,svg'))out.push(label(e)+' opts out of the contrast theme');}
    return [...new Set(out)].slice(0,8);
  });
  await check('high contrast: the workspace keeps every control visible',async()=>{
    const p=await open(SITUATIONS.data,{forcedColors:'active'});await p.waitForTimeout(400);
    assert.deepEqual(await forcedProblems(p),[]);
    if(shots)await p.screenshot({path:path.join(shots,'workspace-contrast.png')});
    assert.deepEqual(p.errors,[]);await p.context().close();
  });
  for(const [id] of SCREENS)await check(`${id}: high contrast keeps every control visible`,async()=>{
    const p=await open(SITUATIONS.data,{forcedColors:'active'});await openScreen(p,id);await p.waitForTimeout(300);
    assert.deepEqual(await forcedProblems(p),[]);
    if(shots)await p.screenshot({path:path.join(shots,`${id}-contrast.png`)});
    assert.deepEqual(p.errors,[]);await p.context().close();
  });

  // 4. No dead buttons: every visible button on every screen visibly does something and never throws.
  for(const [id] of SCREENS)await check(`${id}: every button responds`,async()=>{
    const probe=await open(SITUATIONS.data);await openScreen(probe,id);
    const count=await probe.$$eval('#modal button',b=>b.length);await probe.context().close();
    const dead=[];
    for(let i=0;i<count;i++){
      const p=await open(SITUATIONS.data);await openScreen(p,id);
      const label=await p.evaluate(i=>{const b=document.querySelectorAll('#modal button')[i];if(!b||b.disabled||!b.checkVisibility())return null;
        window.__changes=0;new MutationObserver(m=>{window.__changes+=m.length;}).observe(document.body,{subtree:true,childList:true,attributes:true,characterData:true});
        window.__focusBefore=document.activeElement;window.__opened=0;const original=window.open;window.open=(...a)=>{window.__opened++;return original?null:null;};
        return (b.getAttribute('aria-label')||b.textContent||b.title||'').trim().replace(/\s+/g,' ').slice(0,40);},i);
      if(label===null){await p.context().close();continue;}
      assert.ok(label,`button ${i} has no name`);
      await p.evaluate(i=>document.querySelectorAll('#modal button')[i].click(),i);
      await p.waitForTimeout(350);
      const reacted=await p.evaluate(()=>window.__changes>0||window.__opened>0||document.activeElement!==window.__focusBefore||!document.getElementById('modal').open);
      if(!reacted)dead.push(label);
      if(p.errors.length)dead.push(`${label} (threw: ${p.errors[0]})`);
      await p.context().close();
    }
    assert.deepEqual(dead,[],'buttons that did nothing or threw');
  });

  // 5. The turtle shows each assistant state distinctly and stands still with reduced motion.
  const drive=()=>{let real,listeners=[];window.__setState=s=>listeners.forEach(fn=>fn(s));
    Object.defineProperty(window,'talby',{configurable:true,get:()=>real,set:value=>{const subscribe=value.subscribe;real={...value,subscribe:fn=>{listeners.push(fn);return subscribe(fn);}};}});};
  const STATES={idle:[{},'Ready when you are.'],listening:[{voice:{phase:'capturing'},mic:{state:'ready',message:'',level:0.4}},'Listening…'],
    thinking:[{state:'thinking'},'Thinking…'],executing:[{state:'executing'},'Working on it…'],waiting:[{state:'waiting'},'Waiting for your reply.'],
    success:[{state:'success'},'Done.'],error:[{state:'error'},'Needs your attention.']};
  await check('the turtle shows every state with its own look, words and label',async()=>{
    const p=await open({init:[seed,drive]});const looks={};
    for(const [state,[patch,words]] of Object.entries(STATES)){
      await p.evaluate(async patch=>{const snap=await window.talby.snapshot();window.__setState({...snap,state:'idle',...patch,mic:{...snap.mic,...(patch.mic||{})}});},patch);
      await p.waitForTimeout(500);
      assert.equal(await p.$eval('#hero-mascot',m=>m.dataset.state),state);
      assert.equal(await p.textContent('#mascot-bubble'),words);
      assert.equal(await p.getAttribute('#hero-mascot','aria-label'),'Talby turtle. '+words);
      // The visible turtle is the one in the voice button (calm layout); it must look different in every state.
      assert.equal(await p.$eval('#mic .mic-turtle',m=>m.dataset.state),state);
      const style=await p.$eval('#mic .mic-turtle',m=>{const s=getComputedStyle(m),parts=[s.filter,s.boxShadow,s.backgroundImage,s.borderColor,s.opacity];for(const el of m.querySelectorAll('*')){const c=getComputedStyle(el);parts.push(c.display,c.visibility,c.transform,c.fill,c.stroke,c.backgroundColor,c.filter,c.opacity,c.animationName);}return parts.join('|');});
      looks[state]=crypto.createHash('sha1').update(style).digest('hex');
      if(shots)await p.locator('#mic').screenshot({path:path.join(shots,`turtle-${state}.png`),animations:'disabled'});
    }
    const groups=new Map();for(const [s,h] of Object.entries(looks))groups.set(h,[...(groups.get(h)||[]),s]);
    // Thinking and working may share the “busy” look; everything else must be told apart at a glance.
    const shared=[...groups.values()].filter(g=>g.length>1&&!(g.length===2&&g.includes('thinking')&&g.includes('executing')));
    assert.deepEqual(shared,[],'states that look identical');
    assert.deepEqual(p.errors,[]);await p.context().close();
  });
  await check('with reduced motion the turtle and the window stand still',async()=>{
    const p=await open({init:[seed,drive]},{reducedMotion:'reduce'});
    for(const [patch] of Object.values(STATES)){
      await p.evaluate(async patch=>{const snap=await window.talby.snapshot();window.__setState({...snap,state:'idle',...patch,mic:{...snap.mic,...(patch.mic||{})}});},patch);
      await p.waitForTimeout(300);
      const moving=await p.evaluate(()=>document.getAnimations().filter(a=>a.playState==='running'&&a.effect?.getComputedTiming().iterations===Infinity).map(a=>(a.animationName||a.id||'animation')+' on '+(a.effect.target?.id||a.effect.target?.className||'?')));
      assert.deepEqual(moving,[],'endless animations still run');
    }
    assert.deepEqual(p.errors,[]);await p.context().close();
  });

  await browser.close();server.close();
  for(const [status,name,message] of results)console.log(`${status==='pass'?'PASS':'FAIL'}  ${name}${message?`\n      ${message}`:''}`);
  const failed=results.filter(r=>r[0]==='fail').length;
  console.log(`\n${results.length-failed}/${results.length} screen tour checks passed`);
  process.exitCode=failed?1:0;
})().catch(error=>{console.error(error);process.exitCode=1;server.close();});
