'use strict';
// From the repo root, after building website/dist and installing the root test dependencies.
const {chromium}=require('playwright-core');
const path=require('node:path');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../dist');
async function run(){
 const browser=await chromium.launch({channel:'chrome'});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
  page.setDefaultTimeout(4500);
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  const origin='http://localhost:4132';
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   const file=path.resolve(root,'.'+url.pathname.replace(/\/$/,'/index.html'));
   if(url.origin!==origin||!file.startsWith(root+path.sep))return route.abort();
   return route.fulfill({path:file});
  });
  async function checkWidths(){
   for(const width of [320,768,1280,1920,390]){
    await page.setViewportSize({width,height:width<740?680:900});
    await page.evaluate(()=>document.fonts.ready);
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
    const clipped=await page.evaluate(()=>{
     const outside=el=>{
      const r=el.getBoundingClientRect();
      return r.width>0&&r.height>0&&(r.left<-1||r.right>innerWidth+1);
     };
     const controls=[...document.querySelectorAll('#menu,#companion,form input,#mic,.proof-switch button')];
     return [document.documentElement.scrollWidth>innerWidth+1?'page':'',...controls.filter(outside).map(el=>el.id||el.textContent)].filter(Boolean);
    });
    assert.deepEqual(clipped,[],page.url()+' at '+width+'px clips '+clipped.join(', '));
   }
  }
  await page.goto(origin+'/#why-talby');
  await checkWidths();
  const controls=page.locator('#why-talby .proof-switch button');
  await controls.first().focus();
  for(const [key,i] of [['ArrowRight',1],['End',await controls.count()-1],['Home',0]]){
   await page.keyboard.press(key);
   assert.equal(await controls.nth(i).getAttribute('aria-pressed'),'true');
   assert.ok(await controls.nth(i).evaluate(b=>b===document.activeElement&&b.matches(':focus-visible')));
  }
  await page.emulateMedia({reducedMotion:'no-preference'});
  await controls.first().scrollIntoViewIfNeeded();
  await page.mouse.move(50,150);
  await page.waitForFunction(()=>window.TalbyGlass?.stepSpring);
  await controls.last().click();
  await controls.first().click();
  await controls.nth(1).click();
  await page.waitForFunction(()=>{
    const bar=document.querySelector('.proof-switch'),button=bar.querySelector('[aria-pressed="true"]');
    return bar.classList.contains('spring')&&parseFloat(bar.style.getPropertyValue('--x'))===button.offsetLeft&&parseFloat(bar.style.getPropertyValue('--w'))===button.offsetWidth;
  });
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto(origin+'/app/');
  await checkWidths();
  const menu=page.locator('#menu');
  await menu.click();
  assert.equal(await menu.getAttribute('aria-expanded'),'true');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'new');
  await page.locator('#settings').click();
  assert.ok(await page.locator('#still').isDisabled());
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.waitForFunction(()=>!document.querySelector('#still').disabled);
  await page.locator('#still').check();
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForFunction(()=>document.querySelector('#still').disabled);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.waitForFunction(()=>!document.querySelector('#still').disabled);
  assert.ok(await page.locator('#still').isChecked());
  await page.keyboard.press('Escape');
  await page.waitForSelector('dialog',{state:'hidden'});
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'menu');
  assert.equal(await menu.getAttribute('aria-expanded'),'false');
  await page.setViewportSize({width:1024,height:768});
  await page.waitForSelector('#sidebar');
  await page.waitForFunction(()=>document.querySelector('#menu').getAttribute('aria-expanded')==='true');
  await page.setViewportSize({width:390,height:844});
  await page.waitForSelector('#sidebar',{state:'hidden'});
  const input=page.locator('form input');
  const submit=async q=>{
   await input.fill(q);
   await input.press('Enter');
   await page.waitForFunction(()=>document.querySelector('#mic').getAttribute('aria-label')!=='Stop request');
  };
  const time=page.locator('.counting [role=timer]');
  await submit('Set a timer for 20 minutes, actually 12 minutes');
  assert.match(await time.textContent(),/^(12:00|11:59)$/);
  await submit('Set a timer for 0 minutes');
  assert.ok(await page.getByText('Enter one timer',{exact:false}).isVisible());
  assert.equal(await time.count(),1);
  await submit('Actually, 8 minutes');
  assert.match(await time.textContent(),/^(8:00|7:59)$/);
  for(const name of ['Pause','Resume','Cancel timer'])await page.getByRole('button',{name,exact:true}).click();
  assert.equal(await time.count(),0);
  await submit('Remind me to take a break in 10 minutes');
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  assert.ok(await page.getByText('Reminder removed').isVisible());
  assert.deepEqual(errors,[]);
  console.log('Mobile comparison, timer correction, invalid input, controls and sample undo passed.');
 }finally{await browser.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
