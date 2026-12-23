'use strict';
require('./link-guard.cjs').assertPackageClean(); // refuse to run if a link points outside the Talby folder
// Rendered checks for the RC46 interface corrections. Runs the browser preview (src/ui) and the website (site/)
// through a local HTTP server in Chrome. Browser preview only: it proves layout and keyboard behaviour, not
// Windows command execution. Usage: node scripts/ui-interface-check.cjs  (TALBY_CHROME=<path to chrome> to override)
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'..');
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.ico':'image/x-icon'};
function serve(base){
  return http.createServer((req,res)=>{
    const url=new URL(req.url,'http://localhost');let file=path.join(base,decodeURIComponent(url.pathname));
    if(!file.startsWith(base)){res.writeHead(403).end();return;}
    if(fs.existsSync(file)&&fs.statSync(file).isDirectory())file=path.join(file,'index.html');
    if(!fs.existsSync(file)){res.writeHead(404,{'content-type':'text/html'}).end(fs.existsSync(path.join(base,'404.html'))?fs.readFileSync(path.join(base,'404.html')):'');return;}
    res.writeHead(200,{'content-type':types[path.extname(file)]||'application/octet-stream'}).end(fs.readFileSync(file));
  });
}
const listen=server=>new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve(server.address().port)));
const results=[];
// TALBY_PART=1/3 runs every third check, so three copies side by side finish in a third of the time.
const [part,parts]=(process.env.TALBY_PART||'1/1').split('/').map(Number);let seen=0;
async function check(name,fn){if(seen++%parts!==part-1)return;try{await fn();results.push(['pass',name]);}catch(error){results.push(['fail',name,error.message]);}}
(async()=>{
  const appServer=serve(path.join(root,'src','ui')),siteServer=serve(path.join(root,'site'));
  const appPort=await listen(appServer),sitePort=await listen(siteServer);
  const app=`http://127.0.0.1:${appPort}/index.html`,site=`http://127.0.0.1:${sitePort}/`;
  const browser=await chromium.launch(process.env.TALBY_CHROME?{executablePath:process.env.TALBY_CHROME}:{channel:'chrome'});
  const page=async(width,height,options={})=>{const context=await browser.newContext({viewport:{width,height},...options});const p=await context.newPage();p.errors=[];p.on('pageerror',e=>p.errors.push(e.message));return p;};
  const seedConversation=async p=>{
    await p.goto(app,{waitUntil:'networkidle'});
    await p.evaluate(()=>{const id='c1',t=Date.now();const messages=[
      {id:'m1',role:'user',text:'What is the capital of Greece?',time:t},
      {id:'m2',role:'assistant',text:'Athens.',route:'local',time:t},
      {id:'m3',role:'assistant',text:'A longer comparison.',route:'local',lowAccuracy:true,time:t},
      {id:'m4',role:'assistant',text:'A cloud answer.',route:'cloud',time:t},
      {id:'m6',role:'assistant',text:'An escalated answer.',route:'cloud',model:{label:'Claude Sonnet 5.5',tier:'advanced',escalated:true},time:t},
      {id:'m5',role:'assistant',text:'Timer set for 5 minutes.',kind:'timer',time:t},
      {id:'m7',role:'assistant',text:'Volume set to 40%.',kind:'system',route:'pc',doneMs:212,time:t},
      {id:'m8',role:'assistant',text:'Searching Google for 100 USD to EUR.',route:'web',doneMs:380,time:t},
      {id:'m9',role:'assistant',text:'Athens: 14 °C, clear.',kind:'weather',route:'web',time:t}];
      localStorage.setItem('talby-preview-v1',JSON.stringify({state:'idle',message:'Ready',mic:{state:'off',message:'',level:0},settings:{language:'auto',wakeSensitivity:'balanced',routeMode:'auto'},chats:[{id,title:'Check',created:t,count:messages.length,messages}],active:id,messages,timers:[],files:[],native:false,shortcut:'Desktop app required'}));});
    await p.reload({waitUntil:'networkidle'});
  };

  await check('answers and actions show where they came from; old unmarked actions show nothing',async()=>{
    const p=await page(1280,800);await seedConversation(p);
    const rows=await p.$$eval('#thread article.message.assistant',nodes=>nodes.map(n=>{const r=n.querySelector('.message-route');return r&&!r.hidden?r.textContent+(r.hasAttribute('data-low-accuracy')?' [caution]':''):'';}));
    assert.deepEqual(rows,['Answered on this PC','Answered on this PC without cloud AI. Double-check important details. [caution]','Answered with cloud AI','Answered by Claude Sonnet 5.5 in the cloud · moved to a stronger model to finish','','Done on this PC in 0.2 s','Live results from the web in 0.4 s','Live weather']);
    assert.deepEqual(p.errors,[]);
  });

  for(const [width,height] of [[1280,800],[390,844]])await check(`intelligence modes switch by keyboard and persist (${width}px)`,async()=>{
    const p=await page(width,height);await seedConversation(p);
    // Calm layout: the account screen is reached from Settings at every width (the side panel is gone).
    const opener='settings-button';
    await p.focus('#'+opener);await p.keyboard.press('Enter');
    await p.waitForSelector('#settings-account');await p.click('#settings-account');
    await p.waitForSelector('#route-modes');
    assert.equal(await p.$eval('input[name=route-mode]:checked',e=>e.value),'auto');
    assert.equal(await p.$eval('#route-modes legend',e=>e.textContent),'How Talby answers');
    assert.equal(await p.$$eval('input[name=route-mode]',n=>n.length),6);
    await p.focus('input[name=route-mode]:checked');await p.keyboard.press('ArrowRight');
    await p.waitForFunction(()=>JSON.parse(localStorage.getItem('talby-preview-v1')).settings.routeMode==='quality');
    await p.click('.route-more summary');await p.click('input[name=route-mode][value=manual]');
    await p.waitForFunction(()=>JSON.parse(localStorage.getItem('talby-preview-v1')).settings.routeMode==='manual'&&!document.getElementById('route-modes').dataset.saving);
    assert.equal(await p.$eval('#route-manual',e=>e.hidden),false,'Manual shows the model choice');
    await p.click('input[name=route-mode][value=local]');
    await p.waitForFunction(()=>JSON.parse(localStorage.getItem('talby-preview-v1')).settings.routeMode==='local'&&!document.getElementById('route-modes').dataset.saving);
    assert.equal(await p.$eval('#route-manual',e=>e.hidden),true);
    assert.match(await p.$eval('#route-note',e=>e.hidden?'':e.textContent),/Local only needs on-device AI/);
    const overflow=await p.$eval('#modal',d=>d.scrollWidth-d.clientWidth);assert.ok(overflow<=0,`dialog overflows by ${overflow}px`);
    await p.keyboard.press('Escape');
    assert.equal(await p.$eval('#modal',d=>d.open),false);
    if(width>=500)assert.equal(await p.evaluate(()=>document.activeElement?.id),opener);
    assert.deepEqual(p.errors,[]);
  });

  for(const [width,height] of [[1280,800],[390,844]])await check(`signed-in account offers data download and deletion, both through the account channel (${width}px)`,async()=>{
    const p=await page(width,height);
    // The browser preview never signs in, so wrap its bridge to present a signed-in account to the real renderer.
    await p.addInitScript(()=>{let bridge;const account={configured:true,signedIn:true,email:'test@example.invalid',accountId:'acct-preview-0001',usage:{plan:'free',name:'Talby Free',limit:20,remaining:18,dailyRemaining:18,resetAt:Date.now()+864e5,dailyResetAt:Date.now()+864e5},catalog:{available:false}};
      Object.defineProperty(window,'talby',{configurable:true,get:()=>bridge,set:value=>{const snapshot=value.snapshot,subscribe=value.subscribe;value.snapshot=async()=>({...(await snapshot()),account});value.subscribe=fn=>subscribe(next=>fn({...next,account}));bridge=value;}});});
    await seedConversation(p);
    await p.evaluate(()=>{window.__accountCalls=[];const original=window.talby.account;window.talby.account=async action=>{window.__accountCalls.push(action);if(action==='export')return {saved:true};if(action==='delete')return {deleted:true};return original?.(action);};});
    const opener='settings-button';await p.click('#'+opener);
    await p.waitForSelector('#settings-account');await p.click('#settings-account');
    await p.waitForSelector('.account-rights');
    assert.equal(await p.$eval('.account-rights',d=>d.open),false,'rights stay folded by default');
    await p.click('.account-rights summary');
    assert.equal(await p.isVisible('#export-account'),true);assert.equal(await p.isVisible('#delete-account'),true);
    if(process.env.TALBY_SHOTS)await p.screenshot({path:path.join(process.env.TALBY_SHOTS,`account-rights-${width}.png`)});
    await p.click('#export-account');await p.waitForFunction(()=>window.__accountCalls.includes('export'));
    await p.click('#delete-account');await p.waitForFunction(()=>window.__accountCalls.includes('delete'));
    const overflow=await p.$eval('#modal',d=>d.scrollWidth-d.clientWidth);assert.ok(overflow<=0,`dialog overflows by ${overflow}px`);
    assert.deepEqual(p.errors,[]);
  });

  for(const [width,height] of [[1280,800],[390,844]])await check(`About shows update status and a ready update offers Restart and update (${width}px)`,async()=>{
    const p=await page(width,height);
    await p.addInitScript(()=>{let bridge;const updates={enabled:true,auto:true,state:'ready',offReason:null,currentVersion:'1.0.0-rc.47-dev.11',available:{version:'1.0.0-rc.47-dev.12'},ready:{version:'1.0.0-rc.47-dev.12'},progress:null};
      Object.defineProperty(window,'talby',{configurable:true,get:()=>bridge,set:value=>{const snapshot=value.snapshot,subscribe=value.subscribe;value.snapshot=async()=>({...(await snapshot()),updates});value.subscribe=fn=>subscribe(next=>fn({...next,updates}));window.__updateCalls=[];value.updates=async a=>{window.__updateCalls.push(a);return updates;};bridge=value;}});});
    await seedConversation(p);
    await p.evaluate(()=>document.getElementById('brand').click());await p.waitForSelector('#about-updates');
    assert.match(await p.textContent('#update-line'),/dev\.12 is ready\. It installs when you quit Talby\./);
    assert.equal(await p.isVisible('#update-install'),true);assert.equal(await p.isVisible('#update-auto'),true);
    if(process.env.TALBY_SHOTS){await p.waitForTimeout(600);await p.screenshot({path:path.join(process.env.TALBY_SHOTS,`about-updates-${width}.png`)});}
    await p.click('#update-install');await p.waitForFunction(()=>window.__updateCalls.includes('install-now'));
    const overflow=await p.$eval('#modal',d=>d.scrollWidth-d.clientWidth);assert.ok(overflow<=0,`dialog overflows by ${overflow}px`);
    assert.deepEqual(p.errors,[]);
  });
  await check('About in the preview explains why updates are off; Send feedback previews exactly what is shared',async()=>{
    const p=await page(1280,800);await seedConversation(p);
    await p.evaluate(()=>document.getElementById('brand').click());await p.waitForSelector('#about-updates');
    assert.match(await p.textContent('#update-line'),/Windows app/);
    assert.equal(await p.isVisible('#update-install'),false);assert.equal(await p.isVisible('#update-check'),false);
    await p.click('#open-feedback');await p.waitForSelector('#feedback-message');
    await p.fill('#feedback-message','Notepad did not open');
    await p.click('.feedback-preview summary');
    await p.waitForFunction(()=>document.getElementById('feedback-text').textContent.startsWith('Notepad did not open'));
    assert.equal(await p.isVisible('#feedback-email'),false,'no email button without a configured address');
    assert.equal(await p.isVisible('#feedback-copy'),true);
    if(process.env.TALBY_SHOTS)await p.screenshot({path:path.join(process.env.TALBY_SHOTS,'feedback-1280.png')});
    assert.deepEqual(p.errors,[]);
  });
  for(const [width,height] of [[1280,800],[390,844]])await check(`first run offers existing Talby data; Choose another folder adds and selects it (${width}px)`,async()=>{
    const p=await page(width,height);
    await p.addInitScript(()=>{let bridge;let offer=true;const std='C:\\Users\\Person\\AppData\\Roaming\\talby-desktop',live='D:\\Talby-dev\\current\\profile';
      const profile=()=>({offer,canSwitch:true,current:std,standard:std,usingStandard:true,problem:null});
      Object.defineProperty(window,'talby',{configurable:true,get:()=>bridge,set:value=>{const snapshot=value.snapshot,subscribe=value.subscribe;value.snapshot=async()=>({...(await snapshot()),profile:profile()});value.subscribe=fn=>subscribe(next=>fn({...next,profile:profile()}));window.__profileCalls=[];
        value.profile=async v=>{window.__profileCalls.push(v);if(v.action==='view'){offer=false;return {...profile(),offer:false,here:{path:std,lastUsed:'2026-11-22T10:00:00Z',chats:1,current:true},candidates:[]};}if(v.action==='pick')return {picked:{path:live,lastUsed:'2026-11-29T09:00:00Z',chats:42,current:false}};return {switching:true};};bridge=value;}});});
    await seedConversation(p);
    await p.waitForSelector('#profile-options');
    assert.match(await p.textContent('#modal-title'),/Use your existing Talby data\?/);
    assert.equal(await p.$eval('input[name="profile-choice"]:checked',i=>i.value),'C:\\Users\\Person\\AppData\\Roaming\\talby-desktop');
    await p.click('#profile-pick');await p.waitForFunction(()=>document.querySelectorAll('input[name="profile-choice"]').length===2);
    assert.equal(await p.$eval('input[name="profile-choice"]:checked',i=>i.value),'D:\\Talby-dev\\current\\profile');
    assert.match(await p.textContent('#profile-options'),/42 conversations/);
    assert.equal((await p.textContent('#profile-use')).trim(),'Use this data and restart');
    if(process.env.TALBY_SHOTS){await p.waitForTimeout(600);await p.screenshot({path:path.join(process.env.TALBY_SHOTS,`profile-offer-${width}.png`)});}
    await p.click('#profile-use');await p.waitForFunction(()=>window.__profileCalls.some(c=>c.action==='use'&&c.path==='D:\\Talby-dev\\current\\profile'));
    const overflow=await p.$eval('#modal',d=>d.scrollWidth-d.clientWidth);assert.ok(overflow<=0,`dialog overflows by ${overflow}px`);
    assert.deepEqual(p.errors,[]);
  });
  await check('a failed save puts the previous answer mode back and explains why',async()=>{
    const p=await page(1280,800);await seedConversation(p);
    await p.evaluate(()=>{window.talby.routeMode=async()=>{throw new Error('Talby could not save this setting.');};document.getElementById('provider-button').click();});
    await p.waitForSelector('#route-modes');
    await p.click('input[name=route-mode][value=quality]');
    await p.waitForFunction(()=>document.getElementById('account-error').textContent.length>0);
    assert.equal(await p.$eval('input[name=route-mode]:checked',e=>e.value),'auto');
    assert.equal(await p.$eval('#account-error',e=>e.textContent),'Talby could not save this setting.');
  });

  for(const [width,height] of [[1280,800],[390,844]])await check(`the intelligence line opens modes and usage without overflow (${width}px)`,async()=>{
    const p=await page(width,height);await seedConversation(p);
    assert.match(await p.$eval('#privacy-line',e=>e.textContent),/Quick actions stay on your device|Automatic/);
    await p.focus('#intelligence-chip');await p.keyboard.press('Enter');
    await p.waitForSelector('#route-modes');await p.waitForFunction(()=>!/Loading/.test(document.getElementById('intelligence-usage').textContent));
    assert.equal(await p.$eval('#modal-title',e=>e.textContent),'Intelligence');
    assert.match(await p.$eval('#intelligence-usage',e=>e.textContent),/Windows app/,'no invented numbers in the preview');
    assert.doesNotMatch(await p.$eval('#modal',e=>e.textContent),/\$\d/,'no cost figures without data');
    assert.equal(await p.$eval('input[name=local-engine][value=ollama]',e=>e.disabled),true,'Ollama cannot be chosen before it is found');
    await p.click('#intelligence-engine>summary');await p.click('#ollama-check');await p.waitForFunction(()=>/cannot/.test(document.getElementById('engine-error').textContent));
    await p.click('.route-more summary');await p.click('input[name=route-mode][value=manual]');
    await p.waitForFunction(()=>!document.getElementById('route-manual').hidden);
    assert.equal(await p.$eval('#manual-route',e=>e.value),'on-device');
    assert.ok(await p.$eval('#modal',d=>d.scrollWidth-d.clientWidth)<=0);
    await p.keyboard.press('Escape');assert.equal(await p.$eval('#modal',d=>d.open),false);
    assert.match(await p.$eval('#privacy-line',e=>e.textContent),/Manual/);
    assert.deepEqual(p.errors,[]);
  });

  await check('the Speed section says when nothing is measured yet and never overflows',async()=>{
    const p=await page(390,844);await seedConversation(p);
    await p.focus('#intelligence-chip');await p.keyboard.press('Enter');
    await p.click('#intelligence-numbers>summary');await p.waitForSelector('#speed-panel');
    await p.waitForFunction(()=>/Nothing measured yet/.test(document.getElementById('speed-body')?.textContent||''));
    assert.ok(await p.$eval('#modal',d=>d.scrollWidth-d.clientWidth)<=0);
    await p.evaluate(()=>{window.talby.latency=async()=>[{name:'timer',count:3,p50Ms:40,p95Ms:90,firstWordP50Ms:null},{name:'answer · local',count:2,p50Ms:4200,p95Ms:8000,firstWordP50Ms:900}];});
    await p.keyboard.press('Escape');await p.focus('#intelligence-chip');await p.keyboard.press('Enter');
    await p.click('#intelligence-numbers>summary');await p.waitForSelector('.speed-table');
    assert.match(await p.$eval('.speed-table',e=>e.textContent),/timer.*40 ms.*90 ms/);
    assert.match(await p.$eval('.speed-table',e=>e.textContent),/answer · local.*4\.2 s.*8\.0 s.*900 ms/);
    assert.ok(await p.$eval('#modal',d=>d.scrollWidth-d.clientWidth)<=0);
    assert.deepEqual(p.errors,[]);
  });

  await check('The optional extra AI stays folded, explains privacy and reports a failure plainly',async()=>{
    const p=await page(390,844);await seedConversation(p);
    await p.focus('#intelligence-chip');await p.keyboard.press('Enter');
    await p.waitForSelector('#free-panel');
    assert.equal(await p.$eval('#free-panel',e=>e.open),false,'folded until asked for');await p.click('#free-panel summary');
    assert.equal(await p.$eval('#free-connect',e=>e.textContent),'Add OpenRouter');
    const copy=await p.$eval('#free-panel',e=>e.textContent);
    assert.match(copy,/Anything personal, your files, the clipboard and every action stay on this PC/);
    assert.match(copy,/stored encrypted on this PC/);
    await p.click('#free-connect');
    await p.waitForFunction(()=>/Windows app/.test(document.getElementById('free-error')?.textContent||''));
    assert.equal(await p.$eval('#free-connect',e=>e.disabled),false,'the button comes back after a failure');
    assert.ok(await p.$eval('#modal',d=>d.scrollWidth-d.clientWidth)<=0);
    assert.deepEqual(p.errors,[]);
  });

  for(const [width,height] of [[1280,800],[900,800],[390,844]])await check(`preview label never covers the workspace name (${width}px)`,async()=>{
    const p=await page(width,height);await p.goto(app,{waitUntil:'networkidle'});
    const [a,b]=await p.evaluate(()=>['preview-badge','workspace-name'].map(id=>{const e=document.getElementById(id)||document.querySelector('.'+id);const r=e.getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,shown:!e.hidden&&r.width>0};}));
    if(a.shown&&b.shown)assert.ok(a.bottom<=b.top||a.top>=b.bottom||a.right<=b.left||a.left>=b.right,'labels overlap');
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
  });

  await check('settings and Explore never print an unavailable shortcut',async()=>{
    const p=await page(1280,800);await p.goto(app,{waitUntil:'networkidle'});
    await p.click('#settings-button');await p.waitForSelector('.voice-control');
    const voice=await p.$eval('.voice-control p',e=>e.textContent);
    assert.doesNotMatch(voice,/Desktop app required|Shortcut unavailable/);assert.match(voice,/beta/);
    await p.keyboard.press('Escape');await p.evaluate(()=>document.getElementById('explore').click());await p.waitForSelector('#modal .dialog-copy');
    assert.doesNotMatch(await p.$eval('#modal .dialog-copy',e=>e.textContent),/Desktop app required|Shortcut unavailable/);
  });

  await check('reduced motion and extra-large text keep the answer modes readable',async()=>{
    const p=await page(1280,800,{reducedMotion:'reduce'});await seedConversation(p);
    await p.evaluate(()=>{const d=JSON.parse(localStorage.getItem('talby-preview-v1'));d.settings.textSize='extra-large';localStorage.setItem('talby-preview-v1',JSON.stringify(d));});
    await p.reload({waitUntil:'networkidle'});await p.evaluate(()=>document.getElementById('provider-button').click());await p.waitForSelector('#route-modes');
    const columns=await p.$eval('.route-options',e=>getComputedStyle(e).gridTemplateColumns.split(' ').length);assert.equal(columns,1);
    assert.equal(await p.$eval('#modal',d=>d.scrollWidth-d.clientWidth),0);
  });

  const planState=`{id:'p1',state:'review',current:0,steps:[{label:'Split windows · Word and Chrome',risk:'low'},{label:'Create a note · Weekly outline',risk:'high'}]}`;
  const showPlan=async p=>{
    await p.goto(app,{waitUntil:'networkidle'});
    await p.evaluate(async planText=>{const plan=eval('('+planText+')');const s=await window.talby.snapshot();window.__calls=[];window.__fail=null;
      window.talby.plan=async value=>{window.__calls.push(value);if(window.__fail)throw new Error(window.__fail);return {};};
      window.__base=s;render({...s,plan});},planState);
    await p.waitForSelector('#plan-review:not([hidden])');
  };
  for(const [width,height] of [[1280,800],[390,844]])await check(`plan review lists numbered steps and runs only on Run plan (${width}px)`,async()=>{
    const p=await page(width,height);await showPlan(p);
    assert.deepEqual(await p.$$eval('#plan-review-steps li',n=>n.map(e=>e.textContent)),['Split windows · Word and Chrome','Create a note · Weekly outlineCreates or changes something on this PC']);
    assert.match(await p.textContent('#plan-review-status'),/Nothing runs until you choose Run plan\. One step changes something on this PC\./);
    assert.deepEqual(await p.evaluate(()=>window.__calls),[]);
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
    await p.focus('#plan-review-run');await p.keyboard.press('Enter');
    await p.waitForFunction(()=>window.__calls.length===1);
    assert.deepEqual(await p.evaluate(()=>window.__calls),[{id:'p1',action:'run'}]);
    await p.evaluate(()=>render({...window.__base,plan:{...window.__base.plan,id:'p1',state:'running',current:1,steps:[]}}));
    assert.equal(await p.$eval('#plan-review',e=>e.hidden),true);
    assert.equal(await p.evaluate(()=>document.activeElement.id),'command');
    assert.deepEqual(p.errors,[]);
  });
  await check('Escape in the plan card cancels the plan, and a refused run explains why',async()=>{
    const p=await page(1280,800);await showPlan(p);
    await p.focus('#plan-review-cancel');await p.keyboard.press('Escape');
    await p.waitForFunction(()=>window.__calls.length===1);
    assert.deepEqual(await p.evaluate(()=>window.__calls),[{id:'p1',action:'cancel'}]);
    assert.equal(await p.$eval('#plan-review',e=>e.hidden),true);
    await showPlan(p);
    await p.evaluate(()=>{window.__fail='That plan is no longer waiting for review. Ask again to make a new one.';});
    await p.click('#plan-review-run');
    await p.waitForFunction(()=>document.getElementById('plan-review-error').textContent.length>0);
    assert.equal(await p.textContent('#plan-review-error'),'That plan is no longer waiting for review. Ask again to make a new one.');
    assert.equal(await p.$eval('#plan-review-run',e=>e.disabled),false);
  });
  await check('desktop pill asks to review a waiting plan and its close button cancels it',async()=>{
    const p=await page(460,220);
    await p.addInitScript(planText=>{const plan=eval('('+planText+')');window.__calls=[];
      const state={state:'success',message:'',mic:{state:'ready',level:0},settings:{interfaceLanguage:'en',voiceEnabled:true,wakeWordEnabled:false},voice:{phase:'idle'},interaction:{dismissed:false},messages:[{id:'u',role:'user',text:'Get me ready'},{id:'a',role:'assistant',kind:'plan',text:'Here is what I would do. Review the steps, then choose Run or Cancel.',status:'completed'}],plan};
      const noop=async()=>{};
      window.talby={zoomFactor:()=>1,snapshot:async()=>state,subscribe:()=>()=>{},subscribeLevel:()=>()=>{},subscribeMessage:()=>()=>{},plan:async v=>{window.__calls.push(v);return state;},cancel:async()=>{window.__calls.push('cancel');},show:noop,dismiss:noop,pillView:noop,responseVisible:noop,pointer:noop,settings:noop,activate:noop};
    },planState);
    await p.goto(`http://127.0.0.1:${appPort}/pill.html`,{waitUntil:'networkidle'});
    await p.waitForFunction(()=>document.getElementById('pill-label').textContent==='Review the plan');
    assert.equal(await p.$eval('#pill-review-main',e=>e.hidden),false);
    assert.equal(await p.$eval('#pill-handoff',e=>e.hidden),true);
    await p.click('#pill-close');
    await p.waitForFunction(()=>window.__calls.length===1);
    assert.deepEqual(await p.evaluate(()=>window.__calls),[{id:'p1',action:'cancel'}]);
    assert.deepEqual(p.errors,[]);
  });
  await check('pill offers Copy last dictation only after a failed dictation, and copies once',async()=>{
    const p=await page(460,220);
    await p.addInitScript(()=>{window.__calls=[];const state={state:'error',message:'Word stopped accepting text. Your words are kept: use Copy last dictation in the pill or Settings.',mic:{state:'ready',level:0},settings:{interfaceLanguage:'en',voiceEnabled:true},voice:{phase:'idle'},interaction:{dismissed:false},messages:[],dictation:{enabled:true,available:true,active:false,shortcut:'Ctrl + Shift + D',dictionary:[],last:{words:24,at:1}}};
      const n=async()=>{};window.talby={zoomFactor:()=>1,snapshot:async()=>state,subscribe:()=>()=>{},subscribeLevel:()=>()=>{},subscribeMessage:()=>()=>{},dictation:async v=>{window.__calls.push(v);return {copied:true};},cancel:n,show:n,dismiss:n,pillView:n,responseVisible:n,pointer:n,settings:n,activate:n};});
    await p.goto(`http://127.0.0.1:${appPort}/pill.html`,{waitUntil:'networkidle'});
    await p.waitForSelector('#pill-copy-dictation:not([hidden])');
    assert.equal(await p.$eval('#pill-retry',e=>e.hidden),true);
    await p.click('#pill-copy-dictation');await p.waitForFunction(()=>document.getElementById('pill-copy-dictation').textContent==='Copied');
    await p.click('#pill-copy-dictation',{force:true}).catch(()=>{});
    assert.deepEqual(await p.evaluate(()=>window.__calls),[{action:'copy-last'}]);
    assert.deepEqual(p.errors,[]);
  });
  await check('dictation settings: on/off, word list and copy go through the dictation channel',async()=>{
    const p=await page(1280,900);await p.goto(app,{waitUntil:'networkidle'});
    await p.evaluate(async()=>{const s=await window.talby.snapshot();window.__calls=[];window.talby.dictation=async v=>{window.__calls.push(v);if(v.action==='enabled')throw new Error('Talby could not save this setting.');return {};};render({...s,dictation:{enabled:true,available:true,active:false,shortcut:'Ctrl + Shift + D',dictionary:[{write:'Alevizos',heard:['alevisos']}],last:{words:2,at:1}}});});
    await p.click('#settings-button');await p.waitForSelector('#dictation-enabled');
    assert.equal(await p.$eval('#dictation-words',e=>e.value),'Alevizos = alevisos');
    await p.fill('#dictation-words','Alevizos = alevisos, alevizo\n\nKubernetes');await p.click('#dictation-save-words');
    await p.waitForFunction(()=>document.getElementById('dictation-status').textContent==='Words saved.');
    await p.click('#dictation-enabled');await p.waitForFunction(()=>document.getElementById('dictation-error').textContent.length>0);
    assert.equal(await p.$eval('#dictation-enabled',e=>e.checked),true,'a failed switch goes back');
    assert.deepEqual(await p.evaluate(()=>window.__calls),[{action:'dictionary',words:[{write:'Alevizos',heard:['alevisos','alevizo']},'Kubernetes']},{action:'enabled',enabled:false}]);
    assert.equal(await p.$eval('#modal',d=>d.scrollWidth-d.clientWidth),0);
  });
  await check('Extra large text grows the welcome lines and the buttons',async()=>{
    const sizes={};
    for(const size of ['standard','extra-large']){
      const p=await page(1280,800);await p.goto(app,{waitUntil:'networkidle'});
      await p.evaluate(sz=>{const d=JSON.parse(localStorage.getItem('talby-preview-v1'));d.settings.textSize=sz;localStorage.setItem('talby-preview-v1',JSON.stringify(d));},size);
      await p.reload({waitUntil:'networkidle'});
      sizes[size]=await p.evaluate(()=>['.welcome-say-words','.welcome-say-result','#voice-invitation','#intro-prompt','#command'].map(s=>parseFloat(getComputedStyle(document.querySelector(s)).fontSize)));
      await p.click('#settings-button');await p.waitForSelector('#settings-save');
      sizes[size].push(parseFloat(await p.$eval('#settings-save',e=>getComputedStyle(e).fontSize)));
    }
    sizes.standard.forEach((value,i)=>assert.ok(sizes['extra-large'][i]>=value+3,`element ${i} grows (${value} → ${sizes['extra-large'][i]})`));
  });
  await check('wake word is its own beta setting and saves through its own channel',async()=>{
    const p=await page(1280,900);await p.goto(app,{waitUntil:'networkidle'});
    await p.evaluate(async()=>{const s=await window.talby.snapshot();window.__calls=[];window.talby.wakeWord=async v=>{window.__calls.push(['wake',v]);return {};};render({...s,settings:{...s.settings,wakeWordEnabled:false}});});
    await p.click('#settings-button');await p.waitForSelector('#wake-word');
    assert.equal(await p.$eval('#wake-word',e=>e.value),'off');
    assert.match(await p.textContent('#wake-word-help'),/^Beta\./);
    await p.click('#settings-save');await p.waitForFunction(()=>!document.getElementById('modal').open);
    assert.deepEqual(await p.evaluate(()=>window.__calls),[],'unchanged wake word is not re-sent');
    await p.evaluate(async()=>{const s=await window.talby.snapshot();render({...s,settings:{...s.settings,wakeWordEnabled:false}});});
    await p.click('#settings-button');await p.waitForSelector('#wake-word');
    await p.selectOption('#wake-word','on');await p.waitForFunction(()=>window.__calls.length===1);
    await p.click('#settings-save');await p.waitForFunction(()=>!document.getElementById('modal').open);
    assert.deepEqual(await p.evaluate(()=>window.__calls),[['wake',true]]);
  });
  await check('older app versions without a wake word setting show no wake word field',async()=>{
    const p=await page(1280,900);await p.goto(app,{waitUntil:'networkidle'});
    await p.click('#settings-button');await p.waitForSelector('#wake-sensitivity');
    assert.equal(await p.$('#wake-word'),null);
  });

  for(const [width,height,size] of [[1280,800],[390,844],[1280,800,'extra-large']])await check(`welcome: spoken examples fit, stage on Enter, no slogan headline (${width}px${size?', '+size+' text':''})`,async()=>{
    const p=await page(width,height);await p.goto(app,{waitUntil:'networkidle'});
    if(size){await p.evaluate(()=>{const d=JSON.parse(localStorage.getItem('talby-preview-v1'));d.settings.textSize='extra-large';localStorage.setItem('talby-preview-v1',JSON.stringify(d));});await p.reload({waitUntil:'networkidle'});}
    const examples=await p.$$eval('.welcome-say',n=>n.map(e=>e.dataset.say));
    assert.equal(examples.length,3);
    assert.equal(await p.locator('text=What’s on your mind?').count(),0);
    assert.equal(await p.locator('.sidebar .section-label').first().evaluate(e=>getComputedStyle(e).textTransform),'none');
    await p.$eval('#voice-invitation',e=>e.scrollIntoView({block:'nearest'}));
    const box=await p.$eval('#voice-invitation',e=>{const r=e.getBoundingClientRect();return r.bottom<=document.querySelector('.composer-area').getBoundingClientRect().top+1;});
    assert.ok(box,'Speak button is not hidden behind the composer');
    await p.focus('.welcome-say');await p.keyboard.press('Enter');
    assert.equal(await p.$eval('#command',e=>e.value),'Set a timer for 25 minutes');
    assert.equal(await p.evaluate(()=>document.activeElement.id),'command');
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
    assert.deepEqual(p.errors,[]);
  });

  for(const [width,height] of [[1280,800],[390,844]])await check(`website: simulator, menu, FAQ and focus (${width}px)`,async()=>{
    const p=await page(width,height,{reducedMotion:'reduce'});await p.goto(site,{waitUntil:'networkidle'});
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
    assert.ok(await p.getByText('Browser preview · sample data').isVisible(),'simulation is labelled');
    await p.getByRole('button',{name:'Run demo'}).click();
    await p.waitForFunction(()=>/countdown is running/i.test(document.body.textContent));
    assert.equal(await p.locator('summary',{hasText:'Can I keep every answer on my PC?'}).count(),1);
    if(width<500){await p.click('.mobile-menu summary');assert.equal(await p.$eval('.mobile-menu',e=>e.open),true);await p.keyboard.press('Escape');assert.equal(await p.$eval('.mobile-menu',e=>e.open),false);}
    for(let i=0;i<25;i++){await p.keyboard.press('Tab');const ok=await p.evaluate(()=>{const e=document.activeElement;if(!e||e===document.body)return true;const s=getComputedStyle(e);return (s.outlineStyle!=='none'&&parseFloat(s.outlineWidth)>0)||s.boxShadow!=='none';});assert.ok(ok,'focused element has no visible focus');}
    assert.deepEqual(p.errors,[]);
  });

  await check('website: unknown address shows the error page with a way back',async()=>{
    const p=await page(1280,800);const response=await p.goto(site+'no-such-page',{waitUntil:'networkidle'});
    assert.equal(response.status(),404);assert.equal(await p.textContent('h1'),'Page not found');
    assert.equal(await p.getAttribute('a.button.primary','href'),'/#demo');
  });

  await browser.close();appServer.close();siteServer.close();
  for(const [state,name,detail] of results)console.log(`${state==='pass'?'ok  ':'FAIL'} ${name}${detail?`\n     ${detail}`:''}`);
  const failed=results.filter(r=>r[0]==='fail').length;
  console.log(`${results.length-failed}/${results.length} interface checks passed.`);
  process.exitCode=failed?1:0;
})().catch(error=>{console.error(error);process.exitCode=1;});
