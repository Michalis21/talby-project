'use strict';
// Early start (CAT-A320): the harmless first step of a spoken request begins while the person is still talking.
// "Search YouTube and open MrBeast's show": YouTube opens at "search YouTube and", the rest follows when the sentence ends.
// Only opening a known website, a results page, a known app, one of your folders or a Windows Settings page may start early: each can be opened twice or replaced without
// losing anything. Sending, deleting, paying, typing, clicking, timers and settings always wait for the whole sentence.
// Signature: the head start is counted. The finished sentence takes over the page that is already open instead of opening a
// second one, corrects it in the same tab when the words changed, and says how many seconds early it began.
const {SITES,siteSearchURL,wayTo}=require('./site-search.cjs');
const {SETTINGS}=require('./system-controls.cjs');
const {luckyURL}=require('./search-open.cjs');const {rx}=require('./rx.cjs');

const HOMES=Object.freeze({youtube:'https://www.youtube.com/',google:'https://www.google.com/',wikipedia:'https://www.wikipedia.org/',amazon:'https://www.amazon.com/',reddit:'https://www.reddit.com/',github:'https://github.com/',ebay:'https://www.ebay.com/'});
const SITE='(youtube|you tube|google|wikipedia|amazon|reddit|github|ebay)';
const siteKey=s=>s.replace(/^you tube$/,'youtube');
const LEAD='^(?:(?:hey |ok(?:ay)? )?talby[, ]+)?(?:please )?(?:(?:can|could|would) you (?:please )?)?';
// A step is closed when the next command has clearly begun, so "in ten minutes" or "at five" can no longer follow it.
const NEXT='(?:,? (?:and then|then|and)) (?:open|play|search|show|set|turn|close|start|launch|pause|find|look|go|tell|read|click|type|write|make|take|remind|mute|put)(?= |$)';
const SEARCH_SITE=rx(LEAD+'(?:search|look on|look in|go on) (?:on |in )?'+SITE+' (?:for|and|then) ');
const SEARCH_DONE=rx(LEAD+'(?:search|look on|look in|go on) (?:on |in )?'+SITE+' for (.+?)'+NEXT,'d');
const OPEN_DONE=rx(LEAD+'(?:open|launch|start|go to|pull up|bring up) (?:the |my )?([a-z0-9+. ]{2,30}?)'+NEXT);
// Words that change what the sentence asks for. With any of these heard, nothing starts early.
const HOLD=/\b(?:don't|dont|do not|never|not|if|unless|when|whenever|after|before|until|later|tomorrow|tonight|remind|schedule|instead|no|wait|actually|sorry|never ?mind|cancel|stop|scratch|rehearse|what would|incognito|private)\b|["“”?]/;
const fold=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[’]/g,"'").replace(/\s+/g,' ').trim();

