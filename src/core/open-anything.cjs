'use strict';
// "Open Discord", "open github.com", "open my Downloads": opens anything the person names, not only
// Talby's built-in app list. Apps come from the person's own Start menu (shortcut files and
// Windows' Start list), web addresses only from the person's own typed or spoken words (never
// from an AI plan or a page), and folders only from the standard Windows user folders.
const fs=require('node:fs/promises'),path=require('node:path');

const fold=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu,' ').trim();
const SKIP=/^(?:uninstall|readme|help|license|release notes|website|documentation|manual|changelog)\b|\b(?:uninstall|uninstaller|setup|installer)\b/i;

// ---- Web addresses -------------------------------------------------------------------------
// File names look like addresses ("notes.md"); these endings are never treated as websites.
const FILE_ENDINGS=new Set(['txt','pdf','doc','docx','xls','xlsx','csv','tsv','png','jpg','jpeg','gif','webp','bmp','svg','exe','msi','zip','rar','7z','md','json','xml','ppt','pptx','mp3','mp4','wav','mov','avi','mkv','lnk','bat','cmd','ps1','js','py','html','htm','css','log','ini','cfg','dll','iso','odt','ods','rtf','heic','tif','tiff','ico','apk','cs','java','ts','sh']);
// Names reserved for testing and local networks (RFC 2606, 6761, 6762) never reach a browser from here.
const RESERVED=new Set(['test','example','invalid','localhost','local','internal','lan','home','corp','arpa','onion']);
const HOST=/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+([a-z]{2,24})$/;
// "github.com", "www.bbc.co.uk/news", "youtube dot com". Returns {host,url} or null.
function webAddress(raw){
  if(typeof raw!=='string'||raw.length>300)return null;
  let t=raw.trim().toLowerCase().replace(/[.!?,;]+$/,'').replace(/\s+dot\s+/g,'.').replace(/\s+(?:slash)\s+/g,'/');
  t=t.replace(/^https?:\/\//,'');
  if(/\s|@|\\|:/.test(t))return null; // no spaces, user names, ports or Windows paths
  const cut=t.search(/[/?#]/),host=(cut<0?t:t.slice(0,cut)).replace(/\.$/,''),rest=cut<0?'':t.slice(cut);
  const m=HOST.exec(host);if(!m||host.length>253)return null;
  if(FILE_ENDINGS.has(m[1])||RESERVED.has(m[1]))return null;
  if(/^xn--|\.xn--/.test(host))return null; // look-alike (punycode) names are refused rather than guessed
  if(rest&&!/^[/?#][\w\-./?=&%#~+]*$/.test(rest))return null;
  const url='https://'+host+(rest?(rest.startsWith('/')?rest:'/'+rest):'/');
  if(url.length>2048)return null;
  return {host,url};
}

// ---- Standard folders ----------------------------------------------------------------------
const KNOWN_FOLDERS=Object.freeze({downloads:'Downloads',documents:'Documents',desktop:'Desktop',pictures:'Pictures',music:'Music',videos:'Videos',screenshots:'Screenshots'});
const FOLDER_WORDS=Object.freeze({screenshots:'screenshots',screenshot:'screenshots',downloads:'downloads',download:'downloads',λήψεις:'downloads',ληψεις:'downloads',documents:'documents',document:'documents',έγγραφα:'documents',εγγραφα:'documents',
  desktop:'desktop','επιφάνεια εργασίας':'desktop','επιφανεια εργασιας':'desktop',pictures:'pictures',εικόνες:'pictures',εικονες:'pictures',music:'music',μουσική:'music',μουσικη:'music',videos:'videos',βίντεο:'videos',βιντεο:'videos'});
// "my Downloads", "the downloads folder", "τις Λήψεις". Music and Videos need "my" or "folder", so "open music" stays a request for a music app.
function knownFolder(name){
  const raw=String(name||'').toLowerCase().trim().replace(/[.!?]+$/,'');
  const owned=/^(?:my|μου)\s|\s(?:folder|φάκελο|φακελο)$|^(?:ο φάκελος|ο φακελος|τον φάκελο|τον φακελο)\s/.test(raw)||/\sμου$/.test(raw);
  const n=raw.replace(/^(?:the|my|το|τα|τις|την|τον φάκελο|τον φακελο)\s+/,'').replace(/\s+(?:folder|φάκελο|φακελο|μου)$/,'').trim();
  const key=Object.hasOwn(FOLDER_WORDS,n)?FOLDER_WORDS[n]:null;if(!key)return null;
  if((key==='music'||key==='videos'||key==='desktop')&&!owned)return null;
  return key;
}

// ---- Start menu apps -----------------------------------------------------------------------
// What people say versus what the Start menu calls it.
const ALIASES=Object.freeze({'vs code':'visual studio code',vscode:'visual studio code','visual studio code':'visual studio code',teams:'microsoft teams','ms teams':'microsoft teams',
  onenote:'onenote','one note':'onenote',outlook:'outlook','task manager':'task manager',cmd:'command prompt','command line':'command prompt',terminal:'terminal',
  photoshop:'adobe photoshop',acrobat:'adobe acrobat','acrobat reader':'adobe acrobat',premiere:'adobe premiere pro','after effects':'adobe after effects',illustrator:'adobe illustrator',
  obs:'obs studio','epic games':'epic games launcher',epic:'epic games launcher',battlenet:'battle.net','battle net':'battle.net',lol:'league of legends','snipping tool':'snipping tool',
  'sticky notes':'sticky notes',store:'microsoft store','microsoft store':'microsoft store',xbox:'xbox',whatsapp:'whatsapp',telegram:'telegram',signal:'signal',
  // Spoken forms: letters said one by one, an "ms" prefix, or the product added after the name.
  'v s code':'visual studio code','ms paint':'paint','ms word':'word','ms excel':'excel','ms powerpoint':'powerpoint','ms teams':'microsoft teams','spotify music':'spotify','file manager':'file explorer','windows explorer':'file explorer','my files':'file explorer','o b s':'obs studio'});
const GROUPS=Object.freeze({email:['outlook','mail','thunderbird'],mail:['outlook','mail','thunderbird']});
// When an app isn't installed, these have an official web version Talby can open instead.
const WEB_VERSIONS=Object.freeze({discord:'https://discord.com/app',slack:'https://app.slack.com/',whatsapp:'https://web.whatsapp.com/','microsoft teams':'https://teams.microsoft.com/',
  zoom:'https://app.zoom.us/wc',outlook:'https://outlook.live.com/',telegram:'https://web.telegram.org/',notion:'https://www.notion.so/',figma:'https://www.figma.com/',
  trello:'https://trello.com/',onenote:'https://www.onenote.com/',skype:'https://web.skype.com/',messenger:'https://www.messenger.com/',canva:'https://www.canva.com/'});
const NOT_APP_WORDS=/\b(?:me|you|it|its|a|an|to|for|and|what|how|why|when|who|tell|show|find|is|are|was|this|that|these|those|with|about|please|file|files|folder|link|page|tab|window|email|message|new|last|recent|some|any|up|then|if|not|from|in|on|at|by|via|using|into|over|proto|constructor|prototype|play|set|search|take|make|turn|go|close|stop|open|launch|start|sleep|bed|work|school|lunch|dinner|gym|class|home|bathroom|toilet|restart|reboot|shutdown|shut|computer|pc|laptop)\b|(?:^|\s)(?:από|απο|με|για|στο|στη|στην|στον|και|να|μου|παιξε|βαλε|ψαξε|κλεισε|ανοιξε|σταματα)(?:\s|$)/u;
// A name that could be an app: short, no sentence words. "Call of Duty" yes, "tell me a joke" no.
function plausibleAppName(name){
  const n=fold(name);if(!n||n.length>40)return false;
  const words=n.split(' ');if(words.length>5)return false;
  if(!/^[\p{L}\p{N} .+#&'-]+$/u.test(String(name).trim()))return false;
  if(NOT_APP_WORDS.test(n))return false;
  return /\p{L}/u.test(n);
}
function canonicalQuery(name){const n=fold(name).replace(/\s+(?:app|application|program)$/,'');return Object.hasOwn(ALIASES,n)?ALIASES[n]:n;}

// Ranks Start entries for a spoken name. Only a confident, unambiguous match is opened.
function rankApps(entries,name){
  const q=canonicalQuery(name);if(!q)return [];
  const words=q.split(' '),compact=q.replace(/ /g,'');
  const scored=[];
  for(const entry of entries){
    const f=fold(entry.name);if(!f)continue;let score=0;
    const fc=f.replace(/ /g,'');
    if(f===q||fc===compact)score=100;
    else if(f.startsWith(q+' ')||f.endsWith(' '+q))score=85;
    else if(f.split(' ').includes(q))score=75;
    else if(words.length>1&&words.every(w=>f.split(' ').includes(w)))score=70;
    else if(q.length>=4&&f.startsWith(q))score=60;
    else if(q.length>=4&&f.includes(q))score=45;
    else if(compact.length>=4&&fc.includes(compact))score=40;
    if(score)scored.push({entry,score,len:f.length});
  }
  scored.sort((a,b)=>b.score-a.score||a.len-b.len||a.entry.name.localeCompare(b.entry.name));
  return scored;
}
function chooseApp(entries,name){
  const ranked=rankApps(entries,name);
  if(!ranked.length)return {match:null,suggestions:[]};
  const top=ranked[0];
  const rivals=ranked.filter(r=>r.score===top.score&&fold(r.entry.name)!==fold(top.entry.name));
  // "Open Chrome" with "Google Chrome" and "Google Chrome Canary": the shorter, plainer name wins when it's a superset match.
  const clear=top.score>=70&&(rivals.length===0||top.score>=85&&rivals.every(r=>r.len>top.len));
  return {match:clear?top.entry:null,suggestions:ranked.slice(0,3).map(r=>r.entry.name)};
}

// Builds the list of Start entries: shortcut files (with their path) plus Windows' Start list
// (Store apps carry an AppID). Names are de-duplicated; a shortcut path wins over an AppID.
async function startEntries({dirs=[],startApps,signal}={}){
  const byName=new Map();
  const walk=async(dir,depth)=>{if(depth>4||byName.size>4000)return;let items;try{items=await fs.readdir(dir,{withFileTypes:true});}catch{return;}
    for(const e of items){signal?.throwIfAborted();const full=path.join(dir,e.name);
      if(e.isDirectory())await walk(full,depth+1);
      else if(/\.(?:lnk|appref-ms)$/i.test(e.name)){const name=e.name.replace(/\.(?:lnk|appref-ms)$/i,'').trim();const key=fold(name);if(name&&!SKIP.test(name)&&key&&!byName.has(key))byName.set(key,{name,shortcut:full});}}};
  for(const d of dirs)if(d)await walk(d,0);
  if(typeof startApps==='function'){let rows=[];try{rows=await startApps({signal});}catch{}
    for(const row of Array.isArray(rows)?rows:[]){const name=String(row?.name||'').trim().slice(0,120),appId=String(row?.appId||'').trim();const key=fold(name);
      if(!name||!key||SKIP.test(name)||!validAppId(appId))continue;
      const known=byName.get(key);if(known){if(!known.shortcut)known.appId=appId;continue;}byName.set(key,{name,appId});}}
  return [...byName.values()];
}
// Store and desktop AppIDs: "Microsoft.WindowsCalculator_8wekyb3d8bbwe!App", "{6D809377-...}\\notepad.exe", "Discord.Discord".
function validAppId(id){return typeof id==='string'&&id.length>0&&id.length<=300&&/^[\w.!{}\-\\ ]+$/.test(id)&&!/\.\.|^\\|\\\\/.test(id);}

// Keeps the Start list warm so "open X" doesn't wait for Windows each time.
class StartIndex{
  constructor({load,now=Date.now,maxAge=10*60*1000}){Object.assign(this,{load,now,maxAge});this.entries=null;this.at=0;this.pending=null;}
  async get({signal,fresh=false}={}){
    if(!fresh&&this.entries&&this.now()-this.at<this.maxAge)return this.entries;
    if(!this.pending)this.pending=Promise.resolve().then(()=>this.load({signal})).then(list=>{this.entries=Array.isArray(list)?list:[];this.at=this.now();return this.entries;}).finally(()=>{this.pending=null;});
    return this.pending;
  }
  warm(){return this.get().catch(()=>null);}
  age(){return this.entries?this.now()-this.at:Infinity;}
}

const sleep=(ms,signal)=>new Promise((resolve,reject)=>{const t=setTimeout(resolve,ms);signal?.addEventListener('abort',()=>{clearTimeout(t);reject(signal.reason||new Error('Cancelled.'));},{once:true});});
const exeName=file=>typeof file==='string'&&file?path.win32.basename(file).replace(/\.exe$/i,'').toLowerCase():'';
// A window belongs to the app when its process is the shortcut's program, or its title or process names the app.
const BROWSERS=new Set(['chrome','msedge','firefox','brave','opera','vivaldi','arc','iexplore']);
function windowMatches(w,{exe,name}){
  if(!w)return false;const app=fold(w.app).replace(/ exe$/,''),title=fold(w.title),n=fold(name);
  // Known program file: only its own process counts (a browser tab titled "Discord" is not Discord).
  if(exe)return app===fold(exe);
  if(BROWSERS.has(app))return false;
  const first=n.split(' ').filter(word=>word.length>=3&&!['microsoft','google','adobe','the'].includes(word))[0];
  return title===n||title.endsWith(' '+n)||!!first&&app.includes(first);
}

// deps: index (StartIndex), openShortcut(path)->Promise, openAppId(id)->Promise, readShortcut(path)->{target},
// listWindows()->Promise<[{app,title,pid,handle}]>, openUrl(url)->Promise, talbyPid.
async function runStartApp(action,deps,{signal}={}){
  const name=String(action.name||'').trim();
  let entries=await deps.index.get({signal});
  // "Open my email": the first mail app this PC has.
  const pick=list=>{if(!Object.hasOwn(GROUPS,fold(name)))return chooseApp(list,name);for(const option of GROUPS[fold(name)]){const found=chooseApp(list,option);if(found.match)return found;}return {match:null,suggestions:[]};};
  let {match,suggestions}=pick(entries);
  // A new install since the last scan: rescan once before saying it's missing.
  if(!match&&deps.index.age()>30000){entries=await deps.index.get({signal,fresh:true});({match,suggestions}=pick(entries));}
  if(!match){
    const wanted=canonicalQuery(name),web=Object.hasOwn(WEB_VERSIONS,wanted)?WEB_VERSIONS[wanted]:null;
    if(web&&typeof deps.openUrl==='function'&&!suggestions.length){
      await deps.openUrl(web);
      return {message:`${titleCase(name)} isn’t installed on this PC, so I opened ${titleCase(name)} on the web instead.`,kind:'app',evidence:{state:'handoff',method:'browser-url-handoff'},committed:true};
    }
    if(suggestions.length)return {message:`I found more than one app that could be “${name}”: ${suggestions.join(', ')}. Say the full name, for example “Open ${suggestions[0]}”.`,kind:'clarify',evidence:{state:'unchanged',method:'start-menu-scan'}};
    if(Object.hasOwn(GROUPS,fold(name)))return {message:'I couldn’t find an email app on this PC. Say “Open Gmail”, or the name of the app you use.',kind:'clarify',evidence:{state:'unchanged',method:'start-menu-scan'}};
    if(!entries.length)return {message:'Talby couldn’t read your Start menu, so it can’t find that app. Try again in a moment.',kind:'clarify',evidence:{state:'unchanged',method:'start-menu-scan'}};
    return {message:`I couldn’t find “${name}” in your Start menu. If it’s a website, say its address, for example “Open ${fold(name).replace(/ /g,'')}.com”.`,kind:'clarify',evidence:{state:'unchanged',method:'start-menu-scan'}};
  }
  let exe='';
  if(match.shortcut&&typeof deps.readShortcut==='function'){try{exe=exeName(deps.readShortcut(match.shortcut)?.target);}catch{}}
  const want={exe,name:match.name};
  const mine=w=>w&&w.pid!==deps.talbyPid&&w.handle;
  let before=[];
  if(typeof deps.listWindows==='function'){try{before=(await deps.listWindows({signal})).filter(mine);}catch{before=null;}}
  const existing=Array.isArray(before)&&before.find(w=>windowMatches(w,want));
  signal?.throwIfAborted();
  if(match.shortcut)await deps.openShortcut(match.shortcut);else await deps.openAppId(match.appId);
  if(before===null||typeof deps.listWindows!=='function')
    return {message:`Asked Windows to open ${match.name}.`,kind:'app',committed:true,evidence:{state:'handoff',method:'shell-launch'}};
  const seen=new Set(before.map(w=>w.handle));
  const deadline=Date.now()+(deps.verifyMs??8000);
  while(Date.now()<deadline){
    await sleep(deps.pollMs??250,signal);
    let windows=[];try{windows=(await deps.listWindows({signal})).filter(mine);}catch{break;}
    const fresh=windows.find(w=>!seen.has(w.handle)&&windowMatches(w,want));
    if(fresh)return {message:`Opened ${match.name}. Windows confirmed its window.`,kind:'app',committed:true,evidence:{state:'verified',method:'win32-window'}};
    if(existing&&windows.some(w=>w.handle===existing.handle))return {message:`${match.name} is already open. Windows confirmed its window.`,kind:'app',committed:false,evidence:{state:'verified',method:'win32-window'}};
  }
  return {message:`Asked Windows to open ${match.name}. Its window hasn’t appeared yet. Some apps start minimized or in the system tray.`,kind:'app',committed:true,evidence:{state:'handoff',method:'shell-launch'}};
}
function titleCase(s){return String(s).trim().replace(/\b\p{L}/gu,c=>c.toUpperCase());}

module.exports={ALIASES,GROUPS,webAddress,knownFolder,KNOWN_FOLDERS,plausibleAppName,canonicalQuery,rankApps,chooseApp,startEntries,validAppId,StartIndex,windowMatches,runStartApp,WEB_VERSIONS,FILE_ENDINGS};
