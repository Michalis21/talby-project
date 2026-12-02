'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {parseIntent}=require('../src/core/intent.cjs');
const {captureBrowserPage,pagePrompt,privatePage}=require('../src/core/browser-source.cjs');
const {validateAction}=require('../src/core/action-registry.cjs');

function fakeBrowser(page){
  const grant={id:'t1',url:page.url,mode:'read',clientId:'c1'};
  return {grant:()=>grant,select(){},read:async()=>page,resource:{browser:{...grant}}};
}
const article={title:'Aurora X1 review',url:'https://news.example.test/aurora-x1',text:'The Aurora X1 costs $499 and ships on 14 March 2027. Battery life is 11 hours in our test. The screen is bright but the speakers are thin.'};

test('questions about the shared page become page questions, ordinary questions do not',()=>{
  for(const text of ['What are the three most important points here?','Find the price and release date on this page','Read this article and give me its main arguments','What does this page say about battery life?','According to this article, when does it ship?','What are the key points of this article?']){
    const intent=parseIntent(text);
    assert.equal(intent.type,'browser-capture',text);assert.equal(intent.mode,'ask',text);assert.ok(intent.question.length>5,text);
  }
  assert.equal(parseIntent('Read this article and give me its main arguments').question,'Give me its main arguments');
  for(const text of ['What time is it here?','How is the weather here?','What is the capital of France?','Open my email'])
    assert.ok(!(parseIntent(text).type==='browser-capture'&&parseIntent(text).mode==='ask'),text);
});

test('a page question is validated: short text, no address, no control characters',()=>{
  assert.equal(validateAction({type:'browser-capture',mode:'ask',question:'  What is the price?  '}).question,'What is the price?');
  assert.throws(()=>validateAction({type:'browser-capture',mode:'ask',question:''}));
  assert.throws(()=>validateAction({type:'browser-capture',mode:'ask',question:'x'.repeat(301)}));
  assert.throws(()=>validateAction({type:'browser-capture',mode:'ask',question:'a\u0007b'}));
  assert.throws(()=>validateAction({type:'browser-capture',mode:'ask',question:'Price?',url:'https://example.test'}));
  assert.throws(()=>validateAction({type:'browser-capture',mode:'brief',question:'Price?'}));
});

test('mail, sign-in, banking and health pages stay on this PC',()=>{
  for(const url of ['https://mail.google.com/mail/u/0','https://outlook.live.com/','https://accounts.google.com/','https://www.paypal.com/','https://mychart.example.org/','https://www.gov.uk/','not a url'])assert.equal(privatePage(url),true,url);
  for(const url of ['https://news.example.test/a','https://en.wikipedia.org/wiki/Moon'])assert.equal(privatePage(url),false,url);
});

test('the prompt keeps the page as quoted material and asks for exact figures',()=>{
  const prompt=pagePrompt({...article,text:'x'.repeat(20000)},'What is the price?');
  assert.match(prompt,/Quote prices, dates and numbers exactly/);assert.match(prompt,/The page doesn't say/);
  assert.ok(prompt.length<14600,'page text is capped');
});

test('the answer comes from the person\'s AI with the page as source, and private pages ask on-device only',async()=>{
  const b=fakeBrowser(article);let seen;
  const r=await captureBrowserPage({type:'browser-capture',mode:'ask',question:'What is the price?'},{browser:b,resource:b.resource,ask:async(prompt,opts)=>{seen={prompt,opts};return 'It costs $499.';}});
  assert.match(r.message,/^It costs \$499\.\n\nFrom: Aurora X1 review\nhttps:\/\/news\.example\.test\/aurora-x1$/);
  assert.equal(r.evidence.state,'verified');assert.equal(seen.opts.privateOnly,false);assert.match(seen.prompt,/Question: What is the price\?/);
  const mail=fakeBrowser({...article,url:'https://mail.google.com/mail/u/0'});
  await captureBrowserPage({type:'browser-capture',mode:'ask',question:'Who wrote this?'},{browser:mail,resource:mail.resource,ask:async(p,opts)=>{seen=opts;return null;}});
  assert.equal(seen.privateOnly,true);
});

test('without AI the person still gets the page\'s key lines, and an empty page is refused before anything runs',async()=>{
  const b=fakeBrowser(article);
  const r=await captureBrowserPage({type:'browser-capture',mode:'ask',question:'What is the price?'},{browser:b,resource:b.resource,ask:async()=>{throw new Error('offline');}});
  assert.match(r.message,/No AI is available/);assert.match(r.message,/\$499/);assert.match(r.message,/From: Aurora X1 review/);
  const empty=fakeBrowser({...article,text:'   '});
  await assert.rejects(captureBrowserPage({type:'browser-capture',mode:'ask',question:'Price?'},{browser:empty,resource:empty.resource,ask:async()=>'x'}),e=>e.notStarted===true);
});

test('cancelling while the AI answers stops the request',async()=>{
  const b=fakeBrowser(article),controller=new AbortController();
  await assert.rejects(captureBrowserPage({type:'browser-capture',mode:'ask',question:'Price?'},{browser:b,resource:b.resource,signal:controller.signal,ask:async()=>{controller.abort();throw new Error('aborted');}}));
});

test('without AI, page questions get the sentences that answer them, not just the opening lines', async()=>{
  const {answerLines}=require('../src/core/browser-source.cjs');
  const text='Nimbus X2 wireless headphones.\nActive noise cancelling with 38 hours of battery life. Weighs 254 g.\nLimitations: no aptX support.\nPrice: €249.00. Release date: 14 March 2026.';
  const lines=answerLines(text,'Find the price and release date on this page.');
  assert.ok(lines.some(l=>l.includes('€249.00'))&&lines.some(l=>l.includes('14 March 2026')),JSON.stringify(lines));
  assert.equal(lines.some(l=>/aptX/.test(l)),false,'unrelated lines are left out');
  assert.deepEqual(answerLines(text,'How long does the battery last?'),['Active noise cancelling with 38 hours of battery life.']);
  // A general question falls back to the page's own key lines.
  assert.ok(answerLines('A long first sentence that explains what this whole page is about in detail.','What are the three most important points here?').length>=1);
});
test('"Summarize this page" asks the person\'s own AI and names the page as the source', async()=>{
  const {summaryPrompt}=require('../src/core/browser-source.cjs');
  const page={title:'Why cities plant street trees',url:'https://example.test/trees',text:'Street trees cool neighbourhoods by 4.2 °C in a study of Athens streets in summer afternoons.',elements:[]};
  let prompt;const browser=fakeBrowser(page);
  const done=await captureBrowserPage({type:'browser-capture',mode:'brief'},{browser,resource:browser.resource,ask:async p=>{prompt=p;return 'Street trees cool cities by about 4.2 °C.';}});
  assert.equal(prompt,summaryPrompt(page));
  assert.match(done.message,/^Street trees cool cities by about 4\.2 °C\.\n\nFrom: Why cities plant street trees\nhttps:\/\/example\.test\/trees$/);
  const fallback=await captureBrowserPage({type:'browser-capture',mode:'brief'},{browser,resource:browser.resource,ask:async()=>null});
  assert.match(fallback.message,/^No AI is available for a summary right now/);assert.match(fallback.message,/4\.2 °C/);
});

test('"Does this page say …" is a question about the page',()=>{for(const t of ['Does this page say it supports aptX?','Does the article mention the price?'])assert.equal(parseIntent(t).mode,'ask',t);assert.equal(parseIntent('Does it rain today?').type==='browser-capture',false);});