// The only actions that may begin before the sentence is finished.
function step(action,{websites={},apps=[]}={}){
  if(!action||action.browser||action.fromClipboard||action.fromScreen)return null;
  if(action.type==='website'&&typeof action.url==='string'&&Object.values(websites).includes(action.url))return {kind:'site',site:action.target,url:action.url,action:{type:'website',target:action.target,url:action.url}};
  if(action.type==='search'&&!action.lucky&&typeof action.query==='string'&&action.query.trim()&&(!action.site||SITES[action.site])){
    const site=action.site||'google';let url;try{url=siteSearchURL(site,action.query);}catch{return null;}
    return {kind:'search',site,query:action.query,url,action:{type:'search',query:action.query,...(action.site?{site:action.site}:{})}};
  }
  if(action.type==='known-folder'&&!action.size&&action.folder&&action.folder!=='screenshots')return {kind:'folder',folder:action.folder,action:{type:'known-folder',folder:action.folder}};
  if(action.type==='system'&&action.control==='settings'&&action.page)return {kind:'settings',page:action.page,action:{type:'system',control:'settings',page:action.page}};
  // "Open Wi-Fi settings" only shows the page; "turn Wi-Fi off" carries a state and waits.
  if(action.type==='system'&&SETTINGS[action.control]&&action.state===undefined)return {kind:'settings',page:action.control,action:{type:'system',control:action.control}};
  if(action.type==='app'&&apps.includes(action.target))return {kind:'app',app:action.target,action:{type:'app',target:action.target}};
  return null;
}
// heard: words two decodes agree on (they are never taken back). paused: the person stopped talking, and `heard` is everything
// said so far, so a complete request can start without waiting for the final, slower decode.
function plan(heard,{paused=false,interpret,websites={},apps=[]}={}){
  const original=String(heard||'').replace(/\s+/g,' ').trim(),s=fold(original).replace(/[.,!]+(?= |$)/g,'');
  if(!s||s.length>200||HOLD.test(s))return null;
  const read=text=>{try{return step(interpret(text),{websites,apps});}catch{return null;}};
  let m=SEARCH_DONE.exec(s);
  if(m&&m[2].trim())return step({type:'search',site:siteKey(m[1]),query:m[2].trim()},{websites,apps});
  if(paused){const done=read(original);if(done)return done;}
  m=SEARCH_SITE.exec(s+' ');
  if(m){const site=siteKey(m[1]);return {kind:'site',site,url:HOMES[site],action:{type:'website',target:site,url:HOMES[site]}};}
  m=OPEN_DONE.exec(s);
  if(m)return read('open '+m[1].trim());
  return null;
}
// A site may open one decode sooner: its name must be settled, the word after it only heard. A wrong next word changes nothing.
const tidy=text=>fold(text).replace(/[.,!]+(?= |$)/g,'');
const NAMED=rx(LEAD+'(?:search|look on|look in|go on) (?:on |in )?'+SITE+'(?= )'),OPENED=rx(LEAD+'(?:open|go to|pull up|bring up) (?:the |my )?([a-z0-9+. ]{2,30}?)(?='+NEXT+')');
function sooner(text,settled,env){
  const s=tidy(text),known=tidy(settled);if(!s||!known||!s.startsWith(known))return null;
  const st=plan(text,env);if(st?.kind!=='site')return null;
  const m=NAMED.exec(s)||OPENED.exec(s);return m&&known.length>=m[0].length&&(s.length===m[0].length||s[m[0].length]===' ')?st:null;
}
// The person paused and the site is already open: where does the whole sentence want to go? Same site only, and only a page to look at.
function destination(text,site,{interpret}){
  const original=String(text||'').replace(/\s+/g,' ').trim(),s=fold(original).replace(/[.,!]+(?= |$)/g,'');if(!s||s.length>200||HOLD.test(s))return null;
  try{const a=interpret(original);if(a?.type!=='search'||a.browser||a.fromClipboard||a.fromScreen||(a.site||'google')!==site||typeof a.query!=='string'||!a.query.trim()||/^(?:and|then) /i.test(a.query))return null;
    return {action:a,url:a.lucky?luckyURL(a.query,a.site):siteSearchURL(site,a.query)};}catch{return null;}
}
const label=st=>st.kind==='folder'?`your ${st.folder[0].toUpperCase()+st.folder.slice(1)} folder`:st.kind==='settings'?'Windows Settings':st.kind==='app'?st.name||st.app:st.site==='directions'?wayTo(st.query).replace(/^Opened /,''):st.kind==='search'?`${SITES[st.site]?.name||'Google'} results for “${st.query}”`:SITES[st.site]?.name||String(st.site).replace(/(^|\s)\p{Ll}/gu,c=>c.toUpperCase());
const TTL=30000,QUIET=200;
// Live words come without the final spelling: "mr beast" and "Mr. Beast", "lo fi" and "lo-fi" are the same results page.
const plainUrl=u=>{let v=String(u);try{v=decodeURIComponent(v);}catch{}return v.toLowerCase().replace(/['’]/g,'').replace(/[.,!?'’+\s-]+/g,'');};
const sameUrl=(a,b)=>plainUrl(a)===plainUrl(b);
// Is the window in front the page Talby just opened, and not one the person already had there? The title must have changed
// since before it opened, and must be that site's front page (or the results for those words).
function ownTab(record,before,front,browsers){
  if(!front||typeof front.title!=='string'||!browsers.has(String(front.app||'').toLowerCase().replace(/\.exe$/,'')))return false;
  if(before&&before.handle===front.handle&&before.title===front.title)return false;
  const title=fold(front.title).replace(/^\(\d+\)\s*/,''),name=fold(SITES[record.site]?.name||record.site);
  if(record.kind==='site')return title.startsWith(name);
  // While a page loads, the browser shows its address as the title.
  if(record.kind==='search'&&record.url&&plainUrl(front.title).startsWith(plainUrl(record.url).replace(/^https:\/\/(?:www)?/,'')))return true;
  if(record.site==='directions')return title.includes(name);
  if(record.kind==='search')return title.includes(name)&&title.replace(/[.,!?']/g,'').startsWith(fold(record.query).replace(/[.,!?']/g,'').slice(0,40));
  return false;
}
// Keys sent to a page that is still loading can be lost. After a tab was told to move, its title must change; if the same
// window still shows the old title when the time is up, the page opens in a new tab. If the person went elsewhere, nothing happens.
async function confirmMove({target,front,reopen,current=()=>true,limit=1200,every=100,now=Date.now,sleep=ms=>new Promise(done=>setTimeout(done,ms))}){
  const until=now()+limit;
  for(;;){
    await sleep(every);if(!current())return 'replaced';
    let seen=null;try{seen=await front();}catch{}
    if(seen&&seen.handle!==target.handle)return 'left';
    if(seen&&seen.title!==target.title)return 'moved';
    if(now()>=until){if(!seen)return 'unknown';await reopen();return 'reopened';}
  }
}
class EarlyStart{
  // open(step): begins the step. allowed(step): permissions and state, asked at the last moment. retarget(url,step): same tab, true when done.
  constructor({interpret,open,allowed=()=>true,retarget=async()=>false,websites={},apps=[],now=Date.now}){Object.assign(this,{interpret,open,allowed,retarget,websites,apps,now});this.record=null;this.id=null;this.paused=false;this.last=null;this.serving=null;}
  // A new capture: nothing from the previous sentence can be mistaken for this one.
  begin(){this.record=null;this.id=null;this.paused=false;this.serving=null;}
  // Only the request made of those same spoken words may take over what they started; typed or later requests never do.
  serve(id){this.serving=id||null;}
  // The pause is reported once it has lasted QUIET ms, so the last word was that much earlier.
  pause(on){this.paused=on===true;const r=this.record;if(r&&!r.ended)r.quietAt=this.paused?this.now()-QUIET:null;}
  // text: live words; stable: how many leading characters are settled. Returns the step it began, or null.
  hear({id,text,stable=0}){
    if(typeof text!=='string'||!id)return null;
    if(this.id!==id){this.record=null;this.id=id;}
    if(this.record&&!text.startsWith('…'))this.refine(text);
    if(this.record||text.startsWith('…'))return null;
    // Settled words only. A word cut in half by the count is not a word yet.
    let settled=text.slice(0,Math.max(0,stable));if(stable<text.length&&!/\s/.test(text[stable]||' '))settled=settled.replace(/\S*$/,'');
    let st=plan(settled,this)||sooner(text,settled,this)||(this.paused?plan(text,{...this,paused:true}):null);
    // Nothing is open yet and the sentence is already whole: go straight to where it leads, not to the front page first.
    if(this.paused&&st?.kind==='site'){const to=destination(text,st.site,this);if(to)st={kind:'search',site:st.site,query:to.action.query,url:to.url,action:to.action};}
    if(!st||!this.allowed(st))return null;
    const record={...st,id,at:this.now(),used:false,failed:false,quietAt:null};if(this.paused)record.quietAt=record.at;this.record=record;
    record.ready=Promise.resolve().then(()=>this.open(record)).then(()=>true,()=>{record.failed=true;return false;});
    // Milliseconds after it began: when the page was handed over, when the tab was found and moved, how it ended. No words.
    record.trace={};this.last={kind:record.kind,label:label(record),at:record.at,id,trace:record.trace};record.ready.then(()=>{record.trace.opened=this.now()-record.at;});
    return record;
  }
  // At the pause the open page already moves on to the results, so the finished sentence finds it there. Once per sentence.
  refine(text){
    const r=this.record;if(!this.paused||r.refining||r.failed||r.used||r.kind!=='site')return;
    const to=destination(text,r.site,this);if(!to||sameUrl(to.url,r.url)||!this.allowed({...r,action:to.action}))return;
    r.refining=r.ready.then(()=>!r.failed&&this.record===r&&this.retarget(to.url,r)).then(ok=>{if(ok===true){r.url=to.url;r.trace.pauseMoved=this.now()-r.at;if(!to.action.lucky){r.kind='search';r.query=to.action.query;}}return ok===true;},()=>false);
  }
  // Speech is over: from here on nothing starts early, and the head start is known.
  finish(){if(this.record&&!this.record.ended)this.record.ended=this.now();this.paused=false;}
  current(){const r=this.record;return r&&r.id===this.serving&&!r.failed&&this.now()-r.at<=TTL?r:null;}
  // How long before the last word it began. What started in the pause after it had no head start, and none is claimed.
  lead(r){return Math.max(0,(r.quietAt??r.ended??this.now())-r.at);}
  // The finished sentence is about to open url. Returns {done:true,how} when the early page serves it, or {done:false}.
  async claimUrl(url){
    const r=this.current();if(!r||!r.url)return {done:false};
    const seconds=this.lead(r);r.hurryAt=this.now();r.trace.claimed=r.hurryAt-r.at; // from here someone is waiting: the search for the tab gives up soon
    await r.ready;if(r.failed)return {done:false};
    if(r.refining&&!await r.refining)return {done:false};
    if(!r.used&&sameUrl(r.url,url)){r.used=true;return {done:true,how:'same',seconds,label:label(r)};}
    if(r.moved)return {done:false};
    r.moved=true;let ok=false;try{ok=await this.retarget(url,r)===true;}catch{ok=false;}
    if(ok){r.used=true;return {done:true,how:'moved',seconds,label:label(r)};}
    return {done:false};
  }
  claimApp(target){return this.claim('app',target);}
  // A thing opened on this PC (app, folder or Settings page) is taken over, never opened a second time.
  async claim(kind,name){
    const r=this.current();if(!r||r.kind!==kind||r[kind==='settings'?'page':kind]!==name||r.used)return {done:false};
    await r.ready;if(r.failed)return {done:false};
    r.used=true;return {done:true,how:'same',seconds:this.lead(r),label:label(r)};
  }
  // After the request: what was opened early and turned out not to be wanted. Said once, never hidden.
  leftover(id=this.serving){const kept=this.record;if(!kept||kept.id!==id)return '';this.serving=id;const r=this.current();this.record=null;this.serving=null;return r&&!r.used?`I had already opened ${label(r)} while you were speaking. You can close it.`:'';}
}
const headStart=c=>c?.done&&c.seconds>=300?` Started ${(c.seconds/1000).toFixed(1)} s early, while you were speaking.`:'';

