'use strict';
require('./link-guard.cjs').assertPackageClean(); // refuse to run if a link points outside the Talby folder
// Rendered checks for the pill's glance cards and automatic sizing. Runs src/ui/pill.html in Chromium
// with a stub bridge (no native app), captures each state and checks layout, overflow and accessibility.
// Usage: node scripts/pill-glance-check.cjs [--shots <folder>]   (TALBY_CHROME=<path> to override the browser)
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const base=path.resolve(__dirname,'..','src','ui');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.webp':'image/webp'};
// Read once and answer from what was read: no check-then-read gap, and nothing outside src/ui is served.
const server=http.createServer((req,res)=>{let file;try{file=path.join(base,decodeURIComponent(new URL(req.url,'http://localhost').pathname));}catch{res.writeHead(400).end();return;}if(!file.startsWith(base+path.sep)){res.writeHead(404).end();return;}fs.readFile(file,(error,data)=>{if(error){res.writeHead(404).end();return;}res.writeHead(200,{'content-type':types[path.extname(file)]||'application/octet-stream'}).end(data);});});
const shotsAt=process.argv.indexOf('--shots'),shots=shotsAt>0?path.resolve(process.argv[shotsAt+1]):null;
// The stub bridge: the page asks for a native size and the stub grants it, like main.cjs does.
function stub(){
  const listeners=new Set();let state=null,view={mode:'idle',width:92,height:44};
  window.__pill={set(next){state=next;for(const fn of listeners)fn(structuredClone(state));},view:()=>view,sizes:[]};
  window.talby={snapshot:async()=>structuredClone(state),subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn);},subscribeLevel:()=>()=>{},subscribeMessage:()=>()=>{},
    pillView:async value=>{view={mode:value.mode,width:Math.round(Math.min(400,Math.max(92,value.width))),height:Math.round(Math.min(220,Math.max(44,value.height)))};window.__pill.sizes.push(view);document.documentElement.style.setProperty('--stub-w',view.width+'px');window.dispatchEvent(new CustomEvent('stub-size',{detail:view}));return {...view,bounds:{width:view.width,height:view.height}};},
    show:async()=>{},dismiss:async()=>{},activate:async()=>{},cancel:async()=>{},responseVisible:async()=>{},pointer:async()=>{},openLink:async()=>{},zoomFactor:()=>1};
}
const now=Date.now();
const msg=(text,kind,extra={})=>({id:'m-'+Math.abs([...text].reduce((a,c)=>a*31+c.charCodeAt(0)|0,7)),role:'assistant',text,kind,contentType:'response',status:'completed',time:now,...extra});
const base0={state:'idle',message:'',settings:{interfaceLanguage:'en',voiceEnabled:true,wakeWordEnabled:true},mic:{state:'ready',level:0},voice:{phase:'wake'},interaction:{compact:false,dismissed:false,task:null,pending:null},active:'c1',timers:[],requestPending:false};
const user={id:'u1',role:'user',text:'x',time:now-1000};
const scenarios=[
  ['timer',{...base0,messages:[user,msg('Timer set for 25 minutes.','timer')],timers:[{id:'t1',label:'25 minute timer',reminder:false,seconds:1500,due:now+1499000,fired:false}]},'timer'],
  ['reminder',{...base0,messages:[user,msg('I’ll remind you at 20:34, in 20 minutes: Call mum.','timer')],timers:[{id:'t2',label:'Call mum',reminder:true,seconds:1200,due:now+1199000,fired:false}]},'timer'],
  ['timers',{...base0,messages:[user,msg('Call mum — 1190 seconds left.\nTimer — 300 seconds left.\nTea — 61 seconds left · paused.','timer',{time:now-60000})],timers:[{id:'t2',label:'Call mum',reminder:true,seconds:1200,due:now+1190000,fired:false},{id:'t4',label:'',reminder:false,seconds:600,due:now+300000,fired:false},{id:'t5',label:'Tea',reminder:true,seconds:240,due:now+61000,paused:true,remainingMs:61000,fired:false}]},'timers'],
  ['weather',{...base0,messages:[user,msg('Today, Athens, Greece: partly cloudy, 12–21°C, chance of rain up to 20%.\nSource: Open-Meteo.','weather')]},'weather'],
  ['rain',{...base0,messages:[user,msg('Yes, rain is likely. Tomorrow morning in London, United Kingdom: chance of rain up to 80%, light rain, 7–11°C.\nSource: Open-Meteo.','weather')]},'weather'],
  ['forecast',{...base0,messages:[user,msg('Next 7 days in Athens, Greece:\nWed 2: clear sky, 10–18°C, rain 0%\nThu 3: light rain, 9–15°C, rain 80%\nFri 4: overcast, 8–14°C, rain 20%\nSat 5: partly cloudy, 9–16°C, rain 10%\nSun 6: thunderstorm, 11–17°C, rain 90%\nMon 7: snow, -2–3°C, rain 40%\nTue 8: mostly clear, 6–19°C, rain 0%\nSource: Open-Meteo.','weather')]},'forecast'],
  ['files',{...base0,messages:[user,msg('5 files in Documents changed today:\n1. Budget 2026.xlsx · 18 KB · 10:20\n2. Invoice-114.pdf · 40 KB · 09:02\n3. Notes.txt · 2 KB\n4. Plan.docx\n5. photo.png','file')]},'list'],
  ['research',{...base0,messages:[user,msg('Athens is the capital and largest city of Greece [1]. It is one of the oldest named cities in the world [2].\n\nSources:\n[1] Athens — https://en.wikipedia.org/wiki/Athens\n[2] History of Athens — https://en.wikipedia.org/wiki/History_of_Athens\n[3] Acropolis — https://www.britannica.com/place/Acropolis','research')]},'sources'],
  ['working',{...base0,state:'executing',message:'Reading sources',requestPending:true,messages:[user],interaction:{...base0.interaction,task:{taskId:'k',kind:'research',status:'running',createdAt:now-14000,step:{current:2,total:4,completed:1},message:'Reading three Wikipedia articles'}}},'steps'],
  ['writing',{...base0,messages:[user,msg('Dear team, the launch moves to Friday so QA can finish the final pass. Thanks for the quick turnaround this week.','ai')]},null],
  ['typed',{...base0,state:'idle',message:'Typed 42 words into Word.',dictation:{active:false},messages:[user]},'writing'],
  ['browser',{...base0,messages:[user,msg('Opened and verified in Talby Chrome: Wikipedia, the free encyclopedia\nhttps://www.wikipedia.org/','browser')]},'web'],
  ['app',{...base0,messages:[user,msg('Opened Spotify. Windows confirmed its window.','app')]},'app'],
  ['split',{...base0,messages:[user,msg('Window 3 is on the left; window 5 is on the right. Both positions were verified.','desktop')]},'layout'],
  ['media',{...base0,messages:[user,msg('From the open windows:\nSpotify — Blinding Lights · The Weeknd','media')]},'media'],
  ['compact-timer',{...base0,interaction:{...base0.interaction,compact:true},messages:[user,msg('Timer set for 5 minutes.','timer')],timers:[{id:'t3',label:'5 minute timer',reminder:false,seconds:300,due:now+184000,fired:false}]},null],
  ['compact',{...base0,interaction:{...base0.interaction,compact:true},messages:[user,msg('Done.','ai')]},null],
  ['long-text',{...base0,messages:[user,msg('A'.repeat(20)+' '+('supercalifragilistic '.repeat(40)),'ai')]},null],
  ['long-names',{...base0,messages:[user,msg('3 files in Downloads:\n1. '+'Very long quarterly financial planning workbook final FINAL v12 (copy).xlsx · 1.2 MB\n2. '+'ΑΑΑΑΑΑΑΑΑΑΑΑΑΑΑΑΑΑΑΑΑΑΑΑΑΑΑΑΑΑΑΑΑΑΑΑΑΑΑΑ.pdf\n3. no-extension-file','file')]},'list'],
  ['calculation',{...base0,messages:[{...user,text:'what is 1250*12'},msg('15000','calculation')]},'answer'],
  ['define',{...base0,messages:[user,msg('**serendipity**\n*noun*: The faculty of making fortunate discoveries by accident.\n\nSource: Wiktionary (https://en.wiktionary.org/wiki/serendipity)','define')]},'define'],
  ['timer-done',{...base0,state:'success',message:'Your 300-second timer is complete.',messages:[user,msg('Your 300-second timer is complete.','timer')]},'done'],
  ['agenda',{...base0,messages:[user,msg('Wednesday, 2 December.\nToday, Athens, Greece: clear sky, 10–18°C, chance of rain up to 0%.\nTasks: 1 overdue, 2 due today (6 open in total).\n1. Send the invoice to Acme · due yesterday\n2. Call the bank · due today\n3. Buy milk · due today\nCalendar and email aren’t connected yet.','briefing')]},'agenda'],
  ['plan',{...base0,state:'waiting',messages:[user,msg('Here is the plan.','ai')],plan:{id:'p1',state:'review',current:0,steps:[{label:'Open app · Word',risk:'low'},{label:'Create a document · Launch notes',risk:'high'},{label:'Open website · calendar.google.com',risk:'low'},{label:'Set a timer · 25 minutes',risk:'low'}]}},'plan'],
  ['paused',{...base0,messages:[user,msg('Paused your timer with 4 minutes left. Say “resume the timer” to continue.','timer')],timers:[{id:'t9',label:'',reminder:false,seconds:600,due:now,paused:true,remainingMs:240000,fired:false}]},'timer'],
  ['error',{...base0,state:'error',message:'Chrome isn’t connected to Talby yet.',messages:[user,msg('Chrome isn’t connected to Talby yet.','error',{contentType:'recovery'})]},null],
];
(async()=>{
  const port=await new Promise(r=>server.listen(0,'127.0.0.1',()=>r(server.address().port)));
  const browser=await chromium.launch(process.env.TALBY_CHROME?{executablePath:process.env.TALBY_CHROME}:{channel:'chrome'});
  const results=[];
  if(shots)fs.mkdirSync(shots,{recursive:true});
  for(const [name,state,expected] of scenarios){
    for(const reduce of [false,true]){
      const context=await browser.newContext({viewport:{width:400,height:220},deviceScaleFactor:2,reducedMotion:reduce?'reduce':'no-preference'});
      const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.addInitScript(stub);
      await page.goto(`http://127.0.0.1:${port}/pill.html`);
      await page.evaluate(s=>window.__pill.set(s),state);
      await page.waitForTimeout(700);
      const view=await page.evaluate(()=>window.__pill.view());
      await page.setViewportSize({width:view.width,height:view.height});
      await page.waitForTimeout(500);
      const info=await page.evaluate(()=>{const pill=document.getElementById('desktop-pill').getBoundingClientRect(),glance=document.getElementById('pill-glance');
        const overflow=[...document.querySelectorAll('.desktop-pill *')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&getComputedStyle(e).visibility!=='hidden'&&!e.closest('[hidden]')&&!e.closest('.pill-measure')&&!e.closest('.tide-well')&&(r.right>innerWidth+1||r.bottom>innerHeight+1||r.left<-1);}).map(e=>e.id||e.className?.baseVal||e.className);
        return {pill:{w:pill.width,h:pill.height},glance:glance?{hidden:glance.hidden,type:glance.dataset.type,label:glance.getAttribute('aria-label'),text:glance.innerText}:null,overflow};});
      if(shots&&!reduce)await page.screenshot({path:path.join(shots,name+'.png'),omitBackground:true});
      const running=reduce?await page.evaluate(()=>document.querySelector('#pill-glance').getAnimations({subtree:true}).filter(a=>a.playState==='running').length):0;
      results.push({name,reduce,view,info,errors,expected,running});
      await context.close();
    }
  }
  // Behaviour checks on the live page: the timer ticks without rebuilding, and the card opens Talby from the keyboard.
  {const context=await browser.newContext({viewport:{width:364,height:160}});const page=await context.newPage();await page.addInitScript(stub);
    await page.addInitScript(()=>{window.__opened=0;});await page.goto(`http://127.0.0.1:${port}/pill.html`);
    await page.evaluate(()=>{const show=window.talby.show;window.talby.show=async()=>{window.__opened++;return show();};});
    await page.evaluate(s=>window.__pill.set(s),scenarios[0][1]);await page.waitForTimeout(300);
    const first=await page.$eval('.glance-digits',n=>{window.__digits=n;return n.textContent;});
    // Ticks land on whole seconds; allow a busy CI machine one late tick before calling it stuck.
    await page.waitForTimeout(2300);
    const later=await page.$eval('.glance-digits',n=>[n.textContent,n===window.__digits]);
    results.push({name:'timer ticks in place',check:true,ok:later[0]!==first&&later[1],detail:first+' → '+later[0]});
    await page.focus('#pill-glance');await page.keyboard.press('Enter');
    results.push({name:'card opens Talby with Enter',check:true,ok:await page.evaluate(()=>window.__opened===1)});
    await page.evaluate(s=>window.__pill.set(s),scenarios.find(x=>x[0]==='long-text')[1]);await page.waitForTimeout(200);
    results.push({name:'card clears for a plain answer',check:true,ok:await page.$eval('#pill-glance',n=>n.hidden&&!n.childElementCount&&n.tabIndex===-1)});
    await context.close();}
  // Live words: grow word by word without rebuilding, tentative words lighter, the understood chip, the
  // "about to act" ring, the oldest words fading at the edge, and the cost of each update.
  {const context=await browser.newContext({viewport:{width:364,height:160}});const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.addInitScript(stub);
    await page.goto(`http://127.0.0.1:${port}/pill.html`);
    const capturing=(text,extra={})=>({...base0,state:'listening',voice:{phase:'capturing',live:{id:'u:1',text,stable:0,chip:null,pause:null,...extra}},messages:[]});
    const said='set a timer for ten minutes and then remind me to call the bakery about the birthday cake order please';const steps=said.split(' ');
    const costs=[];let kept=true;
    for(let n=2;n<=steps.length;n+=2){
      const text=steps.slice(0,n).join(' '),stable=steps.slice(0,Math.max(0,n-2)).join(' ').length;
      const chip=n>=6?{icon:'timer',label:'Timer · 10 min'}:null;
      const ms=await page.evaluate(s=>{const first=document.querySelector('#pill-live-words>span');const t=performance.now();window.__pill.set(s);const cost=performance.now()-t;return {cost,same:!first||document.querySelector('#pill-live-words>span')===first};},capturing(text,{stable,chip}));
      costs.push(ms.cost);kept=kept&&ms.same;await page.waitForTimeout(60);
    }
    await page.waitForTimeout(400);
    const live=await page.evaluate(()=>{const w=document.getElementById('pill-live-words');return {shown:!document.getElementById('pill-live').hidden,count:w.children.length,tentative:w.querySelectorAll('[data-tentative=true]').length,overflow:w.dataset.overflow,chip:document.getElementById('pill-chip').innerText,history:document.getElementById('pill-history').hidden,width:window.__pill.view().width};});
    // The first update draws the whole pill; the ones after it take the live fast path.
    const later=costs.slice(1).sort((a,b)=>a-b),p50=later[Math.floor(later.length/2)]||0,worst=later.at(-1)||0;
    results.push({name:'live words grow in place, newest at the end',check:true,ok:live.shown&&live.count===steps.length&&kept&&live.history&&!errors.length,detail:live.count+' words, pill '+live.width+' px wide'+(errors.length?' · '+errors.join(' | '):'')});
    results.push({name:'words still settling are lighter',check:true,ok:live.tentative===2,detail:live.tentative+' tentative'});
    results.push({name:'the oldest words fade at the left edge',check:true,ok:live.overflow==='true'});
    results.push({name:'the understood chip shows what Talby will do',check:true,ok:/Timer · 10 min/.test(live.chip),detail:live.chip.replace(/\s+/g,' ')});
    results.push({name:'a live update costs under 4 ms of script',check:true,ok:p50<4,detail:'median '+p50.toFixed(2)+' ms, worst '+worst.toFixed(2)+' ms over '+later.length+' updates'});
    await page.evaluate(s=>window.__pill.set(s),capturing(said,{stable:said.length,chip:{icon:'timer',label:'Timer · 10 min'},pause:{remaining:.6,at:Date.now()}}));await page.waitForTimeout(80);
    const ring=await page.evaluate(()=>{const r=document.getElementById('pill-ring');return {hidden:r.hidden,running:r.dataset.running,seconds:r.style.getPropertyValue('--ring-seconds')};});
    results.push({name:'the “about to act” ring runs for the pause that is left',check:true,ok:!ring.hidden&&ring.running==='true'&&parseFloat(ring.seconds)>.3&&parseFloat(ring.seconds)<=.6,detail:ring.seconds});
    await page.evaluate(s=>window.__pill.set(s),{...base0,state:'success',voice:{phase:'wake'},messages:[user,msg('Timer set for 10 minutes.','timer')],timers:[{id:'t1',label:'',reminder:false,seconds:600,due:Date.now()+599000,fired:false}]});
    await page.waitForTimeout(500);
    const after=await page.evaluate(()=>({live:document.getElementById('pill-live').hidden,ring:document.getElementById('pill-ring').hidden,tick:document.getElementById('pill-chip').innerText}));
    results.push({name:'spoken words lift away and the chip turns into a tick when the result arrives',check:true,ok:after.live&&after.ring&&/✓/.test(after.tick),detail:after.tick.replace(/\s+/g,' ')});
    await page.waitForTimeout(700);results.push({name:'the tick clears by itself',check:true,ok:await page.$eval('#pill-chip',n=>n.hidden)});
    if(shots){await page.evaluate(s=>window.__pill.set(s),capturing('remind me to call the bakery about the cake',{stable:20,chip:{icon:'timer',label:'Reminder · 10 min'}}));await page.waitForTimeout(500);await page.screenshot({path:path.join(shots,'live-words.png'),omitBackground:true});}
    await context.close();}
  await browser.close();server.close();
  let failed=0;
  for(const r of results){
    if(r.check){console.log((r.ok?'ok   ':'FAIL ')+r.name+(r.detail?' ('+r.detail+')':''));if(!r.ok)failed++;continue;}
    const problems=[];
    if(r.errors.length)problems.push('errors: '+r.errors.join(' | '));
    if((r.info.glance&&!r.info.glance.hidden?r.info.glance.type:null)!==r.expected)problems.push('card '+(r.info.glance?.type||'none')+', expected '+r.expected);
    if(r.info.overflow.length)problems.push('overflows: '+r.info.overflow.join(','));
    if(r.view.height>(r.expected?232:160)||r.view.width>364)problems.push('too large: '+JSON.stringify(r.view));
    if(r.expected&&!r.info.glance.label)problems.push('card has no accessible name');
    if(r.reduce&&r.running)problems.push(r.running+' animations run under reduced motion');
    console.log((problems.length?'FAIL ':'ok   ')+r.name+(r.reduce?' (reduced motion)':'')+' '+r.view.width+'×'+r.view.height+(problems.length?' — '+problems.join('; '):''));
    if(problems.length)failed++;
  }
  console.log(failed?failed+' pill glance checks failed.':results.length+'/'+results.length+' pill glance checks passed.');
  process.exitCode=failed?1:0;
})().catch(e=>{console.error(e);process.exit(1);});
