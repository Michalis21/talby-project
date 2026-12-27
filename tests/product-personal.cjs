'use strict';
// A synthetic profile exercises the actual renderer without touching the user's data.
const {chromium}=require('playwright-core');
const path=require('node:path');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../src/ui');

async function run(){
 const browser=await chromium.launch(process.env.TALBY_CHROME?{executablePath:process.env.TALBY_CHROME}:{channel:'chrome'});
 try{
  for(const [colorScheme,width,height,reducedMotion] of [['dark',1024,720,'no-preference'],['light',720,600,'reduce']]){
   const page=await browser.newPage({viewport:{width,height},colorScheme,reducedMotion});
   page.setDefaultTimeout(4000);
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',route=>{
     const url=new URL(route.request().url()),file=path.resolve(root,'.'+url.pathname);
     if(url.origin!=='http://localhost:4132'||!file.startsWith(root+path.sep))return route.abort();
     return route.fulfill({path:file});
   });
   await page.goto('http://localhost:4132/index.html');
   await page.waitForFunction(()=>window.talby&&!document.body.classList.contains('booting'));
   const shot=async label=>{
     if(process.env.TALBY_PRODUCT_SHOTS)await page.screenshot({path:path.join(process.env.TALBY_PRODUCT_SHOTS,label+'-'+width+'.jpg'),quality:80});
   };
   await page.evaluate(()=>{
     const personal={profileId:'fixture',ready:true,onboarding:{name:'',step:0,complete:false,style:'calm',goals:[],tools:[],voice:'choose',boundaries:'standard'},preferences:{language:'el',responseLength:'balanced'},enabled:true,changes:[],shortcuts:[],candidates:[],events:[],metrics:{recorded:12,verified:9,explicitFeedback:3}};
     window.talby.memory=async request=>{
       if(request.action==='onboarding'){
         personal.onboarding={...request};
         personal.preferences.language=request.language;
         personal.preferences.responseLength=request.responseLength;
       }
       if(request.action==='preference'){
         personal.changes.push({...personal.preferences});
         personal.preferences[request.key]=request.value;
       }
       if(request.action==='undo')personal.preferences=personal.changes.pop();
       return structuredClone(personal);
     };
     window.TalbyOnboarding.update({...state,personal,settings:{...state.settings,reduceMotion:matchMedia('(prefers-reduced-motion: reduce)').matches}});
     window.TalbyOnboarding.open(true);
   });
   await page.waitForTimeout(500);
   await shot('welcome');
   await page.fill('#onboard-name','Alex');
   assert.equal(await page.textContent('#onboard-title'),'Hi, Alex.');
   await page.click('#onboard-local');
   for(let i=0;i<5;i++){
     await page.waitForSelector('.onboard-body[data-step="'+i+'"]');
     await page.waitForTimeout(700);
     await shot('step'+i);
     assert.ok(await page.locator('#talby-onboarding').evaluate(d=>d.scrollWidth<=d.clientWidth+1));
     if(i===2){
       assert.equal(await page.locator('input[name=language]:checked').inputValue(),'auto'); // English-first: an old Greek choice becomes Match my question
       await page.check('input[name=language][value=en]');
     }
     if(i===0)await page.locator('.onboard-option').last().click();
      await page.locator('#onboard-form button[type=submit]').click();
     if(i===1)await page.click('#cloud-skip'); // the cloud step is skippable, past its red warning
   }
   await page.waitForSelector('.onboard-finish');
   await page.waitForTimeout(380);
   const open=await page.locator('#onboard-open').boundingBox();
   assert.ok(open.y>=0&&open.y+open.height<=height);
   await shot('finish');
   await page.evaluate(()=>{
     window.tasks=[];
     new PerformanceObserver(list=>window.tasks.push(...list.getEntries().map(t=>t.duration))).observe({type:'longtask'});
   });
   await page.evaluate(async()=>{document.querySelector('#talby-onboarding').close();await window.TalbyPersonal.open('preferences')});
   await page.waitForTimeout(520);
   await shot('prefs');
   assert.ok(await page.evaluate(()=>window.tasks.every(ms=>ms<1000)));
   assert.equal(await page.locator('.personal-tabs .section-glass').count(),reducedMotion==='reduce'?0:1);
   assert.match(await page.textContent('.preference-example blockquote'),/8:20/);
   await page.selectOption('#personal-length','detailed');
   assert.match(await page.textContent('.preference-example blockquote'),/8:45/);
   await page.waitForFunction(()=>document.querySelector('#personal-status').textContent==='Saved.');
   // Two quick choices are both kept, in order; one that can't be saved goes back to what is kept (CAT-A430).
   await page.evaluate(()=>{window.kept=[];const real=window.talby.memory;window.realMemory=real;window.talby.memory=async request=>{window.kept.push(request.value);await new Promise(r=>setTimeout(r,60));return real(request);};});
   await page.selectOption('#personal-length','concise');await page.selectOption('#personal-length','balanced');
   await page.waitForFunction(()=>window.kept.length===2);await page.waitForTimeout(120);
   assert.deepEqual(await page.evaluate(()=>window.kept),['concise','balanced']);
   await page.evaluate(()=>{window.talby.memory=async()=>{throw Error('The disk is full.');};});
   await page.selectOption('#personal-length','detailed');
   await page.waitForFunction(()=>document.querySelector('#personal-length').value==='balanced');
   assert.match(await page.innerText('#modal'),/That wasn’t saved\. The disk is full\./);
   await page.evaluate(()=>{window.talby.memory=window.realMemory;});
   await page.locator('#personal-tab-preferences').focus();
   await page.keyboard.press('End');
   assert.equal(await page.evaluate(()=>document.activeElement.id),'personal-tab-learning');
   await page.waitForTimeout(300);
   await shot('learning');
   assert.equal(await page.getAttribute('#personal-tab-learning','aria-selected'),'true');
   assert.deepEqual(await page.locator('.learning-counts strong').allTextContents(),['12','9','3']);
   await page.locator('.learning-counts summary').first().focus();
   await page.keyboard.press('Enter');
   assert.ok(await page.isVisible('.learning-counts details[open] p'));
   await page.locator('#personal-tab-learning').focus();
   await page.keyboard.press('Home');
   assert.equal(await page.getAttribute('#personal-tab-noticed','aria-selected'),'true');
   assert.deepEqual(errors,[]);
   console.log('Passed setup and personal memory',width,colorScheme);
   await page.close();
  }
 }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
