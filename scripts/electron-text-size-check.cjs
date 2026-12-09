'use strict';
require('./link-guard.cjs').assertPackageClean(); // refuse to run if a link points outside the Talby folder
const {makeTempDir,removeTempDir,copyTree}=require('./safe-temp.cjs');
// Text-size check in the real Electron app, not the browser preview.
// It launches main.cjs with the real preload and IPC, changes the text size through the
// Display & accessibility dialog the way a person would, and measures what is rendered.
// The app runs from a temporary copy so your own .talby-data profile is never touched.
// Usage: node scripts/electron-text-size-check.cjs   (TALBY_ELECTRON=<path to electron> to override)
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {_electron}=require('playwright-core');
const ROOT=path.resolve(__dirname,'..');
const SKIP=new Set(['node_modules','.git','.talby-data','.local-ai','.voice-model','.voice-runtime','.test-work','dist','out','release','test-results','.talby-temp-owner']);
const SIZES=['standard','large','extra-large'];
const STEP={standard:0,large:2,'extra-large':4};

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

async function setTextSize(win,size){
  await win.click('#onboard-display');
  await win.waitForSelector('#presentation-form');
  await win.selectOption('#presentation-form select[name=textSize]',size);
  await win.click('#presentation-form [type=submit]');
  await win.waitForFunction(value=>document.documentElement.dataset.textSize===value,size);
  await win.waitForSelector('#presentation-form',{state:'hidden'});
  await win.waitForTimeout(300);
}
const measureIntro=win=>win.evaluate(()=>{
  const px=el=>parseFloat(getComputedStyle(el).fontSize);
  const dialog=document.querySelector('#talby-onboarding[open]');
  // Skip intro is only on screen during the 2.6 s cold open, so it is left out of the size comparison.
  const buttons=[...dialog.querySelectorAll('.onboard-entry button:not(#onboard-skip)')].filter(b=>!b.hidden&&b.getClientRects().length);
  return {
    intro:px(dialog.querySelector('.onboard-entry-copy>p:not(.onboard-eyebrow)')),
    buttons:Object.fromEntries(buttons.map(b=>[b.id,{size:px(b),height:Math.round(b.getBoundingClientRect().height),right:b.getBoundingClientRect().right}])),
    overflow:dialog.scrollWidth-dialog.clientWidth,
    width:innerWidth
  };
});

