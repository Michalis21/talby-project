'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {parseIntent}=require('../src/core/intent.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {validateAction,actionReview,validateActionResult}=require('../src/core/action-registry.cjs');
const {parseSearchOpen,luckyURL,canOpenTop}=require('../src/core/search-open.cjs');

test('“search X and open the first result” goes straight to the top result, keeping the person’s words',()=>{
  const cases=[
    ['Search for the Python asyncio docs and open the first result.',{query:'the Python asyncio docs'}],
    ['Google tiny desk concerts and open the top result',{query:'tiny desk concerts'}],
    ['Open the first result for Node.js release schedule',{query:'Node.js release schedule'}],
    ['Open the most relevant result for “best budget mechanical keyboard”',{query:'best budget mechanical keyboard'}],
    ['Show me the top result about the James Webb telescope',{query:'the James Webb telescope'}],
    ["I'm feeling lucky: Rust borrow checker",{query:'Rust borrow checker'}],
    ['Open the first YouTube video for lofi hip hop',{query:'lofi hip hop',site:'youtube'}],
    ['Search on YouTube for MrBeast and play the first video',{query:'MrBeast',site:'youtube'}],
    ['Open the top result on Wikipedia for Alan Turing',{query:'Alan Turing',site:'wikipedia'}],
    ['search reddit for best vpn and open the top result',{query:'best vpn',site:'reddit'}],
    ['Search Google stock price and open the first result',{query:'Google stock price'}],
    ['Ψάξε για συνταγή μουσακά και άνοιξε το πρώτο αποτέλεσμα',{query:'συνταγή μουσακά'}],
    ['Άνοιξε το πρώτο αποτέλεσμα για καιρός Αθήνα',{query:'καιρός Αθήνα'}]
  ];
  for(const [text,want] of cases){
    const intent=parseIntent(text);
    assert.deepEqual(intent,{type:'search',...want,lucky:true},text);
    assert.deepEqual(validateAction(intent),intent,text);
  }
});

test('Chrome is honoured; Talby Chrome gets a clear answer instead of a wrong query',()=>{
  assert.deepEqual(parseIntent('Search in Chrome for cats and open the first result'),{type:'search',query:'cats',lucky:true,browser:'chrome'});
  assert.equal(parseIntent('Search Talby Chrome for cats and open the first result').type,'clarify');
  assert.deepEqual(parseIntent('Search in Chrome for cats'),{type:'search',query:'cats',browser:'chrome'});
  assert.deepEqual(parseIntent('Open the first result for Talby Chrome extension'),{type:'search',query:'Talby Chrome extension',lucky:true});
});

test('ordinary searches and unrelated sentences are unchanged',()=>{
  assert.deepEqual(parseIntent('Search for local speech recognition'),{type:'search',query:'local speech recognition'});
  assert.equal(parseIntent('Search in YouTube MrBeast').lucky,undefined);
  for(const text of ['What was the first result of the election?','Open Spotify','The top result was wrong','Open the first result for it'])
    assert.notEqual(parseIntent(text).lucky,true,text);
});

test('the forwarding address is fixed, encoded and filtered to the named site',()=>{
  assert.equal(luckyURL('python asyncio'),'https://duckduckgo.com/?q=%5C+python+asyncio');
  assert.equal(luckyURL('lofi & chill',"youtube"),'https://duckduckgo.com/?q=%5C+site%3Ayoutube.com+lofi+%26+chill');
  const url=new URL(luckyURL('a"b<c>#d?e'));
  assert.equal(url.origin+url.pathname,'https://duckduckgo.com/');
  assert.equal(url.searchParams.get('q'),'\\ a"b<c>#d?e');
  assert.throws(()=>luckyURL(' '));
  assert.throws(()=>luckyURL('x'.repeat(501)));
  assert.throws(()=>luckyURL('a\nb'));
  assert.throws(()=>luckyURL('pharmacy','maps'));
  assert.equal(canOpenTop('maps'),false);assert.equal(canOpenTop('images'),false);assert.equal(canOpenTop('reddit'),true);
});

test('a top result can’t be forced where there is none, nor smuggled into Talby Chrome',()=>{
  assert.throws(()=>validateAction({type:'search',query:'pharmacy',site:'maps',lucky:true}));
  assert.throws(()=>validateAction({type:'search',query:'x',browser:'talby-chrome',lucky:true}));
  assert.throws(()=>validateAction({type:'search',query:'x',lucky:false}));
  assert.deepEqual(validateAction({type:'search',query:'x',browser:'chrome',lucky:true}),{type:'search',query:'x',browser:'chrome',lucky:true});
});

test('the review names DuckDuckGo as the recipient and the top result as the target',()=>{
  const review=actionReview({type:'search',query:'lofi',site:'youtube',lucky:true});
  assert.match(review.data,/top YouTube result for “lofi”/);
  assert.match(review.recipient,/DuckDuckGo/);
  assert.match(review.target,/Top YouTube result/);
  assert.match(actionReview({type:'search',query:'x'}).recipient,/^Google/);
  assert.doesNotThrow(()=>validateActionResult('search',{message:'Opening the top result.',kind:'website',committed:true,evidence:{state:'handoff',method:'browser-url-handoff'}},{type:'search',query:'x',lucky:true}));
});

test('“open the first result” right after a search opens that search’s top result',()=>{
  const now=Date.now();
  const messages=[{role:'user',text:'Search YouTube for tiny desk Mac Miller',time:now-60000},{role:'assistant',text:'Sent a YouTube search…',time:now-59000}];
  assert.deepEqual(interpretRequest('Open the first result',{messages,now}),{type:'search',query:'tiny desk Mac Miller',site:'youtube',lucky:true});
  assert.deepEqual(interpretRequest('ok, open the top one',{messages:[{role:'user',text:'Search for best hiking boots',time:now-5000}],now}),{type:'search',query:'best hiking boots',lucky:true});
  // Too old, or no search before it: Talby asks instead of guessing.
  const stale=interpretRequest('Open the first result',{messages:[{role:'user',text:'Search for boots',time:now-11*60000}],now});
  assert.equal(stale.type,'clarify');assert.match(stale.message,/Which search/);
  assert.equal(interpretRequest('Open the first result',{messages:[{role:'user',text:'Open Spotify',time:now-1000}],now}).type,'clarify');
  // A maps search has no single page to open.
  assert.equal(interpretRequest('Open the first result',{messages:[{role:'user',text:'Find a pharmacy near me',time:now-1000}],now}).type,'clarify');
  assert.equal(parseSearchOpen('Άνοιξε το πρώτο αποτέλεσμα').type,'clarify');
});
