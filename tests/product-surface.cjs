'use strict';
// Manual CI companion: node tests/product-surface.cjs. All native capabilities are synthetic.
const {chromium}=require('playwright-core');
const path=require('node:path');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../src/ui');

async function run(){
 const browser=await chromium.launch(process.env.TALBY_CHROME?{executablePath:process.env.TALBY_CHROME}:{channel:'chrome'});
 try{
  for(const [colorScheme,width,reducedMotion] of [['dark',1180,'no-preference'],['light',720,'reduce']]){
   const page=await browser.newPage({viewport:{width,height:760},colorScheme,reducedMotion});
   page.setDefaultTimeout(5000);
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',route=>{
     const url=new URL(route.request().url()),file=path.resolve(root,'.'+url.pathname);
     if(url.origin!=='http://localhost:4132'||!file.startsWith(root+path.sep))return route.abort();
     return route.fulfill({path:file});
   });
   await page.addInitScript(()=>{
     const voices=[{name:'Local sample',lang:'en-US',voiceURI:'sample',localService:true},
       {name:'Τοπική φωνή',lang:'en-GB',voiceURI:'british',localService:true},
       {name:'Cloud only',lang:'en-US',voiceURI:'cloud',localService:false}];
     Object.defineProperty(window,'speechSynthesis',{value:{
       getVoices:()=>voices,addEventListener(){},removeEventListener(){},
       cancel(){window.currentSample=null;},speak(u){window.currentSample=u;u.onstart?.();u.onboundary?.({name:'word',charIndex:5,charLength:7});}
     }});
     window.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
   });
   await page.goto('http://localhost:4132/index.html');
   await page.waitForFunction(()=>window.talby&&document.body.classList.contains('booting')===false);
   const take=async name=>{
     if(process.env.TALBY_PRODUCT_SHOTS)await page.screenshot({path:path.join(process.env.TALBY_PRODUCT_SHOTS,name+'-'+width+'.jpg'),quality:83});
   };
   await page.evaluate(async()=>window.talby.command('Set a timer for 12 minutes'));
   assert.equal(await page.evaluate(async()=>(await window.talby.snapshot()).timers.length),1);
   await take('hub');
   // A long wait explains itself and offers a way out; it clears the moment the work moves on (CAT-A426).
   const status=()=>page.locator('#status-text').textContent();
   const step=(state,message)=>page.evaluate(([state,message])=>render({...window.__calm,state,message,requestPending:true}),[state,message]);
   await page.evaluate(()=>{window.__calm=state;let skip=0;const real=performance.now.bind(performance);performance.now=()=>real()+skip;window.__skip=ms=>{skip+=ms;};});
   await step('thinking','Thinking on your device…');assert.equal(await status(),'Thinking on your device…');
   await page.evaluate(()=>window.__skip(12000));await page.waitForFunction(()=>/writing the answer itself/.test(document.getElementById('status-text').textContent));
   assert.ok(await page.locator('#faster-answers').isVisible()&&await page.locator('#cancel-task').isVisible());
   assert.ok(await page.evaluate(()=>{const bar=document.getElementById('status-line').getBoundingClientRect();return bar.right<=innerWidth&&bar.left>=0;}));
   await take('waiting');
   await step('executing','Opening your app…');assert.equal(await status(),'Opening your app…');assert.equal(await page.locator('#faster-answers').count(),0);
   await page.evaluate(()=>render(window.__calm));
   const control=page.locator('#settings-button');
   await control.hover();
   if(reducedMotion==='no-preference'){
     await page.waitForSelector('#settings-button[data-lit]');
     await page.emulateMedia({reducedMotion:'reduce'});
     await page.waitForSelector('#settings-button[data-lit]',{state:'detached'});
     await page.emulateMedia({reducedMotion:'no-preference'});
   }else assert.equal(await control.getAttribute('data-lit'),null);
   await page.evaluate(()=>{
     window.talby.voiceDevices=async()=>[];
     state.native=true;
     window.TalbySpeech.update(state);
     settingsModal();
   });
   await page.waitForTimeout(500);
   const nav=page.locator('.settings-map');
   const buttons=nav.locator('button');
   await buttons.first().focus();
   await page.keyboard.press('End');
   assert.ok(await buttons.last().evaluate(b=>b===document.activeElement));
   await page.keyboard.press('ArrowRight');
   assert.ok(await buttons.first().evaluate(b=>b===document.activeElement));
   if(reducedMotion==='reduce')assert.equal(await nav.locator('.section-glass').count(),0);
   else {
     const info=await nav.evaluate(el=>({engine:!!window.TalbyGlass,drawn:el.dataset.optics,plates:el.querySelectorAll('.section-glass').length}));
     console.log('Selector',info);
     assert.ok(info.engine);
     assert.equal(info.drawn,'ready');assert.equal(info.plates,1);
   }
   const play=page.locator('#sample-play');
   await page.locator('.settings-map button').filter({hasText:'Playback'}).click();await page.waitForTimeout(600);
   assert.equal(await page.locator('#sample-voice option').count(),2);
   await page.keyboard.press('Tab');await play.focus();
   assert.ok(await play.evaluate(el=>el.matches(':focus-visible')&&getComputedStyle(el).outlineStyle!=='none'));
   if(reducedMotion==='reduce')assert.equal(await page.locator('#modal-content').evaluate(el=>el.getAnimations().length),0);
   await page.keyboard.press('Enter');
   assert.equal(await page.locator('#sample-line mark').textContent(),'morning');
   assert.equal(await page.locator('#modal').evaluate(d=>d.scrollWidth<=d.clientWidth+1),true);
   await page.waitForTimeout(800);
   await take('voice');
   if(reducedMotion!=='reduce'){
     await page.emulateMedia({reducedMotion:'reduce'});
     await page.waitForFunction(()=>!document.querySelector('.settings-map .section-glass'));
     await page.emulateMedia({reducedMotion:'no-preference'});
   }
   await page.evaluate(()=>{
     window.lastSample=window.currentSample;
     window.TalbySpeech.update({...state,voice:{phase:'capturing'}});
     window.lastSample.onboundary({name:'word',charIndex:5,charLength:7});
   });
   assert.equal(await page.evaluate(()=>window.currentSample),null);
   assert.equal(await page.locator('#sample-line mark').count(),0);
   await play.click();
   assert.match(await page.textContent('#sample-info'),/Wait for/);
   await page.evaluate(()=>window.TalbySpeech.update({...state,voice:{phase:'wake'}}));
   await page.selectOption('#sample-voice','british');
   await play.click();
   assert.equal(await page.evaluate(()=>window.currentSample.lang),'en-GB');
   assert.equal(await page.getAttribute('#sample-line','lang'),'en-GB');
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>window.currentSample===null);
   await page.evaluate(()=>{
     window.testAccess={extensionEnabled:true,enabled:true,extensionConnected:0,connected:1,workspace:true,shared:[]};
     window.talby.browser=async()=>window.testAccess;
     openModal('Chrome access','<section id="access-browser"></section>');
     window.TalbyBrowser.mount(document.getElementById('access-browser'));
     window.TalbyBrowser.update({browser:window.testAccess});
   });
   assert.equal(await page.textContent('#browser-state'),'Setup incomplete');
   await page.evaluate(()=>window.TalbyBrowser.update({browser:{...window.testAccess,extensionConnected:1}}));
   assert.equal(await page.textContent('#browser-state'),'Extension linked');
   await page.evaluate(()=>window.TalbyBrowser.update({browser:{...window.testAccess,extensionConnected:1,shared:[{id:'tab',mode:'read',title:'Example'}]}}));
   assert.equal(await page.textContent('#browser-state'),'Tab shared');
   await take('chrome');
   await page.evaluate(()=>{
     window.TalbyBrowser.update({browser:{...window.testAccess,approval:{id:'fixture',label:'Save',url:'example.test',action:'click',expiresAt:Date.now()-1}}});
     window.TalbyBrowser.review();
   });
   await page.waitForSelector('#browser-approval[data-expired]');
   assert.equal(await page.locator('#browser-allow').count(),0);
   await page.keyboard.press('Escape');
   await page.evaluate(()=>{
     const task={status:'completed',taskId:'a',sequence:1,actions:[{title:'Open example',proof:'handoff',execution:'ran'}]};
     window.TalbyActionPanel.update({...state,interaction:{task}},true);
   });
   assert.equal(await page.textContent('#action-panel-status'),'Sent, not confirmed');
   assert.match(await page.textContent('.action-step-line'),/can’t see the result/);
   await take('receipt');
   await page.evaluate(()=>{
     window.renderTrack=(proof,method)=>{
       const task={status:'completed',taskId:'song',sequence:1,actions:[{title:'Find a track in Spotify Desktop',proof,method,execution:'ran'}]};
       window.TalbyActionPanel.update({...state,interaction:{task}},true);
     };
     window.renderTrack('partial','spotify-search-results');
   });
   assert.equal(await page.textContent('#action-panel-status'),'Playback not confirmed');
   await page.locator('.track-recovery summary').click();
   await page.getByLabel('Song title',{exact:true}).fill('Solace');
   await page.getByLabel('Artist',{exact:true}).fill('Txmy');
   await page.locator('#command').fill('Keep this draft');
   await page.locator('.track-recovery button').click();
   assert.equal(await page.inputValue('#command'),'Keep this draft');
   await page.locator('#command').fill('');
   await page.locator('.track-recovery button').click();
   const request=await page.inputValue('#command');
   assert.deepEqual(require('../src/core/intent.cjs').parseIntent(request),{type:'spotify-find',query:'Solace by Txmy',play:true});
   await page.evaluate(()=>window.renderTrack('verified','spotify-session'));
   assert.equal(await page.locator('.track-recovery').count(),0);
   assert.equal(await page.textContent('#action-panel-status'),'Done and checked');
   await page.evaluate(()=>{
     const task={status:'waiting',taskId:'b',sequence:2,actions:[{title:'Fill name'}]};
     const approval={id:'form',label:'Name',url:'example.test',action:'fill',expiresAt:Date.now()+250};
     window.TalbyActionPanel.update({...state,browser:{approval},interaction:{task}},true);
   });
   assert.equal(await page.textContent('#inline-approval-title'),'Type in Chrome');
   await page.waitForFunction(()=>document.querySelector('#inline-approval-allow').disabled);
   assert.match(await page.textContent('#inline-approval-error'),/expired/);
   await page.evaluate(async()=>{
     const msg={id:'fixture',role:'assistant',text:'Preparing',status:'streaming'};
     const row=createMessageRow(msg);
     updateMessageRow(row,msg);
     if(!row.text.hasAttribute('data-generating'))throw Error('Missing stream indicator');
     const textNode=row.text.firstChild;
     updateMessageRow(row,{...msg,text:'Preparing an answer'});
     if(textNode!==row.text.firstChild||row.text.textContent!=='Preparing an answer')throw Error('Append failed');
     updateMessageRow(row,{...msg,text:'Corrected'});
     if(row.text.textContent!=='Corrected')throw Error('Correction failed');
     updateMessageRow(row,{...msg,status:'interrupted'});
     if(row.text.hasAttribute('data-generating'))throw Error('Stale stream indicator');
     openModal('Usage','<section id="intelligence-usage"></section>');
     window.talby.intelligenceUsage=async()=>{throw Error('Offline')};
     await renderUsage();
   });
   await page.waitForSelector('#usage-retry');
   assert.equal(await page.locator('.settings-map .section-glass').count(),0);
   await page.evaluate(()=>{
     window.talby.intelligenceUsage=()=>new Promise(resolve=>{window.finishLoading=resolve;});
   });
   await page.locator('#usage-retry').click();
   await page.waitForSelector('#intelligence-usage [aria-busy=true]');
   if(reducedMotion==='reduce')assert.equal(await page.locator('#intelligence-usage [aria-busy=true]').evaluate(e=>e.getAnimations().length),0);
   await page.evaluate(()=>window.finishLoading({available:false}));
   await page.getByText('Usage is recorded',{exact:false}).waitFor();
   await page.evaluate(()=>{
     const totals={attempts:5,input:152,output:68,cached:32,estimatedMicro:0,unpricedCloudAttempts:0};
     window.talby.intelligenceUsage=async()=>({available:true,session:{totals,
       local:{attempts:5},cloud:{attempts:0},byModel:[{...totals,provider:'on-device',model:'fixture',succeeded:4}]}});
   });
   await page.evaluate(()=>renderUsage());
   await page.locator('[data-metric="tokens"]').focus();
   await page.keyboard.press('Enter');
   assert.equal(await page.textContent('.usage-count'),'220');
   await page.locator('[data-metric="requests"]').click();
   assert.equal(await page.textContent('.usage-count'),'5');
   const model=page.locator('.usage-model');
   await model.focus();await page.keyboard.press('Enter');
   assert.equal(await model.getAttribute('aria-expanded'),'true');
   assert.match(await page.innerText('.model-detail'),/4 of 5 succeeded/);
   await take('usage');
   await page.keyboard.press('Space');
   assert.ok(await page.locator('.model-detail').isHidden());
   await page.emulateMedia({forcedColors:'active',reducedMotion:'no-preference'});
   await page.evaluate(()=>settingsModal());
   await page.waitForSelector('.settings-map');
   assert.equal(await page.locator('.settings-map .section-glass').count(),0);
   await page.emulateMedia({forcedColors:'none',reducedMotion});
   await page.keyboard.press('Escape');
   await page.goto('http://localhost:4132/pill.html');
   const chip=await page.evaluate(()=>{
     const [host,words,chip,ring]=Array.from({length:4},()=>document.createElement('div'));
     const live=window.TalbyLive.create({host,words,chip,ring,reduced:()=>true});
     live.update({text:'set a timer',stable:3,chip:{icon:'timer',label:'Timer'}});
     const visible=!chip.hidden;
     live.update(null);
     return visible&&chip.hidden&&!chip.textContent;
   });
   assert.ok(chip);
   assert.deepEqual(errors,[]);
   console.log('Passed product states',colorScheme,width,reducedMotion);
   await page.close();
  }
 }finally{await browser.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
