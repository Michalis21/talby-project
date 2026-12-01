'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {parseIntent}=require('../src/core/intent.cjs');
const {validateAction,actionReview}=require('../src/core/action-registry.cjs');
const {prepareTarget}=require('../src/core/action-target.cjs');
const {captureBrowserPage,pagesPrompt,shortName}=require('../src/core/browser-source.cjs');

const PAGES={
  a:{title:'Aurora X1 | Shop',url:'https://shop.example.test/aurora-x1',text:'Aurora X1 laptop. Price $499. 11 hours battery. 1.3 kg.'},
  b:{title:'Borealis 14 – Review',url:'https://reviews.example.test/borealis-14',text:'Borealis 14 costs $649. Battery lasts 14 hours. Weighs 1.5 kg.'},
  c:{title:'Inbox',url:'https://mail.example.test/inbox',text:'Your messages.'}
};
function fakeBrowser(ids,{reads=PAGES,changed=new Set()}={}){
  const grants=Object.fromEntries(ids.map(id=>[id,{id,url:reads[id].url,mode:'read',clientId:'c1',title:reads[id].title}]));
  return {snapshot:()=>({shared:ids.map(id=>({id,title:reads[id].title,url:reads[id].url}))}),
    grant:id=>{if(changed.has(id))return {...grants[id],url:'https://elsewhere.test/'};return grants[id];},select(){},read:async id=>({...reads[id]}),changed};
}

test('people ask to compare or summarize the pages they have open',()=>{
  assert.deepEqual(parseIntent('Compare these three products.'),{type:'browser-capture',mode:'compare'});
  assert.deepEqual(parseIntent('Compare these companies by features, pricing, and limitations.'),{type:'browser-capture',mode:'compare',question:'features, pricing, and limitations'});
  for(const t of ['Summarize everything I have open.','Summarize all my tabs','What is in my open tabs?'])assert.deepEqual(parseIntent(t),{type:'browser-capture',mode:'tabs'},t);
  for(const t of ['Compare these two versions and tell me what changed.','Compare these two documents','Summarize this PDF'])assert.notEqual(parseIntent(t).mode,'compare',t);
});

test('the multi-page modes take no address or tab number, and the review names what is read',()=>{
  assert.throws(()=>validateAction({type:'browser-capture',mode:'compare',url:'https://example.test'}));
  assert.throws(()=>validateAction({type:'browser-capture',mode:'tabs',tab:2}));
  assert.throws(()=>validateAction({type:'browser-capture',mode:'tabs',question:'price'}));
  const review=actionReview({type:'browser-capture',mode:'compare',question:'price'});
  assert.match(review.data,/Compare the open pages by price/);assert.match(review.recipient,/on this PC when on-device AI is on/);
});

test('every open page is pinned before the action, and comparing needs two',async()=>{
  const two=await prepareTarget({type:'browser-capture',mode:'compare'},{browser:fakeBrowser(['a','b'])});
  assert.equal(two.browsers.length,2);assert.match(two.target.label,/Aurora X1 \| Shop · Borealis 14/);
  await assert.rejects(prepareTarget({type:'browser-capture',mode:'compare'},{browser:fakeBrowser(['a'])}),/at least two pages/);
  await assert.rejects(prepareTarget({type:'browser-capture',mode:'tabs'},{browser:fakeBrowser([])}),/open the pages in Talby Chrome/);
});

test('the comparison comes from the person\'s AI with every page as a numbered source',async()=>{
  const b=fakeBrowser(['a','b']);const resource=await prepareTarget({type:'browser-capture',mode:'compare'},{browser:b});let seen;
  const r=await captureBrowserPage({type:'browser-capture',mode:'compare',question:'price and battery'},{browser:b,resource,ask:async(prompt,opts)=>{seen={prompt,opts};return '**Price**: Aurora X1 $499; Borealis 14 $649\nIn short: Aurora is cheaper.';}});
  assert.match(seen.prompt,/by price and battery/);assert.match(seen.prompt,/Page A — Aurora X1/);assert.match(seen.prompt,/Page B — Borealis 14/);assert.equal(seen.opts.privateOnly,false);
  assert.match(r.message,/In short: Aurora is cheaper\.\n\nSources:\n1\. \[Aurora X1\]\(https:\/\/shop\.example\.test\/aurora-x1\)\n2\. \[Borealis 14\]\(https:\/\/reviews\.example\.test\/borealis-14\)$/);
  assert.equal(r.evidence.method,'chrome-current-page');
});

test('a private page keeps the whole request on this PC; without AI each page gets its key lines',async()=>{
  const b=fakeBrowser(['a','c']);const resource=await prepareTarget({type:'browser-capture',mode:'tabs'},{browser:b});let opts;
  const r=await captureBrowserPage({type:'browser-capture',mode:'tabs'},{browser:b,resource,ask:async(p,o)=>{opts=o;return null;}});
  assert.equal(opts.privateOnly,true);assert.match(r.message,/only on-device AI may read it/);assert.match(r.message,/\*\*Aurora X1\*\*\nAurora X1 laptop/);
});

test('a page that changes before reading stops the action',async()=>{
  const b=fakeBrowser(['a','b']);const resource=await prepareTarget({type:'browser-capture',mode:'compare'},{browser:b});
  b.changed.add('b');
  await assert.rejects(captureBrowserPage({type:'browser-capture',mode:'compare'},{browser:b,resource,ask:async()=>'x'}),/changed/);
});

test('long pages share a fixed budget, and short names come from titles or hosts',()=>{
  const pages=['a','b','c','a','b','c'].map(k=>({...PAGES[k],text:'x'.repeat(10000)}));
  assert.ok(pagesPrompt(pages,'tabs').length<20000);
  assert.equal(shortName({title:'A very long page title that goes on and on and on and on',url:'https://www.example.test/x'}),'example.test');
});
