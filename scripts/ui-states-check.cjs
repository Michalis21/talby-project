'use strict';
require('./link-guard.cjs').assertPackageClean(); // refuse to run if a link points outside the Talby folder
// Rendered checks for start-up, empty, error and offline states (plan item 16). Runs the browser preview (src/ui)
// in Chrome. Browser preview only: it proves what the window shows, not Windows behaviour.
// Usage: node scripts/ui-states-check.cjs  (TALBY_CHROME=<path to chrome> to override)
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const base=path.resolve(__dirname,'..','src','ui');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2'};
const server=http.createServer((req,res)=>{
  const file=path.join(base,decodeURIComponent(new URL(req.url,'http://localhost').pathname));
  if(!file.startsWith(base)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){res.writeHead(404).end();return;}
  res.writeHead(200,{'content-type':types[path.extname(file)]||'application/octet-stream'}).end(fs.readFileSync(file));
});
// Wraps the preview bridge as it is installed: snapshot fails the first `fails` times, or waits `delay` ms.
const wrapBridge=({fails=0,delay=0}={})=>{let left=fails,real;
  Object.defineProperty(window,'talby',{configurable:true,get:()=>real,set:value=>{const snapshot=value.snapshot;
    real={...value,snapshot:async(...a)=>{if(delay)await new Promise(r=>setTimeout(r,delay));if(left>0){left--;throw new Error('Backend unavailable');}return snapshot(...a);}};}});};
const results=[];
async function check(name,fn){try{await fn();results.push(['pass',name]);}catch(error){results.push(['fail',name,error.message]);}}
(async()=>{
  const port=await new Promise(r=>server.listen(0,'127.0.0.1',()=>r(server.address().port)));
  const app=`http://127.0.0.1:${port}/index.html`;
  const browser=await chromium.launch(process.env.TALBY_CHROME?{executablePath:process.env.TALBY_CHROME}:{channel:'chrome'});
  const page=async(options={},init)=>{const context=await browser.newContext({viewport:{width:1280,height:800}});const p=await context.newPage();p.errors=[];p.on('pageerror',e=>p.errors.push(e.message));if(init)await p.addInitScript(wrapBridge,init);await p.goto(app);return p;};
  const notice=p=>p.$eval('#app-notice',n=>n.hidden?'':n.querySelector('#app-notice-text').textContent);

  await check('start-up shows a loading state until Talby answers',async()=>{
    const p=await page({},{delay:1500});
    assert.ok(await p.$eval('body',b=>b.classList.contains('booting')));
    assert.equal(await p.textContent('#status-text'),'Starting Talby…');
    assert.match(await p.textContent('#history-list'),/Loading conversations/);
    assert.ok(await p.$eval('#command-form [type=submit]',b=>b.disabled),'send stays disabled with an empty box');
    await p.waitForFunction(()=>!document.body.classList.contains('booting'));
    assert.doesNotMatch(await p.textContent('#history-list'),/Loading conversations/);
    assert.deepEqual(p.errors,[]);
  });

  await check('a start-up failure explains itself and Try again recovers',async()=>{
    const p=await page({},{fails:1});
    await p.waitForFunction(()=>!document.getElementById('app-notice').hidden);
    assert.match(await notice(p),/can’t reach the app running in the background/);
    assert.equal(await p.textContent('#status-text'),'Talby isn’t responding yet.');
    assert.match(await p.textContent('#history-list'),/appear when Talby responds/);
    await p.click('#app-notice-action');
    await p.waitForFunction(()=>document.getElementById('app-notice').hidden);
    assert.ok(!(await p.$eval('body',b=>b.classList.contains('booting'))));
    assert.deepEqual(p.errors,[]);
  });

  await check('offline shows one calm line, blocks internet-only actions, and recovers',async()=>{
    const p=await page();await p.waitForFunction(()=>!document.body.classList.contains('booting'));
    await p.context().setOffline(true);
    await p.waitForFunction(()=>!document.getElementById('app-notice').hidden);
    assert.match(await notice(p),/You’re offline\. Timers, windows, files, voice and on-device AI still work\./);
    const added=await p.evaluate(()=>{const b=document.createElement('button');b.dataset.needsInternet='';b.title='Sign in';document.body.append(b);return new Promise(r=>setTimeout(()=>r([b.disabled,b.title]),50));});
    assert.deepEqual(added,[true,'You’re offline. Connect to the internet to use this.']);
    await p.context().setOffline(false);
    await p.waitForFunction(()=>document.getElementById('app-notice').hidden);
    assert.deepEqual(await p.evaluate(()=>{const b=document.querySelector('body>button[data-needs-internet]');return [b.disabled,b.title,b.hasAttribute('data-offline-disabled')];}),[false,'Sign in',false]);
    assert.deepEqual(p.errors,[]);
  });

  await browser.close();server.close();
  for(const [status,name,message] of results)console.log(`${status==='pass'?'PASS':'FAIL'}  ${name}${message?`\n      ${message}`:''}`);
  const failed=results.filter(r=>r[0]==='fail').length;
  console.log(`\n${results.length-failed}/${results.length} state checks passed`);
  process.exitCode=failed?1:0;
})().catch(error=>{console.error(error);process.exitCode=1;server.close();});
