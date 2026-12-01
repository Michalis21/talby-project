'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {cleanDictation,dictationStyle,expandSnippet,describeResult}=require('../src/core/dictation.cjs');
const clean=(t,style)=>cleanDictation(t,{style}).text;

test('dictation style follows the target app, and browser tabs only by title ending',()=>{
  assert.equal(dictationStyle({app:'slack'}),'chat');
  assert.equal(dictationStyle({app:'Discord'}),'chat');
  assert.equal(dictationStyle({app:'ms-teams'}),'chat');
  assert.equal(dictationStyle({app:'WindowsTerminal'}),'terminal');
  assert.equal(dictationStyle({app:'pwsh.exe'}),'terminal');
  assert.equal(dictationStyle({app:'WINWORD'}),'prose');
  assert.equal(dictationStyle({app:'OUTLOOK'}),'prose');
  assert.equal(dictationStyle({app:'chrome',title:'(3) WhatsApp - Google Chrome'}),'chat');
  assert.equal(dictationStyle({app:'msedge',title:'general | Acme - Slack - Microsoft Edge'}),'chat');
  assert.equal(dictationStyle({app:'chrome',title:'Why Slack changed pricing - The Verge - Google Chrome'}),'prose');
  assert.equal(dictationStyle({app:'chrome'}),'prose');
  assert.equal(dictationStyle(null),'prose');
  assert.equal(dictationStyle({app:42}),'prose');
});

test('chat style drops only the closing stop of a one-sentence message',()=>{
  assert.equal(clean('sounds good see you at five.','chat'),'Sounds good see you at five');
  assert.equal(clean('are you coming?','chat'),'Are you coming?');
  assert.equal(clean('great news!','chat'),'Great news!');
  assert.equal(clean('I landed. Call me when you can.','chat'),'I landed. Call me when you can.');
  assert.equal(clean('hello new line see you soon.','chat'),'Hello\nSee you soon.');
  assert.equal(clean('meet at 5 p.m.','chat'),'Meet at 5 p.m.');
  assert.equal(clean('bring snacks drinks etc.','chat'),'Bring snacks drinks etc.');
  assert.equal(clean('well...','chat'),'Well...');
  assert.equal(clean('τα λέμε αύριο.','chat'),'Τα λέμε αύριο');
  assert.equal(clean('θα έρθεις;','chat'),'Θα έρθεις;');
  const r=cleanDictation('ok.',{style:'chat'});assert.equal(r.changes.style,'chat');
  assert.equal(cleanDictation('ok?',{style:'chat'}).changes.style,null);
});

test('terminal style drops the stop and the added capital, prose is unchanged',()=>{
  assert.equal(clean('git status.','terminal'),'git status');
  assert.equal(clean('README dot md','terminal'),'README dot md');
  assert.equal(clean('I think so.','terminal'),'I think so');
  assert.equal(clean('npm run build. then deploy.','terminal'),'Npm run build. Then deploy.');
  assert.equal(clean('dear Anna, thanks for the update.','prose'),'Dear Anna, thanks for the update.');
  assert.equal(clean('dear Anna, thanks for the update.'),'Dear Anna, thanks for the update.');
  assert.equal(clean('see you.','unknown'),'See you.');
});

test('snippets expand only for an exact saved name said as the whole dictation',()=>{
  const snippets=[{name:'email intro',text:'Hi there,\r\nThanks for reaching out.'},{name:'Address',text:'12 Shore Road'},{name:'empty',text:''}];
  assert.deepEqual(expandSnippet('Insert my email intro snippet.',snippets),{name:'email intro',text:'Hi there,\nThanks for reaching out.'});
  assert.equal(expandSnippet('paste my address',snippets).text,'12 Shore Road');
  assert.equal(expandSnippet('Type the “Address” snippet',snippets).text,'12 Shore Road');
  assert.equal(expandSnippet('βάλε το address',snippets).text,'12 Shore Road');
  assert.equal(expandSnippet('insert my signature',snippets),null);
  assert.equal(expandSnippet('insert my empty snippet',snippets),null);
  assert.equal(expandSnippet('I will insert my address later',snippets),null);
  assert.equal(expandSnippet('address',snippets),null);
  assert.equal(expandSnippet('insert my address\nplease',snippets),null);
  assert.equal(expandSnippet('insert my address',[]),null);
  assert.equal(expandSnippet('insert my address',[{name:'address'}]),null);
  assert.equal(expandSnippet(null,snippets),null);
});

