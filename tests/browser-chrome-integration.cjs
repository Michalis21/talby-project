'use strict';
const {makeTempDir,removeTempDir,copyTree}=require('../scripts/safe-temp.cjs');
// Real Chrome for Testing, actual MV3 scripts, Windows native host and desktop
// broker. Positive DOM cases explicitly pre-authorize only our local fixture
// origin; they do not establish normal-Chrome toolbar-gesture installation.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),{execFileSync}=require('node:child_process'),crypto=require('node:crypto');
const {chromium}=require('playwright-core'),{BrowserBridge}=require('../src/core/browser-bridge.cjs'),config=require('../src/browser-config.json'),{BrowserFrames,frame}=require('../src/core/browser-wire.cjs');
const root=path.resolve(__dirname,'..'),work=process.env.TALBY_TEST_BROWSER_WORK?path.resolve(process.env.TALBY_TEST_BROWSER_WORK):null,checks=[],errors=[];let bridge,context,server,profile,version,normalRegistration,qaRegistration,qaKey,qaName;
const resources=path.resolve(process.env.TALBY_TEST_BROWSER_RESOURCES||path.join(root,'browser')),output=path.resolve(process.argv[2]||path.join(root,'verification/browser-chrome-live-development.json'));
const resourceManifest=require('../src/browser-resources.json'),appVersion=require('../package.json').version,sealSha256=crypto.createHash('sha256').update(JSON.stringify(resourceManifest)).digest('hex');
const stable=process.env.TALBY_TEST_CHROME_STABLE==='1';
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(fn){const deadline=Date.now()+15000;while(Date.now()<deadline){if(await fn())return;await pause(30);}throw new Error('Chrome integration did not reach the expected state.');}
function check(name,passed){checks.push({name,passed});assert.ok(passed,name);}
const registryRoot='HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\';
function registration(key){try{return execFileSync('reg.exe',['query',key],{stdio:['ignore','pipe','pipe'],windowsHide:true});}catch(error){if(error.status!==1)throw error;return null;}}
const unchanged=(a,b)=>a===null&&b===null||Buffer.isBuffer(a)&&Buffer.isBuffer(b)&&a.equals(b);
const html=`<!doctype html><html><head><meta charset="utf-8"><title>Talby local browser fixture</title><style>body{font:18px system-ui;padding:32px;min-height:2600px}button,input{display:block;margin:18px 0;padding:10px}label{display:block}</style></head><body><h1>Talby browser fixture</h1><p>Καλημέρα από την πραγματική δοκιμή Chrome.</p><label for="project">Project name</label><input id="project" aria-label="Project name"><label>Password fixture</label><input id="password" type="password" value="fixture-secret-never-extracted"><input aria-label="One time code" autocomplete="one-time-code" value="123456"><button id="increment">Increment fixture counter</button><output id="counter">0</output><script>document.getElementById('increment').onclick=()=>{document.getElementById('counter').textContent=String(Number(document.getElementById('counter').textContent)+1)}</script><p style="margin-top:1800px">End of fixture</p></body></html>`;
async function launch(extension,dir,executable){
  const args=stable?['--enable-unsafe-extension-debugging']:['--disable-extensions-except='+extension,'--load-extension='+extension];
  const ctx=await chromium.launchPersistentContext(dir,{executablePath:executable,headless:true,ignoreDefaultArgs:['--disable-extensions'],args,viewport:{width:1280,height:850}});
  try {
    if(stable){
      // Chrome stable requires the debug pipe for isolated unpacked extension QA.
      // The temporary test profile carries no browsing data or other extensions.
      const devtools=await ctx.browser().newBrowserCDPSession();
      const installed=await devtools.send('Extensions.loadUnpacked',{path:extension});
      assert.equal(installed.id,config.extensionId);
      await devtools.detach();
    }
    const popup=await ctx.newPage();
    await popup.goto('chrome-extension://'+config.extensionId+'/popup.html');
    await connect(popup);
    return {ctx,popup};
  } catch(error) { await ctx.close(); throw error; }
}
async function connect(popup){
  await popup.getByRole('button',{name:'Connect to Talby',exact:true}).click();
  await popup.locator('#status').filter({hasText:'Talby is connected'}).waitFor({timeout:15000});
}
async function main(){
  if(process.platform!=='win32')throw new Error('This real native-host integration requires Windows.');
  // Read-only snapshot of the ordinary app registration. Tests use a unique
  // native-host alias and NEVER overwrite, connect to, or remove this entry.
  normalRegistration=registration(registryRoot+config.host);
  const executable=process.env.TALBY_TEST_CHROME;if(!executable||!path.isAbsolute(executable))throw new Error('Set TALBY_TEST_CHROME to the official isolated Chrome for Testing executable.');
  // A fresh folder in the system temp folder (or an explicit TALBY_TEST_BROWSER_WORK), kept afterwards for its report and screenshots.
  if(work)await fs.mkdir(work,{recursive:true});profile=makeTempDir('chrome-native-e2e',work?{parent:work}:{});bridge=new BrowserBridge({dir:path.join(profile,'bridge'),resources,scope:()=> 'local'});await bridge.setup({register:false});
  qaName='com.talby.qa_'+crypto.randomBytes(16).toString('hex');qaKey=registryRoot+qaName;if(registration(qaKey)!==null)throw new Error('Private QA registration already exists. Nothing was replaced.');
  const qaManifest=path.join(profile,'qa-native-host.json'),host=JSON.parse(await fs.readFile(path.join(bridge.dir,config.host+'.json'),'utf8'));host.name=qaName;host.description='Talby isolated browser verification';await fs.writeFile(qaManifest,JSON.stringify(host,null,2));execFileSync('reg.exe',['add',qaKey,'/ve','/t','REG_SZ','/d',qaManifest,'/f'],{stdio:'pipe',windowsHide:true});qaRegistration=registration(qaKey);
  const permissionFixture=path.join(profile,'production-permissions-fixture');await fs.mkdir(permissionFixture);copyTree(bridge.extensionDir,permissionFixture);const backgroundPath=path.join(permissionFixture,'background.mjs'),background=await fs.readFile(backgroundPath,'utf8'),needle="const HOST='"+config.host+"'";if(background.split(needle).length!==2)throw new Error('Review the explicit test-only native host substitution.');await fs.writeFile(backgroundPath,background.replace(needle,"const HOST='"+qaName+"'"));
  server=http.createServer((_request,response)=>{response.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});response.end(html);});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const url='http://127.0.0.1:'+server.address().port+'/';
  // Production permissions remain exact; only the private native-host address
  // is substituted. This is not an ordinary-user installation gesture test.
  let browser=await launch(permissionFixture,path.join(profile,'production-profile'),executable);context=browser.ctx;version=await context.browser()?.version();const deniedPage=await context.newPage();await deniedPage.goto(url);await deniedPage.bringToFront();await browser.popup.evaluate(()=>document.getElementById('share').click());await until(async()=>Boolean(await browser.popup.locator('#error').textContent()));
  check('Production-permission fixture rejects programmatic sharing without an activeTab gesture',bridge.snapshot().shared.length===0);await context.close();context=null;await until(()=>bridge.snapshot().connected===0);
  // Positive cases use a clearly labelled localhost-only permission fixture.
  const fixtureExtension=path.join(profile,'localhost-extension-fixture');await fs.mkdir(fixtureExtension);copyTree(permissionFixture,fixtureExtension);const file=path.join(fixtureExtension,'manifest.json'),manifest=JSON.parse(await fs.readFile(file,'utf8'));manifest.host_permissions=['http://127.0.0.1/*'];manifest.name='Talby localhost-only QA fixture';await fs.writeFile(file,JSON.stringify(manifest,null,2));
  browser=await launch(fixtureExtension,path.join(profile,'fixture-profile'),executable);context=browser.ctx;version=await context.browser()?.version();const page=await context.newPage();await page.goto(url);await page.bringToFront();await browser.popup.evaluate(()=>document.getElementById('share').click());await until(()=>bridge.snapshot().shared.length===1);let grant=bridge.snapshot().shared[0];
  check('Actual MV3 popup shares only the local fixture with read-only access',grant.mode==='read'&&bridge.snapshot().connected===1);let snapshot=await bridge.read(grant.id);
  check('Actual Chrome page text survives MV3, native messaging, DPAPI host and Node broker',snapshot.text.includes('Καλημέρα από την πραγματική δοκιμή Chrome.'));
  check('Password and one-time-code controls and values are excluded',!snapshot.text.includes('fixture-secret-never-extracted')&&!snapshot.elements.some(e=>/password|one time code/i.test(e.label)));
  await assert.rejects(bridge.interact(grant.id,{action:'click',index:1}),/interactions/);check('Read-only shared tab cannot request an interaction approval',bridge.snapshot().approval===null&&await page.locator('#counter').textContent()==='0');
  await browser.popup.evaluate(()=>{document.getElementById('interact').checked=true;document.getElementById('interact').dispatchEvent(new Event('change'));document.getElementById('share').click();});await until(()=>bridge.snapshot().shared[0]?.mode==='interact');grant=bridge.snapshot().shared[0];snapshot=await bridge.read(grant.id);
  let outgoing=[];const client=bridge.clients.get(bridge.grant(grant.id).clientId),write=client.socket.write.bind(client.socket),tap=new BrowserFrames(value=>{if(value.type==='action')outgoing.push(value);},()=>{});client.socket.write=(bytes,...args)=>{tap.push(bytes);return write(bytes,...args);};
  const clickIndex=snapshot.elements.findIndex(e=>e.label==='Increment fixture counter')+1;check('Actual page snapshot exposes a numbered visible button',clickIndex>0);
  const clicking=bridge.interact(grant.id,{action:'click',index:clickIndex});await until(()=>bridge.snapshot().approval);check('No DOM click occurs while approval is pending',await page.locator('#counter').textContent()==='0');bridge.approve(bridge.snapshot().approval.id,true);await clicking;check('Approved real Chrome click changes the fixture exactly once',await page.locator('#counter').textContent()==='1');
  const prior=outgoing.find(e=>e.action==='click');write(frame(prior));await pause(150);check('Duplicate native action ID never clicks the actual page twice',await page.locator('#counter').textContent()==='1');
  snapshot=await bridge.read(grant.id);let inputIndex=snapshot.elements.findIndex(e=>e.label==='Project name')+1;const typing=bridge.interact(grant.id,{action:'type',index:inputIndex,value:'Έργο Talby'});await until(()=>bridge.snapshot().approval);bridge.approve(bridge.snapshot().approval.id,true);await typing;check('Approved typing updates the actual ordinary field without submitting',await page.locator('#project').inputValue()==='Έργο Talby');
  snapshot=await bridge.read(grant.id);inputIndex=snapshot.elements.findIndex(e=>e.label==='Project name')+1;const stale=bridge.interact(grant.id,{action:'type',index:inputIndex,value:'Must not be written'}),staleRejected=assert.rejects(stale,/changed|protected/);await until(()=>bridge.snapshot().approval);await page.locator('#project').evaluate(el=>el.type='password');bridge.approve(bridge.snapshot().approval.id,true);await staleRejected;check('A field becoming protected after inspection is not changed',await page.locator('#project').inputValue()==='Έργο Talby');
  const scrolled=await bridge.scroll(grant.id,'down');check('Real shared-page scroll reports measured movement',scrolled.moved===true&&await page.evaluate(()=>scrollY>0));await page.evaluate(()=>scrollTo(0,document.body.scrollHeight));const edge=await bridge.scroll(grant.id,'down');check('Already-at-edge scroll does not invent movement',edge.moved===false);
  await browser.popup.setViewportSize({width:340,height:600});check('Extension popup has no horizontal clipping at its intended width',await browser.popup.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await browser.popup.screenshot({path:path.join(profile,'extension-popup.png'),fullPage:true});
  await page.goto(url+'next');await until(()=>bridge.snapshot().shared.length===0);
  check('Real main-frame navigation revokes the shared grant',bridge.snapshot().shared.length===0);
  await assert.rejects(bridge.read(grant.id),/Open a webpage in Talby Chrome or choose a shared tab/);
  await browser.popup.getByRole('button',{name:'Disconnect',exact:true}).click();await until(()=>bridge.snapshot().connected===0);check('Chrome popup Disconnect closes the actual native connection',bridge.snapshot().shared.length===0);
  await connect(browser.popup);
  await until(()=>bridge.snapshot().connected===1);
  check('Manual reconnect establishes a fresh native connection without reviving prior grants',bridge.snapshot().shared.length===0);
}
main().catch(error=>{errors.push(error.message);process.exitCode=1;}).finally(async()=>{
  await context?.close().catch(()=>{});if(bridge){try{await bridge.disable();}catch(error){errors.push('Test host cleanup: '+error.message);process.exitCode=1;}bridge.dispose();}if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
  if(qaRegistration){try{if(!/^com\.talby\.qa_[a-f0-9]{32}$/.test(qaName)||!unchanged(registration(qaKey),qaRegistration))throw new Error('Private test registration changed; nothing was removed.');execFileSync('reg.exe',['delete',qaKey,'/f'],{stdio:'pipe',windowsHide:true});check('Only the owned private native-host alias is removed after verification',registration(qaKey)===null);}catch(error){errors.push(error.message);process.exitCode=1;}}
  if(normalRegistration!==undefined){try{check('Ordinary Talby native-host registration remains byte-for-byte unchanged',unchanged(registration(registryRoot+config.host),normalRegistration));}catch(error){errors.push(error.message);process.exitCode=1;}}
  const report={scope:(stable?'Installed Chrome stable with automated unpacked extension loading in a fresh disposable Chrome profile':'Chrome for Testing')+' with the actual Windows DPAPI/native messaging host and Node broker. Fixtures substitute a unique test native host. Negative tests retain production permissions. Positive DOM cases grant only the local fixture origin. Manual toolbar installation and normal user profiles are outside this fixture.',fixtureNativeHost:qaName,version:appVersion,resources,sealSha256,browserVersion:version,extensionId:config.extensionId,profile,checks,errors};await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify(report,null,2));console.log(JSON.stringify({checks:checks.length,passed:checks.filter(c=>c.passed).length,errors,browserVersion:version,profile,output}));
});
