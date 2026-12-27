'use strict';
require('./link-guard.cjs').assertPackageClean(); // refuse to run if a link points outside the Talby folder
const {makeTempDir,removeTempDir,copyTree}=require('./safe-temp.cjs');
// Studio design checks in the real Electron app: the first-run flow and the main window
// as Windows renders them, with the real preload and IPC.
// The app runs from a temporary copy so your own .talby-data profile is never touched.
// Usage: node scripts/electron-studio-check.cjs   (TALBY_ELECTRON=<path to electron> to override)
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {_electron}=require('playwright-core');
const ROOT=path.resolve(__dirname,'..');
const SKIP=new Set(['node_modules','.git','.talby-data','.local-ai','.voice-model','.voice-runtime','.test-work','dist','out','release','test-results','.talby-temp-owner']);

function copyApp(){
  const dir=makeTempDir('electron-check');
  copyTree(ROOT,dir,{skip:SKIP}); // links and junctions are skipped, never followed
  return dir;
}
function electronPath(){return process.env.TALBY_ELECTRON||require('electron');}

const results=[];
async function check(name,fn){
  try{await fn();results.push(['PASS',name]);}catch(error){results.push(['FAIL',name,error.message.split('\n')[0]]);}
}

(async()=>{
  const dir=copyApp();
  const app=await _electron.launch({executablePath:electronPath(),args:[...(process.platform==='linux'?['--no-sandbox']:[]),dir],timeout:60000});
  try{
    const isMain=page=>page.url().endsWith('/index.html');
    let win=null;
    for(const deadline=Date.now()+60000;!win&&Date.now()<deadline;){win=app.windows().find(isMain);if(!win)await new Promise(resolve=>setTimeout(resolve,200));}
    if(!win)throw new Error('The main Talby window did not open within 60 seconds.');
    const window=await app.browserWindow(win);
    await window.evaluate(w=>w.setBounds({x:0,y:0,width:1366,height:768}));
    await win.waitForSelector('#talby-onboarding[open] #onboard-local',{timeout:60000});

    await check('Display type loads from the app bundle',async()=>{
      const loaded=await win.evaluate(async()=>{await document.fonts.load('40px "Instrument Serif"');return document.fonts.check('40px "Instrument Serif"');});
      assert.equal(loaded,true);
    });

    const letters=[];
    await win.click('#onboard-local');
    for(let step=0;step<5;step++){
      await win.waitForSelector(`#talby-onboarding .onboard-body[data-step="${step}"] .onboard-letter`);
      letters.push(await win.evaluate(()=>({letter:document.querySelector('#talby-onboarding .onboard-letter').textContent,rail:[...document.querySelectorAll('#talby-onboarding .onboard-rail span[aria-hidden]')].map(e=>e.textContent).join(''),current:document.querySelector('#talby-onboarding .onboard-rail [aria-current="step"] .sr-only')?.textContent})));
      
      await win.click('#talby-onboarding .onboard-primary');if(step===1&&await win.$('#cloud-skip'))await win.click('#cloud-skip');
    }
    await check('Personalization spells T, A, L, B, Y, one letter per step',()=>{
      assert.deepEqual(letters.map(l=>l.letter),['T','A','L','B','Y']);
      for(const l of letters)assert.equal(l.rail,'TALBY');
      assert.deepEqual(letters.map(l=>l.current),['Tone','Abilities','Language','Boundaries','Your tools']);
    });

    await win.waitForSelector('#talby-onboarding .onboard-finish #onboard-open');
    await check('Finish screen has dark text on a light background',async()=>{
      await win.waitForTimeout(1800); // the 1.4 s colour bloom
      const result=await win.evaluate(()=>{
        const lum=value=>{const scale=/^color\(/.test(value)?1:255; // color-mix() computes to color(srgb 0–1 …)
          const [r,g,b]=value.match(/[\d.]+/g).slice(0,3).map(Number).map(c=>{c/=scale;return c<=.03928?c/12.92:((c+.055)/1.055)**2.4;});return .2126*r+.7152*g+.0722*b;};
        // The finish blooms from the black stage into the app palette; the dialog itself carries the colour.
        const dialog=document.querySelector('#talby-onboarding'),title=dialog.querySelector('.onboard-finish h1');
        return {text:lum(getComputedStyle(title).color),background:lum(getComputedStyle(dialog).backgroundColor)};
      });
      assert.ok(result.text<.05,`title luminance ${result.text}`);
      // Talby Shore (approved 29 Nov): the finish screen is warm sand, not the old meadow picture or the dark stage.
      assert.ok(result.background>.7,`finish background luminance ${result.background}`);
    });

    await win.click('#onboard-open');
    await win.waitForFunction(()=>!document.querySelector('#talby-onboarding[open]'));
    await win.waitForTimeout(500);
    // A 768 px screen loses the taskbar and title bar on Windows, so check down to the minimum window.
    await check('Main welcome fits without scrolling from 768 down to the 560 px minimum, at standard and extra large text',async()=>{
      const over=[];
      for(const textSize of ['standard','extra-large']){
        await win.evaluate(value=>window.talby.settings({presentation:{textSize:value}}),textSize);
        // Window heights from 768 down to the 560 px minimum, then two conversation-area (content) heights:
        // 521 is the 560 px minimum window on Windows (title bar and frame), 482 leaves room for larger frames
        // at high display scaling. Content sizes behave the same on Windows and Linux, unlike outer bounds.
        await window.evaluate(w=>w.setMinimumSize(720,440));
        for(const [height,content] of [[768],[720],[688],[656],[640],[600],[560],[521,true],[482,true]]){
          await window.evaluate((w,[h,c])=>{if(c){w.setBounds({x:0,y:0,width:1366,height:768});w.setContentSize(1366,h);}else w.setBounds({x:0,y:0,width:1366,height:h});},[height,content]);
          // Wait for layout to settle (resize, text-size transition) instead of a fixed delay: slower CI runners flaked here.
          const measure=()=>win.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>{const t=document.getElementById('thread');r([innerHeight,t.scrollHeight,t.clientHeight]);}))));
          await win.waitForTimeout(350);
          let size=await measure();
          for(let i=0;i<20;i++){await win.waitForTimeout(100);const next=await measure();if(next.join()===size.join())break;size=next;}
          if(size[1]>size[2]+1)over.push(`${textSize} ${size[0]}px window: ${size[1]-size[2]}px too tall`);
          if(process.env.TALBY_SHOTS&&height<=521)await win.screenshot({path:require('node:path').join(process.env.TALBY_SHOTS,`welcome-${textSize}-${height}.png`)});
        }
      }
      await win.evaluate(()=>window.talby.settings({presentation:{textSize:'standard'}}));
      await window.evaluate(w=>{w.setMinimumSize(720,560);w.setBounds({x:0,y:0,width:1366,height:768});});
      assert.ok(!over.length,over.join("; "));
    });
    // Talby Shore retires the serif: display moments use the bundled Inter Tight.
    await check('Welcome examples use the bundled display family',async()=>{
      const family=await win.evaluate(()=>getComputedStyle(document.querySelector('.welcome-say-words')).fontFamily);
      assert.match(family,/^"Inter Tight"/);assert.doesNotMatch(family,/Instrument Serif/);
    });
    if(process.env.TALBY_ELECTRON_SCREENSHOT)await win.screenshot({path:process.env.TALBY_ELECTRON_SCREENSHOT});
  }finally{
    await app.close().catch(()=>{});
    removeTempDir(dir);
  }
  for(const [status,name,detail] of results)console.log(`${status}  ${name}${detail?`  (${detail})`:''}`);
  const failed=results.filter(([status])=>status==='FAIL').length;
  console.log(`\n${results.length-failed}/${results.length} Electron studio checks passed`);
  process.exit(failed?1:0);
})().catch(error=>{console.error(error);process.exit(1);});
