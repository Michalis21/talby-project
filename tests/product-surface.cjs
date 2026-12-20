'use strict';
// Manual CI companion: node tests/product-surface.cjs. All native capabilities are synthetic.
const {chromium}=require('playwright-core');
const path=require('node:path');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../src/ui');

async function run(){
 const browser=await chromium.launch({channel:'chrome'});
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
   await page.evaluate(()=>{
     window.talby.voiceDevices=async()=>[];
     state.native=true;
     window.TalbySpeech.update(state);
     settingsModal();
   });
   const play=page.locator('#sample-play');
   await page.locator('.settings-map button').filter({hasText:'Playback'}).click();await page.waitForTimeout(600);
   assert.equal(await page.locator('#sample-voice option').count(),1);
   await page.keyboard.press('Tab');await play.focus();
   assert.ok(await play.evaluate(el=>el.matches(':focus-visible')&&getComputedStyle(el).outlineStyle!=='none'));
   if(reducedMotion==='reduce')assert.equal(await page.locator('#modal-content').evaluate(el=>el.getAnimations().length),0);
   await page.keyboard.press('Enter');
   assert.equal(await page.locator('#sample-line mark').textContent(),'morning');
   assert.equal(await page.locator('#modal').evaluate(d=>d.scrollWidth<=d.clientWidth+1),true);
   await take('voice');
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
   assert.match(await page.textContent('#action-outcome-help'),/Check the destination/);
   await take('receipt');
   await page.evaluate(()=>{
     const task={status:'waiting',taskId:'b',sequence:2,actions:[{title:'Fill name'}]};
     const approval={id:'form',label:'Name',url:'example.test',action:'fill',expiresAt:Date.now()+250};
     window.TalbyActionPanel.update({...state,browser:{approval},interaction:{task}},true);
   });
   assert.equal(await page.textContent('#inline-approval-title'),'Type in Chrome');
   await page.waitForFunction(()=>document.querySelector('#inline-approval-allow').disabled);
   assert.match(await page.textContent('#inline-approval-error'),/expired/);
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