test('result line says when a style or snippet shaped the text',()=>{
  assert.equal(describeResult({typed:true,text:'Sounds good',target:{app:'slack'},style:'chat'}),'Typed 2 words into slack. Chat style: no closing full stop.');
  assert.equal(describeResult({typed:true,text:'git status',target:{app:'pwsh'},style:'terminal'}),'Typed 2 words into pwsh. Command style: no closing full stop or capital.');
  assert.equal(describeResult({typed:true,text:'x y',target:{app:'Word'},snippet:'Address'}),'Typed your “Address” snippet into Word.');
  assert.equal(describeResult({typed:true,text:'Hello there',target:{app:'Notepad'}}),'Typed 2 words into Notepad.');
});

test('tidy keeps addresses, abbreviations and decimals intact',()=>{
  assert.equal(clean('visit talby.app today'),'Visit talby.app today');
  assert.equal(clean('meet at 5 p.m. tomorrow'),'Meet at 5 p.m. tomorrow');
  assert.equal(clean('e.g. apples'),'E.g. apples');
  assert.equal(clean('I live in the U.S. now. it is nice'),'I live in the U.S. now. It is nice');
  assert.equal(clean('apples, pears etc. and more'),'Apples, pears etc. and more');
  assert.equal(clean('version 2.5 is out'),'Version 2.5 is out');
  assert.equal(clean('wait... what'),'Wait... what');
  assert.equal(clean('hello.How are you'),'Hello. How are you');
  assert.equal(clean('great!thanks'),'Great! Thanks');
  assert.equal(clean('done.. ok'),'Done. Ok');
  assert.equal(clean('hello period how are you'),'Hello. How are you');
});

test('spoken web and email addresses are written as addresses, ordinary "at" stays',()=>{
  assert.equal(clean('my email is anna at gmail dot com'),'My email is anna@gmail.com');
  assert.equal(clean('my email is anna at gmail.com.'),'My email is anna@gmail.com.');
  assert.equal(clean('write to anna dot smith at acme dot co dot uk please'),'Write to anna.smith@acme.co.uk please');
  assert.equal(clean('send it to j.doe at acme.co.uk'),'Send it to j.doe@acme.co.uk');
  assert.equal(clean('go to google dot com'),'Go to google.com');
  assert.equal(clean('visit mail dot google dot com today'),'Visit mail.google.com today');
  assert.equal(clean('look at example dot com'),'Look at example.com');
  assert.equal(clean('contact the team at acme dot com'),'Contact the team at acme.com');
  assert.equal(clean('we met at gmail dot com headquarters'),'We met at gmail.com headquarters');
  assert.equal(clean('the dot com bubble'),'The dot com bubble');
  assert.equal(clean('meet me at 5'),'Meet me at 5');
  assert.equal(clean('anna at gmail.commerce'),'Anna at gmail.commerce');
  assert.equal(cleanDictation('τα λέμε στο google dot com',{language:'el'}).text,'Τα λέμε στο google.com');
  assert.equal(cleanDictation('στείλε στο anna at gmail dot com',{language:'el'}).text,'Στείλε στο anna@gmail.com');
  assert.equal(clean('my address is anna at gmail dot com.','chat'),'My address is anna@gmail.com');
  assert.equal(cleanDictation('anna at gmail dot com').changes.addresses,1);
});
