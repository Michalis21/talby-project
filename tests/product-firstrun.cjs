'use strict';
// First minute, in Chrome with a synthetic native bridge: one tap to a working Talby, voice getting ready beside the
// first request, and one-line edits that come straight back. Usage: node tests/product-firstrun.cjs (TALBY_CHROME, TALBY_PRODUCT_SHOTS)
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),http=require('node:http');
const {chromium}=require('playwright-core');
const base=path.join(__dirname,'..','src','ui');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.woff2':'font/woff2'};
const server=http.createServer((req,res)=>{const file=path.join(base,decodeURIComponent(new URL(req.url,'http://x').pathname));let body;try{if(!file.startsWith(base+path.sep))throw 0;body=fs.readFileSync(file);}catch{res.writeHead(404).end();return;}res.writeHead(200,{'content-type':types[path.extname(file)]||'application/octet-stream'}).end(body);});
(async()=>{
  const port=await new Promise(r=>server.listen(0,'127.0.0.1',()=>r(server.address().port)));
  const browser=await chromium.launch(process.env.TALBY_CHROME?{executablePath:process.env.TALBY_CHROME}:{channel:'chrome'});
  try{for(const [width,height,colorScheme,reducedMotion] of [[1100,760,'dark','no-preference'],[720,600,'light','reduce'],[420,760,'light','no-preference']]){
    const page=await browser.newPage({viewport:{width,height},colorScheme,reducedMotion,bypassCSP:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));
    const shot=async name=>{if(process.env.TALBY_PRODUCT_SHOTS){await page.waitForTimeout(700);await page.screenshot({path:path.join(process.env.TALBY_PRODUCT_SHOTS,`first-${name}-${width}.png`)});}};
    await page.goto(`http://127.0.0.1:${port}/index.html`);
    await page.waitForFunction(()=>!document.body.classList.contains('booting'));
    await page.evaluate(()=>{
      const core={name:'',revision:0,step:0,complete:false,style:'calm',goals:[],tools:[],language:'auto',responseLength:'balanced',voice:'choose',boundaries:'standard'};
      window.calls=[];window.fake={...state,native:true,shortcut:'Ctrl + Shift + Space',messages:[],voice:{phase:'off'},mic:{state:'off',message:''},settings:{...state.settings,voiceEnabled:false},
        personal:{profileId:'fixture',ready:true,onboarding:core,preferences:{language:'auto',responseLength:'balanced'}}};
      window.push=patch=>{Object.assign(window.fake,patch);window.TalbyOnboarding.update(structuredClone(window.fake));};
      window.talby.memory=async request=>{window.calls.push(['memory',request.step,request.complete,request.express===true,request.voice]);
        const {action,profileId,express,...rest}=request;window.fake.personal.onboarding={...rest,revision:(rest.revision||0)+1};return structuredClone(window.fake.personal);};
      window.talby.audio=async on=>{window.calls.push(['audio',on]);window.push({settings:{...window.fake.settings,voiceEnabled:on},mic:{state:'starting',message:'Downloading the speech model: 200 of 486 MB (41%). You can keep using Talby by typing.',progress:41}});};
      window.talby.activate=async()=>{window.calls.push(['activate']);window.push({voice:{phase:'capturing'}});};
      window.talby.voiceStop=async()=>window.push({voice:{phase:'transcribing'}});
      window.talby.submitCommand=async text=>{window.calls.push(['submit',text]);window.push({messages:[...window.fake.messages,{id:'t'+window.calls.length,role:'assistant',text:'Timer set for 2 minutes.',doneMs:41}]});return {ok:true};};
      window.push({});
    });
    await page.waitForSelector('#talby-onboarding[open] #onboard-talk');
    const inside=async selector=>{const box=await page.locator(selector).boundingBox();assert.ok(box&&box.y>=0&&box.y+box.height<=height&&box.x>=0&&box.x+box.width<=width,`${selector} is off screen at ${width}`);};
    for(const id of ['#onboard-talk','#onboard-type','#onboard-local'])await inside(id);
    await shot('hello');
    // A name and Enter never turn the microphone on by themselves.
    await page.fill('#onboard-name','Mike');await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'onboard-talk');
    assert.deepEqual(await page.evaluate(()=>window.calls),[]);
    await page.click('#onboard-talk');
    await page.waitForSelector('.onboard-finish');
    assert.deepEqual(await page.evaluate(()=>window.calls),[['memory',5,true,true,'voice'],['audio',true]]);
    assert.equal(await page.textContent('#onboard-title'),'Ready, Mike.');
    // The download shows real progress, and a request already works while it runs.
    await page.waitForSelector('#onboard-voice[data-voice=starting]');
    assert.equal(await page.locator('#onboard-voice-progress').evaluate(e=>e.value),41);
    for(const id of ['#onboard-voice','#onboard-try-input','#onboard-open'])await inside(id);
    await page.click('[data-try="Set a timer for 2 minutes"]');
    await page.waitForSelector('#onboard-try-result[data-state=done]');
    assert.match(await page.textContent('#onboard-try-result'),/Timer set for 2 minutes\.Done in 0\.04 s/);
    assert.equal(await page.isVisible('#onboard-scan'),true); // one tap never hides the cloud set-up
    await shot('getting-ready');
    // Voice ready: speak from the same place, and the spoken answer lands there too.
    await page.evaluate(()=>window.push({mic:{state:'ready',message:'Ready',progress:41},voice:{phase:'wake'}}));
    assert.equal(await page.textContent('#onboard-voice-title'),'I can hear you');
    assert.equal(await page.isVisible('#onboard-voice-progress'),false);
    await page.click('#onboard-voice-action');
    await page.waitForSelector('#onboard-voice[data-voice=listening]');
    await shot('listening');
    await page.click('#onboard-voice-action');
    await page.evaluate(()=>window.push({voice:{phase:'wake'},messages:[...window.fake.messages,{id:'spoken',role:'assistant',text:'It’s 9:14 PM in Tokyo.',doneMs:320}]}));
    assert.match(await page.textContent('#onboard-try-result'),/Tokyo\.Done in 0\.32 s/);
    // A failure explains itself and Try again recovers.
    await page.evaluate(()=>window.push({mic:{state:'error',message:'Windows did not allow the microphone.'}}));
    assert.equal(await page.textContent('#onboard-voice-action'),'Try again');
    assert.match(await page.textContent('#onboard-voice-detail'),/did not allow/);
    // Changing one line saves that line and comes back, instead of walking through every step again.
    await page.click('#onboard-yours>summary');await page.click('[data-edit-step="0"]');
    await page.waitForSelector('.onboard-body[data-step="0"]');
    await page.locator('input[name=style][value=direct]').check({force:true});
    assert.equal(await page.textContent('#onboard-form button[type=submit]'),'Save');
    await page.click('#onboard-form button[type=submit]');
    await page.waitForSelector('.onboard-finish');
    assert.equal(await page.evaluate(()=>window.fake.personal.onboarding.style),'direct');
    assert.ok(await page.locator('#talby-onboarding').evaluate(d=>d.scrollWidth<=d.clientWidth+1));
    await page.click('#onboard-open');
    assert.equal(await page.isVisible('#talby-onboarding'),false);
    // I'll type: no microphone at all.
    await page.evaluate(()=>{window.calls.length=0;window.fake.settings.voiceEnabled=false;window.fake.mic={state:'off',message:''};window.fake.voice={phase:'off'};window.push({});window.TalbyOnboarding.open(true);});
    await page.click('#onboard-type');await page.waitForSelector('.onboard-finish');
    assert.deepEqual(await page.evaluate(()=>window.calls),[['memory',5,true,true,'text']]);
    assert.equal(await page.textContent('#onboard-voice-action'),'Turn on voice');
    await shot('typing');
    assert.deepEqual(errors,[]);console.log('Passed first run',width,colorScheme,reducedMotion);await page.close();
  }}finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