(async()=>{
  const dir=copyApp();
  const app=await _electron.launch({executablePath:electronPath(),args:[...(process.platform==='linux'?['--no-sandbox']:[]),dir],timeout:60000});
  try{
    // The pill is a second window and can open first, so wait for the main window by its page.
    const isMain=page=>page.url().endsWith('/index.html');
    let win=null;
    for(const deadline=Date.now()+60000;!win&&Date.now()<deadline;){win=app.windows().find(isMain);if(!win)await new Promise(resolve=>setTimeout(resolve,200));}
    if(!win)throw new Error('The main Talby window did not open within 60 seconds.');
    await win.waitForSelector('#talby-onboarding[open] #onboard-display',{timeout:60000});
    const intro={};
    for(const size of SIZES){await setTextSize(win,size);intro[size]=await measureIntro(win);}

    await check('First-run intro text follows Standard, Large and Extra large',()=>{
      for(const size of SIZES)assert.equal(intro[size].intro,intro.standard.intro+STEP[size],`${size}: intro line is ${intro[size].intro}px`);
      assert.ok(intro.standard.intro>=14,`intro line starts at ${intro.standard.intro}px`);
    });
    await check('First-run intro buttons grow with text size',()=>{
      const ids=Object.keys(intro.standard.buttons);
      assert.ok(ids.includes('onboard-local')&&ids.includes('onboard-display'),`buttons found: ${ids.join(', ')}`);
      for(const id of ids){
        const [a,b,c]=SIZES.map(size=>intro[size].buttons[id]);
        assert.ok(a.size<b.size&&b.size<c.size,`${id}: ${a.size} / ${b.size} / ${c.size}px`);
        assert.ok(c.height>a.height,`${id} height ${a.height} → ${c.height}`);
      }
    });
    await check('First-run intro buttons keep a 36px or larger target',()=>{
      for(const [id,b] of Object.entries(intro.standard.buttons))assert.ok(b.height>=36,`${id} is ${b.height}px tall`);
    });
    await check('Extra large intro fits without sideways scrolling',()=>{
      assert.ok(intro['extra-large'].overflow<=1,`overflow ${intro['extra-large'].overflow}px`);
      for(const [id,b] of Object.entries(intro['extra-large'].buttons))assert.ok(b.right<=intro['extra-large'].width+1,`${id} ends at ${b.right}`);
    });

    await check('Extra large intro fits the smallest window size',async()=>{
      const window=await app.browserWindow(win);
      const before=await window.evaluate(w=>w.getBounds());
      const [minWidth,minHeight]=await window.evaluate(w=>w.getMinimumSize());
      await window.evaluate((w,size)=>w.setBounds(size),{width:Math.max(minWidth,420),height:Math.max(minHeight,600)});
      await win.waitForTimeout(400);
      const narrow=await measureIntro(win);
      await window.evaluate((w,b)=>w.setBounds(b),before);
      await win.waitForTimeout(300);
      assert.ok(narrow.width<before.width,`window stayed ${narrow.width}px wide`);
      assert.ok(narrow.overflow<=1,`overflow ${narrow.overflow}px`);
      for(const [id,b] of Object.entries(narrow.buttons))assert.ok(b.right<=narrow.width+1,`${id} ends at ${b.right}`);
    });

    await check('Extra large reaches the setup questions',async()=>{
      await win.click('#onboard-local');
      await win.waitForSelector('#talby-onboarding .onboard-option');
      const step=await win.evaluate(()=>{
        const px=sel=>{const el=document.querySelector('#talby-onboarding '+sel);return el?parseFloat(getComputedStyle(el).fontSize):null;};
        const dialog=document.querySelector('#talby-onboarding');
        return {option:px('.onboard-option'),legend:px('.onboard-body legend'),subtitle:px('.onboard-subtitle'),overflow:dialog.scrollWidth-dialog.clientWidth};
      });
      assert.equal(step.option,19,`options are ${step.option}px`);
      assert.equal(step.legend,19,`question is ${step.legend}px`);
      if(step.subtitle!==null)assert.equal(step.subtitle,20,`subtitle is ${step.subtitle}px`);
      assert.ok(step.overflow<=1,`overflow ${step.overflow}px`);
    });

    await check('Extra large reaches the main welcome screen',async()=>{
      await win.keyboard.press('Escape');
      await win.waitForSelector('#talby-onboarding[open]',{state:'detached'}).catch(()=>{});
      await win.waitForFunction(()=>!document.querySelector('#talby-onboarding[open]'));
      const read=()=>win.evaluate(()=>{
        const px=sel=>{const el=document.querySelector(sel);return el&&el.getClientRects().length?parseFloat(getComputedStyle(el).fontSize):null;};
        return {say:px('.welcome-say-words')??px('.welcome-say'),command:px('#command')};
      });
      const large=await read();
      const sweep=()=>win.evaluate(()=>{
        // Decorative marks keep their size: the brand letter and the date inside the calendar icon.
        const decorative='.brand-mark, .sr-only, [aria-hidden="true"], [data-icon], .tool-date, .calendar-date';
        const out={};
        for(const el of document.querySelectorAll('.app-frame *')){
          if(!el.getClientRects().length||el.closest(decorative))continue;
          if(![...el.childNodes].some(node=>node.nodeType===3&&node.textContent.trim()))continue;
          const key=(el.id?'#'+el.id:el.tagName.toLowerCase()+'.'+[...el.classList].join('.'))+' “'+el.textContent.trim().slice(0,24)+'”';
          out[key]=parseFloat(getComputedStyle(el).fontSize);
        }
        return out;
      });
      const largeSweep=await sweep();
      await win.evaluate(()=>window.talby.settings({presentation:{textSize:'standard'}}));
      await win.waitForFunction(()=>document.documentElement.dataset.textSize==='standard');
      await win.waitForTimeout(300);
      const standard=await read();
      const standardSweep=await sweep();
      const stuck=Object.keys(standardSweep).filter(key=>key in largeSweep&&largeSweep[key]<=standardSweep[key]);
      assert.deepEqual(stuck,[],`text that stays the same size: ${stuck.join('; ')}`);
      assert.equal(large.command,standard.command+4,`message box ${standard.command} → ${large.command}px`);
      if(large.say!==null)assert.ok(large.say>standard.say,`example lines ${standard.say} → ${large.say}px`);
    });

    if(process.env.TALBY_ELECTRON_SCREENSHOT){
      await win.evaluate(()=>window.talby.settings({presentation:{textSize:'extra-large'}}));
      await win.waitForTimeout(400);
      await win.screenshot({path:process.env.TALBY_ELECTRON_SCREENSHOT});
    }
  }finally{
    await app.close().catch(()=>{});
    removeTempDir(dir);
  }
  for(const [status,name,detail] of results)console.log(`${status}  ${name}${detail?`  (${detail})`:''}`);
  const failed=results.filter(([status])=>status==='FAIL').length;
  console.log(`\n${results.length-failed}/${results.length} Electron checks passed`);
  process.exit(failed?1:0);
})().catch(error=>{console.error(error);process.exit(1);});
