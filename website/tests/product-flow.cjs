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
  await page.goto(origin+'/#why-talby');
  const controls=page.locator('#why-talby .proof-switch button');
  await controls.first().focus();
  for(const [key,i] of [['ArrowRight',1],['End',await controls.count()-1],['Home',0]]){
   await page.keyboard.press(key);
   assert.equal(await controls.nth(i).getAttribute('aria-pressed'),'true');
   assert.ok(await controls.nth(i).evaluate(b=>b===document.activeElement&&b.matches(':focus-visible')));
  }
  await page.goto(origin+'/app/');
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
