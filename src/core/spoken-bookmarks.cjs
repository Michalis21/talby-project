'use strict';
// Spoken bookmarks (authentic Talby, innovation 7): "Remember this" saves the window you were using
// (app, title, and for a browser page its address from the browser's own history on this PC);
// "Where was that pricing thing?" finds it again and brings it back. Saved only on this PC.
const BROWSERS=new Set(['chrome','msedge','firefox','brave','opera','vivaldi','arc']);
const APP_SUFFIX=/\s+[-–—|]\s+(?:Google Chrome|Microsoft Edge|Mozilla Firefox|Brave|Opera|Vivaldi|Notepad|Word|Excel|PowerPoint|Visual Studio Code|File Explorer|Paint|Adobe Acrobat(?: Reader)?(?: DC)?|Figma|Notion|Slack|Discord|Spotify)(?:\s*[-–—]\s*[^-–—]{1,40})?$/i;
const MAX=100;

function fold(s){return String(s||'').toLowerCase().replace(/[’‘]/g,"'").replace(/[?.!]+$/,'').replace(/\s+/g,' ').trim();}
function clip(s,n){s=String(s||'').replace(/\s+/g,' ').trim();return s.length>n?s.slice(0,n-1)+'…':s;}

function parseSpokenBookmark(text){
  const t=fold(text).replace(/^(?:hey |ok |okay )?talby[,!]?\s*/,'');
  if(!t||t.length>90)return null;
  let m;
  if((m=t.match(/^(?:remember|bookmark|keep|mark) (?:this|that|this one|this page|this window|this file|this tab|where i am|my place|my spot)(?: for later| for me)?(?: as (.{2,40}))?$/)||t.match(/^save (?:this|that|this page|this window|this tab|my place|my spot|where i am) for later(?: as (.{2,40}))?$/))&&!/^keep (?:this|that)$/.test(t)&&!(m[1]&&/\b(?:snippet|style|note|template|signature|draft)\b/.test(m[1])))
    return {type:'help',topic:'bookmark-save',...(m[1]?{name:m[1].replace(/^["“]|["”]$/g,'')}:{})};
  if(/^(?:forget|delete|clear|remove) (?:all )?(?:my )?(?:spoken bookmarks|saved places|saved things|things i saved)$/.test(t))return {type:'help',topic:'bookmark-clear'};
  if(/^(?:show|list) (?:me )?(?:my )?(?:spoken bookmarks|saved places|saved things|things i saved|what i saved)$|^what (?:did i|have i) (?:save|saved|bookmark|bookmarked|ask you to remember)(?: (?:today|this week|recently))?$/.test(t))
    return {type:'help',topic:'bookmark-list'};
  if((m=t.match(/^where (?:was|did i (?:put|save|leave)) (?:that|the|my) (.{2,48}?)(?: thing| page| one| file| window| doc| document| tab)?(?: i (?:saved|bookmarked|was looking at|had))?$/)||t.match(/^where (?:is|are) (?:that|the|my) (.{2,48}?)(?: thing| page| one| file| window| doc| document| tab)? (?:i|that i) (?:saved|bookmarked|marked)$/))&&!/^(?:thing|one)$/.test(m[1]))
    return {type:'help',topic:'bookmark-find',query:m[1]};
  if((m=t.match(/^(?:go back to|bring back|reopen|open) (?:that|the|my) (.{2,48}?) (?:i|that i) (?:saved|bookmarked|marked)$/))&&!/^(?:last|latest|most recent|newest) (?:file|document|doc)s?$/.test(m[1]))
    return {type:'help',topic:'bookmark-find',query:m[1],go:true};
  if((m=t.match(/^(?:find|show me) (?:the |my )?(?:bookmark|saved (?:page|window|place|thing)) (?:about|for|called|named|with) (.{2,48})$/)))
    return {type:'help',topic:'bookmark-find',query:m[1]};
  return null;
}

