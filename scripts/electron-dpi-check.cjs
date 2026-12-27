'use strict';
require('./link-guard.cjs').assertPackageClean();
const {makeTempDir,removeTempDir,copyTree}=require('./safe-temp.cjs');
// WIN-003: Talby at Windows display scaling 125%, 150% and 200%, in the real Electron app.
// Each run forces the device scale factor and a window the size a typical screen leaves at that
// scaling (in device-independent pixels, taskbar subtracted), then checks the first-run dialog and
// the main welcome fit with nothing cut off or scrolling sideways, and that text renders at the
// full pixel density. Runs from a temporary copy; your own profile is never touched.
// Usage: node scripts/electron-dpi-check.cjs  (TALBY_SHOTS=<dir> saves screenshots)
const path=require('node:path'),assert=require('node:assert/strict');
const {_electron}=require('playwright-core');
const ROOT=path.resolve(__dirname,'..');
const SKIP=new Set(['node_modules','.git','.talby-data','.local-ai','.voice-model','.voice-runtime','.test-work','dist','out','release','test-results','.talby-temp-owner']);
// [scale, window width, window height]: 1366x768 @125%, 1920x1080 @150%, 2560x1440 @200%, minus the taskbar.
// Macs have no 1366x768 screens: the smallest Retina laptop is about 1440x900 at 2x, minus the 25 px menu bar,
// so on macOS the Windows-sized 125% and 150% cases are replaced by real Mac sizes.
const CASES=process.platform==='darwin'?[[2,1280,672],[2,1440,875]]:[[1.25,1093,576],[1.5,1280,672],[2,1280,672]];
const results=[];
async function check(name,fn){try{await fn();results.push(['PASS',name]);}catch(error){results.push(['FAIL',name,error.message.split('\n')[0]]);}}
(async()=>{
  for(const [scale,width,height] of CASES){
    const dir=makeTempDir('electron-dpi');copyTree(ROOT,dir,{skip:SKIP});
    const app=await _electron.launch({executablePath:process.env.TALBY_ELECTRON||require('electron'),args:[...(process.platform==='linux'?['--no-sandbox']:[]),`--force-device-scale-factor=${scale}`,dir],timeout:60000});
    try{
      let win=null;for(const deadline=Date.now()+60000;!win&&Date.now()<deadline;){win=app.windows().find(p=>p.url().endsWith('/index.html'));if(!win)await new Promise(r=>setTimeout(r,200));}
      if(!win)throw new Error('The main Talby window did not open.');
      const bw=await app.browserWindow(win);
      await bw.evaluate((w,[W,H])=>{w.setMinimumSize(720,440);w.setBounds({x:0,y:0,width:W,height:H});},[width,height]);
      await win.waitForSelector('#talby-onboarding[open] #onboard-local',{timeout:60000});await win.waitForTimeout(400);
      const pct=Math.round(scale*100)+(process.platform==='darwin'?` ${width}x${height}`:'');
      await check(`${pct}%: renders at ${scale}x pixel density`,async()=>assert.equal(await win.evaluate(()=>devicePixelRatio),scale));
      const fits=async label=>{
        const m=await win.evaluate(()=>{const d=document.querySelector('#talby-onboarding[open]')||document.body;const btn=[...document.querySelectorAll('#talby-onboarding[open] button')].filter(b=>b.offsetParent).pop();const r=btn?.getBoundingClientRect();
          return {sideways:document.documentElement.scrollWidth-innerWidth,dialogSideways:d.scrollWidth-d.clientWidth,buttonBottom:r?r.bottom:0,vh:innerHeight};});
        assert.ok(m.sideways<=0,`${label}: page scrolls sideways by ${m.sideways}px`);
        assert.ok(m.dialogSideways<=0,`${label}: dialog scrolls sideways by ${m.dialogSideways}px`);
        assert.ok(m.buttonBottom<=m.vh+1,`${label}: the last button is cut off (${Math.round(m.buttonBottom)} > ${m.vh})`);
      };
      await check(`${pct}%: first-run welcome fits`,()=>fits('first-run'));
      if(process.env.TALBY_SHOTS)await win.screenshot({path:path.join(process.env.TALBY_SHOTS,`dpi-${pct}-onboarding.png`)});
      await win.click('#onboard-local');
      for(let step=0;step<5;step++){await win.waitForSelector(`#talby-onboarding .onboard-body[data-step="${step}"]`);await check(`${pct}%: setup step ${step+1} fits`,()=>fits(`step ${step+1}`));await win.click('#talby-onboarding .onboard-primary');if(step===1&&await win.$('#cloud-skip'))await win.click('#cloud-skip');}
      await win.waitForSelector('#talby-onboarding .onboard-finish #onboard-open');await win.click('#onboard-open');
      await win.waitForFunction(()=>!document.querySelector('#talby-onboarding[open]'));await win.waitForTimeout(500);
      await check(`${pct}%: main welcome fits without scrolling`,async()=>{const [ih,sh,ch,sw]=await win.evaluate(()=>{const t=document.getElementById('thread');return [innerHeight,t.scrollHeight,t.clientHeight,document.documentElement.scrollWidth-innerWidth];});assert.ok(sh<=ch+1,`welcome is ${sh-ch}px too tall at ${ih}px`);assert.ok(sw<=0,`scrolls sideways by ${sw}px`);});
      await check(`${pct}%: the rail's three buttons and the message box are fully on screen`,async()=>{const r=await win.evaluate(()=>{const inView=e=>{const b=e.getBoundingClientRect();return b.width>0&&b.top>=0&&b.left>=0&&b.bottom<=innerHeight+1&&b.right<=innerWidth+1;};const rail=[...document.querySelectorAll('.rail button')].filter(b=>!b.hidden);return {rail:rail.length,inView:rail.filter(inView).length,composer:inView(document.getElementById('command-form'))};});assert.equal(r.rail,3,`${r.rail} rail buttons`);assert.equal(r.inView,3,`${r.inView} of 3 rail buttons on screen`);assert.ok(r.composer,'message box is cut off');});
      if(process.env.TALBY_SHOTS)await win.screenshot({path:path.join(process.env.TALBY_SHOTS,`dpi-${pct}-main.png`)});
    }catch(error){results.push(['FAIL',`${scale}x run`,error.message.split('\n')[0]]);}
    finally{await app.close().catch(()=>{});removeTempDir(dir);}
  }
  for(const [s,n,d] of results)console.log(`${s}  ${n}${d?`  (${d})`:''}`);
  const failed=results.filter(r=>r[0]==='FAIL').length;
  console.log(`\n${results.length-failed}/${results.length} display-scaling checks passed`);
  process.exitCode=failed?1:0;
})();
