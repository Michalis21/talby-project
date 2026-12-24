'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {EarlyStart,plan,ownTab,sameUrl,confirmMove,headStart,parseEarlyCommand}=require('../src/core/early-start.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {WEBSITES,appNames,parseIntent}=require('../src/core/intent.cjs');
const {siteSearchURL}=require('../src/core/site-search.cjs');
const interpret=t=>interpretRequest(t,{messages:[]}),env={interpret,websites:WEBSITES,apps:Object.keys(appNames)};
const go=(text,paused=false)=>plan(text,{...env,paused});
const flush=()=>new Promise(r=>setImmediate(r));

test('a site opens as soon as the words settle on it, before the sentence is finished',()=>{
  assert.equal(go('Search YouTube'),null,'“YouTube Music” could still follow');
  for(const t of ['Search YouTube and','Search YouTube for','Hey Talby, search YouTube and open Mr','Can you please search YouTube for'])assert.equal(go(t)?.url,'https://www.youtube.com/',t);
  assert.equal(go('Open YouTube and play')?.site,'youtube');
  assert.equal(go('Open Notepad and then type hello')?.app,'notepad');
  assert.equal(go('Search YouTube for Mr Beast and open the')?.query,'mr beast');
});
test('a finished request starts at the pause, not after the final decode',()=>{
  assert.deepEqual([go('Search YouTube for Mr Beast',true).kind,go('Search YouTube for Mr Beast',true).query],['search','Mr Beast']);
  assert.equal(go('Open YouTube',true)?.kind,'site');assert.equal(go('Open YouTube')??null,null,'not while still talking');
});
test('nothing but opening ever starts early',()=>{
  for(const t of ['Send an email to Anna and open YouTube','Delete the file and open YouTube','Buy milk on Amazon and open YouTube','Type hello and open Notepad','Click send','Close Chrome','Close Chrome and open Notepad','Set a timer for ten minutes','Turn off the wifi','Shut down the computer','Empty the recycle bin','Press enter','Play Drake on Spotify','Take a screenshot','Open the first result'])
    for(const paused of [false,true])assert.equal(go(t,paused),null,t);
});
test('words that delay, forbid or correct a request hold everything back',()=>{
  for(const t of ["Don't open YouTube and play",'Open YouTube when I get home','If it rains open YouTube','Remind me to open YouTube and play','Open YouTube tomorrow','Open YouTube, no, Google','Open YouTube and actually open Google','Rehearse search YouTube for cats','Why does “search YouTube for cats” fail?','Never mind search YouTube for'])
    for(const paused of [false,true])assert.equal(go(t,paused),null,t);
  assert.equal(go('Open YouTube in ten minutes',true),null);assert.equal(go('Open YouTube at five',true)?.url===WEBSITES.youtube,false);
});
function rig(over={}){
  let now=1000;const opened=[],moved=[];
  const e=new EarlyStart({...env,now:()=>now,open:async s=>{opened.push(s.url||s.app);},retarget:async u=>{moved.push(u);return true;},...over});
  return {e,opened,moved,tick:ms=>{now+=ms;}};
}
test('only settled words count, a word cut in half is not a word, and one sentence starts one thing',async()=>{
  const {e,opened}=rig(),text='Search YouTube for cats and open';
  assert.equal(e.hear({id:'a',text,stable:0}),null);assert.equal(e.hear({id:'a',text,stable:10}),null,'“YouT” is not a settled word');
  assert.ok(e.hear({id:'a',text,stable:18}));assert.equal(e.hear({id:'a',text:text+' it',stable:text.length}),null);
  await flush();assert.deepEqual(opened,['https://www.youtube.com/']);
});
test('a settled site name is enough once the next word is heard; the name itself is never guessed',()=>{
  const start=(text,stable)=>rig().e.hear({id:'a',text,stable})?.site||null;
  assert.equal(start('Search YouTube and op',14),'youtube');assert.equal(start('Open YouTube and play lo',12),'youtube');
  assert.equal(start('Search YouTube and op',9),null,'the name is not settled');assert.equal(start('Search YouTube',14),null,'nothing follows yet');
  assert.equal(start('Search YouTube Music for',14),null);assert.equal(start('Open YouTube Music and play',12),null);
  assert.equal(rig().e.hear({id:'a',text:'Open Notepad and set a',stable:12}),null,'an app waits for settled words');
  assert.equal(start('Search YouTube and actually no',14),null);
});
test('the finished sentence moves the same tab instead of opening a second one, and the head start is counted',async()=>{
  const {e,opened,moved,tick}=rig();e.hear({id:'a',text:'Search YouTube and open Mr',stable:18});tick(2400);e.finish();e.serve('a');
  const url='https://duckduckgo.com/?q=x',c=await e.claimUrl(url);
  assert.deepEqual([c.done,c.how,moved.length,opened.length],[true,'moved',1,1]);
  assert.equal(headStart(c),' Started 2.4 s early, while you were speaking.');assert.equal(e.leftover('a'),'');
});
test('the same results page is not opened twice, whatever the final spelling',async()=>{
  const {e,moved}=rig();e.pause(true);e.hear({id:'a',text:'Search YouTube for mr beast',stable:0});e.serve('a');
  const c=await e.claimUrl(siteSearchURL('youtube','Mr. Beast'));assert.equal(c.how,'same');assert.equal(moved.length,0);
});
test('at the pause the open page already moves on, so the finished sentence finds it there',async()=>{
  const {e,opened,moved,tick}=rig(),text='Search YouTube and open MrBeast’s show',url='https://duckduckgo.com/?q=%5C+site%3Ayoutube.com+MrBeast%E2%80%99s+show';
  e.hear({id:'a',text,stable:18});e.hear({id:'a',text,stable:18});await flush();assert.equal(moved.length,0,'still talking');
  e.pause(true);e.hear({id:'a',text,stable:text.length});e.hear({id:'a',text,stable:text.length});await flush();
  assert.deepEqual([opened.length,moved.length],[1,1]);assert.match(moved[0],/^https:\/\/duckduckgo\.com\//);
  tick(1500);e.finish();e.serve('a');const c=await e.claimUrl(moved[0]);
  assert.deepEqual([c.done,c.how,moved.length],[true,'same',1],url);
});
test('a whole sentence that starts only at the pause goes straight to its page, and an apostrophe is not a different page',async()=>{
  const {e,opened,moved}=rig(),text="Search YouTube and open MrBeast's show";e.pause(true);e.hear({id:'a',text,stable:0});e.serve('a');await flush();
  assert.equal(opened.length,1);assert.match(opened[0],/^https:\/\/duckduckgo\.com\//);
  const c=await e.claimUrl(opened[0].replace(/%27/g,'').replace(/'/g,''));assert.deepEqual([c.how,moved.length],['same',0]);
});
test('a pause before a different kind of request moves nothing',async()=>{
  for(const text of ['Search YouTube and send it to Anna','Search YouTube for cats, no wait','Search YouTube and open Google','Search YouTube and set a timer for ten minutes']){
    const {e,moved}=rig();e.hear({id:'a',text,stable:15});e.pause(true);e.hear({id:'a',text,stable:15});await flush();assert.equal(moved.length,0,text);
  }
});
test('if the tab could not be found at the pause, nobody waits for it again',async()=>{
  let tries=0;const {e}=rig({retarget:async()=>{tries++;return false;}}),text='Search YouTube for cats';
  e.hear({id:'a',text,stable:18});e.pause(true);e.hear({id:'a',text,stable:18});e.serve('a');
  assert.equal((await e.claimUrl(siteSearchURL('youtube','cats'))).done,false);assert.equal(tries,1);assert.match(e.leftover('a'),/already opened YouTube/);
});
test('when the tab can’t be confirmed, the request opens its own page and Talby says what it had opened',async()=>{
  const {e}=rig({retarget:async()=>false});e.hear({id:'a',text:'Search YouTube for cats',stable:18});e.serve('a');
  assert.equal((await e.claimUrl('https://example.com/')).done,false);
  assert.match(e.leftover('a'),/already opened YouTube while you were speaking/);
});
test('typed or later requests never take over an early page; failures and old pages are ignored',async()=>{
  const a=rig();a.e.hear({id:'a',text:'Search YouTube for cats',stable:18});
  assert.equal((await a.e.claimUrl(WEBSITES.youtube)).done,false,'nobody is being served');a.e.serve('b');assert.equal((await a.e.claimUrl(WEBSITES.youtube)).done,false);
  a.e.serve('a');a.tick(31000);assert.equal((await a.e.claimUrl(WEBSITES.youtube)).done,false,'too old');
  const f=rig({open:async()=>{throw new Error('no browser');}});f.e.hear({id:'a',text:'Search YouTube for cats',stable:18});f.e.serve('a');
  assert.equal((await f.e.claimUrl(WEBSITES.youtube)).done,false);assert.equal(f.e.leftover('a'),'');
});
test('permissions are asked at the last moment',()=>{const {e,opened}=rig({allowed:()=>false});assert.equal(e.hear({id:'a',text:'Search YouTube for cats',stable:18}),null);assert.equal(opened.length,0);});
test('a tab the person already had open is never touched',()=>{
  const B=new Set(['chrome']),rec={kind:'site',site:'youtube'},w=(title,handle='1',app='chrome.exe')=>({title,handle,app});
  assert.equal(ownTab(rec,w('Inbox - Google Chrome'),w('(3) YouTube - Google Chrome'),B),true);
  assert.equal(ownTab(rec,w('YouTube - Google Chrome'),w('YouTube - Google Chrome'),B),false,'it was there before');
  assert.equal(ownTab(rec,w('Inbox'),w('My video - YouTube - Google Chrome'),B),false,'a video being watched');
  assert.equal(ownTab(rec,w('Inbox'),w('YouTube notes','2','notepad.exe'),B),false);
  assert.equal(ownTab({kind:'search',site:'youtube',query:'Mr. Beast'},w('Inbox'),w('mr beast - YouTube - Google Chrome'),B),true);
});
test('the person decides by voice',()=>{
  for(const t of ['Wait until I finish speaking','Wait until I’m done talking','Let me finish my sentence','Don’t start while I’m talking'])assert.deepEqual(parseIntent(t),{type:'help',topic:'early-start',on:false},t);
  for(const t of ['Start while I’m talking','Start while I am still speaking','Don’t wait until I finish speaking'])assert.deepEqual(parseIntent(t),{type:'help',topic:'early-start',on:true},t);
  assert.equal(parseEarlyCommand('Tell me when the download is done'),null);
});
test('the sentence Mike says, from the first words to the last',async()=>{
  const {luckyURL}=require('../src/core/search-open.cjs'),{e,opened,moved,tick}=rig(),said='Search YouTube and open Mr. Beast’s show';
  e.hear({id:'m',text:'Search YouTube',stable:14});assert.equal(opened.length,0);
  assert.ok(e.hear({id:'m',text:'Search YouTube and open',stable:18}));tick(1800);e.finish();e.serve('m');
  const action=parseIntent(said);assert.deepEqual([action.type,action.site,action.lucky],['search','youtube',true]);
  assert.equal((await e.claimUrl(luckyURL(action.query,action.site))).how,'moved');assert.deepEqual([opened.length,moved.length],[1,1]);
  const named=parseIntent('Search Mr Beast on YouTube and open the first video');assert.deepEqual([named.query,named.site,named.lucky],['Mr Beast','youtube',true]);
});

test('the head start counts to the last word, never the silence after it',async()=>{
  let now=1000;const e=new EarlyStart({interpret:text=>interpretRequest(text,{messages:[]}),websites:WEBSITES,apps:Object.keys(appNames),open:async()=>{},now:()=>now});
  e.pause(true);assert.ok(e.hear({id:'a',text:'Open Notepad',stable:0}));e.serve('a');now+=1100;e.finish();
  const late=await e.claimApp('notepad');assert.equal(late.done,true);assert.equal(headStart(late),'','it began after the last word');
  e.begin();e.hear({id:'b',text:"Search YouTube and open MrBeast's show",stable:19});assert.ok(e.record);
  now+=900;e.pause(true);e.serve('b');now+=900;e.finish();now+=300;
  assert.equal(headStart(await e.claimUrl(e.record.url)),' Started 0.7 s early, while you were speaking.');
});

test('a tab that did not move gets its page in a new tab; one that moved, or was left, does not',async()=>{
  const run=async titles=>{let now=0,i=0,opened=0;const how=await confirmMove({target:{handle:'1',title:'YouTube'},now:()=>now,sleep:async ms=>{now+=ms;},front:async()=>titles[Math.min(i++,titles.length-1)],reopen:async()=>{opened++;}});return [how,opened];};
  const at=(title,handle='1')=>({title,handle});
  assert.deepEqual(await run([at('YouTube'),at('youtube.com/results')]),['moved',0]);
  assert.deepEqual(await run([at('YouTube')]),['reopened',1]);
  assert.deepEqual(await run([at('Mail','2')]),['left',0]);
  assert.deepEqual(await run([null]),['unknown',0]);
  let opened=0;assert.equal(await confirmMove({target:at('YouTube'),current:()=>false,sleep:async()=>{},front:async()=>at('YouTube'),reopen:()=>{opened++;}}),'replaced');assert.equal(opened,0);
});

test('the final spelling of the same words does not open a second page, and a page still loading is recognised',()=>{
  const url=q=>siteSearchURL('youtube',q);
  for(const [a,b] of [['lo fi music','lo-fi music'],['lofi music','Lo-Fi music'],["mr beasts show","Mr. Beast's show"]])assert.equal(sameUrl(url(a),url(b)),true,a);
  assert.equal(sameUrl(url('lo-fi music'),url('lo-fi musicals')),false);
  const record={kind:'search',site:'youtube',query:'lo fi music',url:url('lo fi music')},front=title=>({app:'msedge',handle:'1',title});
  assert.equal(ownTab(record,null,front('youtube.com/results?search_query=lo+fi+music and 3 more pages - Profile 1 - Edge'),new Set(['msedge'])),true);
  assert.equal(ownTab(record,null,front('youtube.com/@BeastAnimations and 1 more page'),new Set(['msedge'])),false);
});

test('your folders and Windows Settings pages open early, and are taken over rather than opened twice',async()=>{
  const {EarlyStart,plan}=require('../src/core/early-start.cjs');const {interpretRequest}=require('../src/core/request-routing.cjs');
  const env={interpret:text=>interpretRequest(text,{messages:[]}),paused:true};
  assert.equal(plan('open my downloads',env).kind,'folder');assert.equal(plan('open bluetooth settings',env).kind,'settings');assert.equal(plan('open display settings',env).kind,'settings');assert.equal(plan('turn bluetooth off',env),null);
  assert.equal(plan('how big is my downloads folder',env),null);
  const opened=[],early=new EarlyStart({...env,open:async step=>opened.push(step.kind)});
  early.begin();early.pause(true);early.hear({id:'a',text:'open my downloads'});early.serve('a');
  assert.equal((await early.claimUrl('https://example.com')).done,false);
  assert.equal((await early.claim('folder','documents')).done,false);
  assert.equal((await early.claim('folder','downloads')).done,true);assert.deepEqual(opened,['folder']);
});
