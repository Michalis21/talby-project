'use strict';
// Search (Ctrl+K) in the real renderer: groups, keys, live answers, the voice line, and settings found by complaint.
const {chromium}=require('playwright-core');
const path=require('node:path'),assert=require('node:assert/strict');
const {peek}=require('../src/core/peek.cjs');
const root=path.resolve(__dirname,'../src/ui');
async function check(browser,[colorScheme,width,height,reducedMotion]){
  const page=await browser.newPage({viewport:{width,height},colorScheme,reducedMotion}),errors=[];
  page.setDefaultTimeout(5000);page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>{
    const url=new URL(route.request().url()),file=path.resolve(root,'.'+url.pathname);
    if(url.origin!=='http://localhost:4132'||!file.startsWith(root+path.sep))return route.abort();
    return route.fulfill({path:file});
  });
  await page.exposeFunction('nodePeek',text=>peek(text));
  await page.goto('http://localhost:4132/index.html');
  await page.waitForFunction(()=>window.talby&&!document.body.classList.contains('booting'));
  await page.evaluate(()=>{window.sent=[];window.talby.peek=text=>window.nodePeek(text);window.talby.submitCommand=async text=>{window.sent.push(text);return {ok:true,data:null};};window.talby.command=async text=>{window.sent.push(text);};});
  const shot=async label=>{if(process.env.TALBY_PRODUCT_SHOTS)await page.screenshot({path:path.join(process.env.TALBY_PRODUCT_SHOTS,`finder-${label}-${width}.png`)});};
  const rows=()=>page.$$eval('.finder-row',nodes=>nodes.map(node=>node.textContent)),picked=()=>page.textContent('.finder-row[aria-selected=true] .finder-label');
  const open=async()=>{if(await page.$('#modal[open]'))await page.evaluate(()=>closeModal());await page.keyboard.press('Control+k');await page.waitForSelector('#modal[open] #finder-input');};
  await page.evaluate(()=>{for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();});
  await open();await page.waitForTimeout(350);await shot('open');
  assert.ok((await rows()).length>=16,'an empty search lists every place');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'finder-input');
  assert.match(await page.textContent('#finder-say'),/Next time, say “What’s on my calendar today\?”/);
  // The keyboard moves the selection, never the typing.
  await page.keyboard.press('ArrowDown');assert.equal(await picked(),'Timers');
  await page.keyboard.press('ArrowUp');await page.keyboard.press('ArrowUp');assert.equal(await picked(),'Focus mode','the list wraps');
  assert.ok(await page.evaluate(()=>{const row=document.querySelector('[aria-selected=true]').getBoundingClientRect(),list=document.querySelector('#finder-list').getBoundingClientRect();return row.bottom<=list.bottom&&row.top>=list.top;}),'the selected row is in view');
  assert.equal(await page.getAttribute('#finder-input','aria-activedescendant'),await page.getAttribute('.finder-row[aria-selected=true]','id'));
  await page.fill('#finder-input','timr');assert.equal(await picked(),'Timers','one slip is forgiven');await shot('typed');
  await page.fill('#finder-input','15% of 80');await page.waitForSelector('.finder-row[data-kind=answer]');assert.match(await picked(),/is 12/);await shot('answer');
  await page.fill('#finder-input','the text is too small');assert.equal(await picked(),'Text size');await shot('setting');
  await page.keyboard.press('Enter');await page.waitForSelector('#presentation-form');
  assert.equal(await page.evaluate(()=>document.activeElement.name),'textSize','the control itself is ready');await page.waitForTimeout(450);await shot('found');
  assert.equal(await page.evaluate(()=>document.querySelector('#modal').dataset.view),undefined);
  await open();await page.fill('#finder-input','zzqx blorp');assert.deepEqual(await rows(),['Ask Talby: “zzqx blorp”']);
  await page.keyboard.press('Escape');assert.equal(await page.inputValue('#finder-input'),'','Escape clears first');
  await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('#modal').open);
  await open();
  const wide=await page.evaluate(()=>document.querySelector('#modal').scrollWidth-document.querySelector('#modal').clientWidth);assert.ok(wide<=0,'nothing spills sideways');
  // Typing must feel instant: ranking and laying out one letter fits in a frame, even on a busy shared runner.
  const cost=await page.evaluate(()=>{const input=document.querySelector('#finder-input'),times=[];for(let turn=0;turn<20;turn++)for(const text of ['s','so','son','song','volu']){input.value=text;const from=performance.now();input.oninput();document.querySelector('#finder-list').offsetHeight;times.push(performance.now()-from);}times.sort((a,b)=>a-b);return {typical:times[times.length>>1],slow:times[Math.floor(times.length*.95)]};});
  assert.ok(cost.typical<16&&cost.slow<60,`a letter took ${cost.typical.toFixed(1)} ms, at worst ${cost.slow.toFixed(1)} ms`);
  assert.deepEqual(errors,[]);await page.close();return cost;
}
(async()=>{
  const browser=await chromium.launch(process.env.TALBY_CHROME?{executablePath:process.env.TALBY_CHROME}:{channel:'chrome'});
  try{const costs=await Promise.all([['dark',1100,760,'no-preference'],['light',720,600,'reduce'],['light',420,640,'no-preference']].map(size=>check(browser,size)));console.log('Search passed. One letter, median / p95 ms: '+costs.map(cost=>cost.typical.toFixed(1)+' / '+cost.slow.toFixed(1)).join(', '));}
  finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