// "Wait until I finish speaking" / "Start while I'm still talking": the person's own choice, by voice.
function parseEarlyCommand(text){
  const s=fold(text).replace(/^(?:hey )?talby[, ]+/,'').replace(/^please /,'').replace(/[.!]+$/,'').replace(/,? please$/,'');
  if(/^(?:always )?(?:wait (?:until|till|for me to) (?:i(?:'m| am|'ve| have)? )?(?:finish(?:ed)?|done|stop(?:ped)?)(?: (?:speaking|talking|my sentence|the sentence))?(?: before (?:you )?(?:act|acting|start|starting|doing (?:anything|something)))?|don't (?:act|start|open (?:things|anything)) (?:while|before) i(?:'m| am)? ?(?:still )?(?:speaking|talking|finish(?:ed)?|done)(?: speaking| talking)?|let me finish (?:speaking|talking|my sentences?|first))$/.test(s))return {type:'help',topic:'early-start',on:false};
  if(/^(?:(?:start|act|begin|open things) (?:while|as) i(?:'m| am)? ?(?:still )?(?:speak(?:ing)?|talk(?:ing)?)|(?:don't|no need to) wait (?:until|till|for me to) (?:i(?:'m| am)? )?(?:finish|done)(?: speaking| talking)?)$/.test(s))return {type:'help',topic:'early-start',on:true};
  return null;
}
module.exports={EarlyStart,plan,destination,step,label,headStart,parseEarlyCommand,ownTab,confirmMove,sameUrl,HOMES};
