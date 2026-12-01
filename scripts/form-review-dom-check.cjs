'use strict';
require('./link-guard.cjs').assertPackageClean();
// Runs the real page inspector (browser/extension/page.mjs) on a local form in Chrome, the same way
// Talby Chrome does, and checks the form review it produces: values, choices, empty required
// fields, the page's own validation messages, and that secret fields never leave the page.
// Usage: node scripts/form-review-dom-check.cjs  (TALBY_CHROME=<path to chrome> to override)
const http=require('node:http'),path=require('node:path'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url');
const {chromium}=require('playwright-core');
const {validForm,formReviewMessage}=require('../src/core/form-review.cjs');
const html=`<!doctype html><html><head><meta charset="utf-8"><title>Book a table</title></head><body>
<form id="search"><input name="q" aria-label="Search the site" value=""></form>
<form id="booking"><h1>Book a table</h1>
<label>Full name <input name="name" required value="Mike Example"></label>
<label>Email <input name="email" type="email" required value="mike-at-example"></label>
<label>Phone <input name="phone" type="tel" required></label>
<label>Password <input name="password" type="password" value="hunter2-secret"></label>
<label>Card number <input name="cc-number" autocomplete="cc-number" value="4111111111111111"></label>
<label>Guests <select name="guests"><option value="">Choose</option><option selected>4 people</option></select></label>
<fieldset><legend>Seating</legend><label><input type="radio" name="seat" value="in"> Inside</label><label><input type="radio" name="seat" value="out" checked> Terrace</label></fieldset>
<label><input type="checkbox" name="terms" required> I accept the terms</label>
<label>Notes <textarea name="notes">Window seat, please</textarea></label>
<input type="hidden" name="token" value="csrf-123">
<input name="ghost" style="display:none" value="invisible">
<button type="submit">Confirm booking</button></form></body></html>`;
(async()=>{
  const server=http.createServer((req,res)=>res.writeHead(200,{'content-type':'text/html; charset=utf-8'}).end(html));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url=`http://127.0.0.1:${server.address().port}/book`;
  const {inspectPage}=await import(pathToFileURL(path.join(__dirname,'..','browser','extension','page.mjs')).href);
  const browser=await chromium.launch(process.env.TALBY_CHROME?{executablePath:process.env.TALBY_CHROME}:{channel:'chrome'});
  try{
    const page=await browser.newPage();
    await page.goto(url);
    await page.locator('textarea').focus();
    const result=await page.evaluate('('+inspectPage.toString()+')('+JSON.stringify(url)+')');
    assert.equal(result.talbyError,undefined,result.talbyError);
    const form=validForm(result.form);
    const byLabel=Object.fromEntries(form.fields.map(f=>[f.label,f]));
    assert.deepEqual(form.fields.map(f=>f.label),['Full name','Email','Phone','Password','Card number','Guests','Seating','I accept the terms','Notes'],'the focused form only, in page order, hidden and invisible fields left out');
    assert.equal(byLabel['Full name'].value,'Mike Example');
    assert.equal(byLabel.Email.filled,true);assert.notEqual(byLabel.Email.problem,'','the page’s own email validation is reported');
    assert.equal(byLabel.Phone.filled,false);assert.equal(byLabel.Phone.required,true);
    for(const secret of ['Password','Card number']){assert.equal(byLabel[secret].secret,true);assert.equal(byLabel[secret].value,'');assert.equal(byLabel[secret].filled,true);}
    assert.ok(!JSON.stringify(result.form).includes('hunter2')&&!JSON.stringify(result.form).includes('4111')&&!JSON.stringify(result.form).includes('csrf-123'),'secret values never leave the page');
    assert.equal(byLabel.Guests.value,'4 people');
    assert.equal(byLabel.Seating.value,'Terrace');assert.equal(byLabel.Seating.kind,'choice');
    assert.equal(byLabel['I accept the terms'].value,'Not checked');assert.equal(byLabel['I accept the terms'].required,true);
    assert.equal(form.submit,'Confirm booking');
    const message=formReviewMessage({title:result.title,form});
    assert.match(message,/^\*\*Book a table\*\*: 7 of 9 fields filled\./);
    assert.match(message,/\*\*Password\*\*: •••• \(hidden\)/);
    assert.match(message,/Not ready yet: 2 required fields are empty \(Phone, I accept the terms\) and 1 field needs a fix \(Email\)\./);
    assert.match(message,/Talby didn’t submit anything\.$/);
    // Filling the rest makes it ready, and the person is told to press the button themselves.
    await page.fill('input[name=phone]','+30 210 000 0000');await page.fill('input[name=email]','mike@example.com');await page.check('input[name=terms]');await page.locator('textarea').focus();
    const ready=formReviewMessage({title:'Book a table',form:validForm((await page.evaluate('('+inspectPage.toString()+')('+JSON.stringify(url)+')')).form)});
    assert.match(ready,/Everything required is filled in\. When you’re happy, press “Confirm booking” yourself\./);
    console.log('Form review DOM check passed: 9 fields, secrets withheld, required and invalid fields flagged.');
  }finally{await browser.close();server.close();}
})().catch(error=>{console.error(error);process.exit(1);});