// The words that name the thing, without the app's name tacked on by Windows ("Pricing – Google Sheets - Google Chrome").
function coreTitle(title){let t=String(title||'');for(let i=0;i<2;i++)t=t.replace(APP_SUFFIX,'');return clip(t,140);}
function appLabel(app){const a=fold(app).replace(/\.exe$/,'');return {chrome:'Chrome',msedge:'Edge',firefox:'Firefox',winword:'Word',excel:'Excel',powerpnt:'PowerPoint',code:'VS Code',notepad:'Notepad',explorer:'File Explorer',acrord32:'Acrobat'}[a]||(a?a[0].toUpperCase()+a.slice(1):'an app');}

// Match a browser window to the page it shows: the most recent history entry with the same title.
function pageFor(title,pages){
  const want=fold(coreTitle(title));if(!want)return null;
  const hit=(pages||[]).filter(p=>p&&/^https?:\/\//.test(p.url)&&fold(p.title)===want).sort((a,b)=>(b.at||0)-(a.at||0))[0];
  return hit?hit.url:null;
}

function makeBookmark({window,name,url,now=Date.now()}){
  if(!window||!window.title)throw Object.assign(new Error('I couldn’t tell which window you were using. Click it, then say “Remember this” again.'),{notStarted:true});
  const title=coreTitle(window.title)||clip(window.title,140);
  return {title,app:appLabel(window.app),proc:fold(window.app).replace(/\.exe$/,'').slice(0,40),...(name?{name:clip(name,40)}:{}),...(url&&/^https?:\/\//.test(url)&&url.length<=600?{url}:{}),at:now};
}

function cleanBookmarks(list){
  return (Array.isArray(list)?list:[]).filter(b=>b&&typeof b.title==='string'&&b.title.length<=160&&typeof b.app==='string'&&b.app.length<=60&&Number.isFinite(b.at)&&(b.url==null||(typeof b.url==='string'&&/^https?:\/\//.test(b.url)&&b.url.length<=600))&&(b.name==null||(typeof b.name==='string'&&b.name.length<=40))).slice(-MAX);
}

function addBookmark(list,bookmark){
  const rest=cleanBookmarks(list).filter(b=>!(b.title===bookmark.title&&b.app===bookmark.app));
  return [...rest,bookmark].slice(-MAX);
}

const STOP=new Set(['the','a','an','my','that','this','thing','page','one','about','for','of','and','with','i','was','is']);
function words(s){return fold(s).split(/[^a-z0-9Ͱ-Ͽ]+/).filter(w=>w&&!STOP.has(w));}
function findBookmarks(list,query){
  const want=words(query);if(!want.length)return [];
  const stem=w=>w.replace(/(?:ing|es|s)$/,'');
  return cleanBookmarks(list).map(b=>{const have=words(`${b.name||''} ${b.title} ${b.app} ${b.url||''}`).map(stem);const score=want.filter(w=>have.some(h=>h===stem(w)||h.startsWith(stem(w))&&stem(w).length>=4)).length;return {b,score};})
    .filter(x=>x.score>0).sort((x,y)=>y.score-x.score||y.b.at-x.b.at).map(x=>x.b);
}

// The word to say to find it again: the first distinctive word of its own name.
const GENERIC=new Set(['window','file','page','untitled','new','tab','document','google','microsoft','home','talby','with','from','your']);
function cueWord(bookmark){const words=String(bookmark.name||bookmark.title||'').split(/[\s\-–—_|:.,]+/).filter(w=>w.length>=4&&/^[A-Za-z]/.test(w)&&!GENERIC.has(w.toLowerCase()));return (words[0]||bookmark.app||'saved').toLowerCase();}
function ago(ms,now=Date.now()){const m=Math.round((now-ms)/60000);if(m<1)return 'just now';if(m<60)return `${m} min ago`;const h=Math.round(m/60);if(h<24)return `${h} h ago`;const d=Math.round(h/24);return d===1?'yesterday':`${d} days ago`;}
function describe(b,now){return `“${b.name||b.title}” in ${b.app}, saved ${ago(b.at,now)}`;}

module.exports={cueWord,parseSpokenBookmark,coreTitle,appLabel,pageFor,makeBookmark,cleanBookmarks,addBookmark,findBookmarks,describe,BROWSERS,MAX};
