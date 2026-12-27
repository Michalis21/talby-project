'use strict';
// "Scan to set up" in Chrome with a synthetic native bridge: the code, the live link, the timed first answer and the
// red warning before skipping. Usage: node tests/cloud-setup-ui.cjs (TALBY_CHROME, TALBY_SHOTS)
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),http=require('node:http');
const {chromium}=require('playwright-core');
const base=path.join(__dirname,'..','src','ui');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png'};
const server=http.createServer((req,res)=>{const file=path.join(base,decodeURIComponent(new URL(req.url,'http://x').pathname));let body;try{if(!file.startsWith(base+path.sep))throw 0;body=fs.readFileSync(file);}catch{res.writeHead(404).end();return;}res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'}).end(body);});
const qr=require('qrcode-generator')(0,'M');qr.addData('http://192.168.1.7:51234/abcdefghijklmnopqrstuv');qr.make();
const size=qr.getModuleCount(),d=Array.from({length:size},(_,y)=>Array.from({length:size},(_,x)=>qr.isDark(y,x)?`M${x} ${y}h1v1h-1z`:'').join('')).join('');
(async()=>{
  const port=await new Promise(r=>server.listen(0,'127.0.0.1',()=>r(server.address().port)));
  const browser=await chromium.launch(process.env.TALBY_CHROME?{executablePath:process.env.TALBY_CHROME}:{channel:'chrome'});
  try{for(const [width,height] of [[1100,800],[720,600],[420,760]]){
    const page=await browser.newPage({viewport:{width,height},colorScheme:'dark',bypassCSP:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));
    const shot=async name=>{if(process.env.TALBY_SHOTS){await page.waitForTimeout(700);await page.screenshot({path:path.join(process.env.TALBY_SHOTS,`${name}-${width}.png`)});}};
    await page.goto(`http://127.0.0.1:${port}/index.html`);
    await page.waitForFunction(()=>!document.body.classList.contains('booting'));
    await page.evaluate(({size,d})=>{
      const core={name:'',revision:1,step:1,complete:false,style:'calm',goals:[],tools:[],language:'auto',responseLength:'balanced',voice:'choose',boundaries:'standard'};
      window.steps=[];window.phase='waiting';window.fake={...state,native:true,messages:[],voice:{phase:'off'},mic:{state:'off',message:''},settings:{...state.settings},personal:{profileId:'fixture',ready:true,onboarding:core,preferences:{language:'auto',responseLength:'balanced'}}};
      window.talby.memory=async request=>{window.steps.push(request.step);const {action,profileId,express,...rest}=request;window.fake.personal.onboarding={...rest,revision:rest.revision+1};return structuredClone(window.fake.personal);};
      window.talby.cloudSetup=async({op})=>op==='proof'?{text:'Hello from the cloud! I can tidy up the window you have open.',seconds:0.6}:{phase:window.phase,url:'http://192.168.1.7/x',qr:{size,path:d},connected:window.phase==='connected'};
      window.talby.ownAI=async()=>{};
      window.TalbyOnboarding.update(structuredClone(window.fake));
    },{size,d});
    if(!await page.isVisible('#cloud-setup'))await page.click('#onboard-talk, [data-edit-step="1"]').catch(()=>{});
    await page.waitForSelector('#cloud-setup[data-phase=waiting] .cloud-qr svg');
    await shot('1-scan');
    // Skipping is warned in red, "Set it up" holds the focus, Escape keeps the page.
    await page.click('#onboard-form button[type=submit]');
    await page.waitForSelector('#cloud-warn[role=alertdialog]');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'cloud-keep');
    await shot('2-warning');
    await page.keyboard.press('Escape');assert.equal(await page.$('#cloud-warn'),null);assert.deepEqual(await page.evaluate(()=>window.steps),[]);
    await page.evaluate(()=>{window.phase='phone';});await page.waitForSelector('#cloud-setup[data-phase=phone]');
    await page.evaluate(()=>{window.phase='connected';});await page.waitForFunction(()=>/0\.6 s/.test(document.getElementById('cloud-proof-time')?.textContent||''));
    await shot('3-connected');
    assert.ok(await page.locator('#talby-onboarding').evaluate(e=>e.scrollWidth<=e.clientWidth+1),`sideways scroll at ${width}`);
    await page.click('#onboard-form button[type=submit]');await page.waitForFunction(()=>window.steps.includes(2));
    assert.deepEqual(errors,[]);await page.close();
  }
  console.log('cloud-setup UI passed');
  }finally{await browser.close();server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
