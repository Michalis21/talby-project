'use strict';
const {plainError}=require('./core/plain-errors.cjs');
const localTally=require('./core/local-tally.cjs'),wentOnline=require('./core/went-online.cjs'),problemNotes=require('./core/problem-notes.cjs');
const {clockTime}=require('./core/clock.cjs');
const {app,BrowserWindow,ipcMain,screen,globalShortcut,Tray,Menu,nativeImage,nativeTheme,shell,dialog,safeStorage,Notification,protocol,net,session,powerMonitor,powerSaveBlocker,clipboard,desktopCapturer}=require('electron');
// Electron 44+ clipboard calls are promises; every clipboard use goes through this async wrapper.
const {createClipboard}=require('./core/clipboard-io.cjs');const clip=createClipboard(clipboard,{ClipboardItem:require('electron').ClipboardItem,nativeImage});
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');const {spawn}=require('node:child_process');const {randomUUID}=require('node:crypto');const {createInterface}=require('node:readline');
const {parseIntent,parseOpenTarget,appNames,WEBSITES}=require('./core/intent.cjs');const {liveChip}=require('./core/intent-chip.cjs');const {TaskRuntime,pillBounds,dashboardSize,pillView}=require('./core/runtime.cjs');const {externalLink}=require('./core/external-link.cjs');const {Gateway,allowsOnDeviceFallback}=require('./core/gateway.cjs');const serviceConfig=require('./service-config.json');
const previewBillingKey=process.env.TALBY_PREVIEW_BILLING_KEY;
delete process.env.TALBY_PREVIEW_BILLING_KEY;
const {controlSpotify,findSpotify}=require('./core/spotify-media.cjs');
const {searchChrome}=require('./core/browser-source.cjs');const {runBrowserAction}=require('./core/browser-actions.cjs');
const {chromeSearchURL}=require('./core/browser-url.cjs');
const {runPlan}=require('./core/plans.cjs');const {VoiceService}=require('./core/voice.cjs');const {StandardSpeech,SpeechModels,voiceFailureMessage}=require('./core/standard-speech.cjs');const {analyzeTable,tableSummary,reportHTML,atomicDocument}=require('./core/files.cjs');const capabilities=require('./ui/commands.json');const {LocalAI}=require('./core/local-ai.cjs');const {OllamaAI}=require('./core/ollama.cjs');const {LocalSpeech}=require('./core/local-speech.cjs');const localManifest=require('./local-ai-manifest.json');const {remaining,controlTimer,updateTimerRecords}=require('./core/timers.cjs');
const {PersonalMemory,preferenceCommand}=require('./core/personal-memory.cjs');const {MemoryVault}=require('./core/memory-vault.cjs');
const {WorkflowHistory,canResume}=require('./core/workflow-history.cjs');const {sessionControl}=require('./core/session-controls.cjs');
const {VoiceInbox,validId:validUtteranceId}=require('./core/voice-inbox.cjs');
const {FollowupSession}=require('./core/followup-session.cjs');
const {atomicWrite,readProfile}=require('./core/atomic-store.cjs');
const {FolderAccess}=require('./core/folder-access.cjs');
const {makeBrief,reconcileTables}=require('./core/folder-workflows.cjs');
const {BrowserBridge}=require('./core/browser-bridge.cjs');
const {findChrome}=require('./core/chrome-workspace.cjs');
const {DesktopBridge}=require('./core/desktop-bridge.cjs');
const {checkOutcome}=require('./core/outcome-check.cjs');
const {SystemHost,runSystemAction,SETTINGS:SYSTEM_SETTINGS,PAGES:SETTINGS_PAGES}=require('./core/system-controls.cjs');
// The only Windows Settings addresses Talby may open.
const SETTINGS_URIS=new Set([...Object.values(SYSTEM_SETTINGS),...Object.values(SETTINGS_PAGES)].map(([uri])=>uri));
const {runWindowAction,processesFor,findUserWindow}=require('./core/window-control.cjs');
const {documentPrompt,documentPreview,documentCompare,analyzePrompt,briefPrompt}=require('./core/document-ask.cjs');
const {createImageCodec}=require('./core/image-codec.cjs');
const {EarlySpeech}=require('./core/early-speech.cjs');const {NaturalVoice,VOICES,voiceNamed}=require('./core/natural-voice.cjs');
const {runSpeech,briefSpeech,speakableText,languageOf,pickVoice,genderOf}=require('./core/speech-output.cjs');
const {buildBriefing,planPrompt}=require('./core/planning.cjs');
const {playerFollowup,rememberPlayer}=require('./core/player-followup.cjs');
const {SITES:SEARCH_SITES,siteSearchURL,wayTo}=require('./core/site-search.cjs');const {luckyURL}=require('./core/search-open.cjs');
const {ClipboardHistory,runClipHistory}=require('./core/clipboard-history.cjs');
const {ScreenMemory,runScreenMemory,blocked:screenBlocked}=require('./core/screen-memory.cjs');
const {RecentActions,runTeach,SessionTrail,isPickUp,cleanSession,resumeOffer}=require('./core/teach.cjs');const recentActions=new RecentActions(),sessionTrail=new SessionTrail();const sessionSnapshot=()=>({at:Date.now(),steps:sessionTrail.steps()});
const {SAFE:SCHEDULE_SAFE,runSchedule,dueSchedules,compareWatch,cleanSchedules}=require('./core/scheduled.cjs');
const {runAppSearch}=require('./core/installed-apps.cjs');
// Every Start entry, including Store (AppX) apps such as Notepad and Paint on Windows 11. Names only; nothing is launched.
// Confirms a Windows built-in app: a classic executable under %SystemRoot%, else its Store package (Get-AppxPackage, name only).
async function windowsBuiltIn(source,{signal}={}){if(process.platform!=='win32')return false;const root=process.env.SystemRoot||'C:\\Windows';
  for(const rel of source.exe||[]){try{const file=path.resolve(root,rel);if((await fs.promises.stat(file)).isFile())return true;}catch{}}
  if(!source.appx||!/^[A-Za-z0-9.]{3,80}$/.test(source.appx))return false;
  return new Promise(resolve=>{require('node:child_process').execFile('powershell.exe',['-NoProfile','-NonInteractive','-Command',`if(Get-AppxPackage -Name '${source.appx}'){'yes'}`],{windowsHide:true,timeout:6000,signal},(error,stdout)=>resolve(!error&&/yes/.test(String(stdout))));});}
// Start menu names with their AppID, so any app ("Open Discord") can be launched, not only Talby's built-in list.
function windowsStartAppIds({signal}={}){if(process.platform!=='win32')return Promise.resolve([]);return new Promise(resolve=>{require('node:child_process').execFile('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-Command','[Console]::OutputEncoding=[Text.Encoding]::UTF8;Get-StartApps | ForEach-Object { $_.Name + [char]9 + $_.AppID }'],{windowsHide:true,timeout:8000,maxBuffer:2*1024*1024,signal},(error,stdout)=>resolve(error?[]:String(stdout).split(/\r?\n/).map(l=>l.split('\t')).filter(p=>p.length===2&&p[0].trim()).map(([name,appId])=>({name:name.trim(),appId:appId.trim()})).slice(0,5000)));});}
const START_MENU_DIRS=()=>[process.env.APPDATA&&path.join(process.env.APPDATA,'Microsoft','Windows','Start Menu','Programs'),process.env.ProgramData&&path.join(process.env.ProgramData,'Microsoft','Windows','Start Menu','Programs')];
const {StartIndex,startEntries,runStartApp,KNOWN_FOLDERS}=require('./core/open-anything.cjs');
const startIndex=new StartIndex({load:({signal}={})=>startEntries({dirs:START_MENU_DIRS(),startApps:windowsStartAppIds,signal})});
const {deliverablePrompt,buildDeliverable,safeFileName,FORMATS:DELIVERABLE_FORMATS}=require('./core/deliverables.cjs');const {runWorkstreams}=require('./core/workstreams.cjs');
const {extractDocumentText}=require('./core/document-text.cjs');
const {readZip}=require('./core/zip.cjs');
const {runClipboardAction,unwrapAnswer,ensureBullets}=require('./core/clipboard-tools.cjs');
const {takeScreenshot}=require('./core/screenshots.cjs');const {runQuickNote,runNotes,FILE_NAME:QUICK_NOTES_FILE}=require('./core/quick-notes.cjs');const {runResearch}=require('./core/research.cjs');const {runNews}=require('./core/news.cjs');const {runDefine}=require('./core/definitions.cjs');const {runScreenText,warmOcr,readsScreen}=require('./core/screen-text.cjs');const screenTextCache=new Map();
const {FileOperations}=require('./core/file-operations.cjs');
let fileOperations=null;
const {runTask,runRecurring,dueReminders,cleanTasks,cleanReminders,cleanSnippets}=require('./core/productivity.cjs');
const {runWeather}=require('./core/weather.cjs');
const {runMedia}=require('./core/media-controls.cjs');
let lostFoundPick=null,lastPower=null;
const recentItemsDir=()=>process.platform==='win32'&&process.env.APPDATA?path.join(process.env.APPDATA,'Microsoft','Windows','Recent'):(process.env.TALBY_RECENT_DIR||'');
let lastTaskId=null;
const validPlace=p=>!!p&&typeof p.name==='string'&&p.name.length<=80&&typeof p.country==='string'&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180;
// Saves one profile field and reads the file back, so a reply never claims a change that didn't land.
function persistField(field,value){
  const before=db[field];db[field]=value;
  try{save();}catch(error){db[field]=before;throw Object.assign(error,{notStarted:true});}
  if(savedField(field)!==JSON.stringify(value))throw Object.assign(new Error('Talby saved the change but could not read it back. Check before trying again.'),{mayHaveRun:true});
}
// Last seen text of each watched page (hash plus up to 20,000 characters), kept only for watches that exist.
function cleanWatchState(state,schedules){const out={};if(!state||typeof state!=='object')return out;for(const x of schedules||[]){const v=state[x.id];if(x.kind==='folder'&&v&&Array.isArray(v.names)){out[x.id]={names:v.names.filter(n=>typeof n==='string'&&n.length<=260).slice(0,2000)};continue;}if(x.kind==='topic'){const t=require('./core/tolby-topics.cjs').cleanState(v);if(t)out[x.id]=t;continue;}if(x.kind!=='watch'||!v||typeof v!=='object')continue;const hash=typeof v.hash==='string'&&/^[0-9a-f]{64}$/.test(v.hash)?v.hash:'';const failures=Number.isInteger(v.failures)&&v.failures>0?Math.min(v.failures,1000):0;const price=v.price&&Number.isFinite(v.price.amount)&&['€','$','£'].includes(v.price.currency)&&typeof v.price.label==='string'?{amount:v.price.amount,currency:v.price.currency,label:v.price.label.slice(0,30)}:null;if(hash||failures)out[x.id]={hash,text:hash&&typeof v.text==='string'?v.text.slice(0,20000):'',checkedAt:Number.isFinite(v.checkedAt)?v.checkedAt:0,failures,...(price?{price}:{})};}return out;}
const WATCH_BYTES=3*1024*1024,SCHEDULE_LATE=3*3600000;
// A watched known folder (Tolby, V3): names only, compared with the last look; new files are reported once.
async function checkFolder(item){
  const {newFiles,FOLDER_NAME}=require('./core/scheduled.cjs');let dir;
  try{dir=item.folder==='screenshots'?path.join(app.getPath('pictures'),'Screenshots'):app.getPath(item.folder);}catch{return;}
  let names;try{names=(await fs.promises.readdir(dir)).slice(0,4000);}catch{return;}
  const previous=db.watchState[item.id]?.names,diff=newFiles(previous,names);
  db.watchState={...db.watchState,[item.id]:{names:diff.names}};try{save();}catch{}
  if(diff.first||!diff.added.length)return;
  const shown=diff.added.slice(0,3).map(n=>'“'+n.slice(0,80)+'”').join(', ')+(diff.added.length>3?` and ${diff.added.length-3} more`:'');
  addMessage('assistant',`${FOLDER_NAME[item.folder]} changed. New: ${shown}.`,'schedule');
  if(!smokeMode&&Notification.isSupported())new Notification({title:'Talby · New in '+FOLDER_NAME[item.folder],body:diff.added.slice(0,3).join(', ').slice(0,180),silent:true}).show();
}
// A followed topic (CAT-A309): one headline feed per check; speaks only when a new story clears the bar in tolby-topics.cjs.
let topicFeedFor=null; // the Windows self-test points this at a local feed
async function checkTopic(item){
  const t=require('./core/tolby-topics.cjs'),previous=db.watchState[item.id]||{};let result;
  const later=ms=>{db.schedules=db.schedules.map(x=>x.id===item.id?{...x,next:Date.now()+ms}:x);};
  try{
    const response=await net.fetch((topicFeedFor||t.feedFor)(item.topic),{signal:AbortSignal.timeout(15000),cache:'no-store'});
    if(!response.ok)throw new Error('The news service answered '+response.status+'.');
    const xml=(await response.text()).slice(0,t.LIMITS.bytes);if(!/<rss|<feed/i.test(xml.slice(0,2000)))throw new Error('The news service sent something else.');
    result=t.check({topic:item.topic,xml,state:previous});
  }catch(error){
    const failures=(previous.failures||0)+1;db.watchState={...db.watchState,[item.id]:{...previous,failures}};
    later(Math.min(6*3600000,failures*600000)); // try again in 10, 20, 30 … minutes instead of asking every tick
    try{save();}catch{}
    if(failures===3)addMessage('assistant',`Tolby could not check the news on ${item.topic} three times in a row (${plainError(error).replace(/\.$/,'')}). It will keep trying.`,'schedule');
    return;
  }
  if(!db.schedules.some(x=>x.id===item.id))return; // stopped while it was being checked
  const name=db.settings.tolbyName||'Tolby';
  if(result.stories.length&&!result.first){
    // Same manners as every other nudge: it waits for your focus session, meeting, full-screen app or quiet time. Nothing is marked as told, so it comes right after.
    const policy=require('./core/nudge-policy.cjs');refreshQuiet();
    const verdict=policy.allow({id:'event:news:'+item.id,stats:null,shown:null,context:{fullscreen:quietCache.fullscreen,inMeeting:quietCache.inMeeting,quietUntil:db.settings.tolbyQuietUntil||0,focusUntil:focusUntil()}});
    if(!verdict.ok){noteHeld('event:news:'+item.id,`News on ${item.topic}: ${result.stories[0].title}`,verdict.reason);later(600000);try{save();}catch{}return;}
  }
  db.watchState={...db.watchState,[item.id]:result.state};try{save();}catch{}
  if(result.first||result.stories.length){
    addMessage('assistant',t.message(item.topic,result),'schedule');
    if(result.stories.length)shoreAdd('noticed',`News on ${item.topic}: ${result.stories[0].title}`,result.stories[0].sources>1?`You follow this topic, and ${result.stories[0].outlets} outlets carry the story.`:'You follow this topic. One source so far.');
    // At night the story waits in the chat without a notification.
    const hour=new Date().getHours();
    if(!result.first&&!smokeMode&&hour>=7&&hour<22&&Notification.isSupported()){const n=new Notification({title:`${name} · News on ${item.topic}`,body:result.stories[0].title.slice(0,180),silent:true});n.on('click',()=>showMain());n.show();}
    broadcast();
  }else if(previous.day!==result.state.day)shoreAdd('checked',`Checked the news on ${item.topic}: nothing new that is worth telling you.`,'You follow this topic.');
}
// Fetches one watched page (only that address, 20-second limit, 3 MB cap) and compares its text.
async function checkWatch(item){
  const previous=db.watchState[item.id]||{};let outcome;
  try{
    const response=await net.fetch(item.url,{signal:AbortSignal.timeout(20000),redirect:'follow',cache:'no-store'});
    if(!response.ok)throw new Error('The page answered '+response.status+'.');
    const type=response.headers.get('content-type')||'';if(type&&!/text\/|html|xml|json/i.test(type))throw new Error('That address is not a web page.');
    const declared=Number(response.headers.get('content-length'));if(declared>WATCH_BYTES)throw new Error('The page is too large to watch.');
    const body=Buffer.from(await response.arrayBuffer());if(body.length>WATCH_BYTES)throw new Error('The page is too large to watch.');
    outcome=compareWatch(previous.hash?previous:null,body.toString('utf8'));
  }catch(error){
    const failures=(previous.failures||0)+1;db.watchState={...db.watchState,[item.id]:{...previous,failures,checkedAt:Date.now()}};try{save();}catch{}
    if(failures===3)addMessage('assistant',`Talby could not check ${item.url} three times in a row (${plainError(error).replace(/\.$/,'')}). It will keep trying.`,'schedule');
    return;
  }
  // Phrase watch (Tolby): tells you when the page newly mentions your words, and quotes the sentence it found.
  if(item.when?.op==='mentions'){const sched=require('./core/scheduled.cjs'),host=new URL(item.url).hostname,r=sched.checkMention(item.when,outcome.text,previous?.hash?previous:null);
    db.watchState={...db.watchState,[item.id]:{hash:outcome.hash,text:outcome.text.slice(0,20000),checkedAt:Date.now(),failures:0}};try{save();}catch{}
    if(r.first)addMessage('assistant',r.found?`${host} already mentions “${item.when.text}”: “${r.quote}”. Talby will keep watching for it to come back after it goes.`:`Watching ${host}: it doesn’t mention “${item.when.text}” yet. Talby will tell you the moment it does.`,'schedule');
    else if(r.notify){addMessage('assistant',`${host} now mentions “${item.when.text}”: “${r.quote}”\n${item.url}`,'schedule');
      if(!smokeMode&&Notification.isSupported())new Notification({title:'Talby · '+host+' mentions '+item.when.text,body:r.quote.slice(0,180),silent:false}).show();}
    return;}
  // Price watch (Tolby, V3): only the crossing of the price you named is worth a message.
  const priced=item.when?require('./core/scheduled.cjs').checkPrice(item.when,outcome.text,previous):null;
  db.watchState={...db.watchState,[item.id]:{hash:outcome.hash,text:outcome.text.slice(0,20000),checkedAt:Date.now(),failures:0,...(priced?.price?{price:priced.price}:previous.price?{price:previous.price}:{})}};try{save();}catch{}
  if(priced){const host=new URL(item.url).hostname,goal=`${item.when.op} ${priced.price?.currency||''}${item.when.value}`;
    if(priced.first)addMessage('assistant',priced.price?`Watching ${host}: the first price on the page is ${priced.price.label}. Talby will tell you when it is ${goal}.`:`Talby couldn’t find a price on ${host}. It will keep checking, and tell you if one appears ${goal}.`,'schedule');
    if(priced.notify){const message=`${host} changed. New: the price is ${priced.price.label}, ${item.when.op} ${priced.price.currency}${item.when.value}.\n${item.url}`;addMessage('assistant',message,'schedule');
      if(!smokeMode&&Notification.isSupported())new Notification({title:'Talby · '+host+' price '+priced.price.label,body:`It’s now ${item.when.op} ${priced.price.currency}${item.when.value}.`,silent:false}).show();}
    return;}
  if(!outcome.changed)return;
  const host=new URL(item.url).hostname,message=`${host} changed. New: ${outcome.summary}\n${item.url}`;
  addMessage('assistant',message,'schedule');
  if(!smokeMode&&Notification.isSupported())new Notification({title:'Talby · '+host+' changed',body:outcome.summary.slice(0,180),silent:false}).show();
}
const talbyIdle=()=>!commandPending&&!runtime.controller&&!voicePreview&&!voiceInbox.size&&voicePhase==='wake'&&!['listening','waiting'].includes(runtime.state)&&!currentChat()?.pendingClarification;
let scheduleRunning=false;
// Runs due scheduled requests (only while Talby is idle, so it never interrupts you) and page watches.
// A request more than 3 hours late (Talby was closed) is skipped to its next time instead of running late.
async function scheduleTick(now=new Date()){
  if(scheduleRunning||!db.schedules.length)return;
  const {due,schedules}=dueSchedules(db.schedules,now);if(!due.length)return;
  const idle=talbyIdle(),take=due.filter(x=>x.kind==='topic'||x.kind==='watch'||x.kind==='folder'||idle||now.getTime()-x.next>SCHEDULE_LATE);if(!take.length)return;
  const ids=new Set(take.map(x=>x.id));db.schedules=db.schedules.map(x=>ids.has(x.id)?schedules.find(y=>y.id===x.id)||x:x);try{save();}catch{}
  scheduleRunning=true;
  try{
    for(const item of take){if(item.kind==='topic'){await checkTopic(item);continue;}
      shoreAdd(item.kind==='watch'||item.kind==='folder'?'checked':'ran',(item.kind==='watch'?'Checked a page you asked me to watch: ':item.kind==='folder'?'Checked a folder you asked me to watch: ':'Ran your scheduled request: ')+String(item.text||item.url||item.folder||'').slice(0,90),'You set this up.');
      if(item.kind==='watch'){await checkWatch(item);continue;}
      if(item.kind==='folder'){await checkFolder(item);continue;}
      const tolbyAgent=require('./core/tolby-agent.cjs');
      if(tolbyAgent.isRoutine(item.text)){
        // A brief that was due while Talby was closed still arrives once the same day, marked late.
        const late=now.getTime()-item.next;if(late>SCHEDULE_LATE&&!tolbyAgent.catchUp(item,now))continue;
        try{const text=await runTolbyRoutine(tolbyAgent.routineKind(item.text),{late});addMessage('assistant',text,'answer');
          if(!smokeMode&&Notification.isSupported())new Notification({title:'Talby · '+item.text,body:text.split('\n').slice(1,3).join(' ').slice(0,180)||'Nothing needs you yet.',silent:false}).show();
          if(talbyIdle()){showPill();schedulePillDismiss(8000);}}
        catch(error){addMessage('assistant',`Tolby couldn’t put the ${tolbyAgent.routineKind(item.text)==='wrap'?'evening wrap':'brief'} together: ${error.message}`,'error');}
        continue;
      }
      if(now.getTime()-item.next>SCHEDULE_LATE||!talbyIdle())continue;
      try{const result=await command(item.text,{source:'schedule'});
        if(!smokeMode&&Notification.isSupported())new Notification({title:'Talby · Scheduled: '+item.text.slice(0,60),body:String(result?.message||'Done.').slice(0,180),silent:false}).show();
        if(talbyIdle()){showPill();schedulePillDismiss(8000);}}
      catch(error){if(error.message!=='Task cancelled.')addMessage('assistant',`The scheduled request “${item.text}” did not run: ${error.message}`,'error');}
    }
  }finally{scheduleRunning=false;broadcast();}
}
// The previous copied text after a clipboard change, for "undo". Memory only, never saved.
const clipboardState={undo:undefined};
// Opt-in clipboard history: memory only, this session only, checked once a second while on.
const clipHistory=new ClipboardHistory({read:()=>clip.readText(),formats:()=>clip.formats()});let clipHistoryTimer=null;
function syncClipHistoryTimer(){if(clipHistory.on&&!clipHistoryTimer){clipHistoryTimer=setInterval(()=>{clipHistory.poll().then(changed=>{if(changed)broadcast();},()=>{});},1000);clipHistoryTimer.unref?.();}else if(!clipHistory.on&&clipHistoryTimer){clearInterval(clipHistoryTimer);clipHistoryTimer=null;}}
const screenMemory=new ScreenMemory();let screenMemoryTimer=null,screenMemoryBusy=false;
// Screen memory: about once a minute (every 3 on battery) while the person is active, read the words of the front window, keep them in RAM only, delete the picture.
async function screenMemoryTick(){
  if(!screenMemory.on||screenMemoryBusy||screenLocked||suspended||!desktopBridge||privateActive())return;
  if(!smokeMode&&powerMonitor.getSystemIdleTime()>120)return;
  if(!smokeMode&&powerMonitor.isOnBatteryPower?.()&&Date.now()-(screenMemory.lastTick||0)<180000)return;
  screenMemoryBusy=true;screenMemory.lastTick=Date.now();let shot;
  try{
    const window=await desktopBridge.foregroundWindow({});
    if(!window||window.pid===process.pid||screenBlocked({app:window.app,title:window.title})){if(window&&window.pid!==process.pid)screenMemory.skipped++;return;}
    shot=await captureWindowFile(window);
    const {windowsOcr}=require('./core/screen-text.cjs'),{results:[one]=[]}=await windowsOcr([shot.file],{});
    if(one?.ok){const text=one.text||(one.lines||[]).map(l=>l.text||(l.words||[]).map(w=>w.text).join(' ')).join('\n');if(screenMemory.add({app:window.app,title:window.title,text})==='kept')broadcast();}
  }catch{/* a missed capture is simply skipped */}
  finally{try{await shot?.cleanup();}catch{}screenMemoryBusy=false;}
}
function syncScreenMemoryTimer(){if(screenMemory.on&&!screenMemoryTimer){screenMemoryTimer=setInterval(screenMemoryTick,smokeMode?2000:60000);screenMemoryTimer.unref?.();setTimeout(screenMemoryTick,smokeMode?200:3000).unref?.();}else if(!screenMemory.on&&screenMemoryTimer){clearInterval(screenMemoryTimer);screenMemoryTimer=null;}}
const {stopwatchStep,humanDuration}=require('./core/everyday-commands.cjs');let stopwatchState=null;
const {toGreek}=require('./core/reply-language.cjs');const {fromGreeklish}=require('./core/greeklish.cjs');const {secureFile}=require('./core/secure-file.cjs');let accountStore=null;
const {DictationSession,cleanDictation,normalizeDictionary,describeResult,dictationStyle,expandSnippet,terminalTypingError}=require('./core/dictation.cjs');const {runSiteFind,runBookmarkSearch,readBookmarks}=require('./core/site-finder.cjs');const {runHistorySearch,readHistory}=require('./core/browser-history.cjs');const {runTabTools}=require('./core/tab-tools.cjs');const {parseCorrection,planCorrection,describeCorrection,findSwap,MAX_AGE_MS:CORRECTION_AGE_MS}=require('./core/dictation-corrections.cjs');const {feedOwner:calendarFeedOwner,invitationsAnswer:calendarInvitationsAnswer,movedAnswer:calendarMovedAnswer,freeAnswer:calendarFreeAnswer,conflictsAnswer:calendarConflictsAnswer,feedUrl:calendarFeedUrl,feedLabel:calendarFeedLabel,parseICS,calendarAnswer,fetchFeed:fetchCalendarFeed,CONNECT_HELP:CALENDAR_HELP,addEventLinks,describeNewEvent,eventsBetween:calendarEventsBetween}=require('./core/ics-calendar.cjs');let keepAwake=null,calendarCache=null,calendarFile=null;
const mailStore=()=>mailFile||=secureFile({file:path.join(app.getPath('userData'),'mail-glance.enc'),safeStorage,unavailable:'Secure storage is unavailable on this computer, so nothing was saved.'});let mailFile=null;
const calendarStore=()=>calendarFile||=secureFile({file:path.join(app.getPath('userData'),'calendar-link.enc'),safeStorage,unavailable:'Secure storage is unavailable on this computer, so the calendar link was not saved.'});
// What Tolby reads: only data Talby already holds, gathered on this PC. A slow calendar feed or
// an unreadable folder is skipped, never waited on.
let tolbyOffer=null,tolbyCache=null,tolbyScanning=false;
// At “suggest” or “act with your OK”, Tolby refreshes in the background every 15 minutes while
// Talby runs, so the opening line can mention one thing it noticed. Observe and off never scan unasked.
// When Tolby may speak up (src/core/nudge-policy.cjs): a daily budget, silence in full-screen apps and meetings, and a kind you keep marking not useful stops on its own.
const {EventWatcher}=require('./core/tolby-events.cjs');const eventWatcher=new EventWatcher();const habitTold=new Set();let eventTimer=null,eventBusy=false,quickTimer=null,quickLooks=0;
// Local events (a finished download, a meeting about to start) are noticed within seconds, only when Tolby is set to suggest or act.
async function pollTolbyEvents(){
  const level=require('./core/tolby.cjs').normalizeLevel(db.settings.tolby);if((level!=='suggest'&&level!=='execute')||eventBusy)return;eventBusy=true;
  try{
    const dir=app.getPath('downloads'),names=(await fs.promises.readdir(dir)).slice(0,300),files=[];
    for(const name of names){try{const st=await fs.promises.stat(path.join(dir,name));if(st.isFile())files.push({name,size:st.size,mtime:st.mtimeMs});}catch{}}
    const found=[...eventWatcher.scanDownloads(files),...eventWatcher.scanMeetings(tolbyCache?.events||[])];
    try{found.push(...eventWatcher.scanOnline(net.isOnline()));}catch{}
    // A focus session that ran out: say once what Tolby held back meanwhile (the window promised this while it was running).
    try{const fu=focusUntil();if(fu){pollTolbyEvents.focusEnd=fu;}else if(pollTolbyEvents.focusEnd){const end=pollTolbyEvents.focusEnd;pollTolbyEvents.focusEnd=0;
      const policy=require('./core/nudge-policy.cjs'),items=heldBack.day===policy.dayKey(Date.now())?[...heldBack.items.values()]:[];
      if(Date.now()>=end-5000&&items.length){addMessage('assistant',`Your focus session is over. ${policy.describeHeld(items,db.settings.tolbyName||'Tolby')}`,'answer');}}}catch{}
    // Habits (counts of which app you open at which hour): offered once a day at the usual hour, never if you already opened it today.
    try{const hb=require('./core/habits.cjs');if(!db.settings.tolbyHabitsOff)for(const d of hb.due(db.settings.tolbyHabits,Date.now(),habitTold)){habitTold.add(d.app+':'+hb.dayKey(new Date()));const nm=appNames[d.app]||d.app;found.push(eventWatcher.offer('habit:'+d.app,`You usually open ${nm} around ${String(d.hour).padStart(2,'0')}:00.`,'Open '+nm,`You opened ${nm} at about this hour on ${d.days} of the last 14 matching days. I only count which app and which hour.`));}}catch{}
    // Battery is read at most every 3 minutes (one cheap helper call), so the 10 s tick stays light.
    if(systemHost?.available&&Date.now()-(pollTolbyEvents.batteryAt||0)>180000){pollTolbyEvents.batteryAt=Date.now();try{found.push(...eventWatcher.scanBattery((await systemHost.call({action:'status'},{timeout:3000}))?.battery));}catch{}}
    if(Date.now()-(pollTolbyEvents.diskAt||0)>600000){pollTolbyEvents.diskAt=Date.now();try{found.push(...eventWatcher.scanDisk(await require('./core/system-controls.cjs').readDiskSpace()));}catch{}}
    if(found.length){momentsCache=null;broadcast();}
  }catch{}finally{eventBusy=false;
    // A new file was just seen: look again in 1.5 s instead of waiting for the next 10 s tick, so the nudge lands about 1.5 s after it stops growing (at most 20 quick looks).
    if(eventWatcher.pending.size&&quickLooks<20&&!quickTimer){quickLooks++;quickTimer=setTimeout(()=>{quickTimer=null;pollTolbyEvents();},1500);quickTimer.unref?.();}else if(!eventWatcher.pending.size)quickLooks=0;}
}
// A change in Downloads wakes the check at once (debounced to 600 ms) instead of waiting for the next 10 s tick: a finished download is noticed in about a second. The tick stays as the safety net.
let downloadsWatch=null,watchDebounce=null;
function watchDownloads(on){
  if(!on){try{downloadsWatch?.close();}catch{}downloadsWatch=null;return;}
  if(downloadsWatch||smokeMode)return;
  try{downloadsWatch=fs.watch(app.getPath('downloads'),{persistent:false},()=>{if(watchDebounce)return;watchDebounce=setTimeout(()=>{watchDebounce=null;pollTolbyEvents();},600);watchDebounce.unref?.();});downloadsWatch.on('error',()=>{try{downloadsWatch.close();}catch{}downloadsWatch=null;});}catch{downloadsWatch=null;}
}
function syncEventTimer(){const level=require('./core/tolby.cjs').normalizeLevel(db.settings.tolby);const want=level==='suggest'||level==='execute';if(want&&!eventTimer){eventTimer=setInterval(pollTolbyEvents,smokeMode?2000:10000);eventTimer.unref?.();}else if(!want&&eventTimer){clearInterval(eventTimer);eventTimer=null;}watchDownloads(want);}
// Arrival: the first wake or unlock of a morning offers the brief once (see tolby-arrival.cjs). A scheduled brief routine already covers you, so then it stays quiet.
function tolbyArrival(){
  try{const arr=require('./core/tolby-arrival.cjs'),agent=require('./core/tolby-agent.cjs'),level=require('./core/tolby.cjs').normalizeLevel(db.settings.tolby),now=new Date();
    const covered=(db.schedules||[]).some(i=>agent.isRoutine(i.text)&&agent.routineKind(i.text)==='brief');
    if(!arr.shouldOffer({now,level,lastDay:db.settings.tolbyArriveDay||'',off:db.settings.tolbyArriveOff===true,briefToday:covered}))return;
    const name=db.settings.tolbyName||'Tolby',o=arr.offerFor(name,now);persistField('settings',{...db.settings,tolbyArriveDay:arr.dayKey(now)});
    eventWatcher.offer('arrive:'+arr.dayKey(now),o.text,o.say,o.why);momentsCache=null;broadcast();}catch{}
}
let recentDismissals=[],heldBack={day:'',items:new Map()},nudgeShown=null,lastOffer=null,quietCache={at:0,fullscreen:false,inMeeting:false},quietBusy=false;
const MEETING_APPS=/(?:teams|zoom|webex|skype|meet|slack huddle|discord)/i;
function refreshQuiet(){
  if(quietBusy||Date.now()-quietCache.at<15000||!desktopBridge)return;quietBusy=true;
  Promise.resolve(desktopBridge.foregroundWindow({})).then(w=>{
    let fullscreen=false;try{const b=w?.bounds,d=b&&screen.getDisplayNearestPoint({x:(b.x|0)+((b.width|0)>>1),y:(b.y|0)+((b.height|0)>>1)}).bounds;fullscreen=!!(b&&d&&w.pid!==process.pid&&b.width>=d.width&&b.height>=d.height&&b.x<=d.x&&b.y<=d.y);}catch{}
    quietCache={at:Date.now(),fullscreen,inMeeting:!!(w&&w.pid!==process.pid&&MEETING_APPS.test(String(w.app||'')))||quietCache.meetingEvent===true,meetingEvent:quietCache.meetingEvent};
  }).catch(()=>{quietCache={...quietCache,at:Date.now()};}).finally(()=>{quietBusy=false;});
}
// A running “Focus session” timer: Tolby holds its nudges until it ends (nothing else is read about the timer).
function focusUntil(){const now=Date.now();let end=0;for(const t of db.timers||[]){if(!t||t.fired||!/^Focus session/i.test(String(t.label||'')))continue;const due=Number(t.due);if(due>now&&due>end)end=due;}return end;}
function noteHeld(id,text,reason){const day=require('./core/nudge-policy.cjs').dayKey(Date.now());if(heldBack.day!==day){heldBack.day=day;heldBack.items.clear();}if(!heldBack.items.has(id)&&heldBack.items.size<20)heldBack.items.set(id,{text:String(text).slice(0,160),reason});}
function tolbyView(){const t=require('./core/tolby.cjs'),policy=require('./core/nudge-policy.cjs'),name=db.settings.tolbyName||'Tolby',tone=t.TONES.includes(db.settings.tolbyTone)?db.settings.tolbyTone:t.toneFor(name);
  let offer=null;try{refreshQuiet();const f=tolbyNoticed().find(x=>String(x.id).startsWith('routine:'))||eventWatcher.current();
    if(f){const verdict=policy.allow({id:f.id,stats:db.settings.nudgeStats,shown:nudgeShown,rules:db.settings.tolbyMuted||[],context:{fullscreen:quietCache.fullscreen,inMeeting:quietCache.inMeeting,quietUntil:db.settings.tolbyQuietUntil||0,focusUntil:focusUntil()}});
      if(!verdict.ok)noteHeld(f.id,f.text,verdict.reason);
      if(verdict.ok){if(!(nudgeShown?.day===policy.dayKey(Date.now())&&nudgeShown.ids.includes(f.id))){nudgeShown=policy.remember(nudgeShown,f.id);shoreAdd('noticed',f.text,f.why);}lastOffer=f;offer={text:f.text,say:f.say||null};}}}catch{}
  return {name,tone,level:t.normalizeLevel(db.settings.tolby),offer,quietUntil:(db.settings.tolbyQuietUntil||0)>Date.now()?db.settings.tolbyQuietUntil:0,focusUntil:focusUntil()};}
function tolbyNoticed(){const level=require('./core/tolby.cjs').normalizeLevel(db.settings.tolby);if(level!=='suggest'&&level!=='execute')return [];
  if((!tolbyCache||Date.now()-tolbyCache.at>15*60000)&&!tolbyScanning){tolbyScanning=true;tolbySignals(AbortSignal.timeout(10000),{wait:8000}).then(s=>{quietCache.meetingEvent=(s.events||[]).some(e=>!e.allDay&&e.start<=Date.now()&&(e.end||e.start+3600000)>Date.now());const dismissed=new Set(db.settings.tolbyDismissed||[]);tolbyCache={at:Date.now(),events:s.events||[],findings:tolbyFindings(s).filter(f=>!dismissed.has(f.id))};momentsCache=null;}).catch(()=>{tolbyCache={at:Date.now(),findings:[]};}).finally(()=>{tolbyScanning=false;});}
  const muted=db.settings.tolbyMuted||[];return (tolbyCache?.findings||[]).filter(f=>!muted.includes(require('./core/nudge-policy.cjs').kindOf(f.id)));}
const shoreLog=require('./core/shore-log.cjs');
function shoreAdd(kind,text,why){try{const next=shoreLog.add(db.settings.shoreLog,{kind,text,why});persistField('settings',{...db.settings,shoreLog:next});}catch{}}
const cloudSync=require('./core/tolby-cloud-sync.cjs');let cloudPushed='',cloudTimer=null,cloudBusy=false;
// Tolby while my PC is off (Premium, opt-in): push the page and price watches, bring back what the cloud found.
async function syncTolbyCloud({force=false}={}){
  if(cloudBusy||!gateway)return {ok:false};cloudBusy=true;
  try{
    const jobs=cloudSync.buildJobs(db.schedules),fp=cloudSync.fingerprint(jobs);
    if(force||fp!==cloudPushed){await gateway.authorized('/v1/tolby/jobs',{jobs});cloudPushed=fp;}
    const inbox=await gateway.authorized('/v1/tolby/inbox'),got=cloudSync.intake(inbox.items);
    for(const line of got.lines){shoreAdd('checked',line.text,line.why);if(!smokeMode&&Notification.isSupported())new Notification({title:'Talby · '+(db.settings.tolbyName||'Tolby')+' found something',body:line.text.slice(0,180),silent:true}).show();}
    if(got.ids.length)await gateway.authorized('/v1/tolby/inbox/ack',{ids:got.ids});
    if(got.lines.length)broadcast();
    return {ok:true,jobs:jobs.length,found:got.lines.length};
  }finally{cloudBusy=false;}
}
function syncCloudTimer(){if(db.settings.tolbyCloud&&!cloudTimer){cloudTimer=setInterval(()=>{syncTolbyCloud().catch(()=>{});},600000);cloudTimer.unref?.();setTimeout(()=>syncTolbyCloud().catch(()=>{}),15000).unref?.();}else if(!db.settings.tolbyCloud&&cloudTimer){clearInterval(cloudTimer);cloudTimer=null;}}
function cleanRoutineRuns(value){const out={};if(!value||typeof value!=='object'||Array.isArray(value))return out;for(const [name,list] of Object.entries(value).slice(0,20)){if(typeof name==='string'&&name.length>=3&&name.length<=60&&Array.isArray(list))out[name]=list.filter(Number.isFinite).slice(-20);}return out;}
function noteRoutineRun(name){try{const runs=cleanRoutineRuns(db.settings.routineRuns);runs[name]=[...(runs[name]||[]),Date.now()].slice(-20);persistField('settings',{...db.settings,routineRuns:runs});shoreAdd('ran','You started “'+name+'”.','You said its name.');tolbyCache=null;momentsCache=null;}catch{}}
// The calendar link, unread email and weather, each loaded on its own and kept for a short while (src/core/ready-sources.cjs).
const {ReadySources,lateNote,needsOf}=require('./core/ready-sources.cjs');
// A calendar that has not changed since the last look is not read again. Its events go away with it when you disconnect.
function keepCalendar(url,text){const had=calendarCache;calendarCache={url,text,at:Date.now(),events:had?.url===url&&had.text===text?had.events:null};}
function readCalendar(text){if(calendarCache?.text!==text)return parseICS(text);return calendarCache.events||=parseICS(text,calendarFeedOwner(calendarCache.url));}
const sources=new ReadySources({
  calendar:{fresh:120000,stale:1800000,limit:6000,async load(signal){const url=await calendarStore().read().catch(()=>null);if(!url)return {connected:false,events:null};
    const text=calendarCache?.url===url&&Date.now()-calendarCache.at<120000?calendarCache.text:await fetchCalendarFeed(url,{fetch:(u,o)=>net.fetch(u,o),signal});if(signal.aborted)throw signal.reason;keepCalendar(url,text);return {connected:true,events:readCalendar(text)};}},
  mail:{fresh:300000,stale:900000,limit:6000,async load(){const saved=JSON.parse(await mailStore().read().catch(()=>null)||'null');return saved?.address?require('./core/imap-mail.cjs').unread({address:saved.address,password:saved.password,limit:3,timeoutMs:5000}):null;}},
  // Kept per saved city and per day, so yesterday's forecast is never read out as today's.
  weather:{fresh:1800000,stale:10800000,limit:6000,key:()=>JSON.stringify(db.weatherPlace||null)+new Date().toDateString(),async load(signal){if(!db.weatherPlace||!net.isOnline())return null;return String((await runWeather({type:'weather',op:'forecast',day:'today',question:'general'},{fetch:(url,options)=>net.fetch(url,options),home:db.weatherPlace,saveHome:()=>{},signal})).message||'');}},
  // On this PC, but not always quick: Downloads can sit on a sleeping network drive. Kept only for a moment, so a file you just removed is not named again.
  disk:{fresh:10000,stale:10000,limit:6000,once:true,load:()=>require('./core/system-controls.cjs').readDiskSpace().catch(()=>null)},
  downloads:{fresh:10000,stale:10000,limit:6000,once:true,load:oldInstallers}
});
// Names, sizes and dates of the installers in Downloads, never their contents.
async function oldInstallers(){
  try{const dir=app.getPath('downloads'),names=(await fs.promises.readdir(dir)).slice(0,400).filter(name=>/\.(?:exe|msi|msix|msixbundle|appx|iso|dmg)$/i.test(name));
    return (await Promise.all(names.map(async name=>{try{const st=await fs.promises.stat(path.join(dir,name));return st.isFile()?{name,size:st.size,mtimeMs:st.mtimeMs}:null;}catch{return null;}}))).filter(Boolean);}catch{return null;}
}
// The words so far (spoken or typed), or the button under the pointer, already say what the answer will need: start loading it now. The words are not kept.
function warmFor(text){
  try{if(typeof text!=='string'||text.length<6||text.length>200)return [];
    const asked=interpretRequest(text,{messages:[]});if(readsScreen(asked))warmOcr();
    const need=needsOf(asked,{off:require('./core/tolby.cjs').normalizeLevel(db.settings.tolby)==='off'});if(need.length)sources.warm(need);return need;}catch{return [];}
}
// Where typed words will go, for the line under the box. Read only: nothing runs and the words are not kept.
function foreseeLine(text){
  try{if(typeof text!=='string'||text.trim().length<3||text.length>200)return {};
    const intent=interpretRequest(text,{messages:currentChat()?.messages||[]}),mode=normalizeMode(db.settings.routeMode);
    const looked=intent.type==='ai'&&mode==='auto'&&localEngine()?.installed()!==true&&freeCloud?.usable()!==true&&require('./core/look-it-up.cjs').topicOf(intent.text);
    const line=looked?{place:'cloud',text:'Looks it up on Wikipedia · no AI',exact:true}:require('./core/foresee.cjs').foresee(intent,mode);
    // Follow-ups (“and Sydney?”) are read against this conversation, as they will be when sent.
    // Half a word says nothing about where it will go; a finished sum already has its answer.
    return line.place==='answer'||line.exact||(text.length>=6&&/\s/.test(text.trim()))?{line}:{};}catch{return {};}
}
// need: only what this question uses. wait: how long the question can spare; late sources are named in the answer.
async function tolbySignals(signal,{need=['calendar','mail','weather','disk','downloads'],wait=1500}={}){
  const now=new Date(),outside=need.filter(n=>sources.defs[n]);
  const got=await sources.read(outside,{wait,signal}),disk=got.disk?.value||null,downloads=got.downloads?.value||null;
  const cal=got.calendar?.value,weather=got.weather?.value;let events=[];try{if(cal?.connected)events=calendarEventsBetween(cal.events,now.getTime()-3600000,now.getTime()+48*3600000);}catch{}
  const late=outside.filter(n=>got[n].state==='late'||got[n].state==='failed');
  return {weather:weather?weather.split('\n')[0]:null,now,tasks:db.tasks,reminders:db.reminders,events,disk,downloads,calendarConnected:cal?.connected===true,mail:got.mail?.value||null,routineRuns:db.settings.routineRuns,late};
}
// Tolby as a scheduled agent (core/tolby-agent.cjs): follow-ups from your own words, and the
// morning brief / evening wrap, run on demand or from a routine in the schedule list.
function tolbyUserMessages(){const out=[];for(const chat of db.chats.slice(0,30))for(const m of chat.messages||[])if(m.role==='user')out.push(m);return out;}
function tolbyFindings(signals){const tolby=require('./core/tolby.cjs'),agent=require('./core/tolby-agent.cjs');
  return [...tolby.scan(signals),...agent.findPromises(tolbyUserMessages(),{now:signals.now,tasks:db.tasks,reminders:db.reminders})].sort((a,b)=>(a.rank||9)-(b.rank||9));}
async function runTolbyRoutine(kind,{late=0,wait=8000,signal=AbortSignal.timeout(10000)}={}){
  const tolby=require('./core/tolby.cjs'),agent=require('./core/tolby-agent.cjs'),level=tolby.normalizeLevel(db.settings.tolby);
  const signals=await tolbySignals(signal,{wait}),dismissed=new Set(db.settings.tolbyDismissed||[]);
  const findings=level==='off'?[]:tolbyFindings(signals).filter(f=>!dismissed.has(f.id));
  const promises=findings.filter(f=>/^promise:/.test(f.id)),others=findings.filter(f=>!/^promise:/.test(f.id));
  const allMessages=db.chats.slice(0,30).flatMap(c=>c.messages||[]);
  const since=Number(db.settings.tolbyLastBrief)||Date.now()-DAY_MS;
  const text=agent.composeBrief({kind,weather:signals.weather,skip:db.settings.tolbyBriefSkip||[],now:signals.now,tasks:db.tasks,reminders:db.reminders,timers:db.timers,events:signals.events,calendarConnected:signals.calendarConnected,findings:others,promises,changes:agent.watchChanges(allMessages,{since,now:Date.now()}),news:require('./core/tolby-topics.cjs').headlines(db.schedules,db.watchState,{since}),late,mail:signals.mail,missing:lateNote(signals.late.filter(n=>!(db.settings.tolbyBriefSkip||[]).includes(n==='mail'?'email':n)))});
  persistField('settings',{...db.settings,tolbyLastBrief:Date.now()});
  // At “act with your OK”, follow-ups and meeting reminders can be added with “Tolby, do them”.
  if(level==='execute'){const r=tolby.report(findings,{level,dismissed:[...dismissed]});tolbyOffer={at:Date.now(),level,steps:r.steps,shown:r.shown};}
  return text;
}
const DAY_MS=86400000;
const {UndoJournal,snapshot:undoSnapshot,changedFields:undoChanged,labelFrom:undoLabel,MAX_AGE_MS:MAX_UNDO_AGE}=require('./core/undo-journal.cjs');const undoJournal=new UndoJournal();
const {contextTerms}=require('./core/dictation-context.cjs');
const controlGuide=require('./core/control-guide.cjs');
// What each app keeps inside what, learned from presses that worked (CAT-A519). Names only, on this PC.
const appMap=require('./core/app-map.cjs'),pressTrail=appMap.trail();
const blockedWindow=w=>Boolean(w)&&require('./core/screen-memory.cjs').blocked({app:w.app,title:w.title||''});
const fullMap=()=>db.settings.shareMoves===false?appMap.clean(db.settings.appMap):[...appMap.clean(db.settings.appMap),...require('./core/share-client.cjs').places(db.settings.sharedRecipes)];
const keepMap=list=>{if(privateActive()||JSON.stringify(list)===JSON.stringify(appMap.clean(db.settings.appMap)))return;
  const had=new Set(appMap.clean(db.settings.appMap).map(e=>JSON.stringify(e))),fresh=list.filter(e=>!had.has(JSON.stringify(e)));
  persistField('settings',{...db.settings,appMap:list});shareLearnedPlaces(fresh);};
const {limitSentences}=require('./core/document-ask.cjs');
const {MeetingSession,parseMeetingCommand,notesIntent,transcriptText,CONSENT:MEETING_CONSENT,minutes:meetingMinutes}=require('./core/meeting-notes.cjs');
// Meeting notes stay off in released builds until the owner has approved the consent wording
// (docs/release/OWNER_GUARDIAN_ACTIONS.md). TALBY_MEETING_NOTES=1 turns them on for testing.
const MEETING_NOTES_RELEASED=process.env.TALBY_MEETING_NOTES==='1';const meeting=new MeetingSession();let meetingConsentAsked=0;
const {learnFromCorrection,learnFromEdits,addEntry:addDictionaryEntry,removeEntry:removeDictionaryEntry}=require('./core/dictionary-learning.cjs');const {reviewRequest,writeIntent,plainWriting,rewriteRequest,describeRewrite,styleRequest,styleIntent,styleLine,normalizeStyle,MAX_SELECTION,MIN_STYLE_WORDS}=require('./core/write-mode.cjs');const {watchHold,shortcutKey}=require('./core/hold-to-talk.cjs');
const desktopEvidence=require('./core/desktop-evidence.cjs');
const {AgentPlans,compactCatalog,proposalSchema,parseProposal}=require('./core/agent-plan.cjs');const {explicitAction,writingRequest}=require('./core/command-request.cjs');const agentPlans=new AgentPlans();
const {sourceDigest}=require('./core/build-identity.cjs');
const {actionContract,validateAction,describeActions,extensionCatalog,policyTools,actionReview}=require('./core/action-registry.cjs');
const {ExtensionPolicy}=require('./core/extension-policy.cjs');
const {prepareTarget,checkBrowserTarget}=require('./core/action-target.cjs');
const {appendMessage,interactionView,setQuestion,restoreQuestion,resolveSplit,resolveNamedPosition}=require('./core/interaction.cjs');
const {WindowsApps}=require('./core/windows-apps.cjs');
const portableInstance=require('./core/portable-instance.cjs');
const {Updater}=require('./core/updater.cjs');const selfCheck=require('./core/self-check.cjs');const feedback=require('./core/feedback.cjs');
let updater=null;
function releaseConfig(){try{return JSON.parse(fs.readFileSync(path.join(__dirname,'release-config.json'),'utf8'));}catch{return {};}}
// The installed build has electron-builder's uninstaller next to Talby.exe; the portable exe and dev runs do not.
function installKind(){if(!app.isPackaged)return 'development';if(process.env.PORTABLE_EXECUTABLE_FILE)return 'portable';return fs.existsSync(path.join(path.dirname(process.execPath),'Uninstall Talby.exe'))?'installed':'unpacked';}
function profileView(){
  if(!app.isPackaged||smokeMode)return null;
  const standard=profileLocation.standardDir(app.getPath('appData')),current=app.getPath('userData');
  return {canSwitch:installKind()==='installed',current,standard,usingStandard:path.resolve(current).toLowerCase()===path.resolve(standard).toLowerCase(),
    problem:profilePointer.exists&&!profilePointer.ok?{target:profilePointer.target||null,reason:profilePointer.reason}:null,
    offer:!profileOfferShown&&profileLocation.shouldOffer({appData:app.getPath('appData'),current,installed:installKind()==='installed',pointer:profilePointer,currentHadData:profileHadData})};
}
let runSelfCheck=null;
function feedbackDiagnostics(){let check=null;try{check=runSelfCheck?.()||null;}catch{}return {...diagnosticBundle(),install:installKind(),os:`${process.platform} ${require('node:os').release()}`,...(check?{check:{summary:check.summary,items:check.items.map(({id,status,title})=>({id,status,title}))}}:{})};}
function feedbackReport(value){const os=require('node:os');let username='';try{username=os.userInfo().username;}catch{}return feedback.buildReport({message:typeof value?.message==='string'?value.message:'',diagnostics:feedbackDiagnostics(),includeDetails:value?.includeDetails!==false,home:os.homedir(),username});}
const {executeAction,failureReason}=require('./core/action-executor.cjs');
const {interpretRequest,routeMetadata,answerRoute,isHardRequest,localTextModel}=require('./core/request-routing.cjs');const {FreeCloud}=require('./core/free-cloud.cjs');const {LatencyLog}=require('./core/latency.cjs');const {eligibility:freeEligibility,useFreeCloud}=require('./core/free-eligibility.cjs');
const {ActionDiagnostics}=require('./core/action-diagnostics.cjs');
const {openUsageRecorder,lazyUsageRecorder,beginUsage}=require('./core/ai-usage.cjs');
const {normalizeMode,normalizeManualRoute,cloudHistory,planRoute}=require('./core/intelligence-modes.cjs');
let aiLedger=null,lastRouting=null;
const ROOT=path.resolve(__dirname,'..'),UI=path.join(__dirname,'ui');
const smokeMode=process.argv.includes('--smoke-test')&&!!process.env.TALBY_SMOKE_PROFILE,reelMode=smokeMode&&process.env.TALBY_SMOKE_PROOF_REEL==='1';let bridgeReady=false;
const usageSessionId=randomUUID();
const smokeVoiceResets=[];
// P4 Crash report you control: crashes are noted on this PC only (crash-log.cjs) and offered once on the next start.
let crashLogStore=null;const crashLog=()=>crashLogStore||=new (require('./core/crash-log.cjs').CrashLog)(path.join(app.getPath('userData'),'crash-log.json'));
function noteCrash(item){try{const os=require('node:os');let username='';try{username=os.userInfo().username;}catch{}crashLog().record(item,{version:app.getVersion(),home:os.homedir(),username});}catch{}}
process.on('uncaughtException',error=>{console.error('Talby startup:',error.message);noteCrash({where:'main',kind:'uncaught',error});});
app.on('render-process-gone',(_event,_contents,details)=>{if(details&&details.reason!=='clean-exit')noteCrash({where:'window',kind:details.reason,detail:`The window stopped (${details.reason}, exit code ${details.exitCode}).`});});
app.on('child-process-gone',(_event,details)=>{if(details&&['crashed','oom','launch-failed','integrity-failure'].includes(details.reason))noteCrash({where:'helper',kind:details.reason,detail:`${details.type||'helper'} process stopped (${details.reason}, exit code ${details.exitCode}).`});});
if(smokeMode)app.setPath('userData',process.env.TALBY_SMOKE_PROFILE);else if(!app.isPackaged)app.setPath('userData',path.join(ROOT,'.talby-data'));
// Packaged Talby opens the data folder the person chose (profile-location.cjs), or the standard one.
const profileLocation=require('./core/profile-location.cjs');let profilePointer={exists:false},profileHadData=false,profileOfferShown=false;
// The same id as the shortcuts the installer makes, so a pinned Talby and the running one are a single taskbar button.
if(process.platform==='win32'&&app.isPackaged)app.setAppUserModelId('com.talby.desktop');
if(app.isPackaged&&!smokeMode){
  try{profilePointer=profileLocation.readPointer(app.getPath('appData'));if(profilePointer.ok)app.setPath('userData',profilePointer.path);}catch(error){profilePointer={exists:true,ok:false,reason:error.message};}
  profileHadData=profileLocation.inspect(app.getPath('userData')).ok;
}
protocol.registerSchemesAsPrivileged([{scheme:'talby',privileges:{standard:true,secure:true,supportFetchAPI:true}}]);
const reports=new Map();let selectedFile=null,smokeIO=null;
let workflowHistory=null,pausableWorkflow=null,windowsApps=null,actionDiagnostics=null,standardSpeech=null;
// The smoke test keeps its notes inside the isolated profile.
// Research reports go to Documents\Talby reports as new files: "Euro.md", then "Euro (2).md",
// never overwriting. The file is read back before Talby says it is saved.
async function saveResearchFile(name,markdown){
  const dir=smokeMode?path.join(app.getPath('userData'),'smoke-reports'):path.join(app.getPath('documents'),'Talby reports');
  await fs.promises.mkdir(dir,{recursive:true});
  const ext=path.extname(name),stem=name.slice(0,name.length-ext.length);
  for(let i=1;i<=50;i++){
    const file=path.join(dir,i===1?name:`${stem} (${i})${ext}`);
    try{await fs.promises.writeFile(file,markdown,{encoding:'utf8',flag:'wx'});}catch(error){if(error.code==='EEXIST')continue;throw error;}
    if(await fs.promises.readFile(file,'utf8')!==markdown)throw Object.assign(new Error('Talby saved the report but could not read it back. Check Documents › Talby reports.'),{mayHaveRun:true});
    return {name:path.basename(file),path:file};
  }
  throw new Error('There are already 50 reports with that name in Documents › Talby reports.');
}
function notesFile(){if(smokeMode)return path.join(app.getPath('userData'),'smoke-notes',QUICK_NOTES_FILE);return path.join(app.getPath('documents'),QUICK_NOTES_FILE);}
function smokeSelection(kind){
  if(!smokeMode||!smokeIO?.[kind])return null;
  const file=path.resolve(smokeIO[kind]),root=path.resolve(app.getPath('userData'));
  if(!file.startsWith(root+path.sep))throw new Error('Smoke selections must stay in the isolated test profile.');
  delete smokeIO[kind];return kind==='save'?{canceled:false,filePath:file}:{canceled:false,filePaths:[file]};
}
const secondTry=new (require('./core/rescue.cjs').Rescue)();
let runningSource=null;const runtime=new TaskRuntime(),voiceInbox=new VoiceInbox(),followupSession=new FollowupSession();let voiceSessionToken=null,voiceCaptureAutomatic=false,voiceLive=null;let main,pill,tray,voice,closing=false,hideTimer;let voicePhase='wake',voiceEpoch=0,voicePreview=null,voiceNotice='',commandPending=false,commandAdmission=null,voiceDraining=false,voiceDrainScheduled=false,observedVoiceScope;let mic={state:'off',message:'Microphone is off',level:0};
let inputTest=null,screenLocked=false,suspended=false;
const {normalizePresentation,themeSource}=require('./core/presentation.cjs');
const defaults={...normalizePresentation(),writingStyle:null,language:'en',interfaceLanguage:'en',speechLanguages:['en'],followUpEnabled:true,followUpSeconds:3,clarificationSeconds:30,voiceEnabled:false,wakeSensitivity:'balanced',microphone:'',enhancedSpeech:false,reduceMotion:false,island:false,routeMode:'auto',manualRoute:null,localEngine:'auto',ollamaModel:null,wakeWordEnabled:false,dictationEnabled:true,dictationDictionary:[],speechRate:1,speechVoice:'',readAloud:false,spokenAcks:true,preferredPlayer:null,tolby:'observe',tolbyDismissed:[]};let db={settings:{...defaults},chats:[],active:null,timers:[],files:[],tasks:[],reminders:[],snippets:[],schedules:[],watchState:{},weatherPlace:null};const latencyLog=new LatencyLog(),memoryWrites=new Set();
const latencyKind=type=>['ai','plan','clarify','blocked','calculation','system','folder'].includes(type)?type:/^timer|^stopwatch/.test(type)?'timer':['app','spotify-media'].includes(type)?'app':['website','search'].includes(type)?'browser':'local';
let gateway,localAI,ollama,freeCloud,localSpeech,speechRestartPending=false,speechTuning=null,personalMemory,memoryWarning='';
let pillCompact=true,pillRestTimer,pillLayout={mode:'idle',width:92,height:44},pillDismissed=true,activeTaskId=null,followUpMessageId=null;
let folderAccess,accessWarning='',extensionPolicy,extensionPolicyWarning='';
let browserBridge,desktopBridge,shutdownPending=false,shutdownComplete=false;
let voiceHealthTimer=null,broadcastScheduled=false;
function voiceDiagnostics(){return {schema:1,version:app.getVersion(),platform:process.platform,architecture:process.arch,voice:voice?.diagnostics()||null,hearing:speechTuning?.report()||null,onDeviceAI:{state:localAI?.state||'not-installed'},privacy:'Local technical state only. No audio, words, conversations, names, device names, paths, accounts or credentials. No remote transmission.'};}
function diagnosticBundle(){return {...voiceDiagnostics(),actions:actionDiagnostics?.snapshot()||null};}
function scheduleVoiceHealth(){if(voiceHealthTimer||closing)return;voiceHealthTimer=setTimeout(()=>{voiceHealthTimer=null;try{const file=path.join(app.getPath('userData'),'voice-health.json');fs.writeFileSync(file+'.tmp',JSON.stringify(voiceDiagnostics(),null,2),{mode:0o600});fs.renameSync(file+'.tmp',file);}catch{}},5000);voiceHealthTimer.unref();}
const dataPath=()=>path.join(app.getPath('userData'),'talby.json');
// Same text and same checks as before, without rebuilding or parsing the messages that did not change (core/profile-json.cjs).
const profileJson=new (require('./core/profile-json.cjs').ProfileJson)();
function save(){atomicWrite(dataPath(),profileJson.bytes(db));profileJson.saved();savedVersion++;}
// One field as it really is on disk: undefined when it is not there, null when the file is not what was saved.
function savedField(field){try{return profileJson.onDisk(field,fs.readFileSync(dataPath()));}catch{return null;}}
let savedVersion=0,momentsCache=null,trayTip='',trayWarm=false,trayIconBase=null,trayIconWarm=null;
// The tray turtle warms (amber) in the 10 minutes before a reminder; built once from the same icon.
function updateTray(m,shortcut){try{if(tray&&!tray.isDestroyed?.()){const state={moments:m,shortcut};const soon=state.moments?.soon;const tip=['Talby',soon?'Next: '+soon.line:state.moments?.opening||'',state.shortcut&&!/unavailable/i.test(state.shortcut)?state.shortcut+' to talk':''].filter(Boolean).join(' · ').slice(0,127);if(tip!==trayTip){tray.setToolTip(tip);trayTip=tip;}if(!!soon!==trayWarm){trayWarm=!!soon;tray.setImage(trayWarm?warmTrayIcon():trayIconBase);}}}catch{}}
function warmTrayIcon(){if(!trayIconWarm&&trayIconBase){const size=trayIconBase.getSize();trayIconWarm=nativeImage.createFromBitmap(require('./core/tray-tint.cjs').warmBitmap(trayIconBase.toBitmap()),{width:size.width,height:size.height});}return trayIconWarm||trayIconBase;}
// What Talby can truthfully say about this person right now (src/core/personal-context.cjs), recomputed
// at most once a minute or after a change, so the snapshot stays cheap with many conversations.
function moments(){const now=Date.now(),key=Math.floor(now/60000)+'|'+savedVersion+'|'+db.timers.length;if(momentsCache?.key===key)return momentsCache.value;const memo=personalMemory?.peek(memoryScope()),value=require('./core/personal-context.cjs').personalContext({now,tasks:db.tasks,reminders:db.reminders,timers:db.timers,chats:db.chats,forgotten:db.settings.forgottenNotices||[],name:memo?.onboarding?.name||'',shortcut:shortcutBinding?shortcutBinding.replace('CommandOrControl','Ctrl').split('+').join(' + '):'',native:true,apps:(startIndex.entries||[]).map(e=>e.name),tolby:tolbyNoticed()});momentsCache={key,value};return value;}
const saveTimers=next=>updateTimerRecords(db,next,{save,read:()=>JSON.parse(savedField('timers'))});
function currentChat(){return db.chats.find(c=>c.id===db.active);}
function newChat(){const chat={id:randomUUID(),title:'New conversation',created:Date.now(),messages:[]};db.chats.unshift(chat);db.chats=db.chats.slice(0,100);db.active=chat.id;save();return chat;}
const {englishReply,displayMessages}=require('./core/english-output.cjs');
function addMessage(role,text,kind,metadata){
  if(role==='assistant')text=englishReply(text);
  const chat=currentChat()||newChat(),previous={messages:chat.messages.slice(),sequence:chat.sequence,title:chat.title};
  if(role==='assistant'&&kind==='error')text=plainError(text);
  const message=appendMessage(chat,{role,text,kind,taskId:activeTaskId,...metadata});
  if(role==='user'&&chat.title==='New conversation')chat.title=text.slice(0,42);
  try{save();}catch(error){Object.assign(chat,previous);throw error;}
  return message;
}
function memoryScope(){const account=gateway?.snapshot();return account?.verificationPending?null:account?.signedIn?(account.accountId?'account:'+gateway.origin+':'+account.accountId:null):'local';}
function voiceContext(){return {scope:memoryScope(),conversationId:db.active};}
function resetVoiceRequests(notice=''){followupSession.clear();voiceSessionToken=null;voiceCaptureAutomatic=false;extensionPolicy?.resetContext();desktopBridge?.cancelFocusRequest();if(smokeMode)smokeVoiceResets.push({at:Date.now(),cause:'reset',stack:new Error().stack.split('\n').slice(2,5)});voiceEpoch++;voice?.send({type:'cancel'});voiceInbox.clear();voicePreview=null;voicePhase='wake';voiceNotice=notice;mic.level=0;}
function scheduleVoiceDrain(){if(voiceDrainScheduled)return;voiceDrainScheduled=true;queueMicrotask(()=>{voiceDrainScheduled=false;drainVoiceInbox().catch(()=>{});});}
async function drainVoiceInbox(){
  if(closing||voiceDraining||commandPending||runtime.controller||['starting','capturing','transcribing'].includes(voicePhase))return;
  const next=voiceInbox.take(voiceContext());
  if(next.status==='context-changed'){voiceNotice='Queued voice requests were cancelled when the account or conversation changed.';broadcast();return;}
  if(next.status!=='ready')return;
  if(next.request.automatic&&!followupSession.isCurrent(next.request.sessionToken,voiceContext())){scheduleVoiceDrain();return;}
  voiceDraining=true;broadcast();
  const priorMessage=currentChat()?.messages.at(-1)?.id;
  try{await command(next.request.text,{source:'voice',utteranceId:next.request.id,sessionToken:next.request.sessionToken});}catch(error){if(error.message!=='Task cancelled.'&&currentChat()?.messages.at(-1)?.id===priorMessage){addMessage('assistant',error.message,'error');runtime.set('error',error.message);showPill();}}finally{voiceDraining=false;broadcast();scheduleVoiceDrain();}
}
async function syncPersonalMemory(){const scope=memoryScope();if(!personalMemory||!scope)return;try{await personalMemory.read(scope);memoryWarning='';}catch{memoryWarning='Your personal memory could not be opened. Existing encrypted data was preserved.';}broadcast();}
async function syncFolderAccess(){const scope=memoryScope();if(!folderAccess||!scope)return;try{await folderAccess.view(scope);accessWarning='';}catch{accessWarning='Folder permissions could not be opened. Existing encrypted data was preserved.';}broadcast();}
let guideAsk=null; // the latest spoken or typed request for the beginner's guide
function snapshot(){return {guide:guideAsk,doneToday:localTally.summary(db.tally)?.today.own||0,clock:require('./core/clock.cjs').style(),profile:profileView(),updates:updater?.status()||null,install:app.isPackaged?installKind():'development',workflow:{canPause:!!pausableWorkflow,pausing:pausableWorkflow?.requested===true},version:app.getVersion(),onboardingSuppressed:smokeMode,localSpeech:localSpeech?.snapshot()||{state:'not-installed',installed:false},extensionPolicy:{...(extensionPolicy?.peek(memoryScope())||{ready:false,policies:{},pending:null}),warning:extensionPolicyWarning},extensions:extensionCatalog({access:folderAccess?.peek(memoryScope()),browser:browserBridge?.snapshot(),desktop:desktopBridge?.snapshot()}),interaction:{...interactionView(currentChat(),memoryScope(),runtime.taskSnapshot(voiceContext())),compact:pillCompact,dismissed:pillDismissed},requestPending:commandPending,state:runtime.state,message:englishReply(runtime.message),activity:runtime.activity||'idle',visual:runtime.visual||null,voice:{phase:voicePhase,live:voicePhase==='capturing'||dictation.active?voiceLive:null,early:early.last,queued:voiceInbox.size>0,queue:voiceInbox.view(voiceContext()),queueLimit:voiceInbox.limit,preview:voicePreview,notice:voiceNotice},mic,settings:{...db.settings},account:{...(gateway?.snapshot()||{configured:false,signedIn:false}),premiumOffered:require('./core/launch.cjs').PREMIUM_OFFERED},learned:require('./core/learned-moves.cjs').rows(db.settings.learnedMoves),chats:db.chats.map(({messages,pendingClarification,pausedClarification,...rest})=>({...rest,count:messages.length})),active:db.active,messages:displayMessages(currentChat()?.messages),timers:db.timers.filter(t=>!t.fired),plan:agentPlans.view({scope:memoryScope(),conversationId:db.active}),files:db.files.map(f=>({name:f.name,size:f.size})),native:true,onDevice:localAI?.snapshot()||{state:'not-installed',installed:false,modelBytes:localManifest.model.bytes},personal:{...(personalMemory?.peek(memoryScope())||{ready:false}),warning:memoryWarning},desktop:desktopBridge?.snapshot()||{state:'off',enabled:false,windows:[]},browser:browserBridge?.snapshot()||{state:'off',enabled:false,connected:0,shared:[],approval:null},access:{...(folderAccess?.peek(memoryScope())||{ready:false,folders:[]}),warning:accessWarning},capabilities,intelligence:{mode:normalizeMode(db.settings.routeMode),manualRoute:db.settings.manualRoute,last:lastRouting,localEngine:db.settings.localEngine,ollama:ollama?.snapshot()||{state:'unchecked',model:null,models:[]},ownAI:ownAccounts().snapshot(),freeCloud:freeCloud?.snapshot()||{state:'disconnected',connected:false,usable:false,remaining:null,limit:null}},dictation:dictationView(),moments:moments(),clipboardHistory:clipHistory.view(),screenMemory:screenMemory.view(),tolby:tolbyView(),shortcut:shortcutBinding?shortcutBinding.replace('CommandOrControl','Ctrl').split('+').join(' + '):'Shortcut unavailable — use the microphone button'};}
const dictationCursor=require('./core/dictation-cursor.cjs').createCursor({BrowserWindow,screen});
function broadcast(){
  if(broadcastScheduled||closing||!main&&!pill)return;
  broadcastScheduled=true;
  setImmediate(()=>{
    broadcastScheduled=false;
    if(closing)return;
    // The fixed action descriptions are most of a full snapshot; both windows got them with their first one and keep them.
    const state=snapshot();
    dictationCursor.sync(!smokeMode&&process.platform==='win32'&&state.dictation.active&&voicePhase==='capturing'?voiceEpoch+1:null,state.settings);
    // The tray shows the one thing worth knowing (a task due, a paused timer) without opening Talby.
    updateTray(state.moments,state.shortcut);
    for(const win of [main,pill])if(win&&!win.isDestroyed())win.webContents.send('talby:update',state);
    // The island gives way to the listening bar and to Talby's own window.
    const undo=undoJournal.peek();
    island?.update({...state,canUndo:Boolean(undo&&undo.undoable!==false)},Boolean(pill&&!pill.isDestroyed()&&pill.isVisible()||main&&!main.isDestroyed()&&main.isFocused()));
  });
}
let island=null;
function positionPill(){if(!pill||pill.isDestroyed())return;const display=pill.isVisible()?screen.getDisplayMatching(pill.getBounds()):screen.getDisplayNearestPoint(screen.getCursorScreenPoint()),next=pillBounds(display,pillLayout),current=pill.getBounds();if(Object.keys(next).some(key=>current[key]!==next[key]))pill.setBounds(next);}
function showPill(){if(commandPending||runtime.controller||currentChat()?.pendingClarification||voicePreview||runtime.state==='error')pillCompact=false;pillDismissed=false;clearTimeout(hideTimer);positionPill();if(!smokeMode||reelMode)pill.showInactive();pill.webContents.send('talby:update',snapshot());}
function schedulePillRest(messageId){
  clearTimeout(pillRestTimer);const context=voiceContext();
  pillRestTimer=setTimeout(()=>{const now=voiceContext();if(pillDismissed||!pill?.isVisible()||context.scope!==now.scope||context.conversationId!==now.conversationId||currentChat()?.messages.at(-1)?.id!==messageId||commandPending||runtime.controller||voicePreview||currentChat()?.pendingClarification||extensionPolicy?.peek(memoryScope()).pending||browserBridge?.snapshot().approval||['starting','capturing','transcribing'].includes(voicePhase)||runtime.state==='error')return;pillCompact=true;broadcast();},3000);pillRestTimer.unref();
}
// Kept for older callers: completed responses have no dismissal deadline.
function schedulePillDismiss(){clearTimeout(hideTimer);hideTimer=null;}
// Screenshots live inside Pictures; the other standard folders are Windows' own.
const knownFolderPath=name=>name==='screenshots'?path.join(app.getPath('pictures'),'Screenshots'):app.getPath(name);
function dismiss(){followupSession.clear();voiceSessionToken=null;voiceCaptureAutomatic=false;voiceInbox.discardAutomatic();pillDismissed=true;voiceEpoch++;voice?.send({type:'cancel'});voicePhase=voicePreview?'review':'wake';followUpMessageId=null;pill?.setIgnoreMouseEvents(true,{forward:true});hideTimer=setTimeout(()=>pill?.hide(),240);broadcast();}
const {secondThought,replaces}=require('./core/second-thought.cjs'),{parseCorrection:parseRequestCorrection}=require('./core/corrections.cjs');let replacing=null;
const {takenBack}=require('./core/take-back.cjs'),LEFT_ALONE='Okay, I left that alone.';
function cancelInteraction(){approvals.clear();lastGoAhead=null;hideNumbers();speechEngine.stop().catch(()=>{});clearTimeout(pillRestTimer);pillCompact=true;resetVoiceRequests();followUpMessageId=null;currentChat().pendingClarification=null;currentChat().pausedClarification=null;save();commandAdmission?.abort();runtime.cancel();broadcast();}
function activate(sendCapture=true){
  // Barge-in: speaking to Talby silences Talby at once, so its own voice is not recorded
  // into the new request. Only the speech stops; finished actions are never undone.
  speechEngine.stop().catch(()=>{});
  speechEngine.warm();warmLocal();
  if(inputTest)throw new Error('Wait for the microphone test to finish.');
  if(sendCapture&&['starting','capturing','transcribing'].includes(voicePhase)){showPill();return;}
  clearTimeout(pillRestTimer);pillCompact=false;desktopBridge?.cancelFocusRequest();desktopBridge?.rememberForeground().catch(()=>{});
  if(voicePreview){voice?.send({type:'cancel'});voicePhase='review';voiceNotice='Review or discard the captured words before recording again.';showPill();broadcast();return;}
  voiceInbox.discardAutomatic();if(voiceInbox.full){voice?.send({type:'cancel'});voicePhase='wake';voiceNotice='Three voice requests are waiting. Let one finish or clear the queue before recording again.';showPill();broadcast();return;}
  voiceSessionToken=followupSession.begin(voiceContext());voiceCaptureAutomatic=false;voiceEpoch++;voiceNotice='';
  if(sendCapture&&!voice?.running)audioStart();
  voicePhase=sendCapture?'starting':'capturing';
  if(!runtime.controller)runtime.set(sendCapture?'thinking':'listening',sendCapture?'Preparing the microphone…':'I’m listening…');
  showPill();broadcast();
  if(sendCapture&&!voice?.send({type:'capture'})){followupSession.clear();voiceSessionToken=null;voicePhase='wake';if(!runtime.controller)runtime.set('error','Microphone unavailable. Enable voice in settings, then try again.');}
}
function requireVoiceReview(id){
  if(!validUtteranceId(id)||voicePreview?.id!==id)throw new Error('This capture changed. Reopen the current voice review.');
}
const seenUtterances=new Map();
const rememberUtterance=(id,message)=>{if(!id)return;seenUtterances.set(id,typeof message==='string'?message.slice(0,300):'');while(seenUtterances.size>64)seenUtterances.delete(seenUtterances.keys().next().value);};
const voiceTrace=new (require('./core/voice-trace.cjs').VoiceTrace)();
// A request kept for later (CAT-A386). One at a time: the timer check leaves the next one waiting while a command runs.
function runLater(timer){
  const later=require('./core/later.cjs');
  if(later.due(timer)==='missed'){addMessage('assistant',later.missedMessage(timer),'timer');return;}
  command(timer.run,{source:'schedule',later:true}).catch(error=>{addMessage('assistant',`I couldn’t do “${timer.label}”: ${error.message}`,'timer');save();broadcast();});
}
const noticer=require('./core/noticed.cjs').createNoticer();
async function command(text,{source='text',utteranceId=null,sessionToken=null,reviewId=null,agentPlan=null,write=null,later=false}={}){
  if(typeof text!=='string'||!text.trim()||text.length>8000)throw new Error('Enter a command up to 8,000 characters.');
  if(!['text','voice','schedule'].includes(source)||utteranceId!==null&&!validUtteranceId(utteranceId))throw new Error('Invalid command source.');
  if(reviewId!==null)requireVoiceReview(reviewId);
  speechTuning?.stop();
  // One effect per utterance (CAT-A334): the same utterance id delivered twice (a replayed or doubled native event) never runs twice.
  if(utteranceId&&seenUtterances.has(utteranceId))return {message:seenUtterances.get(utteranceId)||'That was already done.',duplicate:true};
  // Silent confirm: “Stop” in the seconds after a shutdown or restart cancels it, before any other meaning of “stop”.
  if(require('./core/everyday-extras.cjs').graceCancel(text,lastPower)){lastPower=null;text='Cancel the shutdown';}
  // Barge-in (CAT-A336): “hold on”, “wait”, “enough” while Talby is talking silences the voice and nothing else; said in silence it is read as usual.
  if(source!=='schedule'&&require('./core/interruption.cjs').isBargeIn(text)){let was=false;try{was=await speechEngine.stop();}catch{}if(was)return {message:'Stopped. Go on whenever you’re ready.',kind:'speech'};}
  // “No, never mind” a moment after an action puts it back; with something running it still cancels that.
  const late=source!=='schedule'&&!commandPending&&!runtime.controller&&!currentChat()?.pendingClarification&&secondThought(text,undoJournal.peek());
  if(!late&&parseIntent(text).type==='cancel'){cancelInteraction();if(!takenBack(text))return {message:'Cancelled'};voiceNotice=LEFT_ALONE;broadcast();return {message:LEFT_ALONE};}
  // “Pause what you're doing” reaches a running workflow, which stops at its next safe checkpoint.
  if(sessionControl(text)==='pause'){
    if(pausableWorkflow){if(!pausableWorkflow.requested){pausableWorkflow.requested=true;broadcast();}return {message:'Pausing after the current step. Say “continue” to pick up where I stopped.'};}
    if(commandPending||runtime.controller)return {message:'This task can’t pause partway. Say “cancel” to stop it.'};
    return {message:'Nothing is running right now, so there’s nothing to pause.'};
  }
  // A rule that fires while Talby is busy takes its turn instead of failing, and so does a request made while a rule runs.
  for(let i=0;i<300&&(commandPending||runtime.controller)&&(source==='schedule'||commandPending&&runningSource==='schedule')&&!closing;i++)await new Promise(r=>setTimeout(r,200));
  if(commandPending||runtime.controller)throw new Error('A task is running. Cancel it first.');desktopBridge?.cancelFocusRequest();
  if(source==='text'){followupSession.clear();voiceInbox.discardAutomatic();if(voiceCaptureAutomatic){voiceEpoch++;voice?.send({type:'cancel'});voicePhase=voicePreview?'review':'wake';voiceCaptureAutomatic=false;voiceSessionToken=null;}}
  clearTimeout(pillRestTimer);pillCompact=false;commandPending=true;runningSource=source;const admission=new AbortController();commandAdmission=admission;broadcast();
  early.serve(source==='voice'?utteranceId:null);
  lastDoneIntent=null;const startedAt=performance.now();
  try{const result=await executeCommand(text,{source,utteranceId,reviewId,agentPlan,write,later,late:late&&!write,admissionSignal:admission.signal});rememberUtterance(utteranceId,result?.message);if(source==='voice'){if(!write)learnVoice(text,result);voiceTrace.mark('acted');voiceTrace.finish();}
    // Write mode types the answer itself: no spoken answer and no follow-up microphone.
    if(write)return result;
    // With Read answers aloud on, a spoken request gets a spoken answer. The follow-up microphone
    // opens when the voice has finished, so Talby doesn't hear itself (CAT-A364).
    if(source==='voice'&&speaksAnswers()&&result?.message&&result.kind!=='speech'){const live=liveSpeech,message=result.message,quiet=lastLoudness.whisper;(async()=>{if(live){const done=await live.finish(message).catch(()=>false);if(liveSpeech===live)liveSpeech=null;if(!done)await readAloud(message,{quiet});}else{const again=result.kind==='repeat';if(!again)sayingAgain.reset();await readAloud(message,{quiet,again});}await followSpoken(result,sessionToken);})().catch(()=>{});}
    else{if(source==='voice')maybeSayDone(result,performance.now()-startedAt);if(source==='voice'&&result?.messageId)followupSession.bind(sessionToken,voiceContext(),result.messageId);}
    // A habit seen on three days is offered as a rule, once (CAT-A646).
    try{if(!later&&source!=='schedule'&&!db.settings.tolbyHabitsOff){const seen=noticer(db.noticed,text);if(seen){persistField('noticed',seen.kept);if(seen.offer)addMessage('assistant',seen.offer,'answer');}}}catch{}
    return result;}catch(error){liveSpeech?.abandon();liveSpeech=null;throw error;}finally{if(source==='voice'){const left=early.leftover(utteranceId);if(left)voiceNotice=left;}early.serve(null);if(commandAdmission===admission)commandAdmission=null;commandPending=false;broadcast();scheduleVoiceDrain();maybeRestartSpeech();}
}
// write: Write mode (see core/write-mode.cjs). The spoken description becomes one AI writing
// request; shortcuts, saved workflows, preferences and pending questions are not consulted.
// Approval tickets (CAT-A331): a reviewed request is frozen with its profile, conversation and front window; “Go ahead” redeems it once.
const approvals=require('./core/approval-ticket.cjs').createStore();let lastGoAhead=null,privateUntil=0;
// A cloud action that stopped for a yes, for consent, or because the person took over (CAT-A501). In memory only, for a few minutes.
let cloudPause=null,cloudLookError='',cloudRecent=null;const justBefore=()=>cloudRecent&&cloudRecent.chat===db.active&&Date.now()-cloudRecent.at<180000?cloudRecent.line:'';const cloudWaiting=request=>cloudPause&&cloudPause.request===request&&Date.now()-cloudPause.at<=180000?cloudPause:null;
const frontWindow=async()=>{try{return await desktopBridge.foregroundWindow({signal:AbortSignal.timeout(1200)});}catch{return null;}};
const issueApproval=async(request,{window}={})=>approvals.issue({request,scope:memoryScope(),conversationId:db.active,window:window===undefined?await frontWindow():window});const privateActive=()=>privateUntil>Date.now();
async function executeCommand(text,{source='text',utteranceId=null,reviewId=null,agentPlan=null,write=null,late=false,later=false,admissionSignal}={}){
  const entered=performance.now(),enteredWall=Date.now();let firstWordAt=null;
  if(typeof text!=='string'||!text.trim()||text.length>16000)throw new Error('Enter a command up to 16,000 characters.');
  // Rehearse (CAT-A274): “Go ahead” right after a rehearsal runs exactly that request.
  let wentAhead=false;
  // Moving on to anything else withdraws a pending review: a later “Go ahead” can only mean the newest review.
  if(approvals.size&&!write&&source!=='schedule'&&!require('./core/rehearse.cjs').isGoAhead(text))approvals.clear();
  if(!write&&source!=='schedule'&&approvals.size&&require('./core/rehearse.cjs').isGoAhead(text)){
    const got=approvals.redeem({scope:memoryScope(),conversationId:db.active,window:await frontWindow()});
    if(got.ok){text=got.request;wentAhead=true;lastGoAhead={request:got.request,at:Date.now()};}
    else if(got.reason!=='none')return {message:require('./core/approval-ticket.cjs').REFUSALS[got.reason]};}
  const scope=memoryScope(),conversationId=db.active;
  const control=!write&&source!=='schedule'?sessionControl(text):null;
  let cloudAgain=false;
  if(!wentAhead&&!write&&source!=='schedule'&&cloudPause){
    // The next thing said answers its question, unless it is a command of its own.
    if(cloudPause.kind==='question'&&!control&&cloudWaiting(cloudPause.request)&&cloudPause.scope===scope&&cloudPause.chat===conversationId&&interpretRequest(text,{messages:[]}).type==='ai'){cloudPause.run.done.push(`You asked: ${cloudPause.asked} The person answered: ${text.trim().slice(0,300)}`);text=cloudPause.request;cloudAgain=true;}
    else if(cloudPause.kind==='paused'&&['resume','resume-if-paused'].includes(control)&&cloudWaiting(cloudPause.request)&&cloudPause.scope===scope&&cloudPause.chat===conversationId){text=cloudPause.request;cloudAgain=true;}
    else cloudPause=null;}
  let resumeRequested=!cloudAgain&&!write&&(control==='resume'||/^(?:resume (?:the |my |last )?workflow|συνεχισε τη ροη εργασιας)[.!]?$/i.test(text.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'')));
  // A bare “Continue.” resumes a paused workflow; with nothing paused it stays a media key.
  if(!cloudAgain&&!resumeRequested&&control==='resume-if-paused'&&scope&&workflowHistory){try{const last=await workflowHistory.latest(scope,conversationId);if(last?.status==='checkpoint'&&canResume(last))resumeRequested=true;}catch{}}
  const saved=resumeRequested&&scope&&workflowHistory?await workflowHistory.resume(scope,conversationId):null;
  if(resumeRequested&&!saved)throw new Error('Open a verified profile with secure workflow storage to resume.');
  let personal=null,learned=null;if(scope&&personalMemory){try{personal=await personalMemory.snapshot(scope);if(!saved&&!agentPlan&&!write)learned=await personalMemory.resolve(scope,text);}catch{}}
  if(!learned&&!saved&&!agentPlan&&!write&&isPickUp(text)){const last=cleanSession(db.settings.lastSession);if(last)learned={name:'Pick up where I left off',steps:last.steps};}
  const preference=!saved&&!write&&preferenceCommand(text);
  const pending=!write&&source!=='schedule'&&currentChat()?.pendingClarification?.scope===scope?currentChat().pendingClarification:null;
  // Read the clipboard ahead only when the request is about it, so other requests stay instant.
  const clipText=!write&&(parseIntent(text).type==='clipboard-ask'||/clipboard|cop(?:y|ied)|πρ[οό]χειρ|αντ[εέ]γραψ/i.test(text))?await clip.readText().catch(()=>''):'';
  let intent=write?(write.styleSample?styleIntent(write.styleSample):writeIntent(text,{selection:write.selection,style:db.settings.writingStyle?.text})):preference?{type:'preference',...preference}:interpretRequest(text,{
    preparedPlan:agentPlan?.steps||saved?.steps||learned?.steps,messages:scope?currentChat()?.messages:[],pending:!!pending,readClipboard:()=>clipText
  });
  if(late)intent={type:'undo'};
  // “No, make it fifteen” replaces the timer that was just set (see journaledDispatch).
  replacing=!late&&!write&&parseRequestCorrection(text)&&replaces(intent,undoJournal.peek())?undoJournal.peek():null;
  if(intent.type==='cancel'){cancelInteraction();return {message:'Cancelled'};}
  if(!write&&lostFoundPick&&Date.now()-lostFoundPick.at<10*60000){const n=require('./core/lost-found.cjs').parsePick(text);if(n)intent={type:'help',topic:'lost-found-open',index:n-1};}
  // “Remember I parked on level 3”, “Where’s my car?” (CAT-A409): answered from what the person said, before any AI or file search.
  if(!write&&!pending&&!agentPlan&&!saved&&source!=='schedule')intent=toldRequest(text,intent);
  // “Remind me about this tomorrow” (CAT-A418): the page or document in front gets its name, and “Open it” when the reminder rings.
  if(!write&&!agentPlan&&!saved&&source!=='schedule')intent=await reminderThis(text,intent);
  // “Fix my spelling”, “Make this shorter” (CAT-A417): the text selected in the app in front, or Talby's last answer.
  if(!write&&!pending&&!agentPlan&&!saved&&!learned&&source!=='schedule'){const want=require('./core/rewrite-here.cjs').rewriteHere(text);if(want)intent=await rewriteRequestHere(text,want,intent);}
  // A pasted private calendar link (alone, or after “connect my calendar”) connects the calendar.
  if(!write&&source!=='schedule'){const url=calendarFeedUrl(text.trim().replace(/^(?:connect|use|add|link)(?: my)? calendar[:\s]+/i,''));if(url)intent={type:'calendar',op:'connect',url};}
  // A scheduled request only ever runs requests that change nothing, checked again at run time.
  if(later&&!require('./core/later.cjs').mayRunLater(intent))throw Object.assign(new Error(`Talby no longer reads “${text}” as something it may do on its own, so it did nothing.`),{notStarted:true});
  if(source==='schedule'&&!later&&!SCHEDULE_SAFE.has(intent.type))throw Object.assign(new Error('That scheduled request would change something, so Talby did not run it.'),{notStarted:true});
  if(intent.type==='document-ask')intent=await documentRequest(intent,scope);
  if(intent.type==='help'&&intent.topic==='point')intent=await pointRequest(intent);
  // Right after Talby selected text, "copy it" means that text, not Talby's last answer (CAT-A601).
  if(selectedAt&&Date.now()-selectedAt<60000&&intent.type==='clipboard'&&intent.op==='copy-answer'&&/^(?:please )?copy (?:it|that|this)(?: please)?[.!]?$/i.test(String(text).trim()))intent={type:'keys',combo:'ctrl+c',repeat:1};
  // "Turn this into bullet points" with nothing selected in an app is about the conversation, as before (CAT-A611).
  if(intent.type==='click'&&intent.edit==='tidy'&&require('./core/tidy-lines.cjs').mayMeanChat(text)&&!(systemHost?.available&&(await readForegroundSelection().catch(()=>'')).trim()))intent={type:'ai',text};
  // After an edit by voice, "undo that" is the app's own undo (CAT-A602).
  if(selectedAt&&selectedEdit&&Date.now()-selectedAt<60000&&intent.type==='undo')intent={type:'keys',combo:'ctrl+z',repeat:Math.min(20,selectedEdit)};
  if(intent.type!=='help')selectedAt=0;
  if(intent.type==='help'&&intent.topic==='point-words')intent=await pointWordsRequest(intent);
  if(intent.type==='help'&&intent.topic==='just-closed')intent=await justClosedRequest(intent);
  if(intent.type==='help'&&intent.topic==='stuck')intent=await stuckRequest(intent);
  if(intent.type==='help'&&intent.topic==='note')intent=noteRequest(intent);
  if(intent.type==='help'&&intent.topic==='receipts'&&intent.op==='worked')intent={type:'help',topic:'note-answer',message:require('./core/receipts.cjs').didItWork(actionDiagnostics?.events||[])};
  if(intent.type==='help'&&intent.topic==='receipts'&&intent.op==='why')intent={type:'help',topic:'note-answer',message:require('./core/receipts.cjs').explainFailure(actionDiagnostics?.events||[])};
  if(intent.type==='help'&&intent.topic==='receipts')intent={type:'help',topic:'note-answer',message:require('./core/receipts.cjs').buildReceipts(actionDiagnostics?.events||[],{locale:app.getLocale()||'en-GB'})};
  {const rc=require('./core/risky-click.cjs'),hit=intent.type==='click'?(rc.riskyName(intent.name)?intent.name:null):intent.type==='plan'?intent.steps.find(st=>st?.type==='click'&&rc.riskyName(st.name))?.name:null;
    if(hit&&!wentAhead&&!write&&source!=='schedule'){await issueApproval(text);intent={type:'help',topic:'note-answer',message:rc.confirmMessage(hit)};}}
  if(intent.type==='help'&&intent.topic==='rehearse'){const r=require('./core/rehearse.cjs').buildRehearsal(intent.request,{interpret:t=>interpretRequest(t,{messages:[]}),review:actionReview});if(r.ok)await issueApproval(intent.request);else approvals.clear();intent={type:'help',topic:'note-answer',message:r.message};}
  if(intent.type==='help'&&intent.topic==='private-mode'){const pm=require('./core/private-mode.cjs');const stopped=[];
    if(intent.op==='on'){privateUntil=Date.now()+intent.minutes*60000;if(screenMemory.on){screenMemory.stop();stopped.push('screen memory');syncScreenMemoryTimer();}if(screenWatch?.stop('stopped',true))stopped.push('the screen watch');hideNumbers?.();}
    else if(intent.op==='off')privateUntil=0;
    const eyes=intent.op==='status'?[screenMemory.on?`screen memory is on (${screenMemory.view().count} moments, only in memory on this PC)`:'',screenWatch?.status()?`watching ${screenWatch.status().label||'a window'} for “${screenWatch.status().phrase}”`:'',desktopBridge?.enabled?'Window access is on (it lists windows and controls when you ask)':''].filter(Boolean):[];
    if(!smokeMode&&intent.op==='on'){try{spawnNote(`Private mode · ${intent.minutes} min. Nothing is reading your screen.`,'purple',6000);}catch{}}
    if(!smokeMode&&intent.op==='off'){try{spawnNote('Private mode is off','green',3500);}catch{}}
    intent={type:'help',topic:'note-answer',message:pm.describe(intent.op,{minutes:intent.minutes,stopped,until:privateUntil,eyes})};broadcast();}
  if(intent.type==='help'&&intent.topic==='screen-watch')intent=await screenWatchRequest(intent);
  if(intent.type==='help'&&intent.topic==='download-watch')intent=await downloadRequest(intent);
  if(intent.type==='help'&&intent.topic==='after-song')intent=await afterSongRequest(intent);
  if(intent.type==='help'&&intent.topic==='virus-scan')intent=await virusRequest(intent);
  if(intent.type==='help'&&intent.topic==='screen-copy')intent=await screenCopyRequest(intent);
  if(intent.type==='help'&&intent.topic==='screen-has')intent=await screenHasRequest(intent);
  if(intent.type==='help'&&intent.topic==='screen-math')intent=await screenHasRequest(intent);
  if(intent.type==='help'&&intent.topic==='screen-read')intent=await screenHasRequest(intent);
  if(intent.type==='help'&&intent.topic==='screen-xray')intent=await screenHasRequest(intent);
  if(intent.type==='help'&&intent.topic==='screen-ask')intent=await screenAskRequest(intent);
  const undoable=lastCloud&&Date.now()-lastCloud.at<600000?lastCloud.run:null;if(source!=='schedule')lastCloud=null;
  if(!write&&source!=='schedule'){const ca=require('./core/cloud-actions.cjs').parseCloudActions(text);
    if(ca?.op==='undo'){if(undoable){const lib=require('./core/cloud-actions.cjs'),signal=new AbortController().signal;let window=null;try{({window}=await desktopBridge.listFront({talbyPid:process.pid}));}catch{}
      intent={type:'help',topic:'note-answer',message:await lib.undo(undoable,{window,ctrlZ:()=>executeLocal({type:'keys',combo:'ctrl+z',repeat:1},signal),press:name=>executeLocal(interpretRequest('click “'+name+'”',{messages:[]}),signal)}).catch(()=>'I couldn’t take that back. Please have a look.')};}}
    else if(ca?.op==='list'||ca?.op==='forget-last'){const moves=require('./core/learned-moves.cjs'),last=moves.newest(db.settings.learnedMoves);
      if(ca.op==='forget-last'&&last)persistField('settings',{...db.settings,learnedMoves:moves.forgetLast(db.settings.learnedMoves)});
      intent={type:'help',topic:'note-answer',message:ca.op==='list'?moves.tell(db.settings.learnedMoves):last?`Forgot “${last.key.slice(0,last.key.lastIndexOf('|'))}”.`:'I haven’t learned any tasks yet.'};}
    else if(ca?.op==='name'){const moves=require('./core/learned-moves.cjs');
      // A name that already does something of its own, such as “stop”, would be taken away from it.
      const taken=!['ai','blocked','clarify'].includes(interpretRequest(ca.name,{messages:[]}).type),named=taken?null:moves.name(db.settings.learnedMoves,ca.name);
      if(named)persistField('settings',{...db.settings,learnedMoves:named.list});
      intent={type:'help',topic:'note-answer',message:taken?`“${ca.name}” already means something to me. Try another name.`:named?`Okay. “${ca.name}” now means “${named.goal}”${named.app?` in ${named.app}`:''}. Just say it.`:'I haven’t learned a task to name yet. Do one on your screen first, then name it.'};}
    else if(ca?.op==='here'){const lib=require('./core/cloud-actions.cjs'),moves=require('./core/learned-moves.cjs');
      let seen={window:null,items:[]};try{seen=await desktopBridge.listFront({talbyPid:process.pid,popups:true});}catch{}
      const app=seen.window&&require('./core/screen-memory.cjs').fold(seen.window.app);
      const tasks=(db.settings.learnedMoves||[]).filter(e=>app&&e.app===app).map(e=>e.key.slice(0,e.key.lastIndexOf('|'))).slice(-3);
      intent={type:'help',topic:'note-answer',message:lib.canDo(seen.window,seen.items,tasks)};}
    else if(ca?.op==='mend')intent={type:'help',topic:'mend-step'};
    else if(ca?.op==='send'||ca?.op==='receive'||ca?.op==='keep')intent={type:'help',topic:'note-answer',message:await taskFile(ca)};
    else if(ca?.op==='share-on'||ca?.op==='share-off'){const on=ca.op==='share-on';setSharing(on);
      intent={type:'help',topic:'note-answer',message:on?'Sharing is on. When a task has worked twice, its button names and your request, with any new word left blank, are sent locked. Nobody can read them until three different places learned the same one. Tasks others shared are shown to you before they run. Say “stop sharing” at any time.':'Sharing is off. Nothing more is sent or fetched.'};}
    else if(ca){const kept=require('./core/learned-moves.cjs').cleanMoves(db.settings.learnedMoves).length;cloudPause=null;
      if(ca.op==='forget')persistField('settings',{...db.settings,learnedMoves:[],appMap:[]});else persistField('settings',{...db.settings,cloudActions:ca.op==='on',...(ca.op==='off'?{cloudWords:false,cloudPictures:false}:{})});
      intent={type:'help',topic:'note-answer',message:ca.op==='on'?'Cloud actions are on. When I don’t know how to do something myself, Metis works out the steps from the names on the screen, never a picture.'+(freeCloud?.snapshot().connected||localEngine()?.installed()?'':' Turn on on-device AI in Account & plan to use them.'):ca.op==='off'?'Cloud actions are off. Nothing about your screen goes to a cloud AI.':kept?`Forgot the ${kept===1?'one task':`${kept} tasks`} I had learned to do.`:'I haven’t learned any tasks yet.'};}}
  if(intent.type==='help'&&intent.topic==='early-start'){db.settings.startEarly=intent.on;save();intent={type:'help',topic:'note-answer',message:intent.on?'Okay. I’ll open sites and apps while you’re still talking. Everything else waits for your whole sentence.':'Okay, I’ll wait until you finish speaking. Say “Start while I’m talking” to change it back.'};}
  if(intent.type==='help'&&intent.topic==='spoken-ack'){db.settings.spokenAcks=intent.on;save();intent={type:'help',topic:'note-answer',message:intent.on?'Okay. I’ll say a short word now and then when something is done.':'Okay, I’ll stay quiet when I finish things. Say “Say okay when you’re done” to change it back.'};}
  if(intent.type==='help'&&intent.topic==='guide-speed'){db.settings.guideSpeed=intent.speed;save();intent={type:'help',topic:'note-answer',message:intent.speed==='slow'?'Okay, I’ll show you things slower. Say “Show me faster” to speed up.':intent.speed==='fast'?'Okay, I’ll show you things faster. Say “Show me slower” to slow down.':'Back to the normal pace.'};}
  if(intent.type==='project-review')intent=await projectReview(intent,scope);
  if(intent.type==='meeting')intent=meetingRequest(intent);
  if(intent.type==='undo'&&intent.op)intent=undoRequest(intent);
  if(intent.type==='deliverable')intent=deliverablePrompt(intent,{greek:/[\u0370-\u03ff]/.test(text)});
  if(intent.type==='plan-ask')intent=planPrompt({span:intent.span,tasks:db.tasks,reminders:db.reminders,greek:/[\u0370-\u03ff]/.test(text)});
  // "Save what I copied as my writing style": the copied text is the sample, sent once to the AI; only its short description is kept.
  if(intent.type==='style-save'){const sample=String(await clip.readText().catch(()=>'')||'').trim(),count=sample.split(/\s+/).filter(Boolean).length;
    intent=count<MIN_STYLE_WORDS?{type:'clarify',message:`Copy at least ${MIN_STYLE_WORDS} words you wrote yourself, such as an email, then say “Save what I copied as my writing style”.${count?` What you copied has ${count}.`:''}`,clarification:{kind:'command'}}
      :sample.length>MAX_SELECTION?{type:'clarify',message:'What you copied is longer than 4,000 characters. Copy one or two emails or paragraphs, then ask again.',clarification:{kind:'command'}}
      :{...styleIntent(sample),saveStyle:{words:count}};}
  // A saved writing style shapes emails, messages and posts asked for in the main box too, as it does in Write mode.
  if(intent.type==='ai'&&!intent.fromWrite&&!intent.fromClipboard&&!intent.fromScreen&&!intent.fromDocument&&!intent.fromTasks&&!intent.fromDeliverable&&db.settings.writingStyle?.text&&writingRequest(text))intent={...intent,text:intent.text+styleLine(db.settings.writingStyle.text)};
  if(intent.type==='listen'){
    if(db.settings.voiceEnabled===false)return {message:'Voice is off. Turn it on in Settings, then say “Start listening” again.'};
    setTimeout(()=>{try{activate(true);}catch{}},60);return {message:'Listening. Say your request.'};
  }
  if(intent.type==='clarify'&&intent.clarification?.kind==='desktop-position'){
    const resolution=resolveNamedPosition(intent.clarification.requested,'',desktopBridge?.snapshot().windows||[]);
    intent=resolution.intent||{type:'clarify',message:resolution.question,clarification:{kind:'desktop-position',slots:resolution.slots,needsWindowAccess:resolution.needsWindowAccess}};
  }
  if(intent.type==='clarify'&&intent.clarification?.kind==='desktop-split'&&intent.clarification.requested){const resolved=resolveSplit({slots:{requested:intent.clarification.requested}},'',desktopBridge?.snapshot().windows||[]);if(resolved.intent)intent=resolved.intent;else intent={...intent,message:resolved.question,clarification:{...intent.clarification,slots:resolved.slots,needsWindowAccess:resolved.needsWindowAccess}};}
  if(intent.type==='ai'&&!intent.fromWrite&&/^(?:yes|yeah|ok|okay|ναι|υεσ)[.!]?$/i.test(text.trim())&&/split|arrang|splitting/i.test(currentChat()?.messages.at(-1)?.text||'')&&!currentChat()?.pendingClarification)intent={type:'clarify',message:'Which two connected windows should I place side by side?',clarification:{kind:'desktop-split'}};
  let continuing=false;
  if(pending&&((pending.kind==='timer'&&intent.type==='timer')||(pending.kind==='desktop-split'&&intent.type==='desktop-split')||(pending.kind==='desktop-position'&&intent.type==='desktop-position')))continuing=true;
  // "Which player?" answered with "Spotify": join it with the original request (and a song named earlier).
  if(pending?.kind==='player'){const joined=playerFollowup(pending.slots?.request,text,currentChat()?.messages||[]);if(joined){continuing=true;intent=joined;}}
  // Remember the player the person chooses, so "play Drake" doesn't ask every time. Naming a player always wins.
  let playerNote='';
  {const remembered=rememberPlayer({text,intent,answeredPlayer:continuing&&pending?.kind==='player',preferred:db.settings.preferredPlayer,messages:currentChat()?.messages||[]});
    if(remembered.preferred!==db.settings.preferredPlayer){db.settings.preferredPlayer=remembered.preferred;save();}
    intent=remembered.intent;playerNote=remembered.note;}
  // A short spoken command that only sounds like one is asked about, never run; “yes” runs it (CAT-A454).
  if(source==='voice'&&!write&&!pending&&!later&&intent.type==='ai'&&!intent.fromClipboard&&!intent.fromScreen&&!intent.fromDocument&&!intent.fromTasks&&!intent.fromDeliverable){const meant=require('./core/did-you-mean.cjs'),guess=meant.didYouMean(text,{apps:(startIndex.entries||[]).map(entry=>entry.name)});if(guess)intent=meant.question(guess.command,text);}
  if(meaningMissed&&require('./core/meaning.cjs').explains(meaningMissed,intent,{interpret:interpretRequest}))learnYes({heard:meaningMissed.text,command:text});
  meaningMissed=null;takenAs='';
  // Your own words (CAT-A639): taught in one sentence, then they work typed or spoken.
  if(!write&&!pending&&!later&&!agentPlan&&intent.type==='ai'&&!intent.fromClipboard&&!intent.fromScreen&&!intent.fromDocument&&!intent.fromTasks&&!intent.fromDeliverable){
    const lesson=myVoice.teach(text,{interpret:interpretRequest}),mine=!lesson&&myVoice.taughtWay(text,db.settings.myVoice,interpretRequest);
    if(lesson){if(lesson.entry&&privateActive())intent={type:'calculation',result:'I don’t learn anything in private mode. Turn it off and teach me again.'};
      else{if(lesson.entry)persistField('settings',{...db.settings,myVoice:myVoice.remember(db.settings.myVoice,lesson.entry)});intent={type:'calculation',result:lesson.message};}}
    else if(mine)intent=interpretRequest(mine,{messages:[]});
  }
  // The same action said in other words (CAT-A636): compared on this PC, run when sure, asked about when only likely.
  if(!write&&!pending&&!later&&!agentPlan&&intent.type==='ai'&&!intent.fromClipboard&&!intent.fromScreen&&!intent.fromDocument&&!intent.fromTasks&&!intent.fromDeliverable&&!cloudWaiting(text)&&meaning&&meaningModel.ready()){
    const hit=await meaning.match(text,{apps:(startIndex.entries||[]).map(entry=>entry.name)});
    const understood=hit&&interpretRequest(hit.command,{messages:[]});
    // A near match must not drop the app the person named (“In Edge, zoom in the page”, CAT-A681).
    if(understood&&!['ai','blocked','clarify'].includes(understood.type)&&!/^in [a-z0-9 ]{2,20},/i.test(text.trim())){
      if(hit.near)meaningMissed={text,command:hit.command,at:Date.now()};
      // A task the person's free AI can carry out goes to it unless the match is sure: a question would only be in the way.
      else if(!hit.act&&db.settings.cloudActions!==false&&freeCloud?.usable()===true&&!['local','manual'].includes(normalizeMode(db.settings.routeMode))&&require('./core/cloud-actions.cjs').cloudGoal(text,intent,{writing:writingRequest(text)})){}
      else if(hit.act){intent=understood;takenAs=`\n(I took that as “${hit.command}”.)`;}
      else intent=require('./core/did-you-mean.cjs').question(hit.command,text);
    }
  }
  if(!continuing&&pending?.kind==='meant'){const answer=require('./core/did-you-mean.cjs').answerTo(text);if(answer){continuing=true;intent=answer==='yes'?interpretRequest(pending.slots.command,{messages:[]}):{type:'cancel'};if(answer==='yes')learnYes(pending.slots);}}
  if(!continuing&&pending&&pending.kind!=='player'&&pending.kind!=='meant'&&!intent.fromClipboard&&!intent.fromScreen&&!intent.fromDocument&&!intent.fromTasks&&!intent.fromDeliverable&&(intent.type==='ai'||pending.kind==='note')&&!/^(?:what|who|why|how|explain|tell me|τι |ποιος|γιατι|πως |εξηγησε)/i.test(text.normalize('NFD').replace(/[\u0300-\u036f]/g,''))){
    continuing=true;
    if(pending.kind==='desktop-split'){const resolution=resolveSplit(pending,text,desktopBridge?.snapshot().windows||[]);intent=resolution.intent||{type:'clarify',message:resolution.question,clarification:{kind:'desktop-split',slots:resolution.slots,needsWindowAccess:resolution.needsWindowAccess}};}
    else if(pending.kind==='desktop-position'){
      const resolution=resolveNamedPosition(pending.slots?.requested,text,desktopBridge?.snapshot().windows||[]);
      intent=resolution.intent||{type:'clarify',message:resolution.question,clarification:{kind:'desktop-position',slots:resolution.slots,needsWindowAccess:resolution.needsWindowAccess}};
    }
    // “Remind me to call mum.” “When?” “At five.” (CAT-A418)
    else if(pending.kind==='timer'&&pending.slots?.reminder){intent=require('./core/remind-moment.cjs').answerWhen(text,pending.slots.reminder,words=>interpretRequest(words,{messages:[]}))||{type:'clarify',message:`I didn’t catch the time. ${pending.question.replace(/^I didn’t catch the time\. /,'')}`,clarification:{kind:'timer',slots:{reminder:pending.slots.reminder}}};intent=await reminderThis(text,intent);}
    else if(pending.kind==='timer'){let candidate=parseIntent('Set a timer for '+text);if(candidate.type!=='timer'&&pending.slots?.alarm)candidate=parseIntent('Set an alarm for '+text);intent=candidate.type==='timer'?candidate:{type:'clarify',message:pending.question,clarification:{kind:'timer',...(pending.slots?.alarm?{slots:{alarm:true}}:{})}};}
    else if(pending.kind==='note')intent={type:'note',text};
    else if(pending.kind==='open'){
      const candidate=parseOpenTarget(text);
      if(candidate)intent=candidate;
      else{
        continuing=false;
        intent=interpretRequest(text,{messages:scope?currentChat()?.messages:[]});
      }
    }
    else intent={type:'clarify',message:pending.question+' Reply with the complete command you want me to run.',clarification:{kind:'command'}};
  }
  if(admissionSignal?.aborted)throw new Error('Task cancelled.');
  if(runtime.controller)throw new Error('A task is running. Cancel it first.');
  if(reviewId!==null)requireVoiceReview(reviewId);
  const route=routeMetadata(intent,gateway.snapshot());
  const taskId=saved?.id||(continuing?pending.taskId:randomUUID()),started=performance.now();
  const chat=currentChat(),previousPaused=chat.pausedClarification;
  activeTaskId=taskId;
  try{
    if(pending&&!continuing){chat.pausedClarification=pending;chat.pendingClarification=null;}
    addMessage('user',intent.type==='calendar'&&intent.url?'(Your private calendar link, hidden)':text,intent.type,{source,utteranceId});
  }catch(error){
    if(pending&&!continuing){chat.pausedClarification=previousPaused;chat.pendingClarification=pending;}
    activeTaskId=null;
    actionDiagnostics?.record(taskId,{stage:'finished',outcome:'failed',reason:'persistence'});
    throw error;
  }
  if(voicePreview&&(voicePreview.id===reviewId||voicePreview.id===utteranceId))voicePreview=null;
  const activationEpoch=voiceEpoch;
  voicePhase=voicePreview?'review':'wake';voiceNotice='';runtime.activity=intent.type;runtime.visual=null;voice?.send({type:'pause'});
  followUpMessageId=null;
  // tallyAs: set by cloud actions, so a request the cloud AI worked out is never shown or counted as done without AI.
  let taskOutcome='failed',traceOutcome,stopReason,tallyAs;
  // A Greek (or Greeklish) request gets its local result in Greek when the reply is a known one.
  const replyGreek=typeof text==='string'&&(/[\u0370-\u03ff]/.test(text)||!!fromGreeklish(text));
  const traced=outcome=>{traceOutcome=outcome.evidence?.state;if(replyGreek&&outcome&&typeof outcome.message==='string')outcome.message=toGreek(outcome.message);return outcome;};
  const trace=data=>actionDiagnostics?.record(taskId,data);
  const policies=extensionPolicy?.peek(scope).policies||{};
  const view=extensionCatalog({access:folderAccess?.peek(scope),browser:browserBridge?.snapshot(),desktop:desktopBridge?.snapshot()});
  const activeExtensions=new Set(view.filter(item=>['available','connected'].includes(item.status)).map(item=>item.id));
  const available=describeActions().filter(tool=>policies[tool.id]!=='blocked'&&activeExtensions.has(tool.extension)).map(tool=>tool.id);
  const steps=intent.type==='plan'?intent.steps:route.route==='local'?[intent]:[];
  const taskActions=steps.map((step,index)=>{
    const {title,risk}=actionContract(step.type);
    const folder=step.folder&&/^[a-f0-9-]{36}$/i.test(step.folder)?'Connected folder':step.folder;
    const target=step.type==='app'?appNames[step.target]:folder||
      (step.url?new URL(step.url).hostname:step.type==='search'?'Google Search':
        step.type==='timer'?step.label||`${step.seconds/60%1===0?step.seconds/60+' minutes':step.seconds+' seconds'}`:'');
    const previous=saved?.completed[index];
    return {title,risk,target,earlier:previous?(previous.result.evidence||{}):null};
  });
  trace({stage:'planned',...route,source:learned?'shortcut':source,available,
    ...(route.route==='local'?{tool:actionContract(intent.type).id}:{}),
    model:route.model==='local-text'?localTextModel.identifier:route.model==='cloud'?(route.quality==='high'?'cloud-advanced':'cloud-text'):undefined});
  broadcast();
  try{const taskResult=await runtime.run(async signal=>{
    // What no local rule can do, the person's own free AI may work out step by step in the app in front (CAT-A501).
    // Typed plans, copied or screen text, documents, Local only, Manual and private mode never come here.
    if(!write&&!agentPlan&&source!=='schedule'&&process.platform==='win32'&&desktopBridge&&!selectedFile&&!require('./core/free-eligibility.cjs').originsOf(intent).length){
      const last=currentChat().messages.slice(0,-1).at(-1);
      if(intent.topic==='mend-step')return complete(await mendStep(signal),'window');
      const want=require('./core/shop.cjs').parseShop(text);
      if(want){const reply=await runShop(want,{text,signal,scope,taskId,source});if(reply){if(reply.evidence)traceOutcome=reply.evidence.state;return {...complete(reply.message,'website'),...reply};}}
      const shown=require('./core/show-once.cjs').parseShowOnce(text);
      if(shown){const reply=await watchAndLearn(shown.name,signal);if(reply.evidence)traceOutcome=reply.evidence.state;return {...complete(reply.message,'window'),...reply};}
      {const rows=require('./core/row-entry.cjs').parse(text);
        if(rows==='start'||rows==='go'&&rowsWaiting&&Date.now()-rowsWaiting.at<300000){takenAs='';const reply=await runRows(rows==='go',{signal,scope,taskId});if(reply.evidence)traceOutcome=reply.evidence.state;return {...complete(reply.message,'window'),...reply};}}
      if(require('./core/blind-fill.cjs').parse(text)){const reply=await runBlindFill({signal,scope,taskId});if(reply.evidence)traceOutcome=reply.evidence.state;return {...complete(reply.message,'window'),...reply};}
      const taskLib=require('./core/learned-moves.cjs'),steps=taskLib.again(db.settings.learnedMoves,text,Date.now(),taskLib.wantsCopied(text)&&!privateActive()?await clip.readText():'')||taskLib.chain(db.settings.learnedMoves,text);
      if(!steps&&taskLib.wantsCopied(text))return complete('Do it once for one of them first (I learn it), copy the list, then say this again. I take up to 100 lines, the first column of each.','window');
      if(steps){takenAs='';const reply=await runChain(steps,{signal,scope,taskId,source});if(reply.evidence)traceOutcome=reply.evidence.state;return {...complete(reply.message,'window'),...reply};}
      // Two things on two halves of the screen needs no AI (CAT-A552).
      const sides=require('./core/side-by-side.cjs'),pair=sides.parse(text);
      if(pair&&['ai','clarify','blocked'].includes(intent.type)&&permissions.policies.search!=='blocked'){runtime.set('executing','Putting them side by side…');
        const reply=await sides.open({pair,signal,urls:[pair.left,pair.right].filter(Boolean).map(p=>sides.url(p,w=>interpretRequest(w,{messages:[]}))),exe:process.platform==='win32'&&!smokeMode?sides.findBrowser():null,
          start:(exe,args)=>{require('node:child_process').spawn(exe,args,{detached:true,stdio:'ignore'}).unref();},openExternal:async u=>{if(!smokeMode)await shell.openExternal(u);},
          host:systemHost,talbyPid:process.pid,wait:ms=>new Promise(r=>setTimeout(r,ms))});
        traceOutcome=reply.evidence.state;return {...complete(reply.message,'window'),...reply};}
      const taught=require('./core/learned-moves.cjs'),mine=taught.named(db.settings.learnedMoves,text)||(['ai','blocked','clarify'].includes(intent.type)&&!cloudWaiting(text)&&!writingRequest(text)?taught.knows(db.settings.learnedMoves,text):null);
      const goal=cloudWaiting(text)?.goal||mine?.goal||require('./core/cloud-actions.cjs').cloudGoal(text,intent,{smart:freeCloud?.usable()===true||ownUp(),writing:writingRequest(text),afterAnswer:last?.role==='assistant'&&['ai','ai-local'].includes(last.kind)&&Date.now()-last.time<600000});
      // The AI has the last word (CAT-A676): before Talby asks a canned question or refuses, it decides whether this is a task.
      const unsure=intent.type==='clarify'||intent.type==='blocked'&&['unsupported-action','incomplete-workflow','integration-unavailable'].includes(intent.reason);
      const maybe=!goal&&(intent.type==='ai'||unsure&&!/\b(?:timer|alarm|remind|reminder|note|calendar|volume|shut ?down|restart|delete|remove|erase|wipe|pay|buy|password)\w*\b/i.test(text))&&!writingRequest(text)&&(freeCloud?.usable()===true||ownUp())&&db.settings.cloudActions===true&&require('./core/cloud-actions.cjs').mayBeTask(text);
      const reply=(goal||maybe)&&await cloudAction(goal||text.trim(),{maybe,text,wentAhead,again:cloudAgain,signal,scope,taskId,find:intent.type==='numbers'?intent.query:null,source,mine});
      if(!reply&&goal&&intent.type==='ai'&&require('./core/meaning.cjs').directedWorkflow(goal)){
        const message='I couldn’t start that workflow. Check the target window and Cloud Actions settings. Nothing was changed.';
        return {...complete(message,'window'),message,evidence:{state:'unchanged',method:'local-state'}};
      }
      // With no AI of any kind, a task still has a way through: show it once, and it is learned (CAT-A562).
      if(!reply&&goal&&intent.type==='ai'&&freeCloud?.usable()!==true&&!ownUp()&&localEngine()?.installed()!==true&&!['local','manual'].includes(normalizeMode(db.settings.routeMode))&&!writingRequest(text)&&require('./core/cloud-actions.cjs').looksLikeDoing(goal)){
        const message=require('./core/cloud-actions.cjs').SHOW_ME;return {...complete(message,'window'),message,evidence:{state:'unchanged',method:'local-state'}};}
      if(reply&&mine&&!mine.reworded&&reply.evidence?.state==='verified'){const habit=require('./core/learned-moves.cjs').followed(db.settings.taskPairs,lastTask,mine.alias);lastTask={alias:mine.alias,at:Date.now()};
        persistField('settings',{...db.settings,taskPairs:habit.pairs});if(habit.offer)reply.message+=`\n\n_You often do “${habit.offer[0]}” and then “${habit.offer[1]}”. Say “${habit.offer[0]}, then ${habit.offer[1]}” to do both at once._`;}
      if(reply){tallyAs=reply.used||null;delete reply.used;if(reply.evidence)traceOutcome=reply.evidence.state;return {...complete(reply.message,'window'),...reply};}
    }
    if(intent.type==='blocked')throw Object.assign(new Error(intent.message+(process.platform==='win32'&&freeCloud?.snapshot().connected===false&&!['local','manual'].includes(normalizeMode(db.settings.routeMode))&&db.settings.cloudActions!==false&&require('./core/cloud-actions.cjs').cloudGoal(text,intent)?' Turning on Talby’s on-device AI lets me work out the steps in the app in front.':'')+(['unsupported-action','incomplete-workflow','integration-unavailable'].includes(intent.reason)&&text.length<=120?`\n\nAnother way: say “search the web for how to ${text.trim().replace(/[.!?“”"]+/g,'')}”.`:'')),{reason:intent.reason,notStarted:true});
    if(intent.type==='calculation'){
      if(intent.error)throw Object.assign(new Error(intent.error),{reason:'validation',notStarted:true});
      traceOutcome='answered';
      return complete(intent.result,'calculation');
    }
    if(intent.type==='preference'){if(!scope||!personalMemory)throw new Error('Personal memory is not available for this profile.');await personalMemory.setPreference(scope,intent.key,intent.value);return complete('Remembered on this device. You can change or undo this in Personal memory.','memory');}
    if(intent.type==='help'&&intent.topic==='forget-style'){if(!db.settings.writingStyle)return complete('There’s no saved writing style to forget.');forgetWritingStyle();return complete(db.settings.writingStyle?'Talby couldn’t forget your writing style. Try again from Settings.':'Your writing style is forgotten. Write mode goes back to a neutral style.');}
    if(intent.type==='help'&&intent.topic==='problem'){
      if(intent.op==='clear'){persistField('problems',[]);return complete('The problem notes are cleared.','answer');}
      if(intent.op==='copy'){
        if(!db.problems?.length)return complete('There are no problem notes yet. When something goes wrong, say “That didn’t work” right after it.','answer');
        const os=require('node:os');let username='';try{username=os.userInfo().username;}catch{}
        await clip.writeText(feedback.redact(problemNotes.report(db.problems,{version:app.getVersion(),os:os.release()}),{home:os.homedir(),username}));
        return complete(`Copied ${db.problems.length===1?'1 problem':db.problems.length+' problems'}. It holds what you asked and what I answered, so read it before you send it. Nothing was sent.`,'answer');
      }
      const next=problemNotes.add(db.problems,problemNotes.lastExchange(currentChat()?.messages));
      if(!next)return complete('There’s nothing before this to note. Say it right after something goes wrong.','answer');
      persistField('problems',next);
      const why=require('./core/receipts.cjs').explainFailure(actionDiagnostics?.events||[]);
      return complete(`Noted on this PC.${why.startsWith('Nothing')?'':' '+why}\n\nSay “Copy the problem report” when you want to send your notes.`,'answer');
    }
    if(intent.type==='help'&&['privacy-glass','kept-local','learning-log','why-answer'].includes(intent.topic)){const t=require('./core/transparency.cjs');return complete(intent.topic==='why-answer'?t.provenance(currentChat()?.messages):intent.topic==='privacy-glass'?t.privacyGlass(snapshot()):intent.topic==='kept-local'?t.keptLocal(db.chats)+'\n\n'+wentOnline.lines(db.online):t.learningLog(db.chats,db.settings.dictationDictionary),'answer');}
    if(intent.type==='help'&&intent.topic&&intent.topic.startsWith('bookmark-')){const sb=require('./core/spoken-bookmarks.cjs');const list=sb.cleanBookmarks(db.settings.spokenBookmarks);
      if(intent.topic==='bookmark-save'){const win=await rememberedWindow(signal)();let url=null;
        if(win&&sb.BROWSERS.has(String(win.app||'').toLowerCase().replace(/\.exe$/,''))){try{const now=Date.now();url=sb.pageFor(win.title,(await readHistory({from:now-6*3600000,to:now+60000})).pages);}catch{}}
        const mark=sb.makeBookmark({window:win,name:intent.name,url});persistField('settings',{...db.settings,spokenBookmarks:sb.addBookmark(list,mark)});
        const cue=sb.cueWord(mark);
        return {...complete(`Saved “${mark.name||mark.title}” from ${mark.app}${mark.url?' with its web address':''}. Say “Where was that ${cue} thing?” to bring it back.`,'memory'),evidence:{state:'verified',method:'local-state'}};}
      if(intent.topic==='bookmark-clear'){if(!list.length)return complete('There’s nothing saved to forget.','answer');persistField('settings',{...db.settings,spokenBookmarks:[]});return {...complete(`Forgot ${list.length===1?'the one thing':`all ${list.length} things`} you asked me to remember. Say “Undo that” to bring them back.`,'memory'),evidence:{state:'verified',method:'local-state'}};}
      if(intent.topic==='bookmark-list'){if(!list.length)return complete('You haven’t saved anything yet. In any app, say “Remember this” and I’ll keep your place.','answer');return complete(list.slice(-8).reverse().map((b,i)=>`${i+1}. ${sb.describe(b)}`).join('\n')+(list.length>8?`\n…and ${list.length-8} older.`:''),'answer');}
      const hits=sb.findBookmarks(list,intent.query);
      if(!hits.length){const lf=require('./core/lost-found.cjs');const recent=(await lf.readRecent({dir:recentItemsDir()})).filter(f=>sb.findBookmarks([{title:f.name,app:'',at:f.time}],intent.query).length).slice(0,3);
        if(recent.length){lostFoundPick={items:recent,at:Date.now()};return complete(`Nothing you saved matches “${intent.query}”, but Windows’ recent files do:\n${recent.map((f,i)=>`${i+1}. ${f.name} · ${clockTime(f.time,{weekday:'short'})}`).join('\n')}\n\nSay “Open the first one” to open it.`,'answer');}
        return complete(`Nothing you saved matches “${intent.query}”.`+(list.length?` You have ${list.length} saved; say “Show my saved places” to see them.`:' Next time, say “Remember this” in any app and I’ll keep your place.'),'answer');}
      const b=hits[0];
      if(b.url){await shell.openExternal(b.url);return {...complete(`Opened ${sb.describe(b)}.`,'website'),evidence:{state:'handoff',method:'shell-open'}};}
      try{const r=await dispatchLocal({type:'window',op:'focus',app:b.title.slice(0,60)},signal);if(r?.evidence?.state==='verified'||r?.evidence?.state==='handoff')return {...complete(`Back to ${sb.describe(b)}.`,'window'),evidence:r.evidence};}catch(error){if(signal?.aborted)throw error;}
      return complete(`Found ${sb.describe(b)}, but that window isn’t open any more.`+(hits.length>1?` Also saved: ${hits.slice(1,3).map(x=>`“${x.name||x.title}”`).join(', ')}.`:''),'answer');}
    // “Test yourself”: a fixed set of look-only requests, run for real on this PC.
    if(intent.type==='help'&&intent.topic==='self-test'){const st=require('./core/self-test.cjs');runtime.set('executing','Testing what I can do on this PC…');return complete(st.report(await st.run({interpret:words=>interpretRequest(words,{messages:[]}),execute:step=>executeLocal(step,signal)})),'answer');}
    if(intent.type==='help'&&intent.topic==='self-check'){if(typeof runSelfCheck!=='function')throw Object.assign(new Error('Talby is still starting. Ask again in a moment.'),{notStarted:true});return complete(selfCheck.toSpoken(runSelfCheck()),'answer');}
    if(intent.type==='help'&&intent.topic==='mic-doctor'){
      const doctor=require('./core/mic-doctor.cjs');
      if(inputTest||screenLocked||suspended||closing)return complete('The microphone check isn’t available right now. Try again in a moment.','answer');
      const restart=db.settings.voiceEnabled;voice.disable();inputTest={};
      try{
        const measured=await voice.compareInputs({onListening:()=>{try{runtime.set('listening','Say one full sentence now. Every microphone is listening…');}catch{}}});
        const result=doctor.verdict(measured.results,{current:db.settings.microphone||'',defaultIndex:measured.defaultIndex});
        if(result.switchTo!==null){db.settings.microphone=String(result.switchTo);save();}
        return {...complete(result.message,'answer'),evidence:{method:'mic-doctor',compared:measured.results.length,switched:result.switchTo!==null}};
      }catch(error){return complete(error?.message||'I couldn’t compare the microphones. Try again.','answer');}
      finally{inputTest=null;if(restart&&db.settings.voiceEnabled&&!screenLocked&&!suspended&&!closing)voice.enable();broadcast();}
    }
    if(intent.type==='help'&&intent.topic==='voice-replay'){
      const heard=require('./core/voice-heard.cjs');let replay=null;
      try{replay=await voice.replay();}catch{}
      if(replay&&main&&!main.isDestroyed()){try{main.webContents.send('talby:replay',{pcm:new Uint8Array(replay.pcm.buffer,replay.pcm.byteOffset,replay.pcm.byteLength),rate:replay.rate});}catch{}}
      return {...complete(heard.replayMessage(replay),'answer'),evidence:{method:'voice-replay',played:!!replay}};
    }
    if(intent.type==='help'&&intent.topic==='voice-wrong')return complete(require('./core/voice-heard.cjs').wrongMessage(db.chats,text),'answer');
    if(intent.type==='help'&&intent.topic==='voice-heard')return complete(require('./core/voice-heard.cjs').heardMessage(db.chats),'answer');
    if(intent.type==='help'&&/^crash-(?:send|show|delete)$/.test(intent.topic)){
      const crash=require('./core/crash-log.cjs'),entries=crashLog().read().entries;
      if(!entries.length)return {...complete('There’s no crash report on this PC. Talby hasn’t stopped unexpectedly in the last 30 days.','answer'),evidence:{state:'unchanged',method:'local-state'}};
      if(intent.topic==='crash-delete'){crashLog().clear();return {...complete(`Deleted the crash report (${entries.length} record${entries.length===1?'':'s'}). Nothing had been sent.`,'answer'),evidence:{state:'verified',method:'local-state'}};}
      const text=crash.reportText(entries);
      if(intent.topic==='crash-show')return {...complete(`This is everything in the crash report. It has no conversations, files or audio, and names and folders are hidden:\n\n${text}`,'answer'),evidence:{state:'verified',method:'local-state'}};
      const config=releaseConfig().feedback||{},report=feedbackReport({message:`Talby stopped unexpectedly.\n\n${text}`,includeDetails:false});
      const link=feedback.mailtoLink(config.email||'librys2026@gmail.com',report);
      if(!link)return {...complete('I couldn’t prepare the email. Say “Show the crash report” to copy the details instead.','answer'),evidence:{state:'unchanged',method:'local-state'}};
      if(smokeMode)return {...complete('Your email app would open now with the crash report for you to read before sending.','answer'),evidence:{state:'verified',method:'local-state'}};
      await shell.openExternal(link);
      return {...complete('Your email app is open with the crash report filled in. Read it, then press Send if you’re happy with it. Talby itself sends nothing.','answer'),evidence:{state:'verified',method:'local-state'}};
    }
    if(intent.type==='help'&&intent.topic==='my-voice')return {...complete(myVoice.myVoiceMessage(db.settings.myVoice),'answer'),evidence:{state:'verified',method:'local-state'}};
    if(intent.type==='help'&&intent.topic==='my-voice-forget'){const n=(db.settings.myVoice||[]).length;lostVoice=null;if(n)persistField('settings',{...db.settings,myVoice:[]});return {...complete(n?'Done. I’ve forgotten how you say things and start fresh.':'There was nothing to forget yet.','answer'),evidence:{state:n?'verified':'unchanged',method:'local-state'}};}
    if(intent.type==='help'&&intent.topic==='voice-forget'){try{voice.forgetReplays();}catch{}if((db.settings.myVoice||[]).length)persistField('settings',{...db.settings,myVoice:[]});const n=require('./core/voice-heard.cjs').forgetVoice(db.chats);save();broadcast();return {...complete(n?`Forgot ${n} voice request${n===1?'':'s'}. Typed messages and my answers stay.`:'There were no voice requests to forget.','answer'),evidence:{state:n?'verified':'unchanged',method:'local-state'}};}
    if(intent.type==='help'&&intent.topic==='lost-found'){const lf=require('./core/lost-found.cjs');const recent=await lf.readRecent({dir:recentItemsDir()});const r=lf.lostFound({chats:db.chats,recent,when:intent.when,what:intent.what});lostFoundPick=r.items.length?{items:r.items,at:Date.now()}:null;return complete(r.message,'answer');}
    if(intent.type==='help'&&intent.topic==='reminder-open'){const {about}=thisDue;
      if(about.url){await shell.openExternal(about.url);return {...complete(`Opened “${about.name}” in your browser.`,'website'),evidence:{state:'handoff',method:'browser-url-handoff'}};}
      lostFoundPick={items:[about],at:Date.now()};intent={type:'help',topic:'lost-found-open',index:0};}
    if(intent.type==='help'&&intent.topic==='lost-found-open'){const item=lostFoundPick?.items?.[intent.index];if(!item)throw Object.assign(new Error(`There’s no number ${intent.index+1} in that list.`),{notStarted:true});
      const lf=require('./core/lost-found.cjs');let target='';try{target=shell.readShortcutLink(item.link).target||'';}catch{}
      if(!target||!fs.existsSync(target)||!(item.folder?fs.statSync(target).isDirectory():lf.REOPEN.has(path.extname(target).toLowerCase())))throw Object.assign(new Error(`“${item.name}” isn’t there any more. It may have been moved, renamed or deleted.`),{notStarted:true});
      const failed=await shell.openPath(target);if(failed)throw Object.assign(new Error(`Windows couldn’t open “${item.name}”: ${failed}`),{notStarted:true});
      return {...complete(`Opened “${item.name}”.`,'file'),evidence:{state:'handoff',method:'shell-open'}};}
    if(intent.type==='help'&&intent.topic==='guide'){guideAsk={op:intent.op,at:Date.now()};if(intent.op==='open')void showMain();return {...complete(intent.op==='open'?'Here’s your guide.':'Done.','answer'),evidence:{state:'verified',method:'local-state'}};}
    if(intent.type==='help'&&(intent.topic==='point-answer'||intent.topic==='note-answer')){if(intent.read)readAloud(intent.read,{full:true});return complete(intent.message,'answer');}
    if(intent.type==='help'&&intent.topic==='eject'){runtime.set('executing',intent.ask?'Looking at your drives…':'Ejecting it…');return complete(await require('./core/eject.cjs').runEject(intent,{run:require('./core/pc-info.cjs').runTool,signal}),'answer');}
    if(intent.type==='help'&&intent.topic==='work-again'){const lf=require('./core/lost-found.cjs');runtime.set('executing','Opening your work…');
      const r=await lf.openWork(await lf.readRecent({dir:recentItemsDir()}),{when:intent.when,target:f=>{try{const at=shell.readShortcutLink(f.link).target||'';return lf.REOPEN.has(path.extname(at).toLowerCase())&&fs.existsSync(at)?at:'';}catch{return '';}},open:at=>shell.openPath(at)});
      lostFoundPick={items:r.items,at:Date.now()};return {...complete(r.message,'file'),evidence:{state:'handoff',method:'shell-open'}};}
    if(intent.type==='help'&&intent.topic==='spell-that')return complete(require('./core/say-again.cjs').spellMessage(lastAnswerText()),'calculation');
    if(intent.type==='help'&&intent.topic==='check-that'){const so=require('./core/second-opinion.cjs'),last=so.lastExchange(currentChat()?.messages);
      if(!last)return complete('There’s no AI answer to check yet. Ask me something first.','answer');
      if(!ownUp())return complete('Checking needs a second AI. Open “Understand much more (free)” in Settings, connect one, then say check that.','answer');
      runtime.set('thinking','Asking a second AI…');return complete(so.report(await ownAccounts().act(so.messages(last.question,last.answer),signal)),'answer');}
    if(intent.type==='help'&&intent.topic==='my-question')return complete(require('./core/say-again.cjs').myQuestion(currentChat()?.messages),'answer');
    if(intent.type==='help'&&intent.topic==='find-mouse')return complete(findMouse(),'answer');
    if(intent.type==='help'&&intent.topic==='desk-time'){deskLook();return complete(deskTime.message(),'answer');}
    if(intent.type==='help'&&intent.topic==='start-up'){const up=require('./core/start-up.cjs');
      // A copy run from the source has no program file of its own to start. The self-test uses its own entry and removes it.
      if(!app.isPackaged&&!smokeMode)return complete('This copy of Talby isn’t installed, so Windows can’t start it. The installed Talby can.','answer');
      return complete(up.startUpMessage(intent.op,up.loginItem(app,smokeMode?{name:'Talby self-test'}:{})),'answer');}
    if(intent.type==='help'&&intent.topic==='rules')return complete(await rulesRequest(intent,signal),'answer');
    if(intent.type==='help'&&intent.topic==='situation'){runtime.set('executing',intent.op==='end'?'Putting things back…':'Getting things ready…');return complete(intent.op==='end'?await endSituation(signal)||'There was nothing for me to put back.':await startSituation(intent,signal),'answer');}
    if(intent.type==='help'&&intent.topic==='close-day')return complete(require('./core/personal-context.cjs').closeDay({tasks:db.tasks,timers:db.timers,reminders:db.reminders}),'answer');
    if(intent.type==='help'&&intent.topic==='how-i-knew')return complete(require('./core/personal-context.cjs').explain(moments()),'answer');
    if(intent.type==='help'&&intent.topic==='pick-up')return complete('I don’t have a last session to reopen yet. Open a few apps or sites and I’ll remember them for next time.','answer');
    // Email glance (T7, core/imap-mail.cjs): read-only unread senders and subjects over IMAP with an app password kept encrypted on this PC.
    if(intent.type==='help'&&intent.topic&&intent.topic.startsWith('mail-')){const imap=require('./core/imap-mail.cjs'),store=mailStore();
      if(intent.topic==='mail-disconnect'){await store.write('');sources.forget('mail');return complete('Disconnected. Your email app password was erased from this PC. You may also delete it in your provider’s security settings.','answer');}
      if(intent.topic==='mail-connect'){
        const address=intent.address;if(!address||!imap.hostFor(address))return complete(address?'Talby knows Gmail, Outlook, Yahoo and iCloud addresses. '+imap.CONNECT_HELP:imap.CONNECT_HELP,'answer');
        const password=String(await clip.readText().catch(()=>'')||'').replace(/\s+/g,'');
        if(password.length<8||password.length>100)return complete('Copy your app password first, then say it again. '+imap.CONNECT_HELP,'answer');
        runtime.set('executing','Checking your mailbox…');
        try{await imap.unread({address,password,limit:1});}catch(e){return complete('Your mail provider did not accept that sign-in: '+plainError(e)+' Nothing was saved. '+imap.CONNECT_HELP,'answer');}
        await store.write(JSON.stringify({address,password}));sources.forget('mail');try{await clip.clear();}catch{}shoreAdd('rule','Email glance connected for '+address.replace(/^(.).*(@.*)$/,'$1…$2')+' (read-only).','You connected it.');
        return complete('Connected. Talby stored your app password encrypted on this PC and cleared your clipboard. Ask “Any unread email?” any time. It only reads senders, subjects and dates.','answer');}
      let saved=null;try{saved=JSON.parse(await store.read()||'null');}catch{}
      if(!saved?.address)return complete('Email isn’t connected yet. '+imap.CONNECT_HELP,'answer');
      runtime.set('executing','Checking your inbox…');
      try{return complete(imap.describe(await imap.unread({address:saved.address,password:saved.password,limit:5})),'answer');}
      catch(e){return complete('Talby couldn’t read your inbox: '+plainError(e)+' Your email stayed untouched.','answer');}}
    // Tolby (V3, core/tolby.cjs): notices what you might have missed, from what Talby already keeps on this PC.
    if(intent.type==='help'&&intent.topic&&intent.topic.startsWith('tolby-')){const tolby=require('./core/tolby.cjs');const level=tolby.normalizeLevel(db.settings.tolby);
      if(intent.topic==='tolby-next'){const sig=await tolbySignals(signal,{need:['calendar'],wait:1000}),note=lateNote(sig.late);return complete(require('./core/tolby-next.cjs').nextUp({now:new Date(),events:sig.events,reminders:db.reminders,timers:db.timers,tasks:db.tasks,name:db.settings.tolbyName||'Tolby'}).text+(note?' '+note:''),'answer');}
      if(intent.topic==='tolby-brief'){runtime.set('executing',intent.kind==='wrap'?'Tolby is wrapping up your day…':'Tolby is putting your brief together…');return complete(await runTolbyRoutine(intent.kind,{signal,wait:2000}),'answer');}
      if(intent.topic==='tolby-week')return complete(require('./core/week-recap.cjs').weekRecap({tasks:db.tasks,shoreLog:db.settings.shoreLog||[],stats:db.settings.nudgeStats,name:db.settings.tolbyName||'Tolby'}),'answer');
      if(intent.topic==='tolby-about')return complete(tolby.ABOUT+' Right now it’s set to '+(level==='execute'?'act with your OK':level)+'.','answer');
      if(intent.topic==='tolby-cloud'){
        if(!gateway||!gateway.snapshot().signedIn)return complete('Sign in to your Talby account first. Tolby working while your PC is off '+(require('./core/launch.cjs').PREMIUM_OFFERED?'is part of Premium.':'isn’t available yet.'),'answer');
        if(intent.on){try{const r=await syncTolbyCloud({force:true});persistField('settings',{...db.settings,tolbyCloud:true});syncCloudTimer();shoreAdd('rule','Tolby now works while your PC is off ('+r.jobs+' watch'+(r.jobs===1?'':'es')+').','You turned it on.');
            return complete(`Done: ${db.settings.tolbyName||'Tolby'} will keep ${r.jobs?r.jobs+' watch'+(r.jobs===1?'':'es'):'your future watches'} going in Talby’s cloud while your PC is off and tell you what it found when you are back. Only the page addresses and your price rules are sent, never your files, screen or conversations. Say “Stop Tolby working while my PC is off” to erase them from the cloud.`,'answer');}
          catch(e){return complete(e.status===402?'Tolby working while your PC is off '+(require('./core/launch.cjs').PREMIUM_OFFERED?'is part of Premium. Open Account & plan to see it.':'isn’t available yet. Nothing was sent.'):e.message||'Talby couldn’t reach its cloud, so nothing was sent.','answer');}}
        try{await gateway.authorized('/v1/tolby/clear',{});}catch{}
        cloudPushed='';persistField('settings',{...db.settings,tolbyCloud:false});syncCloudTimer();shoreAdd('rule','Tolby stopped working while your PC is off; the cloud copy was erased.','You turned it off.');
        return complete('Stopped. Your watches now run only while Talby is open, and the copy in the cloud was erased.','answer');}
      if(intent.topic==='tolby-cloud-status'){return complete(db.settings.tolbyCloud?'Cloud Tolby is on: your page, price and phrase watches, and scheduled weather or news questions, keep running in Talby’s cloud while your PC is off. Say “Show Tolby’s log” to see what it found.':'Cloud Tolby is off. It is part of Premium: say “Let Tolby keep working while my PC is off” to turn it on.','answer');}
      if(intent.topic==='tolby-log'){return complete(shoreLog.render(db.settings.shoreLog,{name:db.settings.tolbyName||'Tolby'}),'answer');}
      if(intent.topic==='tolby-log-clear'){persistField('settings',{...db.settings,shoreLog:[],lastSession:null});sessionTrail.items=[];return complete('Tolby’s log and the remembered last session are erased.','answer');}
      if(intent.topic==='tolby-rule'){const np=require('./core/nudge-policy.cjs'),cur=(db.settings.tolbyMuted||[]).filter(k=>np.KINDS[k]),next=intent.mute?[...new Set([...cur,intent.kind])]:cur.filter(k=>k!==intent.kind);persistField('settings',{...db.settings,tolbyMuted:next});shoreAdd('rule',(intent.mute?'Stopped mentioning ':'Mention again: ')+np.KINDS[intent.kind]+'.','You told '+(db.settings.tolbyName||'Tolby')+' so.');tolbyCache=null;momentsCache=null;broadcast();return complete(intent.mute?`Rule saved: ${db.settings.tolbyName||'Tolby'} won’t bring up ${np.KINDS[intent.kind]} on its own. Asking “What did I miss?” still shows them. Say “Tell me about ${np.KINDS[intent.kind]} again” to undo.`:`Rule removed: ${np.KINDS[intent.kind]} can come up again.`,'answer');}
      if(intent.topic==='tolby-habits'){const name=db.settings.tolbyName||'Tolby';
        persistField('settings',{...db.settings,...(intent.op==='forget'?{tolbyHabits:{}}:{tolbyHabitsOff:intent.op==='off'})});shoreAdd('rule',intent.op==='forget'?'Forgot app habits':intent.op==='off'?'App suggestions off':'App suggestions on','You asked.');
        return complete(intent.op==='forget'?`${name} forgot which apps you open and when. It starts counting again from your next open. Say “${name}, stop suggesting apps” to turn it off.`:intent.op==='off'?`${name} won't suggest apps by habit anymore, and keeps no new counts. Say “${name}, suggest apps again” to bring it back.`:`${name} will suggest apps you usually open at this hour. Say “${name}, forget my habits” any time to wipe the counts.`,'answer');}
      if(intent.topic==='tolby-brief-skip'){const agent=require('./core/tolby-agent.cjs'),cur=(db.settings.tolbyBriefSkip||[]).filter(k=>agent.BRIEF_PARTS[k]),next=intent.skip?[...new Set([...cur,intent.part])]:cur.filter(k=>k!==intent.part),name=db.settings.tolbyName||'Tolby';
        persistField('settings',{...db.settings,tolbyBriefSkip:next});shoreAdd('rule',(intent.skip?'Left out of the brief: ':'Back in the brief: ')+agent.BRIEF_PARTS[intent.part],'You asked.');
        return complete(intent.skip?`${name} will leave ${agent.BRIEF_PARTS[intent.part]} out of your brief. Say “Put ${agent.BRIEF_PARTS[intent.part]} back in my brief” to bring it back.`:`${agent.BRIEF_PARTS[intent.part]} is back in your brief.`,'answer');}
      if(intent.topic==='tolby-held'){const policy=require('./core/nudge-policy.cjs'),name=db.settings.tolbyName||'Tolby',items=heldBack.day===policy.dayKey(Date.now())?[...heldBack.items.values()]:[];
        return complete(policy.describeHeld(items,name),'answer');}
      if(intent.topic==='tolby-quiet'){const np=require('./core/nudge-policy.cjs'),name=db.settings.tolbyName||'Tolby';persistField('settings',{...db.settings,tolbyQuietUntil:intent.until||0});shoreAdd('rule',intent.until?'Quiet until '+np.clockOf(intent.until):'Quiet time ended','You asked.');
        return complete(intent.until?`${name} will hold its nudges until ${np.clockOf(intent.until)}. “What did I miss?” still shows everything, and “${name}, you can talk again” ends it.`:`${name} can speak up again.`,'answer');}
      if(intent.topic==='tolby-arrival'){const name=db.settings.tolbyName||'Tolby';persistField('settings',{...db.settings,tolbyArriveOff:intent.off===true});return complete(intent.off?`${name} won't offer your brief when you arrive in the morning. Say “${name}, turn on the morning hello” to bring it back.`:`${name} will offer your brief the first time you wake or unlock the PC each morning.`,'answer');}
      if(intent.topic==='tolby-intro'){persistField('settings',{...db.settings,tolbyIntroSeen:true});return complete(require('./core/tolby-intro.cjs').introText(db.settings.tolbyName||'Tolby'),'answer');}
      if(intent.topic==='tolby-knows')return complete(require('./core/tolby-knows.cjs').describeKnows({name:db.settings.tolbyName||'Tolby',settings:db.settings,screenMoments:screenMemory.view().count,topics:db.schedules.filter(x=>x.kind==='topic').map(x=>x.topic)}),'answer');
      if(intent.topic==='tolby-topic-waiting')return complete(require('./core/tolby-topics.cjs').describeWaiting(db.schedules.filter(x=>x.kind==='topic').map(x=>({topic:x.topic,waiting:db.watchState[x.id]?.waiting||[]})),{name:db.settings.tolbyName||'Tolby'}),'answer');
      if(intent.topic==='tolby-rules'){const np=require('./core/nudge-policy.cjs');return complete(np.describeRules({level,quietUntil:db.settings.tolbyQuietUntil||0,muted:db.settings.tolbyMuted||[],stats:db.settings.nudgeStats,name:db.settings.tolbyName||'Tolby'}),'answer');}
      if(intent.topic==='tolby-feedback'){const policy=require('./core/nudge-policy.cjs');if(!lastOffer)return complete('Tolby hasn’t told you anything I can adjust yet.','answer');persistField('settings',{...db.settings,nudgeStats:policy.mark(db.settings.nudgeStats,lastOffer.id,intent.useful)});const nowMs=Date.now();if(!intent.useful){recentDismissals=[...recentDismissals.filter(t=>nowMs-t<30*60000),nowMs];}shoreAdd('feedback',(intent.useful?'You said this was useful: ':'You said this was not useful: ')+lastOffer.text,'It changes how often Tolby says this kind of thing.');tolbyCache=null;momentsCache=null;broadcast();return complete(intent.useful?'Noted: Tolby will say more things like that.':`Noted: Tolby will say fewer things like that${policy.muted(policy.cleanStats(db.settings.nudgeStats),policy.kindOf(lastOffer.id))?' and has stopped mentioning this kind on its own. It still answers “What did I miss?”':''}.`+(!intent.useful&&recentDismissals.length>=2&&!((db.settings.tolbyQuietUntil||0)>nowMs)?` ${db.settings.tolbyName||'Tolby'} can be quiet for a while. Say “${db.settings.tolbyName||'Tolby'}, quiet for 2 hours”.`:''),'answer');}
      if(intent.topic==='tolby-why'){const policy=require('./core/nudge-policy.cjs');return complete(policy.explain({finding:lastOffer,stats:db.settings.nudgeStats,shown:nudgeShown,context:{fullscreen:quietCache.fullscreen,inMeeting:quietCache.inMeeting,quietUntil:db.settings.tolbyQuietUntil||0,focusUntil:focusUntil()}}),'answer');}
      if(intent.topic==='tolby-name'){const nm=intent.name;persistField('settings',{...db.settings,tolbyName:nm,tolbyTone:db.settings.tolbyTone||tolby.toneFor(nm)});shoreAdd('name','You named your Tolby '+nm+'.','');broadcast();return complete(`Your Tolby is now ${nm}. It will use that name when it speaks up, and Pip, its sandpiper, stands beside it. Say “Make ${nm} blue” to change its colour.`,'answer');}
      if(intent.topic==='tolby-tone'){persistField('settings',{...db.settings,tolbyTone:intent.tone});broadcast();return complete(`Done: ${db.settings.tolbyName||'Tolby'} is now ${({sand:'sandy',sky:'blue',moss:'green',rose:'pink',violet:'violet'})[intent.tone]}.`,'answer');}
      if(intent.topic==='tolby-level'){persistField('settings',{...db.settings,tolby:intent.level});syncEventTimer();tolbyOffer=null;tolbyCache=null;momentsCache=null;broadcast();return complete(tolby.LEVEL_TEXT[intent.level],'answer');}
      if(intent.topic==='tolby-dismiss'){if(intent.which==='reset'){persistField('settings',{...db.settings,tolbyDismissed:[]});return complete('Tolby will show everything again.','answer');}
        const f=tolbyOffer&&Date.now()-tolbyOffer.at<tolby.OFFER_TTL?tolbyOffer.shown[intent.which-1]:null;if(!f)return complete('Ask “What did I miss?” first, then say “Tolby, forget number 1”.','answer');
        persistField('settings',{...db.settings,tolbyDismissed:[...(db.settings.tolbyDismissed||[]).filter(id=>id!==f.id),f.id].slice(-100)});return complete('Tolby won’t mention “'+f.text.slice(0,80)+'” again. Say “Tolby, forget what you dismissed” to undo this.','answer');}
      if(intent.topic==='tolby-do'){const pick=tolby.pickSteps(tolbyOffer,intent.which);if(pick.error)return complete(pick.error,'answer');tolbyOffer=null;
        // Each step runs afterwards as an ordinary request, in your chat, with every usual check and “undo that”.
        const queue=pick.steps.map(x=>x.request);runtime.once('settled',async()=>{let ok=0;for(const text of queue){try{for(let w=0;w<100&&(commandPending||runtime.controller);w++)await new Promise(r=>setTimeout(r,50)); // “settled” fires before the command that caused it has finished, so wait for it to be truly idle
          await command(text,{source:'text'});ok++;}catch(error){addMessage('assistant','Tolby couldn’t do “'+text+'”: '+error.message,'error');}}if(ok)addMessage('assistant',`${db.settings.tolbyName||'Tolby'}’s tidy-up is done: ${ok} step${ok===1?'':'s'}. “Undo that” takes back the last one.`,'answer');});
        return complete('Doing '+(queue.length===1?'it':'these '+queue.length)+' now: '+queue.map(t=>'“'+t+'”').join(', ')+'.','answer');}
      // “I’m back” also puts back what “Be right back” changed (CAT-A388), while Tolby looks at what was missed.
      const back=db.settings.situation&&/\bback\b/i.test(text)?endSituation(signal).catch(error=>{signal.throwIfAborted();return 'I couldn’t put everything back: '+error.message;}):null,welcome=async()=>{const said=back&&await back;return said?'Welcome back. '+said+'\n\n':'';};
      if(level==='off')return complete(back?(await welcome()).trim():tolby.report([],{level}).text,'answer');
      runtime.set('executing','Tolby is looking…');const signals=await tolbySignals(signal,{need:['calendar','disk','downloads'],wait:1200}),missing=lateNote(signals.late);
      const r=tolby.report(tolbyFindings(signals),{level,dismissed:db.settings.tolbyDismissed||[],calendarConnected:signals.calendarConnected,calendarRead:!signals.late.includes('calendar'),looked:{disk:!!signals.disk,downloads:!!signals.downloads}});
      tolbyOffer={at:Date.now(),level,steps:r.steps,shown:r.shown};return complete(await welcome()+r.text+(missing?'\n'+missing:''),'answer');}
    if(intent.type==='help'&&intent.topic==='command-mode'){const view=dictationView();return complete(dictation.active?`Dictation stops when you press ${view.shortcut||'its shortcut'} again. Talby then listens for requests as usual.`:'You’re already in command mode: just type or speak a request. Dictation only runs in other apps, from its shortcut.');}
    if(intent.type==='help'&&intent.topic==='dictation'){
      const view=dictationView();
      if(!view.enabled)return complete('Dictation is turned off. Turn it on in Settings, then press its shortcut in the app where you want the words.');
      if(!view.shortcut)return complete('Dictation types into the app you are using, but its shortcut could not be registered on this PC. Another app may be using Ctrl+Shift+D and Ctrl+Alt+D.');
      return complete(`Click where you want the words, then press ${view.shortcut} and speak. Press it again to stop. Talby types into the app in front, so starting from here would type into Talby itself.`);
    }
    if(intent.type==='help'&&intent.topic==='typing'){
      if(voiceCaptureAutomatic){voiceEpoch++;voice?.send({type:'cancel'});voicePhase=voicePreview?'review':'wake';voiceCaptureAutomatic=false;voiceSessionToken=null;}
      followupSession.clear();await showMain();
      if(main&&!main.isDestroyed())main.webContents.executeJavaScript('document.getElementById("command")?.focus()').catch(()=>{});
      return complete(/[\u0370-\u03ff]/.test(text)?'Γράψε το αίτημά σου στο πλαίσιο. Το μικρόφωνο σε περιμένει όποτε το θελήσεις.':'Go ahead and type in the box. The microphone is still there whenever you want it.');
    }
    if(intent.type==='help'&&intent.topic==='chrome'){
      return complete('Open Access & extensions in Talby and turn on Chrome access. This opens Talby Chrome, where I can search, read a page, or save it as a PDF. “Search in Chrome” opens results in your regular Chrome.');
    }
    if(intent.type==='help')return complete('Here are the commands I can run locally:\n\n'+capabilities.map(c=>c.title+' — “'+c.example+'”').join('\n')+'\n\nFile tools ask you to choose a file or save location. Timers and reminders need Talby running; missed reminders appear when you reopen it. On-device AI answers short questions without sign-in. Cloud accounts are optional when that service is available.');
    // A file preview or comparison was already computed locally from the connected folder.
    if(intent.type==='document-result')return {...complete(intent.result.message,intent.result.kind),...intent.result};
    if(intent.type==='clarify'){
      const detail=intent.clarification||{kind:'command'};let question=intent.message,slots={...(detail?.requested?{requested:detail.requested}:{}),...(detail?.slots||{})},needsWindowAccess=detail.needsWindowAccess===true;
      if(detail?.kind==='desktop-split'){
        if(detail.currentLeft){try{const index=await desktopBridge.currentIndex(signal),window=desktopBridge.snapshot().windows.find(w=>w.index===index&&(w.mode==='manage'||w.mode==='control'));if(window)slots={left:{index:window.index,id:window.id}};}catch{}}
        const resolution=resolveSplit({slots},'',desktopBridge?.snapshot().windows||[]);if(resolution.intent){const result=traced(await executeLocal(resolution.intent,signal));return {...complete(result.message,result.kind),...result};}question=resolution.question;slots=resolution.slots;needsWindowAccess=resolution.needsWindowAccess===true;
      }
      if(detail)setQuestion(currentChat(),{scope,taskId,kind:detail.kind,question,slots,needsWindowAccess});
      const result=complete(question,'clarification');if(currentChat().pendingClarification){currentChat().pendingClarification.messageId=result.messageId;save();}showPill();return {...result,awaitingClarification:!!detail};
    }
    if(intent.type==='plan'){
      const journal=scope?workflowHistory:null,prior=saved?.completed||[];
      const permissions=await extensionPolicy.view(scope);
      if(journal&&!saved)await journal.begin(scope,conversationId,{id:taskId,request:text,steps:intent.steps});
      if(journal&&canResume({status:'checkpoint',completed:prior,steps:intent.steps})){pausableWorkflow={id:taskId,requested:false};syncHandsOff();}
      let result;
      try{
        result=await runPlan(intent.steps,async(step,stepSignal,index,prepared,mark)=>{
          runtime.activity=step.type;if(agentPlan){agentPlans.progress(agentPlan.id,index+1);broadcast();}runtime.step(index+1,intent.steps.length);runtime.set('executing',`Step ${index+1} of ${intent.steps.length}…`);
          const outcome=await executeLocal(step,stepSignal,mark,prepared,index);
          runtime.step(index+1,intent.steps.length,true);
          return outcome;
        },signal,async(step,stepSignal,index)=>{
          if(policyTools(step).some(tool=>permissions.policies[tool]==='blocked')){
            trace({stage:'error',tool:actionContract(step.type).id,reason:'permission',outcome:'denied'});
            throw new Error('This action is blocked in Extensions');
          }
          try{
            const prepared=await prepareLocal(step,stepSignal);
            if(step.type==='keys'&&intent.steps[index-1]?.type==='app')
              prepared.expectedApp=intent.steps[index-1].target;
            runtime.actionStage(index,{stage:'target',target:prepared.target?.label});
            return prepared;
          }catch(error){const reason=failureReason(error,'precondition',stepSignal);trace({stage:'error',tool:actionContract(step.type).id,reason,outcome:stepSignal?.aborted?'cancelled':reason==='permission'?'denied':'failed'});throw error;}
        },{
          completed:prior,
          prepareDispatch:true,
          before:journal?index=>journal.startStep(scope,conversationId,taskId,index):null,
          release:journal?index=>journal.releaseStep(scope,conversationId,taskId,index):null,
          after:journal?async(index,outcome)=>{
            try{await journal.finishStep(scope,conversationId,taskId,index,outcome);}
            catch{throw Object.assign(new Error(`Talby could not save the checkpoint after step ${index+1}. Check its result before running it again. Remaining actions were stopped.`),{mayHaveRun:true});}
          }:null,
          shouldPause:()=>pausableWorkflow?.requested===true
        });
      }finally{pausableWorkflow=null;syncHandsOff();if(agentPlan){agentPlans.finish(agentPlan.id,result||{failedStep:1});broadcast();}}
      const summary=result.completed.map(item=>`${item.step}. ${item.result.message}`).join('\n');
      if(result.preflightFailed){
        runtime.actionStage(result.failedStep-1,{stage:'error',notStarted:true,reason:result.needsInput?'needs-input':'precondition'});
        throw Object.assign(new Error(`Step ${result.failedStep} needs attention before this workflow can continue: ${result.error}. ${saved?'No new steps ran.':'No steps ran.'}`),{needsInput:result.needsInput,reason:'precondition'});
      }
      if(result.failedStep){
        if(result.completed.length)traceOutcome='partial';
        const latest=journal?await journal.latest(scope,conversationId).catch(()=>null):null;
        const recovery=latest?.id===taskId&&canResume(latest)?' Use Workflow history to continue from the saved step.':'';
        const reason=result.error.replace(/\.+$/,'');
        const message=`${summary?summary+'\n\n':''}Stopped at step ${result.failedStep}: ${reason}. No later steps ran.${recovery}`;
        throw Object.assign(new Error(message),{needsInput:result.needsInput===true,mayHaveRun:result.mayHaveRun===true||result.completed.length>0,cancelled:result.cancelled===true});
      }
      if(result.paused)return {...complete(summary+'\n\nWorkflow paused at a saved checkpoint. Use Workflow history or type “Resume workflow” to continue.','plan'),awaitingClarification:true};
      const partial=result.completed.some(item=>item.result.evidence?.state==='partial');
      const handoff=result.completed.some(item=>item.result.evidence?.state==='handoff');
      traceOutcome=partial?'partial':handoff?'handoff':'verified';
      return {...complete(summary,'plan'),committed:result.cancelledAfterLast===true,commitMessage:'All steps returned before cancellation completed.'};
    }
    if(route.route==='local'){const result=traced(await executeLocal(intent,signal));if(playerNote&&typeof result.message==='string')result.message+=playerNote;runtime.visual=result.visual||null;return {...complete(result.message,result.kind),...result};}
    // Ollama may have started after Talby; look again before choosing an engine.
    if(ollamaWanted()&&ollama&&!ollama.installed())await ollama.refresh(signal).catch(()=>{});
    // Model-proposed plan: only for action-shaped requests, validated against the
    // action registry, and shown for review. Running it uses the ordinary plan path.
    if(!intent.fromClipboard&&!intent.fromScreen&&!intent.fromDocument&&!intent.fromTasks&&!intent.fromDeliverable&&!intent.fromWrite&&explicitAction(intent.text)&&!writingRequest(intent.text)){
      const planChoice=planRoute(gateway.snapshot(),{mode:db.settings.routeMode,manualRoute:db.settings.manualRoute,localReady:localEngine()?.installed()===true,localWarm:localWarm()});
      let steps=null;
      for(const proposer of planChoice.order){
        runtime.set('thinking','Working out the steps…');
        const raw=proposer==='local'
          ?await localEngine().propose(intent.text,{catalog:compactCatalog(),schema:proposalSchema(),signal}).catch(error=>{if(signal.aborted)throw error;return null;})
          :await gateway.propose(intent.text,signal,{catalog:compactCatalog(),types:proposalSchema().properties.steps.items.properties.type.enum,mode:planChoice.mode,route:planChoice.route,correlationId:taskId,sessionId:usageSessionId,
              onRoute:route=>recordCloudUsage(publicRouting(route),taskId,'cloud_plan')}).catch(error=>{if(signal.aborted)throw error;return null;});
        signal.throwIfAborted();steps=parseProposal(raw);
        // A clear "no listed action fits" is an answer; only a failed proposal asks the next model.
        if(steps||noActionFits(raw))break;
      }
      if(steps){const plan=agentPlans.create(steps,{scope,conversationId:db.active,text:intent.text});broadcast();
        return {...complete('Here is what I would do. Review the steps, then choose Run or Cancel.\n'+plan.steps.map((step,i)=>(i+1)+'. '+step.label).join('\n'),'plan'),plan};}
    }
    const answerChoice=answerRoute(intent.text,gateway.snapshot(),{mode:db.settings.routeMode,manualRoute:db.settings.manualRoute,localReady:localEngine()?.installed()===true,localWarm:localWarm()});
    // A request about copied text carries everything it needs, so earlier turns only slow it down.
    const history=intent.fromWrite||intent.fromClipboard||intent.selfContained?[]:currentChat().messages.slice(0,-1).filter(m=>['ai','ai-local'].includes(m.kind));
    // The person's own free cloud AI: only for general, non-personal questions that are hard or that
    // no on-device AI can answer, never in
    // Local only or Manual, and never when Talby's own cloud already answers.
    const freeCheck=freeEligibility({text:intent.text,history:cloudHistory(history),hard:isHardRequest(intent.text),localAvailable:localEngine()?.installed()===true,fromClipboard:intent.fromClipboard===true,fromDocument:intent.fromDocument===true||intent.fromWrite===true,hasFile:Boolean(selectedFile),origins:require('./core/free-eligibility.cjs').originsOf(intent)});
    const useFree=useFreeCloud({usable:freeCloud?.usable()===true,mode:normalizeMode(db.settings.routeMode),answerChoice,check:freeCheck});
    // No AI on this PC: Talby still answers a plain "what is" or "who is" from Wikipedia itself (CAT-A466).
    const topic=answerChoice.route==='blocked'&&!useFree&&!intent.deliver&&!intent.fromClipboard&&!intent.fromDocument&&!write&&normalizeMode(db.settings.routeMode)==='auto'?require('./core/look-it-up.cjs').topicOf(intent.text):'';
    if(topic){const found=await require('./core/look-it-up.cjs').lookItUp(topic,{ask:intent.text,fetch:(url,options)=>net.fetch(url,options),signal}).catch(()=>{signal.throwIfAborted();throw Object.assign(new Error('Wikipedia couldn’t be reached just now. Try again in a minute, or turn on Talby’s on-device AI to answer it on this PC.'),{reason:'lookup-offline',notStarted:true});});if(found)return complete(found,'research');}
    if(answerChoice.route==='blocked'&&!useFree)throw Object.assign(new Error(intent.deliver?`Writing the content of a ${DELIVERABLE_FORMATS[intent.deliver.format]||'file'} needs AI, and none is available right now. ${answerChoice.message}`:answerChoice.message),{reason:answerChoice.reason,notStarted:true});
    // Free AI is connected but this request must stay on this PC: say why, instead of the generic setup hint.
    if(!useFree&&!intent.deliver&&answerChoice.model!=='cloud'&&freeCloud?.usable()===true&&localEngine()?.installed()!==true&&!['empty','simple-request','too-long'].includes(freeCheck.reason))
      throw Object.assign(new Error('This looks personal or uses something from this PC, so Talby keeps it off the cloud. Turn on on-device AI in Account & plan (a one-time 2.5 GB download) to answer it privately here.'),{reason:'free-ai-private-'+freeCheck.reason,notStarted:true});
    // A document request with no AI ready says what is missing for the document, not the generic setup hint.
    if(intent.deliver&&!useFree&&answerChoice.model!=='cloud'&&localEngine()?.installed()!==true)throw Object.assign(new Error(`Writing the content of a ${DELIVERABLE_FORMATS[intent.deliver.format]||'file'} needs AI, and none is available right now. Turn on on-device AI in Account & plan (a one-time 2.5 GB download), then ask again.`),{reason:'deliverable-needs-ai',notStarted:true});
    runtime.set('thinking',answerChoice.model==='cloud'?(answerChoice.quality==='high'?'Thinking this through carefully…':'Asking cloud AI…'):'Thinking it through…');
    let cloudRoute=null;let answer,kind='ai-local',streamMessage=null;
    let patchTimer=null;
    // A spoken question gets its answer spoken from the first finished sentence, not after the last one.
    let live=null;if(source==='voice'&&speaksAnswers()&&!write&&!intent.deliver&&!intent.fromWrite&&!intent.listShape&&languageOf(intent.text)==='en')startLiveSpeech().then(ready=>{if(ready&&!signal.aborted&&!liveSpeech)live=liveSpeech=ready;}).catch(()=>{}); // The question never waits for this.
    signal.addEventListener('abort',()=>live?.abandon(),{once:true});
    const onText=text=>{
      if(signal.aborted)return;text=englishReply(text);firstWordAt??=performance.now();live?.feed(text);
      if(!streamMessage){streamMessage=addMessage('assistant',text,'ai-local',{status:'streaming'});broadcast();return;}
      streamMessage.text=text;streamMessage.updatedAt=Date.now();streamMessage.revision++;
      if(patchTimer!==null)return;
      patchTimer=setTimeout(()=>{
        patchTimer=null;
        if(signal.aborted||closing||streamMessage.status!=='streaming')return;
        for(const win of [main,pill])if(win&&!win.isDestroyed())win.webContents.send('talby:message',{...streamMessage});
      },32);
    };
    const localAnswer=async(fallbackReason)=>{
      try{const spoken=await localEngine().ask(intent.text,history,signal,{...personal?.preferences,facts:personal?.facts,late:(h=>h>=23||h<5)(new Date().getHours()),short:moments().short===true},onText,{taskId,sessionId:usageSessionId,cloudFallback:Boolean(fallbackReason),fallbackReason});noteLocalUse();return spoken;}
      catch(error){if(streamMessage){streamMessage.status='interrupted';streamMessage.revision++;streamMessage.updatedAt=Date.now();save();broadcast();if(error&&typeof error==='object')error.shownInterrupted=true;}throw error;}
      finally{clearTimeout(patchTimer);}
    };
    if(useFree){
      runtime.set('thinking','Asking free cloud AI…');
      try{
        const free=await freeCloud.ask(intent.text,cloudHistory(history),signal,onText);
        answer=free.answer;kind='ai';clearTimeout(patchTimer);
        cloudRoute=publicRouting({provider:'groq',model:free.model,label:free.label+' (free)',tier:'efficient',mode:answerChoice.mode,estimatedCostMicro:0,costStatus:'estimated'});
        recordCloudUsage(cloudRoute,taskId,'free_cloud_answer');trace({stage:'result',provider:'groq',model:free.model,reason:'free-cloud',outcome:'answered'});
      }catch(e){
        clearTimeout(patchTimer);
        // Words already shown stay, marked as interrupted; another model never finishes them.
        if(streamMessage){streamMessage.status='interrupted';streamMessage.revision++;streamMessage.updatedAt=Date.now();save();broadcast();if(e&&typeof e==='object')e.shownInterrupted=true;}
        if(signal.aborted||streamMessage)throw e;
        const why=typeof e?.code==='string'?e.code:'failed';
        if(!localEngine()?.installed())throw Object.assign(new Error((e?.message||'Free AI could not answer.')+' Set up on-device AI to keep going without limits.'),{reason:'free-ai-'+why,notStarted:true});
        trace({stage:'escalation',reason:'local-fallback',model:localTextModel.identifier});runtime.set('thinking','Continuing on your device…');answer=await localAnswer('free_cloud_'+why);
      }
    }
    else if(answerChoice.model==='cloud'){try{answer=await gateway.ask(intent.text,signal,{quality:answerChoice.quality,correlationId:taskId,sessionId:usageSessionId,
      mode:answerChoice.mode,route:answerChoice.manualRoute,history:cloudHistory(history),onText,
      onRoute:route=>{cloudRoute=publicRouting(route);recordCloudUsage(cloudRoute,taskId);trace({stage:'result',provider:route.provider,model:route.model,reason:route.escalated?'escalated':route.attempts>1?'provider-fallback':'provider-selected',outcome:'answered'});}
    });kind='ai';clearTimeout(patchTimer);}catch(e){
      clearTimeout(patchTimer);
      // Words already shown stay, marked as interrupted; another model never finishes them.
      if(streamMessage){streamMessage.status='interrupted';streamMessage.revision++;streamMessage.updatedAt=Date.now();save();broadcast();if(e&&typeof e==='object')e.shownInterrupted=true;}
      if(signal.aborted||streamMessage||!localEngine()?.installed()||!allowsOnDeviceFallback(e)||route.quality==='high')throw e;
      const fallbackReason=['quota','budget','free_capacity','capacity','unavailable','auth','rate','free_local'].includes(e?.code)?e.code:'cloud_failed';
      trace({stage:'escalation',reason:'local-fallback',model:localTextModel.identifier});runtime.set('thinking','Continuing with on-device AI…');answer=await localAnswer(fallbackReason);
    }}
    else{runtime.set('thinking',localWarm()?'Thinking on your device…':'Starting on-device AI…');answer=await localAnswer();}
    signal.throwIfAborted();if(intent.fromScreen&&typeof answer==='string')answer+=`\n\n_Read ${intent.fromScreen.words} words from your ${String(intent.fromScreen.app||'').replace(/\.exe$/i,'')||'window'} window on this PC. The picture was deleted; only these words were used._`;if(intent.fromClipboard)answer=unwrapAnswer(answer);if(intent.listShape==='bullets')answer=ensureBullets(answer);if(intent.sentenceLimit)answer=limitSentences(answer,intent.sentenceLimit);if(intent.planDraft&&!intent.planDraft.titles.some(t=>answer.toLowerCase().includes(t.toLowerCase())))answer=`Here’s a plan for next week from your tasks:\n\n${intent.planDraft.draft}`;if(intent.saveStyle)answer=storeWritingStyle(answer,intent.saveStyle.words);if(typeof intent.note==='string'&&intent.note)answer=`${answer}\n\n${intent.note}`;if(intent.deliver){runtime.set('executing','Saving the file…');answer=`${answer}\n\n${await saveDeliverable(intent.deliver,answer,signal)}`;}const answerMeta={route:kind==='ai'?'cloud':'local',...(kind==='ai-local'&&answerChoice.lowAccuracy?{lowAccuracy:true}:{}),...(kind==='ai'&&cloudRoute?{model:{label:cloudRoute.label,tier:cloudRoute.tier,escalated:cloudRoute.escalated}}:{})};
    lastRouting=kind==='ai'&&cloudRoute?{...cloudRoute,at:Date.now()}:{route:'local',label:localEngine()===ollama?ollama.label()+' on this PC':'On this PC',at:Date.now()};if(streamMessage){Object.assign(streamMessage,answerMeta);streamMessage.kind=kind;streamMessage.text=englishReply(answer);streamMessage.status='completed';streamMessage.revision++;streamMessage.updatedAt=Date.now();save();broadcast();return {message:answer,kind,messageId:streamMessage.id,...answerMeta};}const done=complete(answer,kind),stored=currentChat()?.messages.find(m=>m.id===done.messageId);if(stored){Object.assign(stored,answerMeta);save();}return {...done,...answerMeta};
  },{taskId,kind:['blocked','document-result'].includes(intent.type)?'task':intent.type,scope,conversationId:db.active,actions:taskActions});taskOutcome=taskResult.awaitingClarification?'waiting':'success';traceOutcome=traceOutcome||taskResult.evidence?.state||(taskOutcome==='waiting'?'waiting':intent.type==='ai'?'answered':'completed');if(continuing&&taskOutcome==='success'){currentChat().pendingClarification=null;save();broadcast();}return taskResult;}catch(e){e.commandAdmitted=true;if(e.cancelled===true||e.message==='Task cancelled.')taskOutcome='cancelled';else if(e.needsInput===true)taskOutcome='waiting';stopReason=e.reason||(intent.type==='ai'&&taskOutcome==='failed'?'provider-failure':failureReason(e,'execution'));traceOutcome=traceOutcome||(taskOutcome==='failed'&&e.mayHaveRun===true?'uncertain':taskOutcome);// An answer cut off mid-stream already shows its words marked as interrupted, so no second bubble repeats it.
    // N5: the same request failing twice gets a different way that works, not the same error again.
    const rescueTip=taskOutcome!=='cancelled'&&e.needsInput!==true&&typeof text==='string'?secondTry.fail(text,intent):null;
    if(e.shownInterrupted!==true)addMessage('assistant',e.message+(rescueTip?'\n\n'+rescueTip:''),e.needsInput===true?'action-needed':'error',require('./core/request-routing.cjs').needsAiSetup(e.reason)?{fix:'setup-ai'}:undefined);if(e.needsInput===true)showPill();broadcast();throw e;}
  finally{takenAs='';if(taskOutcome==='success')lastDoneIntent=intent;if(taskOutcome==='success'&&typeof text==='string')secondTry.succeed(text);if(taskOutcome==='success'&&source!=='schedule'){recentActions.note(intent);if(sessionTrail.note(intent)){try{persistField('settings',{...db.settings,lastSession:sessionSnapshot()});}catch{}}}if(taskOutcome==='success'&&learned?.name&&learned.name!=='Pick up where I left off')noteRoutineRun(learned.name);if(taskOutcome==='success')stampSpeed(enteredWall,performance.now()-entered,firstWordAt===null?null:firstWordAt-entered,intent.type==='ai',intent.type==='ai'?null:tallyAs==='cloud'?'cloud':['search','website','weather'].includes(intent.type)?'web':'pc');trace({stage:'finished',outcome:traceOutcome||taskOutcome,reason:stopReason,elapsedMs:performance.now()-started});latencyLog.record({kind:latencyKind(intent.type),route:intent.type==='ai'&&taskOutcome==='success'?(lastRouting?.provider==='groq'?'free':lastRouting?.route==='cloud'?'cloud':'local'):'none',source,ms:performance.now()-entered,firstWordMs:firstWordAt===null?null:firstWordAt-entered,outcome:taskOutcome});if(taskOutcome!=='waiting'&&scope&&personalMemory&&personal?.enabled&&!['preference','help','clarify','blocked','calculation'].includes(intent.type)){const writing=personalMemory.record(scope,{id:taskId,kind:intent.type==='ai'?'ai':'tool',outcome:intent.type==='ai'&&taskOutcome==='success'?'answered':taskOutcome,steps:intent.type==='plan'?intent.steps:[intent],shortcutId:learned?.id,durationMs:performance.now()-started,source:learned?'shortcut':source,category:taskOutcome==='failed'?(intent.type==='ai'?'inference':'tool'):taskOutcome==='cancelled'?'cancelled':null}).catch(()=>{memoryWarning='The task finished, but its learning signal could not be saved.';}).finally(()=>{memoryWrites.delete(writing);broadcast();});memoryWrites.add(writing);}activeTaskId=null;if(activationEpoch===voiceEpoch){voice?.send({type:'resume'});broadcast();}}
}
// The on-device engine for answers and plans. Ollama is used only when the person chose it
// and it is running with the chosen model; otherwise the built-in engine answers. Both run on this PC.
// Automatic (the default): the built-in engine when installed, otherwise an Ollama model
// already on this PC, so nothing has to be downloaded. An explicit choice is always honoured.
function ollamaWanted(){const choice=db.settings.localEngine;return choice==='ollama'||choice==='auto'&&!localAI?.installed();}
function localEngine(){
  const choice=db.settings.localEngine;
  if(choice==='ollama')return ollama?.installed()?ollama:localAI;
  if(choice==='auto'&&!localAI?.installed()&&ollama?.installed())return ollama;
  return localAI;
}
// On-device AI is brought up ahead of a question only when it was used within the last week.
const localHintFile=()=>path.join(app.getPath('userData'),'local-ai-last-use.json');
let lastLocalHint=0;
// Warm before you ask (N2): times of on-device AI questions only (no text), in userData.
const aiTimesFile=()=>path.join(app.getPath('userData'),'ai-times.json');let aiTimes=null;
function loadAiTimes(){if(aiTimes)return aiTimes;try{aiTimes=require('./core/warm-schedule.cjs').clean(JSON.parse(fs.readFileSync(aiTimesFile(),'utf8')));}catch{aiTimes=[];}return aiTimes;}
function noteAiTime(){const ws=require('./core/warm-schedule.cjs');const next=ws.record(loadAiTimes());if(next.length===aiTimes.length&&next.at(-1)===aiTimes.at(-1))return;aiTimes=next;fs.promises.writeFile(aiTimesFile(),JSON.stringify(aiTimes)).catch(()=>{});}
function predictedWarm(){try{if(closing||commandPending||runtime.controller)return false;if(!require('./core/warm-schedule.cjs').shouldWarm(loadAiTimes()))return false;return warmLocal();}catch{return false;}}
function noteLocalUse(){noteAiTime();if(Date.now()-lastLocalHint<3600000)return;lastLocalHint=Date.now();try{fs.writeFileSync(localHintFile(),JSON.stringify({at:lastLocalHint}));}catch{}}
function recentLocalUse(){try{const hint=JSON.parse(fs.readFileSync(localHintFile(),'utf8'));return Number.isFinite(hint.at)&&Date.now()-hint.at<7*86400000&&hint.at<=Date.now();}catch{return false;}}
// Starts the on-device engine in the background when a question may be coming (typing, push-to-talk).
function warmLocal(){
  const mode=normalizeMode(db.settings.routeMode);
  if(mode==='quality'&&gateway?.snapshot().signedIn)return false;
  const engine=localEngine();if(!engine||typeof engine.warm!=='function')return false;
  if(engine===ollama?!ollama.installed():!localAI?.installed())return false;
  engine.warm().catch(()=>{});return true;
}
function localWarm(){const engine=localEngine();return engine===ollama||engine?.state==='ready';}
function noActionFits(raw){try{const data=JSON.parse(raw);return Array.isArray(data?.steps)&&data.steps.length===0;}catch{return false;}}
// Only display and accounting fields from the gateway's routing report are kept.
function publicRouting(r){
  const n=v=>Number.isSafeInteger(v)&&v>=0?v:null;
  return {route:'cloud',provider:String(r?.provider||'').slice(0,20),model:String(r?.model||'').slice(0,120),label:String(r?.label||r?.model||'Cloud AI').slice(0,60),
    tier:r?.tier==='advanced'?'advanced':'efficient',escalated:r?.escalated===true,switched:r?.switched===true,mode:normalizeMode(r?.mode),
    tokens:r?.tokens?{input:n(r.tokens.input),output:n(r.tokens.output),cachedInput:n(r.tokens.cachedInput),cacheWrite:n(r.tokens.cacheWrite),reasoning:n(r.tokens.reasoning)}:null,
    estimatedCostMicro:n(r?.estimatedCostMicro),costStatus:r?.costStatus==='estimated'&&n(r?.estimatedCostMicro)!==null?'estimated':'unavailable'};
}
// Cloud answers are metered by the gateway; the desktop keeps its own copy of what
// the gateway reported, so the usage panel can show it without asking again.
function recordCloudUsage(r,taskId,feature='cloud_answer'){
  const usage=beginUsage(aiLedger,{task_id:taskId,session_id:usageSessionId,call_site:'desktop.'+feature,feature_or_workflow:feature,routing_reason:r.escalated?'escalated':r.mode,tool_call_count:0});
  if(!usage)return;
  const t=r.tokens||{};
  usage.attempt({timestamp_start:Date.now(),request_status:'success',provider:r.provider||'cloud',model:r.model||'unknown',
    usage:{input_tokens:t.input,cached_input_tokens:t.cachedInput,uncached_input_tokens:t.input!=null&&t.cachedInput!=null?t.input-t.cachedInput:null,cache_write_tokens:t.cacheWrite,output_tokens:t.output,reasoning_tokens:t.reasoning,total_tokens:t.input!=null&&t.output!=null?t.input+t.output:null},
    billing_currency:r.costStatus==='estimated'?'USD':null,estimated_cost:r.costStatus==='estimated'?r.estimatedCostMicro:null,price_lookup_status:r.costStatus==='estimated'?'estimated':'unavailable'});
  usage.finish('success');
}
async function prepareLocal(intent,signal){
    const scope=memoryScope();
    const resource=await prepareTarget(intent,{scope,folders:folderAccess,desktop:desktopBridge,browser:browserBridge,signal});
    if(intent.type==='app'){
      resource.app=await windowsApps.prepare(intent.target,undefined,signal);
      resource.target={label:appNames[intent.target],resourceId:intent.target,mode:'launch'};
    }
    if(['website','search'].includes(intent.type)&&intent.browser==='chrome'){
      const url=intent.type==='search'?(intent.lucky?luckyURL(intent.query,intent.site):intent.site?siteSearchURL(intent.site,intent.query):chromeSearchURL(intent.query)):intent.url;
      resource.app=await windowsApps.prepare('chrome',url,signal);
      resource.target={label:'Google Chrome',resourceId:'chrome',url,mode:'launch'};
    }
    return resource;
}
// “Watch me” (CAT-A518): the person does it once; the pressed controls become a task that runs with no AI.
async function watchAndLearn(name,signal){
  const once=require('./core/show-once.cjs'),moves=require('./core/learned-moves.cjs'),nothing=message=>({message,evidence:{state:'unchanged',method:'local-state'}});
  if(privateActive())return nothing('Private mode is on, so I don’t watch or keep anything.');
  if(!name||name.length<2||name.length>40)return nothing('Give it a short name first, for example “Watch me, call it export PDF”.');
  // Controls and the words shown, since a result is often only a line of text.
  const look=async()=>{try{const s=await desktopBridge.listFront({talbyPid:process.pid,popups:true,signal});return {...s,texts:s.window?(await desktopBridge.contextFront(s.window.handle,{signal})).texts:[]};}
    catch(error){if(signal.aborted)throw error;return {window:null,items:[],texts:[]};}};
  const before=await look(),refused=require('./core/cloud-actions.cjs').refusal(before.window);if(refused)return nothing(refused.replace(/, and nothing was sent|and nothing was sent\./,'.'));
  runtime.set('executing','Watching. Click through it; I stop when you pause.');
  const steps=await desktopBridge.watchClicks({talbyPid:process.pid,signal});
  const made=once.movesFrom(steps);if(made.error)return nothing(made.error);
  await new Promise(r=>setTimeout(r,200));
  const after=await look(),expect=once.proofFrom(before,after);
  if(!expect)return nothing('I couldn’t see anything change, so I couldn’t check it later and didn’t keep it.');
  const list=moves.teach(db.settings.learnedMoves,{name,app:made.app,expect,moves:made.moves});
  if(!list)return nothing('One of those steps isn’t something I can repeat safely, so I didn’t keep it.');
  persistField('settings',{...db.settings,learnedMoves:list});
  keepMap(appMap.note(db.settings.appMap,made.app,made.moves.map(x=>x.do==='click'?x:null)));
  return {message:`Learned “${name}” from watching you:\n\n${made.moves.map((m,i)=>`${i+1}. ${m.do==='double'?'Double-click':m.do==='right'?'Right-click':'Click'} “${m.name}”`).join('\n')}\n\n_Say “${name}” to run it. No AI, nothing sent._`,evidence:{state:'verified',method:'local-state'}};
}
// Which AI plans the steps (CAT-A516). It remembers for the whole session who has been answering.
const aiRouter=require('./core/ai-router.cjs').createRouter();
// Cloud actions (CAT-A501): the loop, its checks and its words live in core/cloud-actions.cjs. Here it gets eyes, hands and the free AI.
// Returns null when this can't or may not run, so the request goes on the usual way.
// The person's own free accounts (CAT-A534). Unused when cloud actions are off, or Local, Manual or private mode.
let ownLink=null,pickup=null;
const ownAccounts=()=>ownLink||(ownLink=require('./core/own-accounts.cjs').createAccounts({usage:()=>beginUsage(aiLedger,{session_id:usageSessionId,call_site:'desktop.cloud_action',feature_or_workflow:'cloud_action',routing_reason:'own_account'}),store:secureFile({file:path.join(app.getPath('userData'),'own-ai.enc'),safeStorage,unavailable:'Secure storage is unavailable on this computer, so nothing was connected.'}),changed:()=>broadcast()}));
const ownUp=()=>!smokeMode&&db.settings.cloudActions!==false&&!privateActive()&&!['local','manual'].includes(normalizeMode(db.settings.routeMode))&&ownAccounts().usable();
// After “Get my key”, a copied Groq key is picked up by itself. Its shape is unmistakable, and watching ends in three minutes.
function watchForKey(id){
  clearInterval(pickup);const p=require('./core/own-accounts.cjs').PROVIDERS[id];if(!p?.pickup)return;
  const until=Date.now()+180000,before=clip.readText();
  pickup=setInterval(async()=>{const text=(await clip.readText()).trim();if(Date.now()>until)return clearInterval(pickup);if(text===(await before).trim()||!p.key.test(text))return;clearInterval(pickup);ownAccounts().connect(id,text).then(()=>{clipboard.clear();}).catch(()=>{});},1000);
  pickup.unref?.();
}
// The task just done, kept only until the next request, so “undo that” means it (CAT-A588).
let lastCloud=null;
async function cloudAction(goal,{text,wentAhead,again,signal,scope,taskId,find=null,source='text',mine=null,maybe=false}){
  const ca=require('./core/cloud-actions.cjs'),moves=require('./core/learned-moves.cjs'),{personalReason}=require('./core/free-eligibility.cjs');
  const waiting=cloudWaiting(text);cloudPause=null;lastGoAhead=null;
  // “Show me how to …” presses nothing, so the model on this PC may plan it when the cloud can't or mayn't: nothing leaves.
  const showing=waiting?.run?.show===true||Boolean(ca.parseShow(waiting?.request||text));
  const cloudOff=['local','manual'].includes(normalizeMode(db.settings.routeMode))||db.settings.cloudActions===false;
  if(privateActive())return null;
  // Personal words such as “my calendar” are part of an order; passwords, numbers, addresses and paths never leave.
  if(['secret','account-number','number-sequence','email-address','file-path'].includes(personalReason(goal)))return null;
  if((waiting?.kind==='picture'||waiting?.kind==='spot')&&wentAhead&&!cloudOff&&db.settings.cloudActions===true){
    if(waiting.kind==='picture'){persistField('settings',{...db.settings,cloudPictures:true});return pointByPicture(text,goal,waiting.window,signal);}
    const front=await desktopBridge.foregroundWindow({signal});
    if(front?.handle!==waiting.window.handle||JSON.stringify(front.bounds)!==JSON.stringify(waiting.window.bounds))return {message:'The window changed, so I didn’t press anything. Say it again if you still want it.',evidence:{state:'unchanged',method:'local-state'}};
    hideNumbers();await desktopBridge.clickPoint({x:waiting.spot.x,y:waiting.spot.y,handle:front.handle},{talbyPid:process.pid,signal});
    return {used:'cloud',message:'Pressed the marked spot. I can’t read what it did, so please have a look.',evidence:{state:'handoff',method:'ocr-click'}};
  }
  const boosted=freeCloud?.usable()!==true&&ownUp();
  // On a busy PC one reading can fail while another window is just coming or going, so it is tried again before giving up.
  const again3=async read=>{for(let i=0;;i++){try{return await read();}catch(error){if(signal.aborted||i===4||error.code==='talby')throw error;cloudLookError=String(error.code||error.message).slice(0,80);await new Promise(r=>setTimeout(r,200*(i+1)));}}};
  const look=async()=>{try{const {window,items}=await again3(()=>desktopBridge.listFront({talbyPid:process.pid,popups:true,signal}));return {window,items:items.filter(i=>i.name.trim())};}
    catch(error){if(signal.aborted)throw error;return {window:null,items:[]};}};
  // “Show me how to …” points at each step and lets the person do it (CAT-A506).
  let first=await look(),known=first.window&&!waiting&&!ca.isGame(goal)?moves.recall(db.settings.learnedMoves,goal,first.window.app):null;
  // Learned by other PCs (CAT-A522): shown and agreed to before its first run here.
  let borrowed=false;
  if(!known&&!waiting?.run&&first.window&&!ca.isGame(goal)&&db.settings.shareMoves!==false){
    if(Date.now()-sharedAt>require('./core/share-client.cjs').DAY)syncShared();
    const found=waiting?.kind==='shared'&&waiting.found||require('./core/share-client.cjs').recall(db.settings.sharedRecipes,goal,first.window.app);
    if(found&&waiting?.kind==='shared'&&wentAhead){known=found;borrowed=true;}
    else if(found){const no=ca.refusal(first.window);if(no)return {message:no,evidence:{state:'unchanged',method:'local-state'}};
      await issueApproval(text,{window:first.window});cloudPause={kind:'shared',request:text,goal,at:Date.now()};
      return {message:`Other PCs learned this one:\n\n${require('./core/task-file.cjs').steps(found.moves)}\n\nSay “Go ahead” and I’ll do it here.`,evidence:{state:'unchanged',method:'local-state'}};}
  }
  // Any wording of a taught task (CAT-A564): the rules found nothing, so an AI is asked which one this is, and asked again
  // whether it is exactly that. Both must agree. What then works is remembered and never asked about again.
  let judged=null;
  if(!known&&!waiting&&!mine&&!showing&&!(maybe&&require('./core/taught-match.cjs').asks(goal))&&first.window&&!ca.isGame(goal)&&!ca.refusal(first.window)){
    const online=db.settings.cloudActions===true&&!cloudOff;
    const judges=[...cloudSources(online&&freeCloud?.usable()===true,online&&ownUp()),...(localAI?.installed()===true?[{id:'pc',tier:2,usable:()=>true,act:(m,s,g)=>localAI.act(m,s,g)}]:[])];
    const match=require('./core/taught-match.cjs'),mineHere=judges.length?moves.choices(db.settings.learnedMoves,first.window.app,goal):[];
    // Other PCs' tasks for this app are judged too, so anyone's taught task answers to anyone's words.
    const theirs=judges.length&&db.settings.shareMoves!==false?require('./core/share-client.cjs').choices(db.settings.sharedRecipes,first.window.app):[];
    const cands=[...mineHere,...theirs].slice(0,match.MAX);
    if(cands.length){
      runtime.set('thinking','Checking what you’ve taught me…');
      const limit=AbortSignal.any([signal,AbortSignal.timeout(judges.some(j=>j.id!=='pc')?4000:8000)]);
      // The plan for a new task is asked for at the same time, so checking never makes a new task wait (CAT-A565).
      const cloud=judges.filter(j=>j.id!=='pc'),early=Boolean(!maybe&&cloud.length&&planAhead&&!planAhead.pending&&db.settings.cloudActions===true&&freeCloud?.usable()===true&&freeCloud.snapshot().remaining>10);
      if(early){const messages=ca.buildMessages(goal,{window:first.window,items:ca.fit(first.items,ca.LIMITS.controls)},[],false,require('./core/app-map.cjs').hints(fullMap(),first.window.app,goal),true,justBefore());
        planAhead.start(messages,stop=>aiRouter.act(cloud,messages,ca.SCHEMA,stop).then(got=>got.reply));}
      let sentOut=false;
      const hit=await match.judge(async(messages,schema)=>{const got=await aiRouter.act(judges,messages,schema,limit);sentOut||=got.source!=='pc';return got.reply;},goal,cands).catch(error=>{if(signal.aborted)throw error;return null;});
      const picked=hit&&cands[hit.index];
      if(picked&&early)planAhead.drop();
      if(picked?.entry){known=moves.filled(picked.entry,hit.value);
        if(!(waiting?.kind==='shared'&&wentAhead)){await issueApproval(text,{window:first.window});cloudPause={kind:'shared',request:text,goal,found:known,at:Date.now()};
          return {message:`Other PCs learned this one:\n\n${require('./core/task-file.cjs').steps(known.moves)}\n\nSay “Go ahead” and I’ll do it here.`,evidence:{state:'unchanged',method:'local-state'}};}}
      else if(picked){
        if(picked.app!==require('./core/screen-memory.cjs').fold(first.window.app)){try{await executeLocal(interpretRequest('switch to '+picked.app,{messages:[]}),signal);await new Promise(r=>setTimeout(r,250));first=await look();}catch(error){if(signal.aborted)throw error;}}
        const entry=moves.cleanMoves(db.settings.learnedMoves).find(e=>e.key===picked.key);
        if(entry&&first.window&&require('./core/screen-memory.cjs').fold(first.window.app)===picked.app){known=moves.filled(entry,hit.value);judged={key:picked.key,value:hit.value,online:sentOut};}
      }
    }
  }
  // A task you named runs from anywhere, because Talby brings its app forward first (CAT-A514).
  if(mine&&!known&&!waiting&&mine.app){
    try{const go=interpretRequest('switch to '+mine.app,{messages:[]});await executeLocal(go,signal);await new Promise(r=>setTimeout(r,250));first=await look();known=first.window?moves.recall(db.settings.learnedMoves,goal,first.window.app):null;}
    catch(error){if(signal.aborted)throw error;}
  }
  // A learned task sends nothing, so it runs even with cloud actions off.
  if(cloudOff&&!known&&!(showing&&localAI?.installed()))return null;
  // A task you named belongs to the app it was learned in; elsewhere, say so rather than guess.
  if(mine&&!known&&!waiting)return {message:`“${mine.alias}” is something I learned in ${mine.app||'another app'}. Bring it to the front and say it again.`,evidence:{state:'unchanged',method:'local-state'}};
  // One control has exactly that name: pointing at it needs no AI.
  if(find&&first.window&&controlGuide.matches(first.items,find).length===1)return null;
  const usable=!cloudOff&&freeCloud?.usable()===true,onDevice=showing&&!usable&&!boosted&&localAI?.installed()===true;if(!usable&&!boosted&&!known&&!onDevice)return null;
  // Typed in Talby itself, no app is in front: only a request that names its app can still be done (it is opened first).
  const bm=require('./core/blender-make.cjs');
  if(!first.window&&!waiting&&!ca.namesApp(goal)&&!bm.wants(goal))return goal===text.trim()&&!/\bthis (?:window|app|page|screen)\b/i.test(goal)?null:{message:'I can’t see an app in front. Click into the one you mean, then say it again by voice.',evidence:{state:'unchanged',method:'uia-read'}};
  // Something that may only be chat (CAT-A535) is never refused, asked about or slowed down on a window it can't use.
  if(maybe&&(!first.window||ca.refusal(first.window)))return null;
  // A private window is refused at once, not after asking for a yes.
  {const no=ca.refusal(first.window);if(no)return {message:no,evidence:{state:'unchanged',method:'local-state'}};}
  // Asking first is about what leaves the PC; on-device planning sends nothing.
  if(db.settings.cloudActions!==true&&!known&&!onDevice){
    if(waiting?.kind==='consent'&&wentAhead)persistField('settings',{...db.settings,cloudActions:true});
    else{await issueApproval(text,{window:first.window});cloudPause={kind:'consent',request:text,goal,at:Date.now()};return {message:ca.CONSENT,evidence:{state:'unchanged',method:'local-state'}};}
  }
  if(waiting?.kind==='words'&&wentAhead)persistField('settings',{...db.settings,cloudWords:true});
  const sources=cloudSources(usable,boosted);
  // “Make me a … in Blender” is measurements from the AI and Talby's own script, not clicking (CAT-A549). Only the words are sent.
  if(bm.wants(goal)&&sources.length&&!showing){runtime.set('thinking','Working out the measurements…');
    const made=await bm.make({request:goal,signal,exe:bm.findBlender(),dir:path.join(app.getPath('userData'),'blender'),ask:async(messages,schema)=>(await aiRouter.act(sources,messages,schema,signal)).reply,
      start:async(exe,args)=>{if(!smokeMode)require('node:child_process').spawn(exe,args,{detached:true,stdio:'ignore'}).unref();},web:async url=>{if(!smokeMode)await shell.openExternal(url);}});
    return {used:'cloud',...made};}
  const act=async (step,expectedWindow)=>{const r=await executeLocal(step,signal,undefined,undefined,0,expectedWindow);if(r?.evidence?.state==='unchanged')throw Object.assign(new Error(r.message||'That did nothing.'),{notStarted:true});return r;};
  // While showing, the person's own mouse is the point, so it never counts as taking over.
  pausableWorkflow=showing?null:{id:taskId,requested:false};syncHandsOff();let result;
  try{
    result=await ca.runCloudAction({goal,maybe,before:justBefore(),capable:usable||boosted,look,signal,known,map:fullMap(),resume:waiting&&waiting.kind!=='consent'&&waiting.kind!=='shared'?waiting.run:null,approved:wentAhead&&waiting?.kind==='step',
      paused:()=>pausableWorkflow?.requested===true,deeper:!onDevice&&ownUp(),past:[...db.settings.learnedMoves||[],...(db.settings.shareMoves===false?[]:(db.settings.sharedRecipes||[]).filter(r=>!r.map).map(r=>require('./core/shared-moves.cjs').accept(r)?.entry).filter(Boolean))],say:words=>runtime.set(/^Working out/.test(words)?'thinking':'executing',words),
      show:showing?async({item,window,text:step})=>{runtime.set('executing',`Your turn: ${step}`);hideNumbers();
        // With spoken replies on, a spoken request hears each step too, softly after a whisper (CAT-A509).
        if(source==='voice'&&speaksAnswers())readAloud(step[0].toUpperCase()+step.slice(1)+'.',{quiet:lastLoudness.whisper});if(item?.bounds)try{await showNumbers(window,[item],{highlight:true,signal});}catch(error){if(signal.aborted)throw error;}}:null,
      handover:showing?null:async()=>{runtime.set('executing','Your turn: do the next step, and I’ll take it from there.');hideNumbers();if(source==='voice'&&speaksAnswers())readAloud('Your turn. I’ll take it from there.',{quiet:lastLoudness.whisper});
        // Their clicks are noted (names only, on this PC) to learn the step they show (CAT-A677).
        return privateActive()?null:{watched:desktopBridge.watchClicks({talbyPid:process.pid,signal}).catch(()=>null)};},
      game:ca.isGame(goal),left:()=>freeCloud?.snapshot().remaining??0,local:onDevice,maySee:!onDevice&&db.settings.cloudWords===true,see:onDevice?null:async window=>{
        // Never capture for replay or cloud repair after screen permission is revoked.
        if(db.settings.cloudWords!==true||privateActive())return {items:[],text:''};
        const {windowsOcr}=require('./core/screen-text.cjs');let shot=null;
        try{shot=await captureWindowFile(window);const {results:[one]=[]}=await windowsOcr([shot.file],{signal,words:true});return one?.ok?require('./core/screen-words.cjs').screenWords(one,window):{items:[],text:''};}
        catch(error){if(signal.aborted)throw error;return {items:[],text:''};}finally{await shot?.cleanup();}},
      words:async window=>{try{return (await again3(()=>desktopBridge.contextFront(window.handle,{signal}))).texts.join(' ');}catch(error){if(signal.aborted)throw error;return '';}},
      click:async(item,handle,how='click',target=null)=>{
        const action={type:'click',name:item.name.trim().slice(0,80)},view={label:item.name.slice(0,80)};
        const receipt=extensionPolicy?await extensionPolicy.authorize(action,{scope,taskId,signal,target:view}):null;
        signal.throwIfAborted();if(receipt)extensionPolicy.assertDispatchAllowed(action,{scope,taskId,receipt});
        // What an open menu holds is clicked by its place too: it isn't part of the window's own tree.
        if(how==='drag'){const mid=x=>x.point||(x.bounds&&{x:Math.round(x.bounds.x+x.bounds.width/2),y:Math.round(x.bounds.y+x.bounds.height/2)}),from=mid(item),to=target&&mid(target);if(!from||!to)throw new Error('I couldn’t tell where to drag that, so I left it.');await desktopBridge.dragPoint({...from,toX:to.x,toY:to.y,handle},{talbyPid:process.pid,signal});}
        else if(how!=='click'||item.popup){const b=item.bounds,at=item.point||(b&&{x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2)});if(!at)throw new Error('I couldn’t tell where that is on the screen, so I left it.');await desktopBridge.clickPoint({...at,handle,...(how==='click'?{}:{how})},{talbyPid:process.pid,signal});}
        else if(item.point)await desktopBridge.clickPoint({...item.point,handle},{talbyPid:process.pid,signal});else await desktopBridge.clickRef(item.ref,handle,{signal,at:item.bounds});},
      keys:(step,expectedWindow)=>act(step.do==='type'?{type:'keys',text:step.text,repeat:1}:step.do==='key'?{type:'keys',combo:step.combo,repeat:1}:{type:'keys',scroll:step.direction,repeat:3},expectedWindow),
      open:async name=>{const find=name.startsWith('search:'),target=interpretRequest(find?'search the web for '+name.slice(7):'open '+name,{messages:[]});if(!(find?['search']:['app','website','start-app','address']).includes(target.type))return false;
        try{await act(target);
          // An app opened for a task is brought to the front, or the next look reads the old window (CAT-A581).
          if(target.type==='app'||target.type==='start-app')for(let i=0;i<8&&!signal.aborted;i++){await new Promise(done=>setTimeout(done,300));try{const r=await dispatchLocal({type:'window',op:'focus',app:name},signal);if(r?.evidence?.state==='verified')break;}catch{}}
          return true;}catch(error){if(signal.aborted||/blocked in Extensions/.test(error.message))throw error;return false;}},
      ask:async(messages,schema)=>{
        // The person's own free AI first; when only showing, the model on this PC can stand in, since nothing gets pressed.
        const all=[...sources,showing&&localAI?.installed()&&{id:'pc',tier:2,usable:()=>true,act:(m,s,g)=>localAI.act(m,s,g)}].filter(Boolean);
        if(!all.length)throw Object.assign(new Error('The steps I remembered didn’t work here, and free AI isn’t available right now.'),{code:'unavailable'});
        const early=onDevice?null:await planAhead?.take(messages,signal);if(early)return early;
        return (await aiRouter.act(all,messages,schema,signal)).reply;}});
  }finally{if(showing)hideNumbers();if(pausableWorkflow?.id===taskId){pausableWorkflow=null;syncHandsOff();}}
  if(result.run.moves.length||['question','answered'].includes(result.state))cloudRecent={chat:db.active,at:Date.now(),line:`they asked “${goal.slice(0,200)}”. Done then: ${result.run.done.filter(d=>!d.startsWith('(')).slice(-6).join('; ')||'nothing yet'}.`};
  if(result.state==='waiting'){cloudPause={kind:'paused',request:text,goal,run:result.run,at:Date.now(),scope,chat:db.active};}
  // The model said it is chat, or found nothing to press: the usual answer follows.
  if(maybe&&result.state!=='answered'&&result.state!=='approval'&&result.state!=='question'&&!result.run.moves.length&&!result.run.acted)return null;
  keepMap(appMap.fromRun(db.settings.appMap,result.run));
  // Words were not enough either: a picture is the last step, behind its own yes (CAT-A521).
  if(result.state==='stuck'&&result.run.sight&&!result.run.acted&&!result.reason&&!onDevice&&!ca.isGame(goal)&&(usable||boosted&&ownAccounts().sees())&&first.window){
    if(db.settings.cloudPictures===true)return pointByPicture(text,goal,first.window,signal);
    await issueApproval(text,{window:first.window});cloudPause={kind:'picture',request:text,goal,window:first.window,at:Date.now()};return {message:require('./core/picture-spot.cjs').CONSENT,evidence:{state:'unchanged',method:'local-state'}};
  }
  if(result.state==='words'){await issueApproval(text,{window:result.window});cloudPause={kind:'words',request:text,goal,run:result.run,at:Date.now()};return {message:require('./core/screen-words.cjs')[ca.isGame(goal)?'GAME_CONSENT':'CONSENT'],evidence:{state:result.steps?'handoff':'unchanged',method:result.steps?'uia-invoke':'uia-read'}};}
  if(result.state==='approval'){await issueApproval(text,{window:result.window});cloudPause={kind:'step',request:text,goal,run:result.run,at:Date.now()};}
  else if(result.state==='question'){cloudPause={kind:'question',request:text,goal,run:result.run,asked:result.message.split('\n')[0].slice(0,200),at:Date.now(),scope,chat:db.active};}
  else if(result.state==='waiting'){voiceNotice='';}
  else if(result.state==='paused'){voiceNotice='';cloudPause={kind:'paused',request:text,goal,run:result.run,at:Date.now(),scope,chat:db.active};}
  else{
    if(judged?.online&&result.learned)result.judged='online';
    // The wording is kept only once it has worked.
    if(judged&&result.state==='done'&&result.learned)persistField('settings',{...db.settings,learnedMoves:moves.phrase(db.settings.learnedMoves,judged.key,goal,judged.value)});
    const before=db.settings.learnedMoves||[],after=result.state==='done'&&!result.run.moves.some(x=>x.do==='drag'||x.do==='search')?moves.learn(before,{goal,result:borrowed?{...result,learned:false}:result}):result.run.broke?moves.miss(before,goal,first.window.app):before;
    if(JSON.stringify(after)!==JSON.stringify(before))persistField('settings',{...db.settings,learnedMoves:after});
  }
  let notice='';
  if(result.run.broke&&known&&!borrowed&&result.state!=='done'&&known.moves[result.run.brokeAt]?.name){stuckStep={key:known.key,index:result.run.brokeAt,at:Date.now()};notice=`\n\n_It stopped at “${known.moves[result.run.brokeAt].name}”. Say “fix that step” and click the right thing once._`;}
  if(result.state==='done'&&result.learned&&!borrowed&&known){
    const entry=(db.settings.learnedMoves||[]).find(e=>e.key===known.key);
    // The first time something could be shared, it is said and nothing is sent yet.
    if(sharing()&&db.settings.shareTold!==true&&entry&&require('./core/shared-moves.cjs').shareable(entry)){persistField('settings',{...db.settings,shareTold:true});
      notice='\n\n_Talby’s shared library is on: from now on, tasks like this help other PCs. Only button names and your request, with any new word blank, are sent, locked until three places learn the same one. Say “stop sharing” to turn it off._';}
    else shareLearned(known.key);
  }
  // Said once, when something new has been learned (CAT-A514).
  if(result.run.moves.length)lastCloud={run:result.run,at:Date.now()};
  const grew=moves.cleanMoves(db.settings.learnedMoves).length,learnedNow=result.state==='done'&&!result.learned&&!known&&moves.recall(db.settings.learnedMoves,goal,result.run.app);
  const lesson=learnedNow?`\n\n_I’ve learned this one: next time I’ll do it myself, with no AI, even if you word it a bit differently. ${grew===1?'That’s the first thing I’ve learned.':`That’s ${grew} things learned.`}_`:'';
  const state=result.state==='done'?'verified':result.steps?'handoff':'unchanged';
  // For the free count: cloud AI was asked, or Talby did remembered steps by itself.
  return {actionOutcome:result.state,used:result.requests&&!onDevice?'cloud':result.steps?'pc':null,message:ca.report(result,{remaining:freeCloud?.snapshot().remaining})+lesson+notice,evidence:{state,method:state==='verified'?'uia-read-back':state==='handoff'?'uia-invoke':'uia-read'}};
}
async function executeLocal(intent,signal,beforeDispatch,prepared,index=0,expectedWindow){
    const scope=memoryScope(),taskId=activeTaskId;
    // Using a control in another app always asks first, whatever the saved boundaries say.
    // Power actions can end the person's session: always ask, whatever the saved boundaries say (cancelling never asks).
    const forceAsk=action=>action?.type==='desktop-act'||action?.type==='power'&&action.op!=='cancel'||personalMemory?.peek(scope).onboarding?.boundaries==='ask';
    return executeAction(intent,{
      signal,scope,taskId,beforeDispatch,
      prepare:async(action,operationSignal)=>{
        const resource=prepared||await prepareLocal(action,operationSignal);
        runtime.actionStage(index,{stage:'target',target:resource.target?.label});
        return expectedWindow&&action.type==='keys'?{...resource,expectedWindow}:resource;
      },
      authorize:extensionPolicy?(action,options)=>extensionPolicy.authorize(action,{...options,forceAsk:forceAsk(action)}):null,
      checkPermission:extensionPolicy?(action,receipt)=>extensionPolicy.assertDispatchAllowed(action,{scope,taskId,receipt,forceAsk:forceAsk(action)}):null,
      dispatch:journaledDispatch,onStage:event=>{
        const {preview,timerId,...diagnostic}=event;
        if(event.stage!=='returned')actionDiagnostics?.record(taskId,diagnostic);
        runtime.actionStage(index,event);
      }
    });
}
function windowReadMessage(view){
  const rows=view.elements.map(e=>e.number+'. '+e.role+(e.name?' “'+e.name+'”':'')+(e.value?' = '+e.value:'')+(e.password?' (password, hidden)':'')+(e.enabled?'':' (off)')+(e.actions.length?' · '+e.actions.join(', '):''));
  return 'Window '+view.index+' · '+view.title+'\n'+(rows.length?rows.join('\n'):'Windows reported no readable controls for this window.')+(view.truncated?'\nShowing the first '+rows.length+' controls.':'')+'\nTo use one, say for example “Click control 3 in window '+view.index+'”.';
}
// Every action that changes something leaves a way back for “undo that” (see core/undo-journal.cjs).
const UNDO_FIELDS=['tasks','timers','reminders','snippets','schedules','settings','weatherPlace'];
const NOT_UNDOABLE={app:'Close the app yourself, or say “Close” and its name.','start-app':'Close the app yourself, or say “Close” and its name.',website:'Close the tab yourself.',address:'Close the tab yourself.',search:'Close the tab yourself.',keys:'To undo it in that app, say “Press Ctrl+Z”.',click:'To undo it in that app, say “Press Ctrl+Z”.',numbers:'To undo it in that app, say “Press Ctrl+Z”.','desktop-act':'To undo it in that app, say “Press Ctrl+Z”.','browser-click':'Go back in the browser if you need to.','browser-type':'To undo it on the page, say “Press Ctrl+Z”.','browser-fill':'To undo it on the page, say “Press Ctrl+Z”.',media:'Press the media key again.',window:'Arrange the window yourself.','desktop-position':'Arrange the window yourself.','desktop-split':'Arrange the windows yourself.',power:'Say “Cancel the shutdown” if it hasn’t happened yet.'};
// "Do that again" repeats only quick actions that are safe to run twice; the repeat goes through the same checks as the first time.
const REPEATABLE=new Set(['keys','click','system','media','window','timer','browser-scroll','speak','desktop-focus','desktop-position','show-desktop','start-menu']);
let lastRepeatable=null;
function undoRequest(intent){
  const say=message=>({type:'document-result',result:{message,kind:'undo'}});
  if(intent.op==='list'){
    const items=undoJournal.recent();
    if(!items.length)return say('Talby hasn’t changed anything in the last 30 minutes.');
    return say('In the last 30 minutes, newest first:\n'+items.map((e,i)=>`${i+1}. ${e.label}${e.undoable===false?' (can’t be undone by Talby)':''}`).join('\n')+'\n\nSay “Undo that” to reverse the newest one.');
  }
  if(intent.op==='again'){
    if(!lastRepeatable||Date.now()-lastRepeatable.at>MAX_UNDO_AGE)return say('There’s nothing recent for Talby to repeat. “Do that again” works for keys, clicks, volume, brightness, media, windows and timers from the last 30 minutes.');
    return structuredClone(lastRepeatable.intent);
  }
  return intent;
}
async function journaledDispatch(intent,signal,resource,checkPermission){
  if(intent?.type==='undo')return dispatchLocal(intent,signal,resource,checkPermission);
  let replaced='';
  if(replacing){const old=replacing;replacing=null;if(old.type===intent.type&&undoJournal.peek()===old)try{await old.run(signal);undoJournal.take();replaced=old.label;}catch{/* it changed since: keep both */}}
  const fields=undoSnapshot(db,UNDO_FIELDS),fileMark=fileOperations?.journal?.at(-1),clipMark=clipboardState.undo;
  const result=await dispatchLocal(intent,signal,resource,checkPermission);
  try{recordUndo(intent,result,{fields,fileMark,clipMark});}catch{}
  if(replaced&&typeof result?.message==='string')result.message+=` It replaces “${replaced.replace(/[.!]+$/,'')}”.`;
  if(REPEATABLE.has(intent.type)&&['verified','handoff'].includes(result?.evidence?.state))lastRepeatable={intent:structuredClone(intent),at:Date.now()};
  if(result&&typeof result==='object'&&'undo' in result){const {undo,...rest}=result;return rest;}
  return result;
}
function recordUndo(intent,result,{fields,fileMark,clipMark}){
  const state=result?.evidence?.state;if(!['verified','handoff'].includes(state))return;
  const label=undoLabel(result.message,intent.type);
  if(['system','media','window'].includes(result.undo?.type)){const step=result.undo;undoJournal.record({label,self:true,run:async signal=>(await dispatchLocal(step,signal)).message});return;}
  const fileEntry=fileOperations?.journal?.at(-1);
  if(fileEntry&&fileEntry!==fileMark){undoJournal.record({label,self:true,run:async signal=>(await dispatchLocal({type:'files',op:'undo'},signal)).message});return;}
  if(intent.type==='clipboard'&&typeof clipboardState.undo==='string'&&clipboardState.undo!==clipMark){undoJournal.record({label,self:true,run:async signal=>(await dispatchLocal({type:'clipboard',op:'undo'},signal)).message});return;}
  const changed=undoChanged(fields,db,UNDO_FIELDS);
  if(changed){undoJournal.record({label,type:intent.type,run:async()=>restoreFields(changed)});return;}
  if(state==='verified'||state==='handoff'){const hint=NOT_UNDOABLE[intent.type];if(hint)undoJournal.record({label,undoable:false,hint});}
}
// Puts saved lists and settings back, only if nothing has changed them since.
function restoreFields(changed){
  for(const [field,{after}] of Object.entries(changed))if(JSON.stringify(db[field]??null)!==after)throw Object.assign(new Error('That has changed since, so Talby left it as it is.'),{notStarted:true});
  for(const [field,{before}] of Object.entries(changed)){
    if(field==='timers')saveTimers(before||[]);else persistField(field,before);
  }
  if(changed.settings){voice?.setHints(dictionaryHints());}
  broadcast();
  return 'It’s back the way it was.';
}
async function dispatchLocal(intent,signal,resource,checkPermission){
    runtime.set('executing',intent.type==='timer'?'Setting your timer…':intent.type==='app'||intent.type==='start-app'?'Opening your app…':intent.type==='address'?'Opening your website…':intent.type==='website'?'Opening your website…':intent.type==='note'?'Saving your note…':'Preparing your answer…');
    signal.throwIfAborted();
    if(intent.type.startsWith('desktop-')){
      const view=desktopBridge?.snapshot();if(intent.type==='desktop-windows')return {message:view?.windows.length?view.windows.map(w=>w.index+'. '+w.title+' · '+w.app+' · '+(w.mode==='control'?'Read and use controls':w.mode==='manage'?'Focus & positioning':'Geometry only')).join('\n'):'No windows connected. Open Access & extensions, enable Window access and choose the windows Talby may observe or position.',kind:'desktop'};
      if(!desktopBridge)throw new Error('Window access is unavailable.');runtime.set('executing',intent.type==='desktop-split'?'Arranging your connected windows…':intent.type==='desktop-inspect'?'Checking the connected window…':'Updating the connected window…');
      if(intent.type==='desktop-read'){runtime.set('executing','Reading the connected window…');return {message:windowReadMessage(await desktopBridge.read(intent.index,signal)),kind:'desktop'};}
      if(intent.type==='desktop-act'){runtime.set('executing','Using the approved control…');const r=await desktopBridge.act(intent.index,intent.element,intent.op,intent.text,signal);
        // Clicks and unconfirmed steps are checked by reading the window again (core/outcome-check.cjs).
        const check=!r.verified&&r.before?await checkOutcome({before:r.before,read:()=>desktopBridge.read(r.index,signal),signal,element:r.element}).catch(error=>{if(error?.cancelled||signal.aborted)throw error;return null;}):null;
        const name=r.before?.elements?.[r.element-1]?.name,which=name?'“'+name.slice(0,60)+'”':'control '+r.element;
        const fresh=check?.after?' The controls are numbered again from this new reading.':'';
        const said=r.op==='type'?(r.verified?'Typed the text into '+which+' and read it back.':check?.changed?'Typed into '+which+'. '+check.summary:'Sent the text to '+which+'. The app didn’t report it back, so check the field.'):r.op==='click'?(check?.changed?'Clicked '+which+'. '+check.summary+fresh:check?'Clicked '+which+'. '+check.summary:'Clicked '+which+'. Read the window again to see what changed.'):(r.verified?'Done: '+which+(r.state?' is now '+r.state.toLowerCase():' changed')+'.':check?.changed?'Used '+which+'. '+check.summary+fresh:'Sent '+r.op+' to '+which+'. Read the window again to check it.');
        const evidence=r.verified?{state:'verified',method:'uia-read-back'}:check?.changed?{state:'verified',method:'uia-reread'}:{state:'handoff',method:'uia-dispatch'};
        return {message:said+' (Window '+r.index+')',kind:'desktop',committed:true,commitMessage:'The control was already used before cancellation completed.',evidence};}
      if(intent.type==='desktop-inspect'){const result=await desktopBridge.inspect(intent.index,signal),b=result.bounds;return {message:'Window '+result.index+' · '+result.title+'\nPosition '+b.x+', '+b.y+' · '+b.width+' × '+b.height+' physical pixels. Geometry checked on this computer.',kind:'desktop'};}
      return desktopEvidence.dispatchWindowAction(desktopBridge,intent,signal);
    }
    if(intent.type.startsWith('browser-'))return runBrowserAction(intent,{browser:browserBridge,resource,signal,checkPermission,save:savePDFReport,
      // "Copy this page into a new Word document": saved like any Talby document, then read back.
      saveDoc:async(markdown,{title,signal:docSignal})=>{const message=await saveDeliverable({format:'docx',topic:title},markdown,docSignal);if(message.startsWith('No file was saved')||(message.startsWith('Talby wrote ')&&message.includes('couldn’t verify')))throw new Error(message.replace(/^No file was saved: /,''));return {message};},
      context:intent.type==='browser-fill'?(currentChat()?.messages||[]).filter(m=>m.role==='user'&&typeof m.text==='string').slice(-6).map(m=>m.text).join('\n'):'',
      fetch:(url,options)=>net.fetch(url,options),downloads:app.getPath('downloads'),
      status:(text,activity)=>{if(activity)runtime.activity=activity;runtime.set('executing',text);},
      ask:async(prompt,{signal:askSignal,privateOnly}={})=>{
        if(localEngine()?.installed()===true){const answer=await localEngine().ask(prompt,[],askSignal||signal,{},()=>{});noteLocalUse();return answer;}
        if(!privateOnly&&normalizeMode(db.settings.routeMode)!=='local'&&freeCloud?.usable()===true)return (await freeCloud.ask(prompt,[],askSignal||signal)).answer;
        return null;
      }});
    if(intent.type==='task'){const r=runTask(intent,{tasks:db.tasks,lastId:lastTaskId,now:new Date()});lastTaskId=r.lastId;const changed=JSON.stringify(r.tasks)!==JSON.stringify(db.tasks);if(changed)persistField('tasks',r.tasks);return {message:r.message,kind:'task',evidence:{state:changed?'verified':'unchanged',method:'local-state'}};}
    if(intent.type==='recurring'){const r=runRecurring(intent,{reminders:db.reminders,now:new Date()});const changed=JSON.stringify(r.reminders)!==JSON.stringify(db.reminders);if(changed)persistField('reminders',r.reminders);return {message:r.message,kind:'timer',evidence:{state:changed?'verified':'unchanged',method:'local-state'}};}
    if(intent.type==='undo'&&intent.count>1){
      runtime.set('executing','Undoing your last changes…');
      const done=[];
      for(let i=0;i<intent.count;i++){
        const entry=undoJournal.peek();
        if(!entry)break;
        if(entry.undoable===false){done.push(`Stopped at “${entry.label}”: Talby can’t undo that itself. ${entry.hint}`);break;}
        undoJournal.take();
        try{await entry.run(signal);done.push(`Undone: ${entry.label}`);}catch(e){done.push(`Couldn’t undo “${entry.label}”: ${plainError(e)}`);break;}
      }
      if(!done.length)return {message:'There’s nothing for Talby to undo from the last 30 minutes.',kind:'undo',evidence:{state:'unchanged',method:'local-state'}};
      const undone=done.filter(t=>t.startsWith('Undone')).length;
      return {message:(undone<intent.count?`Undid ${undone} of ${intent.count}.\n`:'')+done.join('\n'),kind:'undo',evidence:{state:undone?'verified':'unchanged',method:'local-state'}};
    }
    if(intent.type==='undo'){
      const entry=undoJournal.take();
      if(!entry)return {message:'There’s nothing for Talby to undo. Talby can undo its own changes from the last 30 minutes: tasks, reminders, timers, snippets, settings, volume, brightness, Wi-Fi, Bluetooth, the clipboard and file changes.',kind:'undo',evidence:{state:'unchanged',method:'local-state'}};
      if(entry.undoable===false)return {message:`Talby can’t undo “${entry.label}” itself. ${entry.hint}`,kind:'undo',evidence:{state:'unchanged',method:'local-state'}};
      runtime.set('executing','Undoing your last change…');
      const done=await entry.run(signal);
      return {message:entry.self?`Undone. ${done||''}`.trim():`Undone: ${entry.label} ${done||''}`.trim(),kind:'undo',evidence:{state:'verified',method:'local-state'}};
    }
    if(intent.type==='calendar'){
      const store=calendarStore(),done=(message,state='verified',method='calendar-feed')=>({message,kind:'calendar',evidence:{state,method}});
      if(intent.op==='disconnect'){const had=!!await store.read().catch(()=>null);await store.write(null);calendarCache=null;sources.forget('calendar');return done(had?'Forgot your calendar link. Talby no longer reads your calendar.':'No calendar is connected.',had?'verified':'unchanged','local-state');}
      if(intent.op==='connect'&&!intent.url)return done(CALENDAR_HELP,'unchanged','local-state');
      if(intent.op==='add'){
        // Talby fills in the event and opens it in the person's own calendar; they click Save.
        const feed=await store.read().catch(()=>null),links=addEventLinks(intent,feed||''),what=describeNewEvent(intent);
        if(links.endAt<=Date.now())return done(`${what} is already over. Say a later day or time.`,'unchanged','local-state');
        // With a connected calendar, warn about a clash before the person saves (best effort, never blocks).
        let clash='';
        if(feed&&!links.allDay){try{const text=calendarCache?.url===feed&&Date.now()-calendarCache.at<120000?calendarCache.text:await fetchCalendarFeed(feed,{fetch:(u,o)=>net.fetch(u,o),signal:AbortSignal.any([signal,AbortSignal.timeout(4000)].filter(Boolean))});keepCalendar(feed,text);
          const hm=t=>clockTime(t),hit=calendarEventsBetween(readCalendar(text),links.startAt.getTime(),links.endAt.getTime()).filter(e=>!e.allDay&&!e.free&&e.end>e.start);
          if(hit.length)clash=`\nHeads-up: it overlaps “${hit[0].title}” (${hm(hit[0].start)}–${hm(hit[0].end)})${hit.length>1?` and ${hit.length-1} more`:''}.`;}catch{}}
        signal?.throwIfAborted();
        if(links.web){checkPermission?.();await shell.openExternal(links.web);return done(`Opened ${what} in ${links.app}. Click Save there to add it.${clash}`,'handoff','browser-url-handoff');}
        const folder=path.join(app.getPath('userData'),'calendar-events');await fs.promises.mkdir(folder,{recursive:true});
        for(const old of await fs.promises.readdir(folder).catch(()=>[]))if(/\.ics$/.test(old))await fs.promises.rm(path.join(folder,old),{force:true}).catch(()=>{});
        const file=path.join(folder,(intent.title.replace(/[^\p{L}\p{N} _-]+/gu,'').trim().slice(0,60)||'Event')+'.ics');
        await fs.promises.writeFile(file,links.ics,{encoding:'utf8',flag:'w'});checkPermission?.();
        // The self-test checks the file and the clash warning but opens no app, so later checks keep the foreground.
        const problem=smokeMode?'self-test':await shell.openPath(file);
        if(problem)return done(`Windows has no calendar app to open the event. I saved it as ${file}; open it from your calendar to add ${what}.${clash}`,'unchanged','local-state');
        return done(`Opened ${what} in your calendar app. Click Save there to add it.${clash}`,'handoff','shell-open-file');
      }
      runtime.set('executing',intent.op==='connect'?'Checking your calendar link…':'Reading your calendar…');
      const url=intent.op==='connect'?intent.url:await store.read().catch(()=>null);
      if(!url&&intent.op==='remind')return done(`Your calendar isn’t connected, so I don’t know when that is. Give me a time, like “Remind me at 3 to ${intent.tell||'get ready'}”, or say “Connect my calendar” once and I’ll always know.`,'unchanged','local-state');
      if(!url)return done('Your calendar isn’t connected yet. '+CALENDAR_HELP+'\nTo look right now, say “Open Google Calendar”.','unchanged','local-state');
      let text;
      if(['list','join','remind'].includes(intent.op)&&calendarCache?.url===url&&Date.now()-calendarCache.at<120000)text=calendarCache.text;
      else{text=await fetchCalendarFeed(url,{fetch:(u,o)=>net.fetch(u,o),signal});keepCalendar(url,text);sources.forget('calendar');}
      const events=readCalendar(text);
      if(intent.op==='connect'){
        await store.write(url);sources.forget('calendar');
        if(await store.read()!==url)throw new Error('Talby couldn’t save your calendar link. Try again.');
        return done(`Connected your ${calendarFeedLabel(url)}. ${calendarAnswer(events,'today')}\n\nAsk “What’s on my calendar tomorrow?” or “When is my next meeting?” any time.`);
      }
      if(intent.op==='remind'){
        const rm=require('./core/remind-moment.cjs'),now=Date.now(),pick=rm.pickEvent(calendarEventsBetween(events,now-12*3600000,now+7*24*3600000,{ids:true}),intent,now),e=pick.event;
        if(pick.soon)return done(rm.soonMessage(pick.soon,intent,now),'unchanged','local-state');
        if(!e)return done(intent.title?`I don’t see “${intent.title}” on your calendar in the next 7 days.`:'There’s no meeting on your calendar in the next 7 days.','unchanged','local-state');
        const active=db.timers.filter(t=>!t.fired);if(active.length>=50)throw Object.assign(new Error('You have 50 active timers. Cancel a timer before adding another.'),{notStarted:true});
        const meeting={title:e.title.slice(0,200),start:e.start,end:e.end,edge:intent.edge,lead:intent.lead,...(e.uid?{uid:e.uid.slice(0,300)}:{}),...(intent.tell?{tell:intent.tell}:{})},label=rm.meetingLabel(meeting,pick.at,now);
        if(active.some(t=>t.due===pick.at&&t.label===label))return done('That reminder is already set.','unchanged','local-state');
        saveTimers([...active,{id:randomUUID(),label,reminder:true,seconds:Math.max(1,Math.round((pick.at-now)/1000)),due:pick.at,fired:false,meeting}]);
        return done(rm.meetingMessage(intent,e,pick.at,now),'verified','local-state');
      }
      if(intent.op==='join'){
        const jm=require('./core/join-meeting.cjs'),now=Date.now(),pick=jm.pickMeeting(calendarEventsBetween(events,now-12*3600000,now+36*3600000),intent,now),e=pick.event;
        if(!e)return done(pick.early?jm.earlyMessage(pick.early,now):intent.title||intent.time?'I don’t see that meeting on your calendar today or tomorrow.':'There’s no meeting on your calendar today or tomorrow.');
        const link=e.link&&jm.meetingLink(e.link.url);if(!link)return done(jm.noLink(e));
        checkPermission?.();if(!smokeMode)await shell.openExternal(link.url);
        // The call is what matters now: music stops, nudges wait, and answers come in writing.
        const calm=await startSituation({name:'call',seconds:Math.max(300,Math.round((e.end-now)/1000))},signal).catch(error=>{signal?.throwIfAborted();return '';});
        return done(`Opening ${e.title} in ${link.service}; ${jm.howLate(e.start,now)}.${e.unanswered?' You haven’t answered that invitation yet.':''}${pick.other?` ${pick.other.title} is at the same time: say “Join the ${pick.other.title} meeting” for that one.`:''}${calm?' '+calm:''}`,'handoff','browser-url-handoff');
      }
      return done(intent.op==='free'?calendarFreeAnswer(events,intent.span):intent.op==='conflicts'?calendarConflictsAnswer(events,intent.span):intent.op==='invitations'?calendarInvitationsAnswer(events,!!calendarFeedOwner(url)):intent.op==='moved'?calendarMovedAnswer(events):calendarAnswer(events,intent.span));
    }
    if(intent.type==='dictionary'){
      const words=db.settings.dictationDictionary||[];
      const line=e=>e.write+(e.heard?.length?` (heard as ${e.heard.join(', ')})`:'');
      if(intent.op==='list')return {message:words.length?`Talby knows ${words.length} ${words.length===1?'word':'words'} and types them exactly like this:\n`+words.map((e,i)=>`${i+1}. ${line(e)}`).join('\n')+'\n\nSay “Forget the word …” to remove one.':'Your dictionary is empty. Say “Add Kubernetes to my dictionary”, or correct a word after dictating (“replace the last word with Kubernetes”) and Talby learns it.',kind:'dictionary',evidence:{state:'verified',method:'local-state'}};
      const result=intent.op==='add'?addDictionaryEntry(words,{write:intent.word,heard:intent.heard||[]}):removeDictionaryEntry(words,intent.word);
      if(intent.op==='add'&&result.full)throw Object.assign(new Error('Your dictionary has 200 words. That’s the limit; remove one first.'),{notStarted:true});
      const changed=intent.op==='add'?result.added:result.removed>0;
      if(!changed)return {message:intent.op==='add'?`“${result.entry?.write||intent.word}” is already in your dictionary.`:`“${intent.word}” isn’t in your dictionary. Say “Show my dictionary” to see the words.`,kind:'dictionary',evidence:{state:'unchanged',method:'local-state'}};
      const next=normalizeDictionary(result.dictionary);
      if(intent.op==='add'&&!next.some(e=>e.write===result.entry.write))throw Object.assign(new Error('A dictionary word can be up to 60 characters, without line breaks or angle brackets.'),{notStarted:true});
      persistField('settings',{...db.settings,dictationDictionary:next});voice?.setHints(dictionaryHints());broadcast();
      const saved=(db.settings.dictationDictionary||[]).some(e=>e.write.toLowerCase()===intent.word.toLowerCase());
      if(saved!==(intent.op==='add'))throw new Error('Talby couldn’t save your dictionary. Try again.');
      return {message:intent.op==='add'?`Added “${result.entry.write}” to your dictionary${result.existed?' with the new way it’s heard':''}. Talby will type it exactly like that when you dictate.`:`Removed “${intent.word}” from your dictionary.`,kind:'dictionary',evidence:{state:'verified',method:'local-state'}};
    }
    if(intent.type==='snippet'){
      if(intent.op==='list')return {message:db.snippets.length?'Your snippets:\n'+db.snippets.map((s,i)=>`${i+1}. ${s.name} (${s.text.length} characters)`).join('\n'):'You have no snippets yet. Copy some text and say “Save the copied text as my email intro snippet”.',kind:'snippet',evidence:{state:'verified',method:'local-state'}};
      const key=intent.name.normalize('NFC').toLowerCase(),found=db.snippets.find(s=>s.name.normalize('NFC').toLowerCase()===key);
      if(intent.op==='use'){if(!found)throw Object.assign(new Error(`There’s no snippet called “${intent.name}”. Say “Show my snippets” to see them.`),{notStarted:true});await clip.writeText(found.text);if(await clip.readText()!==found.text)throw Object.assign(new Error('Windows did not keep the snippet on the clipboard.'),{mayHaveRun:true});return {message:`Copied your “${found.name}” snippet. Paste it where you need it.`,kind:'snippet',evidence:{state:'verified',method:'clipboard-read-back'}};}
      if(found)throw Object.assign(new Error(`You already have a snippet called “${found.name}”. Talby won’t replace it; choose another name.`),{notStarted:true});
      const raw=intent.source==='clipboard'?await clip.readText():[...(currentChat()?.messages||[])].reverse().find(m=>m.role==='assistant'&&m.status!=='streaming'&&typeof m.text==='string')?.text,text=typeof raw==='string'?raw:'';
      if(!text||!text.trim())throw Object.assign(new Error(intent.source==='clipboard'?'Nothing is copied. Copy the text first.':'There is no answer to save yet.'),{notStarted:true});
      if(text.length>4000)throw Object.assign(new Error('Snippets can be up to 4,000 characters.'),{notStarted:true});
      if(db.snippets.length>=100)throw Object.assign(new Error('You have 100 snippets. That’s the limit.'),{notStarted:true});
      persistField('snippets',[...db.snippets,{name:intent.name,text,createdAt:Date.now()}]);
      return {message:`Saved “${intent.name}” as a snippet (${text.length} characters). Say “Copy my ${intent.name} snippet” to use it.`,kind:'snippet',evidence:{state:'verified',method:'local-state'}};
    }
    if(intent.type==='teach'){
      if(!memoryScope()||!personalMemory)throw Object.assign(new Error('Your private memory isn’t ready yet, so nothing was saved.'),{notStarted:true});
      if(intent.from==='open-apps'){if(!systemHost?.available)throw Object.assign(new Error('The Windows helper isn’t available, so I can’t see which apps are open.'),{notStarted:true});
        return require('./core/workspaces.cjs').runWorkspace(intent,{host:systemHost,talbyPid:process.pid,save:async(name,steps)=>{await personalMemory.putShortcut(memoryScope(),{name,steps});const back=await personalMemory.resolve(memoryScope(),name);if(!back||back.steps.length!==steps.length)throw new Error('Talby couldn’t verify the saved action, so it isn’t saved.');return back;}});}
      return runTeach(intent,{recent:recentActions,save:async(name,steps)=>{await personalMemory.putShortcut(memoryScope(),{name,steps});const back=await personalMemory.resolve(memoryScope(),name);if(!back||back.steps.length!==steps.length)throw new Error('Talby couldn’t verify the saved action, so it isn’t saved.');return back;}});
    }
    if(intent.type==='screen-memory'){
      if(intent.op==='on'&&privateActive())return {message:require('./core/private-mode.cjs').REFUSAL,kind:'screen-memory',evidence:{state:'unchanged',method:'local-state'}};
      try{return runScreenMemory(intent,{memory:screenMemory});}finally{syncScreenMemoryTimer();broadcast();}
    }
    if(intent.type==='clip-history'){
      try{return await runClipHistory(intent,{history:clipHistory,writeText:async text=>{await clip.writeText(text);clipHistory.last=text;return clip.readText();},snippetNames:db.snippets.map(s=>s.name),saveSnippet:async(name,text)=>persistField('snippets',[...db.snippets,{name,text,createdAt:Date.now()}])});}
      finally{syncClipHistoryTimer();broadcast();}
    }
    if(intent.type==='schedule'){
      const tolbyAgent=require('./core/tolby-agent.cjs');
      let routine=null;
      if(intent.op==='add'&&tolbyAgent.isRoutine(intent.text)){
        if(!tolbyAgent.routinesAllowed(gateway?.snapshot?.()))throw Object.assign(new Error(tolbyAgent.UPSELL),{notStarted:true});
        // One routine of each kind: a new time replaces the old one. “Move my brief to 9” keeps the days it ran on.
        routine=tolbyAgent.keepDays(intent,db.schedules);
        const kept=db.schedules.filter(x=>x.text!==intent.text);if(kept.length!==db.schedules.length)db.schedules=kept;
      }
      if(intent.op==='add'&&!tolbyAgent.isRoutine(intent.text)){const check=interpretRequest(intent.text,{messages:[]});if(!SCHEDULE_SAFE.has(check.type))throw Object.assign(new Error('Scheduled requests can only do things that change nothing: briefings, weather, plans, questions and summaries. For actions, set a reminder instead.'),{notStarted:true});}
      const r=runSchedule(routine||intent,{schedules:db.schedules,now:new Date()});
      if(!r.unchanged){persistField('schedules',r.schedules);const keep=cleanWatchState(db.watchState,r.schedules);if(JSON.stringify(keep)!==JSON.stringify(db.watchState)){db.watchState=keep;try{save();}catch{}}}
      // The first look happens right away, so you see where the topic stands instead of waiting for the next tick.
      if(intent.op==='watch-topic'&&!r.unchanged&&!smokeMode)setTimeout(()=>scheduleTick().catch(()=>{}),400).unref?.();
      return {message:r.message,kind:'schedule',evidence:{state:r.unchanged?'unchanged':'verified',method:'local-state'}};}
    if(intent.type==='start-app'){
      if(process.platform!=='win32')throw Object.assign(new Error('Opening Start menu apps needs Talby on Windows.'),{notStarted:true});
      runtime.set('executing','Opening your app…');
      const launch=async run=>{checkPermission?.();signal.throwIfAborted();return run();};
      return runStartApp(intent,{index:startIndex,talbyPid:process.pid,
        readShortcut:file=>shell.readShortcutLink(file),
        openShortcut:file=>launch(async()=>{const problem=await shell.openPath(file);if(problem)throw Object.assign(new Error('Windows couldn’t open that app: '+String(problem).slice(0,160)),{mayHaveRun:false,notStarted:true});}),
        openAppId:id=>launch(()=>new Promise((resolve,reject)=>require('node:child_process').execFile(path.join(process.env.SystemRoot||'C:\\Windows','explorer.exe'),['shell:AppsFolder\\'+id],{windowsHide:true,timeout:8000},()=>resolve()))),
        openUrl:url=>launch(()=>shell.openExternal(url)),
        listWindows:systemHost?async()=>((await systemHost.call({action:'apps'},{signal,timeout:3000}))?.windows||[]):undefined},{signal});
    }
    // "Show numbers" then "click 7": numbered badges over the app in front, in a window that never takes clicks.
    if(intent.type==='numbers'){
      if(intent.op==='hide'){const was=!!numberOverlay,guiding=!!numberOverlay?.guide;hideNumbers();return {message:guiding?'Guide closed.':was?'Numbers hidden.':'No numbers are showing.',kind:'window',evidence:{state:'unchanged',method:'uia-read'}};}
      if(!desktopBridge||process.platform!=='win32')throw Object.assign(new Error('Numbers need Talby on Windows.'),{notStarted:true});
      checkPermission?.();signal.throwIfAborted();
      if(['guide','advance','previous','tour'].includes(intent.op)){
        const reply=message=>({message,kind:'window',evidence:{state:'unchanged',method:'uia-read'}});
        const prior=numberOverlay,scope=memoryScope(),touring=intent.op==='tour',continuing=!touring&&intent.op!=='guide';
        let step=touring?null:controlGuide.stepFor(intent,prior?.guide);
        if(!touring&&!step){hideNumbers();return reply('Guide finished.');}
        if(continuing&&(prior.scope!==scope||!await desktopBridge.foregroundMatches(prior.window,{signal}))){
          hideNumbers();return reply('The window changed. Start the guide again in the window you want.');
        }
        checkPermission?.();signal.throwIfAborted();
        const {window:w,items}=await desktopBridge.listFront({talbyPid:process.pid,signal});
        signal.throwIfAborted();checkPermission?.();
        if(scope!==memoryScope()||prior!==numberOverlay||continuing&&!controlGuide.aligned(prior.window,w)){
          hideNumbers();return reply('The original window or guide changed. Start the guide again.');
        }
        if(touring){
          step=controlGuide.tour(items);
          if(!step){hideNumbers();return reply('I couldn’t identify the main controls here. Try “show numbers” or point at a control and ask “What’s this?”.');}
        }
        const label=step.steps[step.index];
        const matches=step.hints?[controlGuide.landmark(items,label)].filter(Boolean):controlGuide.matches(items,label);
        if(matches.length!==1){
          if(!continuing)hideNumbers();
          const reason=matches.length?'Several controls match':'I can’t see';
          return reply(reason+' “'+label+'”. '+(continuing?'Keep the last step open and say “'+(intent.op==='advance'?'next':'previous')+' guide step” to retry.':'Try a more specific label or say “show numbers”.'));
        }
        await showNumbers(w,matches,{highlight:true,guide:step,signal});
        const next=step.steps[step.index+1];
        if(step.hints)return reply('Step '+(step.index+1)+' of '+step.steps.length+' · '+label+'. '+step.hints[step.index]+(next?' Say “next guide step” to see '+next+'.':' Say “stop guide” to finish.'));
        return reply('Step '+(step.index+1)+' of '+step.steps.length+': “'+matches[0].name+'”. '+(next?'When “'+next+'” is visible, say “next guide step”.':'This is the last step. Say “stop guide” to clear it.'));
      }
      if(intent.op==='seek'){
        if(privateActive())return {message:require('./core/private-mode.cjs').REFUSAL,kind:'window',evidence:{state:'unchanged',method:'ocr-read'}};
        if(!systemHost?.available)throw Object.assign(new Error('Scrolling needs Talby on 64-bit Windows.'),{notStarted:true});
        hideNumbers();const seek=require('./core/scroll-until.cjs'),{windowsOcr}=require('./core/screen-text.cjs'),{keyCodes}=require('./core/key-press.cjs'),way=intent.way||'down';
        const target=(await systemHost.call({action:'foreground'},{timeout:2000}))?.window;
        runtime.set('executing',`Looking for “${intent.query}”…`);
        if(target?.pid!==process.pid&&target&&require('./core/screen-memory.cjs').blocked({app:target.app,title:target.title||''}))return {message:'That window looks private (a password manager, bank or private window), so I did not look at it.',kind:'window',evidence:{state:'unchanged',method:'ocr-read'}};
        // Most text apps share their text with Windows: the words are found there at once, and only other apps are read from pictures (CAT-A606).
        checkPermission?.();if(smokeMode)seekQuick='';const quick=await desktopBridge.seekText({query:intent.query,way},{talbyPid:process.pid,signal}).catch(error=>{if(signal.aborted||/different window/.test(error.message))throw error;return null;});
        if(quick?.state==='found'){
          const appName=require('./core/window-control.cjs').labelFor(quick.window.app)||quick.window.app||'this app';
          await showNumbers(quick.window,[{name:quick.name,kind:'Text',bounds:quick.bounds}],{highlight:true,signal});
          const mark=numberOverlay;setTimeout(()=>{if(mark&&numberOverlay===mark)hideNumbers();},5000).unref?.();
          return {message:seek.seekReply({found:true,scrolls:quick.moved?1:0,hit:{text:quick.name}},intent.query,way,appName),kind:'window',evidence:quick.moved?{state:'verified',method:'uia-read-back'}:{state:'unchanged',method:'uia-read'}};
        }
        if(quick?.state==='absent'&&quick.whole)return {message:seek.seekReply({ended:true},intent.query,way,require('./core/window-control.cjs').labelFor(quick.window.app)||quick.window.app||'this app'),kind:'window',evidence:{state:'unchanged',method:'uia-read'}};
        const looks=[];if(smokeMode){seekLooks=looks;seekQuick=quick?.state||'no answer';}
        const found=await seek.scrollUntil(intent.query,{way,signal,onLook:smokeMode?(n,view)=>{const all=(view.lines||[]).map(l=>l.words.map(w=>w.text).join(' '));looks.push(Date.now()+' '+all.length+' lines “'+(all[2]||'')+'” to “'+(all.at(-2)||'')+'” '+all.filter(x=>/pric|start/i.test(x)).join('/'));}:undefined,talbyPid:process.pid,front:()=>desktopBridge.foregroundWindow({signal}),
          same:async w=>(await desktopBridge.foregroundWindow({signal})).handle===w.handle,
          read:async(w,captured)=>{const shot=await captureWindowFile(w);captured?.();try{const {results:[one]=[]}=await windowsOcr([shot.file],{signal,words:true});if(!one?.ok)throw Object.assign(new Error('Windows could not read this window.'),{notStarted:true});return one;}finally{await shot.cleanup();}},
          scroll:async(direction,amount)=>{checkPermission?.();return (await systemHost.call({action:'scroll',direction,amount,target,talbyPid:process.pid},{timeout:6000}))?.method;},
          page:async direction=>{checkPermission?.();const turn=keyCodes({type:'keys',repeat:1,combo:direction==='up'?'page up':'page down'});await systemHost.call({action:'press-keys',mods:turn.mods,key:turn.key,repeat:1,target,talbyPid:process.pid},{timeout:6000});}});
        const appName=require('./core/window-control.cjs').labelFor(found.window.app)||found.window.app||'this app';
        if(found.found){
          const b=found.hit.box,w=found.window.bounds,sx=w.width/found.image.width,sy=w.height/found.image.height;
          await showNumbers(found.window,[{name:found.hit.text,kind:'Text',bounds:{x:Math.round(w.x+b.x*sx),y:Math.round(w.y+b.y*sy),width:Math.max(1,Math.round(b.width*sx)),height:Math.max(1,Math.round(b.height*sy))}}],{highlight:true,signal});
          // The mark belongs to this view of the page: once you scroll on it would point at nothing, so it goes by itself.
          const mark=numberOverlay;setTimeout(()=>{if(mark&&numberOverlay===mark)hideNumbers();},5000).unref?.();
        }
        return {message:seek.seekReply(found,intent.query,way,appName),kind:'window',evidence:{state:found.found&&found.scrolls?'verified':'unchanged',method:'ocr-read'}};}
      if(intent.op==='show'){runtime.set('executing','Finding what you can click…');
        const {window:w,items}=await desktopBridge.listFront({talbyPid:process.pid,signal});
        if(!items.length)throw Object.assign(new Error('This window doesn’t share any clickable controls with Windows. Try “click” with the button’s name.'),{notStarted:true});
        signal.throwIfAborted();checkPermission?.();await showNumbers(w,items,{signal});const app=require('./core/window-control.cjs').labelFor(w.app)||w.app;
        return {message:`Showing ${items.length} numbers in ${app}. Say “click” and a number, for example “click 3”. Say “hide numbers” to clear them.`,kind:'window',evidence:{state:'unchanged',method:'uia-read'}};}
      if(intent.op==='find'){runtime.set('executing','Looking for it…');
        const {window:w,items}=await desktopBridge.listFront({talbyPid:process.pid,signal});
        const app=require('./core/window-control.cjs').labelFor(w.app)||w.app||'this app';
        signal.throwIfAborted();checkPermission?.();hideNumbers();const near=intent.near?controlGuide.neighbor(items,intent.query,intent.near):null,picks=intent.near?(near?[near]:[]):controlGuide.matches(items,intent.query);
        if(!picks.length)return {message:`I couldn’t find “${intent.query}” among the controls ${app} shares with Windows. Say “show numbers” to see everything you can click there.`,kind:'window',evidence:{state:'unchanged',method:'uia-read'}};
        await showNumbers(w,picks,{highlight:true,signal});
        const list=picks.map((p,i)=>`${i+1}. ${p.name||'Unnamed'} (${p.kind.replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase()})`).join('\n');
        return {message:picks.length===1?`Here it is in ${app}: “${picks[0].name}”, marked 1. Say “click 1” to press it, or “hide numbers”.`:`Here’s where to look in ${app}, best match first:\n${list}\nSay “click” and a number to press one, or “hide numbers”.`,kind:'window',evidence:{state:'unchanged',method:'uia-read'}};}
      const shown=numberOverlay;if(!shown){const end=overlayEnd&&Date.now()-overlayEnd.at<180000?overlayEnd:null;throw Object.assign(new Error(end?require('./core/target-lifecycle.cjs').explain(end.reason,end.detail,'numbers'):'Say “show numbers” first, then “click” and a number.'),{notStarted:true});}
      if(shown.guide)return {message:'This guide only points. Say “next guide step” or “stop guide”.',kind:'window',evidence:{state:'unchanged',method:'uia-read'}};
      const item=shown.items[intent.number-1];if(!item)throw Object.assign(new Error(`There’s no number ${intent.number}. The numbers go up to ${shown.items.length}.`),{notStarted:true});
      if(require('./core/risky-click.cjs').riskyName(item.name)&&!(lastGoAhead&&lastGoAhead.request===`click ${intent.number}`&&Date.now()-lastGoAhead.at<=8000)){await issueApproval(`click ${intent.number}`,{window:shown.window});return {message:require('./core/risky-click.cjs').confirmMessage(item.name),kind:'window',evidence:{state:'unchanged',method:'uia-read'}};}
      lastGoAhead=null;hideNumbers();runtime.set('executing',`Clicking ${intent.number}…`);
      const r=await desktopBridge.clickRef(item.ref,shown.window.handle,{signal,at:item.bounds});
      return {message:`Clicked ${intent.number} (“${r.clicked}”).${r.state?` It’s now ${r.state.toLowerCase()}.`:''}`,kind:'window',evidence:r.verified?{state:'verified',method:'uia-read-back'}:{state:'handoff',method:'uia-invoke'}};
    }
    // "Click Save": the named control in the app in front (TalbyDesktopHost, UI Automation).
    // The text you selected, tidied in place without an AI (CAT-A611): pasted as one step, so one undo takes it back.
    if(intent.type==='click'&&intent.edit==='tidy'){
      if(!systemHost?.available)throw Object.assign(new Error('Tidying the selected text needs Talby on 64-bit Windows.'),{notStarted:true});
      checkPermission?.();signal.throwIfAborted();hideNumbers();
      const front=async()=>(await systemHost.call({action:'foreground'},{timeout:2000}))?.window;
      const {edits=0,...done}=await require('./core/tidy-lines.cjs').tidySelection(intent.put,{front,bridge:desktopBridge,talbyPid:process.pid,label:require('./core/window-control.cjs').labelFor,signal,
        selection:window=>copySelection(window),
        paste:async(words,window,landed)=>{
          const saved=await clip.save().catch(()=>null),codes=require('./core/key-press.cjs').keyCodes({type:'keys',combo:'ctrl+v',repeat:1});clipHistory.pause();
          try{
            await clip.writeText(words.replace(/\n/g,'\r\n'));checkPermission?.();signal.throwIfAborted();
            if((await front())?.handle!==window.handle)throw Object.assign(new Error('Another window came to the front, so nothing was changed.'),{notStarted:true});
            await systemHost.call({action:'press-keys',mods:codes.mods,key:codes.key,repeat:1,target:window,talbyPid:process.pid},{timeout:6000});
            // The app reads the clipboard in its own time: it is given back only after the new words are there, or after a moment.
            for(const wait of [60,140,250]){await new Promise(r=>setTimeout(r,wait));if(await landed())return true;}
            return false;
          }finally{await clip.restore(saved).catch(()=>{});await clipHistory.resume();}
        }});
      selectedAt=Date.now();selectedEdit=edits;return done;
    }
    if(intent.type==='click'&&intent.how==='select'){
      if(!desktopBridge||process.platform!=='win32')throw Object.assign(new Error('Selecting text by voice needs Talby on Windows.'),{notStarted:true});
      if(privateActive())return {message:require('./core/private-mode.cjs').REFUSAL,kind:'window',evidence:{state:'unchanged',method:'ocr-read'}};
      checkPermission?.();signal.throwIfAborted();hideNumbers();
      const at=screen.dipToScreenPoint(screen.getCursorScreenPoint()),{windowsOcr}=require('./core/screen-text.cjs'),{blocked}=require('./core/screen-memory.cjs');
      const {edits=0,...done}=await require('./core/select-words.cjs').selectWords(intent,{point:{x:Math.round(at.x),y:Math.round(at.y)},bridge:desktopBridge,talbyPid:process.pid,label:require('./core/window-control.cjs').labelFor,signal,
        blocked:w=>blocked({app:w.app,title:w.title}),
        ...(()=>{const front=async()=>{checkPermission?.();if(!systemHost?.available)throw new Error('Changing text needs Talby on 64-bit Windows. Nothing was changed.');return (await systemHost.call({action:'foreground'},{timeout:2000}))?.window;};
          return {rewrite:async(instruction,original)=>{
              const target=await front(),{writeIntent,plainWriting}=require('./core/write-mode.cjs');runtime.set('executing','Rewriting it…');
              const answer=smokeMode?smokeRewrite:await askOwnAI(writeIntent(instruction,{selection:original,style:db.settings.writingStyle?.text}).text,{signal});
              if(answer===null||answer===undefined)throw new Error('Rewriting needs the on-device AI or your free cloud sign-in. Nothing was changed.');
              // The app is asked again just before typing: the same window, with the same text still selected.
              const now=await front();if(now?.handle!==target?.handle||(await copySelection(now)).trim()!==original.replace(/\r\n?/g,'\n').trim())return null;
              return plainWriting(answer);},
            type:async words=>systemHost.call({action:'type',text:words,target:await front(),talbyPid:process.pid},{timeout:30000}),
            erase:async({forward,back,arrow})=>{const target=await front();for(const [combo,times] of [['delete',forward],['backspace',back],[arrow,arrow?1:0]])if(times){const codes=require('./core/key-press.cjs').keyCodes({type:'keys',combo,repeat:times});await systemHost.call({action:'press-keys',mods:codes.mods,key:codes.key,repeat:times,target,talbyPid:process.pid},{timeout:6000});}}};})(),
        read:async w=>{const shot=await captureWindowFile(w);try{const {results:[one]=[]}=await windowsOcr([shot.file],{signal,words:true});if(!one?.ok)throw Object.assign(new Error('Windows could not read this window.'),{notStarted:true});return one;}finally{await shot.cleanup();}}});
      selectedAt=Date.now();selectedEdit=edits;return done;
    }
    if(intent.type==='click'&&intent.at==='pointer'){
      if(!desktopBridge||process.platform!=='win32')throw Object.assign(new Error('Clicking where the mouse is needs Talby on Windows.'),{notStarted:true});
      checkPermission?.();signal.throwIfAborted();
      const at=screen.dipToScreenPoint(screen.getCursorScreenPoint());
      return require('./core/pointer-click.cjs').clickPointer(intent,{point:{x:Math.round(at.x),y:Math.round(at.y)},bridge:desktopBridge,talbyPid:process.pid,label:require('./core/window-control.cjs').labelFor,signal});
    }
    if(intent.type==='click'&&process.platform==='darwin'){
      if(intent.want)throw Object.assign(new Error(`On a Mac I can’t see yet whether “${intent.name}” is ticked, so I left it alone. Say “click ${intent.name}” to press it.`),{notStarted:true});
      // macOS: the Swift helper presses the named control through the Accessibility API.
      const mac=macBridge();if(!mac.available())throw Object.assign(new Error('Clicking on a Mac needs the Talby helper, which is not installed in this build.'),{notStarted:true});
      checkPermission?.();signal.throwIfAborted();runtime.set('executing',`Clicking “${intent.name}”…`);
      let r;try{r=await mac.clickFront(intent.name,intent.pick);}catch(error){throw Object.assign(error,{notStarted:true});}
      if(r.matches>1&&!r.clicked)return {message:`“${intent.name}” appears ${r.matches} times in the app in front. Say “click ${intent.name} 2” to choose one. Nothing was clicked.`,kind:'window',evidence:{state:'unchanged',method:'ax-read'}};
      if(!r.clicked)throw Object.assign(new Error(`I couldn’t find “${intent.name}” in the app in front. Say it exactly as it’s written.`),{notStarted:true});
      return {message:`Clicked “${intent.name}” in the app in front.`,kind:'window',evidence:{state:'handoff',method:'ax-press'}};
    }
    if(intent.type==='click'){
      if(!desktopBridge||process.platform!=='win32')throw Object.assign(new Error('Clicking needs Talby on Windows.'),{notStarted:true});
      checkPermission?.();signal.throwIfAborted();runtime.set('executing',`${intent.want?(intent.want==='on'?'Ticking':'Unticking'):'Clicking'} “${intent.name}”…`);
      const byName=()=>desktopBridge.clickFront(intent.name,{pick:intent.pick,want:intent.want,part:intent.part,talbyPid:process.pid,signal});
      // Not on screen, but known to be inside something: that is opened first, then it is clicked (CAT-A519).
      const inside=async()=>{
        if(intent.part||intent.want||intent.how||!appMap.knows(fullMap(),intent.name))return null;
        let {window,items}=await desktopBridge.listFront({talbyPid:process.pid,signal});const app=window?.app||'',opened=[];
        for(const name of appMap.route(fullMap(),app,intent.name)){
          const opener=items.find(i=>appMap.opens(i)&&i.name.trim().toLowerCase()===name.trim().toLowerCase());if(!opener)continue;
          checkPermission?.();signal.throwIfAborted();await desktopBridge.clickRef(opener.ref,window.handle,{signal});opened.push(opener.name);
          await new Promise(r=>setTimeout(r,250));({window,items}=await desktopBridge.listFront({talbyPid:process.pid,popups:true,signal}));
        }
        if(!opened.length)return null;
        const item=controlGuide.matches(items,intent.name)[0];
        // It is no longer there: the place was wrong, so it is forgotten.
        if(!item){keepMap(appMap.forget(db.settings.appMap,app,intent.name));return null;}
        if(item.popup){const b=item.bounds;await desktopBridge.clickPoint({x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2),handle:window.handle},{talbyPid:process.pid,signal});return {window,clicked:item.name,kind:item.kind,opened};}
        return {...await byName(),opened};
      };
      let r;try{if(intent.how)throw Object.assign(new Error('not_found'),{code:'not_found'});r=await byName();}
      catch(error){if(!/not_found|couldn't find/i.test(error.message))throw error;
        r=await inside().catch(failure=>{if(signal.aborted)throw failure;return null;});
        if(!r){
        // A picture can’t tell reliably whether a box is ticked, so a tick is never guessed from one.
        if(intent.part)throw Object.assign(new Error(`I couldn’t find a ${intent.part==='field'?'text box':'dropdown'} called “${intent.name}” in the app in front, so I did nothing. Say “show numbers” to see what’s there.`),{notStarted:true});
        if(intent.want)throw Object.assign(new Error(`I couldn’t find a box or switch called “${intent.name}” that shows Windows whether it’s ticked, so I changed nothing. Say “click ${intent.name}” to press it anyway.`),{notStarted:true});
        // The app doesn't name that control for Windows: read the window's own pixels on this PC and click the words (goal S8).
        runtime.set('executing',`Looking for “${intent.name}” on screen…`);
        try{r=await clickBySightFront(intent,signal);}
        catch(sightError){if(signal.aborted||sightError.cancelled)throw sightError;if(sightError.code==='not_found'||sightError.notStarted)throw Object.assign(new Error(`I couldn’t find “${intent.name}” in the app in front, by name or on screen. Say it exactly as it’s written.`),{notStarted:true,seen:sightError.seen,frontApp:sightError.frontApp,pictureSize:sightError.pictureSize});throw sightError;}}}
      if(r.sight){const app=require('./core/window-control.cjs').labelFor(r.window?.app||'')||'the app in front';
        if(r.choices)return {message:`“${intent.name}” appears ${r.total} times in ${app}:\n${r.choices.map((c,i)=>`${i+1}. ${c.name}`).join('\n')}\n\nSay “click ${intent.name} 2” to choose one. Nothing was clicked.`,kind:'window',evidence:{state:'unchanged',method:'ocr-read'}};
        return {message:`${intent.how==='right'?'Right-clicked':intent.how==='double'?'Double-clicked':'Clicked'} “${r.clicked}” in ${app}. ${intent.how?'I found the words on screen':'This app doesn’t name its buttons for Windows, so I found the words on screen'}. The picture was read on this PC and deleted.`,kind:'window',evidence:{state:'handoff',method:'ocr-click'}};}
      const app=require('./core/window-control.cjs').labelFor(r.window?.app||'')||'the app in front';
      // Two boxes with that name: stop here, so a following “type” can never land in the wrong one.
      if(r.choices&&intent.part)throw Object.assign(new Error(`${r.total} ${intent.part==='field'?'text boxes':'dropdowns'} in ${app} are called “${intent.name}”: ${r.choices.map(c=>c.name).join(', ')}. I did nothing. Say “show numbers”, then the number you mean.`),{notStarted:true});
      if(r.choices)return {message:`${r.total} controls in ${app} are called “${intent.name}”:\n${r.choices.map((c,i)=>`${i+1}. ${c.name} (${c.kind.replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase()})`).join('\n')}\n\nSay “${intent.want?`${intent.want==='on'?'tick':'untick'} the second ${intent.name}`:`click ${intent.name} 2`}” to choose one. Nothing was clicked.`,kind:'window',evidence:{state:'unchanged',method:'uia-read'}};
      if(intent.want)return require('./core/screen-control.cjs').tickReply(r,intent.want,app);
      if(!blockedWindow(r.window))keepMap(pressTrail.press(db.settings.appMap,r.window?.app||'',{name:r.clicked,kind:r.kind}));
      return {message:`Clicked “${r.clicked}” in ${app}.${r.opened?` It was inside “${r.opened.join('”, then “')}”, so I opened that first.`:''}${r.state?` It’s now ${r.state.toLowerCase()}.`:''}`,kind:'window',evidence:r.verified?{state:'verified',method:'uia-read-back'}:{state:'handoff',method:'uia-invoke'}};
    }
    // Keys and scrolling go to the app in front, the one the person was using when they spoke.
    if(intent.type==='keys'){
      if(!systemHost?.available)throw Object.assign(new Error('Pressing keys needs Talby on 64-bit Windows.'),{notStarted:true});
      const {keyCodes,describeKeys}=require('./core/key-press.cjs');
      const target=(await systemHost.call({action:'foreground'},{timeout:2000}))?.window;
      if(resource.expectedWindow)require('./core/input-window.cjs').verifyInputWindow(resource.expectedWindow,target);
      if(resource.expectedApp)await require('./core/plan-focus.cjs').verifyFocus(resource.expectedApp,target,systemHost,signal);
      if(!target||target.pid===process.pid)throw Object.assign(new Error('Click into the app you want, then say it by voice, for example “Hey Talby, scroll down”.'),{notStarted:true});
      checkPermission?.();signal.throwIfAborted();runtime.set('executing',describeKeys(intent)+'…');
      if(intent.text){
        // Typed into the app in front, with the dictation helper's checks: same window, never a password field or Talby itself.
        const result=await systemHost.call({action:'type',text:intent.text,target,talbyPid:process.pid},{timeout:30000});
        const app=result?.window?.app||target.app||'the app in front',n=[...intent.text].length;
        return {message:`Typed ${n} character${n===1?'':'s'} in ${require('./core/window-control.cjs').labelFor?.(app)||app}. Ctrl+Z in that app takes it back.`,kind:'window',evidence:{state:'handoff',method:'send-input'}};
      }
      const codes=keyCodes(intent);
      const result=await systemHost.call(codes?{action:'press-keys',mods:codes.mods,key:codes.key,repeat:intent.repeat,target,talbyPid:process.pid}:{action:'scroll',direction:intent.scroll,amount:intent.repeat,target,talbyPid:process.pid},{timeout:6000});
      const app=result?.window?.app||target.app||'the app in front';
      // CAT-A273: after a shortcut, look at the window in front again; say what changed only when it really did (a new title or window), never a guess.
      let seen='';
      // Shortcuts that open a dialog or a new window get a few looks (to 1.2 s); everything else one quick look, so plain keys stay instant.
      if(codes&&!intent.scroll){try{const {keysChange,keyWaits}=require('./core/outcome-check.cjs'),waits=keyWaits(intent.combo);
        for(const ms of waits){await new Promise(r=>setTimeout(r,ms));const after=(await systemHost.call({action:'foreground'},{timeout:1500}))?.window;seen=keysChange(target,after);if(seen)break;}}catch{/* a missed read-back only means no claim */}}
      return {message:`${describeKeys(intent)} in ${require('./core/window-control.cjs').labelFor?.(app)||app}.${seen?' '+seen:''}`,kind:'window',evidence:seen?{state:'verified',method:'win32-window'}:{state:'handoff',method:'send-input'}};
    }
    if(intent.type==='show-desktop'||intent.type==='start-menu'||intent.type==='recycle-bin'||intent.type==='power'){
      if(process.platform!=='win32')throw Object.assign(new Error('This needs Talby on Windows.'),{notStarted:true});
      const windowsDir=process.env.SystemRoot||'C:\\Windows',exec=(file,args,timeout=8000)=>new Promise((resolve,reject)=>require('node:child_process').execFile(file,args,{windowsHide:true,timeout},(error,stdout)=>error?reject(error):resolve(String(stdout||''))));
      checkPermission?.();signal.throwIfAborted();
      // Explorer's own shell commands; explorer.exe reports exit code 1 even when it worked, so its result is not an error.
      if(intent.type==='start-menu'){
        // One Windows key press (down, then up) sent by Windows itself; nothing is typed.
        const script="Add-Type -Namespace T -Name K -MemberDefinition '[System.Runtime.InteropServices.DllImport(\"user32.dll\")] public static extern void keybd_event(byte v,byte s,uint f,System.UIntPtr e);';[T.K]::keybd_event(0x5B,0,0,[System.UIntPtr]::Zero);[T.K]::keybd_event(0x5B,0,2,[System.UIntPtr]::Zero)";
        await exec(path.join(windowsDir,'System32','WindowsPowerShell','v1.0','powershell.exe'),['-NoProfile','-NonInteractive','-Command',script],6000);
        return {message:'Opened the Start menu. Say it again to close it.',kind:'window',evidence:{state:'handoff',method:'send-input'}};}
      if(intent.type==='show-desktop'){await exec(path.join(windowsDir,'explorer.exe'),['shell:::{3080F90D-D7AD-11D9-BD98-0000947B0257}']).catch(()=>{});
        return {message:'Showing the desktop. Say “Show my desktop” again to bring your windows back.',kind:'window',evidence:{state:'handoff',method:'shell-launch'}};}
      if(intent.type==='recycle-bin'){await exec(path.join(windowsDir,'explorer.exe'),['shell:RecycleBinFolder']).catch(()=>{});
        return {message:intent.op==='empty'?'Opened the Recycle Bin. To empty it, choose “Empty Recycle Bin” at the top. Talby never deletes files for you.':'Opened the Recycle Bin.',kind:'file',evidence:{state:'handoff',method:'shell-open-folder'}};}
      const {powerArgs,powerMessage}=require('./core/everyday-extras.cjs');
      if(intent.op==='sleep'){
        await exec(path.join(windowsDir,'System32','WindowsPowerShell','v1.0','powershell.exe'),['-NoProfile','-NonInteractive','-Command','Add-Type -AssemblyName System.Windows.Forms;[void][System.Windows.Forms.Application]::SetSuspendState([System.Windows.Forms.PowerState]::Suspend,$false,$false)'],20000).catch(()=>{});
        return {message:powerMessage(intent),kind:'system',committed:true,evidence:{state:'handoff',method:'power-command'}};
      }
      try{await exec(path.join(windowsDir,'System32','shutdown.exe'),powerArgs(intent));lastPower=['shutdown','restart'].includes(intent.op)&&!intent.delay?{at:Date.now()}:null;}
      catch(error){
        // 1116: nothing was scheduled. 1190: a shutdown is already scheduled.
        if(intent.op==='cancel'&&error.code===1116)return {message:'There’s no scheduled shutdown or restart to cancel.',kind:'system',evidence:{state:'unchanged',method:'power-command'}};
        if(error.code===1190)throw Object.assign(new Error('A shutdown or restart is already scheduled. Say “Cancel the shutdown” first.'),{notStarted:true});
        throw Object.assign(new Error('Windows refused the request. '+(intent.op==='cancel'?'Nothing was cancelled.':'The computer will not shut down or restart.')),{notStarted:true});
      }
      return {message:powerMessage(intent),kind:'system',committed:intent.op!=='cancel',evidence:{state:intent.op==='cancel'?'verified':'handoff',method:'power-command'}};
    }
    if(intent.type==='address'){checkPermission?.();await shell.openExternal(intent.url);
      return {message:`Sent ${intent.host} to your default browser. The page itself was not checked.`,kind:'website',committed:true,commitMessage:'The website request was sent before cancellation completed.',evidence:{state:'handoff',method:'browser-url-handoff'}};}
    if(intent.type==='known-folder'&&intent.size){runtime.set('executing','Adding up file sizes…');checkPermission?.();return require('./core/folder-size.cjs').runFolderSize(knownFolderPath(intent.folder),KNOWN_FOLDERS[intent.folder]);}
    if(intent.type==='known-folder'){const folder=knownFolderPath(intent.folder);if(intent.folder==='screenshots'&&!fs.existsSync(folder))throw Object.assign(new Error('There are no screenshots yet. Say “Take a screenshot” and it’s saved in Pictures › Screenshots.'),{notStarted:true});checkPermission?.();const claimed=await early.claim('folder',intent.folder),problem=claimed.done?'':await shell.openPath(folder);
      if(problem)throw Object.assign(new Error(`Windows couldn’t open your ${KNOWN_FOLDERS[intent.folder]} folder.`),{notStarted:true});
      return {message:`Opened your ${KNOWN_FOLDERS[intent.folder]} folder.${headStart(claimed)}`,kind:'file',evidence:{state:'handoff',method:'shell-open-folder'}};}
    if(intent.type==='app-search'){runtime.set('executing','Looking through your Start menu…');
      return runAppSearch(intent,{signal,startApps:async({signal}={})=>(await startIndex.get({signal})).map(entry=>entry.name),builtIn:windowsBuiltIn,dirs:[process.env.APPDATA&&path.join(process.env.APPDATA,'Microsoft','Windows','Start Menu','Programs'),process.env.ProgramData&&path.join(process.env.ProgramData,'Microsoft','Windows','Start Menu','Programs')]});}
    if(intent.type==='briefing'){runtime.set('executing','Putting your briefing together…');
      const greek=/[\u0370-\u03ff]/.test(currentChat()?.messages.filter(m=>m.role==='user').at(-1)?.text||'');let weather=null,weatherNote='';
      // Weather, calendar and Tolby's look load together, and a slow one never holds the briefing up.
      const [outside,signals]=await Promise.all([greek&&db.weatherPlace?runWeather({type:'weather',op:'forecast',day:'today',question:'general'},{fetch:(url,options)=>net.fetch(url,options),home:db.weatherPlace,saveHome:place=>persistField('weatherPlace',place),signal:AbortSignal.any([signal,AbortSignal.timeout(2000)]),greek}).then(x=>({weather:{state:'loaded',value:x.message}}),()=>({weather:{state:'failed'}})):db.weatherPlace?sources.read(['weather'],{wait:2000,signal}):{},tolbySignals(signal,{need:['calendar','disk','downloads'],wait:2000})]);
      if(db.weatherPlace){weather=outside.weather?.value||null;if(!weather)weatherNote=greek?'Ο καιρός δεν είναι διαθέσιμος αυτή τη στιγμή.':outside.weather?.state==='late'?'The weather hasn’t answered yet. Ask again in a moment.':'The weather isn’t available right now.';}
      else weatherNote=greek?'Πες «Μένω στην Αθήνα» για να περιλαμβάνεται ο καιρός.':'Say “I live in Athens” (or your town) to include the weather.';
      let calendar=null;try{const cal=sources.peek('calendar')?.value;if(cal?.connected)calendar=calendarAnswer(cal.events,'today').replace(/^You have/,'Calendar: you have').replace(/^Your calendar is clear today\./,'Calendar: nothing today.');else if(signals.late.includes('calendar'))calendar=lateNote(['calendar']);}catch{calendar=null;}
      // Tolby adds what the briefing itself doesn't cover (clashes, meetings with no reminder, disk, Downloads); tasks are already listed above.
      let noticed='';try{const tolby=require('./core/tolby.cjs'),level=tolby.normalizeLevel(db.settings.tolby);if(level!=='off'){const found=tolby.scan(signals).filter(f=>!/^(?:overdue|duplicate|stale)/.test(f.id));noticed=tolby.report(found,{level,dismissed:db.settings.tolbyDismissed||[],brief:true}).text;}}catch{}
      return {message:buildBriefing({tasks:db.tasks,reminders:db.reminders,timers:db.timers.filter(t=>!t.fired).map(t=>({label:t.label,remainingMs:remaining(t)})),weather,weatherNote,calendar,greek})+(noticed?'\n'+noticed:''),kind:'briefing',evidence:{state:'verified',method:'local-state'}};}
    if(intent.type==='speak'){runtime.set('executing',intent.op==='read'?'Starting to read…':intent.op==='selection'?'Reading your selection…':'Updating Talby’s voice…');
      return runSpeech(intent,{engine:speechEngine,settings:db.settings,lastAnswer:lastAnswerText(),readSelection:systemHost?.available?readForegroundSelection:undefined,save:async patch=>{persistField('settings',{...db.settings,...patch});return db.settings;}});}
    if(intent.type==='repeat'){const messages=currentChat()?.messages||[];const last=[...messages].reverse().find(m=>m.role==='assistant'&&m.status!=='streaming'&&m.kind!=='repeat');if(!last)throw Object.assign(new Error('There’s nothing to repeat yet.'),{notStarted:true});return {message:last.text,kind:'repeat'};}
    // Research: sources from Wikipedia, written up by the person's own AI (free cloud first, then this PC).
    if(intent.type==='define'){runtime.set('executing','Looking it up…');
      return runDefine(intent,{fetch:askAhead.fetch,signal,ask:async(prompt,{signal})=>{
        if(normalizeMode(db.settings.routeMode)!=='local'&&freeCloud?.usable()===true){try{return (await freeCloud.ask(prompt,[],signal)).answer;}catch(error){if(signal.aborted)throw error;}}
        if(localEngine()?.installed()===true){let shown=0;const label=intent.mode==='report'?'Writing your report':'Writing your brief';const answer=await localEngine().ask(prompt,[],signal,{},text=>{const words=String(text).split(/\s+/).filter(Boolean).length;if(words-shown>=15){shown=words;runtime.set('executing',`${label}… ${words} words so far`);}});noteLocalUse();return answer;}
        return null;}});}
    // "Research A and B, compare them, and prepare a document": sources for every workstream at once, one cited file.
    if(intent.type==='workstreams')return runWorkstreams(intent,{fetch:(url,options)=>net.fetch(url,options),signal,progress:text=>runtime.set('executing',text),
      onTopic:({topic,completed,total,count,failed})=>runtime.set('executing',
        'Research · '+completed+' of '+total+' · '+topic+' · '+(failed?'unavailable':count===1?'1 source':count+' sources')),
      save:saveDeliverable,ask:askOwnAI});
    if(intent.type==='news'){runtime.set('executing','Reading the headlines…');return runNews(intent,{fetch:askAhead.fetch,signal});}
    if(intent.type==='research'){runtime.set('executing','Reading the sources…');
      return runResearch(intent,{fetch:(url,options)=>net.fetch(url,options),signal,saveReport:saveResearchFile,ask:async(prompt,{signal})=>{
        runtime.set('executing',intent.mode==='report'?'Writing your report with citations…':'Writing your brief with citations…');
        if(normalizeMode(db.settings.routeMode)!=='local'&&freeCloud?.usable()===true){try{return (await freeCloud.ask(prompt,[],signal)).answer;}catch(error){if(signal.aborted)throw error;}}
        if(localEngine()?.installed()===true){const answer=await localEngine().ask(prompt,[],signal,{},()=>{});noteLocalUse();return answer;}
        return null;}});}
    if(intent.type==='weather'){runtime.set('executing','Checking the forecast…');const greek=/[\u0370-\u03ff]/.test(currentChat()?.messages.filter(m=>m.role==='user').at(-1)?.text||'')||/[\u0370-\u03ff]/.test(intent.place||'');
      return runWeather(intent,{fetch:askAhead.fetch,home:db.weatherPlace,saveHome:place=>persistField('weatherPlace',place),signal,greek});}
    if(intent.type==='media'||intent.type==='now-playing'){if(!systemHost)throw new Error('Media controls are unavailable.');return runMedia(intent,{host:systemHost,signal});}
    if(intent.type==='files'){
      const scope=memoryScope();if(!scope||!folderAccess)throw new Error('Wait for a verified profile before using connected folders.');
      runtime.set('executing',intent.op==='recent'?'Looking through your connected folders…':'Working on your files…');
      return fileOps().run(scope,intent,{signal});
    }
    if(intent.type.startsWith('folder-')){
      const scope=memoryScope();if(!scope||!folderAccess)throw new Error('Wait for a verified profile before using connected folders.');
      if(intent.type==='folder-connections'){const data=await folderAccess.view(scope);return {message:data.folders.length?data.folders.map(f=>f.label+' · '+(f.mode==='organize'?'Read, create & organize files':f.mode==='create'?'Read & create new files':'Read only')).join('\n'):'No folders connected. Open Access & extensions to choose a working folder.',kind:'file'};}
      if(intent.type==='folder-list'){const data=await folderAccess.list(scope,intent.folder,'',signal);return {message:data.folder+'\n\n'+(data.entries.map(e=>(e.kind==='folder'?'Folder: ':e.kind==='link'?'Link (not followed): ':'')+e.name).join('\n')||'This folder is empty.')+(data.truncated?'\n[Showing the first 200 entries]':''),kind:'file'};}
      if(intent.type==='folder-find'){
        const data=await folderAccess.list(scope,intent.folder,'',signal),query=intent.query.toLowerCase();
        const matches=data.entries.filter(entry=>entry.kind==='file'&&(query.startsWith('.')?entry.name.toLowerCase().endsWith(query):entry.name.toLowerCase().includes(query)));
        const result=matches.length?matches.map(entry=>entry.name).join('\n'):'No matches among the scanned files.';
        return {message:data.folder+' · top-level files\n\n'+result+(data.truncated?'\nScanned 200 entries. More files may match.':''),kind:'file'};
      }
      if(intent.type==='folder-report')return combinedFolderReport(scope,intent.folder,signal);
      if(intent.type==='folder-brief'||intent.type==='folder-reconcile')return createFolderWorkReport(scope,intent,signal);
      if(intent.type==='folder-read'){const file=await folderAccess.read(scope,intent.folder,intent.relative,signal);selectedFile={...file,accessScope:scope};db.files.push({name:file.name,size:file.size});db.files=db.files.slice(-100);save();return {message:file.folder+' / '+file.relative+' · '+file.size+' bytes\n\n'+file.text.slice(0,12000)+(file.text.length>12000?'\n[Preview limited to 12,000 characters]':''),kind:'file'};}
      const result=await folderAccess.create(scope,intent.folder,intent.relative,intent.text,signal);
      return {message:'Created and verified '+result.folder+' / '+result.name+'.',kind:'note',saved:true,committed:true,
        preview:{text:intent.text,truncated:false}};
    }
    if(intent.type==='timer'){const active=db.timers.filter(t=>!t.fired);if(active.length>=50)throw Object.assign(new Error('You have 50 active timers. Cancel a timer before adding another.'),{notStarted:true});const item={id:randomUUID(),label:intent.label||require('./core/everyday-commands.cjs').timerName(intent.seconds),reminder:!!intent.label,seconds:intent.seconds,due:Date.now()+intent.seconds*1000,fired:false,...(intent.run?{run:intent.run}:{}),...(intent.back?{back:true}:{}),...(thisNow?.label===intent.label&&intent.label?{about:thisNow.about}:{})};saveTimers([...active,item]);if(intent.run)return {message:require('./core/later.cjs').laterMessage(intent),kind:'timer',timerId:item.id,committed:true,commitMessage:'This was saved before cancellation completed.',evidence:{state:'verified',method:'timer-read-back'}};const alarmAt=/^(?:Alarm|Ξυπνητήρι) \((\d{1,2}:\d\d(?: [AP]M)?)\)$/.exec(intent.label||'');return {message:alarmAt?`Alarm set for ${alarmAt[1]}${new Date(Date.now()+intent.seconds*1000).toDateString()!==new Date().toDateString()?' tomorrow':''}, ${humanDuration(intent.seconds)} from now. It rings while your PC is awake and Talby is running.`:intent.label?require('./core/remind-moment.cjs').setMessage(intent):`Timer set for ${humanDuration(intent.seconds)}.`,kind:'timer',timerId:item.id,committed:true,commitMessage:'This timer was saved before cancellation completed.',evidence:{state:'verified',method:'timer-read-back'}};}
    if(intent.type==='spotify-media')return controlSpotify(intent.action,signal);
    if(intent.type==='spotify-find'){
      runtime.set('executing','Looking for the track in Spotify Desktop…');
      return findSpotify(intent.query,intent.play,signal,async(uri,captureSignal)=>windowsApps.open(await windowsApps.prepare('spotify',uri,captureSignal),captureSignal,checkPermission),checkPermission);
    }
    if(intent.type==='website'){let head='';
      if(resource?.app)await windowsApps.open(resource.app,signal,checkPermission);
      else head=await openWeb(intent.url);
      return {message:(resource?.app?`Sent ${intent.target} to Chrome and verified a Chrome window. The page itself was not checked.`:`Sent ${intent.target} to your default browser. The page itself was not checked.`)+head,kind:'website',committed:true,commitMessage:'The website request was sent before cancellation completed.',evidence:{state:'handoff',method:'browser-url-handoff'}};
    }
    if(intent.type==='app'){
      const claimed=await early.claimApp(intent.target),opened=await windowsApps.open(resource.app,signal,checkPermission);
      try{if(require('./core/tolby.cjs').normalizeLevel(db.settings.tolby)!=='off'&&!db.settings.tolbyHabitsOff){const hb=require('./core/habits.cjs').record(db.settings.tolbyHabits,String(intent.target||''));db.settings={...db.settings,tolbyHabits:hb};persistField('settings',db.settings);}}catch{}
      return {message:(opened.existing&&!claimed.done?`${appNames[intent.target]} is already open. Windows confirmed its window.`:`Opened ${appNames[intent.target]}. Windows confirmed its window.`)+headStart(claimed),
        kind:'app',committed:!opened.existing,commitMessage:'The app opened before cancellation completed.',evidence:{state:'verified',method:'win32-window'}};
    }
    // Quick notes go straight to Documents\Talby notes.md: no picker, read back before Talby says so.
    if(intent.type==='note'){signal.throwIfAborted();return runQuickNote(intent.text,{file:notesFile()});}
    if(intent.type==='history-search'){runtime.set('executing','Looking through your browser history…');return runHistorySearch(intent,{history:range=>readHistory(range),open:async url=>{checkPermission?.();await shell.openExternal(url);}});}
    if(intent.type==='bookmark-search'){runtime.set('executing','Looking through your bookmarks…');return runBookmarkSearch(intent,{bookmarks:()=>readBookmarks()});}
    if(intent.type==='site-find'){runtime.set('executing','Looking through your bookmarks…');return runSiteFind(intent,{bookmarks:()=>readBookmarks(),open:async url=>{checkPermission?.();await shell.openExternal(url);}});}
    if(intent.type==='notes'){runtime.set('executing',intent.op==='open'?'Opening your notes…':'Reading your notes…');return runNotes(intent,{file:notesFile(),openPath:file=>shell.openPath(file)});}
    if(intent.type==='file'){const file=await chooseTextFile(signal);return {message:file.name+' · '+file.size.toLocaleString()+' bytes\n\n'+file.text.slice(0,12000)+(file.text.length>12000?'\n[Preview limited to 12,000 characters]':''),kind:'file'};}
    if(intent.type==='analyze'){if(!selectedFile)await chooseTextFile(signal);await refreshConnectedSelection(signal);const analysis=analyzeTable(selectedFile.text);return {message:selectedFile.name+'\n\n'+tableSummary(analysis),kind:'analysis',visual:{values:analysis.columns.filter(c=>c.numeric).map(c=>Math.abs(c.sum)).slice(0,6).map((v,_i,all)=>v/Math.max(1,...all)),rows:analysis.rows.length,columns:analysis.headers.length}};}
    if(intent.type==='report')return createPDFReport(signal);
    if(intent.type==='export')return exportConversation(signal);
    if(intent.type==='tally')return {message:require('./core/tally.cjs').report(localTally.summary(db.tally)),kind:'system'};
    if(intent.type==='timer-list'){const active=db.timers.filter(t=>!t.fired);return {message:active.length?active.map(t=>t.label+' — '+humanDuration(Math.ceil(remaining(t)/1000))+' left'+(t.paused?' · paused':'')+'.').join('\n'):'No active timers or reminders.',kind:'timer'};}
    if(intent.type==='timer-control'){
      // Voice control of the one timer it can mean; with several, the Timers list has a button for each.
      const op=intent.op,active=db.timers.filter(t=>!t.fired),name=t=>t.reminder&&t.label?'“'+t.label+'”':'your timer';
      if(!active.length)return {message:'There’s no active timer or alarm right now.',kind:'timer',evidence:{state:'unchanged',method:'local-state'}};
      const candidates=op==='pause'?active.filter(t=>!t.paused):op==='resume'?active.filter(t=>t.paused):active;
      if(!candidates.length)return {message:active.length===1?(op==='pause'?'Your timer is already paused.':'Your timer is already running.'):(op==='pause'?'All your timers are already paused.':'None of your timers is paused.'),kind:'timer',evidence:{state:'unchanged',method:'local-state'}};
      if(candidates.length>1)return {message:'There are '+candidates.length+' timers that could mean. Use the buttons in Timers & Actions to choose one.',kind:'clarify',evidence:{state:'unchanged',method:'local-state'}};
      const chosen=candidates[0],before=remaining(chosen);
      saveTimers(controlTimer(db.timers.map(timer=>({...timer})),{id:chosen.id,action:op,...(op==='extend'?{minutes:intent.minutes}:{})}));broadcast();
      const saved=db.timers.find(t=>t.id===chosen.id),left=saved?remaining(saved):0;
      const ok=saved&&(op==='pause'?saved.paused===true:op==='resume'?!saved.paused:left>=before+intent.minutes*60000-2000);
      if(!ok)throw Object.assign(new Error('The timer change could not be confirmed. Check Timers & Actions.'),{mayHaveRun:true});
      const leftText=humanDuration(Math.max(1,Math.round(left/1000)));
      const message=op==='pause'?`Paused ${name(saved)} with ${leftText} left. Say “resume the timer” to continue.`:op==='resume'?`Resumed ${name(saved)}. ${leftText} left.`:`Added ${intent.minutes} ${intent.minutes===1?'minute':'minutes'} to ${name(saved)}. ${leftText} left.`;
      return {message,kind:'timer',committed:true,commitMessage:'The timer change was saved before cancellation completed.',evidence:{state:'verified',method:'timer-read-back'}};
    }
    // "Stop the alarm" right after one went off means that alarm, which has already finished:
    // never cancel tomorrow's alarm by mistake.
    if(intent.type==='timer-cancel'&&intent.alarm===true&&!intent.all&&db.timers.some(t=>t.fired&&/^(?:Alarm|Ξυπνητήρι)(?: \(|$)/.test(t.label||'')&&Date.now()-t.due>=0&&Date.now()-t.due<120000))
      return {message:'That alarm has already gone off, so nothing is ringing. Your other alarms are unchanged.',kind:'timer',committed:false,evidence:{state:'unchanged',method:'local-state'}};
    if(intent.type==='timer-cancel'){const alarm=intent.alarm===true,onlyReminders=intent.reminder===true,active=db.timers.filter(t=>!t.fired&&(!alarm||/^(?:Alarm|Ξυπνητήρι)(?: \(|$)/.test(t.label||''))&&(!onlyReminders||t.reminder&&!/^(?:Alarm|Ξυπνητήρι)(?: \(|$)/.test(t.label||'')));if(!active.length)return {message:alarm?'No alarms are set.':onlyReminders?'No reminders are set.':'No active timers or reminders to cancel.',kind:'timer',evidence:{state:'unchanged',method:'local-state'}};if(!intent.all&&active.length>1)return {message:alarm?'There are '+active.length+' alarms set. Choose one from Timers & Actions, or say “Cancel all alarms”.':(onlyReminders?'There are '+active.length+' reminders set. Choose one from Timers & Actions, or say “Cancel all reminders”.':'There are '+active.length+' active timers. Choose one from Timers & Actions, or say “Cancel all timers”.'),kind:'clarify'};const ids=new Set((intent.all?active:[active[0]]).map(t=>t.id));saveTimers(db.timers.filter(t=>!ids.has(t.id)));return {message:alarm?(ids.size===1?((at)=>at?'Alarm for '+at+' cancelled.':'Alarm cancelled.')(String(active[0].label).match(/\((\d{2}:\d{2})\)/)?.[1]):ids.size+' alarms cancelled.'):ids.size+(onlyReminders?' reminder':' timer')+(ids.size===1?'':'s')+' cancelled.',kind:'timer',committed:true,commitMessage:'The timer changes were saved before cancellation completed.',evidence:{state:'verified',method:'timer-read-back'}};}
    if(intent.type==='search'){
      if(intent.browser==='talby-chrome')return searchChrome(intent.query,{browser:browserBridge,resource,signal,checkPermission});
      const browser=resource?.app?'Chrome':'your default browser';let head='';
      if(resource?.app)await windowsApps.open(resource.app,signal,checkPermission);
      else head=await openWeb(intent.lucky?luckyURL(intent.query,intent.site):intent.site?siteSearchURL(intent.site,intent.query):'https://www.google.com/search?q='+encodeURIComponent(intent.query));
      if(intent.lucky)return {message:'Opening the top '+(intent.site?SEARCH_SITES[intent.site].name+' ':'')+'result for “'+intent.query+'” in '+browser+'. If it isn’t the one you wanted, say “Search for '+intent.query+'” to see them all.'+head,kind:'website',committed:true,commitMessage:'The browser was sent to the top result before cancellation completed.',evidence:{state:'handoff',method:'browser-url-handoff'}};
      if(intent.site==='directions')return {message:wayTo(intent.query)+' in '+browser+', with the time and the traffic.'+head,kind:'website',committed:true,commitMessage:'The directions were opened before cancellation completed.',evidence:{state:'handoff',method:'browser-url-handoff'}};
      return {message:'Sent a '+(intent.site?SEARCH_SITES[intent.site].name:'Google')+' search for “'+intent.query+'” to '+browser+'. Check the tab for results.'+head,kind:'website',committed:true,commitMessage:'The search request was sent before cancellation completed.',evidence:{state:'handoff',method:'browser-url-handoff'}};
    }
    if(intent.type==='mic-off'){audioStop(true);return {message:'Microphone is off. Enable voice again in Settings.',kind:'voice'};}
    if(intent.type==='stopwatch'){const next=stopwatchStep(stopwatchState,intent.op);stopwatchState=next.state;return {message:next.message,kind:'stopwatch',evidence:{state:intent.op==='status'?'unchanged':'verified',method:'local-state'}};}
    if(intent.type==='system'&&intent.control==='keep-awake'){
      // Electron holds a Windows wake request (SetThreadExecutionState) while Talby runs; it ends on its own.
      clearTimeout(keepAwake?.timer);if(keepAwake&&powerSaveBlocker.isStarted(keepAwake.id))powerSaveBlocker.stop(keepAwake.id);const had=!!keepAwake;keepAwake=null;
      if(!intent.minutes)return {message:had?'Your PC can sleep again as usual.':'Your PC already sleeps as usual; Talby isn’t keeping it awake.',kind:'system',evidence:{state:had?'verified':'unchanged',method:'local-state'}};
      const id=powerSaveBlocker.start('prevent-display-sleep'),until=new Date(Date.now()+intent.minutes*60000);
      keepAwake={id,until,timer:setTimeout(()=>{if(keepAwake?.id===id){powerSaveBlocker.stop(id);keepAwake=null;}},intent.minutes*60000)};keepAwake.timer.unref?.();
      if(!powerSaveBlocker.isStarted(id))throw new Error('Windows didn’t accept the request to stay awake.');
      const span=intent.minutes%60?`${intent.minutes} minutes`:intent.minutes===60?'1 hour':`${intent.minutes/60} hours`;
      return {message:`Your PC and screen will stay awake until ${clockTime(until)} (${span}) while Talby is running. Say “Let my PC sleep” to stop early.`,kind:'system',evidence:{state:'verified',method:'local-state'}};
    }
    if(intent.type==='system'){if(!systemHost&&!['disk',...require('./core/pc-info.cjs').INFO_CONTROLS].includes(intent.control))throw new Error('Quick computer controls are unavailable.');runtime.set('executing','Changing a computer setting…');return runSystemAction(intent,{host:systemHost,signal,waitForLock,setRadio:(kind,state,options)=>require('./core/radios.cjs').setRadio(kind,state,options),remembered:rememberedWindow(signal),pcInfo:{...whoIsMe(),downloads:app.getPath('downloads'),online:async({signal}={})=>(await require('./core/pc-info.cjs').checkInternet({fetch,signal})).ok===true,displays:()=>require('electron').screen.getAllDisplays()},openSettings:async uri=>{if(!SETTINGS_URIS.has(uri))throw new Error('Unsupported settings page.');if(!(await early.claim('settings',intent.page||intent.control)).done)await shell.openExternal(uri);}});}
    if(intent.type==='clipboard'){runtime.set('executing',intent.op==='read'?'Reading what you copied…':intent.op==='copy-answer'?'Copying the answer…':'Updating the copied text…');return runClipboardAction(intent,{clipboard:clip,state:clipboardState,lastAnswer:lastAnswerText(),saveNote:text=>dispatchLocal({type:'note',text},signal)});}
    if(intent.type==='screen-text'){runtime.set('executing',intent.source==='screenshots'?'Looking through your screenshots…':'Reading the text…');
      return runScreenText(intent,{signal,cache:screenTextCache,dir:path.join(app.getPath('pictures'),'Screenshots'),
        // A private, temporary capture: read, then removed with its folder before Talby answers.
        capture:async()=>{const dir=await fs.promises.mkdtemp(path.join(app.getPath('temp'),'talby-read-'));const cleanup=async()=>{for(const name of await fs.promises.readdir(dir).catch(()=>[]))if(/\.png$/i.test(name))await fs.promises.unlink(path.join(dir,name)).catch(()=>{});await fs.promises.rmdir(dir).catch(()=>{});};
          try{await takeScreenshot({type:'screenshot',target:'screen'},{capturer:desktopCapturer,screen,dir,hideTalby});const [name]=await fs.promises.readdir(dir);return {file:path.join(dir,name),cleanup};}catch(error){await cleanup().catch(()=>{});throw error;}},
        copyText:async text=>{await clip.writeText(text);if(await clip.readText()!==text)throw new Error('The text could not be copied. Try again.');}});}
    // A screenshot is often read next: have the text reader ready.
    if(intent.type==='screenshot')warmOcr();
    if(intent.type==='screenshot'){runtime.set('executing','Taking the screenshot…');return takeScreenshot(intent,{capturer:desktopCapturer,screen,dir:intent.folder?app.getPath(intent.folder):path.join(app.getPath('pictures'),'Screenshots'),
      // Talby's own windows step aside for the capture and come back afterwards.
      hideTalby,
      windowsFor:async name=>{if(!systemHost?.available)return null;const want=processesFor(name);
        // If Windows is slow to list its windows, match the window by its title instead of failing the capture.
        let windows=[];try{({windows=[]}=await systemHost.call({action:'apps'},{signal,timeout:3000}));}catch(error){if(error.cancelled)throw error;return null;}return windows.filter(w=>w.pid!==process.pid&&want.processes.includes(String(w.app).toLowerCase())).map(w=>({handle:w.handle,label:want.label,width:w.width,height:w.height}));}});}
    if(intent.type==='window'){if(!systemHost)throw new Error('App window control is unavailable.');runtime.set('executing',intent.op==='list'?'Checking your open apps…':'Updating the app window…');const done=await runWindowAction(intent,{host:systemHost,signal,remembered:rememberedWindow(signal),talbyPid:process.pid});
      // Windows changed: an app look taken earlier in a multi-step plan (“restart Notepad”) is stale now.
      if(intent.op!=='list')windowsApps?.noteWindowChange?.();return done;}
    throw new Error('Unsupported local action.');
}
// A file dropped on the window stands in for the file picker, once, for a few seconds.
let droppedFile=null;
async function chooseTextFile(signal){
  const dropped=droppedFile&&Date.now()-droppedFile.at<5000?droppedFile.path:'';droppedFile=null;
  // The window is brought forward first, so the file picker isn't hidden behind other apps.
  if(!smokeMode){main.show();main.focus();}
  const result=dropped?{filePaths:[dropped]}:smokeSelection('open')||await dialog.showOpenDialog(main,{title:'Choose a file for Talby to read',properties:['openFile'],filters:[{name:'Documents, text and tables',extensions:['txt','md','csv','tsv','json','pdf','docx','xlsx']},{name:'All files',extensions:['*']}]});signal?.throwIfAborted();
  if(result.canceled||!result.filePaths?.length)throw Object.assign(new Error('The file window was closed without choosing a file. Say “Read a file” to try again, or name it, for example “Summarize report.pdf” from a connected folder.'),{notStarted:true});
  const file=result.filePaths[0],ext=path.extname(file).toLowerCase(),textual=['.txt','.md','.csv','.tsv','.json'].includes(ext);
  if(!textual&&!['.pdf','.docx','.xlsx'].includes(ext))throw Object.assign(new Error('Choose a text, Markdown, CSV, TSV, JSON, PDF, Word (.docx) or Excel (.xlsx) file.'),{notStarted:true});
  // One open handle for the size check and the read, so the file can’t be swapped in between.
  const handle=await fs.promises.open(file,'r');let stat,bytes;
  try{stat=await handle.stat();if(!stat.isFile()||stat.size>(textual?256000:25*1024*1024))throw Object.assign(new Error(textual?'Choose a text file smaller than 256 KB.':'Choose a document smaller than 25 MB.'),{notStarted:true});bytes=await handle.readFile();}finally{await handle.close();}
  let text;
  if(textual){text=bytes.toString('utf8');if(text.includes('\0'))throw new Error('This appears to be a binary file. Choose a text file.');}
  else{try{text=extractDocumentText(ext,bytes);}catch(error){throw Object.assign(new Error(`${path.basename(file)} couldn’t be read: ${error.message}`),{notStarted:true});}if(text.length>256000)text=text.slice(0,256000);}
  signal?.throwIfAborted();selectedFile={name:path.basename(file),size:stat.size,text};db.files.push({name:selectedFile.name,size:stat.size});db.files=db.files.slice(-100);save();return selectedFile;
}
async function refreshConnectedSelection(signal){if(!selectedFile?.folderId)return;const scope=memoryScope();if(!scope||scope!==selectedFile.accessScope){selectedFile=null;throw new Error('Choose the file again in the current profile.');}selectedFile={...await folderAccess.read(scope,selectedFile.folderId,selectedFile.relative,signal),accessScope:scope};}
async function exportConversation(signal){if(!smokeMode)main.show();const result=smokeSelection('save')||await dialog.showSaveDialog(main,{title:'Export conversation',defaultPath:'Talby conversation.md',filters:[{name:'Markdown',extensions:['md']}]});signal?.throwIfAborted();if(result.canceled)throw new Error('Conversation was not exported.');const text='# Talby conversation\n\n'+currentChat().messages.map(m=>'## '+(m.role==='user'?'You':'Talby')+'\n\n'+m.text).join('\n\n');await atomicDocument(result.filePath,text);return {message:'Conversation exported and verified.',kind:'file',saved:true};}
async function createPDFReport(signal,destination){
  await refreshConnectedSelection(signal);
  let content;if(selectedFile){const analysis=/\.(csv|tsv)$/i.test(selectedFile.name)?analyzeTable(selectedFile.text):null;content=reportHTML({...selectedFile,analysis});}else content=reportHTML({name:'Talby conversation',text:currentChat().messages.map(m=>(m.role==='user'?'You: ':'Talby: ')+m.text).join('\n\n')});
  return savePDFReport(content,signal,{destination});
}
async function combinedFolderReport(scope,folder,signal){
  const listing=await folderAccess.list(scope,folder,'',signal);
  if(listing.truncated)throw new Error('Choose a connected folder with at most 200 top-level entries for a complete report.');
  const entries=listing.entries.filter(entry=>entry.kind==='file'&&/\.(csv|tsv)$/i.test(entry.name));
  if(!entries.length||entries.length>8)throw new Error('Choose a connected folder with one to eight top-level CSV or TSV files.');
  const summaries=[];
  for(const entry of entries){
    runtime.set('executing',`Reading table ${summaries.length+1} of ${entries.length}…`);
    try{
      const file=await folderAccess.read(scope,folder,entry.name,signal);
      const analysis=analyzeTable(file.text);
      const summary=tableSummary(analysis,{footnote:false});
      summaries.push(file.name+'\n'+summary.slice(0,5800)+(summary.length>5800?'\nColumn details limited to 5,800 characters.':''));
    }catch(error){
      signal?.throwIfAborted();
      throw new Error(`Could not summarize ${entry.name}. ${error.message} No PDF was saved.`);
    }
  }
  const note='Table totals are calculated independently. Ambiguous values and columns with mixed units are omitted.';
  const content=reportHTML({name:listing.folder+' · Combined table report',text:note+'\n\n'+summaries.join('\n\n──────────────────\n\n')});
  runtime.set('executing',`Choose where to save your ${entries.length}-table report…`);
  return savePDFReport(content,signal,{defaultPath:'Talby combined table report.pdf',combinedCount:entries.length,beforeSave:()=>folderAccess.folder(scope,folder)});
}
async function createFolderWorkReport(scope,intent,signal){
  const folder=intent.folder;
  let report,title,summary;
  if(intent.type==='folder-brief'){
    const listing=await folderAccess.list(scope,folder,'',signal);
    if(listing.truncated)throw new Error('Choose a connected folder with at most 200 top-level entries so Talby can find every note.');
    const entries=listing.entries.filter(entry=>entry.kind==='file'&&/\.(txt|md)$/i.test(entry.name));
    if(!entries.length||entries.length>8)throw new Error('Choose a connected folder with one to eight top-level TXT or Markdown notes.');
    const files=[];
    for(const entry of entries){
      runtime.set('executing',`Reading note ${files.length+1} of ${entries.length}…`);
      files.push(await folderAccess.read(scope,folder,entry.name,signal));
    }
    report=makeBrief(files,intent.purpose);
    title=report.title;
    summary=`${report.excerptCount} cited excerpts from ${report.sourceCount} ${report.sourceCount===1?'note':'notes'}.`;
  }else{
    runtime.set('executing','Comparing the two tables…');
    const left=await folderAccess.read(scope,folder,intent.left,signal);
    const right=await folderAccess.read(scope,folder,intent.right,signal);
    report=reconcileTables(left,right,intent.key);
    title='Table reconciliation';
    const {matched,changed,onlyLeft,onlyRight}=report.totals;
    summary=`${matched} unchanged · ${changed} changed · ${onlyLeft} only in ${left.name} · ${onlyRight} only in ${right.name}.`;
  }
  runtime.set('executing','Choose where to save your PDF…');
  const content=reportHTML({name:title,sections:report.sections});
  const saved=await savePDFReport(content,signal,{
    defaultPath:'Talby '+title.toLowerCase()+'.pdf',exclusive:true,beforeSave:()=>folderAccess.folder(scope,folder)
  });
  return {...saved,message:summary+'\n'+saved.message};
}
// Prints a self-contained page to PDF bytes (no scripts, no remote content) and checks the result.
async function htmlToPdf(html,signal){
  const id=randomUUID();reports.set(id,html);const win=new BrowserWindow({show:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,javascript:false}});secureWindow(win);
  try{await win.loadURL('talby://report/'+id);signal?.throwIfAborted();const pdf=await win.webContents.printToPDF({pageSize:'A4',printBackground:true,preferCSSPageSize:true});if(pdf.subarray(0,5).toString()!=='%PDF-'||pdf.length<500)throw new Error('the PDF could not be verified');return pdf;}
  finally{reports.delete(id);win.destroy();}
}
async function savePDFReport(content,signal,{destination,defaultPath='Talby report.pdf',combinedCount,beforeSave,exclusive=false}={}){
  if(!destination){if(!smokeMode)main.show();const result=smokeSelection('save')||await dialog.showSaveDialog(main,{title:'Save your local PDF report',defaultPath,filters:[{name:'PDF document',extensions:['pdf']}]});signal?.throwIfAborted();if(result.canceled)throw new Error('PDF report was not saved.');destination=result.filePath;}
  if(path.extname(destination).toLowerCase()!=='.pdf')throw new Error('Choose a filename ending in .pdf.');
  const id=randomUUID();reports.set(id,content);const win=new BrowserWindow({show:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,javascript:false}});secureWindow(win);
  try{
    await win.loadURL('talby://report/'+id);signal?.throwIfAborted();
    const pdf=await win.webContents.printToPDF({pageSize:'A4',printBackground:true,preferCSSPageSize:true});
    signal?.throwIfAborted();
    if(pdf.subarray(0,5).toString()!=='%PDF-'||pdf.length<500)throw new Error('PDF generation could not be verified.');
    await beforeSave?.();
    signal?.throwIfAborted();
    await atomicDocument(destination,pdf,{exclusive,signal,beforePublish:beforeSave});
    const message=combinedCount?`Verified a local PDF with ${combinedCount} table summaries.\n${destination}`:'PDF report created locally and verified: '+path.basename(destination);
    return {message,kind:'report',saved:true,committed:true};
  }finally{reports.delete(id);win.destroy();}
}
// The speed badge: how long the request took, from reaching Talby to the checked result (or,
// for answers, to the first words). Measured here, shown under the reply, never estimated.
function stampSpeed(since,ms,firstWordMs,answer,source=null){
  try{
    const message=[...(currentChat()?.messages||[])].reverse().find(m=>m.role==='assistant'&&m.time>=since-5);
    if(!message||message.kind==='error'||message.status==='interrupted'||!Number.isFinite(ms)||ms<0||ms>600000)return;
    message.doneMs=Math.round(ms);
    // Where the result came from, shown under it: done on this PC, or live from the web.
    if(source&&!message.route&&!['clarify','error','briefing'].includes(message.kind))message.route=source;if(answer&&Number.isFinite(firstWordMs)&&firstWordMs>=0&&firstWordMs<ms)message.firstWordMs=Math.round(firstWordMs);
    // Kept beside the settings, not inside them: counting must never look like a settings change to “Undo that”.
    const tally=localTally.add(db.tally,message.route);if(tally)db.tally=tally;
    save();broadcast();
  }catch{}
}
// “When I open Zoom, pause the music” (CAT-A389). Nothing is looked at while there are no rules, and only what the rules
// need is looked at: windows every 2 s, the battery once a minute. The power cable and the lock screen are told by Windows.
const rulesOf=()=>db.settings.rules||[],ruleWatch=new (require('./core/rules.cjs').RuleWatch)();let ruleTimer=null,guessedRule=null,ruleBusy=false,ruleBatteryAt=0,ruleDownload=null;
function saveRules(rules){persistField('settings',{...db.settings,rules});syncRules();}
async function rulesRequest(intent,signal){
  const r=require('./core/rules.cjs'),rules=rulesOf();
  if(intent.op==='list')return r.listMessage(rules);
  if(intent.op==='remove'){
    const gone=r.pickRules(rules,intent.which);if(!gone.length)return rules.length?'I don’t have that rule. Say “Show my rules” to see them.':'You have no rules, so there is nothing to stop.';
    saveRules(rules.filter(x=>!gone.includes(x)));undoJournal.record({label:gone.length>1?`Deleted ${gone.length} rules.`:'Deleted a rule.',self:true,run:async()=>{saveRules([...rulesOf(),...gone.filter(x=>!rulesOf().some(y=>y.id===x.id))]);return gone.length>1?'Your rules are back.':'Your rule is back.';}});
    return gone.length>1?`Deleted all ${gone.length} rules.`:`Deleted: ${r.ruleText(gone[0]).replace(/^./,c=>c.toLowerCase())}.`;
  }
  const every=require('./core/every-day.cjs'),rule=intent.rule.on==='clock'?every.begin({id:randomUUID(),...intent.rule}):{id:randomUUID(),...intent.rule};let note='';
  if(!r.cleanRules([rule]).length)throw Object.assign(new Error('That rule is too long for me to keep. Try it in fewer words.'),{notStarted:true});
  // “6 am” right after “every day at 6” was read as the evening: the corrected one takes its place.
  const wrong=rule.on==='clock'&&guessedRule&&Date.now()-guessedRule.at<120000?rules.find(x=>x.id===guessedRule.id&&x.run===rule.run&&x.time!==rule.time):null;if(wrong)rules.splice(0,rules.length,...rules.filter(x=>x!==wrong));
  const twin=rules.find(x=>r.same(x,rule)&&x.every===rule.every);if(twin)return 'I already do that. Say “Show my rules” to see them all.';
  if(rules.length>=r.MAX_RULES)return `You have ${r.MAX_RULES} rules, which is the most I keep. Say “Show my rules” and delete one first.`;
  if(rule.on==='unplug'||rule.on==='plug'||rule.on.startsWith('battery-')){
    const battery=systemHost?await systemHost.call({action:'status'},{signal,timeout:3000}).then(x=>x?.battery,()=>null):null;
    if(!battery||battery.present===false)return 'This PC has no battery, so that would never happen here.';
  }
  if(rule.on==='timer'&&!db.timers.some(t=>!t.fired&&!t.run))note='No timer is running yet, so I’ll wait for the next one.';
  if(rule.on==='desk')deskTime.learn(rule);
  // A rule about the start needs Talby to be there at the start.
  if(rule.on==='start'&&!smokeMode&&app.isPackaged){const item=require('./core/start-up.cjs').loginItem(app),s=item.read();if(!s.on||s.blocked)note=item.set(true)?'For that I now start with Windows too, without opening a window.':'Windows didn’t let me start with it. Switch Talby on in Settings, Apps, Startup, or this can’t happen.';}
  // "Mute until the timer ends" (CAT-A408): now, and back again by a rule that runs once. Never started if its end can't come.
  if(intent.now){
    const never=rule.on==='timer'&&!db.timers.some(t=>!t.fired&&!t.run)?'No timer is running':rule.on==='app-close'&&systemHost?.available&&!((await systemHost.call({action:'apps'},{signal,timeout:3000}).catch(()=>null))?.windows||[{app:require('./core/window-control.cjs').processesFor(rule.app).processes[0]}]).some(w=>require('./core/window-control.cjs').processesFor(rule.app).processes.includes(String(w.app).toLowerCase()))?`${rule.app} isn’t open`:'';
    if(never)return `${never}, so I wouldn’t know when to stop. I changed nothing.`;
    const done=await dispatchLocal(intent.now,signal);saveRules([...rulesOf(),rule]);
    undoJournal.record({label:done.message,self:true,run:async signal=>{saveRules(rulesOf().filter(x=>x.id!==rule.id));return (await dispatchLocal(interpretRequest(rule.run,{messages:[]}),signal)).message;}});
    return r.untilMessage(done.message,rule);
  }
  saveRules([...rules,rule]);guessedRule=intent.guessed?{id:rule.id,at:Date.now()}:null;
  if(rule.on==='clock'){
    let late=false;try{late=rule.time!=='first'&&every.lateIsFine(interpretRequest(rule.run,{messages:[]}));}catch{}
    const added=every.addedMessage(rule,{guessed:intent.guessed,late});undoJournal.record({label:added,self:true,run:async()=>{saveRules([...rulesOf().filter(x=>x.id!==rule.id),...(wrong?[wrong]:[])]);return 'That rule is gone.';}});return added;
  }
  undoJournal.record({label:r.addedMessage(rule),self:true,run:async()=>{saveRules(rulesOf().filter(x=>x.id!==rule.id));return 'That rule is gone.';}});
  return r.addedMessage(rule,{note});
}
function hitRules(hits){if(hits.length){ruleWatch.queue(hits);setTimeout(runNextRule,0);}}
function hitRulesOn(on){hitRules(rulesOf().filter(r=>r.on===on));}
function runNextRule(){
  if(!ruleWatch.waiting.length||commandPending||runtime.controller||closing)return;
  const rule=ruleWatch.next();if(!rule||!rulesOf().some(r=>r.id===rule.id))return;
  if(!rule.every)saveRules(rulesOf().filter(r=>r.id!==rule.id));
  const r=require('./core/rules.cjs');
  if(rule.tell){const message=r.toldMessage(rule);addMessage('assistant',message,'answer');voiceNotice=message;if(!smokeMode&&Notification.isSupported())try{new Notification({title:'Talby',body:message.slice(0,180),silent:false}).show();}catch{}save();broadcast();return;}
  command(rule.run,{source:'schedule',later:true}).catch(error=>{addMessage('assistant',`${r.ruleText(rule)}. That didn’t work: ${error.message}`,'answer');save();broadcast();});
}
// Talby's own programs, so it can say “only me”, and when this PC started.
function whoIsMe(){return {mine:[process.execPath,voiceConfig().python],bootedAt:Date.now()-require('node:os').uptime()*1000};}
// How long somebody has really been at this PC (CAT-A398): only how long ago the last key was, never which one.
const deskTime=new (require('./core/desk-time.cjs').DeskTime)();
// "Lock my PC when I'm away for ten minutes" (CAT-A400). Watching a film or being on a call is not being away.
function awayLook(idle){
  if(!rulesOf().some(r=>r.on==='away'))return;
  if(idle>=60000){refreshQuiet();if(keepAwake||situations.silent(db.settings.situation)||quietCache.fullscreen||quietCache.inMeeting||dictation.active||meeting.active)return;}
  hitRules(ruleWatch.away(rulesOf(),idle));
}
function deskLook(){
  if(closing||screenLocked||suspended)return;awayLook(powerMonitor.getSystemIdleTime()*1000);deskTime.look(powerMonitor.getSystemIdleTime()*1000);
  if(!rulesOf().some(r=>r.on==='desk'))return;
  // Not in the middle of a call, a presentation or a film: it is said once that is over.
  refreshQuiet();if(situations.silent(db.settings.situation)||quietCache.fullscreen||quietCache.inMeeting||dictation.active||meeting.active||focusUntil()>Date.now())return;
  hitRules(deskTime.due(rulesOf()));
}
// Which app stopped answering, and a word when it is back (CAT-A410).
let stuckWatch=null;
async function stuckRequest(intent){
  const st=require('./core/stuck.cjs'),say=message=>({type:'help',topic:'note-answer',message}),list=async()=>(await systemHost.call({action:'apps'},{timeout:4000}))?.windows||[];
  if(!systemHost?.available)return say('I can’t see your apps on this PC. Press Ctrl + Shift + Esc to open Task Manager: it marks the one that isn’t responding.');
  let windows;try{windows=(await list()).filter(w=>w.pid!==process.pid);}catch{return say('Windows itself is slow to answer right now. Give it a few seconds and ask me again.');}
  const front=intent.app?'':(await systemHost.call({action:'foreground'},{timeout:1500}).catch(()=>null))?.window?.handle,seen=st.look(windows,{app:intent.app,front});
  if(intent.op==='close'&&seen.watch)return interpretRequest('close '+seen.watch.name,{messages:[]});
  if(seen.watch){stuckWatch??=new st.StuckWatch({list,tell:message=>{if(closing)return;addMessage('assistant',message,'answer');voiceNotice=message;if(!smokeMode&&Notification.isSupported())try{new Notification({title:'Talby',body:message.slice(0,180),silent:false}).show();}catch{}save();broadcast();}});stuckWatch.start(seen.watch);}
  return say(seen.message);
}
function toldRequest(text,intent){
  const t=require('./core/told-me.cjs');if(!t.mayAnswer(intent))return intent;
  const facts=db.settings.told||[],got=t.parseTold(text,facts,{quiet:privateActive()}),say=message=>({type:'help',topic:'note-answer',message});
  if(!got||got.op!=='answer'&&!t.maySave(intent))return intent;
  const keep=told=>persistField('settings',{...db.settings,told}),undo=(label,done)=>undoJournal.record({label,self:true,run:async()=>{keep(facts);return done;}});
  if(got.op==='answer')return say(t.answerMessage(got.hits));
  if(got.op==='list')return say(t.listMessage(facts));
  if(got.op==='refuse')return say(t.REFUSED);
  if(got.op==='unknown')return say(t.unknownMessage(got.what));
  if(got.op==='forget'){if(!got.hits.length)return say('There’s nothing to forget: you haven’t told me anything yet.');keep(facts.filter(f=>!got.hits.includes(f)));undo('Forgot something you told me.','I remember it again.');
    return say(got.hits.length>1?`Forgotten: ${got.hits.length} things you told me. Say “Undo” to bring them back.`:`Forgotten: ${t.toYou(got.hits[0].text).slice(0,120)}.`);}
  const done=t.save(facts,got.text);keep(done.facts);undo('Kept something you told me.','I’ve forgotten that again.');return say(t.savedMessage(got.text,done.old));
}
// The window in front, every few seconds, so "Open what I just closed" knows what it was (CAT-A399). In memory only.
const justClosed=new (require('./core/just-closed.cjs').JustClosed)();let frontBusy=false;
async function frontLook(){
  if(frontBusy||closing||screenLocked||suspended||privateActive()||!systemHost?.available||!smokeMode&&powerMonitor.getSystemIdleTime()>30)return;
  frontBusy=true;try{const w=(await systemHost.call({action:'foreground'},{timeout:1500}))?.window;if(w&&w.pid!==process.pid&&!privateActive())justClosed.look(w);}catch{/* no window in front, or one missed look */}finally{frontBusy=false;}
}
async function justClosedRequest(intent){
  const jc=require('./core/just-closed.cjs'),say=message=>({type:'help',topic:'note-answer',message});
  if(!systemHost?.available)return say('I can’t see your windows on this PC, so I don’t know what was closed.');
  const [recent,answer]=await Promise.all([require('./core/lost-found.cjs').readRecent({dir:recentItemsDir(),folders:true}),systemHost.call({action:'apps'},{timeout:3000}).catch(()=>null)]);
  if(!answer)return say('Windows didn’t tell me which windows are open. Try again in a moment.');
  const open=answer.windows||[],list=jc.choices(justClosed.gone(open),{recent,open});
  if(intent.op==='ask')return say(jc.askMessage(list));
  const pick=list[0];if(!pick)return say(jc.NOTHING);
  // Asked twice, it goes one further back.
  justClosed.forget(pick.entry.id);
  if(pick.file){const files=[pick,...list.slice(1).filter(x=>x.file)].map(x=>x.file).slice(0,5);lostFoundPick={items:files,at:Date.now()};return {type:'help',topic:'lost-found-open',index:0};}
  // A browser brings its own window back, with every tab in it.
  return interpretRequest(pick.kind==='browser'?`open ${pick.name} and reopen the last closed tab`:`open ${pick.name}`,{messages:[]});
}
// "Remind me about this" (CAT-A418): what is in front, by name. Only looked at when asked, and private windows stay private.
let thisNow=null,thisDue=null;
async function reminderThis(text,intent){
  const rm=require('./core/remind-moment.cjs');
  if(rm.OPEN_IT.test(text.trim())&&thisDue&&Date.now()-thisDue.at<30*60000)return {type:'help',topic:'reminder-open'};
  const rule=intent.type==='help'&&intent.topic==='rules'&&intent.op==='add'&&intent.rule?.tell!=='it'&&intent.rule?.tell,label=intent.type==='timer'&&!intent.run?intent.label:rule;
  if(!label||!rm.wantsThis(label)||privateActive()||!systemHost?.available)return intent;
  const front=(await systemHost.call({action:'foreground'},{timeout:1500}).catch(()=>null))?.window;if(front&&front.pid!==process.pid)justClosed.look(front);
  // Typed in Talby's own window: the last window before it. One that may not be remembered is never named.
  const seen=[...justClosed.seen.values()].at(-1);if(!seen||front&&front.pid!==process.pid&&seen.id!==front.handle+':'+front.pid)return intent;
  const {name,web}=rm.windowName(seen.title,require('./core/window-control.cjs').labelFor(seen.app));if(!name)return intent;let about=null;
  if(web){const url=rm.pageFor(name,(await readHistory({from:Date.now()-7*24*3600000,to:Date.now()+60000}).catch(()=>null))?.pages||[]);if(url)about={name,url};}
  else{const file=require('./core/just-closed.cjs').documentOf(seen,await require('./core/lost-found.cjs').readRecent({dir:recentItemsDir(),folders:true}).catch(()=>[]));if(file)about={name:file.name.slice(0,120),link:file.link,...(file.folder?{folder:true}:{})};}
  const named=rm.nameThis(label,name).slice(0,rule?140:240);thisNow=about?{label:named,about}:null;
  return rule?{...intent,rule:{...intent.rule,tell:named}}:{...intent,label:named};
}
// A reminder about a meeting follows the meeting (CAT-A418). Looked at every ten minutes, and only while there is one.
let followBusy=false;
async function followMeetings(){
  const mine=()=>db.timers.filter(t=>t.meeting&&!t.fired&&!t.paused);if(followBusy||closing||suspended||!mine().length)return 0;
  followBusy=true;let changed=0;
  try{
    const cal=await sources.defs.calendar.load(AbortSignal.timeout(8000)),now=Date.now(),rm=require('./core/remind-moment.cjs');if(!cal?.connected||!cal.events)return 0;
    const events=calendarEventsBetween(cal.events,now-12*3600000,now+14*24*3600000,{ids:true});
    for(const timer of mine()){
      const got=rm.moved(timer.meeting,events,now);if(!got)continue;
      const meeting={...timer.meeting,start:got.event.start,end:got.event.end},due=Math.max(now+1000,got.at),message=rm.movedMessage(got,due,now);
      // Further off than a timer may be: it is kept as it is, and looked at again next time.
      if(due-now>608400000)continue;
      saveTimers(db.timers.map(t=>t.id===timer.id?{...t,due,seconds:Math.max(1,Math.round((due-now)/1000)),label:rm.meetingLabel(meeting,due,now),meeting}:t));changed++;
      addMessage('assistant',message,'answer');voiceNotice=message;if(!smokeMode&&Notification.isSupported())try{new Notification({title:'Talby · Reminder moved',body:message.slice(0,180),silent:true}).show();}catch{}
    }
    if(changed){save();broadcast();}
  }catch{/* offline, or the calendar didn't answer: the reminder stays where it is */}finally{followBusy=false;}
  return changed;
}
// "When I'm back" (CAT-A418). A film or a call without a key press is not being away.
function backLook(){
  if(closing||screenLocked||suspended||!rulesOf().some(r=>r.on==='back'))return;
  const idle=powerMonitor.getSystemIdleTime()*1000;
  if(idle>=60000){refreshQuiet();if(situations.silent(db.settings.situation)||quietCache.fullscreen||quietCache.inMeeting||dictation.active||meeting.active)return;}
  hitRules(ruleWatch.back(rulesOf(),idle));
}
// Rules with a clock (CAT-A411): each runs once on its day, and "every morning" waits for the person.
function clockRules(now=new Date(),here=!screenLocked&&powerMonitor.getSystemIdleTime()<60){
  const rules=rulesOf();if(closing||!rules.some(r=>r.on==='clock'))return [];
  const {run,settled,today}=require('./core/every-day.cjs').dueNow(rules,{now,here,read:words=>interpretRequest(words,{messages:[]})});
  if(settled.length){saveRules(rulesOf().map(r=>settled.includes(r.id)?{...r,last:today}:r));hitRules(run);}
  return run;
}
let ruleSensesAt=0;
async function ruleTick(){
  if(!suspended)clockRules();runNextRule();const rules=rulesOf(),needs=on=>rules.some(r=>r.on.startsWith(on));if(ruleBusy||!rules.length||suspended||closing)return;ruleBusy=true;
  try{
    if(needs('online'))hitRules(ruleWatch.connection(rules,net.isOnline()));
    // Slower looks: each one asks Windows a little more.
    if(Date.now()-ruleSensesAt>=(smokeMode?500:4000)&&(needs('camera')||needs('microphone')||needs('headphones'))){
      ruleSensesAt=Date.now();const who=require('./core/who-listens.cjs'),run=require('./core/pc-info.cjs').runTool;
      for(const on of ['camera','microphone'])if(needs(on))hitRules(ruleWatch.uses(rules,on,who.liveNames(await who.readWhoUses(on+'-use',{run,...whoIsMe()}))));else delete ruleWatch.live[on];
      if(needs('headphones')&&systemHost?.available)hitRules(ruleWatch.headphones(rules,require('./core/sound-device.cjs').hasEar((await systemHost.call({action:'output'},{timeout:3000}))?.devices)));else ruleWatch.ears=null;
    }
    if(needs('app-')&&!screenLocked&&systemHost?.available)hitRules(ruleWatch.apps(rules,(await systemHost.call({action:'apps'},{timeout:3000}))?.windows||[]));
    if(needs('battery-')&&systemHost?.available&&Date.now()-ruleBatteryAt>60000){ruleBatteryAt=Date.now();hitRules(ruleWatch.level(rules,(await systemHost.call({action:'status'},{timeout:3000}))?.battery));}
  }catch{/* one missed look: the next one is in two seconds */}finally{ruleBusy=false;}
}
function syncRules(){
  const rules=rulesOf(),want=rules.length>0;
  if(want&&!ruleTimer){ruleTimer=setInterval(ruleTick,smokeMode?500:2000);ruleTimer.unref?.();ruleTick();}else if(!want&&ruleTimer){clearInterval(ruleTimer);ruleTimer=null;}
  if(rules.some(r=>r.on==='download')){
    if(ruleDownload?.active)return;const {DownloadAsk}=require('./core/download-ask.cjs'),list=downloadTeller().list;
    ruleDownload=new DownloadAsk({list,onDone:(file,left)=>{if(left)return;hitRulesOn('download');setTimeout(syncRules,0);},onEnd:()=>setTimeout(syncRules,0)});ruleDownload.start({next:true}).catch(()=>{});
  }else{ruleDownload?.stop();ruleDownload=null;}
}
// “I’m on a call”, “Movie time”, “Be right back” (CAT-A388): a few settings at once, each put back only if Talby changed it.
const situations=require('./core/situations.cjs'),speaksAnswers=()=>db.settings.readAloud&&!situations.silent(db.settings.situation);
function situationDeps(signal){
  const host=systemHost,theme=async on=>{const r=await dispatchLocal({type:'system',control:'dark-mode',state:on?'on':'off'},signal);return {now:on,before:r.undo?!on:on};};
  return {...require('./core/situation-media.cjs').situationMedia({signal}),dark:theme,isDark:async()=>host?/^Dark mode is on/.test((await dispatchLocal({type:'system',control:'state',what:'dark-mode'},signal)).message):null,
    awake:minutes=>dispatchLocal({type:'system',control:'keep-awake',minutes},signal),isAwake:()=>!!keepAwake,quietUntil:db.settings.tolbyQuietUntil||0};
}
async function startSituation(intent,signal){
  const {state,message}=await situations.start(intent,situationDeps(signal),db.settings.situation);
  persistField('settings',{...db.settings,situation:state,tolbyQuietUntil:state.quiet.set});
  undoJournal.record({label:message.split('. ')[0]+'.',self:true,run:async signal=>await endSituation(signal)||'That was already put back.'});
  return message;
}
async function endSituation(signal){
  const done=await situations.end(db.settings.situation,situationDeps(signal));
  if(db.settings.situation)persistField('settings',{...db.settings,situation:null,...(done?{tolbyQuietUntil:done.quietUntil}:{})});
  return done?.message||null;
}
// “I took that as …” goes on whatever answer comes next, by whichever route it is given (CAT-A636).
function complete(message,kind){if(takenAs&&typeof message==='string'){message+=takenAs;takenAs='';}const created=addMessage('assistant',message,kind);return {message,kind,messageId:created.id};}
// Hands off (CAT-A267): while a multi-step job runs, moving the mouse pauses it at the next safe step and Escape twice stops it.
const {HandsOff}=require('./core/hands-off.cjs');const handsOff=new HandsOff();let handsOffTimer=null,escapeBound=false;
function syncHandsOff(){
  const active=!!pausableWorkflow&&!closing;
  if(active&&!handsOffTimer){handsOff.reset();handsOffTimer=setInterval(()=>{try{if(!pausableWorkflow){syncHandsOff();return;}
    const own=(smokeMode&&!smokeCursor)||(!smokeCursor&&Date.now()-(actionDiagnostics?.events?.at(-1)?.at||0)<1200);if(own)handsOff.ack(screen.getCursorScreenPoint());if(!own&&handsOff.sample(smokeCursor||screen.getCursorScreenPoint())==='takeover'&&!pausableWorkflow.requested){pausableWorkflow.requested=true;voiceNotice='You moved the mouse, so Talby will pause after this step. Say “continue” to pick up where it stopped.';handsOffEvents.takeover++;if(!smokeMode){try{spawnNote('Paused: you took over. Say “continue”, or press Esc twice to stop.','orange',7000);}catch{}}broadcast();}}catch{}},120);handsOffTimer.unref?.();}
  if(!active&&handsOffTimer){clearInterval(handsOffTimer);handsOffTimer=null;}
  if(active&&!escapeBound&&!smokeMode){try{escapeBound=globalShortcut.register('Escape',()=>{const v=handsOff.escape();if(v==='stop'){handsOffEvents.stopped++;voiceNotice='Stopped. Nothing else will run.';cancelInteraction();syncHandsOff();}else{voiceNotice='Press Escape again to stop.';if(!smokeMode){try{spawnNote('Press Esc again to stop','red',1800);}catch{}}broadcast();}});}catch{}}
  if(!active&&escapeBound){try{globalShortcut.unregister('Escape');}catch{}escapeBound=false;}
}
const handsOffEvents={takeover:0,stopped:0};let smokeCursor=null;
runtime.on('state',syncHandsOff);
runtime.on('state',()=>{clearTimeout(hideTimer);broadcast();});
runtime.on('settled',()=>{scheduleVoiceDrain();if(voicePhase==='capturing')runtime.set('listening','I’m listening…');});
// Dictation types into the window that was in front when the shortcut was pressed.
// The words are never sent as a command and are not saved to the conversation.
let systemHost=null,dictationBinding=null,writeBinding=null;
// Speech output runs in Talby's main window, using the voices installed in Windows.
const loudness=new (require('./core/whisper.cjs').Loudness)();let lastLoudness={whisper:false};
const speechEngine={
  async call(code){if(!main||main.isDestroyed())throw new Error('Talby’s window is not ready.');return main.webContents.executeJavaScript(code,true);},
  async voices(){const own=naturalVoice?.voices()||[];return [...own,...await this.call('window.talbySpeech?window.talbySpeech.voices():[]')];},
  // The natural voice first when it is the chosen one; Windows finishes, or takes over, whenever it can't (CAT-A361).
  async speak(args){
    if(!voiceNamed(args.voice))return this.system(args);
    const onWindows=async(text,after=false)=>{const voice=pickVoice(await this.call('window.talbySpeech?window.talbySpeech.voices():[]'),{lang:'en'});return voice?this.system({...args,text,voice:voice.name,lang:voice.lang,after}):{started:false};};
    const said=await naturalVoice?.speak({...args,onBroken:rest=>onWindows(rest,true).catch(()=>{})});
    if(!said?.started&&!said?.replaced)return onWindows(args.text);
    if(said.started&&args.untilEnd)await this.ended();return said;
  },
  // Continues a reply that is already being spoken.
  async append(args){if(naturalVoice?.append(args.text))return {started:true};const list=await this.call('window.talbySpeech?window.talbySpeech.voices():[]'),voice=list.find(v=>v.name===args.voice)||pickVoice(list,{lang:'en'});return voice?this.system({...args,voice:voice.name,lang:voice.lang,append:true,after:true}):{started:false};},
  system(args){if(!args.after)naturalVoice?.stop();return this.call(`window.talbySpeech?window.talbySpeech.speak(${JSON.stringify(args)}):{started:false}`);},
  async stop(){liveSpeech?.cancel();liveSpeech=null;const was=naturalVoice?.stop()||false;return await this.call('window.talbySpeech?window.talbySpeech.stop():false')||was;},
  ended(){return this.call('window.talbySpeech?window.talbySpeech.ended():true');},
  // Loads the chosen voice while the person is still talking, so the reply doesn't wait for it.
  warm(){if(voiceNamed(db.settings.speechVoice))naturalVoice?.warm().then(ok=>{if(ok)naturalVoice.prepare(OFTEN_SAID,{voice:db.settings.speechVoice,rate:db.settings.speechRate||1});});},
  // Makes the sound of a reply that is already certain, while the person is still finishing the sentence (CAT-A365).
  expect(text){if(!voiceNamed(db.settings.speechVoice))return;try{const reply=require('./core/early-reply.cjs').expectedReply(interpretRequest(text),{appNames});if(reply)naturalVoice?.prepare([briefSpeech(reply).text],{voice:db.settings.speechVoice,rate:db.settings.speechRate||1,guess:true});}catch{}},
  // “Use a natural voice”: one download, then Talby switches and says hello in it.
  getNatural(){
    const already=naturalModel.status().installing,megabytes=Math.round(naturalModel.downloadBytes/1e6);
    if(!already)naturalModel.ensure().then(async()=>{
      if(closing)return;persistField('settings',{...db.settings,speechVoice:VOICES[0].name});addMessage('assistant','Your natural voice is ready. Say “use a female voice” or “use a different voice” to try the others, or “use the Windows voice” to go back.','speech');broadcast();
      if(!['starting','capturing'].includes(voicePhase))await speechEngine.speak({text:'Hi, this is my new voice.',voice:VOICES[0].name,rate:db.settings.speechRate||1,lang:'en-US'});
    }).catch(error=>{if(!closing){addMessage('assistant',error.userMessage||voiceFailureMessage('other'),'error');broadcast();}});
    return {megabytes,already};
  },
};
// A conversation, not a walkie-talkie: once Talby has said its answer, it listens for the next words the same way it does
// after a silent answer. The short pause lets the room go quiet first. A new request or “stop” in between ends the session.
const OFTEN_SAID=[...Object.values(require('./core/spoken-ack.cjs').WORDS).flat(),'Cancelled.','Stopped.'];
let openFollowup=()=>{};
async function followSpoken(result,sessionToken){
  if(!result?.messageId||!db.settings.followUpEnabled)return;
  await speechEngine.ended();await new Promise(r=>setTimeout(r,250));
  if(closing||!followupSession.bind(sessionToken,voiceContext(),result.messageId))return;
  openFollowup({conversationId:db.active,messageId:result.messageId});
}
let naturalVoice=null,naturalModel=null,liveSpeech=null,meaning=null,meaningModel=null,meaningMissed=null,takenAs='';
// Reads a streamed answer sentence by sentence while the rest is still being written (CAT-A362). English only: other text waits for the whole answer.
async function startLiveSpeech(){
  const voices=await speechEngine.voices(),voice=pickVoice(voices,{lang:'en',preferred:db.settings.speechVoice});if(!voice)return null;
  const quiet=lastLoudness.whisper?{volume:require('./core/whisper.cjs').SOFT_VOLUME}:{},args={voice:voice.name,lang:voice.lang,rate:db.settings.speechRate||1,...quiet},free=()=>!['starting','capturing'].includes(voicePhase);
  return new EarlySpeech({begin:async text=>free()&&(await speechEngine.speak({...args,text,open:true}))?.started===true,more:async text=>free()&&(await speechEngine.append({...args,text}))?.started===true,end:()=>naturalVoice?.end(),restart:text=>speechEngine.speak({...args,text})});
}
function lastAnswerText(){return [...(currentChat()?.messages||[])].reverse().find(m=>m.role==='assistant'&&m.status!=='streaming'&&!['speech','error','repeat'].includes(m.kind))?.text||'';}
const sayingAgain=new (require('./core/say-again.cjs').Again)();
async function readAloud(message,{quiet=false,full=false,again=false}={}){
  try{message=englishReply(message);const text=full?speakableText(message):briefSpeech(message).text;if(!text)return;const voices=await speechEngine.voices();const voice=pickVoice(voices,{lang:'en',preferred:db.settings.speechVoice});
    // Never start talking over a person who has already begun a new request.
    if(voice&&!['starting','capturing'].includes(voicePhase))await speechEngine.speak({text,voice:voice.name,rate:again?sayingAgain.rate(db.settings.speechRate):db.settings.speechRate||1,lang:voice.lang,...(quiet?{volume:require('./core/whisper.cjs').SOFT_VOLUME}:{})});}catch{}
}
// A spoken “Okay” or “Done” now and then (CAT-A321). It never delays the result, gives up if the voice is
// slow to start, and the follow-up microphone waits for it, so Talby doesn't hear itself.
const spokenAck=new (require('./core/spoken-ack.cjs').SpokenAck)();let lastDoneIntent=null,ackSpeech=null,smokeAcks=null;
function maybeSayDone(result,elapsedMs){
  if(smokeMode&&!smokeAcks)return;
  if(db.settings.spokenAcks!==false)refreshQuiet();const hour=new Date().getHours();
  const word=spokenAck.decide({intent:lastDoneIntent,result,elapsedMs,enabled:db.settings.spokenAcks!==false,
    busy:screenLocked||situations.silent(db.settings.situation)||meeting.active||dictation.active||quietCache.fullscreen||quietCache.inMeeting||focusUntil()>Date.now(),
    waiting:voiceInbox.size>0||!!voicePreview||!!currentChat()?.pendingClarification||voicePhase!=='wake',whisper:lastLoudness.whisper,late:hour>=23||hour<7});
  if(!word)return;const seen={text:word.text,started:false,ms:null,phase:null},begunAt=performance.now();smokeAcks?.push(seen);
  let timer;const limit=new Promise(resolve=>{timer=setTimeout(()=>{speechEngine.stop().catch(()=>{});resolve();},2000);});
  const said=(async()=>{const begun=performance.now(),voices=await speechEngine.voices(),voice=pickVoice(voices,{lang:'en',preferred:db.settings.speechVoice});
    if(!voice||performance.now()-begun>500||['starting','capturing'].includes(voicePhase))return;
    const spoke=await speechEngine.speak({text:word.text,voice:voice.name,lang:voice.lang,rate:db.settings.speechRate||1,untilEnd:true,...(word.soft?{volume:require('./core/whisper.cjs').SOFT_VOLUME}:{})});seen.started=!!spoke?.started;if(spoke?.reason)seen.reason=spoke.reason;})().catch(()=>{});
  const mine=ackSpeech=Promise.race([said,limit]).finally(()=>{clearTimeout(timer);seen.ms=Math.round(performance.now()-begunAt);seen.phase=voicePhase;if(ackSpeech===mine)ackSpeech=null;});
}
function fileOps(){return fileOperations??=new FileOperations({access:folderAccess,trash:file=>shell.trashItem(file),reveal:file=>shell.showItemInFolder(file),open:file=>shell.openPath(file),images:createImageCodec(nativeImage),renderChart:renderSvg});}
// Talby steps out of a picture of the screen, and only for as long as that takes: two screen frames as Windows counts
// them, not a fixed wait. Nothing to hide means no wait.
async function hideWindows(windows){
  const shown=windows.filter(w=>w&&!w.isDestroyed()&&w.isVisible());if(!shown.length)return async()=>{};
  shown.forEach(w=>w.setOpacity(0));
  try{if(!systemHost?.available)throw new Error('no helper');await systemHost.call({action:'frames'},{timeout:1000});}
  catch{await new Promise(r=>setTimeout(r,180));}
  return async()=>shown.forEach(w=>{if(!w.isDestroyed())w.setOpacity(1);});
}
const hideTalby=()=>hideWindows([main,pill]);
// Draws an SVG (a chart) into a PNG in a hidden window with scripts off.
async function renderSvg(svg,{width,height}){
  const win=new BrowserWindow({show:false,width,height,useContentSize:true,paintWhenInitiallyHidden:true,webPreferences:{offscreen:true,javascript:false,sandbox:true,contextIsolation:true}});
  try{await win.loadURL('data:image/svg+xml;base64,'+Buffer.from(svg,'utf8').toString('base64'));// A fixed wait on purpose: the first frame an offscreen window paints can still be blank (measured on Windows, 22 Dec).
    await new Promise(r=>setTimeout(r,150));return (await win.webContents.capturePage({x:0,y:0,width,height})).toPNG();}
  finally{if(!win.isDestroyed())win.destroy();}
}
const deliverablesDir=()=>smokeMode?path.join(app.getPath('userData'),'smoke-documents'):path.join(app.getPath('documents'),'Talby documents');
// The person's own AI for a prompt built from public sources: their free cloud when allowed, else on this PC; null when neither is available.
async function askOwnAI(prompt,{signal}){
  if(normalizeMode(db.settings.routeMode)!=='local'&&freeCloud?.usable()===true){try{return (await freeCloud.ask(prompt,[],signal)).answer;}catch(error){if(signal.aborted)throw error;}}
  if(localEngine()?.installed()===true){const answer=await localEngine().ask(prompt,[],signal,{},()=>{});noteLocalUse();return answer;}
  return null;
}
// Writes a new file in dir: "Plan.docx", then "Plan (2).docx" and so on, never replacing one.
async function saveNewFile(dir,name,data){
  await fs.promises.mkdir(dir,{recursive:true});
  const ext=path.extname(name),stem=name.slice(0,name.length-ext.length);
  for(let i=1;i<=50;i++){
    const file=path.join(dir,i===1?name:`${stem} (${i})${ext}`);
    try{await fs.promises.writeFile(file,data,{flag:'wx'});return {path:file,name:path.basename(file)};}catch(error){if(error.code==='EEXIST')continue;throw error;}
  }
  throw new Error('There are already 50 files with that name in Documents › Talby documents.');
}
// Saves an AI-written Word, Excel or PowerPoint file: into the one connected folder that
// allows new files (or the folder named), otherwise Documents\Talby documents. Never replaces
// a file. Returns a line for the answer.
async function saveDeliverable(deliver,answer,signal){
  let built;try{built=buildDeliverable(deliver,answer);if(built.html)built.data=await htmlToPdf(built.html,signal);}catch(error){return `No file was saved: ${plainError(error)}`;}
  const base=safeFileName(built.title)+built.ext;let target,label,folderSave=false;
  const scope=memoryScope();
  if(scope&&folderAccess){try{const folder=await fileOps().folderFor(scope,deliver.folder,'create');const name=await fileOps().saveNew(scope,folder.root,base,built.data);target=path.join(folder.root,name);label=`${folder.label}/${name}`;folderSave=true;}catch(error){if(deliver.folder)return `No file was saved: ${plainError(error)}`;}}
  // No folder allows new files: save straight to Documents\Talby documents as a new file, with no Save window to answer.
  if(!folderSave){
    try{const saved=await saveNewFile(deliverablesDir(),base,built.data);target=saved.path;label=smokeMode?saved.name:`Documents › Talby documents › ${saved.name}`;}
    catch(error){return `No file was saved: ${plainError(error)}`;}
  }
  signal?.throwIfAborted();
  // Read the file back and open it the way Talby reads documents, to be sure it is valid.
  const back=await fs.promises.readFile(target);
  try{if(!back.equals(built.data))throw new Error('changed');if(built.ext==='.pptx')readZip(back);else if(built.ext==='.pdf'){if(back.subarray(0,5).toString()!=='%PDF-')throw new Error('not a PDF');}else extractDocumentText(built.ext,back);}
  catch{return `Talby wrote ${label} but couldn’t verify it. Check the file before using it.`;}
  return `Saved as ${label}${built.detail?` (${built.detail})`:''}.${folderSave?' Say “Undo the last file change” to remove it.':''}`;
}
// "Summarize report.pdf": reads the named file from a connected folder on this PC and turns
// the request into an AI question about its text. Problems become a plain question back.
// "Review the project documents, update my task list, and prepare a status report" (CAT-A186):
// read the connected folder's documents, add the action items to Talby's tasks, then the AI writes
// the report and it is saved as a Word file in that folder. Each step is shown as it happens.
async function projectReview(intent,scope){
  const {reviewPlan,DOC,MAX_FILES}=require('./core/project-review.cjs');
  if(!scope||!folderAccess)return {type:'clarify',message:'Wait for a verified profile before using connected folders.',clarification:{kind:'command'}};
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
  try{
    runtime.set('executing','Finding the project documents…');
    const folders=await fileOps().chosenFolders(scope,intent.folder);
    const {files:found}=await fileOps().walkFiles(folders,{signal:controller.signal,filter:name=>DOC.test(name)&&!/status report/i.test(name)});
    if(!found.length)return {type:'clarify',message:`I found no documents (Word, PDF, text or Markdown) in ${intent.folder?`“${intent.folder}”`:'your connected folders'}.`,clarification:{kind:'command'}};
    const files=[];
    for(const f of found.slice(0,MAX_FILES)){runtime.set('executing',`Reading ${path.basename(f.relative)} (${files.length+1} of ${Math.min(found.length,MAX_FILES)})…`);
      try{const read=await folderAccess.read(scope,f.folder.id,f.relative,controller.signal);if(String(read?.text||'').trim())files.push({name:path.basename(f.relative),text:String(read.text)});}catch{}}
    if(!files.length)return {type:'clarify',message:'None of the project documents had text I could read.',clarification:{kind:'command'}};
    const {tasks,intent:next}=reviewPlan(files,{existing:(db.tasks||[]).filter(t=>!t.done).map(t=>t.title),folder:intent.folder||folders[0].label});
    let list=db.tasks;for(const t of tasks){const r=runTask({type:'task',op:'add',title:t.title},{tasks:list,lastId:lastTaskId,now:new Date()});list=r.tasks;lastTaskId=r.lastId;}
    if(tasks.length)persistField('tasks',list);
    runtime.set('executing','Writing the status report…');
    const added=tasks.length?`Added ${tasks.length} task${tasks.length===1?'':'s'} to your list: ${tasks.map(t=>`“${t.title}”`).join(', ')}.`:'No new action items were found, so your task list is unchanged.';
    return {...next,note:`Reviewed ${files.length} document${files.length===1?'':'s'}${found.length>MAX_FILES?` (the first ${MAX_FILES} of ${found.length})`:''}: ${files.map(f=>f.name).join(', ')}. ${added}`};
  }catch(error){return {type:'clarify',message:controller.signal.aborted?'Reading the project documents took too long.':String(error?.message||'The project documents couldn’t be read.'),clarification:{kind:'command'}};}
  finally{clearTimeout(timer);}
}
// The number overlay: a transparent, click-through window over the app in front. UI Automation gives
// physical pixels; Electron places windows in DIPs, so each rectangle is converted per display.
let seekLooks=[],seekQuick='';let numberOverlay=null,overlayEnd=null; // overlayEnd: why the numbers last went away, so “click 3” can say so (CAT-A312)
function hideNumbers(reason,detail){if(!numberOverlay)return;if(typeof reason==='string')overlayEnd={reason,detail,at:Date.now()};else overlayEnd=null;clearTimeout(numberOverlay.timer);clearTimeout(numberOverlay.watch);const w=numberOverlay.win;numberOverlay=null;if(w&&!w.isDestroyed())w.destroy();}
async function showNumbers(target,items,{highlight=false,guide=null,signal}={}){
  hideNumbers();
  const toDip=r=>process.platform==='win32'&&screen.screenToDipRect?screen.screenToDipRect(null,r):r;
  const area=toDip(target.bounds),rects=items.map(i=>toDip(i.bounds));
  const html=controlGuide.overlayHTML(area,items,rects,{highlight,guide,settings:db.settings});
  const win=new BrowserWindow({x:Math.round(area.x),y:Math.round(area.y),width:Math.max(1,Math.round(area.width)),height:Math.max(1,Math.round(area.height)),transparent:true,frame:false,focusable:false,skipTaskbar:true,resizable:false,hasShadow:false,alwaysOnTop:true,show:false,webPreferences:{javascript:false,sandbox:true,contextIsolation:true}});
  win.setAlwaysOnTop(true,'screen-saver');win.setIgnoreMouseEvents(true);
  const shown=numberOverlay={win,window:target,items,guide,scope:memoryScope(),timer:setTimeout(()=>hideNumbers('expired'),60000)};
  const gone=async()=>shown.scope!==memoryScope()?{reason:'superseded'}:desktopBridge.foregroundReason(target,{signal:AbortSignal.timeout(1500)});
  async function watch(){
    if(numberOverlay!==shown)return;
    try{
      if(shown.scope!==memoryScope())return hideNumbers('superseded');
      if(highlight&&items.length===1&&items[0].ref&&desktopBridge.serve){
        let why={reason:'lost'};
        const bounds=await desktopBridge.locateGuide(target,items[0],{lost:x=>{why=x;},
          signal:AbortSignal.timeout(1500),current:()=>shown===numberOverlay&&shown.scope===memoryScope()
        });
        if(numberOverlay!==shown)return;
        if(!bounds||shown.scope!==memoryScope())return bounds?hideNumbers('superseded'):hideNumbers(why.reason,why.detail);
        const next=toDip(bounds);
        if(['x','y','width','height'].some(k=>rects[0][k]!==next[k])){
          rects[0]=next;
          const moved=controlGuide.overlayHTML(area,items,rects,{highlight,guide,settings:db.settings,redraw:true});
          await win.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(moved));
        }
      }else{
        const why=await gone();
        if(why){if(numberOverlay===shown)hideNumbers(why.reason,why.detail);return;}
      }
    }catch{if(numberOverlay===shown)hideNumbers('lost');return;}
    if(numberOverlay!==shown)return;
    shown.watch=setTimeout(watch,desktopBridge.serve?450:1250);
  }
  try{
    await win.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(html));
    if(await gone()||shown!==numberOverlay||win.isDestroyed())throw new Error('The active window changed. Try again.');
    signal?.throwIfAborted();
    win.showInactive();
    shown.watch=setTimeout(watch,500);
  }catch(error){if(shown===numberOverlay)hideNumbers();throw error;}
}
// "Start meeting notes" / "Stop meeting notes" (core/meeting-notes.cjs).
function meetingRequest(intent){
  const say=message=>({type:'document-result',result:{message,kind:'note'}});
  if(intent.op==='status')return say(meeting.active?`Taking meeting notes for ${meetingMinutes(meeting.elapsedMs)} so far (${meeting.segments.length} ${meeting.segments.length===1?'stretch':'stretches'} of speech). Say “stop meeting notes” to finish.`:'Talby isn’t taking meeting notes. Say “start meeting notes” to begin.');
  if(intent.op==='stop'){
    if(!meeting.active)return say('Talby isn’t taking meeting notes, so there’s nothing to stop.');
    const result=meeting.stop();voice?.send({type:'cancel'});voicePhase='wake';mic.level=0;broadcast();
    if(!result.segments.length)return say('No speech was picked up, so there are no notes. Nothing was saved.');
    // Without any AI to write the notes, the transcript itself is the result, so nothing is lost.
    if(localEngine()?.installed()!==true&&freeCloud?.usable()!==true&&answerRoute('Write meeting notes',gateway.snapshot(),{mode:db.settings.routeMode,manualRoute:db.settings.manualRoute,localReady:false,localWarm:false}).route==='blocked')return say(`No AI is set up to write the notes, so here is the transcript (${meetingMinutes(result.ms)}). Copy it before you close Talby; it isn’t saved anywhere.\n\n${transcriptText(result.segments)}`);
    return notesIntent(result);
  }
  if(!MEETING_NOTES_RELEASED)return say('Meeting notes are built but switched off in this version until the recording-consent wording is checked. Nothing was recorded.');
  if(meeting.active)return say('Talby is already taking meeting notes. Say “stop meeting notes” to finish.');
  if(dictation.active||['starting','capturing','transcribing'].includes(voicePhase))return say('Finish what Talby is listening to first, then start meeting notes.');
  if(!db.settings.meetingConsentAt){
    if(Date.now()-meetingConsentAsked>10*60*1000){meetingConsentAsked=Date.now();return say(MEETING_CONSENT);}
    persistField('settings',{...db.settings,meetingConsentAt:Date.now()});
  }
  meeting.start();
  if(!voice?.running)audioStart();
  voicePhase='capturing';
  if(!voice?.send({type:'capture',endpoint:1.2})){meeting.stop();voicePhase='wake';return say('The microphone isn’t available. Turn on voice in Settings, then try again. Nothing was recorded.');}
  runtime.set('listening','Taking meeting notes on this PC…');broadcast();
  return say('Taking meeting notes on this PC. Say or type “stop meeting notes” when the meeting ends, and Talby will write the notes and save them as a Word document. No audio is saved.');
}
// The next stretch of speech; when the microphone can't continue, the notes are written from what was heard.
function meetingNext(){if(!meeting.active)return;voicePhase='capturing';if(!voice?.send({type:'capture',endpoint:1.2}))meetingFinish();}
function meetingFinish(){if(meeting.active)command('Stop meeting notes').catch(()=>{});}
// "What's this?": read the element under the mouse, then answer on the PC or hand the text to the AI route.
// A short, click-through acknowledgement of the exact spot that was read.
function markPointer(at){
  const here=screen.getCursorScreenPoint();
  if(Math.hypot(at.x-here.x,at.y-here.y)>6||numberOverlay)return;
  const ring=new BrowserWindow({x:at.x-27,y:at.y-27,width:54,height:54,frame:false,transparent:true,
    focusable:false,skipTaskbar:true,resizable:false,hasShadow:false,alwaysOnTop:true,show:false,
    webPreferences:{javascript:false,sandbox:true,contextIsolation:true}});
  ring.setIgnoreMouseEvents(true);
  const close=()=>{if(!ring.isDestroyed())ring.destroy();};
  const timer=setTimeout(close,1300);
  ring.once('closed',()=>clearTimeout(timer));
  const html='<style>body{margin:8px;border-radius:50%;height:32px;border:3px solid #09624d;box-shadow:0 0 0 2px white,inset 0 0 0 2px white;animation:mark 320ms ease-out}@keyframes mark{from{transform:scale(1.23);opacity:.2}}@media(prefers-reduced-motion:reduce){body{animation:none}}</style>';
  ring.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(html)).then(()=>{
    const p=screen.getCursorScreenPoint();
    if(Math.hypot(p.x-at.x,p.y-at.y)>6)return close();
    if(!ring.isDestroyed())ring.showInactive();
  }).catch(close);
}
// "Where's my mouse?" (CAT-A392): the rings follow the pointer, because the first thing anyone does is move it.
let mouseRing=null;
function findMouse(){
  const {HTML,SIZE,LASTS,mouseMessage}=require('./core/find-mouse.cjs'),half=SIZE/2,at=screen.getCursorScreenPoint();
  if(mouseRing&&!mouseRing.isDestroyed())mouseRing.destroy();
  const ring=mouseRing=new BrowserWindow({x:at.x-half,y:at.y-half,width:SIZE,height:SIZE,frame:false,transparent:true,focusable:false,skipTaskbar:true,resizable:false,hasShadow:false,alwaysOnTop:true,show:false,webPreferences:{javascript:false,sandbox:true,contextIsolation:true}});
  ring.setIgnoreMouseEvents(true);ring.setAlwaysOnTop(true,'screen-saver');
  let shown=at;const follow=setInterval(()=>{if(ring.isDestroyed())return;const p=screen.getCursorScreenPoint();if(p.x===shown.x&&p.y===shown.y)return;shown=p;ring.setBounds({x:p.x-half,y:p.y-half,width:SIZE,height:SIZE});},16);
  const timer=setTimeout(()=>{if(!ring.isDestroyed())ring.destroy();},LASTS+400);
  ring.once('closed',()=>{clearInterval(follow);clearTimeout(timer);if(mouseRing===ring)mouseRing=null;});
  ring.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(HTML)).then(()=>{if(!ring.isDestroyed())ring.showInactive();}).catch(()=>{if(!ring.isDestroyed())ring.destroy();});
  return mouseMessage(at,screen.getAllDisplays());
}
// "Write on my screen" (CAT-A269): click-through notes beside the pointer, in a colour chosen by voice.
const screenNotes=[];
function clearScreenNotes(){while(screenNotes.length){const w=screenNotes.pop();if(!w.isDestroyed())w.destroy();}}
function spawnNote(text,color,lifetime){
  const {noteHTML,noteSize,MAX_NOTES,LIFETIME_MS}=require('./core/screen-note.cjs');
  while(screenNotes.length>=MAX_NOTES){const old=screenNotes.shift();if(!old.isDestroyed())old.destroy();}
  const at=screen.getCursorScreenPoint(),{width,height}=noteSize(text),area=screen.getDisplayNearestPoint(at).workArea;
  const x=Math.max(area.x,Math.min(area.x+area.width-width,at.x+14)),y=Math.max(area.y,Math.min(area.y+area.height-height,at.y+18+screenNotes.length*4));
  const win=new BrowserWindow({x,y,width,height,frame:false,transparent:true,focusable:false,skipTaskbar:true,resizable:false,hasShadow:false,alwaysOnTop:true,show:false,webPreferences:{javascript:false,sandbox:true,contextIsolation:true}});
  win.setIgnoreMouseEvents(true);screenNotes.push(win);
  const timer=setTimeout(()=>{if(!win.isDestroyed())win.destroy();},lifetime||LIFETIME_MS);
  win.once('closed',()=>{clearTimeout(timer);const i=screenNotes.indexOf(win);if(i>=0)screenNotes.splice(i,1);});
  win.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(noteHTML(text,color))).then(()=>{if(!win.isDestroyed())win.showInactive();}).catch(()=>{if(!win.isDestroyed())win.destroy();});
}
function noteRequest(intent){
  const say=message=>({type:'help',topic:'note-answer',message});
  if(intent.op==='clear'){const n=screenNotes.length;clearScreenNotes();return say(n?'Cleared the notes from your screen.':'There are no notes on your screen.');}
  if(process.platform==='win32'&&smokeMode)return say(`Wrote “${intent.text}” on your screen in ${intent.color}.`);
  spawnNote(intent.text,intent.color);
  return say(`Wrote “${intent.text}” on your screen in ${intent.color}. It never takes clicks and goes away after two minutes. Say “Clear my screen notes” to remove it sooner.`);
}
// "Tell me when this says Done" (CAT-A275): reads one window every 8 s on this PC and speaks up when the phrase appears.
let screenWatch=null;
function watcher(){
  if(screenWatch)return screenWatch;
  const {ScreenWatch}=require('./core/screen-watch.cjs');
  screenWatch=new ScreenWatch({
    read:async()=>{const w=screenWatch.target;let shot;try{shot=await captureWindowFile(w);const {windowsOcr}=require('./core/screen-text.cjs'),{results:[one]=[]}=await windowsOcr([shot.file],{});if(!one?.ok)return null;return one.text||(one.lines||[]).map(l=>l.text||(l.words||[]).map(x=>x.text).join(' ')).join('\n');}catch{return null;}finally{try{await shot?.cleanup();}catch{}}},
    onFound:(phrase,label,then)=>{const msg=`“${phrase}” just appeared${label?' in '+label:''}.${then?` Running: ${then}.`:''}`;if(then){watchEvents.thenRan++;executeCommand(then,{source:'watch'}).catch(()=>{});}voiceNotice=msg;if(!smokeMode){try{spawnNote(msg,'green',20000);}catch{}if(Notification.isSupported())try{new Notification({title:'Talby saw it',body:msg,silent:false}).show();}catch{}}watchEvents.found++;broadcast();},
    onEnd:reason=>{const msg=reason==='timeout'?'I stopped watching after 30 minutes. Ask again if you still need it.':reason==='gone'?'I lost sight of that window, so I stopped watching.':'';if(msg){voiceNotice=msg;if(!smokeMode){try{spawnNote(msg,'orange',8000);}catch{}}broadcast();}}
  });
  return screenWatch;
}
const watchEvents={found:0,thenRan:0};
// “Let me know when my download finishes” (CAT-A407, src/core/download-ask.cjs): asked for, so it is told even when Tolby is off or quiet.
let downloadAsk=null,downloadsDir=()=>app.getPath('downloads');
function downloadTeller(){
  if(downloadAsk)return downloadAsk;
  const {DownloadAsk,doneText,endText}=require('./core/download-ask.cjs');
  const tell=(msg,title)=>{addMessage('assistant',msg,'answer');voiceNotice=msg;if(!smokeMode&&Notification.isSupported())try{new Notification({title,body:msg.slice(0,180),silent:false}).show();}catch{}broadcast();};
  downloadAsk=new DownloadAsk({
    list:async()=>{const dir=downloadsDir(),names=(await fs.promises.readdir(dir)).slice(0,3000);return (await Promise.all(names.map(async name=>{try{const st=await fs.promises.stat(path.join(dir,name));return st.isFile()?{name,size:st.size,mtime:st.mtimeMs}:null;}catch{return null;}}))).filter(Boolean);},
    onDone:(file,left)=>tell(doneText(file,left),'Your download is done'),onEnd:reason=>tell(endText(reason),'About your download')});
  return downloadAsk;
}
async function downloadRequest(intent){
  const say=message=>({type:'help',topic:'note-answer',message}),d=downloadTeller();
  if(intent.op==='stop')return say(d.stop()?'Okay, I won’t tell you about that download.':'I wasn’t waiting for a download.');
  try{return say(await (intent.op==='start'?d.start():d.status()));}catch{return say('Talby can’t read your Downloads folder right now, so it can’t tell when a download finishes.');}
}
// "Stop after this song" (CAT-A443, src/core/after-song.cjs): the player's own timeline says when.
let afterSong=null;
async function afterSongRequest(intent){
  const say=message=>({type:'help',topic:'note-answer',message}),{AfterSong,windowsPlayer}=require('./core/after-song.cjs');
  if(process.platform!=='win32')return say('Waiting for a song to end needs Talby on Windows.');
  afterSong??=new AfterSong({...windowsPlayer(),
    tell:message=>{addMessage('assistant',message,'answer');voiceNotice=message;if(!smokeMode&&Notification.isSupported())try{new Notification({title:'Talby',body:message.slice(0,180),silent:true}).show();}catch{}save();broadcast();},
    run:words=>{command(words,{source:'schedule',later:true}).catch(error=>{addMessage('assistant',`${words}: that didn’t work. ${error.message}`,'answer');save();broadcast();});}});
  if(intent.op==='cancel')return say(afterSong.stop()?'Okay, the music plays on.':'I wasn’t waiting for a song to end.');
  if(intent.op==='when')return say(await afterSong.when(intent.thing));
  const {op,thing,about,run}=intent;return say(await afterSong.start({op,thing,...(about?{about}:{}),...(run?{run}:{})}));
}
// "Is the file I just downloaded safe?" (CAT-A442, src/core/virus-scan.cjs): Windows' own scanner looks, Talby says how it ended.
let virusScan=null;
async function virusRequest(intent){
  const say=message=>({type:'help',topic:'note-answer',message});if(process.platform!=='win32')return say('Checking for viruses needs Talby on Windows.');
  const v=require('./core/virus-scan.cjs');
  virusScan??=new v.VirusScan({run:args=>v.runScanner(args),folder:()=>downloadsDir(),
    newest:async()=>{const {ARRIVING}=require('./core/download-ask.cjs'),files=(await downloadTeller().list()).filter(f=>f.size>0&&!ARRIVING.test(f.name)&&!/^\.|^~\$|^desktop\.ini$/i.test(f.name)).sort((a,b)=>b.mtime-a.mtime);return files[0]?{name:files[0].name,path:path.join(downloadsDir(),files[0].name)}:null;},
    tell:message=>{addMessage('assistant',message,'answer');voiceNotice=message;if(!smokeMode&&Notification.isSupported())try{new Notification({title:'Virus scan',body:message.slice(0,180),silent:false}).show();}catch{}save();broadcast();}});
  try{return say(await virusScan.ask(intent.op));}catch{return say('Talby can’t read your Downloads folder right now.');}
}
async function screenWatchRequest(intent){
  const say=message=>({type:'help',topic:'note-answer',message});
  if(intent.op==='start'&&privateActive())return say(require('./core/private-mode.cjs').REFUSAL);
  const w=watcher();
  if(intent.op==='stop')return say(w.stop('stopped',true)?'Okay, I stopped watching.':'I wasn’t watching anything.');
  if(intent.op==='status'){const st=w.status();return say(st?`I’m watching ${st.label||'a window'} for “${st.phrase}” (${Math.round(st.sinceMs/60000)} min so far). Say “Stop watching” to end it.`:'I’m not watching anything.');}
  if(process.platform!=='win32'||!desktopBridge)return say('Watching a window needs Talby on Windows with Window access turned on.');
  try{
    const window=await desktopBridge.foregroundWindow({signal:AbortSignal.timeout(2500)});
    if(!window||window.pid===process.pid)return say('Talby is in front. Click the window you want watched, then ask again (press your Talby shortcut so it stays in front).');
    const {blocked}=require('./core/screen-memory.cjs');
    if(blocked({app:window.app,title:window.title}))return say('That window looks private (a password manager, bank or private window), so I won’t watch it.');
    const label=String(window.app||'').replace(/\.exe$/i,'')||'that window';
    w.target=window;
    let then='',thenNote='';
    if(intent.then){const {safeThen}=require('./core/screen-watch.cjs'),{previewRoute}=require('./core/request-routing.cjs');
      let route=null;try{route=previewRoute(intent.then,{messages:[],now:Date.now()});}catch{}
      if(safeThen(route,intent.then))then=intent.then;else thenNote=` I won’t run “${intent.then}” on my own, because only safe follow-ups run unattended (a timer, volume, brightness or a note on the screen), so I’ll just tell you.`;}
    if(!w.start(intent.phrase,label,then))return say('Tell me what to watch for, for example “Tell me when this window says Download complete”.');
    if(!smokeMode){try{spawnNote(`Watching ${label} for “${intent.phrase}”`,'blue',4500);}catch{}}
    return say(`Watching ${label} for “${intent.phrase}”. I read that one window on this PC every few seconds (the picture is deleted each time) and tell you the moment it appears${then?`, then run “${then}”`:''}. I stop after 30 minutes. Say “Stop watching” to end it.${thenNote}`);
  }catch(error){return say('I could not start watching: '+plainError(error));}
}
// Is it on my screen (CAT-A287): a yes-or-no look at the window in front, counted on this PC with no AI.
async function screenHasRequest(intent){
  const say=message=>({type:'help',topic:'note-answer',message});
  if(privateActive())return say(require('./core/private-mode.cjs').REFUSAL);
  if(process.platform!=='win32'||!desktopBridge)return say('This needs Talby on Windows with Window access turned on.');
  let shot;
  try{
    const window=await desktopBridge.foregroundWindow({signal:AbortSignal.timeout(2500)});
    if(!window||window.pid===process.pid)return say('Talby is in front. Click the window you mean, then ask again.');
    const {blocked}=require('./core/screen-memory.cjs'),sh=require('./core/screen-has.cjs');
    if(blocked({app:window.app,title:window.title}))return say('That window looks private (a password manager, bank or private window), so I did not look at it. Nothing was captured.');
    shot=await captureWindowFile(window);
    const {windowsOcr}=require('./core/screen-text.cjs'),{results:[one]=[]}=await windowsOcr([shot.file],{});
    if(!one?.ok)return say('Windows could not read that window.');
    const text=one.text||(one.lines||[]).map(l=>l.text||(l.words||[]).map(w=>w.text).join(' ')).join('\n');
    if(!text.trim())return say('I could not find any readable words in that window.');
    if(intent.topic==='screen-xray'){const xr=require('./core/screen-xray.cjs');return say(xr.message(xr.build(text),window.app));}
    if(intent.topic==='screen-read'){
      const spoken=intent.what==='error'?(String(text).match(/^.*\b(?:error|exception|failed|failure|denied|cannot|can't|could not|couldn't|not found|unable to|warning)\b.*$/gim)||[]).slice(0,5).join('. '):text;
      if(!spoken.trim())return say(intent.what==='error'?'I read the window and found no error to read.':'I could not find any readable words in that window.');
      const r=await runSpeech({op:'read'},{engine:speechEngine,settings:db.settings,lastAnswer:spoken.slice(0,3000),save:async patch=>{persistField('settings',{...db.settings,...patch});return db.settings;}});
      return say(String(r.message).replace(/^Reading the last answer/,'Reading '+(intent.what==='error'?'the error from':'the words in')+' your '+String(window.app||'').replace(/\.exe$/i,'')+' window'));
    }
    if(intent.topic==='screen-math'){const sm=require('./core/screen-math.cjs');return say(sm.answer(intent.op,sm.numbersIn(text),window.app));}
    return say(sh.answer(sh.look(intent,text),window.app));
  }catch(error){return say('I could not look at that window: '+plainError(error));}
  finally{try{await shot?.cleanup();}catch{}}
}
// Copy it off the screen (CAT-A286): the same private read as Ask the screen, but the answer is picked out on this PC and put on the clipboard.
async function screenCopyRequest(intent){
  const say=message=>({type:'help',topic:'note-answer',message});
  if(privateActive())return say(require('./core/private-mode.cjs').REFUSAL);
  if(process.platform!=='win32'||!desktopBridge)return say('“Copy it off the screen” needs Talby on Windows with Window access turned on.');
  let shot;
  try{
    const window=await desktopBridge.foregroundWindow({signal:AbortSignal.timeout(2500)});
    if(!window||window.pid===process.pid)return say('Talby is in front. Click the window you mean, then ask again.');
    const {blocked}=require('./core/screen-memory.cjs'),sc=require('./core/screen-copy.cjs');
    if(blocked({app:window.app,title:window.title}))return say('That window looks private (a password manager, bank or private window), so I did not look at it. Nothing was captured.');
    shot=await captureWindowFile(window);
    const {windowsOcr}=require('./core/screen-text.cjs'),{results:[one]=[]}=await windowsOcr([shot.file],{});
    if(!one?.ok)return say('Windows could not read that window. Nothing was copied.');
    const text=one.text||(one.lines||[]).map(l=>l.text||(l.words||[]).map(w=>w.text).join(' ')).join('\n');
    if(!text.trim())return say('I could not find any readable words in that window, so I copied nothing.');
    const result=sc.extract(intent.kind,text,{all:!!intent.all,nth:Number(intent.nth)||0});
    if(result){await clip.writeText(result.value);if(await clip.readText()!==result.value)return say('The text could not be copied. Try again.');}
    return say(sc.describe(intent.kind,result,window.app));
  }catch(error){return say('I could not look at that window: '+plainError(error));}
  finally{try{await shot?.cleanup();}catch{}}
}
async function screenAskRequest(intent){
  const say=message=>({type:'help',topic:'note-answer',message});
  if(privateActive())return say(require('./core/private-mode.cjs').REFUSAL);
  if(process.platform!=='win32'||!desktopBridge)return say('“Ask the screen” needs Talby on Windows with Window access turned on.');
  let shot;
  try{
    const window=await desktopBridge.foregroundWindow({signal:AbortSignal.timeout(2500)});
    if(!window||window.pid===process.pid)return say('Talby is in front. Click the window you mean, then ask again (press your Talby shortcut so it stays in front).');
    const {blocked,fold}=require('./core/screen-memory.cjs'),{screenPrompt,wordCount}=require('./core/screen-ask.cjs');
    if(blocked({app:window.app,title:window.title}))return say('That window looks private (a password manager, bank or private window), so I did not look at it. Nothing was captured.');
    shot=await captureWindowFile(window);
    const {windowsOcr}=require('./core/screen-text.cjs'),{results:[one]=[]}=await windowsOcr([shot.file],{});
    if(!one?.ok)return say('Windows could not read that window. Nothing was saved.');
    const text=one.text||(one.lines||[]).map(l=>l.text||(l.words||[]).map(w=>w.text).join(' ')).join('\n');
    if(!text.trim())return say('I could not find any readable words in that window, so there is nothing to answer from.');
    return {type:'ai',text:screenPrompt({question:intent.question,app:window.app,title:window.title,text}),fromScreen:{app:window.app,words:wordCount(text)}};
  }catch(error){return say('I could not look at that window: '+plainError(error));}
  finally{try{await shot?.cleanup();}catch{}}
}
async function pointRequest(intent){
  const at=screen.getCursorScreenPoint();
  const {pointerAnswer}=require('./core/pointer-ask.cjs');let read;
  try{if(!desktopBridge||process.platform!=='win32')throw new Error('“What’s this?” needs Talby on Windows.');read=await desktopBridge.pointElement({},{signal:AbortSignal.timeout(2500)});}
  catch(error){return {type:'help',topic:'point-answer',message:/Window access/.test(error.message)?'To read what’s under the mouse, turn on Window access in Access & extensions. Talby reads only that one spot, and only when you ask.':error.message};}
  const r=pointerAnswer(intent,read,{talbyPid:process.pid});
  if(read.window.pid!==process.pid&&!smokeMode){try{markPointer(at);}catch{/* An unavailable visual cue must not block the answer. */}}
  return r.ask?{type:'ai',text:r.ask,fromPointer:true}:{type:'help',topic:'point-answer',message:r.answer,...(r.read?{read:r.read}:{})};
}
// The words under the mouse, read from a picture of that window on this PC (CAT-A600).
let selectedAt=0,selectedEdit=0,smokeRewrite=null;const smokeOpened=[];
async function pointWordsRequest(intent){
  const say=message=>({type:'help',topic:'note-answer',message}),at=screen.getCursorScreenPoint();
  if(privateActive())return say(require('./core/private-mode.cjs').REFUSAL);
  if(process.platform!=='win32'||!desktopBridge)return say('Reading the words under the mouse needs Talby on Windows.');
  if(intent.unit==='selection')return selectionRequest(intent,say);
  let shot;
  try{
    const window=await desktopBridge.foregroundWindow({signal:AbortSignal.timeout(2500)}),p=screen.dipToScreenPoint(at),b=window.bounds;
    if(window.pid===process.pid)return say('Talby is in front. Click the window you mean, then ask again.');
    if(p.x<b.x||p.y<b.y||p.x>=b.x+b.width||p.y>=b.y+b.height)return say('The mouse isn’t over the window in front. Point at the words, then ask again.');
    const {blocked}=require('./core/screen-memory.cjs'),pw=require('./core/point-words.cjs'),{windowsOcr}=require('./core/screen-text.cjs');
    if(blocked({app:window.app,title:window.title}))return say('That window looks private (a password manager, bank or private window), so I did not look at it. Nothing was captured.');
    const things=['call','text','whatsapp','mail','mail-text','open','map','route','copy-thing','say','offer'].includes(intent.op)?require('./core/point-things.cjs'):null;
    const mark=(name,bounds)=>showNumbers(window,[{name:name.slice(0,60),kind:'Text',bounds}],{highlight:true}).then(()=>{const mark=numberOverlay;setTimeout(()=>{if(mark&&numberOverlay===mark)hideNumbers();},2500).unref?.();}).catch(()=>{});
    const act=async found=>{
      const a=things.actionFor(intent,found);
      if(a.press){const link=await desktopBridge.lookPoint({...p,handle:window.handle},{talbyPid:process.pid,signal:AbortSignal.timeout(2500)}).catch(()=>null);return link?.kind==='Hyperlink'?{type:'click',name:'the pointer',at:'pointer'}:null;}
      if(a.request)return a.request;
      if(a.open){
        const {scheme,url}=a.open;if(smokeMode){smokeOpened.push(url);return say(a.message);}
        // Windows would ask which app to use when none is set up: then the words are copied instead.
        if(scheme!=='https'&&!app.getApplicationNameForProtocol(scheme+':')){await clip.writeText(a.copy);return say(a.fallback);}
        await shell.openExternal(url);return say(a.message);
      }
      if(a.copy){await clip.writeText(a.copy);if(await clip.readText()!==a.copy)return say('The text could not be copied. Try again.');}
      return !a.copy&&!a.read&&!a.offered?{...say(a.message),missed:true}:{...say(a.message),...(a.read?{read:a.read}:{})};
    };
    // First the app's own text, exact and without a picture (CAT-A608). A sentence or paragraph can run over several of its lines, so those are read by eye.
    if(['word','line'].includes(intent.unit)&&(things||intent.unit==='word')){
      const own=await desktopBridge.textAt({...p,handle:window.handle},{talbyPid:process.pid,signal:AbortSignal.timeout(2500)}).catch(()=>null);
      if(own){
        const word=own.at>=0?pw.wordIn(own.text,own.at):null,found={text:intent.unit==='word'?word:own.text.trim(),at:own.at<0?-1:own.at-(own.text.length-own.text.trimStart().length),exact:true};
        if(found.text&&found.text.length<=(intent.op==='map'||intent.op==='route'?160:4000)){
          const done=things?await act(found):intent.op==='copy'?(await clip.writeText(word),say(`Copied the word: “${word}”`)):pw.requestFor(intent.op,'word',word,intent.to);
          if(done&&!done.missed){if(own.box)mark(word||'',own.box);return done;}
        }
      }
    }
    shot=await captureWindowFile(window);
    const {results:[one]=[]}=await windowsOcr([shot.file],{words:true});if(!one?.ok)return say('Windows could not read that window.');
    const sx=b.width/one.width,sy=b.height/one.height,hit=pw.wordsAt(one.lines,{x:(p.x-b.x)/sx,y:(p.y-b.y)/sy},intent.unit);
    if(!hit)return say(`I don’t see any words under the mouse. Point at the ${intent.unit}, then ask again.`);
    // The words Talby took are circled for a moment, so you can see it read the right ones. A missing mark never blocks the answer.
    mark(hit.text,{x:Math.round(b.x+hit.box.x*sx),y:Math.round(b.y+hit.box.y*sy),width:Math.max(1,Math.round(hit.box.width*sx)),height:Math.max(1,Math.round(hit.box.height*sy))});
    if(things)return await act(hit)||say('I don’t see a web address or a link under the mouse. Point right at it, then ask again.');
    if(intent.op==='copy'){await clip.writeText(hit.text);if(await clip.readText()!==hit.text)return say('The text could not be copied. Try again.');
      return say(`Copied the ${intent.unit}: “${hit.text.length>160?hit.text.slice(0,159)+'…':hit.text}”`);}
    return pw.requestFor(intent.op,intent.unit,hit.text,intent.to);
  }catch(error){return say('I could not read the words under the mouse: '+String(error.message||error).slice(0,120));}
  finally{try{await shot?.cleanup();}catch{}}
}
// Text already selected in the app in front (CAT-A612): taken by copying it, and the clipboard is put back.
async function selectionRequest(intent,say){
  if(!systemHost?.available)return say('Reading the selected text needs Talby on 64-bit Windows.');
  let text;try{text=(await readForegroundSelection()).trim();}catch(error){return say(error.notStarted?'Select the text in your app first, then ask again.':'I could not read the selected text: '+String(error.message||error).slice(0,120));}
  if(!text)return say('Nothing is selected. Select the text first, or point at it and say what to do, like “Fix this sentence”.');
  if(intent.op==='mail-text'){
    const a=require('./core/point-things.cjs').actionFor(intent,{text,exact:true});if(smokeMode){smokeOpened.push(a.open.url);return say(a.message);}
    if(!app.getApplicationNameForProtocol('mailto:')){await clip.writeText(a.copy);return say(a.fallback);}
    await shell.openExternal(a.open.url);return say(a.message);
  }
  const one=text.replace(/\s+/g,' ');
  if(['define','spell'].includes(intent.op)&&one.split(' ').length>(intent.op==='define'?3:6))return say(`That’s ${one.split(' ').length} words. Select one word, or say “explain the selection”.`);
  if(text.length>3000&&['translate','explain','summarize'].includes(intent.op))return say('That’s more than I read in one go (3,000 characters). Select a shorter part.');
  return require('./core/point-words.cjs').requestFor(intent.op,'text',text,intent.to);
}
async function documentRequest(intent,scope){
  if(!scope||!folderAccess)return {type:'clarify',message:'Wait for a verified profile before using connected folders.',clarification:{kind:'command'}};
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
  try{runtime.set('executing',`Reading ${intent.name}…`);const file=await fileOps().readNamed(scope,intent,controller.signal);
    if(intent.op==='preview')return {type:'document-result',result:documentPreview(file)};
    if(intent.op==='compare')return {type:'document-result',result:documentCompare(file,await fileOps().readNamed(scope,{name:intent.other,folder:intent.folder},controller.signal))};
    if(intent.op==='analyze')return analyzePrompt(file);
    if(intent.op==='brief'){const files=[file];for(const name of intent.others){runtime.set('executing',`Reading ${name}…`);files.push(await fileOps().readNamed(scope,{name,folder:intent.folder},controller.signal));}return briefPrompt(files);}
    return documentPrompt(intent,file);}
  catch(error){return {type:'clarify',message:controller.signal.aborted?`Reading ${intent.name} took too long.`:String(error?.message||'That file couldn’t be read.'),clarification:{kind:'command'}};}
  finally{clearTimeout(timer);if(!runtime.controller)runtime.set('idle','Ready when you are');}
}
// "This window" is looked up only when an action needs it, never when Talby is summoned:
// starting the helper during activate() stopped Windows from handing focus over.
function rememberedWindow(signal){return ()=>systemHost?.available?findUserWindow(systemHost,{talbyPid:process.pid,signal}):Promise.resolve(null);}const dictation=new DictationSession();
const shortcutLabel=binding=>binding?binding.replace('CommandOrControl','Ctrl').split('+').join(' + '):null;
function dictationView(){return {enabled:db.settings.dictationEnabled!==false,context:db.settings.dictationContext!==false,available:!!systemHost?.available,active:dictation.active,mode:dictation.active?dictation.current.mode:null,shortcut:shortcutLabel(dictationBinding),writeShortcut:shortcutLabel(writeBinding),dictionary:db.settings.dictationDictionary||[],last:dictation.last?{words:dictation.last.text.split(/\s+/).filter(Boolean).length,at:dictation.last.at}:null,original:!!dictation.original,draft:dictation.draft&&Date.now()-dictation.draft.at<DRAFT_AGE_MS?{app:dictation.draft.target.app||'',messageId:dictation.draft.messageId}:null,style:db.settings.writingStyle?{text:db.settings.writingStyle.text,words:db.settings.writingStyle.words}:null};}
// Words from the person's dictionary are also spelling hints for the speech recognizer.
const {ownName}=require('./core/own-name.cjs');const {fixMisheard,spell}=require('./core/misheard.cjs');const {readyPause}=require('./core/request-ready.cjs');
// What a spoken request means: first this person's own way of saying it, then what it sounds like.
const myVoice=require('./core/my-voice.cjs');let lostVoice=null;
// Numbers on the screen, and no question waiting for an answer: "seven" means "click 7" (CAT-A325).
const numberSaid=text=>{if(!(numberOverlay?.items.length>1)||currentChat()?.pendingClarification)return null;const n=require('./core/screen-control.cjs').spokenPick(text,numberOverlay.items.length);return n?'click '+n:null;};
function asRequest(text){const number=numberSaid(text);if(number)return number;const mine=myVoice.myWay(text,db.settings.myVoice,interpretRequest);return mine?mine+'.':fixMisheard(text,{installed:(startIndex.entries||[]).map(entry=>entry.name)});}
// Said again right after it went wrong: the second try explains the first (never in private mode).
function learnVoice(text,result){
  const pair=privateActive()?null:myVoice.learnRepeat(lostVoice,text,{interpret:interpretRequest});
  let type='ai';try{type=interpretRequest(text).type;}catch{}
  lostVoice=['ai','blocked','clarify'].includes(type)||result?.kind==='clarify'?{text,at:Date.now(),failed:result?.kind==='clarify'}:null;
  if(!pair||lostVoice)return;
  try{persistField('settings',{...db.settings,myVoice:myVoice.remember(db.settings.myVoice,pair)});voiceNotice=`Got it. Next time “${pair.heard.slice(0,40)}” works too.`;broadcast();}catch{/* learning is a bonus: the request itself is done */}
}
// A yes to “Did you mean …?” teaches Talby this person's way of saying it (never in private mode).
function learnYes({heard,command}={}){
  const pair=privateActive()?null:myVoice.learnConfirmed(heard,command,{interpret:interpretRequest});if(!pair)return;
  try{persistField('settings',{...db.settings,myVoice:myVoice.remember(db.settings.myVoice,pair)});voiceNotice=`Got it. Next time “${pair.heard.slice(0,40)}” works right away.`;broadcast();}catch{/* learning is a bonus: the request itself is done */}
}
function dictionaryHints(){return (db.settings.dictationDictionary||[]).map(entry=>entry.write);}
function dictationStatus(message,state='idle'){if(!runtime.controller)runtime.set(state,message);showPill();broadcast();}
function waitForLock(ms){return new Promise(resolve=>{let done=false;const on=()=>{if(done)return;done=true;clearTimeout(timer);resolve(true);};const timer=setTimeout(()=>{if(done)return;done=true;powerMonitor.removeListener('lock-screen',on);resolve(false);},ms);powerMonitor.once('lock-screen',on);});}
// Hold to talk (core/hold-to-talk.cjs): hold the shortcut while speaking and let go to finish.
let holdWatch=null;
function watchShortcutHold(binding,session){
  const watch={};holdWatch=watch;
  watchHold({host:systemHost,key:shortcutKey(binding),
    // Only a capture that is already recording can be held; while the microphone is still starting it stays tap-to-talk.
    isCurrent:()=>dictation.current===session&&voicePhase==='capturing',
    onHold:()=>{if(!voice?.send({type:'hold'}))return false;session.held=true;if(!runtime.controller)runtime.set('listening',(session.mode==='write'?'Describe what to write':'Dictating into '+(session.target.app||'the active app'))+'. Let go of the keys to finish.');broadcast();return true;},
    onRelease:()=>voice?.send({type:'stop'})
  }).catch(()=>{}).finally(()=>{if(holdWatch===watch)holdWatch=null;});
}
async function toggleDictation(mode='dictate'){
  if(closing||inputTest||smokeMode)return;
  // A held shortcut repeats; the hold watcher owns the key until it is let go.
  if(holdWatch)return;
  const binding=mode==='write'?writeBinding:dictationBinding;
  const shortcut=mode==='write'?dictationView().writeShortcut:dictationView().shortcut;
  const what=mode==='write'?'Write':'dictation';
  if(dictation.active){if(voicePhase==='capturing'&&dictation.current.mode===mode)voice?.send({type:'stop'});return;}
  if(meeting.active)return dictationStatus('Talby is taking meeting notes. Say “stop meeting notes” first.','error');
  if(db.settings.dictationEnabled===false)return dictationStatus((mode==='write'?'Write mode':'Dictation')+' is off. Turn dictation on in Settings.','error');
  if(!systemHost?.available)return dictationStatus((mode==='write'?'Write mode':'Dictation')+' needs Talby on 64-bit Windows.','error');
  if(commandPending||runtime.controller||voicePreview||['starting','capturing','transcribing'].includes(voicePhase))return dictationStatus('Finish the current request first, then '+(mode==='write'?'use Write.':'dictate.'),'error');
  let target;
  try{target=(await systemHost.call({action:'foreground'},{timeout:2000}))?.window;}catch(error){return dictationStatus(error.message,'error');}
  if(!target||target.pid===process.pid)return dictationStatus('Click into the app you want to type in, then press '+(shortcut||'the '+what+' shortcut')+'.','error');
  let session;try{session=dictation.begin({target,mode});}catch(error){return dictationStatus(error.message,'error');}
  readDictationContext(session);
  // A new dictation or Write replaces any draft still waiting for review.
  dictation.draft=null;
  if(!voice?.running)audioStart();
  voiceEpoch++;voiceNotice='';voicePhase='starting';
  if(!runtime.controller)runtime.set('listening',mode==='write'?'Say what you want written for '+(target.app||'the active app')+'. Pause or press the shortcut again to finish.':'Dictating into '+(target.app||'the active app')+'. Pause or press the shortcut again to finish.');
  showPill();broadcast();
  if(!voice?.send({type:'capture',endpoint:2.5})){dictation.cancel();voicePhase='wake';return dictationStatus('Microphone unavailable. Enable voice in Settings, then try again.','error');}
  watchShortcutHold(binding,session);
}
// Context-aware dictation: names on screen in the target window become spelling hints for
// this one dictation (core/dictation-context.cjs). Read in the background so listening starts
// at once; memory only, dropped when the dictation ends. Off with the setting.
function readDictationContext(session){
  if(db.settings.dictationContext===false||!desktopBridge||!session?.target?.handle)return;
  const started=Date.now();
  desktopBridge.contextFront(session.target.handle,{signal:AbortSignal.timeout(1500)}).then(({window,texts})=>{
    if(dictation.current!==session||window?.pid!==session.target.pid)return;
    learnFromFieldEdits(session,texts);
    const terms=contextTerms([session.target.title||'',...texts]);
    session.context=terms;session.contextMs=Date.now()-started;
    if(terms.length)voice?.setHints([...dictionaryHints(),...terms].slice(0,200));
  }).catch(()=>{});
}
// The person fixed a word Talby typed with the keyboard: learn it like a voice correction.
function learnFromFieldEdits(session,texts){
  try{
    const typed=dictation.typed;if(!typed||!correctable(session.target))return;
    const learned=learnFromEdits(typed.text,texts);if(!learned.length)return;
    const fields=undoSnapshot(db,['settings']);let list=db.settings.dictationDictionary||[];const added=[];
    for(const entry of learned){const r=addDictionaryEntry(list,entry);if(r.added){list=r.dictionary;added.push(entry.write);}}
    if(!added.length)return;
    persistField('settings',{...db.settings,dictationDictionary:normalizeDictionary(list)});
    const changed=undoChanged(fields,db,['settings']);if(changed)undoJournal.record({label:`Talby learned ${added.map(w=>`“${w}”`).join(', ')} from your edit.`,run:async()=>restoreFields(changed)});
    voiceNotice=`Talby learned ${added.map(w=>`“${w}”`).join(' and ')} from your edit and will type ${added.length===1?'it':'them'} that way. Say “undo that” or “forget the word …” to undo.`;broadcast();
  }catch{}
}
function endDictationContext(session){if(session?.context?.length){session.context=null;voice?.setHints(dictionaryHints());}}
async function typeInto(session,text,keptHint,{snippet=null,style=null,rewrite=null}={}){
  const terminal=terminalTypingError(text,session.target);if(terminal)return dictationStatus(terminal+keptHint,'error');
  if(!runtime.controller)runtime.set('executing',(rewrite?'Rewriting in ':'Typing into ')+(session.target.app||'the active app')+'…');broadcast();
  try{await systemHost.call({action:'type',text,target:session.target,talbyPid:process.pid},{timeout:30000});dictation.typed={text,target:session.target,at:Date.now()};dictationStatus(rewrite?describeRewrite({original:rewrite.original,text,target:session.target}):describeResult({typed:true,text,target:session.target,snippet,style}),'idle');}
  catch(error){dictationStatus(error.message+(error.mayHaveRun?'':keptHint),'error');}
}
async function deliverDictation(event){
  const session=dictation.take();voicePhase='wake';voice?.send({type:'cancel'});
  try{
    // Write mode sends a description to AI, so only plain dictation is styled for the app.
    const style=session.mode==='write'?'prose':dictationStyle(session.target);
    const {text,changes}=cleanDictation(event.text,{language:'en',dictionary:db.settings.dictationDictionary,style,context:session.context||[]});endDictationContext(session);
    // "Scratch that" or "replace the last word with Thursday" corrects what Talby just typed there.
    // "Replace cuban eighties with Kubernetes" is a correction only when those words are in what Talby typed.
    const correction=parseCorrection(text);if(correction&&correctable(session.target)&&(correction.op!=='swap'||findSwap(dictation.typed.text,correction)))return await deliverCorrection(session,correction);
    if(session.mode==='write')return await deliverWriting(session,text);
    if(!text)return dictationStatus('No words were captured, so nothing was typed.');
    // "Insert my email intro snippet" types the saved snippet text instead of the words.
    const snippet=expandSnippet(text,db.snippets);
    if(snippet){dictation.remember(snippet.text);return await typeInto(session,snippet.text,' The snippet is kept: use Copy last dictation in the pill or Settings.',{snippet:snippet.name});}
    dictation.remember(text);
    await typeInto(session,text,' Your words are kept: use Copy last dictation in the pill or Settings.',{style:changes.style});
  }finally{scheduleVoiceDrain();}
}
// Write mode: the cleaned description goes to AI as one writing request (shown in the
// conversation), and the answer is typed into the window that was in front.
// Reads the person's selection in the window they were using: Talby presses Ctrl+C there,
// reads the text, then puts back the text, formatting and image that were on the clipboard
// (copied files are not restored), and clipboard history never records it. Returns '' when nothing was selected.
async function copySelection(target){
  const saved=await clip.save().catch(()=>null);
  clipHistory.pause();
  try{
    const result=await systemHost.call({action:'copy-selection',target,talbyPid:process.pid},{timeout:4000});
    return result?.copied?(await clip.readText()).replace(/\r\n?/g,'\n'):'';
  }finally{
    await clip.restore(saved).catch(()=>{});
    await clipHistory.resume();
  }
}
// "Read the selected text aloud": the selection in the window in front, which is the person's
// app when they spoke through the pill. Talby's own window has no selection to read.
// Click by sight: capture only the window in front, read its words with Windows OCR, click their middle.
let macBridgeInstance=null;function macBridge(){if(!macBridgeInstance){const {MacBridge}=require('./core/mac-bridge.cjs');const helper=app.isPackaged?path.join(process.resourcesPath,'desktop','TalbyMacHost'):undefined;macBridgeInstance=new MacBridge({helperPath:helper});}return macBridgeInstance;}
// One still of one window, words painted out, so the free AI can point at something that is only drawn (CAT-A521).
async function pointByPicture(text,goal,window,signal){
  const picture=require('./core/picture-spot.cjs'),{windowsOcr}=require('./core/screen-text.cjs'),nothing=message=>({message,evidence:{state:'unchanged',method:'ocr-read'}});
  const refused=require('./core/cloud-actions.cjs').refusal(window);if(refused)return nothing(refused);
  if((await desktopBridge.foregroundWindow({signal}))?.handle!==window.handle)return nothing('The window changed, so no picture was taken.');
  runtime.set('thinking','Looking at the picture…');
  let shot=null,url='';
  try{shot=await captureWindowFile(window,{png:true});
    const {results:[one]=[]}=await windowsOcr([shot.file],{signal,words:true});
    // Without the reading there is no telling where the words are, so nothing is sent.
    if(!one?.ok)return nothing('I couldn’t read the words to paint them out, so no picture was sent.');
    const image=nativeImage.createFromBuffer(await fs.promises.readFile(shot.file)),size=image.getSize();
    const covered=nativeImage.createFromBitmap(picture.mask(image.toBitmap(),size,(one.lines||[]).flatMap(l=>l.words||[])),size);
    url=(size.width>1024?covered.resize({width:1024,quality:'good'}):covered).toDataURL();
  }finally{await shot?.cleanup();}
  signal.throwIfAborted();
  let reply;try{reply=freeCloud?.usable()===true?await freeCloud.act(picture.messages(goal,url),picture.SCHEMA,signal,{picture:true}):await ownAccounts().act(picture.messages(goal,url),signal,{picture:true});}
  catch(error){if(signal.aborted||!error?.code)throw error;return nothing(error.code==='unavailable'?'No free AI that keeps nothing can look at pictures right now.':error.message);}
  const spot=picture.spot(reply,window.bounds);if(!spot)return {used:'cloud',...nothing('The free AI couldn’t find it in the picture, so I did nothing.')};
  await showNumbers(window,[{name:spot.label||'here',kind:'Picture',bounds:spot.bounds}],{highlight:true,signal});
  await issueApproval(text,{window});cloudPause={kind:'spot',request:text,goal,window,spot,at:Date.now()};
  return {used:'cloud',...nothing(`I’ve marked where I think it is${spot.label?`: “${spot.label}”`:''}. Say “Go ahead” and I’ll press it.`)};
}
// The shared library (CAT-A522): on unless the person says “stop sharing” or turns cloud actions off, never in private or Local only.
// Nothing of theirs is sent before they have been told once.
const sharing=()=>!smokeMode&&db.settings.shareMoves!==false&&db.settings.cloudActions!==false&&!privateActive()&&!['local','manual'].includes(normalizeMode(db.settings.routeMode));
let sharedSyncing=false,sharedAt=0;
// The cloud sources, one list for planning and for judging a wording; callers pass only what their gates allow.
function cloudSources(free,accounts){return [free&&{id:'own',tier:0,usable:()=>true,act:(m,s,g)=>freeCloud.act(m,s,g)},accounts&&!free&&{id:'accounts',tier:1,selfPaced:true,usable:()=>true,act:async(m,s,g)=>ownAccounts().act(m,g)}].filter(Boolean);}
function syncShared(){
  if(!sharing()||sharedSyncing)return;sharedSyncing=true;sharedAt=Date.now();
  require('./core/share-client.cjs').sync({after:db.settings.shareCursor||0,recipes:db.settings.sharedRecipes})
    .then(got=>{if(sharing())persistField('settings',{...db.settings,shareCursor:got.after,sharedRecipes:got.recipes});})
    .catch(()=>{}).finally(()=>{sharedSyncing=false;});
}
function shareLearned(key){
  const client=require('./core/share-client.cjs');if(Date.now()-sharedAt>client.DAY)syncShared();
  const entry=(db.settings.learnedMoves||[]).find(e=>e.key===key);if(!sharing()||!entry)return;
  if(!db.settings.shareDevice)persistField('settings',{...db.settings,shareDevice:client.newDevice()});
  client.contribute({entry,device:db.settings.shareDevice,sent:db.settings.shareSent||[],own:[require('node:os').userInfo().username]})
    .then(sent=>{if(sent!==db.settings.shareSent&&sharing())persistField('settings',{...db.settings,shareSent:sent});}).catch(()=>{});
}
// A learned task as a small file for a friend (CAT-A523): kept only after they have seen its steps.
let offeredTask=null;
async function taskFile({op,name}){
  const files=require('./core/task-file.cjs'),moves=require('./core/learned-moves.cjs'),list=moves.cleanMoves(db.settings.learnedMoves),folder=app.getPath('downloads');
  if(op==='keep'){
    const got=offeredTask&&Date.now()-offeredTask.at<=180000?offeredTask.task:null;offeredTask=null;
    if(!got)return 'There’s no task waiting. Say “add my friend’s task” first.';
    persistField('settings',{...db.settings,learnedMoves:moves.cleanMoves([...list.filter(e=>e.key!==got.entry.key&&(!got.name||e.alias!==got.name)),got.entry])});
    return `Kept. ${got.name?`Say “${got.name}” with that app in front.`:'Ask for it with that app in front.'}`;
  }
  if(op==='send'){
    const found=name?moves.named(list,name):null,entry=name?found&&list.find(e=>e.alias===found.alias):moves.newest(list);
    if(!entry)return name?`I haven’t learned a task called “${name}”.`:'I haven’t learned any tasks yet.';
    const packed=files.pack(entry,{own:[require('node:os').userInfo().username]});
    if(!packed)return 'That task may hold something of your own, so I won’t put it in a file.';
    await fs.promises.writeFile(path.join(folder,packed.file),packed.text);
    return `Saved ${packed.file} in Downloads. This is all it holds, for ${packed.recipe.app}:\n\n${files.steps(packed.recipe.moves)}\n\nSend it to your friend. They put it in Downloads and say “add my friend’s task”.`;
  }
  let newest=null;
  for(const f of await fs.promises.readdir(folder).catch(()=>[])){if(!f.toLowerCase().endsWith(files.EXT))continue;const at=(await fs.promises.stat(path.join(folder,f)).catch(()=>null));if(at&&at.size<=files.MAX_BYTES&&(!newest||at.mtimeMs>newest.at))newest={f,at:at.mtimeMs};}
  if(!newest)return 'I don’t see a task file in Downloads.';
  const task=files.unpack(await fs.promises.readFile(path.join(folder,newest.f),'utf8'));
  if(!task)return `${newest.f} isn’t a task I can trust, so I left it.`;
  offeredTask={task,at:Date.now()};
  return `${newest.f}${task.name?` is “${task.name}”`:''}, for ${task.recipe.app}:\n\n${files.steps(task.recipe.moves)}\n\nSay “keep that task” to add it.`;
}
// Places found here help every PC (CAT-A524), once this person has been told about the library.
async function shareLearnedPlaces(edges){
  if(!sharing()||db.settings.shareTold!==true||!edges.length)return;
  const client=require('./core/share-client.cjs'),own=[require('node:os').userInfo().username];
  if(!db.settings.shareDevice)persistField('settings',{...db.settings,shareDevice:client.newDevice()});
  // What was pressed goes first; names seen in a menu follow, a few per task, as the server takes 20 a day (CAT-A673).
  let left=5;
  for(const edge of [...edges].sort((a,b)=>Boolean(a.seen)-Boolean(b.seen))){
    try{const before=db.settings.shareSent||[],sent=await client.contribute({edge,device:db.settings.shareDevice,sent:before,own});
      if(sent!==before&&sharing()){persistField('settings',{...db.settings,shareSent:sent});if(--left<1)return;}}catch{return;}
  }
}
// “Find me an affordable …” and “buy me this” (CAT-A533). The page's own “Add to cart” needs no AI; a shop that names it
// otherwise is worked out once like any other task, and remembered. Address, card and the order are left to the person.
const CART_NOTE='Check the size and price. Checkout is yours: your browser can fill your address, you type the card, and I never place an order.';
async function runShop(want,{text,signal,scope,taskId,source}){
  const shop=require('./core/shop.cjs');
  if(want.op==='find'){
    const url=shop.searchUrl(want.query,app.getLocaleCountryCode?.());if(!smokeMode)await shell.openExternal(url);
    return {message:`Searching ${new URL(url).hostname.replace('www.','')} for “${want.query}”, cheapest first. Open the one you like, pick your size, then say “buy me this”.`,evidence:{state:'handoff',method:'browser-url-handoff'}};
  }
  const read=async()=>{const {window,items}=await desktopBridge.listFront({talbyPid:process.pid,popups:true,signal});const texts=window?(await desktopBridge.contextFront(window.handle,{signal}).catch(()=>({texts:[]}))).texts.join(' '):'';return {window,items,texts};};
  const before=await read().catch(()=>null);if(!before?.window||require('./core/cloud-actions.cjs').refusal(before.window))return null;
  const button=shop.addButton(before.items);
  if(!button){
    const reply=await cloudAction('add this to the cart',{text,wentAhead:false,again:false,signal,scope,taskId,source});
    return reply?{...reply,message:`${reply.message}\n\n${CART_NOTE}`}:{message:'I don’t see an “Add to cart” button here. Open the product’s own page, then say “buy me this” again.',evidence:{state:'unchanged',method:'uia-read'}};
  }
  const action={type:'click',name:button.name.trim().slice(0,80)};
  const receipt=extensionPolicy?await extensionPolicy.authorize(action,{scope,taskId,signal,target:{label:action.name}}):null;
  signal.throwIfAborted();if(receipt)extensionPolicy.assertDispatchAllowed(action,{scope,taskId,receipt});
  runtime.set('executing','Adding it to your cart…');
  if(button.point)await desktopBridge.clickPoint({...button.point,handle:before.window.handle},{talbyPid:process.pid,signal});else await desktopBridge.clickRef(button.ref,before.window.handle,{signal});
  for(const pause of [600,900,1500,2000]){await new Promise(r=>setTimeout(r,pause));signal.throwIfAborted();
    const after=await read().catch(()=>null);
    if(after&&shop.added(`${before.texts} ${before.items.map(i=>i.name).join(' ')}`,`${after.texts} ${after.items.map(i=>i.name).join(' ')}`))return {message:`It’s in your cart. ${CART_NOTE}`,evidence:{state:'verified',method:'uia-read-back'}};}
  return {message:`I pressed “${action.name}”, but the page didn’t confirm it. If it asks for a size or colour, pick one and say “buy me this” again.`,evidence:{state:'handoff',method:'uia-invoke'}};
}
// Learned tasks one after another, stopping at the first that the screen doesn't confirm (CAT-A525).
// “Fill this form from what I copied” (CAT-A591): matched on this PC; an AI, when on, gets box names only.
async function runBlindFill({signal,scope,taskId}){
  const unchanged=message=>({message,evidence:{state:'unchanged',method:'local-state'}});
  if(privateActive())return unchanged('Private mode is on, so I’m not reading the screen or what you copied.');
  if(process.platform!=='win32'&&!smokeMode)return unchanged('Filling forms works on Windows for now.');
  const {window,items}=await desktopBridge.listFront({talbyPid:process.pid,signal});
  if(!window)return unchanged('Click into the form first, then say it again by voice.');
  const no=require('./core/cloud-actions.cjs').refusal(window);if(no)return unchanged(no);
  const online=db.settings.cloudActions===true&&!['local','manual'].includes(normalizeMode(db.settings.routeMode)),sources=cloudSources(online&&freeCloud?.usable()===true,online&&ownUp());
  runtime.set('executing','Filling the form…');
  const done=await require('./core/blind-fill.cjs').run({window,items,text:await clip.readText(),signal,
    ...formHands({signal,scope,taskId}),
    ask:sources.length?async(messages,schema)=>(await aiRouter.act(sources,messages,schema,AbortSignal.any([signal,AbortSignal.timeout(6000)]))).reply:null});
  return {used:'pc',message:done.message,evidence:{state:done.filled.length?'verified':'unchanged',method:done.filled.length?'uia-read-back':'uia-read'}};
}
// The hands for filling forms: each press and each typed value goes through the same permission as anywhere else.
function formHands({signal,scope,taskId}){
  const allow=async(action,label)=>{const receipt=extensionPolicy?await extensionPolicy.authorize(action,{scope,taskId,signal,target:{label}}):null;
    signal.throwIfAborted();if(receipt)extensionPolicy.assertDispatchAllowed(action,{scope,taskId,receipt});};
  return {
    read:at=>desktopBridge.pointElement(at,{signal,open:true}),
    click:async(box,handle)=>{const action={type:'click',name:box.name.trim().slice(0,80)};await allow(action,action.name);await desktopBridge.clickRef(box.ref,handle,{signal});},
    type:async value=>{const action={type:'keys',text:value,repeat:1};await allow(action,'form box');await dispatchLocal(action,signal);},
  };
}
// “Enter all of these from what I copied” (CAT-A663): row 1 first, the rest only on “enter them all”.
let rowsWaiting=null;
async function runRows(go,{signal,scope,taskId}){
  const unchanged=message=>({message,evidence:{state:'unchanged',method:'local-state'}});
  if(privateActive())return unchanged('Private mode is on, so I’m not reading the screen or what you copied.');
  if(process.platform!=='win32'&&!smokeMode)return unchanged('Entering rows works on Windows for now.');
  const {window,items}=await desktopBridge.listFront({talbyPid:process.pid,signal});
  if(!window)return unchanged('Click into the form first, then say it again by voice.');
  const no=require('./core/cloud-actions.cjs').refusal(window);if(no)return unchanged(no);
  const entry=require('./core/row-entry.cjs'),waiting=rowsWaiting;rowsWaiting=null;
  if(go&&waiting.window!==window.handle)return unchanged('That isn’t the form row 1 went into, so I didn’t type anything.');
  const text=go?waiting.text:await clip.readText(),plan=entry.plan(items,text);
  if(plan.error)return unchanged(plan.error);
  if(go&&!plan.save)return unchanged('I no longer see the Add or Save button, so I didn’t press anything.');
  const done=await entry.run({window,plan,go,...formHands({signal,scope,taskId}),signal,wait:ms=>new Promise(r=>setTimeout(r,ms)),say:words=>runtime.set('executing',words)});
  if(done.ready)rowsWaiting={text,window:window.handle,at:Date.now()};
  return {used:'pc',message:done.message,evidence:{state:'verified',method:'uia-read-back'}};
}
async function runChain(steps,{signal,scope,taskId,source}){
  const done=[];
  for(const mine of steps){
    signal.throwIfAborted();
    if(steps.length>8)runtime.set('executing',`${done.length+1} of ${steps.length}: ${mine.alias}`);
    const reply=await cloudAction(mine.goal,{text:mine.said,wentAhead:false,again:false,signal,scope,taskId,source,mine});
    if(reply?.evidence?.state!=='verified')return {used:done.length?'pc':null,message:`${done.length?(done.length>8?`Done: ${done.length} of ${steps.length}. `:`Done: ${done.join(', ')}. `):''}“${mine.alias}” stopped here, so I did nothing after it.\n\n${reply?.message||'I couldn’t run it from here.'}`,evidence:{state:done.length?'handoff':'unchanged',method:'uia-read'}};
    done.push(`“${mine.alias}”`);
  }
  return {used:'pc',message:done.length>8?`Done all ${done.length}. I checked each one on the screen.`:`Done: ${done.join(', then ')}. I checked each one on the screen.`,evidence:{state:'verified',method:'uia-read-back'}};
}
// The step where a learned task last stopped, so it can be put right by showing it once (CAT-A526).
let stuckStep=null,lastTask=null;
async function mendStep(signal){
  const at=stuckStep&&Date.now()-stuckStep.at<=180000?stuckStep:null;
  if(!at)return 'There’s no stuck step right now. When a learned task stops, say “fix that step”.';
  if(!desktopBridge||process.platform!=='win32')return 'Fixing a step needs Talby on Windows.';
  runtime.set('executing','Click the right thing once…');
  const steps=await desktopBridge.watchClicks({talbyPid:process.pid,signal}).catch(error=>{if(signal?.aborted)throw error;return null;});
  const made=steps&&require('./core/show-once.cjs').movesFrom(steps),move=made?.moves?.[0];
  const list=move&&require('./core/learned-moves.cjs').mend(db.settings.learnedMoves,at.key,at.index,move);
  if(!list)return 'I didn’t get a click I can use, so nothing changed. Say “fix that step” to try again.';
  persistField('settings',{...db.settings,learnedMoves:list});stuckStep=null;
  return `Fixed. Step ${at.index+1} is now “${move.name}”. The rest is as before.`;
}
// The shared library's one switch, by voice or in the Intelligence dialog.
function setSharing(on){
  persistField('settings',{...db.settings,shareMoves:on,...(on?{shareTold:true}:{}),...(on&&!db.settings.shareDevice?{shareDevice:require('./core/share-client.cjs').newDevice()}:{})});if(on)syncShared();
}
async function captureWindowFile(window,{png=false}={}){
  const {handleOf}=require('./core/screenshots.cjs');
  const b=window.bounds||{},size={width:Math.max(1,Math.min(7680,b.width|0)),height:Math.max(1,Math.min(4320,b.height|0))};
  const sources=await desktopCapturer.getSources({types:['window'],thumbnailSize:size,fetchWindowIcons:false});
  const source=sources.find(x=>handleOf(x.id)===String(window.handle).toUpperCase());
  if(!source||source.thumbnail.isEmpty())throw Object.assign(new Error('Windows didn’t share a picture of this window.'),{notStarted:true});
  const dir=await fs.promises.mkdtemp(path.join(app.getPath('temp'),'talby-sight-')),file=path.join(dir,png?'window.png':'window.bmp');
  // Small text reads far better when enlarged first (the OCR engine wants roughly 20 px letters); the boxes are mapped back to the window by ratio.
  const grow=source.thumbnail.getSize().width<900?3:source.thumbnail.getSize().width<1800?2:1,picture=grow>1?source.thumbnail.resize({width:source.thumbnail.getSize().width*grow,height:source.thumbnail.getSize().height*grow,quality:'best'}):source.thumbnail;
  await fs.promises.writeFile(file,png?picture.toPNG():require('./core/bmp.cjs').bmp(picture.toBitmap(),picture.getSize()));
  return {file,cleanup:()=>fs.promises.rm(dir,{recursive:true,force:true})};
}
async function clickBySightFront(intent,signal){
  const {clickBySight}=require('./core/click-by-sight.cjs'),{windowsOcr}=require('./core/screen-text.cjs'),{handleOf}=require('./core/screenshots.cjs');
  return clickBySight(intent.name,{pick:intent.pick,how:intent.how,signal,talbyPid:process.pid,
    front:()=>desktopBridge.foregroundWindow({signal}),
    capture:window=>captureWindowFile(window),
    ocr:async(file,{signal:s})=>{const {results:[one]=[]}=await windowsOcr([file],{signal:s,words:true});if(!one?.ok)throw Object.assign(new Error('Windows could not read this window.'),{notStarted:true});return one;},
    click:point=>desktopBridge.clickPoint(point,{talbyPid:process.pid,signal})});
}
async function readForegroundSelection(){
  const target=(await systemHost.call({action:'foreground'},{timeout:2000}))?.window;
  if(!target||target.pid===process.pid)throw Object.assign(new Error('Highlight the text in the app you’re reading, then say “Hey Talby, read the selected text”.'),{notStarted:true});
  return copySelection(target);
}
async function deliverWriting(session,request){
  if(!request)return dictationStatus('No words were captured, so nothing was written.');
  const style=styleRequest(request);
  if(style==='forget')return forgetWritingStyle();
  if(style==='save')return saveWritingStyle(session);
  // "Make this more polite": the selection in that window is rewritten and typed over itself.
  if(rewriteRequest(request))return deliverRewrite(session,request);
  // "…let me review it first": write the draft, show it, and type nothing until the person chooses Type it in.
  const review=reviewRequest(request);if(review)request=review.request;
  let result;
  try{result=await command(request,{source:'voice',write:{}});}
  catch(error){return dictationStatus(error.message||'Talby couldn’t write that. Nothing was typed.','error');}
  const text=plainWriting(result?.message);
  if(!text)return dictationStatus('The AI didn’t return any text, so nothing was typed.','error');
  dictation.remember(text);
  if(review){
    const message=[...(currentChat()?.messages||[])].reverse().find(m=>m.role==='assistant');
    dictation.draft={text,target:session.target,at:Date.now(),messageId:message?.id||null};
    return dictationStatus(`Draft ready for ${session.target.app||'the app you were in'}. Read it, then choose Type it in. Nothing is typed or sent until you do.`);
  }
  await typeInto(session,text,' The text is in Talby: use Copy last dictation to paste it yourself.');
}
// The reviewed draft goes into the same window it was written for, and only once.
const DRAFT_AGE_MS=15*60*1000;
async function insertDraft(){
  const draft=dictation.draft;
  if(!draft||Date.now()-draft.at>DRAFT_AGE_MS){dictation.draft=null;broadcast();throw new Error('That draft has expired. Ask Talby to write it again.');}
  if(dictation.active||runtime.controller)throw new Error('Finish the current request first, then type the draft in.');
  dictation.draft=null;broadcast();
  await typeInto({target:draft.target},draft.text,' The draft is still in the conversation: copy it from there.');
}
// "Save this as my writing style": the selected sample goes to the person's own AI once, and
// only the short description it returns is kept (in Talby's settings, never the sample).
function correctable(target){const typed=dictation.typed;return !!typed&&typed.target.handle===target.handle&&typed.target.pid===target.pid&&Date.now()-typed.at<CORRECTION_AGE_MS;}
const graphemeCount=text=>[...new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(text)].length;
// Corrections touch only text Talby typed in this window. Talby selects it back from the
// cursor, reads the selection, and changes it only if it still matches what was typed.
async function deliverCorrection(session,correction){
  const target=session.target,where=target.app?require('./core/window-control.cjs').labelFor(target.app):'the active app';
  if(!correctable(target))return dictationStatus('Talby can only correct what it just typed in this window. Nothing was changed.','error');
  const plan=planCorrection(dictation.typed.text,correction);
  if(plan.error)return dictationStatus(plan.error+' Nothing was changed.','error');
  const count=graphemeCount(plan.remove);
  if(!count||count>4000)return dictationStatus('That is too much text to correct by voice. Nothing was changed.','error');
  if(!runtime.controller)runtime.set('executing','Correcting in '+where+'…');broadcast();
  const keys=op=>systemHost.call({action:'edit-keys',op,count,target,talbyPid:process.pid},{timeout:8000});
  try{
    await keys('select-back');
    const selected=(await copySelection(target)).replace(/[ \t]+$/,'');
    if(selected!==plan.remove.replace(/\r\n?/g,'\n').replace(/[ \t]+$/,'')){
      try{await keys('collapse');}catch{}
      return dictationStatus('The text before your cursor has changed since Talby typed it, so nothing was changed.','error');
    }
    if(plan.insert)await systemHost.call({action:'type',text:plan.insert,target,talbyPid:process.pid},{timeout:30000});
    else await keys('delete');
  }catch(error){return dictationStatus(error.message+(error.mayHaveRun?'':' Nothing was changed.'),'error');}
  dictation.typed={...dictation.typed,text:plan.after,at:Date.now()};if(plan.after)dictation.remember(plan.after);
  dictationStatus(describeCorrection(correction,{target,words:plan.words})+learnCorrection(correction,plan));
}
// A corrected name or term (a sound-alike, or new capitals) goes into the dictation dictionary,
// so Talby types it right next time. Returns the sentence to add to the status, or ''.
function learnCorrection(correction,plan){
  if(!(correction.op==='swap'||(correction.op==='replace'&&correction.unit==='word'))||!plan.old||!plan.text)return '';
  const learned=learnFromCorrection(plan.old,plan.text,{atSentenceStart:plan.sentenceStart});if(!learned)return '';
  const result=addDictionaryEntry(db.settings.dictationDictionary||[],learned);if(!result.added)return '';
  const previous=db.settings,fields=undoSnapshot(db,['settings']);db.settings={...previous,dictationDictionary:normalizeDictionary(result.dictionary)};
  try{save();}catch{db.settings=previous;return '';}
  const changed=undoChanged(fields,db,['settings']);if(changed)undoJournal.record({label:`Talby learned “${learned.write}”.`,run:async()=>restoreFields(changed)});
  voice?.setHints(dictionaryHints());broadcast();
  return ` Talby learned “${learned.write}” and will type it that way next time (say “forget the word ${learned.write}” to undo).`;
}
async function saveWritingStyle(session){
  if(!runtime.controller)runtime.set('executing','Reading your sample in '+(session.target.app?require('./core/window-control.cjs').labelFor(session.target.app):'the active app')+'…');broadcast();
  let sample;
  try{sample=await copySelection(session.target);}
  catch(error){return dictationStatus(error.message||'Talby couldn’t read your selection. Nothing was saved.','error');}
  const words=sample.split(/\s+/).filter(Boolean).length;
  if(words<MIN_STYLE_WORDS)return dictationStatus(`Select at least ${MIN_STYLE_WORDS} words you wrote yourself, such as an email, then say “save this as my writing style” again.${words?` That selection has ${words}.`:''}`,'error');
  if(sample.length>MAX_SELECTION)return dictationStatus('That sample is longer than 4,000 characters. Select one or two emails or paragraphs. Nothing was saved.','error');
  let result;
  try{result=await command('Save this as my writing style',{source:'voice',write:{styleSample:sample}});}
  catch(error){return dictationStatus((error.message||'Talby couldn’t read your style.')+' Nothing was saved.','error');}
  const text=normalizeStyle(result?.message);
  if(text.length<20)return dictationStatus('The AI didn’t describe a style, so nothing was saved. Try a longer sample.','error');
  const previous=db.settings;db.settings={...previous,writingStyle:{text,words,at:Date.now()}};
  try{save();}catch(error){db.settings=previous;return dictationStatus('Talby couldn’t save your writing style. '+error.message,'error');}
  dictationStatus(`Saved your writing style from ${words} words. Write mode now writes like you: ${text}`);
}
// The main-box version: the AI's description of the copied sample becomes the saved style.
function storeWritingStyle(answer,words){
  const text=normalizeStyle(answer);
  if(text.length<20)return 'The AI didn’t describe a style, so nothing was saved. Copy a longer sample and try again.';
  const previous=db.settings;db.settings={...previous,writingStyle:{text,words,at:Date.now()}};
  try{save();}catch(error){db.settings=previous;return 'Talby couldn’t save your writing style. '+error.message;}
  return `Saved your writing style from ${words} words. Emails, messages and Write mode now sound like you: ${text}\n\nSay “Forget my writing style” to go back to a neutral voice.`;
}
function forgetWritingStyle(){
  if(!db.settings.writingStyle)return dictationStatus('There is no saved writing style.');
  const previous=db.settings;const {writingStyle,...rest}=previous;db.settings={...rest,writingStyle:null};
  try{save();}catch(error){db.settings=previous;return dictationStatus('Talby couldn’t forget your writing style. '+error.message,'error');}
  dictationStatus('Forgot your writing style. Write mode is back to its neutral voice.');broadcast();
}
// Said without Write mode: what is selected in the window in front is rewritten there, once this request has ended.
let smokeWriter=null;
async function rewriteRequestHere(text,want,intent){
  const r=require('./core/rewrite-here.cjs'),said=[...(currentChat()?.messages||[])].reverse().find(m=>m.role==='user'),answered=said?.kind==='ai'&&Date.now()-said.time<10*60000&&!!lastAnswerText();
  let target=null,selection='';
  if(systemHost?.available&&!(want.about==='it'&&answered))try{target=(await systemHost.call({action:'foreground'},{timeout:1500}))?.window||null;if(target&&target.pid!==process.pid)selection=await copySelection(target);}catch{selection='';}
  const which=r.whichText(want,{selection,answered});if(which==='answer')return intent.type==='ai'?intent:{type:'ai',text:r.instruction(text)};
  const note=message=>({type:'help',topic:'note-answer',message});if(which==='none')return note(r.NOTHING);
  if(selection.length>MAX_SELECTION)return note('That’s too long to change in one go (over 4,000 characters). Select a shorter part and say it again. Nothing was changed.');
  const begun=Date.now(),go=()=>{if(closing)return;if((commandPending||runtime.controller)&&Date.now()-begun<15000){setTimeout(go,20);return;}deliverRewrite({target},r.instruction(text),selection).catch(error=>dictationStatus(error.message+' Your selection was not changed.','error'));};
  setTimeout(go,0);return note(r.started(selection,target.app?require('./core/window-control.cjs').labelFor(target.app):''));
}
async function deliverRewrite(session,request,known=null){
  if(!runtime.controller)runtime.set('executing','Reading your selection in '+(session.target.app?require('./core/window-control.cjs').labelFor(session.target.app):'the active app')+'…');broadcast();
  let original;
  try{original=known??await copySelection(session.target);}
  catch(error){return dictationStatus(error.message||'Talby couldn’t read your selection. Nothing was changed.','error');}
  if(!original.trim())return dictationStatus('Select the text you want changed first, then press '+(dictationView().writeShortcut||'the Write shortcut')+' again. Nothing was changed.','error');
  if(original.length>MAX_SELECTION)return dictationStatus('That selection is too long to rewrite in place (over 4,000 characters). Select a shorter part. Nothing was changed.','error');
  dictation.rememberOriginal(original);
  let result;
  try{result=smokeMode&&smokeWriter?{message:smokeWriter(original,request)}:await command(request,{source:'voice',write:{selection:original}});}
  catch(error){return dictationStatus((error.message||'Talby couldn’t rewrite that.')+' Your selection was not changed.','error');}
  const text=plainWriting(result?.message);
  if(!text)return dictationStatus('The AI didn’t return any text, so your selection was not changed.','error');
  if(text===original.trim())return dictationStatus('Your selection already reads that way, so nothing was changed.');
  dictation.remember(text);
  // Typing over the still-selected text replaces it, with the same window and password checks.
  await typeInto(session,require('./core/rewrite-here.cjs').sameEdges(original,text),' Your selection was not changed. The rewrite is in Talby: use Copy last dictation.',{rewrite:{original}});
}
// Early start (CAT-A320): a website, a results page or an app may open while the person is still speaking (core/early-start.cjs).
const {EarlyStart,ownTab,confirmMove,headStart,label:earlyLabel}=require('./core/early-start.cjs');
const frontNow=async()=>systemHost?.available?(await systemHost.call({action:'foreground'},{timeout:1500}))?.window||null:null;
const early=new EarlyStart({interpret:text=>interpretRequest(text,{messages:[]}),websites:WEBSITES,apps:Object.keys(appNames),
  allowed(step){
    if(db.settings.startEarly===false||privateActive()||meeting.active||dictation.active||inputTest||commandPending||runtime.controller||voicePreview||currentChat()?.pendingClarification)return false;
    const scope=memoryScope(),permissions=scope&&extensionPolicy?extensionPolicy.peek(scope):null;
    // Anything the person asked to approve or blocked waits for the full request and its usual question.
    if(!permissions?.ready||personalMemory?.peek(scope).onboarding?.boundaries==='ask')return false;
    return policyTools(step.action).every(tool=>['existing','allow'].includes(permissions.policies[tool]||'existing'));
  },
  async open(step){
    if(step.kind==='app'){step.name=appNames[step.app];const signal=AbortSignal.timeout(15000);await windowsApps.open(await windowsApps.prepare(step.app,undefined,signal),signal,()=>{});return;}
    if(step.kind==='folder'){const problem=await shell.openPath(knownFolderPath(step.folder));if(problem)throw new Error(problem);return;}
    if(step.kind==='settings'){const {PAGES,SETTINGS}=require('./core/system-controls.cjs');await shell.openExternal((PAGES[step.page]||SETTINGS[step.page])[0]);return;}
    try{step.before=await frontNow();}catch{step.before=null;}
    await shell.openExternal(step.url);
  },
  // The words changed after the page opened: the same tab goes to the right page. Any doubt about the tab means a new one instead.
  async retarget(url,step){
    if(process.platform!=='win32'||!systemHost?.available)return false;
    const {BROWSERS}=require('./core/spoken-bookmarks.cjs');let target=null;
    for(const begun=Date.now();;){const front=await frontNow();if(early.record!==step)return false;if(ownTab(step,step.before,front,BROWSERS)){target=front;step.trace.found=Date.now()-step.at;break;}
      if(!step.trace.looked)step.trace.looked=Date.now()-step.at;step.trace.browserInFront=BROWSERS.has(String(front?.app||'').toLowerCase().replace(/\.exe$/,''));step.trace.shows=!front?.title?'nothing':/^(?:new tab|untitled|about:blank)/i.test(front.title)?'blank':/^(?:https?:\/\/)?(?:www\.)?[\w-]+\.[a-z]{2,}/i.test(front.title)?'address':'title';
      // A browser that is only just starting shows an empty tab: with someone waiting, a new tab is quicker.
      if(step.hurryAt&&step.trace.shows==='blank'||Date.now()>=(step.hurryAt?step.hurryAt+350:begun+3000))return false;await new Promise(done=>setTimeout(done,40));}
    await systemHost.call({action:'browser-go',url,target,talbyPid:process.pid},{timeout:5000});
    // The answer doesn't wait for this check.
    const move=step.move={};confirmMove({target,front:frontNow,current:()=>step.move===move,reopen:()=>shell.openExternal(url)}).then(how=>{step.trace.move=how;}).catch(()=>{});
    return true;
  }});
const openWeb=async url=>{const claimed=await early.claimUrl(url);if(!claimed.done)await shell.openExternal(url);return headStart(claimed);};
// Asked ahead (CAT-A322): an online question that is already whole is asked while the person pauses (core/ask-ahead.cjs).
const askAhead=new (require('./core/ask-ahead.cjs').AskAhead)({fetch:(url,options)=>net.fetch(url,options),
  allowed:action=>net.isOnline()&&early.allowed({action}),
  // The answer takes the place of the understood words in the pill, while the person is still quiet.
  ready:()=>{if(voicePhase!=='capturing'||dictation.active||!voiceLive?.chip)return;const chip=earlyAnswer(asRequest(voiceLive.text));if(chip){voiceLive={...voiceLive,chip};broadcast();}},
  run:(action,{fetch,signal})=>action.type==='weather'?(action.place||db.weatherPlace?runWeather(action,{fetch,signal,home:db.weatherPlace,saveHome:()=>{}}):null):action.type==='news'?runNews(action,{fetch,signal}):runDefine(action,{fetch,signal})});
const earlyAnswer=text=>{if(!askAhead.early)return null;try{return askAhead.chip(interpretRequest(text,{messages:[]}));}catch{return null;}};
const askInPause=text=>{if(!text||text.startsWith('…')||dictation.active||meeting.active)return;try{const said=asRequest(text),intent=interpretRequest(said,{messages:[]});askAhead.ask(intent);planInPause(said,intent).catch(()=>{});}catch{}};
// A screen task is planned in the pause too (CAT-A517): only after the person allowed cloud actions, only planned (nothing is
// pressed), never for a learned task, and not when the day's free requests are running low.
// Made on first use, so starting Talby does no work for it.
let planAhead=null,planLooking=false;
async function planInPause(text,intent){
  planAhead||=new (require('./core/plan-ahead.cjs').PlanAhead)();
  if(planLooking||planAhead.pending||!planAhead.ready()||db.settings.cloudActions!==true||privateActive()||commandPending||cloudPause||['local','manual'].includes(normalizeMode(db.settings.routeMode))||freeCloud?.usable()!==true||!(freeCloud.snapshot().remaining>10))return;
  const ca=require('./core/cloud-actions.cjs'),{personalReason}=require('./core/free-eligibility.cjs'),goal=ca.cloudGoal(text,intent,{writing:writingRequest(text)});
  if(!goal||ca.isGame(goal)||ca.parseShow(text)||['secret','account-number','number-sequence','email-address','file-path'].includes(personalReason(goal)))return;
  planLooking=true;
  try{
    const {window,items}=await desktopBridge.listFront({talbyPid:process.pid,popups:true,signal:AbortSignal.timeout(5000)});
    if(!window||ca.refusal(window)||require('./core/learned-moves.cjs').recall(db.settings.learnedMoves,goal,window.app))return;
    const messages=ca.buildMessages(goal,{window,items:items.filter(i=>i.name.trim()).slice(0,ca.LIMITS.controls)},[],ca.isGame(goal),[],true,justBefore());
    planAhead.start(messages,signal=>freeCloud.act(messages,ca.SCHEMA,signal));
  }finally{planLooking=false;}
}
function audioEvent(event){
  const spoken=event.text;
  if(typeof event.text==='string'&&['partial','transcript','review'].includes(event.type)){const hints=dictionaryHints(),heard=event.text;event={...event,text:ownName(heard,hints),...(Number.isSafeInteger(event.stable)?{stable:ownName(heard.slice(0,event.stable),hints).length}:{})};}
  {const stage={wake:'wake','capture-started':'capture',partial:'firstWords',processing:'endpoint',transcript:'transcript'}[event.type];if(stage)voiceTrace.mark(stage);if(['empty','capture-error','error'].includes(event.type))voiceTrace.finish('failed');}
  if(!['level','heartbeat'].includes(event.type))scheduleVoiceHealth();
  if(event.type==='wake'&&inputTest)return;
  if(['wake','capture-started'].includes(event.type))speechTuning?.stop();
  // Only a request is repaired; dictation and meetings keep the words as they were heard.
  if(event.type==='transcript'&&!dictation.active&&!meeting.active)event={...event,text:asRequest(event.text)};
  if(event.type==='partial'){if(voicePhase==='capturing'||dictation.active){
    // Dictation types what was said, so it shows no action chip; a command shows what Talby understood so far.
    let chip=null,meant=event.text;if(!dictation.active){try{chip=liveChip(meant=asRequest(event.text));}catch{}
      warmFor(event.text);if(chip)chip=earlyAnswer(meant)||chip;}
    if(!dictation.active){const settled=Number.isSafeInteger(event.stable)?event.stable:0;early.hear({id:event.id,text:spell(event.text),stable:spell(event.text.slice(0,settled)).length});const begun=early.record;if(begun&&!begun.failed)chip={icon:'open',label:'Opening '+earlyLabel(begun).slice(0,40)};
      if(early.paused)askInPause(event.text);}
    voiceLive={id:event.id,text:event.text,stable:Number.isSafeInteger(event.stable)?event.stable:0,chip,pause:voiceLive?.id===event.id?voiceLive.pause:null};broadcast();
    // Every word is settled and it is already a whole request: the speech engine may stop waiting for more.
    if(!dictation.active&&!meeting.active&&event.stable>=event.text.length){const pause=readyPause(meant,interpretRequest);if(pause)voice.send({type:'ready',id:event.id,text:spoken,pause});}
    // Its sound can already be made while the last words are still settling: a wrong guess is dropped, never heard.
    if(!dictation.active&&!meeting.active&&speaksAnswers())speechEngine.expect(meant);}return;}
  if(event.type==='endpoint'){early.pause(event.state==='waiting');if(early.paused&&voiceLive?.id===event.id)askInPause(voiceLive.text);}
  if(event.type==='processing')early.finish();
  if(event.type==='capture-started'){early.begin();askAhead.begin();const scope=memoryScope();if(scope)extensionPolicy?.view(scope).catch(()=>{});}
  if(['empty','capture-error'].includes(event.type)){const left=early.leftover(event.id);if(left)voiceNotice=left;}
  if(event.type==='endpoint'){if(voicePhase==='capturing'&&!dictation.active&&voiceLive?.id===event.id){voiceLive={...voiceLive,pause:event.state==='waiting'&&Number.isFinite(event.remaining)?{remaining:event.remaining,at:Date.now()}:null};broadcast();}return;}
  if(['capture-started','capture-resumed','wake','processing','transcript','review','empty','capture-error','error'].includes(event.type))voiceLive=null;
  // Whisper mode: each request's loudest moment against the person's usual (numbers only, in memory).
  if(['capture-started','wake'].includes(event.type))loudness.start();
  if(event.type==='processing')lastLoudness=loudness.finish();
  if(['empty','capture-error','error'].includes(event.type))loudness.finish();
  if(event.type==='level'&&voicePhase==='capturing')loudness.observe(event.level);
  if(event.type==='level'){
    mic.level=Math.min(1,Math.max(0,Number(event.level)||0));
    dictationCursor.level(mic.level);
    for(const win of [main,pill])if(win&&!win.isDestroyed())win.webContents.send('talby:level',mic.level);
    return;
  }
  if(['processing','transcript','review','empty','capture-error','error'].includes(event.type))dictationCursor.stop();
  if(event.type==='model')return;
  // On "Default" the speech worker follows Windows to a newly plugged or newly default microphone.
  if(event.type==='input-switched'){const name=typeof event.name==='string'?event.name.replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,120):'';voiceNotice=(name?'Switched to '+name:'Switched to your new microphone')+'. Voice keeps working.';broadcast();return;}
  if(event.type==='input'){mic.input={hostApi:event.host_api==='wasapi'?'wasapi':'default',category:event.category==='speech'?'speech':'default',sampleRate:Number.isInteger(event.sample_rate)?event.sample_rate:null,effectsVerified:false,fallback:event.fallback===true};broadcast();return;}
  if(event.type==='inference'){mic.inference={device:event.device,computeType:event.computeType,quality:event.quality,reason:event.reason};actionDiagnostics?.record(null,{stage:'speech',route:'speech',reason:'voice-ready',model:event.device==='cuda'&&event.quality==='enhanced'?'local-speech-enhanced':'local-speech-standard'});broadcast();return;}
  if(['review','empty','capture-error'].includes(event.type))actionDiagnostics?.record(null,{stage:'speech',route:'speech',reason:event.type==='review'?'voice-review':event.type==='empty'?'voice-empty':'voice-error'});
  if(meeting.active){
    if(['wake','capture-started','capture-resumed','processing'].includes(event.type))return;
    if(event.type==='transcript'&&event.text){if(parseMeetingCommand(event.text)?.op==='stop'){meetingFinish();return;}if(!meeting.add(event.text))meetingFinish();else meetingNext();return;}
    if(event.type==='review'){if(!meeting.add(event.text,{unsure:true}))meetingFinish();else meetingNext();return;}
    if(event.type==='empty'){meetingNext();return;}
    if(['capture-error','error'].includes(event.type)||event.type==='status'&&['off','error','reconnecting'].includes(event.state)){meetingFinish();}
  }
  if(dictation.active){
    if(event.type==='wake')return;
    if(event.type==='transcript'&&event.text){deliverDictation(event).catch(()=>{});return;}
    if(event.type==='review'){dictation.take();voicePhase='wake';voice?.send({type:'cancel'});if(event.text)dictation.remember(event.text);dictationStatus('I wasn’t sure about those words, so nothing was typed. Use Copy last dictation to paste them yourself, or try again.','error');return;}
    if(['empty','capture-error','error'].includes(event.type)||event.type==='status'&&['off','error','reconnecting'].includes(event.state)){endDictationContext(dictation.current);dictation.cancel();}
  }
  if(event.type==='wake'){activate(false);return;}
  if(event.type==='capture-started'||event.type==='capture-resumed'){voicePhase='capturing';/* speech takes a second or more: start the Windows helpers now so the action doesn't wait for them */try{systemHost?.prestart?.();windowsApps?.prestart?.();}catch{}if(!runtime.controller)runtime.set('listening','I’m listening…');broadcast();return;}
  if(event.type==='review'){voicePhase='review';voicePreview={id:event.id,text:event.text,originalText:event.original_text||event.text,language:event.language,reason:event.review_reason,alternative:event.alternative||null};if(!runtime.controller)runtime.set('idle',event.review_reason==='language-conflict'?(db.settings.interfaceLanguage==='el'?'Δεν είμαι σίγουρος για τη γλώσσα. Έλεγξε τη μεταγραφή ή μίλησε ξανά.':'The speech language is uncertain. Review the words or speak again.'):'Check the captured words before sending.');showPill();broadcast();scheduleVoiceDrain();return;}
  if(event.type==='capture-error'){addMessage('assistant',event.message,'error');showPill();voicePhase='wake';mic.level=0;if(!runtime.controller)runtime.set('error',event.message);broadcast();scheduleVoiceDrain();return;}
  if(event.type==='transcript'){
    voicePhase='wake';if(!event.text)return;
    if((event.language&&!/^en(?:-|$)/i.test(event.language))||/\p{Script=Greek}/u.test(event.text)){
      voiceNotice='Please repeat your request in English.';
      voiceCaptureAutomatic=false;
      broadcast();
      scheduleVoiceDrain();
      return;
    }
    if(parseIntent(event.text).type==='cancel'&&(commandPending||runtime.controller||!secondThought(event.text,undoJournal.peek()))){cancelInteraction();const left=early.leftover(event.id),note=[takenBack(event.text)?LEFT_ALONE:'',left].filter(Boolean).join(' ');if(note){voiceNotice=note;broadcast();}return;}
    if(voiceCaptureAutomatic&&!followupSession.isCurrent(voiceSessionToken,voiceContext())){voiceCaptureAutomatic=false;broadcast();return;}
    let offered;try{offered=voiceInbox.offer(event,voiceContext(),{sessionToken:voiceSessionToken,automatic:voiceCaptureAutomatic});}catch{voiceNotice='Speech input was not valid. Please try again.';broadcast();return;}
    if(offered.status==='full'){voicePreview={id:event.id,text:event.text,originalText:event.original_text||event.text,language:event.language,reason:event.review_reason,alternative:event.alternative||null};voiceNotice='The voice queue is full. These captured words have not been submitted; review them before sending.';}
    else if(offered.status==='context-unavailable')voiceNotice='Wait for your account and conversation to be ready, then try again.';
    if(offered.status!=='duplicate'){broadcast();scheduleVoiceDrain();}return;
  }
  if(event.type==='processing'){voicePhase='transcribing';if(!runtime.controller)runtime.set('thinking','Turning your voice into words…');broadcast();return;}
  if(event.type==='empty'){voicePhase='wake';maybeRestartSpeech();if(event.reason==='followup-timeout'&&!currentChat()?.pendingClarification&&!voicePreview&&!commandPending&&!runtime.controller)pillCompact=true;if(!runtime.controller)runtime.set(currentChat()?.pendingClarification?'waiting':'idle',currentChat()?.pendingClarification?'Your question is still here. Tap the microphone to answer.':event.reason==='followup-timeout'?'Listening for Hey Talby. Your response stays here.':'No speech captured. Tap the microphone to try again.');showPill();broadcast();scheduleVoiceDrain();return;}
  if(event.type==='status'){mic.state=event.state;mic.message=event.message||'';if(['off','error','reconnecting'].includes(event.state)){followupSession.clear();voiceSessionToken=null;voiceCaptureAutomatic=false;voiceInbox.discardAutomatic();voicePhase=voicePreview?'review':'wake';mic.level=0;}broadcast();return;}
  if(event.type==='error'){followupSession.clear();voiceSessionToken=null;voiceCaptureAutomatic=false;voiceInbox.discardAutomatic();if(currentChat()?.messages.at(-1)?.text!==event.message)addMessage('assistant',event.message,'error');showPill();voicePhase='wake';mic.state='error';mic.message=event.message;mic.level=0;if(!runtime.controller)runtime.set('error',event.message);broadcast();scheduleVoiceDrain();}
}
// A build may bundle the standard model; otherwise setup downloads the pinned copy into the profile.
function standardModelDir(){const bundled=path.join(process.resourcesPath||'','audio-model');return app.isPackaged&&fs.existsSync(path.join(bundled,'model.bin'))?bundled:path.join(app.getPath('userData'),'models');}
// Someone who speaks only English gets English decoding straight away: no language detection
// pass before each request (about one extra run of the speech model on a CPU).
function speechLanguage(){return 'en';}
function voiceConfig(){const audioRoot=app.isPackaged?path.join(process.resourcesPath,'audio'):path.join(ROOT,'audio');const bundled=app.isPackaged?path.join(process.resourcesPath,'audio-runtime','python.exe'):path.join(ROOT,'.runtime','Scripts','python.exe');return {python:fs.existsSync(bundled)?bundled:'python',script:path.join(audioRoot,'worker.py'),language:speechLanguage(),speechLanguages:db.settings.speechLanguages,modelCache:standardSpeech?.destination||standardModelDir(),cpuThreads:speechTuning?.threads()??4,sensitivity:db.settings.wakeSensitivity||'balanced',wakeWord:db.settings.wakeWordEnabled===true,device:db.settings.microphone||'',...(db.settings.enhancedSpeech?localSpeech?.options():{})};}
function audioStart(){if(inputTest)throw new Error('Wait for the microphone test to finish.');voiceNotice='';db.settings.voiceEnabled=true;save();if(!voice.running)speechRestartPending=false;voice.enable();}
function maybeRestartSpeech(){if(!speechRestartPending||!voice||commandPending||runtime.controller||voiceInbox.size||voicePreview||currentChat()?.pendingClarification||['starting','capturing','transcribing'].includes(voicePhase))return;speechRestartPending=false;if(db.settings.voiceEnabled){voice.disable();voicePhase='wake';voice.enable();}}
function audioStop(persist=false){followupSession.clear();voiceSessionToken=null;voiceCaptureAutomatic=false;voiceInbox.discardAutomatic();if(persist){db.settings.voiceEnabled=false;save();standardSpeech?.cancel();}voiceEpoch++;voicePhase=voicePreview?'review':'wake';voiceNotice='Microphone paused. You can still type or resume voice.';voice?.disable();if(!runtime.controller)runtime.set(interactionView(currentChat(),memoryScope()).pending?'waiting':'idle','Microphone paused.');broadcast();scheduleVoiceDrain();}
let shortcutReady=false,shortcutBinding=null;
function secureWindow(win){win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());win.webContents.on('will-attach-webview',e=>e.preventDefault());}
function handle(name,fn){ipcMain.handle(`talby:${name}`,async(event,arg)=>{
  const known=[main,pill].some(w=>w&&!w.isDestroyed()&&w.webContents===event.sender)||Boolean(island?.owns(event.sender));
  if(!known||event.senderFrame!==event.sender.mainFrame||!event.senderFrame.url.startsWith('talby://app/'))return {ok:false,error:'Untrusted request.'};
  try{return {ok:true,data:await fn(arg,event)};}catch(e){return {ok:false,error:plainError(e),...(e.commandAdmitted?{commandAdmitted:true}:{})};}
});}
async function showMain(){
  if(closing||!main||main.isDestroyed()||main.isFocused())return;
  await desktopBridge?.rememberForeground(AbortSignal.timeout(160));
  if(closing||main.isDestroyed())return;
  if(main.isMinimized())main.restore();
  main.show();main.focus();
}
function requestQuit(){
  if(closing)return;
  if(inputTest||commandPending||runtime.controller||voiceInbox.size||['starting','capturing','transcribing'].includes(voicePhase)){
    throw new Error('Finish or cancel the current request before quitting Talby.');
  }
  if(voicePreview)throw new Error('Send or discard the current voice review before quitting Talby.');
  closing=true;
  setImmediate(()=>app.quit());
}
if(!app.requestSingleInstanceLock())app.quit();
else {
app.on('second-instance',(_event,argv)=>{if(!require('./core/start-up.cjs').atLogin(argv))showMain();});app.on('activate',showMain);
if(app.isPackaged&&!smokeMode&&process.env.PORTABLE_EXECUTABLE_FILE){const portableDir=profileLocation.standardDir(app.getPath('appData'));try{portableInstance.write(portableDir);}catch(error){console.warn('Talby could not record the running portable copy:',error.message);}app.on('will-quit',()=>portableInstance.clear(portableDir));}
app.whenReady().then(async()=>{
  // Times read the way this Windows shows them. Checks keep one clock, so they mean the same on every machine.
  if(!smokeMode)require('./core/clock.cjs').follow(app.getSystemLocale());
  // Read the Start menu once in the background so the first "open …" doesn't wait for Windows.
  if(process.platform==='win32'&&!smokeMode)setTimeout(()=>startIndex.warm(),6000).unref?.();
  console.log('Talby ready',app.getVersion());
  wentOnline.watch(url=>{db.online=wentOnline.record(db.online,url);},{session:session.defaultSession});
  // Where a start spends its time, in ms since the process began; the installed-app check prints it.
  const startup=globalThis.talbyStartup={},mark=name=>{startup[name]=Math.round(process.uptime()*1000);};mark('ready');
  protocol.handle('talby',request=>{const u=new URL(request.url);if(u.host==='report'){const html=reports.get(u.pathname.slice(1));return html?new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8'}}):new Response('Not found',{status:404});}let relative;try{relative=decodeURIComponent(u.pathname);}catch{return new Response('Bad path',{status:400});}const target=path.resolve(UI,'.'+relative);if(u.host!=='app'||!target.startsWith(UI+path.sep))return new Response('Forbidden',{status:403});return net.fetch(pathToFileURL(target).href);});
  const saved=readProfile(dataPath());
  if(saved){
    db.chats=saved.chats.filter(c=>c&&typeof c.id==='string'&&typeof c.title==='string'&&Array.isArray(c.messages)).slice(0,100).map(c=>({...c,pendingClarification:restoreQuestion(c.pendingClarification,c.id),pausedClarification:restoreQuestion(c.pausedClarification,c.id),messages:c.messages.filter(m=>m&&['user','assistant'].includes(m.role)&&typeof m.text==='string'&&Number.isFinite(m.time)).slice(-300).map(m=>({...m,status:m.status==='streaming'?'interrupted':m.status||'completed'}))}));
    db.active=typeof saved.active==='string'?saved.active:null;const tally=localTally.clean(saved.tally);if(tally)db.tally=tally;db.problems=problemNotes.clean(saved.problems);db.noticed=require('./core/noticed.cjs').clean(saved.noticed);const online=wentOnline.clean(saved.online);if(online)db.online=wentOnline.clean({...online,hosts:{...online.hosts,...db.online?.hosts}});db.timers=saved.timers.filter(t=>t&&typeof t.id==='string'&&Number.isFinite(t.due)&&Number.isFinite(t.seconds)&&t.seconds>0&&t.seconds<=608400&&typeof t.fired==='boolean'&&(!t.paused||(t.paused===true&&Number.isFinite(t.remainingMs)&&t.remainingMs>=0&&t.remainingMs<=86400000))).slice(-100).map(({meeting,about,...t})=>{const rm=require('./core/remind-moment.cjs'),m=rm.cleanMeeting(meeting),a=rm.cleanAbout(about);return {...t,...(m?{meeting:m}:{}),...(a?{about:a}:{})};});db.files=Array.isArray(saved.files)?saved.files.filter(f=>f&&typeof f.name==='string'&&Number.isFinite(f.size)).slice(-100):[];db.tasks=cleanTasks(saved.tasks);db.reminders=cleanReminders(saved.reminders);db.snippets=cleanSnippets(saved.snippets);db.schedules=cleanSchedules(saved.schedules);db.watchState=cleanWatchState(saved.watchState,db.schedules);db.weatherPlace=validPlace(saved.weatherPlace)?saved.weatherPlace:null;
    const old=saved.settings||{};db.settings={...defaults,interfaceLanguage:'en',myVoice:myVoice.cleanMyVoice(old.myVoice),...(old.island===true?{island:true}:{}),...(typeof old.cloudActions==='boolean'?{cloudActions:old.cloudActions}:{}),cloudWords:old.cloudWords===true,cloudPictures:old.cloudPictures===true,...(Array.isArray(old.taskPairs)?{taskPairs:old.taskPairs}:{}),shareMoves:old.shareMoves!==false,shareTold:old.shareTold===true,shareDevice:typeof old.shareDevice==='string'?old.shareDevice.slice(0,64):undefined,shareCursor:Number.isSafeInteger(old.shareCursor)?old.shareCursor:0,sharedRecipes:require('./core/share-client.cjs').clean(old.sharedRecipes),shareSent:Array.isArray(old.shareSent)?old.shareSent.filter(t=>typeof t==='string').slice(-400):[],learnedMoves:require('./core/learned-moves.cjs').cleanMoves(old.learnedMoves),appMap:appMap.clean(old.appMap),told:require('./core/told-me.cjs').cleanFacts(old.told),tolby:require('./core/tolby.cjs').normalizeLevel(old.tolby),tolbyDismissed:Array.isArray(old.tolbyDismissed)?old.tolbyDismissed.filter(v=>typeof v==='string'&&v.length<=200).slice(-100):[],routineRuns:cleanRoutineRuns(old.routineRuns),nudgeStats:require('./core/nudge-policy.cjs').cleanStats(old.nudgeStats),shoreLog:require('./core/shore-log.cjs').clean(old.shoreLog),tolbyMuted:Array.isArray(old.tolbyMuted)?old.tolbyMuted.filter(k=>typeof k==='string'&&k in require('./core/nudge-policy.cjs').KINDS).slice(0,12):[],tolbyCloud:old.tolbyCloud===true,tolbyHabits:require('./core/habits.cjs').clean(old.tolbyHabits,Date.now()),tolbyHabitsOff:old.tolbyHabitsOff===true,tolbyIntroSeen:old.tolbyIntroSeen===true,tolbyArriveDay:typeof old.tolbyArriveDay==='string'&&/^\d{4}-\d\d-\d\d$/.test(old.tolbyArriveDay)?old.tolbyArriveDay:'',tolbyArriveOff:old.tolbyArriveOff===true,tolbyBriefSkip:Array.isArray(old.tolbyBriefSkip)?old.tolbyBriefSkip.filter(k=>typeof k==='string'&&k in require('./core/tolby-agent.cjs').BRIEF_PARTS).slice(0,6):[],tolbyQuietUntil:Number.isFinite(old.tolbyQuietUntil)&&old.tolbyQuietUntil>Date.now()&&old.tolbyQuietUntil-Date.now()<=48*3600*1000?old.tolbyQuietUntil:0,lastSession:cleanSession(old.lastSession),situation:situations.cleanSituation(old.situation),rules:require('./core/rules.cjs').cleanRules(old.rules),guideSpeed:['slow','fast'].includes(old.guideSpeed)?old.guideSpeed:'normal',startEarly:old.startEarly!==false,tolbyName:typeof old.tolbyName==='string'&&/^[\p{L}][\p{L}' -]{1,19}$/u.test(old.tolbyName)?old.tolbyName:'',tolbyTone:['sand','sky','moss','rose','violet'].includes(old.tolbyTone)?old.tolbyTone:'',tolbyLastBrief:Number.isFinite(old.tolbyLastBrief)&&old.tolbyLastBrief>0?old.tolbyLastBrief:0,speechLanguages:['en'],followUpEnabled:old.followUpEnabled!==false,followUpSeconds:Number.isInteger(old.followUpSeconds)&&old.followUpSeconds>=3&&old.followUpSeconds<=15?old.followUpSeconds:3,clarificationSeconds:Number.isInteger(old.clarificationSeconds)&&old.clarificationSeconds>=10&&old.clarificationSeconds<=60?old.clarificationSeconds:30,language:'en',voiceEnabled:old.voiceEnabled===true,wakeSensitivity:['low','balanced','high'].includes(old.wakeSensitivity)?old.wakeSensitivity:'balanced',microphone:typeof old.microphone==='string'&&/^\d{0,4}$/.test(old.microphone)?old.microphone:'',enhancedSpeech:old.enhancedSpeech===true,routeMode:normalizeMode(old.routeMode),manualRoute:normalizeManualRoute(old.manualRoute),localEngine:['built-in','ollama'].includes(old.localEngine)?old.localEngine:'auto',ollamaModel:typeof old.ollamaModel==='string'&&old.ollamaModel.length<=200?old.ollamaModel:null,wakeWordEnabled:typeof old.wakeWordEnabled==='boolean'?old.wakeWordEnabled:old.voiceEnabled===true,dictationEnabled:old.dictationEnabled!==false,dictationContext:old.dictationContext!==false,meetingConsentAt:Number.isFinite(old.meetingConsentAt)?old.meetingConsentAt:null,dictationDictionary:normalizeDictionary(old.dictationDictionary),writingStyle:old.writingStyle&&typeof old.writingStyle.text==='string'&&normalizeStyle(old.writingStyle.text)?{text:normalizeStyle(old.writingStyle.text),words:Number.isInteger(old.writingStyle.words)?old.writingStyle.words:0,at:Number.isFinite(old.writingStyle.at)?old.writingStyle.at:0}:null,speechRate:Number.isFinite(old.speechRate)&&old.speechRate>=0.5&&old.speechRate<=2?old.speechRate:1,speechVoice:typeof old.speechVoice==='string'&&old.speechVoice.length<=120?old.speechVoice:'',readAloud:old.readAloud===true,spokenAcks:old.spokenAcks!==false,lastSeenVersion:typeof old.lastSeenVersion==='string'&&old.lastSeenVersion.length<=60?old.lastSeenVersion:null,spokenBookmarks:require('./core/spoken-bookmarks.cjs').cleanBookmarks(old.spokenBookmarks),forgottenNotices:Array.isArray(old.forgottenNotices)?old.forgottenNotices.filter(k=>typeof k==='string'&&/^(?:say|routine):[^\n]{1,80}$|^short$/.test(k)).slice(-100):[]};
    Object.assign(db.settings,normalizePresentation(old));
    db.settings.preferredPlayer=['spotify','youtube'].includes(old.preferredPlayer)?old.preferredPlayer:null;
    // What's new (P1): one plain message after an update; a fresh install says nothing.
    {const wn=require('./core/whats-new.cjs'),now=app.getVersion(),was=wn.valid(old.lastSeenVersion)?old.lastSeenVersion:null;db.settings.lastSeenVersion=now;
      const note=was&&wn.whatsNew(was,now);if(note&&!smokeMode){try{addMessage('assistant',note,'whats-new');}catch{}}}
    if(!smokeMode){try{const offer=require('./core/crash-log.cjs').offerMessage(crashLog().takeNew());if(offer)addMessage('assistant',offer,'crash-offer');}catch{}}
    if(JSON.stringify(saved)!==JSON.stringify(db))save(); // Persist only an actual migration.
  }
  const firebaseOnly=!serviceConfig.gatewayOrigin && Boolean(serviceConfig.firebase);
  const AccountClient=firebaseOnly?require('./core/firebase-account.cjs').FirebaseAccount:Gateway;
  const sessionFile=path.join(app.getPath('userData'),firebaseOnly?'firebase-account.enc':'account.enc');
  accountStore=secureFile({file:sessionFile,safeStorage,unavailable:'Secure account storage is unavailable on this computer, so sign-in was not saved.'});
  gateway=new AccountClient({firebase:serviceConfig.firebase,origin:serviceConfig.gatewayOrigin,previewBillingOrigin:serviceConfig.previewBillingOrigin,previewBillingKey,development:!app.isPackaged,open:url=>shell.openExternal(url),load:async()=>{const text=await accountStore.read();return text==null?null:JSON.parse(text);},save:async value=>accountStore.write(value?JSON.stringify(value):null)});
  gateway.on('update',()=>{const nextScope=memoryScope();if(observedVoiceScope!==undefined&&nextScope!==observedVoiceScope){selectedFile=null;browserBridge?.resetContext();desktopBridge?.resetContext().catch(()=>{});resetVoiceRequests('Voice input was cancelled when the account changed.');commandAdmission?.abort();if(runtime.controller)runtime.cancel();else if(runtime.state==='waiting')runtime.set('idle','Ready when you are');}observedVoiceScope=nextScope;syncPersonalMemory().catch(()=>{});syncFolderAccess().catch(()=>{});broadcast();scheduleVoiceDrain();});await gateway.initialize();
  mark('profile');
  const vault=new MemoryVault({dir:path.join(app.getPath('userData'),'personal-memory'),encrypt:async value=>{if(!await safeStorage.isAsyncEncryptionAvailable())throw new Error('Secure memory storage is unavailable.');return safeStorage.encryptStringAsync(value);},decrypt:async bytes=>(await safeStorage.decryptStringAsync(bytes)).result});
  personalMemory=new PersonalMemory({load:id=>vault.load(id),save:(id,data)=>vault.save(id,data)});await syncPersonalMemory();
  if(!smokeMode&&process.argv.includes('--restart-onboarding')){
    try{
      const scope=memoryScope(),view=scope&&personalMemory.peek(scope);
      if(!view?.ready)throw new Error('Wait for your profile to open, then use Replay intro in Settings.');
      await personalMemory.restartOnboarding(scope,view.profileId);
      console.log('Talby setup progress reset.');
    }catch(error){
      memoryWarning='Talby could not reset setup progress. Use Replay intro in Settings.';
      console.error('Talby onboarding reset:',error.message);
    }
  }
  const folderVault=new MemoryVault({dir:path.join(app.getPath('userData'),'folder-access'),encrypt:async value=>{if(!await safeStorage.isAsyncEncryptionAvailable())throw new Error('Secure folder permission storage is unavailable.');return safeStorage.encryptStringAsync(value);},decrypt:async bytes=>(await safeStorage.decryptStringAsync(bytes)).result});
  folderAccess=new FolderAccess({load:id=>folderVault.load(id),save:(id,data)=>folderVault.save(id,data)});await syncFolderAccess();
  const policyVault=new MemoryVault({dir:path.join(app.getPath('userData'),'extension-policy'),encrypt:async value=>{if(!await safeStorage.isAsyncEncryptionAvailable())throw new Error('Secure extension permission storage is unavailable.');return safeStorage.encryptStringAsync(value);},decrypt:async bytes=>(await safeStorage.decryptStringAsync(bytes)).result});
  extensionPolicy=new ExtensionPolicy({load:id=>policyVault.load(id),save:(id,data)=>policyVault.save(id,data),scope:memoryScope,task:()=>activeTaskId});
  if(await safeStorage.isAsyncEncryptionAvailable().catch(()=>false)){
    const vault=new MemoryVault({dir:path.join(app.getPath('userData'),'workflows'),encrypt:value=>safeStorage.encryptStringAsync(value),decrypt:async bytes=>(await safeStorage.decryptStringAsync(bytes)).result});
    workflowHistory=new WorkflowHistory(vault);
    const diagnosticVault=new MemoryVault({dir:path.join(app.getPath('userData'),'diagnostics'),encrypt:value=>safeStorage.encryptStringAsync(value),decrypt:async bytes=>(await safeStorage.decryptStringAsync(bytes)).result});
    const key=require('node:crypto').createHash('sha256').update('talby-action-diagnostics-v1').digest('hex');
    actionDiagnostics=new ActionDiagnostics({load:()=>diagnosticVault.load(key),save:data=>diagnosticVault.save(key,data)});
  }
  if(!actionDiagnostics)actionDiagnostics=new ActionDiagnostics(null);
  await actionDiagnostics.load();
  extensionPolicy.on('update',view=>{if(view.pending){runtime.set('waiting','Review this action before it runs.');showPill();}broadcast();});
  try{await extensionPolicy.view(memoryScope());}catch{extensionPolicyWarning='Extension permissions could not be opened. Existing encrypted data was preserved; actions remain blocked until access is restored.';}
  mark('vaults');
  browserBridge=new BrowserBridge({dir:path.join(app.getPath('userData'),'browser-bridge'),resources:app.isPackaged?path.join(process.resourcesPath,'browser'):path.join(ROOT,'browser'),scope:memoryScope});browserBridge.on('update',broadcast);browserBridge.on('dispatch',event=>{if(runtime.controller&&runtime.activity?.startsWith('browser-'))runtime.set('executing',event.action==='read'?'Reading the shared Chrome page…':'Sending your approved request to Chrome…');});
  {let systemManifest=null;try{systemManifest=require('./system-host-manifest.json');}catch{}systemHost=new SystemHost({resources:app.isPackaged?path.join(process.resourcesPath,'desktop'):path.join(ROOT,'desktop'),manifest:systemManifest});}
  desktopBridge=new DesktopBridge({resources:app.isPackaged?path.join(process.resourcesPath,'desktop'):path.join(ROOT,'desktop'),scope:memoryScope});if(!smokeMode){const aim=require('./core/aim.cjs').createAim({BrowserWindow,screen}),point=desktopBridge.clickPoint.bind(desktopBridge),ref=desktopBridge.clickRef.bind(desktopBridge);desktopBridge.clickPoint=async(spot,o)=>{await aim.show(spot);o?.signal?.throwIfAborted();return point(spot,o);};desktopBridge.clickRef=async(r,handle,o={})=>{await aim.show(o.at);o.signal?.throwIfAborted();return ref(r,handle,{signal:o.signal});};}desktopBridge.on('update',broadcast);desktopBridge.on('focus-expired',event=>{if(event.scope!==memoryScope()||runtime.state!=='waiting'||runtime.controller||commandPending)return;runtime.set('error',event.reason==='access-ended'?'The window action ended because access was removed. Choose the window again.':'That window action expired. Ask Talby to focus the window again.');});
  windowsApps=new WindowsApps({resources:app.isPackaged?path.join(process.resourcesPath,'desktop'):path.join(ROOT,'desktop')});
  // Program-file self-check: a second launch of an old portable build could delete this copy's helpers.
  // Say "restart Talby" once instead of letting later actions fail with verification errors.
  if(app.isPackaged){let warned=false;const required=[path.join(process.resourcesPath,'desktop','native-host','TalbyDesktopHost.exe'),path.join(process.resourcesPath,'app.asar')];
    const checkProgramFiles=()=>{if(warned||closing)return;const missing=required.filter(file=>!fs.existsSync(file));if(!missing.length)return;warned=true;console.error('Talby program files missing:',missing.join(', '));
      addMessage('assistant',require('./core/windows-apps.cjs').RESOURCES_MISSING,'error');broadcast();
      if(Notification.isSupported())new Notification({title:'Talby needs a restart',body:'Some program files are missing. Quit Talby from the tray icon and start it again.'}).show();};
    setTimeout(checkProgramFiles,5000).unref();setInterval(checkProgramFiles,30000).unref();}
  mark('bridges');
  if(!currentChat())newChat();
  const speechVault=new MemoryVault({dir:path.join(app.getPath('userData'),'speech-installation'),encrypt:async value=>{if(!await safeStorage.isAsyncEncryptionAvailable())throw new Error('Secure speech installation storage is unavailable.');return safeStorage.encryptStringAsync(value);},decrypt:async bytes=>(await safeStorage.decryptStringAsync(bytes)).result});
  mark('chat');
  const speechIdentity=require('node:crypto').createHash('sha256').update('talby-local-speech-installation-v1').digest('hex');
  localSpeech=new LocalSpeech({load:()=>speechVault.load(speechIdentity),save:data=>speechVault.save(speechIdentity,data),python:voiceConfig().python,extractor:path.join(app.isPackaged?path.join(process.resourcesPath,'audio'):path.join(ROOT,'audio'),'install_speech.py')});localSpeech.on('update',broadcast);
  // Select the verified speech configuration before creating the first worker.
  // Avoid loading CPU speech only to tear it down when GPU assets finish checking.
  const speechPreparation=localSpeech.initialize({verifyContents:false});
  // RC47 blocker 3: turning voice on installs the standard model through the pinned, hash-checked installer.
  const audioDir=app.isPackaged?path.join(process.resourcesPath,'audio'):path.join(ROOT,'audio');
  const speechModel=options=>new StandardSpeech({python:voiceConfig().python,script:path.join(audioDir,'install_model.py'),...options,
    onProgress:({percent,received,total})=>{if(!db.settings.voiceEnabled||standardSpeech.improving)return;mic.state='starting';mic.message=`Downloading the speech model: ${Math.round(received/1e6)} of ${Math.round(total/1e6)} MB (${percent}%). You can keep using Talby by typing.`;mic.progress=percent;broadcast();},
    onRetry:({delayMs,percent})=>{if(!db.settings.voiceEnabled||standardSpeech.improving)return;mic.state='starting';mic.message=`The connection dropped at ${percent}%. Talby will continue the speech model download in ${Math.round(delayMs/1000)} seconds.`;broadcast();}});
  standardSpeech=new SpeechModels({language:speechLanguage,standard:speechModel({manifest:path.join(audioDir,'speech-standard-manifest.json'),destination:standardModelDir()}),
    english:speechModel({model:'english',manifest:path.join(audioDir,'speech-english-manifest.json'),destination:path.join(app.getPath('userData'),'models-english')})});
  naturalModel=new StandardSpeech({python:voiceConfig().python,script:path.join(audioDir,'install_voice.py'),manifest:path.join(audioDir,'voice-natural-manifest.json'),destination:path.join(app.getPath('userData'),'voice-natural'),describe:voiceFailureMessage});
  naturalVoice=new NaturalVoice({python:voiceConfig().python,script:path.join(audioDir,'natural_voice.py'),model:naturalModel.destination,ready:()=>naturalModel.ready(),
    play:packet=>speechEngine.call(`window.talbySpeech?window.talbySpeech.play(${JSON.stringify(packet)}):{started:false}`),silence:()=>speechEngine.call('window.talbySpeech?.silence()').catch(()=>{})});
  // The small model that understands other wordings (23 MB) arrives quietly; until then the exact rules work as before.
  meaningModel=new StandardSpeech({python:voiceConfig().python,script:path.join(audioDir,'install_model.py'),model:'meaning',manifest:path.join(audioDir,'meaning-manifest.json'),destination:(smokeMode&&process.env.TALBY_SMOKE_MEANING)||path.join(app.getPath('userData'),'meaning')});
  meaning=new (require('./core/meaning.cjs').MeaningMatcher)({python:voiceConfig().python,script:path.join(audioDir,'meaning.py'),model:path.join(meaningModel.destination,'model_quantized.onnx'),tokenizer:path.join(audioDir,'meaning','tokenizer.json')});
  const prepareMeaning=()=>{if(closing||smokeMode)return;meaningModel.ensure().then(()=>{if(!closing)return meaning.warm();}).catch(()=>{});};
  setTimeout(prepareMeaning,8000).unref?.();setInterval(prepareMeaning,60*60*1000).unref?.();
  // A PC set up before the English model existed gets it quietly and switches between two requests. A failed try costs nothing.
  const improveSpeech=()=>{if(closing||smokeMode||!db.settings.voiceEnabled)return;standardSpeech.improve().then(better=>{if(better&&!closing&&db.settings.voiceEnabled){speechRestartPending=true;maybeRestartSpeech();}}).catch(()=>{});};
  setTimeout(improveSpeech,60000).unref?.();setInterval(improveSpeech,60*60*1000).unref?.();
  // While nobody is at the PC, measure once which number of processor threads understands speech fastest here (CAT-A396).
  speechTuning=new (require('./core/speech-tuning.cjs').SpeechTuning)({file:path.join(app.getPath('userData'),'speech-tuning.json'),python:voiceConfig().python,script:path.join(audioDir,'tune.py'),model:()=>standardSpeech.destination,cpus:require('node:os').cpus()});
  const quietPC=()=>!closing&&!screenLocked&&!suspended&&db.settings.voiceEnabled&&!db.settings.enhancedSpeech&&voice?.ready&&voicePhase==='wake'&&!commandPending&&!runtime.controller&&!dictation.active&&!meeting.active&&powerMonitor.isOnBatteryPower?.()!==true&&powerMonitor.getSystemIdleTime()>=90;
  if(!smokeMode)setInterval(()=>{
    if(speechTuning.child){if(!quietPC())speechTuning.stop();return;}
    if(quietPC()&&standardSpeech.ready()&&speechTuning.due())speechTuning.run().then(threads=>{if(threads&&threads!==4&&!closing){speechRestartPending=true;maybeRestartSpeech();}}).catch(()=>{});
  },5000).unref?.();
  const prepareSpeech=async()=>{if((!smokeMode||process.env.TALBY_SMOKE_VOICE_SUITE==='1')&&!standardSpeech.ready()){mic.state='starting';mic.message='Downloading the speech model (about '+Math.round(standardSpeech.downloadBytes/1e6)+' MB)…';broadcast();await standardSpeech.ensure();}if(db.settings.enhancedSpeech)await speechPreparation;};
  voice=new VoiceService({getConfig:voiceConfig,prepareConfig:prepareSpeech,preparationTimeoutMs:45*60*1000});voice.on('update',audioEvent);voice.setHints(dictionaryHints());
  mark('speech');
  const localDir=smokeMode&&process.env.TALBY_SMOKE_AI_DIR?path.resolve(process.env.TALBY_SMOKE_AI_DIR):app.isPackaged?path.join(app.getPath('userData'),'on-device-ai'):path.join(ROOT,'.local-ai');const packagedEngine=path.join(process.resourcesPath,'local-ai-runtime');
  const usageRecorder=smokeMode?null:lazyUsageRecorder(()=>openUsageRecorder(path.join(app.getPath('userData'),'ai-usage.sqlite'),{
    source:'talby_runtime',environment:app.isPackaged?(app.getVersion().includes('-')?'staging':'production'):'development',
    warn:code=>console.warn(JSON.stringify({event:code,location:'desktop'}))
  }));aiLedger=usageRecorder;
  if(usageRecorder)setTimeout(()=>usageRecorder.warm(),8000).unref?.();
  mark('usage');
  localAI=new LocalAI({dir:localDir,runtimeDir:app.isPackaged&&fs.existsSync(packagedEngine)?packagedEngine:undefined,manifest:localManifest,python:voiceConfig().python,extractor:path.join(app.isPackaged?path.join(process.resourcesPath,'audio'):path.join(ROOT,'audio'),'install_ai.py'),usageRecorder});localAI.on('update',broadcast);setTimeout(()=>{if(!closing&&!smokeMode)localAI.ensureGpu();},30000).unref?.();
  // First-command speed: run the router once so its first real decision is not the slow one, quietly check app
  // signatures ahead of time, and bring on-device AI up if it was used in the last week and memory is plentiful.
  if(!smokeMode){
    setTimeout(()=>{try{for(const text of ['set a timer for 5 minutes','what is 15% of 240','open notepad','what is a turtle','βάλε χρονόμετρο για 10 λεπτά']){const intent=interpretRequest(text,{readClipboard:()=>''});if(intent.type==='ai')answerRoute(intent.text,gateway.snapshot(),{mode:db.settings.routeMode,localReady:true,localWarm:true});}}catch{}},400).unref?.();
    setTimeout(()=>{if(!closing)windowsApps?.warm(AbortSignal.timeout(60000)).catch(()=>{});},20000).unref?.();
    setTimeout(()=>{if(!closing&&recentLocalUse())warmLocal();},20000).unref?.();
  }
  // A fresh profile (development copies run with their own) reuses the model the installed Talby already verified.
  if(app.isPackaged&&!smokeMode&&!localAI.installed()){const installedProfile=path.join(app.getPath('appData'),'talby-desktop','on-device-ai');
    if(path.resolve(installedProfile).toLowerCase()!==path.resolve(localDir).toLowerCase())setTimeout(()=>localAI.importFrom(installedProfile).catch(()=>{}),3000).unref();}
  mark('services');
  // Restore the encrypted account before the first cloud refresh and UI snapshot.
  await ownAccounts().load();
  freeCloud=new FreeCloud({
    accounts:ownAccounts(),
    loadUsage:async()=>{const file=path.join(app.getPath('userData'),'free-ai-usage.json');return fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):null;},
    saveUsage:async value=>{const file=path.join(app.getPath('userData'),'free-ai-usage.json');fs.writeFileSync(file+'.tmp',JSON.stringify(value),{mode:0o600});fs.renameSync(file+'.tmp',file);}
  });freeCloud.on('update',broadcast);syncCloudTimer();try{const o=resumeOffer(db.settings.lastSession);if(o)eventWatcher.offer('resume:'+String(Math.floor(Date.now()/86400000)),o.text,o.say,o.why);}catch{}try{if(!smokeMode&&!db.settings.tolbyIntroSeen){db.settings.tolbyIntroSeen=true;persistField('settings',db.settings);eventWatcher.offer('intro','New: Tolby can brief you, tell you what you missed, and stay quiet when you focus.','What can Tolby do?','Shown once, the first time. Say “What can Tolby do?” any time.');}}catch{}syncEventTimer();freeCloud.initialize().then(()=>freeCloud.refresh()).catch(()=>{});
  ollama=new OllamaAI({usageRecorder,model:db.settings.ollamaModel});ollama.on('update',broadcast);ollama.autoSelect=db.settings.localEngine==='auto';if(db.settings.localEngine!=='built-in')ollama.refresh().catch(()=>{});
  // Voice and direct actions must not pay the memory/startup cost of an unused
  // language model. ask() starts it on demand and releases it after idle time.
  session.defaultSession.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false));session.defaultSession.setPermissionCheckHandler(()=>false);
  const workArea=screen.getPrimaryDisplay().workArea;
  nativeTheme.themeSource=themeSource(db.settings.appearance);
  mark('beforeWindow');
  main=new BrowserWindow({title:'Talby',...dashboardSize(workArea),show:false,backgroundColor:nativeTheme.shouldUseDarkColors?'#0e1312':'#f5f2ec',autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
  // Hidden functional-QA windows must keep DOM-frame checks running. Normal
  // dashboards retain Electron's default background resource policy.
  if(smokeMode)main.webContents.setBackgroundThrottling(false);
  mark('window');main.once('ready-to-show',()=>mark('painted'));
  pill=new BrowserWindow({...pillBounds(screen.getPrimaryDisplay()),title:'Talby · Listening',transparent:true,frame:false,resizable:false,alwaysOnTop:true,skipTaskbar:true,show:false,hasShadow:false,backgroundColor:'#00000000',webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
  pill.setIgnoreMouseEvents(true,{forward:true});
  secureWindow(main);secureWindow(pill);
  island=require('./core/island.cjs').createIsland({BrowserWindow,screen,secure:secureWindow,preload:path.join(__dirname,'preload.cjs'),url:'talby://app/island.html'});
  for(const [win,events] of [[pill,['show','hide']],[main,['focus','blur']]])for(const name of events)win.on(name,()=>broadcast());
  main.webContents.on('did-fail-load',(_e,code,description)=>console.error('Talby load:',code,description));main.webContents.on('console-message',event=>{if(event.level==='error')console.error('Renderer:',event.message);});
  main.on('close',event=>{if(!closing){event.preventDefault();main.hide();}});
  // Tell the page how the window is shown, so a maximized Talby uses the whole screen (window.css).
  const windowState=()=>{if(!main||main.isDestroyed())return;main.webContents.send('talby:window-state',main.isFullScreen()?'fullscreen':main.isMaximized()?'maximized':'normal');};
  for(const name of ['maximize','unmaximize','enter-full-screen','leave-full-screen','restore'])main.on(name,windowState);
  main.webContents.on('did-finish-load',windowState);
  screen.on('display-metrics-changed',positionPill);screen.on('display-removed',positionPill);
  const toggleActivation=()=>{if(inputTest){void showMain();return;}if(!db.settings.voiceEnabled){try{activate();}catch{void showMain();}return;}if(voicePhase==='capturing')voice.send({type:'stop'});else if(voicePhase==='starting')dismiss();else activate();};
  for(const binding of (smokeMode?['CommandOrControl+Alt+Shift+F12']:['CommandOrControl+Shift+Space','CommandOrControl+Alt+Space'])){if(globalShortcut.register(binding,toggleActivation)){shortcutBinding=binding;shortcutReady=true;break;}}
  if(!smokeMode)for(const binding of ['CommandOrControl+Shift+D','CommandOrControl+Alt+D']){if(globalShortcut.register(binding,()=>{toggleDictation().catch(()=>{});})){dictationBinding=binding;break;}}
  // Write mode. Not Ctrl+Shift+W: browsers close the window with it.
  if(!smokeMode)for(const binding of ['CommandOrControl+Shift+E','CommandOrControl+Alt+Shift+W']){if(globalShortcut.register(binding,()=>{toggleDictation('write').catch(()=>{});})){writeBinding=binding;break;}}
  const icon=nativeImage.createFromPath(path.join(UI,'assets','tray.png'));trayIconBase=icon;tray=new Tray(icon);if(!smokeMode)setInterval(predictedWarm,5*60000).unref?.();setInterval(()=>updateTray(moments(),shortcutBinding?shortcutBinding.replace('CommandOrControl','Ctrl').split('+').join(' + '):''),60000).unref?.();tray.setToolTip(shortcutBinding?`Talby · ${shortcutBinding.replace('CommandOrControl','Ctrl').split('+').join(' + ')} to talk`:'Talby');
  const quitFromMenu=async()=>{
    try{
      if(closing||!main||main.isDestroyed())return;
      const draft=await main.webContents.executeJavaScript("Boolean(document.getElementById('command')?.value.trim())");
      if(draft)throw new Error('Send or clear your draft before quitting Talby.');
      requestQuit();
    }catch(error){
      if(closing||!main||main.isDestroyed())return;
      await showMain();
      if(!closing&&!main.isDestroyed())await dialog.showMessageBox(main,{type:'info',title:'Quit Talby',message:error.message,buttons:['OK']});
    }
  };
  const quitItem={label:'Quit Talby',click:quitFromMenu};
  main.setMenu(Menu.buildFromTemplate([{label:'&File',submenu:[{...quitItem,accelerator:'Control+Q'}]}]));
  tray.setContextMenu(Menu.buildFromTemplate([{label:'Open Talby',click:showMain},{label:`Activate · ${snapshot().shortcut}`,click:()=>activate()},{label:'Turn microphone off',click:()=>audioStop(true)},{type:'separator'},quitItem]));tray.on('double-click',showMain);
  // The description of every action is 330 KB and never changes while Talby runs: a window gets it once, not with every live word.
  handle('snapshot',()=>{bridgeReady=true;return {...snapshot(),actions:describeActions()};});
  handle('workflows',async (action,event)=>{
    if(event.sender!==main.webContents)throw new Error('Open workflow history in the Talby dashboard.');
    const scope=memoryScope(),conversation=db.active;
    if(!workflowHistory||!scope)throw new Error('Secure workflow storage is unavailable for this profile.');
    if(action==='pause'){
      if(!pausableWorkflow||pausableWorkflow.id!==activeTaskId)throw new Error('There is no workflow that can pause at a safe checkpoint.');
      pausableWorkflow.requested=true;
      broadcast();
      return {pausedAfterStep:true};
    }
    if(action==='forget'){
      if(commandPending||runtime.controller)throw new Error('Finish or pause the current workflow before clearing its history.');
      await workflowHistory.forget(scope,conversation);
    }else if(action!=='history')throw new Error('Unknown workflow history action.');
    const items=await workflowHistory.view(scope,conversation);
    if(scope!==memoryScope()||conversation!==db.active)throw new Error('The conversation changed. Reopen workflow history.');
    return {items,canPause:!!pausableWorkflow,pausing:pausableWorkflow?.requested===true};
  });
  handle('command',(value,event)=>{
    if(typeof value==='string')return command(value);
    if(event.sender!==main.webContents||!value||!validUtteranceId(value.reviewId))throw new Error('Open the current voice review in Talby.');
    return command(value.text,{reviewId:value.reviewId});
  });
  handle('island',(inside,event)=>{if(island?.owns(event.sender))island.pointer(inside===true);return {};});
  handle('activate',()=>activate());handle('dismiss',dismiss);handle('cancel',cancelInteraction);handle('show',showMain);
  handle('open-link',async value=>{await shell.openExternal(externalLink(value));return {opened:true};});
  handle('review-approval',async kind=>{
    await showMain();
    if(kind==='voice'){if(voicePreview)await main.webContents.executeJavaScript('showVoiceReview()');return;}
    if(extensionPolicy?.peek(memoryScope()).pending)await main.webContents.executeJavaScript('window.TalbyExtensions.review()');
    else if(browserBridge?.snapshot().approval)await main.webContents.executeJavaScript('window.TalbyBrowser.review()');
    else if(voicePreview)await main.webContents.executeJavaScript('showVoiceReview()');
  });
  handle('extensions',async value=>{
    if(!value||!extensionPolicy)throw new Error('Choose an extension action.');
    const scope=memoryScope();
    if(value.action==='view'){const policy=await extensionPolicy.view(scope);return {extensions:snapshot().extensions,actions:describeActions(),extensionPolicy:policy};}
    if(value.action==='policy'){const result=await extensionPolicy.policy(scope,{tool:value.tool,policy:value.policy});extensionPolicyWarning='';broadcast();return result;}
    if(value.action==='approve')return extensionPolicy.approve({id:value.id,allowed:value.allowed,remember:value.remember});
    throw new Error('Unsupported extension action.');
  });
  handle('connect-windows',async()=>{await showMain();await main.webContents.executeJavaScript('window.TalbyAccess.open()');});
  handle('clarification-resume',()=>{if(commandPending||runtime.controller)throw new Error('Finish the current task first.');const paused=interactionView(currentChat(),memoryScope()).paused;if(!paused)return;currentChat().pendingClarification=paused;currentChat().pausedClarification=null;save();followUpMessageId=null;const repeated=addMessage('assistant',paused.question,'clarification',{taskId:paused.taskId});paused.messageId=repeated.id;save();runtime.set('waiting',paused.question);showPill();broadcast();});
  handle('pill-view',(value,event)=>{if(event.sender!==pill.webContents)throw new Error('Only the pill can request its layout.');pillLayout=pillView(value);positionPill();return {...pillLayout,bounds:pill.getBounds()};});
  handle('response-visible',async(value,event)=>{
    if(event.sender===pill.webContents&&value?.messageId&&value.messageId===currentChat()?.messages.at(-1)?.id)voiceTrace.shown();
    if(ackSpeech)await ackSpeech;
    if(event.sender===pill.webContents)openFollowup(value);
  });
  openFollowup=value=>{
    if(pillDismissed||!pill.isVisible()||!value||value.conversationId!==db.active||value.messageId!==currentChat()?.messages.at(-1)?.id||followUpMessageId===value.messageId||!['success','waiting','idle'].includes(runtime.state)||commandPending||runtime.controller||voicePreview||voiceInbox.size||voicePhase!=='wake')return;
    const message=currentChat().messages.at(-1);if(message.role!=='assistant'||!['response','clarification'].includes(message.contentType))return;
    const pending=interactionView(currentChat(),memoryScope()).pending;if(!pending)schedulePillRest(value.messageId);if(!db.settings.followUpEnabled||!voice?.ready||!db.settings.voiceEnabled)return;
    const permit=followupSession.claim(voiceContext(),value.messageId);if(!permit||permit.remainingMs<3000)return;
    followUpMessageId=value.messageId;voiceSessionToken=permit.token;voiceCaptureAutomatic=true;voicePhase='starting';if(!voice.send({type:'followup',seconds:Math.min(pending?db.settings.clarificationSeconds:db.settings.followUpSeconds,permit.remainingMs/1000)})){voiceCaptureAutomatic=false;voicePhase='wake';voiceNotice='The microphone is unavailable. Your conversation is preserved.';}broadcast();
  };
  handle('voice-stop',()=>{if(voicePhase!=='capturing')throw new Error('There is no active recording to finish.');if(!voice.send({type:'stop'}))throw new Error('The microphone disconnected. Please try again.');});
  handle('voice-devices',()=>voice.devices());
  handle('voice-input-test',async(value,event)=>{
    if(event.sender!==main.webContents)throw new Error('Test your microphone in Talby Settings.');
    if(value?.action==='cancel'){voice.cancelInputTest();return;}
    if(value?.action!=='start'||typeof value.device!=='string'||!/^\d{0,4}$/.test(value.device))throw new Error('Choose an available microphone.');
    if(inputTest||screenLocked||suspended||closing)throw new Error('The microphone test is not available right now.');
    if(commandPending||runtime.controller||voicePhase!=='wake'||voicePreview||voiceInbox.size)throw new Error('Finish the current voice request before testing the microphone.');
    const restart=db.settings.voiceEnabled;
    followupSession.clear();voiceSessionToken=null;voiceCaptureAutomatic=false;voiceEpoch++;
    voice.disable();
    inputTest={};
    try{return await voice.testInput(value.device);}
    finally{
      inputTest=null;
      if(restart&&db.settings.voiceEnabled&&!screenLocked&&!suspended&&!closing)voice.enable();
      broadcast();
    }
  });
  handle('profile',async(value,event)=>{
    if(event.sender!==main.webContents)throw new Error('Change Talby\'s data folder from the main window.');
    if(!app.isPackaged||smokeMode)throw new Error('This copy of Talby keeps its data with the program.');
    const appData=app.getPath('appData'),current=app.getPath('userData'),version=app.getVersion(),action=value?.action;
    const describe=found=>({path:found.path,lastUsed:found.lastUsed,chats:found.chats,current:path.resolve(found.path).toLowerCase()===path.resolve(current).toLowerCase()});
    if(action==='view'){profileOfferShown=true;const here=profileLocation.inspect(current);return {...profileView(),offer:false,here:here.ok?describe(here):null,candidates:profileLocation.candidates({appData,current}).map(describe)};}
    if(action==='pick'){const {filePaths,canceled}=await dialog.showOpenDialog(main,{title:'Choose your Talby data folder',properties:['openDirectory','dontAddToRecent'],message:'Choose the folder that has talby.json in it.'});if(canceled||!filePaths?.[0])return {picked:null};const found=profileLocation.inspect(filePaths[0]);if(!found.ok)throw new Error(found.reason);return {picked:describe(found)};}
    if(action==='keep'){profileLocation.markOfferAnswered(appData,version);profileOfferShown=true;broadcast();return {kept:true};}
    // Relaunching the portable exe's unpacked copy would run from a folder its launcher deletes on exit.
    const busy=()=>{if(installKind()!=='installed')throw new Error('Switching data folders works in the installed Talby.');if(runtime.controller||commandPending||inputTest)throw new Error('Finish or cancel the current request before switching Talby\'s data.');};
    if(action==='use'){busy();const chosen=profileLocation.choose({appData,target:value.path,version});closing=true;setImmediate(()=>{app.relaunch();app.quit();});return {switching:true,backup:path.basename(chosen.backup)};}
    if(action==='standard'){busy();profileLocation.useStandard({appData,version});closing=true;setImmediate(()=>{app.relaunch();app.quit();});return {switching:true};}
    throw new Error('Choose what to do with Talby\'s data folder.');
  });
  if(profilePointer.exists&&!profilePointer.ok&&Notification.isSupported())setTimeout(()=>{try{new Notification({title:'Talby opened its standard data folder',body:'Your chosen data folder isn\'t available right now. Nothing was changed there. Reconnect the drive, then restart Talby.'}).show();}catch{}},4000).unref?.();
  // Chromium's network stack (net.fetch) follows the Windows proxy and certificate settings, so updates
  // also arrive on office and school networks that block direct connections.
  updater=new Updater({config:releaseConfig(),currentVersion:app.getVersion(),dir:path.join(app.getPath('userData'),'updates'),installed:!smokeMode&&installKind()==='installed',fetchImpl:(url,options)=>net.fetch(url,{...options,cache:'no-store'})});
  updater.on('change',()=>broadcast());updater.schedule();
  handle('updates',async(action,event)=>{
    if(event.sender!==main.webContents)throw new Error('Open updates in Talby\'s About window.');
    if(action==='view')return updater.status();
    if(action==='check')return updater.check({download:updater.auto});
    if(action==='download'){if(updater.state!=='available')throw new Error('There is no update waiting to download.');await updater.download();return updater.status();}
    if(action==='auto-on'||action==='auto-off')return updater.setAuto(action==='auto-on');
    if(action==='install-now'){
      if(runtime.controller||commandPending||inputTest)throw new Error('Finish or cancel the current request before updating Talby.');
      await updater.install({restart:true});closing=true;setImmediate(()=>app.quit());return updater.status();
    }
    throw new Error('Choose an update action.');
  });
  handle('feedback',async(value,event)=>{
    if(event.sender!==main.webContents)throw new Error('Send feedback from Talby\'s main window.');
    const kind=value?.kind,report=feedbackReport(value),config=releaseConfig().feedback||{};
    const channels={email:!!feedback.mailtoLink(config.email,report),form:!!feedback.formLink(config.formUrl)};
    if(kind==='preview')return {text:report.text,channels};
    if(kind==='copy'){await clip.writeText(report.text);return {copied:true};}
    if(kind==='save'){const {filePath,canceled}=await dialog.showSaveDialog(main,{title:'Save Talby feedback',defaultPath:'Talby feedback.txt',filters:[{name:'Text',extensions:['txt']}]});if(canceled||!filePath)return {saved:false};await fs.promises.writeFile(filePath,report.text,'utf8');return {saved:true};}
    if(kind==='email'){await clip.writeText(report.text);const link=feedback.mailtoLink(config.email,report,{detailsCopied:true});if(!link)throw new Error('No feedback email address is set up yet. Copy or save the report instead.');await shell.openExternal(link);return {opened:true,copied:true};}
    if(kind==='form'){const link=feedback.formLink(config.formUrl);if(!link)throw new Error('No feedback form is set up yet. Copy or save the report instead.');await clip.writeText(report.text);await shell.openExternal(link);return {opened:true,copied:true};}
    throw new Error('Choose what to do with the feedback.');
  });
  // Check Talby: reads local state only (no network request), changes nothing, returns plain-words results.
  const SELF_FIX={'mic-privacy':'ms-settings:privacy-microphone','sound-settings':'ms-settings:sound','storage-settings':'ms-settings:storagesense','network-settings':'ms-settings:network-status'};
  runSelfCheck=function(){
    const dir=app.getPath('userData');let profileWritable=true,freeBytes;
    try{const probe=path.join(dir,`.write-check-${process.pid}`);fs.writeFileSync(probe,'ok');fs.unlinkSync(probe);}catch{profileWritable=false;}
    try{const st=fs.statfsSync(dir);freeBytes=st.bavail*st.bsize;}catch{}
    let micPermission=null;try{micPermission=require('electron').systemPreferences.getMediaAccessStatus('microphone');}catch{}
    const fc=freeCloud?.snapshot()||{},od=localAI?.snapshot()||{},ol=ollama?.snapshot()||{};
    return selfCheck.evaluate({profileWritable,freeBytes,aiInstalled:localAI?.installed()===true,aiState:od.state,ollamaReady:ol.state==='ready'&&Boolean(ol.model),freeCloudConnected:fc.connected===true,signedIn:gateway?.snapshot()?.signedIn===true,
      online:net.isOnline(),voiceEnabled:db.settings.voiceEnabled!==false&&Boolean(voice),micPermission,
      shortcut:shortcutBinding?shortcutBinding.replace('CommandOrControl','Ctrl').split('+').join(' + '):(smokeMode?null:false),updates:updater?.status()||null});
  };
  handle('self-check',async(value,event)=>{
    if(event.sender!==main.webContents)throw new Error('Run the check from Talby\'s About window.');
    if(!value||value.action==='run')return runSelfCheck();
    if(value.action==='fix'&&SELF_FIX[value.fix]){await shell.openExternal(SELF_FIX[value.fix]);return {opened:true};}
    if(value.action==='fix'&&value.fix==='restart'){if(runtime.controller||commandPending)throw new Error('Finish or cancel the current request first.');app.relaunch();closing=true;setImmediate(()=>app.quit());return {restarting:true};}
    throw new Error('Choose a check action.');
  });
  handle('voice-diagnostics',async(action,event)=>{if(event.sender!==main.webContents)throw new Error('Open diagnostics in Talby Settings.');if(action==='copy'){await clip.writeText(JSON.stringify(diagnosticBundle(),null,2));return {copied:true};}if(action==='view')return diagnosticBundle();throw new Error('Choose a diagnostics action.');});
  handle('speech',async(value,event)=>{
    if(!value||!localSpeech)throw new Error('Choose a speech installation action.');
    if(value.action==='view')return {...localSpeech.snapshot(),standard:standardSpeech?.status()??null};
    if(event.sender!==main.webContents)throw new Error('Manage enhanced speech in Talby Settings.');
    if(value.action==='pause')return localSpeech.pause();
    if(value.action==='enable'){
      if(typeof value.enabled!=='boolean')throw new Error('Choose a speech mode.');
      if(value.enabled&&!localSpeech.snapshot().installed)throw new Error('Install and verify enhanced speech first.');
      if(value.enabled===db.settings.enhancedSpeech)return localSpeech.snapshot();
      db.settings.enhancedSpeech=value.enabled;save();speechRestartPending=true;maybeRestartSpeech();broadcast();
      return localSpeech.snapshot();
    }
    if(value.action==='install'){
      if(localSpeech.installing)return localSpeech.snapshot();
      if(commandPending||runtime.controller||['starting','capturing','transcribing'].includes(voicePhase))throw new Error('Finish the current request before choosing a speech installation folder.');
      await showMain();const picked=smokeSelection('speech-folder')||await dialog.showOpenDialog(main,{title:'Choose enhanced speech location · 5 GB free required',buttonLabel:'Install enhanced speech here',properties:['openDirectory','dontAddToRecent']});if(picked.canceled)return {cancelled:true};
      const result=await localSpeech.setup(path.join(picked.filePaths[0],'Talby Speech'));if(result.installed){db.settings.enhancedSpeech=true;save();speechRestartPending=true;maybeRestartSpeech();broadcast();}return result;
    }
    throw new Error('Unsupported speech installation action.');
  });

  handle('voice-review',value=>{
    if(value?.action!=='discard')throw new Error('Choose a speech review action.');
    requireVoiceReview(value.id);
    voicePreview=null;voiceNotice='';
    if(voicePhase==='review')voicePhase='wake';
    if(!commandPending&&!runtime.controller)voice?.send({type:'resume'});
    maybeRestartSpeech();
    broadcast();
  });
  handle('voice-queue',value=>{
    if(!value||!['remove','clear'].includes(value.action))throw new Error('Choose a queued voice action.');
    let removed;if(value.action==='clear')removed=voiceInbox.clear();
    else removed=voiceInbox.view(voiceContext()).some(r=>r.id===value.id)&&voiceInbox.remove(value.id);
    if(removed)voiceNotice='Queued voice request'+(Number(removed)>1?'s':'')+' cancelled. The current task is unchanged.';
    broadcast();return {removed,queue:voiceInbox.view(voiceContext())};
  });
  handle('window',(action,event)=>{
    if(action==='minimize')main.minimize();
    else if(action==='close')main.hide();
    else if(action==='quit'){
      if(event.sender!==main.webContents)throw new Error('Quit Talby from the dashboard or system tray.');
      requestQuit();
    }
  });
  handle('pointer',(inside,event)=>{if(event.sender!==pill.webContents||typeof inside!=='boolean')throw new Error('Invalid overlay pointer request.');pill.setIgnoreMouseEvents(!inside,{forward:true});});
  handle('audio',enabled=>{if(typeof enabled!=='boolean')throw new Error('Invalid microphone state.');enabled?audioStart():audioStop(true);return snapshot();});
  handle('account',async action=>{if(['signin','signout'].includes(action)&&(runtime.controller||commandPending))throw new Error('Finish or cancel the current task before changing accounts.');if(['signin','signout'].includes(action))resetVoiceRequests();if(action==='install-local'){const started=await localAI.setup();localAI.ensureGpu();return started;}if(action==='pause-local')return localAI.pauseSetup();if(action==='signin'){const account=await gateway.signIn();await syncPersonalMemory();await showMain().catch(()=>{});return account;}if(action==='signout')return gateway.signOut();if(action==='refresh')return gateway.sync();if(action==='checkout')return gateway.checkout();if(action==='checkout-year')return gateway.checkout('year');if(action==='manage')return gateway.portal();if(action==='export'){const data=await gateway.exportAccount();const {filePath,canceled}=await dialog.showSaveDialog({title:'Save my Talby account data',defaultPath:'talby-account-export.json',filters:[{name:'JSON',extensions:['json']}]});if(canceled||!filePath)return {saved:false};await fs.promises.writeFile(filePath,JSON.stringify(data,null,2),'utf8');return {saved:true};}if(action==='delete'){if(runtime.controller||commandPending)throw new Error('Finish or cancel the current task before deleting your account.');const {response}=await dialog.showMessageBox(main&&!main.isDestroyed()?main:undefined,{type:'warning',buttons:['Cancel','Delete my account'],defaultId:0,cancelId:0,title:'Delete Talby account',message:'Permanently delete your Talby account?',detail:'Your sign-in, usage records and cloud allowance are removed from Talby’s service. Cancel Premium first if you have it. Conversations and memory on this computer stay until you remove them in Settings or uninstall Talby.'});if(response!==1)return {deleted:false};resetVoiceRequests();return gateway.deleteAccount('DELETE MY TALBY ACCOUNT');}throw new Error('Unsupported account action.');});
  handle('browser',async value=>{
    if(!value||typeof value.action!=='string'||!browserBridge)throw new Error('Choose a browser action.');
    if(value.action==='status')return browserBridge.snapshot();
    if(value.action==='workspace'){
      if(typeof value.enabled!=='boolean')throw new Error('Choose whether to enable Chrome access.');
      return value.enabled?browserBridge.enableWorkspace():browserBridge.disable();
    }
    if(value.action==='stop-workspace'){
      browserBridge.stopWorkspace(false);browserBridge.update();return browserBridge.snapshot();
    }
    if(value.action==='setup')return browserBridge.setup();
    if(value.action==='disable')return browserBridge.disable();
    if(value.action==='select')return browserBridge.select(value.id);
    if(value.action==='approve'){browserBridge.approve(value.id,value.allowed);return {submitted:true};}
    if(value.action==='copy-path'||value.action==='show-folder'){if(!browserBridge.extensionDir)throw new Error('Enable the local Chrome bridge first.');if(value.action==='copy-path'){await clip.writeText(browserBridge.extensionDir);return {copied:true};}const error=await shell.openPath(browserBridge.extensionDir);if(error)throw new Error('The extension folder could not be opened.');return {opened:true};}
    if(value.action==='open-extensions'){
      const executable=await findChrome();
      await new Promise((resolve,reject)=>{const child=spawn(executable,['chrome://extensions/'],{shell:false,detached:true,stdio:'ignore',windowsHide:false});child.once('error',()=>reject(new Error('Chrome could not be opened.')));child.once('spawn',()=>{child.unref();resolve();});});return {opened:true};
    }
    throw new Error('Unsupported browser action.');
  });
  handle('desktop',async value=>{
    if(!value||typeof value.action!=='string'||!desktopBridge)throw new Error('Choose a window access action.');
    if(value.action==='enable')return desktopBridge.enable();
    if(value.action==='disable'){hideNumbers();return desktopBridge.disable();}
    if(value.action==='candidates')return desktopBridge.candidates();
    if(value.action==='refresh')return desktopBridge.refresh();if(value.action==='focus-request'){if(commandPending||runtime.controller)throw new Error('Finish or cancel the current task first.');const index=desktopBridge.consumeFocusRequest(value.id);return command('Focus window '+index);}
    if(value.action==='allow')return desktopBridge.allow(value.id,value.mode);
    if(value.action==='revoke'){hideNumbers();return desktopBridge.revoke(value.id);}
    throw new Error('Unsupported window access action.');
  });
  handle('access',async value=>{
    if(!value||typeof value.action!=='string')throw new Error('Choose an access action.');
    if(value.action==='microphone-settings'){if(process.platform!=='win32')throw new Error('Open microphone privacy settings in your operating system.');await shell.openExternal('ms-settings:privacy-microphone');return {opened:true};}
    const scope=memoryScope();if(!scope||!folderAccess)throw new Error('Wait for a verified profile before changing folder access.');let result;
    if(value.action==='view')result=await folderAccess.view(scope);
    else if(value.action==='browse'){await extensionPolicy.assertManual('talby.folder-list',{scope});result=await folderAccess.list(scope,value.id,value.relative||'');}
    else if(value.action==='connect'){
      if(!['read','create','organize'].includes(value.mode))throw new Error('Choose a folder access level.');
      if(!smokeMode)main.show();const picked=smokeSelection('folder')||await dialog.showOpenDialog(main,{title:value.mode==='organize'?'Allow Talby to read, create, rename and move files':value.mode==='create'?'Allow Talby to read and create new files':'Allow Talby to read a folder',buttonLabel:value.mode==='organize'?'Allow organize access':value.mode==='create'?'Allow read & create':'Allow read access',properties:['openDirectory','dontAddToRecent']});
      if(picked.canceled)return {cancelled:true};if(scope!==memoryScope())throw new Error('The profile changed. Choose the folder again.');
      result=await folderAccess.connect(scope,{root:picked.filePaths[0],name:value.name,mode:value.mode});
    }
    else if(value.action==='mode')result=await folderAccess.change(scope,value);
    else if(value.action==='revoke'){result=await folderAccess.revoke(scope,value.id);if(selectedFile?.folderId===value.id)selectedFile=null;}
    else throw new Error('Unsupported access action.');
    if(scope!==memoryScope())throw new Error('The profile changed. Reopen Access & extensions.');accessWarning='';broadcast();return result;
  });
  handle('plan',async value=>{
    if(!value||typeof value.id!=='string'||!['run','cancel'].includes(value.action))throw new Error('Choose Run or Cancel for the plan.');
    const context={scope:memoryScope(),conversationId:db.active};
    if(value.action==='cancel'){agentPlans.cancel(value.id);broadcast();return snapshot();}
    if(commandPending||runtime.controller)throw new Error('Finish or cancel the current task first.');
    const text=agentPlans.text(value.id,context),steps=agentPlans.take(value.id,context);broadcast();
    return command(text,{agentPlan:{id:value.id,steps}});
  });
  // Wake phrase listening is optional (beta); the shortcut and microphone button always work.
  handle('dictation',async value=>{
    if(value===undefined||value===null||value.action==='view')return dictationView();
    if(!value||typeof value.action!=='string')throw new Error('Choose a dictation action.');
    if(value.action==='copy-last'){if(!dictation.last)throw new Error('There is no dictation to copy yet.');await clip.writeText(dictation.last.text);return {copied:true};}
    if(value.action==='forget-style'){forgetWritingStyle();return dictationView();}
    if(value.action==='insert-draft'){await insertDraft();return dictationView();}
    if(value.action==='discard-draft'){dictation.draft=null;broadcast();return dictationView();}
    if(value.action==='copy-original'){if(!dictation.original)throw new Error('There is no original text to copy.');await clip.writeText(dictation.original.text);return {copied:true};}
    if(value.action==='enabled'){if(typeof value.enabled!=='boolean')throw new Error('Choose dictation on or off.');const previous=db.settings;db.settings={...previous,dictationEnabled:value.enabled};try{save();}catch(error){db.settings=previous;throw error;}if(!value.enabled)dictation.cancel();broadcast();return dictationView();}
    if(value.action==='context'){if(typeof value.enabled!=='boolean')throw new Error('Choose on or off.');persistField('settings',{...db.settings,dictationContext:value.enabled});broadcast();return dictationView();}
    if(value.action==='dictionary'){const words=normalizeDictionary(value.words);if(!Array.isArray(value.words)||words.length!==Math.min(value.words.length,200))throw new Error('Each word can be up to 60 characters, without line breaks or angle brackets.');const previous=db.settings;db.settings={...previous,dictationDictionary:words};try{save();}catch(error){db.settings=previous;throw error;}voice?.setHints(dictionaryHints());broadcast();return dictationView();}
    throw new Error('Choose a dictation action.');
  });
  handle('wake-word',async enabled=>{
    if(enabled===undefined||enabled===null)return db.settings.wakeWordEnabled;
    if(typeof enabled!=='boolean')throw new Error('Choose wake word on or off.');
    if(inputTest)throw new Error('Finish the microphone test before saving changes.');
    if(db.settings.wakeWordEnabled===enabled)return snapshot();
    const previous=db.settings;db.settings={...previous,wakeWordEnabled:enabled};
    try{save();}catch(error){db.settings=previous;throw error;}
    speechRestartPending=true;maybeRestartSpeech();broadcast();return snapshot();
  });
  handle('route-mode',async value=>{
    if(value===undefined||value===null)return db.settings.routeMode;
    const wanted=typeof value==='string'?{mode:value}:value;
    if(!wanted||typeof wanted.mode!=='string'||normalizeMode(wanted.mode)!==wanted.mode)throw new Error('Choose Automatic, Quality priority, Fast, Cost efficient, Local only or Manual.');
    const manualRoute=wanted.route===undefined?db.settings.manualRoute:normalizeManualRoute(wanted.route);
    if(wanted.route!==undefined&&wanted.route!==null&&!manualRoute)throw new Error('Choose a model from the list.');
    if(db.settings.routeMode===wanted.mode&&db.settings.manualRoute===manualRoute)return snapshot();
    const previous=db.settings;db.settings={...previous,routeMode:wanted.mode,manualRoute};
    try{save();}catch(error){db.settings=previous;throw error;}
    broadcast();return snapshot();
  });
  // On-device engine: the built-in model, or an Ollama model running on this PC.
  handle('local-engine',async value=>{
    if(!value||typeof value!=='object')throw new Error('Choose an on-device engine.');
    if(value.refresh===true){await ollama.refresh();broadcast();return snapshot();}
    if(!['auto','built-in','ollama'].includes(value.engine))throw new Error('Choose Automatic, the built-in engine or Ollama.');
    const model=value.engine==='ollama'?(value.model===undefined?db.settings.ollamaModel:value.model):db.settings.ollamaModel;
    if(value.engine==='ollama'&&(typeof model!=='string'||!ollama.models.some(m=>m.name===model)))throw new Error('Choose an Ollama model that is installed on this PC.');
    const previous=db.settings;db.settings={...previous,localEngine:value.engine,ollamaModel:model??null};
    try{save();}catch(error){db.settings=previous;throw error;}
    ollama.autoSelect=db.settings.localEngine==='auto';ollama.setModel(db.settings.ollamaModel);if(ollama.autoSelect&&!ollama.entry())ollama.refresh().catch(()=>{});broadcast();return snapshot();
  });
  handle('warm',async()=>({warming:warmLocal()}));handle('ready',text=>({warming:warmFor(text).length>0}));handle('foresee',text=>foreseeLine(text));
  handle('latency',async()=>latencyLog.summary());
  handle('voice-latency',async()=>voiceTrace.summary());
  // Connect free AI: the person's own Groq account, key kept encrypted on this PC.
  handle('own-ai',async value=>{
    const id=String(value?.id||''),p=require('./core/own-accounts.cjs').PROVIDERS[id];if(!p)throw new Error('Unknown service.');
    if(value.op==='page'){watchForKey(id);await shell.openExternal(p.page);}
    else if(value.op==='connect'){clearInterval(pickup);await ownAccounts().connect(id,value.key);}
    else if(value.op==='remove')await ownAccounts().remove(id);
    return snapshot();
  });
  // Scan to set up (personalization): a code for the phone, the same key check as Settings, and one timed first answer.
  let handoff=null;
  handle('cloud-setup',async value=>{
    const op=String(value?.op||'');
    handoff||=require('./core/phone-handoff.cjs').createHandoff({accept:async key=>{await ownAccounts().connect('groq',key);broadcast();}});
    const answer=state=>{const out={...state,connected:ownAccounts().usable()};
      if(state.url){const qr=require('qrcode-generator')(0,'M');qr.addData(state.url);qr.make();const n=qr.getModuleCount();out.qr={size:n,path:Array.from({length:n},(_,y)=>Array.from({length:n},(_,x)=>qr.isDark(y,x)?`M${x} ${y}h1v1h-1z`:'').join('')).join('')};}
      return out;};
    if(op==='start')return answer(smokeMode?{phase:'no-network'}:await handoff.start());
    if(op==='status')return answer(handoff.status());
    if(op==='stop')return answer(handoff.stop());
    if(op==='proof'){if(normalizeMode(db.settings.routeMode)==='local')throw new Error('Local only is on.');const started=Date.now(),got=normalizeMode(db.settings.routeMode)!=='local'&&await freeCloud.ask('In one short warm sentence, say hello from the cloud and name one thing you can help me with on my PC.',[]);return {text:got.answer.slice(0,240),seconds:Math.round((Date.now()-started)/100)/10};}
    throw new Error('Unsupported setup step.');
  });
  handle('free-ai',async action=>{
    if(action==='refresh'){await freeCloud.refresh();return snapshot();}
    throw new Error('Unsupported free AI action.');
  });
  // Usage for this session and this calendar month, from the local ledger.
  handle('intelligence-usage',async()=>{
    const month=new Date();month.setDate(1);month.setHours(0,0,0,0);
    return {available:Boolean(aiLedger),tally:localTally.summary(db.tally),session:aiLedger?.summary({since:0,sessionId:usageSessionId})??null,month:aiLedger?.summary({since:month.getTime()})??null,
      allowance:gateway?.snapshot().usage??null,
      groq:freeCloud?.snapshot()??null,
      metis:privateActive()?'private':db.settings.cloudActions===false?'off':
        ['local','manual'].includes(normalizeMode(db.settings.routeMode))?'local':
        db.settings.cloudActions===true?'enabled':'consent'};
  });
  // Forget something Talby noticed ("You often say … around 9 AM", a usual request), or bring all of it back.
  handle('notice',async value=>{
    const list=Array.isArray(db.settings.forgottenNotices)?db.settings.forgottenNotices:[];
    let next=list;
    if(value?.restoreAll===true)next=[];
    else if(typeof value?.forget==='string'&&/^(?:say|routine):[^\n]{1,80}$|^short$/.test(value.forget))next=[...new Set([...list,value.forget])].slice(-100);
    else throw new Error('Choose something Talby noticed.');
    persistField('settings',{...db.settings,forgottenNotices:next});momentsCache=null;broadcast();return snapshot();
  });
  handle('settings',async value=>{
    if(value && Object.hasOwn(value,'island')){if(typeof value.island!=='boolean')throw new Error('Choose on or off.');persistField('settings',{...db.settings,island:value.island});broadcast();return snapshot();}
    if(value && Object.hasOwn(value,'shareMoves')){setSharing(value.shareMoves===true);broadcast();return snapshot();}
    if(value && Object.hasOwn(value,'presentation')){
      const previous=db.settings;
      const next={...previous,...normalizePresentation(value.presentation,previous,true)};
      if(JSON.stringify(next)===JSON.stringify(previous))return snapshot();
      db.settings=next;
      try{save();}catch(error){db.settings=previous;throw error;}
      nativeTheme.themeSource=themeSource(next.appearance);
      broadcast();return snapshot();
    }
    if(inputTest)throw new Error('Finish the microphone test before saving changes.');
    if(!value||!['auto','el','en'].includes(value.language)||!['low','balanced','high'].includes(value.wakeSensitivity))throw new Error('Choose supported voice settings.');
    const device=value.microphone??db.settings.microphone??'';
    if(typeof device!=='string'||!/^\d{0,4}$/.test(device))throw new Error('Choose an available microphone.');
    if(device&&device!==db.settings.microphone&&(await voice.devices()).every(d=>String(d.index)!==device))throw new Error('That microphone is no longer connected. Choose another input.');
    if(value.interfaceLanguage!==undefined&&value.interfaceLanguage!=='en')throw new Error('Choose a supported interface language.');
    if(value.speechLanguages!==undefined&&(!Array.isArray(value.speechLanguages)||!value.speechLanguages.length||value.speechLanguages.length>8||value.speechLanguages.some(v=>typeof v!=='string'||!['el','en','de','fr','es','it','pt','ar'].includes(v))))throw new Error('Choose supported preferred speech languages.');
    if(value.followUpEnabled!==undefined&&typeof value.followUpEnabled!=='boolean')throw new Error('Choose follow-up listening on or off.');
    if(value.reduceMotion!==undefined&&typeof value.reduceMotion!=='boolean')throw new Error('Choose a motion preference.');
    const previous=db.settings;
    const next={...previous,language:'en',wakeSensitivity:value.wakeSensitivity,microphone:device,reduceMotion:value.reduceMotion??previous.reduceMotion,...(value.interfaceLanguage?{interfaceLanguage:value.interfaceLanguage}:{}),speechLanguages:['en'],...(value.followUpEnabled!==undefined?{followUpEnabled:value.followUpEnabled}:{})};
    if(JSON.stringify(next)===JSON.stringify(previous))return snapshot();
    db.settings=next;save();
    if(previous.followUpEnabled&&!next.followUpEnabled){
      followupSession.clear();voiceInbox.discardAutomatic();
      if(voiceCaptureAutomatic){voiceEpoch++;voiceCaptureAutomatic=false;voiceSessionToken=null;voice?.send({type:'cancel'});voicePhase=voicePreview?'review':'wake';}
    }
    if(['language','wakeSensitivity','microphone'].some(key=>next[key]!==previous[key])||next.speechLanguages.join()!==previous.speechLanguages.join()){
      speechRestartPending=true;maybeRestartSpeech();
    }
    broadcast();return snapshot();
  });
  handle('memory',async value=>{const scope=memoryScope();if(!scope||!personalMemory)throw new Error('Personal memory is waiting for a verified profile.');if(!value||typeof value.action!=='string')throw new Error('Choose a memory action.');
    if(value.action==='view')return personalMemory.snapshot(scope);
    if(value.action==='transfer-prompt')return require('./core/memory-transfer.cjs').exportPrompt;
    if(value.action==='transfer-review')return personalMemory.reviewTransfer(scope,value);
    if(value.action==='transfer-save')await personalMemory.saveTransfer(scope,value);
    else if(value.action==='onboarding')await personalMemory.saveOnboarding(scope,value);
    else if(value.action==='learning')await personalMemory.setEnabled(scope,value.enabled);
    else if(value.action==='preference')await personalMemory.setPreference(scope,value.key,value.value);
    else if(value.action==='undo')await personalMemory.undoPreference(scope);
    else if(value.action==='save-shortcut')await personalMemory.saveShortcut(scope,value);
    else if(value.action==='remove-fact')await personalMemory.removeFact(scope,value.id);
    else if(value.action==='save-fact')await personalMemory.saveFact(scope,value);
    else if(value.action==='remove-shortcut')await personalMemory.removeShortcut(scope,value.id);
    else if(value.action==='rollback-shortcut')await personalMemory.rollbackShortcut(scope,value.id);
    else if(value.action==='reject')await personalMemory.reject(scope,value.id);
    else if(value.action==='accept')await personalMemory.accept(scope,value.id,value.name);
    else if(value.action==='feedback')await personalMemory.feedback(scope,value.id,value);
    else if(value.action==='reset')await personalMemory.reset(scope);
    else throw new Error('Unsupported personal memory action.');memoryWarning='';broadcast();return personalMemory.snapshot(scope);
  });
  function resetChatView(){
    resetVoiceRequests();
    runtime.activity='idle';runtime.visual=null;runtime.set('idle','Ready when you are');
    broadcast();
    return snapshot();
  }
  handle('new-chat',()=>{if(runtime.controller||commandPending)throw new Error('Finish or cancel your task first.');newChat();return resetChatView();});
  handle('select-chat',id=>{
    if(runtime.controller||commandPending)throw new Error('Finish or cancel your task first.');
    if(id===db.active)return snapshot();
    if(!db.chats.some(c=>c.id===id))throw new Error('Conversation not found.');
    db.active=id;save();
    return resetChatView();
  });
  handle('timer-control',value=>{saveTimers(controlTimer(db.timers.map(timer=>({...timer})),value));broadcast();return snapshot();});
  handle('timer-cancel',id=>{db.timers=db.timers.filter(t=>t.id!==id);save();broadcast();});
  handle('taskbar-pin',()=>require('./core/taskbar-pin.cjs').taskbarPin());
  handle('peek',text=>require('./core/peek.cjs').peek(text));
  handle('attach',()=>command('Read a file'));handle('attach-dropped',file=>{if(typeof file!=='string'||!path.isAbsolute(file))throw new Error('Talby couldn’t open that. Drop a file from a folder on this PC.');droppedFile={path:file,at:Date.now()};return command('Read a file');});handle('export',()=>command('Export conversation'));
  // Repeating reminders: checked every 15 seconds while Talby runs; a missed one fires once on return.
  setInterval(()=>{scheduleTick().catch(()=>{});},15000).unref();
  setInterval(()=>{if(!db.reminders.length)return;const {fired,reminders}=dueReminders(db.reminders,new Date());if(!fired.length)return;db.reminders=reminders;try{save();}catch{}for(const r of fired){const message='Reminder: '+r.text;addMessage('assistant',message,'timer');if(!smokeMode&&Notification.isSupported())new Notification({title:'Talby · Reminder',body:r.text,silent:false}).show();}broadcast();},15000).unref();
  setInterval(()=>{let changed=false;for(const timer of db.timers){if(!timer.fired&&!timer.paused&&Date.now()>=timer.due){if(timer.run){if(commandPending||runtime.controller)continue;timer.fired=true;changed=true;runLater(timer);continue;}timer.fired=true;changed=true;if(!timer.reminder||/^(?:Alarm|Focus session)/.test(timer.label||''))hitRulesOn('timer');const message=timer.reminder?'Reminder: '+timer.label+(timer.about?'. Say “Open it” to go back to it.':''):`Your ${require('./core/everyday-commands.cjs').timerName(timer.seconds)} is complete.`;if(timer.about)thisDue={about:timer.about,at:Date.now()};addMessage('assistant',message,'timer');if(!smokeMode&&Notification.isSupported())new Notification({title:'Talby · Timer complete',body:message,silent:false}).show();if(!runtime.controller&&!commandPending&&!voicePreview&&!voiceInbox.size&&voicePhase==='wake'&&!['listening','waiting'].includes(runtime.state)){runtime.set('success',message);showPill();schedulePillDismiss(6000);}}}if(changed){save();broadcast();}},500).unref();
  let servicesStarted=false;
  const pauseLocalServices=()=>{browserBridge.resetContext();desktopBridge?.resetContext().catch(()=>{});voice.disable();};
  const resumeLocalServices=()=>{
    if(!servicesStarted||screenLocked||suspended||closing||smokeMode)return;
    void browserBridge.restoreExtension();
    if(db.settings.voiceEnabled&&!inputTest)voice.enable();
  };
  // Liquid Glass: on battery power the glass drops to a plain surface (html[data-power="saver"]), so the GPU stays quiet.
  const syncPower=()=>{const saver=powerMonitor.isOnBatteryPower?.()===true;for(const win of [main,pill])if(win&&!win.isDestroyed())win.webContents.executeJavaScript(`document.documentElement.dataset.power=${saver?"'saver'":"'normal'"}`,true).catch(()=>{});};
  powerMonitor.on('on-battery',syncPower);powerMonitor.on('on-ac',syncPower);ruleWatch.power=powerMonitor.isOnBatteryPower?.()===true;
  powerMonitor.on('on-battery',()=>hitRules(ruleWatch.cable(rulesOf(),true)));powerMonitor.on('on-ac',()=>hitRules(ruleWatch.cable(rulesOf(),false)));syncRules();for(const win of [main,pill])win?.webContents.on('did-finish-load',syncPower);
  setInterval(deskLook,30000).unref?.();deskLook();
  setInterval(frontLook,smokeMode?1000:3000).unref?.();
  if(require('node:os').uptime()<900)ruleWatch.leave();setInterval(backLook,2000).unref?.();setInterval(()=>{followMeetings();},600000).unref?.();
  powerMonitor.on('lock-screen',()=>{deskTime.away();screenLocked=true;ruleWatch.leave();pauseLocalServices();hitRulesOn('lock');});
  powerMonitor.on('unlock-screen',()=>{screenLocked=false;resumeLocalServices();hitRulesOn('unlock');if(!smokeMode)tolbyArrival();});
  powerMonitor.on('suspend',()=>{deskTime.away();ruleWatch.leave();suspended=true;pauseLocalServices();});
  powerMonitor.on('resume',()=>{suspended=false;resumeLocalServices();setTimeout(followMeetings,15000).unref?.();if(!smokeMode)setTimeout(tolbyArrival,4000);});
  await main.loadURL('talby://app/index.html');
  if(closing)return;
  // The start-up marks (ms since launch) let a slow start in the installer check say where the time went.
  console.log(`Talby dashboard loaded ${JSON.stringify(globalThis.talbyStartup||{})}`);
  // Started by Windows itself: ready, but not in the way (CAT-A400).
  const quietStart=require('./core/start-up.cjs').atLogin(process.argv);
  if(!smokeMode&&!quietStart)main.show();
  await pill.loadURL('talby://app/pill.html');
  if(closing)return;
  servicesStarted=true;
  resumeLocalServices();
  if(quietStart)setTimeout(()=>hitRulesOn('start'),3000).unref?.();
  const pending=interactionView(currentChat(),memoryScope()).pending;
  if(pending){runtime.set('waiting',pending.question);showPill();}
  else if(!smokeMode)showPill();
  if(smokeMode){
    // The owned-window flow can require two genuine Windows clicks, each with
    // its own 60-second bound. Keep those within an explicit total budget,
    // rather than cancelling a later real AI check because the user waited.
    const smokeStarted=performance.now(),smokeLimitMs=process.env.TALBY_SMOKE_AI_SUITE==='1'||process.env.TALBY_SMOKE_VOICE_SUITE==='1'?2100000:540000;
    const report={version:app.getVersion(),sourceDigest:sourceDigest(__dirname),scope:'Actual isolated-profile Windows app. Picker selections, Chrome peer and Windows Forms targets are explicit owned fixtures; real local I/O, DPAPI, native window APIs, UI controls and optionally installed local language inference run. No human speech or arbitrary-app content automation is established.',timing:{limitMs:smokeLimitMs,scope:'Wall time includes up to two separately bounded 60-second physical Windows activation waits; not a product response-time target.'},checks:[],errors:[],voiceResets:smokeVoiceResets,observations:[]};const assert=(name,passed)=>{report.checks.push({name,passed,elapsedMs:Math.round(performance.now()-smokeStarted)});if(!passed)report.errors.push(name);};
    let smokeFinished=false;const smokeDeadline=setTimeout(async()=>{if(smokeFinished)return;smokeFinished=true;closing=true;report.errors.push('Native verification exceeded its 540-second deadline, including physical activation waits.');commandAdmission?.abort();runtime.cancel();browserBridge?.dispose();voice?.dispose();localAI?.dispose();globalShortcut.unregisterAll();await desktopBridge?.dispose().catch(()=>{});report.finalSourceDigest=sourceDigest(__dirname);fs.writeFileSync(path.join(app.getPath('userData'),'smoke-report.json'),JSON.stringify(report,null,2));app.exit(1);},smokeLimitMs);smokeDeadline.unref();
    setTimeout(async()=>{try{
      const rendererReady=await main.webContents.executeJavaScript(`window.talby.snapshot().then(value=>value.native===true)`);assert('Native renderer and isolated IPC bridge loaded',bridgeReady&&rendererReady);
      // Proof reel: spoken requests on a recorded desktop, instead of the full check list (TALBY_SMOKE_PROOF_REEL).
      if(reelMode){await require('./dev/proof-reel.cjs').run({assert,report,app,db,mic,voice,standardSpeech,audioStart,activate,snapshot,liveChip:()=>voiceLive?.chip,currentChat,main,naturalVoice:()=>naturalVoice,phase:()=>voicePhase,busy:()=>commandPending||!!runtime.controller});return;}
      // Activation is an explicit user action and turns voice on by itself (audioStart), so the fresh-profile
      // guarantee is checked without activating: the microphone is off, nothing is capturing, and the UI offers to enable voice.
      assert('A fresh profile starts with the microphone off and nothing capturing until the user turns voice on',db.settings.voiceEnabled===false&&!voice.running&&!voice.enabled&&(await main.webContents.executeJavaScript("window.talby.snapshot()")).mic?.state==='off');
      if(process.env.TALBY_SMOKE_INPUT_ID)assert('Selected microphone survives the real saved-settings migration',db.settings.microphone===process.env.TALBY_SMOKE_INPUT_ID&&JSON.parse(fs.readFileSync(dataPath(),'utf8')).settings.microphone===process.env.TALBY_SMOKE_INPUT_ID);
      assert('Native activation shortcut registered (isolated test binding)',shortcutReady);
      await command('Set a timer for one second');
      assert('Real local timer created',snapshot().timers.some(t=>t.seconds===1));
      // Full desktop tests close applications and change the clipboard. A separate
      // profile alone does not isolate a person's desktop from those actions.
      if(process.platform==='win32'&&(process.env.TALBY_SAFE_SMOKE==='1'||process.env.GITHUB_ACTIONS!=='true'||process.env.RUNNER_ENVIRONMENT!=='github-hosted')){
        report.scope='Local non-destructive checks only: renderer, microphone defaults, shortcut, timer and routing.';
        const {interpretRequest}=require('./core/request-routing.cjs');
        const zoom=interpretRequest('zoom in on this page twice');
        assert('Counted page zoom',zoom.type==='keys'&&zoom.combo==='ctrl+plus'&&zoom.repeat===2);
        assert('New note routed locally',interpretRequest('new note sample').type==='note');
        const notes=require('./core/quick-notes.cjs'),file=path.join(app.getPath('userData'),notes.FILE_NAME);
        const note=interpretRequest('new note local smoke sample');
        await notes.runQuickNote(note.text,{file});
        assert('Note persisted and read back in isolated profile',(await notes.readNotes(file)).notes.at(-1)?.text==='local smoke sample');
        await command('Cancel my timer');
        assert('No remaining timer',snapshot().timers.length===0);
        if(process.env.TALBY_SAFE_SMOKE!=='1')report.errors.push('Full desktop tests require an isolated Windows runner. Set TALBY_SAFE_SMOKE=1 for local checks only.');
        return;
      }
      {const histRoot=fs.mkdtempSync(path.join(app.getPath('temp'),'talby-history-'));try{
        const profile=path.join(histRoot,'Microsoft','Edge','User Data','Default');fs.mkdirSync(profile,{recursive:true});
        const {DatabaseSync}=require('node:sqlite'),fixture=new DatabaseSync(path.join(profile,'History'));
        fixture.exec('CREATE TABLE urls(id INTEGER PRIMARY KEY,url TEXT,title TEXT,visit_count INTEGER NOT NULL DEFAULT 0,last_visit_time INTEGER NOT NULL,hidden INTEGER NOT NULL DEFAULT 0)');
        fixture.prepare('INSERT INTO urls(url,title,visit_count,last_visit_time) VALUES (?,?,?,?)').run('https://example.com/solar','Solar panels explained',2,(BigInt(Math.floor(Date.now()/1000)-3600)+11644473600n)*1000000n);fixture.close();
        const found=await readHistory({from:Date.now()-86400000,to:Date.now()+1,localAppData:histRoot,tmp:histRoot});
        assert('Browser history is read locally from a private copy in the real app',found.browsers===1&&found.pages.length===1&&found.pages[0].title==='Solar panels explained'&&Math.abs(found.pages[0].at-(Date.now()-3600000))<5000);
      }finally{const parts=['Microsoft','Edge','User Data','Default'];try{fs.rmSync(path.join(histRoot,...parts,'History'),{force:true});for(let i=parts.length;i>0;i--)fs.rmdirSync(path.join(histRoot,...parts.slice(0,i)));fs.rmdirSync(histRoot);}catch{}}}
      assert('A real local action does not load the unused language model',localAI.child===null&&localAI.state!=='loading');
      await new Promise(resolve=>setTimeout(resolve,1800));
      assert('Real timer expired and completion recorded',snapshot().timers.length===0&&currentChat().messages.some(m=>m.text==='Your 1-second timer is complete.'));
      if(!workflowHistory)throw new Error('Windows secure workflow storage did not initialize.');
      const saveStep=workflowHistory.finishStep.bind(workflowHistory);
      const workflowText='Set a timer for seven minutes and then set a timer for eight minutes';
      workflowHistory.finishStep=async(...args)=>{
        await saveStep(...args);
        // Said in everyday words while the workflow runs (CAT-A006); the Pause button sets the same checkpoint flag.
        // Hands off (CAT-A267): the person moves the mouse while the job runs; the job must pause by itself.
        if(args[3]===0){const here=screen.getCursorScreenPoint();await new Promise(r=>setTimeout(r,450));smokeCursor={x:here.x+900,y:here.y+500};await new Promise(r=>setTimeout(r,900));smokeCursor=null;}
        if(args[3]===0){const spoken=await command("Pause what you’re doing.");if(!/^Pausing after the current step/.test(spoken?.message||''))throw new Error('Spoken pause was not accepted: '+spoken?.message);}
      };
      const takeoversBefore=handsOffEvents.takeover;
      try{await command(workflowText);}finally{workflowHistory.finishStep=saveStep;}
      assert('Moving the mouse while a multi-step job runs pauses it by itself (CAT-A267) · takeovers '+(handsOffEvents.takeover-takeoversBefore),handsOffEvents.takeover>takeoversBefore);
      const pausedWorkflow=await main.webContents.executeJavaScript("window.talby.workflows('history')");
      assert('Real workflow pauses after one verified timer and keeps the second unsent',pausedWorkflow.items[0].completed===1&&pausedWorkflow.items[0].canResume&&snapshot().timers.map(t=>t.seconds).join(',')==='420');
      const secureWorkflowFile=path.join(app.getPath('userData'),'workflows',workflowHistory.key(memoryScope())+'.enc');
      assert('Windows workflow journal encrypts the source command',fs.existsSync(secureWorkflowFile)&&!fs.readFileSync(secureWorkflowFile).includes(Buffer.from(workflowText)));
      const workflowScope=memoryScope();
      await extensionPolicy.policy(workflowScope,{tool:'talby.timer',policy:'ask'});
      const rejectedResume=command('Resume workflow').then(()=>null,error=>error);
      try{
        const approvalDeadline=Date.now()+5000;
        while(!extensionPolicy.peek(workflowScope).pending&&Date.now()<approvalDeadline)await new Promise(resolve=>setTimeout(resolve,20));
        const approval=extensionPolicy.peek(workflowScope).pending;
        if(!approval)throw new Error('The remaining workflow step did not request approval.');
        await main.webContents.executeJavaScript(`window.talby.extensions(${JSON.stringify({action:'approve',id:approval.id,allowed:false})})`).catch(error=>{throw new Error(`${error.message} (review for ${approval.taskId}, active ${activeTaskId}, running ${!!runtime.controller}, state ${runtime.state})`);});
        const rejected=await rejectedResume,checkpoint=await workflowHistory.resume(workflowScope,db.active).catch(()=>null);
        assert('Denying approval preserves the last verified checkpoint and does not dispatch the remaining timer',rejected?.message.includes('denied')&&rejected.message.includes('Workflow history')&&checkpoint?.completed.length===1&&snapshot().timers.map(t=>t.seconds).join(',')==='420');
      }finally{
        extensionPolicy.cancel();
        await rejectedResume;
        await extensionPolicy.policy(workflowScope,{tool:'talby.timer',policy:'existing'});
      }
      // A bare “Continue.” resumes the paused workflow (CAT-A007); with nothing paused it stays a media key.
      await command('Continue.');
      assert('Saved workflow reloads and completes the second timer exactly once',snapshot().timers.map(t=>t.seconds).join(',')==='420,480'&&(await workflowHistory.view(memoryScope(),db.active))[0].status==='completed');
      await command('Cancel all timers');
      const greekSpoken='Θέλω ένα χρονό μέτρο για 23 λεπτά.';await command(greekSpoken);assert('Actual Greek ASR compound spacing reaches the native executor while history preserves original words',snapshot().timers.some(t=>t.seconds===1380)&&snapshot().messages.at(-2).text===greekSpoken);await command('Cancel all timers');
      await command('I want a timer of 23 minutes.');
      assert('Natural timer request uses the actual local executor without AI or sign-in',snapshot().timers.some(t=>t.seconds===1380)&&currentChat().messages.at(-1).kind==='timer');
      await command('Cancel all timers');
      await command('I want you to make me a timer of 35 minutes.');
      assert('Exact screenshot request creates a real 35-minute timer',snapshot().timers.some(t=>t.seconds===2100)&&currentChat().messages.at(-1).kind==='timer');
      await command('I would like you to show my timers');assert('Natural timer-list request reads actual timers',currentChat().messages.at(-1).text.includes('35-minute timer'));
      await command('Could you please cancel all timers');
      await command('Set a timer for 2 seconds and set a timer for 3 seconds');
      assert('Sequential local plan executed',snapshot().timers.length===2);
      // Let both short timers ring now, so their “complete” replies can’t land in the middle of later checks.
      for(let i=0;i<60&&snapshot().timers.length;i++)await new Promise(r=>setTimeout(r,100));
      {await clip.writeText('talby clipboard check');await command('What is currently copied?');const read=currentChat().messages.at(-1).text.includes('talby clipboard check');
        await command('Convert the copied text to uppercase');const upper=await clip.readText();await command('Undo the clipboard change');
        assert('Copied text is read, changed to upper case and put back on the real Windows clipboard (CAT-A081, CAT-A085)',read&&upper==='TALBY CLIPBOARD CHECK'&&await clip.readText()==='talby clipboard check');
        const kept=async text=>{for(let i=0;i<40&&clipHistory.items[0]?.text!==text;i++){await clipHistory.poll();await new Promise(r=>setTimeout(r,50));}};
        await command('Turn on clipboard history');await clip.writeText('See https://example.com/board for the plan');await kept('See https://example.com/board for the plan');await clip.writeText('lunch at 1');await kept('lunch at 1');
        await command('Find the link I copied earlier.');const link=await clip.readText();await command('Copy the previous text I copied.');const previous=await clip.readText();await command('Turn off clipboard history');
        assert('Clipboard history finds the copied link and brings back the previous item on the real clipboard (CAT-A082, CAT-A083)',link==='https://example.com/board'&&previous==='See https://example.com/board for the plan'&&!clipHistory.on);}
      // Copied text kept for later, and real screen captures read back from disk (CAT-A084, A088, A089, A090).
      {const kept=async text=>{for(let i=0;i<40&&clipHistory.items[0]?.text!==text;i++){await clipHistory.poll();await new Promise(r=>setTimeout(r,50));}};
        await clip.writeText('Ask Dana about the venue deposit');await command('Save this copied text to my notes.');
        const noted=/ · Ask Dana about the venue deposit\n$/.test(fs.readFileSync(notesFile(),'utf8'));
        await command('Turn on clipboard history');await clip.writeText('https://example.com/venue');await kept('https://example.com/venue');await command('Keep this link in my saved clipboard items.');
        const pinned=db.snippets.some(x=>x.text==='https://example.com/venue'&&/^Pinned /.test(x.name))&&readProfile(dataPath())?.snippets?.some(x=>x.text==='https://example.com/venue');await command('Turn off clipboard history');
        assert('“Save this copied text to my notes” and “Keep this link in my saved clipboard items” keep the real copied text on disk (CAT-A084, CAT-A088)',noted&&pinned);
        const shot=async request=>{await command(request);const name=/: ([^:]+\.png)\.$/.exec(currentChat().messages.at(-1).text)?.[1];if(!name)return null;const file=path.join(app.getPath('pictures'),'Screenshots',name);const size=nativeImage.createFromPath(file).getSize();fs.rmSync(file,{force:true});return size;};
        {// A bright window over the middle of the screen: in the picture when nothing hides it, never once it was told to hide.
          const area=screen.getPrimaryDisplay(),w=new BrowserWindow({x:area.bounds.x+300,y:area.bounds.y+300,width:200,height:200,frame:false,skipTaskbar:true,focusable:false,alwaysOnTop:true,show:false,backgroundColor:'#ff00ff'});
          try{await w.loadURL('data:text/html,<body style="background:%23ff00ff">');w.showInactive();await new Promise(r=>setTimeout(r,600));
            const pink=async()=>{const size={width:area.bounds.width,height:area.bounds.height},[source]=await desktopCapturer.getSources({types:['screen'],thumbnailSize:size}),b=source.thumbnail.crop({x:395,y:395,width:4,height:4}).toBitmap();return b[0]>200&&b[1]<60&&b[2]>200;};
            const control=await pink();let seen=0;const took=[];
            for(let i=0;i<12;i++){const at=performance.now(),back=await hideWindows([w]);took.push(Math.round(performance.now()-at));if(await pink())seen++;await back();await new Promise(r=>setTimeout(r,120));}
            assert(`Talby leaves the screen before a picture is taken, in two frames instead of 180 ms · shown without hiding ${control} · left behind ${seen} of 12 · ${took.sort((a,b)=>a-b).join(', ')} ms`,control&&seen===0&&took[6]<120);
          }finally{w.destroy();}}
        const whole=await shot('Take a screenshot.'),wholeReply=currentChat().messages.at(-1).text.slice(0,140);let windowReply='';
        const pad=require('node:child_process').spawn('notepad.exe',[],{detached:false,stdio:'ignore'});let window=null;
        try{for(let attempt=0;attempt<4&&!window;attempt++){await new Promise(r=>setTimeout(r,attempt?2500:1500));try{window=await shot('Capture only Notepad.');}catch(error){if(!/isn’t open|minimized/.test(error.message)||attempt===3)throw error;}}windowReply=currentChat().messages.at(-1).text.slice(0,140);}finally{try{pad.kill();}catch{}}
        report.observations.push({feature:'screenshots',whole,window,reply:currentChat().messages.at(-1).text.slice(0,160)});
        assert('“Take a screenshot” and “Capture only Notepad” save real pictures that open at the screen and window sizes (CAT-A089, CAT-A090) · screen '+(whole?whole.width+'×'+whole.height:'none: '+wholeReply)+' · window '+(window?window.width+'×'+window.height:'none: '+windowReply),whole?.width>=640&&whole.height>=480&&window?.width>=100&&window.height>=100&&window.width<=whole.width&&window.height<=whole.height&&(window.width<whole.width||window.height<whole.height));}
        {const pad=require('node:child_process').spawn('notepad.exe',[],{detached:false,stdio:'ignore'});let on='',off='';
          try{await new Promise(r=>setTimeout(r,1500));await command('Keep Notepad on top');on=currentChat().messages.filter(m=>m.role==='assistant').at(-1)?.text||'';await command('Stop keeping Notepad on top');off=currentChat().messages.filter(m=>m.role==='assistant').at(-1)?.text||'';}finally{try{pad.kill();}catch{}}
          assert('“Keep Notepad on top” pins the real Notepad window above others (topmost flag read back) and “Stop keeping Notepad on top” unpins it (CAT-A198) · '+on.slice(0,60)+' | '+off.slice(0,50),/^Pinned Notepad on top/.test(on)&&/^Notepad is no longer kept on top\./.test(off));}
        // Goal S7 (CAT-A251): one sentence, two apps' worth of work, checked on the real desktop.
        {await command('Take a screenshot and save it to my desktop.');const reply=currentChat().messages.at(-1).text,name=/ to Desktop: ([^:]+\.png)\.$/.exec(reply)?.[1];
          const file=name?path.join(app.getPath('desktop'),name):null,size=file&&fs.existsSync(file)?nativeImage.createFromPath(file).getSize():null;if(file)fs.rmSync(file,{force:true});
          assert('“Take a screenshot and save it to my desktop” saves one real picture on the Desktop, with no extra Ctrl+S step (CAT-A251) · '+reply.slice(0,110),size?.width>=640&&size.height>=480);}
        if(systemHost?.available){const words='Talby typed this '+Date.now().toString(36);let reply='',read='',front='';
          try{await command('Open Notepad and type '+words);reply=currentChat().messages.filter(m=>m.role==='assistant').at(-1)?.text||'';await new Promise(r=>setTimeout(r,500));
            const target=(await systemHost.call({action:'foreground'},{timeout:2000}))?.window;front=target?.app||'';
            if(target&&/notepad/i.test(front)){const {keyCodes}=require('./core/key-press.cjs'),all=keyCodes({type:'keys',combo:'ctrl+a',repeat:1});
              await systemHost.call({action:'press-keys',mods:all.mods,key:all.key,repeat:1,target,talbyPid:process.pid},{timeout:6000});read=await copySelection(target);}}
          finally{try{require('node:child_process').execFileSync('taskkill',['/IM','notepad.exe','/F'],{stdio:'ignore'});}catch{}}
          report.observations.push({feature:'open-and-type',reply:reply.slice(0,200),app:front,read:read.slice(0,80)});
          assert('“Open Notepad and type …” opens Notepad and the exact words are in its window, read back with Ctrl+A, Ctrl+C (CAT-A251) · '+(read.trim()===words?'read back':'read “'+read.slice(0,40)+'” from '+(front||'nothing')+' · '+reply.slice(0,80)),read.trim()===words);}
        // Goal S8 (CAT-A252): Notepad's text area is not a named button, so UI Automation finds nothing and Talby reads the window's pixels, finds the words and clicks them.
        if(systemHost?.available&&desktopBridge){let reply='',front='';
          try{await command('Open Notepad and type Archive now button');await new Promise(r=>setTimeout(r,2500));front=(await systemHost.call({action:'foreground'},{timeout:2000}))?.window?.app||'';
            try{await command('Click Archive now');const m=currentChat().messages.filter(x=>x.role==='assistant').at(-1);reply=m?.text||'';}catch(error){reply='ERROR '+error.message+' · saw: “'+(error.seen||'')+'” · app '+(error.frontApp||'?')+' · picture '+(error.pictureSize||'?');}
            try{await require('./dev/sight-smoke.cjs').run({assert,front:()=>desktopBridge.foregroundWindow({}),capture:captureWindowFile});}catch(error){assert('Reading a window quickly (CAT-A324) · '+error.message,false);}
          }finally{try{require('node:child_process').execFileSync('taskkill',['/IM','notepad.exe','/F'],{stdio:'ignore'});}catch{}}
          report.observations.push({feature:'click-by-sight',reply:reply.slice(0,200),app:front});
          assert('“Click Archive now” on words that are only pixels in Notepad: Windows OCR finds them and the click lands (CAT-A252) · '+front+' · '+reply.slice(0,420),/^Clicked “Archive now”/.test(reply));}
        // Double-click by name (CAT-A282): the helper double-clicks the found word; Notepad selects exactly that word, read back with Ctrl+C.
        if(systemHost?.available&&desktopBridge){let reply='',picked='';
          try{await command('Open Notepad and type alpha zebrafish gamma');await new Promise(r=>setTimeout(r,2500));
            try{await command('Double click zebrafish');reply=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';}catch(error){reply='ERROR '+error.message;}
            await new Promise(r=>setTimeout(r,500));
            const target=(await systemHost.call({action:'foreground'},{timeout:2000}))?.window;
            if(target&&/notepad/i.test(target.app||''))picked=await copySelection(target);
            // Said plainly, without Write mode (CAT-A417). A stand-in writes, because this machine has no AI; everything else is real.
            if(picked.trim()==='zebrafish'){let asked='',told='',after='';smokeWriter=(words,request)=>{asked=request+' · '+words.trim();return 'striped fish ';};
              try{await command('Make this longer');told=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';for(let i=0;i<40&&!(asked&&dictation.typed?.text.startsWith('striped'));i++)await new Promise(r=>setTimeout(r,150));await new Promise(r=>setTimeout(r,400));
                await clip.writeText('empty');await command('Select all and copy');await new Promise(r=>setTimeout(r,600));after=await clip.readText();}catch(error){told+=' ERROR '+error.message;}finally{smokeWriter=null;}
              assert('“Make this longer” rewrites the word selected in the real Notepad and types it over itself, with no special mode (CAT-A417) · '+[asked,told,after].map(t=>t.slice(0,110)).join(' / '),asked==='Make this longer · zebrafish'&&/^Working on the word you selected in Notepad\./.test(told)&&/^alpha striped fish gamma$/.test(after.trim()));}}
          finally{try{require('node:child_process').execFileSync('taskkill',['/IM','notepad.exe','/F'],{stdio:'ignore'});}catch{}}
          report.observations.push({feature:'double-click',reply:reply.slice(0,200),picked:picked.slice(0,40)});
          assert('“Double click zebrafish” double-clicks the word in the real Notepad and exactly that word ends up selected, read back with Ctrl+C (CAT-A282) · '+reply.slice(0,120)+' · selected “'+picked.trim()+'”',/^Double-clicked “zebrafish”/.test(reply)&&picked.trim()==='zebrafish');}
        // Editing shortcuts in words (CAT-A268): "Select all and copy" puts the whole Notepad text on the clipboard; "Cut that" removes the selection; "Undo typing" brings it back.
        if(systemHost?.available&&desktopBridge){let copied='',cutLeft='',back='',reply='',yes='',no='';
          try{await command('Open Notepad and type alpha harborseal gamma');await new Promise(r=>setTimeout(r,2500));
            try{await clip.writeText('before');await command('Select all and copy');await new Promise(r=>setTimeout(r,600));copied=await clip.readText();
              await command('Cut that');await new Promise(r=>setTimeout(r,600));
              const w=(await systemHost.call({action:'foreground'},{timeout:2000}))?.window;if(w&&/notepad/i.test(w.app||'')){await clip.writeText('empty');await command('Select all and copy');await new Promise(r=>setTimeout(r,600));cutLeft=await clip.readText();}
              await command('Undo typing');await new Promise(r=>setTimeout(r,600));await clip.writeText('empty');await command('Select all and copy');await new Promise(r=>setTimeout(r,600));back=await clip.readText();
              await command('Is Notepad open');yes=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';await command('Is zebrafishqq open');no=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
              reply='ok';}catch(error){reply='ERROR '+error.message;}}
          finally{try{require('node:child_process').execFileSync('taskkill',['/IM','notepad.exe','/F'],{stdio:'ignore'});}catch{}}
          console.log('EDIT-SHORTCUTS-OBSERVATION copied='+JSON.stringify(copied)+' cutLeft='+JSON.stringify(cutLeft)+' back='+JSON.stringify(back)+' '+reply);
          report.observations.push({feature:'edit-shortcuts',copied:copied.slice(0,40),cutLeft:cutLeft.slice(0,40),back:back.slice(0,40)});
          assert('“Is Notepad open” says yes for the real window and no for an app that isn’t running (CAT-A268) · '+yes.slice(0,50)+' | '+no.slice(0,50),/^Yes, Notepad is open/.test(yes)&&/^No, /.test(no));
          assert('“Select all and copy”, “Cut that” and “Undo typing” work in the real Notepad: the whole text is copied, cut empties it, undo brings it back (CAT-A268) · copied “'+copied.trim()+'” · after cut “'+cutLeft.trim()+'” · after undo “'+back.trim()+'”',/harborseal/.test(copied)&&!/harborseal/.test(cutLeft)&&/harborseal/.test(back));}
        // Right-click by name (CAT-A282): the context menu is read off the whole screen with Windows OCR.
        if(systemHost?.available&&desktopBridge){let reply='',menu='';
          try{await command('Open Notepad and type alpha lanternfish gamma');await new Promise(r=>setTimeout(r,2500));
            try{await command('Right click lanternfish');reply=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';}catch(error){reply='ERROR '+error.message;}
            await new Promise(r=>setTimeout(r,700));
            try{await command('Read the text on my screen');menu=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';}catch(error){menu='ERROR '+error.message;}}
          finally{try{require('node:child_process').execFileSync('taskkill',['/IM','notepad.exe','/F'],{stdio:'ignore'});}catch{}}
          console.log('RIGHT-CLICK-OBSERVATION reply='+reply.slice(0,120).replace(/\n/g,' ')+' || menuSeen='+/select all/i.test(menu)+' || '+menu.slice(0,200).replace(/\n/g,' '));
          report.observations.push({feature:'right-click',reply:reply.slice(0,200),menuSeen:/select all/i.test(menu)});
          assert('“Right click lanternfish” right-clicks the word in the real Notepad and its context menu (Select all) is on screen, read back with Windows OCR (CAT-A282) · '+reply.slice(0,100)+' · menu '+/select all/i.test(menu),/^Right-clicked “lanternfish”/.test(reply)&&/select all/i.test(menu));}
        // Signature feature (CAT-A253): Screen memory reads only words, keeps them in memory, finds them later, and forgets on request.
        if(systemHost?.available&&desktopBridge){let found='',gone='',off='',on='',recap='';
          try{await command('Turn on screen memory');on=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
            await command('Open Notepad and type zebra harbor telescope proof memory');
            for(let i=0;i<14&&!screenMemory.find('telescope').length;i++)await new Promise(r=>setTimeout(r,1000));
            await command('What was I reading about telescope');found=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
            await command('Recap my day');recap=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
            await command('Forget everything in screen memory');await command('What was I reading about telescope');gone=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
            await command('Turn off screen memory');off=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';}
          finally{try{screenMemory.stop();syncScreenMemoryTimer();}catch{}try{require('node:child_process').execFileSync('taskkill',['/IM','notepad.exe','/F'],{stdio:'ignore'});}catch{}}
          report.observations.push({feature:'screen-memory',on:on.slice(0,80),found:found.slice(0,200),off:off.slice(0,80)});
          assert('Screen memory: “What was I reading about telescope” finds the words from the real Notepad window, “Forget everything” erases them, “Recap my day” adds up the time per app, and turning it off leaves nothing (CAT-A253) · '+recap.slice(0,100)+' · '+found.slice(0,160)+' | '+gone.slice(0,60)+' | '+off.slice(0,60),/^Found .*notepad/is.test(found)&&/telescope/i.test(found)&&/^I don’t remember/.test(gone)&&/notepad/i.test(recap)&&/is off/.test(off)&&!screenMemory.on&&screenMemory.entries.length===0);}
        // Workspaces (CAT-A268): the open apps are kept by name only and "Start …" finds the saved action again.
        if(systemHost?.available&&personalMemory&&memoryScope()){let said='',back=null,loose=null;
          try{await command('Open Notepad');await new Promise(r=>setTimeout(r,2000));await command('Save my open apps as zebra workspace mode');said=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';back=await personalMemory.resolve(memoryScope(),'zebra workspace mode');loose=await personalMemory.resolve(memoryScope(),'Start zebra workspace mode');}
          finally{try{require('node:child_process').execFileSync('taskkill',['/IM','notepad.exe','/F'],{stdio:'ignore'});}catch{}}
          assert('“Save my open apps as zebra workspace mode” keeps the open apps by name (Notepad) as a Quicker Action and “Start zebra workspace mode” finds it (CAT-A268) · '+said.slice(0,140),/^Saved “zebra workspace mode”: .*Notepad/.test(said)&&back?.steps?.some(x=>x.type==='app'&&x.target==='notepad')&&loose?.name===back?.name&&!/title|Untitled/.test(JSON.stringify(back?.steps||[])));}
        // Signature feature (CAT-A254): teach by doing. Open an app, say "Save what I just did as …", and the name runs it later.
        if(systemHost?.available&&personalMemory&&memoryScope()){let said='',back=null;
          try{await command('Open Notepad');await command('Save what I just did as zebra focus time');said=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';back=await personalMemory.resolve(memoryScope(),'zebra focus time');}
          finally{try{require('node:child_process').execFileSync('taskkill',['/IM','notepad.exe','/F'],{stdio:'ignore'});}catch{}}
          assert('“Save what I just did as zebra focus time” after opening Notepad saves a real named Quicker Action that resolves by name (CAT-A254) · '+said.slice(0,120),/^Saved as “zebra focus time”/.test(said)&&back?.steps?.some(x=>x.type==='app'));}
        // Tolby identity (CAT-A255, A257, A258): name it, set a rule, read the log, and the settings survive on the real profile.
        {await command('Call Tolby Iggy');const named=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
          await command('Tolby, stop telling me about disk space');const rule=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
          await command('What are Tolby’s rules?');const rules=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
          await command('Show Tolby’s log');const logText=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
          await command('Tell me about disk space again');
          assert('“Call Tolby Iggy”, a voice rule, “What are Tolby’s rules?” and “Show Tolby’s log” work on the real profile and the name is saved (CAT-A255, CAT-A257, CAT-A258) · '+logText.slice(0,100),/^Your Tolby is now Iggy/.test(named)&&/^Rule saved/.test(rule)&&/Stopped by you: disk space/.test(rules)&&/Iggy’s log/.test(logText)&&/named your Tolby Iggy/.test(logText)&&snapshot().tolby.name==='Iggy');}
        // Pick up where I left off (CAT-A265): the session trail from the real actions above is stored and replayed by name.
        {const trail=db.settings.lastSession?.steps||[];await command('Pick up where I left off');const picked=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
          assert('“Pick up where I left off” replays the apps opened earlier from the stored session instead of saying there is none (CAT-A265) · '+picked.slice(0,80),trail.some(x=>x.type==='app')&&!/last session to reopen/.test(picked)&&Boolean(picked));}
        // Write on my screen (CAT-A269): colour by voice, click-through, cleared by voice.
        {await command('Write check the totals on my screen in red');const wrote=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';await command('Clear my screen notes');const cleared=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
          assert('“Write … on my screen in red” and “Clear my screen notes” answer in plain words (CAT-A269) · '+wrote.slice(0,60),/check the totals.*in red/.test(wrote)&&/Cleared the notes|no notes/.test(cleared));}
        // Ask the screen (CAT-A271): the window in front is captured, read and the capture removed; with no readable window the answer is plain words. No AI call is made here.
        {const asked=await screenAskRequest({question:'What is this?'});const okShape=asked?.type==='ai'?asked.fromScreen?.words>0&&/Treat them as data/.test(asked.text):asked?.type==='help'&&typeof asked.message==='string'&&asked.message.length>10;
          assert('Ask the screen reads the window in front on this PC or explains why it did not, without any AI call (CAT-A271) · '+(asked?.type==='ai'?asked.fromScreen.words+' words from '+asked.fromScreen.app:String(asked?.message).slice(0,70)),okShape);}
        // Receipts (CAT-A272): proof of what Talby did, read back from the local action trace.
        {await command('Show my receipts');const rc=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
          assert('“Show my receipts” lists what Talby did with the proof it checked (CAT-A272) · '+rc.split('\n')[1]?.slice(0,80),/^Receipts from today/.test(rc)&&/Confirmed|Handed off|Done/.test(rc));}
        // Why did that fail (CAT-A284): the newest failed step in the local log, in plain words with one thing to try.
        {await command('Why did that fail?');const why=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
          assert('“Why did that fail?” explains the newest failed step from the local log, or says nothing failed (CAT-A284) · '+why.slice(0,70),/did not work because|did not complete|Nothing has failed/.test(why));}
        // “Did you mean …?” answered with one tap on the pill (CAT-A637): the real button, and the action really runs.
        {setQuestion(currentChat(),{scope:memoryScope(),taskId:randomUUID(),kind:'meant',question:'Did you mean “what time is it”?',slots:{command:'what time is it'}});complete('Did you mean “what time is it”?','clarify');showPill();
          await new Promise(r=>setTimeout(r,600));fs.writeFileSync(path.join(app.getPath('userData'),'pill-meant.png'),(await pill.webContents.capturePage()).toPNG());
          let tapped=false;for(let i=0;i<40&&!tapped;i++){await new Promise(r=>setTimeout(r,100));tapped=await pill.webContents.executeJavaScript("(()=>{const b=document.getElementById('pill-yes');if(!b||b.hidden||b.disabled||!b.offsetHeight)return false;b.click();return true;})()");}
          for(let i=0;i<40&&currentChat().pendingClarification;i++)await new Promise(r=>setTimeout(r,100));const said=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
          assert('“Did you mean …?” is answered with one tap on the pill (CAT-A637) · '+said.slice(0,60),tapped&&!currentChat().pendingClarification&&/\d/.test(said));}
        // Your own words (CAT-A639): taught in one sentence, then typed words run the action.
        {await command('From now on, banana please means what time is it');await command('Banana please');const said=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
          await command('Forget how I say things');assert('Your own words are taught in one sentence and then work (CAT-A639) · '+said.slice(0,50),/\d/.test(said));}
        // Add up what I copied (CAT-A633): the real clipboard, totalled here, and "copy that" copies the number alone.
        {const before=await clip.readText();await clip.writeText('Rent 1,200.00\nPower 84.50');await command('Add up what I copied');const added=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
          await command('Copy that');const figure=await clip.readText();await clip.writeText(before);
          assert('“Add up what I copied” totals the clipboard and “copy that” copies the number alone (CAT-A633) · '+added.slice(0,40),/^Total 1,284\.50 from 2 numbers/.test(added)&&figure==='1,284.50');}
        // Other wordings (CAT-A636), with the real model where the runner installed it: a sure one runs, chat does not.
        if(process.env.TALBY_SMOKE_MEANING){await meaning.warm();await command('Which day is it today, then');const day=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
          assert('Other wordings are understood by the model on this PC, and said back (CAT-A636) · '+day.slice(0,60),meaningModel.ready()&&/I took that as “what's the date today”/.test(day));}
        // Clean what I copied (CAT-A634): the real clipboard loses the tracking tags, and undo puts the original back.
        {const before=await clip.readText(),dirty='https://example.com/a?id=7&utm_source=mail&fbclid=abc';await clip.writeText(dirty);await command('Clean the link I copied');const cleaned=await clip.readText();
          await command('Undo the clipboard change');const back=await clip.readText();await clip.writeText(before);
          assert('“Clean the link I copied” strips the tracking tags and undo restores it (CAT-A634) · '+cleaned,cleaned==='https://example.com/a?id=7'&&back===dirty);}
        // What changed (CAT-A635): two real copies, compared word by word on this PC.
        {const before=await clip.readText(),wait=()=>new Promise(r=>setTimeout(r,1800));await command('Turn on clipboard history');await clip.writeText('The fee is 40 euros per month.');await wait();await clip.writeText('The fee is 55 euros per month.');await wait();
          await command('What changed between the two things I copied?');const said=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';await command('Turn off clipboard history');await clip.writeText(before);
          assert('“What changed between the two things I copied?” names the changed figure (CAT-A635) · '+said.split('\n').join(' ').slice(0,80),/^1 change/.test(said)&&said.includes('“40” → “55”'));}
        // Copy it off the screen (CAT-A286): reads the window on this PC and copies only what was asked for, or says it found nothing.
        {const sc=await screenCopyRequest({kind:'email'});
          assert('Copy it off the screen reads the window on this PC and copies a match or says it found none (CAT-A286) · '+String(sc?.message).slice(0,80),sc?.type==='help'&&typeof sc.message==='string'&&/^(?:Copied|I read the window|I could not|Windows could not|Talby is in front|That window looks private|The text could not)/.test(sc.message));}
        // Is it on my screen (CAT-A287): a yes-or-no look at the window in front, counted on the PC.
        {const sh=await screenHasRequest({what:'error'});
          assert('“Is there an error on my screen?” answers Yes or No from the window words on this PC (CAT-A287) · '+String(sh?.message).slice(0,80),sh?.type==='help'&&/^(?:Yes\.|No\.|I could not|Windows could not|Talby is in front|That window looks private|This needs)/.test(sh.message));}
        // Screen math (CAT-A288): exact sums of the numbers in the window, worked out on the PC with the numbers listed.
        {const sm=await screenHasRequest({topic:'screen-math',op:'sum'});
          assert('“Add up the numbers on my screen” is worked out on this PC and lists the numbers it used (CAT-A288) · '+String(sm?.message).slice(0,80),sm?.type==='help'&&/^(?:Total: |I read the window but found no numbers|I could not|Windows could not|Talby is in front|That window looks private|This needs)/.test(sm.message));}
        // Read my screen aloud (CAT-A289): the window's words or just its error lines go to the person's voice; no AI, no network.
        {const rd=await screenHasRequest({topic:'screen-read',what:'error'});
          assert('“Read the error on my screen aloud” speaks the error lines from the window or says there is none (CAT-A289) · '+String(rd?.message).slice(0,80),rd?.type==='help'&&/^(?:Reading |I read the window|I could not|Windows could not|Talby is in front|That window looks private|This needs|No \w+ voice|Windows didn)/.test(rd.message));}
        // Screen X-ray (CAT-A310): everything useful on the window pulled out at once, read on the PC with no AI.
        {const xr=await screenHasRequest({topic:'screen-xray'});
          assert('“X-ray my screen” pulls the emails, links, numbers and errors off the window on this PC, or says it found none (CAT-A310) · '+String(xr?.message).slice(0,80),xr?.type==='help'&&/^(?:Screen X-ray of your |I could not|Windows could not|Talby is in front|That window looks private|This needs)/.test(xr.message));}
        // Did that work (CAT-A285): the newest step from the local log, said straight: confirmed, failed with a reason, or not sure.
        {await command('Did that work?');const dw=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
          assert('“Did that work?” answers from the local log without claiming more than was read back (CAT-A285) · '+dw.slice(0,70),/^(?:Yes\.|No\.|Probably\.|I’m not sure\.|I have nothing|“[^”]+” finished)/.test(dw));}
        // Keyboard shortcuts say what changed (CAT-A273): Ctrl+S in a blank Notepad opens a Save dialog, so the window in front really changes.
        {await command('Open Notepad');await new Promise(r=>setTimeout(r,2500));
          // Tell me when this window says … (CAT-A275): Notepad in front shows its File menu; the watcher must find it by reading that window.
          const foundBefore=watchEvents.found;await command('Tell me when this window says file');const startMsg=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';{const until=Date.now()+20000;while(watchEvents.found===foundBefore&&Date.now()<until){await screenWatch?.tick().catch(()=>{});await new Promise(r=>setTimeout(r,1500));}}
          assert('“Tell me when this window says file” watches the window in front on this PC and speaks up when it reads it (CAT-A275) · '+startMsg.slice(0,60),/^Watching /.test(startMsg)&&watchEvents.found>foundBefore);screenWatch?.stop('stopped',true);
          // Then (CAT-A278): “…, then set a timer” runs a safe follow-up the moment the phrase appears; an unsafe one is refused.
          {const f2=watchEvents.found,ran0=watchEvents.thenRan,t0=snapshot().timers.length;await command('Tell me when this window says file, then set a timer for 7 minutes');const m1=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
            {const until=Date.now()+20000;while(watchEvents.found===f2&&Date.now()<until){await screenWatch?.tick().catch(()=>{});await new Promise(r=>setTimeout(r,1500));}}await new Promise(r=>setTimeout(r,1500));const t1=snapshot().timers.length;
            await command('Tell me when this window says file, then shut down');const m2=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';screenWatch?.stop('stopped',true);await command('Cancel all timers').catch(()=>{});
            assert('“…, then set a timer” runs when the phrase appears, and “…, then shut down” is refused (CAT-A278) · '+m1.slice(0,60),/then run “set a timer for 7 minutes”/.test(m1)&&watchEvents.thenRan===ran0+1&&t1===t0+1&&/won’t run “shut down”/.test(m2));}
          // Pointing phrasings (CAT-A276): “Point at File” goes to the on-screen finder, never to the AI.
          {let said='';try{await command('Point at File');}catch(e){said=String(e?.message||e);}said=said||currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
            assert('“Point at File” routes to the on-screen finder, not the AI (CAT-A276) · '+said.slice(0,80),/Here it is in|Here’s where to look|couldn’t find|Enable Window access|Looking for it/.test(said));await command('Hide numbers').catch(()=>{});
            // Where is … (CAT-A317): the everyday question goes to the same finder.
            {let where='';try{await command('Where is the File menu?');}catch(e){where=String(e?.message||e);}where=where||currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
              assert('“Where is the File menu?” routes to the on-screen finder, not the AI (CAT-A317) · '+where.slice(0,80),/Here it is in|Here’s where to look|couldn’t find/.test(where));await command('Hide numbers').catch(()=>{});}
            // Target lifecycle (CAT-A312): the numbers belong to one window. When it goes away, “click 3” clicks nothing and says why.
            {const say=async text=>{try{await command(text);}catch(e){return String(e?.message||e)+(e?.code?' ['+e.code+']':'');}return currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';};
              await command('Open Notepad');await new Promise(r=>setTimeout(r,2000));
              // The number alone (CAT-A325): "Two." spoken while the numbers are shown clicks number 2; without numbers it stays a word.
              {await say('Show numbers');const count=numberOverlay?.items.length||0,names=(numberOverlay?.items||[]).map(x=>x.name+'/'+x.kind).join(', '),meant=asRequest('Two.'),done=await say(meant),after=asRequest('Two.');await say('Press escape');
                assert('“Two”, said while the numbers are on the screen, clicks number 2 (CAT-A325) · '+count+' numbers · '+meant+' · '+done.slice(0,90)+' · '+names,count>1&&meant==='click 2'&&/^Clicked 2/.test(done)&&!numberOverlay&&after!=='click 2');}
              // Tick (CAT-A326): Notepad's own Find window has a “Match case” box. Ticking it twice must leave it ticked.
              {await say('Press escape');await say('Press escape');await say('Type tick test');await say('Press ctrl+f');await new Promise(r=>setTimeout(r,900));
                // What is in front after each step is noted: tonight something else sometimes took the focus after the tick.
                // A window Talby can't name (no title bar) is asked about directly, so the log says which one took the focus.
                const whoIsThere=()=>{try{return require('node:child_process').execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',"$t=Add-Type -PassThru -Name F -Namespace T -MemberDefinition '[DllImport(\"user32.dll\")]public static extern System.IntPtr GetForegroundWindow();[DllImport(\"user32.dll\",CharSet=CharSet.Unicode)]public static extern int GetClassName(System.IntPtr h,System.Text.StringBuilder s,int n);[DllImport(\"user32.dll\")]public static extern uint GetWindowThreadProcessId(System.IntPtr h,out uint p);[DllImport(\"user32.dll\")]public static extern System.IntPtr GetAncestor(System.IntPtr h,uint f);[DllImport(\"user32.dll\")]public static extern System.IntPtr GetWindowLongPtr(System.IntPtr h,int i);[DllImport(\"user32.dll\",CharSet=CharSet.Unicode)]public static extern int GetWindowText(System.IntPtr h,System.Text.StringBuilder s,int n);';$h=$t::GetForegroundWindow();$c=New-Object Text.StringBuilder 128;[void]$t::GetClassName($h,$c,128);$p=0;[void]$t::GetWindowThreadProcessId($h,[ref]$p);$o=$t::GetAncestor($h,3);$oc=New-Object Text.StringBuilder 128;[void]$t::GetClassName($o,$oc,128);$ot=New-Object Text.StringBuilder 128;[void]$t::GetWindowText($h,$ot,128);\"$($c.ToString()) $((Get-Process -Id $p -ErrorAction SilentlyContinue).ProcessName) words=$ot style=$('{0:X}' -f $t::GetWindowLongPtr($h,-16).ToInt64()) rootowner=$($oc.ToString()) same=$($o -eq $h)\""],{encoding:'utf8',timeout:20000,windowsHide:true}).trim();}catch(e){return 'unread '+String(e.code||e.message).slice(0,40);}};
                const inFront=[],step=async text=>{const said=await say(text),w=await desktopBridge.foregroundWindow({}).catch(e=>({app:'?',title:String(e?.code||e.message)+' '+whoIsThere()}));inFront.push(text+' → '+String(w?.app||'nothing')+' “'+String(w?.title||'').slice(0,80)+'”');return said;};
                const t0=Date.now(),on=await step('Tick match case'),ms=Date.now()-t0,again=await step('Tick match case'),off=await step('Untick match case'),typed=await step('Type budget in the find what box'),none=await step('Tick no such box'),closed=await step('Click cancel');
                assert('“Tick match case” ends ticked however often it is said, and “untick” clears it (CAT-A326), and “type budget in the find what box” types there (CAT-A329) · '+ms+' ms · '+[on,again,off,typed,none,closed].map(x=>x.slice(0,70)).join(' | ')+' · in front: '+inFront.join(' | '),/^Clicked “Cancel”/.test(closed)&&/^Ticked “/.test(on)&&/already ticked/.test(again)&&/Typed 6 characters/.test(typed)&&/^Unticked “/.test(off)&&/changed nothing/.test(none));}
              // Right click here (CAT-A327): the mouse rests on Notepad's page; the menu that opens there is read back.
              {// The Find box has just closed: the window in front can be gone for a moment, so read it again until it is there.
              const w=await (async()=>{for(const end=Date.now()+5000;;){try{return await desktopBridge.foregroundWindow({});}catch(e){if(Date.now()>end)throw e;await new Promise(r=>setTimeout(r,200));}}})(),x=Math.round(w.bounds.x+w.bounds.width/2),y=Math.round(w.bounds.y+w.bounds.height/2);
                require('node:child_process').execFileSync('powershell.exe',['-NoProfile','-Command',`Add-Type -AssemblyName System.Windows.Forms;[System.Windows.Forms.Cursor]::Position=New-Object System.Drawing.Point(${x},${y})`],{windowsHide:true,timeout:20000});
                const t0=Date.now(),done=await say('Right click here'),ms=Date.now()-t0;await new Promise(r=>setTimeout(r,400));
                const menu=require('node:child_process').execFileSync('powershell.exe',['-NoProfile','-Command',`Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,WindowsBase;$c=New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ClassNameProperty,'#32768');$until=(Get-Date).AddSeconds(3);do{$m=[System.Windows.Automation.AutomationElement]::RootElement.FindFirst([System.Windows.Automation.TreeScope]::Children,$c);if(!$m){Start-Sleep -Milliseconds 100}}while(!$m -and (Get-Date) -lt $until);if($m){$r=$m.Current.BoundingRectangle;$r.Inflate(12,12);if($r.Contains((New-Object System.Windows.Point(${x},${y})))){'menu at the mouse '+$r}else{'menu elsewhere '+$r}}else{'no menu'}`],{windowsHide:true,timeout:20000,encoding:'utf8'}).trim();
                await say('Press escape');
                assert('“Right click here” opens the menu under the mouse (CAT-A327) · '+ms+' ms · '+done.slice(0,80)+' · in “'+w.title+'” '+w.className+' '+[w.bounds.x,w.bounds.y,w.bounds.width,w.bounds.height].join(',')+' · found '+menu.slice(0,90),/^Right-clicked where the mouse is/.test(done)&&/^menu at the mouse/.test(menu));}
              const shownText=await say('Show numbers'),had=!!numberOverlay;
              try{require('node:child_process').execFileSync('taskkill',['/IM','notepad.exe','/F'],{stdio:'ignore'});}catch{}
              {const until=Date.now()+8000;while(numberOverlay&&Date.now()<until)await new Promise(r=>setTimeout(r,200));}
              const why=await say('Click 3');
              assert('When the numbered window goes away, “Click 3” clicks nothing and says why (CAT-A312) · '+shownText.slice(0,40)+' · '+why.slice(0,110),had&&!numberOverlay&&/I let go of the numbers because .+ Say “show numbers” to see them again/.test(why));
              // Point at words (CAT-A600): a paragraph on the screen, the mouse on one word of it.
              {const page=path.join(app.getPath('temp'),'talby-point-check.txt');fs.writeFileSync(page,'Heading\r\n\r\nThe umbrella is red. It stands by the door.\r\nNobody uses it in summer.\r\n\r\nAnother part.');
                require('node:child_process').spawn('notepad.exe',[page],{detached:true,stdio:'ignore'}).unref();await new Promise(r=>setTimeout(r,2500));await say('Switch to Notepad');await new Promise(r=>setTimeout(r,600));
                const w=await desktopBridge.foregroundWindow({}),shot=await captureWindowFile(w),{results:[one]=[]}=await require('./core/screen-text.cjs').windowsOcr([shot.file],{words:true});await shot.cleanup();
                const word=(one?.lines||[]).flatMap(l=>l.words).find(x=>/umbrella/i.test(x.text));let line='no word found';
                if(word){const x=Math.round(w.bounds.x+(word.x+word.width/2)*w.bounds.width/one.width),y=Math.round(w.bounds.y+(word.y+word.height/2)*w.bounds.height/one.height);
                  require('node:child_process').execFileSync('powershell.exe',['-NoProfile','-Command',`Add-Type -AssemblyName System.Windows.Forms;[System.Windows.Forms.Cursor]::Position=New-Object System.Drawing.Point(${x},${y})`],{windowsHide:true,timeout:20000});
                  const t0=Date.now();const said1=await say('Copy this word');const ms=Date.now()-t0,one1=await clip.readText();await say('Copy this sentence');const two=await clip.readText();await say('Copy this paragraph');const three=await clip.readText();line=ms+' ms · '+[one1,two,three].join(' | ');if(!/^umbrella$/i.test(one1))line+=' · in '+w.app+' “'+w.title+'” · '+said1.slice(0,120);
                  // Select (CAT-A601): the selection is read back by copying it with the keyboard.
                  const picks=[];for(const ask of ['Select this sentence','Select this paragraph','Select from door to nobody']){await clip.writeText('empty');const t1=Date.now(),said=await say(ask),took=Date.now()-t1;await say('Copy it');await new Promise(r=>setTimeout(r,250));picks.push(took+' ms “'+String(await clip.readText()).replace(/\s+/g,' ').trim()+'” '+said.slice(0,60));}
                  assert('“Select this sentence / paragraph” and “select from … to …” select exactly that text, and “copy it” copies it (CAT-A601) · '+picks.join(' | '),/“The umbrella is red\.”/i.test(picks[0])&&/“The umbrella is red\. It stands by the door\. Nobody uses it in summer\.”/i.test(picks[1])&&/“door\. Nobody”/i.test(picks[2]));
                  // Edit by voice (CAT-A602): each change is read back by copying the whole page.
                  const pageNow=async()=>{await say('Press ctrl+a');await say('Press ctrl+c');await new Promise(r=>setTimeout(r,250));return String(await clip.readText()).replace(/\s+/g,' ').trim();},t2=Date.now(),changed=await say('Change stands to waits'),took2=Date.now()-t2,after1=await pageNow(),gone=await say('Delete the words in summer'),after2=await pageNow(),absent=await say('Change giraffe to zebra');
                  const redo=await say('Change waits to leans'),undone=await say('Undo that'),after3=await pageNow();
                  assert('“Change stands to waits” and “delete the words …” edit exactly those words, and “undo that” puts them back (CAT-A602) · '+took2+' ms · '+[changed,after1,gone,after2,absent,redo,undone,after3].map(x=>x.slice(0,170)).join(' | '),/^Changed “stands” to “waits”/.test(changed)&&/It waits by the door/.test(after1)&&/Nobody uses it\. Another/.test(after2)&&/don’t see “giraffe”/.test(absent)&&/It waits by the door/.test(after3));
                  // Fix this sentence (CAT-A603), with a prepared answer: this machine has no AI. Without one nothing may change.
                  const without=await say('Fix this sentence'),same=await pageNow();smokeRewrite='The umbrella is bright red.';
                  const t4=Date.now(),fixed=await say('Make this sentence more vivid'),took4=Date.now()-t4,after4=await pageNow();smokeRewrite=null;
                  assert('“Make this sentence more vivid” rewrites it where it stands, and without an AI nothing changes (CAT-A603) · '+took4+' ms without the AI’s own time · '+[without,same,fixed,after4].map(x=>x.slice(0,140)).join(' | '),same===after3&&/Nothing was changed/.test(without)&&/^Rewrote the sentence/.test(fixed)&&/Heading The umbrella is bright red\. It waits/.test(after4));
                  // Every one at once, adding beside a word, and capitals (CAT-A604).
                  await say('Press ctrl+end');await say('Type and red shoes, red hats');await new Promise(r=>setTimeout(r,300));
                  const t5=Date.now(),every=await say('Change every red to green'),took5=Date.now()-t5,after5=await pageNow(),beside=await say('Add old before the word door'),comma=await say('Add a comma after shoes'),caps=await say('Make the word heading uppercase'),after6=await pageNow();
                  assert('“Change every red to green” changes each one it can see, “add … before …” and capitals land where they should (CAT-A604) · '+took5+' ms · '+[every,after5,beside,comma,caps,after6].map(x=>x.slice(0,200)).join(' | '),/^Changed “red” to “green” 3 times/.test(every)&&/bright green\..*and green shoes, green hats$/i.test(after5)&&!/\bred\b/i.test(after5)&&/by the old door/.test(after6)&&/already|^Changed/.test(comma)&&/^HEADING /.test(after6));
                  // Tidying the selected lines (CAT-A611), on a page of its own words; "undo that" brings the old ones back.
                  {await pageNow();const kept=await clip.readText();await say('Press ctrl+a');await clip.writeText('pear\r\nApple\r\n\r\nfig 10\r\nfig 9\r\nApple');await say('Press ctrl+v');await new Promise(r=>setTimeout(r,300));await clip.writeText('my own copy');
                    const steps=[],raw=async()=>{const held=await clip.readText();await say('Press ctrl+a');await say('Press ctrl+c');await new Promise(r=>setTimeout(r,250));const t=String(await clip.readText()).replace(/\r\n?/g,'\n').trim().replace(/\n/g,'/');await clip.writeText(held);return t;};
                    await say('Press ctrl+a');for(const ask of ['Remove the empty lines','Remove duplicates','Sort these lines','Number them']){const t8=Date.now(),said=await say(ask);steps.push((Date.now()-t8)+' ms '+said.slice(0,60));if(ask!=='Number them')await say('Press ctrl+a');}
                    const own=await clip.readText(),tidy=await raw();await say('Press ctrl+a');await say('Make this uppercase');await say('Undo that');const back=await raw();
                    assert('“Remove the empty lines”, “remove duplicates”, “sort these lines” and “number them” tidy the selected text in place, keep your clipboard, and “undo that” works (CAT-A611) · '+[...steps,tidy,'clipboard: '+own,back].join(' | '),tidy==='1. Apple/2. fig 9/3. fig 10/4. pear'&&own==='my own copy'&&back===tidy);
                    // The selected text as the thing meant (CAT-A612): an email with it, and a word spelled out.
                    await say('Press ctrl+a');smokeOpened.length=0;const mailed=await say('Email the selection');await say('Press ctrl+home');await say('Go to the end of the line');await say('Select the last word');const spelled=await say('Spell the selected word');
                    assert('“Email the selection” and “spell the selected word” use the text selected in the app (CAT-A612) · '+[mailed,smokeOpened[0]||'nothing',spelled].map(x=>x.slice(0,160)).join(' | '),/^mailto:\?subject=1\.%20Apple/.test(smokeOpened[0]||'')&&/Apple: A P P L E/.test(spelled));
                    await say('Press ctrl+a');await clip.writeText(kept);await say('Press ctrl+v');await new Promise(r=>setTimeout(r,300));}
                  // Moving and selecting by keyboard (CAT-A605), typed over so the page shows where each one landed.
                  await say('Press ctrl+end');const t7=Date.now();await say('Select the last two words');const took7=Date.now()-t7;await say('Type two capes');await say('Go to the start of the line');await say('Type Finally');await say('Go to the end of the line');await say('Type again');const after7=await pageNow();
                  assert('“Select the last two words”, “go to the start of the line” and “go to the end of the line” land where they should (CAT-A605) · '+took7+' ms · '+after7.slice(-90),/Finally ?Another part\..*two capes ?again$/i.test(after7));}
                assert('“Copy this word / sentence / paragraph” takes the words under the mouse (CAT-A600) · '+line,/ms · umbrella \| The umbrella is red\. \| The umbrella is red\. It stands by the door\. Nobody uses it in summer\.$/i.test(line));
                try{require('node:child_process').execFileSync('taskkill',['/IM','notepad.exe','/F'],{stdio:'ignore'});}catch{}fs.rmSync(page,{force:true});}
              // Point at a thing and say what to do with it (CAT-A608, CAT-A609). Nothing leaves this machine: what would be opened is only written down.
              {const page=path.join(app.getPath('temp'),'talby-things-check.txt');fs.writeFileSync(page,'Bakery Lane\r\n\r\nTelephone: +30 210 555 0142\r\n\r\nWrite to orders@example.com please\r\n\r\nMenu www.example.com/menu.\r\n\r\nAddress: 12 Hill Street, Athens');
                require('node:child_process').spawn('notepad.exe',[page],{detached:true,stdio:'ignore'}).unref();await new Promise(r=>setTimeout(r,2500));await say('Switch to Notepad');await new Promise(r=>setTimeout(r,600));
                const w=await desktopBridge.foregroundWindow({}),shot=await captureWindowFile(w),{results:[one]=[]}=await require('./core/screen-text.cjs').windowsOcr([shot.file],{words:true});await shot.cleanup();
                const rows=(one?.lines||[]).map(l=>l.words),got=[];smokeOpened.length=0;
                for(const [find,ask] of [[/^telephone/i,'Call this number'],[/^telephone/i,'Copy this phone number'],[/^write/i,'Email this address'],[/^menu/i,'Open this address'],[/^bakery/i,'Email this line']]){
                  const row=rows.find(x=>find.test(x[0]?.text||'')&&(!/^menu/i.test(x[0].text)||x.length<4)),word=row?.[Math.min(row.length-1,2)];if(!word){got.push('no line for '+ask);continue;}
                  const x=Math.round(w.bounds.x+(word.x+word.width/2)*w.bounds.width/one.width),y=Math.round(w.bounds.y+(word.y+word.height/2)*w.bounds.height/one.height);
                  require('node:child_process').execFileSync('powershell.exe',['-NoProfile','-Command',`Add-Type -AssemblyName System.Windows.Forms;[System.Windows.Forms.Cursor]::Position=New-Object System.Drawing.Point(${x},${y})`],{windowsHide:true,timeout:20000});
                  const own=await desktopBridge.textAt({x,y,handle:w.handle},{talbyPid:process.pid}).catch(error=>error.message),t0=Date.now(),said=await say(ask);got.push((Date.now()-t0)+' ms '+said.slice(0,110)+(own?.text?' [app text at '+own.at+']':' [no app text: '+String(own)+']'));
                }
                const copied=await clip.readText(),offered=await say('What can I do with this?');
                assert('“What can I do with this?” names what the mouse is on and the words to say (CAT-A610) · '+offered.slice(0,160),/^Say “copy this line”/.test(offered));
                assert('“Call this number”, “email this address”, “open this address” and “email this line” open your own app with what the mouse points at (CAT-A609) · '+[...got,copied,...smokeOpened].join(' | '),smokeOpened.join(' ')==='tel:+302105550142 mailto:orders@example.com https://www.example.com/menu mailto:?subject=Bakery%20Lane&body=Bakery%20Lane'&&copied==='+30 210 555 0142'&&got.slice(0,4).every(x=>/app text at \d/.test(x)&&!/picture/.test(x)));
                try{require('node:child_process').execFileSync('taskkill',['/IM','notepad.exe','/F'],{stdio:'ignore'});}catch{}fs.rmSync(page,{force:true});}
              // Scroll until (CAT-A328): a long page in Notepad with the words far below the first screen.
              {const page=path.join(app.getPath('temp'),'talby-scroll-check.txt');fs.writeFileSync(page,Array.from({length:240},(_,i)=>i===130?'Pricing starts here':'Line of plain words number '+(i+1)).join('\r\n'));
                require('node:child_process').spawn('notepad.exe',[page],{detached:true,stdio:'ignore'}).unref();await new Promise(r=>setTimeout(r,2500));await say('Switch to Notepad');await new Promise(r=>setTimeout(r,600));
                seekLooks=[];const t0=Date.now(),found=await say('Scroll until you see pricing starts here'),ms=Date.now()-t0,marked=!!numberOverlay&&numberOverlay.items[0]?.name||'',looks=seekLooks.map((x,i,a)=>(i?Number(x.slice(0,13))-Number(a[i-1].slice(0,13)):0)+'ms'+x.slice(13)).join(' ; ');
                const t1=Date.now(),missing=await say('Scroll until you see purple elephants'),ms2=Date.now()-t1;
                assert('“Scroll until you see …” stops at the words and marks them, or says it reached the end (CAT-A328) · '+ms+' ms · '+found.slice(0,80)+' · marked “'+marked+'” · '+ms2+' ms · '+missing.slice(0,90)+' · asked the app: '+(seekQuick||'found')+' · looks: '+looks,/^Here’s “Pricing starts here”/i.test(found)&&/pricing/i.test(marked)&&/to the end and didn’t see/.test(missing));
                try{require('node:child_process').execFileSync('taskkill',['/IM','notepad.exe','/F'],{stdio:'ignore'});}catch{}fs.rmSync(page,{force:true});}
              await command('Open Notepad');await new Promise(r=>setTimeout(r,2000));}
            // Cloud actions (CAT-A501, CAT-A502) in a window of their own; Notepad is brought back for the checks after it.
            {const file=selectedFile,mode=db.settings.routeMode;selectedFile=null;db.settings.routeMode='auto';
              try{await require('./dev/cloud-actions-smoke.cjs').run({assert,report,db,command,last:()=>currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'',front:()=>desktopBridge.foregroundWindow({}),
                swapFree:fake=>{const real=freeCloud;freeCloud=Object.assign(Object.create(real),{usable:()=>true,snapshot:()=>({...real.snapshot(),state:'ready',connected:true,usable:true,remaining:48,limit:50})},fake);return ()=>{freeCloud=real;};},
                listen:()=>{const said=[],was=db.settings.readAloud,real=speechEngine.speak;db.settings.readAloud=true;speechEngine.speak=async x=>{said.push(x.text);};return {said,stop:()=>{speechEngine.speak=real;db.settings.readAloud=was;}};},pause:text=>askInPause(text),tap:async name=>{const {window,items}=await desktopBridge.listFront({talbyPid:process.pid}),b=items.find(i=>i.name===name).bounds;await desktopBridge.clickPoint({x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2),handle:window.handle},{talbyPid:process.pid});},planned:()=>Boolean(planAhead?.pending),swapLocal:fake=>{const real=localAI;localAI=Object.assign(Object.create(real),{installed:()=>true},fake);return ()=>{localAI=real;};},lookError:()=>cloudLookError,pointing:()=>!!numberOverlay,press:async name=>{const {window,items}=await desktopBridge.listFront({talbyPid:process.pid});await desktopBridge.clickRef(items.find(i=>i.name===name).ref,window.handle);},clearSettings:()=>{delete db.settings.cloudActions;db.settings.cloudWords=false;db.settings.cloudPictures=false;db.settings.learnedMoves=[];db.settings.appMap=[];save();}});}
              catch(error){assert('Cloud actions in a real window (CAT-A501) · '+error.message,false);}
              finally{selectedFile=file;db.settings.routeMode=mode;}
              // Two real browser windows, placed on the two halves (CAT-A552). A throwaway browser profile, so no first-run pages.
              try{const sides=require('./core/side-by-side.cjs'),exe=sides.findBrowser(),profile=path.join(app.getPath('userData'),'side-check'),mine=[];
                const reply=await sides.open({pair:{left:{what:'left'},right:{what:'right'}},urls:['data:text/html,<title>Talby left check</title>','data:text/html,<title>Talby right check</title>'],exe,
                  start:(x,args)=>{require('node:child_process').spawn(x,['--user-data-dir='+profile,'--no-first-run','--no-default-browser-check',...args],{detached:true,stdio:'ignore'}).unref();},
                  openExternal:async()=>{},host:{available:systemHost?.available,call:async(packet,options)=>{const r=await systemHost.call(packet,options);if(packet.action==='window')mine.push(packet.target);return r;}},talbyPid:process.pid,wait:ms=>new Promise(r=>setTimeout(r,ms))});
                assert('Two new browser windows are placed side by side (CAT-A552) · '+reply.message,reply.evidence.state==='verified');
                for(const target of mine)await systemHost.call({action:'window',op:'close',target,talbyPid:process.pid},{timeout:5000}).catch(()=>{});}
              catch(error){assert('Two new browser windows are placed side by side (CAT-A552) · '+error.message,false);}
              // A closed window leaves nothing in front, and Windows then only brings a fresh app forward.
              try{require('node:child_process').execFileSync('taskkill',['/IM','notepad.exe','/F'],{stdio:'ignore'});}catch{}
              await command('Open Notepad').catch(()=>{});await new Promise(r=>setTimeout(r,2000));}
            // Confirm before send / delete (CAT-A279): “Click Send” is held until “Go ahead”.
            {await command('Click Send');const held=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
              assert('“Click Send” is held and asks for “Go ahead” instead of clicking (CAT-A279) · '+held.slice(0,70),/can’t be taken back/.test(held)&&/Go ahead/.test(held));approvals.clear();
              await command('Open Notepad then click Send');const held2=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
              assert('A plan that ends in “click Send” is held as a whole, so nothing in it runs (CAT-A279) · '+held2.slice(0,60),/can’t be taken back/.test(held2));approvals.clear();}
            // Private mode (CAT-A283): one sentence stops everything that looks at the screen; Ask the screen then refuses until it is lifted.
            {await command('Go private');const on=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';await command('What is the total on my screen?');const refused=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';await command('Leave private mode');const off=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
              assert('“Go private” stops screen reading until “Leave private mode” (CAT-A283) · '+on.slice(0,50),/^Private mode is on for 60 minutes/.test(on)&&/won’t look at your screen/.test(refused)&&/Private mode is off/.test(off)&&!privateActive());}
            // Next to (CAT-A277): the control beside a named one is found by position, highlight only.
            let near='';try{await command('Show me the menu next to File');}catch(e){near=String(e?.message||e);}near=near||currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
            assert('“Show me the menu next to File” finds the control beside it by position, or says so, without the AI (CAT-A277) · '+near.slice(0,80),/Here it is in|Here’s where to look|couldn’t find|Enable Window access/.test(near));await command('Hide numbers').catch(()=>{});}
        }
        {await command('Open Notepad');await new Promise(r=>setTimeout(r,2500));await command('Press Control S');let saved=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';await new Promise(r=>setTimeout(r,500));
          // A cold installer runner can open the Save window later than the re-read; one clean retry separates that from a real regression.
          if(!/What changed: the window/.test(saved)){await new Promise(r=>setTimeout(r,3000));await command('Press Escape').catch(()=>{});await new Promise(r=>setTimeout(r,1500));await command('Press Control S');saved=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';await new Promise(r=>setTimeout(r,500));}
          await command('Press Escape').catch(()=>{});await new Promise(r=>setTimeout(r,500));await command('Close Notepad').catch(()=>{});
          assert('“Press Control S” names the Save window that opened, from re-reading the window in front (CAT-A273) · '+saved.slice(0,110),/What changed: the window in front is now|What changed: the window is now/.test(saved));}
        // Rehearse (CAT-A274): shows the steps, runs nothing; “Go ahead” then runs exactly that request.
        {const before=snapshot().timers.length;await command('Rehearse: set a timer for 9 minutes');const shown=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'',same=snapshot().timers.length===before;await command('Go ahead');const after=snapshot().timers.length;
          assert('“Rehearse: …” lists the steps without running them, and “Go ahead” runs that request (CAT-A274) · '+shown.split('\n')[1]?.slice(0,70),/nothing has run/.test(shown)&&same&&after===before+1);await command('Cancel all timers').catch(()=>{});}
        // List follow-ups (CAT-A313): a narrowing request is answered from the list Talby just gave, on the PC.
        {const last=()=>currentChat().messages.filter(x=>x.role==='assistant').at(-1);await command('Rehearse: set a timer for 9 minutes then open notepad');await command('Just the second one');const one=last();
          assert('“Just the second one” quotes item 2 of the list Talby just gave, without the AI (CAT-A313) · '+String(one?.text).slice(0,80),/^Item 2 of 2: /.test(one?.text||'')&&/notepad/i.test(one?.text||''));}
        // The other window (CAT-A319): the one behind Notepad (the runner's own terminal is always open), brought to the front and read back from Windows.
        {const last=()=>currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';let said='';
          try{await command('Open Notepad');await new Promise(r=>setTimeout(r,2500));await command('Switch to the other window');said=last();}catch(e){said=String(e?.message||e);}
          assert('“Switch to the other window” brings the window behind to the front, or says plainly that Windows refused (CAT-A319) · '+said.slice(0,80),/^(?:Switched to (?!Notepad)|Windows didn’t let Talby bring )/.test(said));
          await command('Close Notepad').catch(()=>{});}
        // Guide pace (CAT-A270): voice sets and saves the highlight speed; Ask the screen (CAT-A271) answers in plain words even when no window can be read.
        {await command('Show me slower');const slow=db.settings.guideSpeed,said1=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';await command('Show me at normal pace');const normal=db.settings.guideSpeed;
          assert('“Show me slower” saves a slower guide pace and “Show me at normal pace” resets it (CAT-A270) · '+said1.slice(0,50),slow==='slow'&&normal==='normal'&&/slower/.test(said1));}
        // Everyday gaps (CAT-A268): phrasings that used to be refused or sent to chat now route and run for real.
        {const {interpretRequest}=require('./core/request-routing.cjs'),kinds=text=>{const i=interpretRequest(text);return i.type==='plan'?'plan:'+i.steps.map(x=>x.type).join('+'):i.type+(i.op?':'+i.op:'');};
          const routed={folder:kinds('Create a new folder on the desktop called Zebra'),find:kinds('Find files named invoice'),restart:kinds('Restart Chrome'),install:kinds('Install VLC'),email:kinds('Email Anna about lunch tomorrow'),split:kinds('Chrome and Notepad side by side'),start:kinds('Press the Windows key'),cpu:kinds('What is using my CPU'),monitor:kinds('Move this to my second monitor'),landlord:kinds('Email my landlord that rent is late'),newline:kinds('New line'),typoTimer:kinds('Set a timmer for 5 minutes'),typoApp:kinds('opn notepad please')};
          let started='',again='',alive=false,restartReply='';
          if(systemHost?.available){try{await command('Open the Start menu');started=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';await new Promise(r=>setTimeout(r,700));await command('Open the Start menu');again=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
            await command('Open Notepad');await new Promise(r=>setTimeout(r,1500));await command('Restart Notepad');restartReply=currentChat().messages.filter(x=>x.role==='assistant').slice(-3).map(x=>x.text).join(' // ')+' [handsOff takeover '+handsOffEvents.takeover+']';await new Promise(r=>setTimeout(r,9000));restartReply+=' || later: '+(currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'');
            alive=/notepad\.exe/i.test(require('node:child_process').execFileSync('tasklist',['/FI','IMAGENAME eq notepad.exe'],{encoding:'utf8'}));}
            catch(error){started+=' ERROR '+error.message;}
            finally{try{require('node:child_process').execFileSync('taskkill',['/IM','notepad.exe','/F'],{stdio:'ignore'});}catch{}}}
          report.observations.push({feature:'everyday-gaps',routed,started:started.slice(0,100),alive});
          assert('Everyday phrasings route to real actions: “new folder on the desktop called …” → files:mkdir, “find files named …” → files:search, “Restart Chrome” → close+open plan, “Install VLC” → Store search, “Email Anna about …” → drafting, “Chrome and Notepad side by side” → split, “Press the Windows key” → start-menu (CAT-A268) · '+JSON.stringify(routed),
            routed.folder==='files:mkdir'&&routed.find==='files:search'&&routed.restart==='plan:window+app'&&routed.install==='address'&&routed.email==='ai'&&routed.split==='clarify'&&routed.start==='start-menu'&&routed.cpu==='system'&&routed.monitor==='window:screen'&&routed.landlord==='ai'&&routed.newline==='keys'&&routed.typoTimer==='timer'&&routed.typoApp==='app');
          if(systemHost?.available){assert('“Open the Start menu” sends one Windows key press on the real desktop, and “Restart Notepad” closes the real Notepad and opens it again (CAT-A268) · '+started.slice(0,60)+' | alive '+alive+' | '+restartReply.slice(-300).replace(/\n/g,' '),/^Opened the Start menu/.test(started)&&alive);console.log('RESTART-FLOW alive='+alive+' :: '+restartReply.slice(-600));report.observations.push({feature:'restart-app',alive,flow:restartReply.slice(-420)});}}
        // News glance (CAT-A280): the real parser, executor and network path. Either live headlines or the honest offline message.
        {let thrown='';try{await command('What is the latest news on Microsoft');}catch(error){thrown=String(error?.message||error);}const news=thrown||currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
          report.observations.push({feature:'news',live:/^\*\*Latest on Microsoft\*\* \(Google News/.test(news),reply:news.slice(0,160)});
          assert('“What is the latest news on Microsoft” returns cited Google News headlines, or says plainly it could not reach the news service (never a refusal or an AI guess) (CAT-A280) · '+news.slice(0,120).replace(/\n/g,' '),/^\*\*Latest on Microsoft\*\* \(Google News, \d+ stor(?:y|ies)\)/.test(news)||/reach Google News|no recent stories|internet|offline|network/i.test(news));}
        // Week recap and email glance (CAT-A263, A264): the real parser, handlers and secure store with no mailbox connected.
        {await command('How was my week?');const week=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
          await command('Any unread email?');const noMail=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
          await clip.writeText('short');await command('Connect my email me@gmail.com');const noPass=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
          assert('“How was my week?” answers from local data, “Any unread email?” says email is not connected, and “Connect my email” asks for a copied app password first (CAT-A263, CAT-A264) · '+week.slice(0,60),/^(?:Your week, from what Talby keeps|There isn’t enough from this week)/.test(week)&&/^Email isn’t connected yet/.test(noMail)&&/^Copy your app password first/.test(noPass));}
        // Tolby on the real profile (CAT-A247, A256, A260, A262, A266): a follow-up from your own words, a finished download
        // noticed within seconds, "Why?" naming the budget, two "not useful" taps teaching the time of day, and the brief card's chips in the window.
        {const said=()=>currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';const levelBefore=db.settings.tolby,statsBefore=db.settings.nudgeStats;
          const proof=path.join(app.getPath('downloads'),'talby-proof-zebra-'+Date.now().toString(36)+'.pdf');let missed='',offer='',why='',rules='',blocked=null,chips=null,briefSaid='';
          try{currentChat().messages.push({id:'smoke-promise-'+Date.now(),role:'user',text:'I need to call the zebra plumber about the boiler',time:Date.now()-20*60000});tolbyCache=null;
            await command('What did I miss?');missed=said();
            await command('Let Tolby suggest');await pollTolbyEvents();
            fs.writeFileSync(proof,Buffer.alloc(4096,7));
            for(let i=0;i<20&&!/talby-proof-zebra/.test(offer);i++){await pollTolbyEvents();await new Promise(r=>setTimeout(r,250));offer=tolbyView().offer?.text||'';}
            await command('Why did you tell me that?');why=said();
            await command('That wasn’t useful');await command('That wasn’t useful');
            blocked=require('./core/nudge-policy.cjs').allow({id:'event:download:another.pdf',stats:db.settings.nudgeStats,shown:null,context:{}});
            await command('What are Tolby’s rules?');rules=said();
            await command('Tolby, brief me');
            for(let w=0;w<40&&!chips?.labels?.includes('What did I miss?');w++){await new Promise(r=>setTimeout(r,150));chips=await main.webContents.executeJavaScript("(()=>{const c=[...document.querySelectorAll('.brief-card:not(.workspace-card)')].at(-1);return c?{labels:[...c.querySelectorAll('.brief-chip')].map(b=>b.textContent),pip:Boolean(c.querySelector('svg'))}:null;})()",true).catch(()=>null);}if(!chips)briefSaid=said();}
          finally{fs.rmSync(proof,{force:true});persistField('settings',{...db.settings,tolby:levelBefore,nudgeStats:statsBefore});syncEventTimer();tolbyCache=null;}
          report.observations.push({feature:'tolby-proof',missed:missed.slice(0,160),offer,why:why.slice(0,200),rules:rules.slice(0,300),blocked,chips});
          {let qSaid='',qView=0,qBack='',qHeld='',qFocus=0,qFocusView=0,qFocusEnd=0,qFocusSaid='',qFocusLabels='',qSkipSaid='',qSkipSet='x',qSkipBack='x';try{await command('Tolby, quiet for 2 hours');qSaid=said();qView=tolbyView().quietUntil;await command('What did you hold back?');qHeld=said();await command('Start a 25 minute focus session');qFocusSaid=said();qFocusLabels=(db.timers||[]).map(t=>String(t.label)+':'+Math.round((t.due-Date.now())/1000)+(t.fired?'F':'')).join(',').slice(0,120);qFocus=focusUntil();qFocusView=tolbyView().focusUntil;await command('Cancel all timers');qFocusEnd=focusUntil();await command('Tolby, leave the reminders out of my brief');qSkipSaid=said();qSkipSet=(db.settings.tolbyBriefSkip||[]).join(',');await command('Tolby, put the reminders back in my brief');qSkipBack=(db.settings.tolbyBriefSkip||[]).join(',');await command('Tolby, you can talk again');qBack=said();}finally{persistField('settings',{...db.settings,tolbyQuietUntil:0,tolbyBriefSkip:[]});}
            assert('“Tolby, quiet for 2 hours” holds nudges until a clock time that the window shows, and “you can talk again” ends it (CAT-A296) · '+qSaid.slice(0,80),/hold its nudges until \d\d:\d\d/.test(qSaid)&&qView>Date.now()+3600000&&/speak up again/.test(qBack)&&!tolbyView().quietUntil);
            assert('“What did you hold back?” answers openly about today’s held-back nudges (CAT-A297) · '+qHeld.slice(0,80),/(?:hasn’t held anything back today|held back \d+ things? today)/.test(qHeld));
            assert('A running focus session makes Tolby hold its nudges until it ends, and the window shows when (CAT-A298) · '+[qFocus-Date.now(),qFocusView-Date.now(),qFocusEnd,qFocusSaid.slice(0,60),qFocusLabels].join(' | '),qFocus>Date.now()+20*60000&&qFocusView===qFocus&&qFocusEnd===0);
            assert('“Tolby, leave the reminders out of my brief” is kept and “put it back” undoes it (CAT-A299) · '+qSkipSaid.slice(0,70),/leave reminders out of your brief/.test(qSkipSaid)&&qSkipSet==='reminders'&&qSkipBack==='');}
          assert('“What did I miss?” lists “call the zebra plumber” said 20 minutes ago with no task for it (CAT-A247) · '+missed.slice(0,90),/zebra plumber/.test(missed));
          assert('A real file landing in Downloads becomes a Tolby offer within seconds, and “Why did you tell me that?” names the signal and the daily budget (CAT-A256, CAT-A260) · '+offer.slice(0,70)+' | '+why.slice(0,80),/^Download finished: “talby-proof-zebra/.test(offer)&&/size stopped changing/.test(why)&&/(?:budget of \d|Already shown today)/.test(why));
          assert('Two “That wasn’t useful” on a download nudge teach the time of day: the next one waits, and the rules say so (CAT-A266) · '+(blocked?.reason||'').slice(0,90),blocked?.ok===false&&/another time of day/.test(blocked.reason)&&/finished downloads in the (?:morning|afternoon|evening|night)/.test(rules));
          assert('The morning brief shows Pip and one-tap chips in the real window (CAT-A262) · '+(chips?chips.labels.join(', '):'no card: '+briefSaid.slice(0,120)),chips?.pip===true&&chips.labels.includes('What did I miss?')&&chips.labels.length>=3);}
          {const when=Date.now(),link=['https:','','meet.google.com/zeb-ra-proof'].join('/');eventWatcher.scanMeetings([{title:'Zebra standup',start:when+4*60000,location:link}]); // link built from parts: a fixture, not a destination Talby contacts
const o=eventWatcher.offers.find(x=>/Zebra standup/.test(x.text));
            assert('A meeting in 4 minutes with a Meet link becomes an offer whose one tap opens the call (CAT-A290) · '+(o?.say||'no offer'),o?.say==='Open '+link);eventWatcher.dismiss(o?.id);}
          {eventWatcher.downAt=Date.now()-5*60000;const back=eventWatcher.scanOnline(true);const shortGap=(eventWatcher.scanOnline(false),eventWatcher.scanOnline(true));
            assert('Tolby says once when the connection returns after 5 minutes down, not after a blip (CAT-A300) · '+(back[0]?.text||'no offer'),back.length===1&&/5 min/.test(back[0].text)&&back[0].say==='What did I miss?'&&shortGap.length===0);eventWatcher.dismiss(back[0]?.id);eventWatcher.downAt=0;}
          {const hb=require('./core/habits.cjs'),now=Date.now(),wk=x=>[0,6].includes(new Date(x).getDay());let seed={},n=0;
            for(let i=1;i<=14&&n<5;i++){const t=now-i*86400000;if(wk(t)===wk(now)){seed=hb.record(seed,'notepad',t);n++;}}
            const first=hb.due(seed,now),told=new Set([ 'notepad:'+hb.dayKey(new Date(now)) ]),again=hb.due(seed,now,told),opened=hb.due(hb.record(seed,'notepad',now),now);
            assert('A habit held on 5 matching days is offered once at its hour, and not after you opened the app (CAT-A301) · '+JSON.stringify(first),first.length===1&&first[0].app==='notepad'&&again.length===0&&opened.length===0);}
          {await command('Tolby, forget my habits');const hSaid=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';const wiped=Object.keys(db.settings.tolbyHabits||{}).length===0;
            await command('Tolby, stop suggesting apps');const offSet=db.settings.tolbyHabitsOff===true;await command('Tolby, suggest apps again');const onSet=db.settings.tolbyHabitsOff===false;
            assert('“Tolby, forget my habits” wipes the counts and the app suggestions switch off and on by voice (CAT-A302) · '+hSaid.slice(0,60),/forgot/.test(hSaid)&&wiped&&offSet&&onSet);}
          {await command('Tolby, what do you know about me?');const kSaid=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
            assert('“Tolby, what do you know about me?” lists habits, mutes, brief parts and screen memory with how to remove each (CAT-A303) · '+kSaid.slice(0,50),/^What .* keeps about you, all on this PC:/.test(kSaid)&&/App habits/.test(kSaid)&&/Screen memory/.test(kSaid)&&/never reads inside/.test(kSaid));}
          {await command('What can Tolby do?');const iSaid=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
            assert('“What can Tolby do?” answers with a live tour whose chips run real commands (CAT-A305) · '+iSaid.slice(0,40),/^Meet .*, the one that notices things for you:/.test(iSaid)&&/Brief/.test(iSaid)&&/Tap one to try it now/.test(iSaid));}
          {await command('Tolby, stop saying hello in the morning');const offSet=db.settings.tolbyArriveOff===true;await command('Tolby, turn on the morning hello');const onSet=db.settings.tolbyArriveOff===false;
            assert('The morning hello can be switched off and on by voice (CAT-A306)',offSet&&onSet);}
          {await command('Tolby, what’s next?');const nSaid=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
            assert('“Tolby, what’s next?” answers instantly from your own timers, reminders and tasks, without the cloud (CAT-A307) · '+nSaid.slice(0,60),/^(?:Next:|Nothing )/.test(nSaid));}
          // “Tolby, do them” at execute level carries overdue tasks to tomorrow, and “Undo that” puts them back (CAT-A294).
          {const y=new Date(Date.now()-86400000),iso=`${y.getFullYear()}-${String(y.getMonth()+1).padStart(2,'0')}-${String(y.getDate()).padStart(2,'0')}`,probe={id:'smoke-tolby-carry',title:'Zebra tax form',done:false,createdAt:Date.now(),due:iso},prev=db.settings.tolby;
            let said='',movedDue='',backDue='',doReply='',tidy=false;
            try{db.tasks.push(probe);save();persistField('settings',{...db.settings,tolby:'execute'});tolbyCache=null;tolbyOffer=null;
              await command('What did I miss?');said=currentChat().messages.filter(m=>m.role==='assistant').at(-1)?.text||'';
              await command('Tolby, do 1');for(let w=0;w<50&&db.tasks.find(t=>t.id===probe.id)?.due===iso;w++)await new Promise(r=>setTimeout(r,100));
              movedDue=db.tasks.find(t=>t.id===probe.id)?.due||'';for(let w=0;w<40&&!currentChat().messages.some(m=>/tidy-up is done: 1 step/.test(m.text||''));w++)await new Promise(r=>setTimeout(r,100));tidy=currentChat().messages.some(m=>/tidy-up is done: 1 step/.test(m.text||''));doReply=currentChat().messages.filter(m=>m.role==='assistant').slice(-3).map(m=>m.text.slice(0,70)).join(' // ');await command('Undo that');backDue=db.tasks.find(t=>t.id===probe.id)?.due||'';}
            finally{db.tasks=db.tasks.filter(t=>t.id!==probe.id);save();persistField('settings',{...db.settings,tolby:prev});syncEventTimer();tolbyCache=null;tolbyOffer=null;}
            assert('“Tolby, do 1” moves an overdue task to tomorrow and “Undo that” puts it back (CAT-A294) · '+said.split('\n').slice(0,2).join(' ').slice(0,90)+' | '+movedDue+' | '+backDue+' | '+doReply,
              /move your open tasks that are due today or earlier to tomorrow/.test(said)&&!!movedDue&&movedDue>iso&&backDue===iso);
            assert('After “Tolby, do them” Tolby says its tidy-up is done, which shows Pip nodding with Undo and receipts chips (CAT-A295)',tidy);}
      {const intro='Hi, thanks for reaching out. I will get back to you today.';await clip.writeText(intro);await command('Save the copied text as my email intro snippet.');const saved=db.snippets.find(x=>x.name==='email intro');await clip.writeText('something else');await command('Paste my email intro snippet');const back=await clip.readText(),answer=[...currentChat().messages].reverse().find(m=>m.role==='assistant'&&m.kind!=='timer'&&!/timer is complete/i.test(String(m.text)))||{};assert('“Save the copied text as my email intro snippet” stores the real clipboard text and puts it back on request (CAT-A058)'+(saved?.text===intro&&back===intro&&answer.kind==='snippet'?'':` · saved ${saved?saved.text===intro?'right text':'other text':'nothing'} · clipboard ${back===intro?'intro':back==='something else'?'unchanged':'other'} · reply ${answer.kind}: ${String(answer.text).slice(0,80)}`),saved?.text===intro&&back===intro&&answer.kind==='snippet');}
      await command('Cancel all timers');await command('Set one timer for 10 minutes and another for 25.');{const left=snapshot().timers.filter(t=>!t.fired).map(t=>Math.round((t.due-Date.now())/60000)).sort((a,b)=>a-b);assert('“Set one timer for 10 minutes and another for 25” creates both real timers (CAT-A049)',left.length===2&&left[0]===10&&left[1]===25);}
      {await command('Cancel all timers');await command('Set a timer for 5 minutes.');await command('Actually, make it 10 minutes.');const live=snapshot().timers.filter(t=>!t.fired).map(t=>t.seconds);
        assert('“Actually, make it 10 minutes” re-runs the timer request with the correction (CAT-A018)',live.includes(600));}
      {await command('What is 15% of 240?');const answer=currentChat().messages.at(-1).text;await command('Repeat that.');const again=currentChat().messages.at(-1);
        assert('“Repeat that” shows Talby’s last answer again (CAT-A008)',/36/.test(answer)&&again.kind==='repeat'&&again.text===answer);}
      {const before=db.settings.speechRate||1;await command('Speak slower.');const slower=db.settings.speechRate;await command('Speak faster.');
        assert('“Speak slower” saves a slower reading speed and “Speak faster” restores it (CAT-A013)',slower===before-0.25&&db.settings.speechRate===before&&readProfile(dataPath())?.settings?.speechRate===before);}
      // Speech output and typing, through the real renderer and Windows voices (CAT-A011, CAT-A012, CAT-A014).
      {const said=()=>currentChat().messages.at(-1).text,voices=await speechEngine.voices();
        let voiceError=null;try{await command('Use a female voice.');}catch(error){voiceError=error.message;}const chosen=db.settings.speechVoice;
        report.observations.push({feature:'speech-voices',voices:voices.map(v=>v.name+' ('+v.lang+')').slice(0,12),chosen:chosen||null,voiceError,reply:voiceError?null:said()});
        assert('“Use a female voice” saves an installed female Windows voice (CAT-A014) · '+String(chosen||'none').replace(/^Microsoft /,'').slice(0,40)+' of '+voices.length+' voices',!voiceError&&genderOf(chosen)==='female'&&voices.some(v=>v.name===chosen)&&readProfile(dataPath())?.settings?.speechVoice===chosen&&/^Voice changed to /.test(said()));
        await command('What is 15% of 240?');let readError=null,reading=false,stopped=null;try{await command('Read that aloud.');reading=await speechEngine.call('window.talbySpeech.speaking()');}catch(error){readError=error.message;}
        if(!readError){await command('Stop talking.');stopped=said();}
        report.observations.push({feature:'read-aloud',readError,reading,stopped});
        assert('“Read that aloud” starts real Windows speech and “Stop talking” stops it, or Talby says plainly that Windows could not speak (CAT-A012) · '+(readError?'Windows did not speak on this machine':'speech started, then stopped'),readError?/^Windows didn’t start speaking/.test(readError):reading===true&&/^(?:Stopped reading\.|Talby wasn’t reading)/.test(stopped)&&!await speechEngine.call('window.talbySpeech.speaking()'));
        await command('Let me type this.');const typing=await main.webContents.executeJavaScript("document.activeElement?.id==='command'");
        assert('“Let me type this” brings Talby forward with the cursor in the typing box (CAT-A011)',typing&&/^Go ahead and type in the box/.test(said()));main.hide();}
      await command('Cancel all timers');await command('Set a timer for 2 seconds and set a timer for 3 seconds');
      const actual=pill.getBounds(),expected=pillBounds(screen.getDisplayMatching(actual),pillLayout);assert('Native pill is top centered',Object.keys(expected).every(k=>actual[k]===expected[k]));
      assert('Renderer sandbox enabled',main.webContents.getLastWebPreferences().sandbox===true&&main.webContents.getLastWebPreferences().nodeIntegration===false);
      assert('Encrypted account storage available',await safeStorage.isAsyncEncryptionAvailable());
      {const probe=secureFile({file:path.join(app.getPath('userData'),'secure-probe.enc'),safeStorage});const canary=JSON.stringify({access:'canary-'+randomUUID(),email:'probe@example.invalid'});await probe.write(canary);const raw=fs.readFileSync(probe.file);
       assert('Stored session file is encrypted with DPAPI: no plaintext on disk, reads back exactly (SEC-009)',!raw.includes(Buffer.from('canary-'))&&!raw.includes(Buffer.from('probe@'))&&raw[0]!==0x7b&&await probe.read()===canary);await probe.write(null);}
      selectedFile={name:'verified-table.csv',text:'Item,Revenue\nOne,12.5\nTwo,7.5',size:40};
      await command('Analyze this CSV');assert('Local table analysis uses actual selected data',currentChat().messages.at(-1).text.includes('total 20'));
      // ACT-003: actions Talby can't do yet answer honestly with a way forward, never an invented result.
      {const replies=[];for(const phrase of ['Find the latest email about the project.','Show me emails I haven’t replied to.','Find the latest discussion about this issue.','Group all my Talby research tabs together.','Move my meeting to 4 PM.']){const since=currentChat().sequence||0;let reply='';try{await command(phrase);reply=currentChat().messages.filter(m=>m.role==='assistant'&&m.sequence>since).map(m=>m.text).join(' ');}catch(error){reply=error.message;}replies.push(reply);}
        assert('Five unbuilt actions answer honestly with a way forward, nothing invented (ACT-003) · '+replies.map(r=>String(r).slice(0,48)).join(' | '),replies.every(r=>/can’t|isn’t connected|not connected/.test(r)&&!/here (?:is|are) your|you have \d+ (?:new |unread )?(?:emails?|messages?)/i.test(r)));}
      // Authentic Talby, phase 1: the opening screen and message box speak from real state on this PC, never stock lines.
      {const yesterday=new Date(Date.now()-86400000),iso=`${yesterday.getFullYear()}-${String(yesterday.getMonth()+1).padStart(2,'0')}-${String(yesterday.getDate()).padStart(2,'0')}`,probe={id:'smoke-personal',title:'Send the invoice to Nikos',done:false,createdAt:Date.now(),due:iso};
        db.tasks.push(probe);save();broadcast();for(let w=0;w<30;w++){await new Promise(r=>setTimeout(r,100));if(await main.webContents.executeJavaScript("/Send the invoice to Nikos/i.test((document.getElementById('welcome-fact')?.textContent||'')+(document.getElementById('thread-opening')?.textContent||'')+document.getElementById('command').placeholder)"))break;}
        const m=snapshot().moments,shown=await main.webContents.executeJavaScript("({hint:document.getElementById('command').placeholder,fact:document.getElementById('welcome-fact')?.textContent||'',opening:document.getElementById('thread-opening').textContent})");
        const knewBefore=currentChat().sequence||0;await command('How did you know?');const knew=currentChat().messages.filter(m=>m.role==='assistant'&&m.sequence>knewBefore).map(m=>m.text).join(' ');
        assert('“How did you know?” names the signal behind each personal line (task list on this PC) · '+knew.slice(0,90),/Send the invoice to Nikos/.test(knew)&&/task list on this PC/.test(knew));
        const ask=async q=>{const since=currentChat().sequence||0;await command(q).catch(()=>{});return currentChat().messages.filter(m=>m.role==='assistant'&&m.sequence>since).map(m=>m.text).join(' ');};// by sequence, never by length: a chat keeps at most 300 messages
        const glass=await ask('What can you see right now?'),meter=await ask('What did you send online this week?'),log=await ask('What did you get wrong this week?');
        assert('Privacy glass, kept-local meter and learning log answer on this PC from real state · '+[glass,meter,log].map(x=>x.slice(0,40)).join(' | '),/Microphone:/.test(glass)&&/Windows:/.test(glass)&&/(?:requests? answered|Nothing to report)/.test(meter)&&/(?:wrong|Nothing went wrong)/.test(log));
        {const missed=await ask('What did I miss?');await ask('Let Tolby suggest');const suggested=await ask('What did I miss?');await ask('Turn off Tolby');const off=await ask('What did I miss?');await ask('Turn on Tolby');
          assert('Tolby: “What did I miss?” names the overdue task and how it knew, suggest adds the words to act, off looks at nothing (CAT-A244) · '+missed.replace(/\n/g,' ').slice(0,90),/overdue, the oldest is “Send the invoice to Nikos”/.test(missed)&&/\(Your task list on this PC\)/.test(missed)&&/Say “Plan my day”/.test(suggested)&&/^Tolby is off/.test(off)&&db.settings.tolby==='observe');}
        {const set=await ask('Tolby, brief me every morning at 7:30'),routine=db.schedules.find(x=>x.text==='Tolby morning brief');
          const now=await ask('Tolby, brief me');
          if(routine){db.schedules=db.schedules.map(x=>x.id===routine.id?{...x,next:Date.now()-1000}:x);save();}
          const before=currentChat().sequence||0;await scheduleTick(new Date());const ran=currentChat().messages.filter(m=>m.role==='assistant'&&m.sequence>before).map(m=>m.text).join(' ');
          const stop=await ask('Stop my morning brief');
          assert('Tolby routines: “Tolby, brief me every morning at 7:30” saves a routine, the brief names the overdue task, the scheduled run posts it, and “Stop my morning brief” removes it (CAT-A246) · '+now.replace(/\n/g,' ').slice(0,90),
            /Tolby morning brief/.test(set)&&routine?.rule?.time==='07:30'&&/^Tolby’s morning brief for /.test(now)&&/overdue task/.test(now)&&/Nothing was sent anywhere\./.test(now)&&/Tolby’s morning brief for /.test(ran)&&/^Stopped/.test(stop)&&!db.schedules.some(x=>x.text==='Tolby morning brief'));}
        const closed=await ask('Close the day'),carried=await ask('Move them to tomorrow'),moved=db.tasks.find(t=>t.id==='smoke-personal');
        assert('“Close the day” sums up the day and “Move them to tomorrow” carries the overdue task (innovation 10) · '+closed.slice(0,60)+' | '+carried.slice(0,50),/Send the invoice to Nikos/.test(closed)&&/Good night/.test(closed)&&moved&&moved.due>iso&&/tomorrow/.test(carried));
        {const probeFile=path.join(app.getPath('userData'),'lost-found-probe.txt'),lnk=path.join(recentItemsDir(),'lost-found-probe.txt.lnk');fs.writeFileSync(probeFile,'Lost and found probe\n');const made=shell.writeShortcutLink(lnk,'create',{target:probeFile});
          const lost=await ask('What file was I working on?');const opened=await ask('Open the first one');await new Promise(r=>setTimeout(r,1500));await ask('Close Notepad').catch(()=>{});const work=await ask('Open what I was working on').catch(e=>String(e?.message||e));try{fs.rmSync(lnk,{force:true});}catch{}await new Promise(r=>setTimeout(r,1500));await ask('Close Notepad').catch(()=>{});
          assert('Lost and found lists the file Windows saw opened, with its time, and “Open the first one” reopens it (innovation 5) · '+lost.replace(/\n/g,' ').slice(0,80)+' | '+opened.slice(0,40),made&&/1\. lost-found-probe\.txt · \d{1,2}:\d\d/.test(lost)&&/Opened “lost-found-probe\.txt”/.test(opened));
          assert('“Open what I was working on” opens the newest document from Windows’ own list and says when it was used (CAT-A395) · '+work.replace(/\n/g,' ').slice(0,110),/(?:^|timer is complete\. )Opened “lost-found-probe\.txt”, last used just now\./.test(work)); // an earlier check's two-second timer may ring in between
          const sum=await ask('What is 12 times 7?'),mine=await ask('What did I just ask?'),what=await ask('What?'),spell=await ask('Spell that').catch(e=>String(e?.message||e)),fast=db.settings.speechRate;let slow='';try{slow=await ask('Say it slower');}catch(e){slow=String(e?.message||e);}
          assert('“What did I just ask?”, “What?”, “Spell that” and “Say it slower” answer from this chat and leave the saved speed alone (CAT-A394) · '+[mine,what,spell,slow].map(t=>t.replace(/\n/g,' ').slice(0,60)).join(' | '),/84/.test(sum)&&/^You asked “What is 12 times 7\?”, just now\./.test(mine)&&what===mine&&/^Which word\?/.test(spell)&&!!slow&&db.settings.speechRate===fast);}
        {const saved=await ask('Remember this'),cue=(saved.match(/Say “(Where was that [^”]+)”/)||[])[1]||'Where was that nothing thing?',listed=await ask('Show my saved places'),back=await ask(cue),forgot=await ask('Forget my saved places');
          assert('Spoken bookmarks: “Remember this” keeps the window you were using and its own words bring it back (innovation 7) · '+saved.slice(0,70)+' | '+back.slice(0,50),/Saved “.+” from /.test(saved)&&/(?:^|\s)1\. “/.test(listed)&&/(?:Back to|Opened) “|isn’t open any more/.test(back)&&/Forgot /.test(forgot)&&!(db.settings.spokenBookmarks||[]).length);}
        {await ask('Remind me in 5 minutes to stretch');updateTray(moments(),'');const warm=trayWarm,tip=trayTip;db.timers=db.timers.filter(t=>t.label!=='stretch');save();broadcast();updateTray(moments(),'');
          assert('The tray turtle warms and names the next reminder in the 10 minutes before it, then cools (innovation 19) · '+tip,warm&&/Next: stretch at \d{1,2}:\d\d/.test(tip)&&!trayWarm);}
        db.tasks=db.tasks.filter(t=>t.id!=='smoke-personal');save();broadcast();
        assert('The message box and opening line come from this PC’s real state, not stock copy (overdue task shown, no stock placeholder) · '+shown.hint+' | '+(shown.fact||shown.opening),/Send the invoice to Nikos/.test(m.opening)&&/send the invoice to Nikos/i.test(shown.hint)&&/Send the invoice to Nikos/.test(shown.fact+shown.opening)&&!/your message/i.test(shown.hint));}
      const pdf=await createPDFReport(new AbortController().signal,path.join(app.getPath('userData'),'verified-report.pdf'));assert('Native PDF generated, saved and byte-verified',pdf.saved===true);
      const fixturePath=path.join(app.getPath('userData'),'command-fixture.csv');fs.writeFileSync(fixturePath,'Item,Value\nOne,12\nTwo,8');smokeIO={open:fixturePath};
      await main.webContents.executeJavaScript(`window.talby.command('I want you to read the file I attached')`);assert('Natural file request reaches the actual reader using an isolated picker selection',selectedFile.name==='command-fixture.csv'&&selectedFile.text.includes('One,12'));
      await command('Could you please analyze my CSV');assert('Natural analysis request calculates selected table data',currentChat().messages.at(-1).text.includes('total 20'));
      await command('I want you to make me a note saying Call the designer');assert('Natural note request writes and verifies its exact content without a file picker',/ · Call the designer\n$/.test(fs.readFileSync(notesFile(),'utf8')));
      {const last=()=>currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
        await command('Search my notes for designer');const hit=last();await command('Search my notes for zebrafishqq');const miss=last();
        assert('“Search my notes for designer” lists the matching note and a word nobody wrote says so (CAT-A268) · '+hit.slice(0,80).replace(/\n/g,' ')+' | '+miss.slice(0,60),/mention/.test(hit)&&/Call the designer/.test(hit)&&/No note mentions/.test(miss));}
      {await command('How big is my downloads folder');const size=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
        assert('“How big is my downloads folder” adds up the real folder in plain words (CAT-A268) · '+size.slice(0,120),/^Your Downloads folder is (?:at least )?[\d.,]+ (?:bytes|KB|MB|GB) in [\d,]+ files?|^Your Downloads folder is empty/.test(size));}
      const naturalPdf=path.join(app.getPath('userData'),'natural-report.pdf');smokeIO={save:naturalPdf};await command('I want you to make me a PDF report from this file');assert('Natural PDF request reaches the native report executor',fs.readFileSync(naturalPdf).subarray(0,5).toString()==='%PDF-');
      const exportPath=path.join(app.getPath('userData'),'natural-chat.md');smokeIO={save:exportPath};await command('Could you save this chat as Markdown');assert('Natural export request writes the actual conversation',fs.readFileSync(exportPath,'utf8').includes('Call the designer'));
      // Tasks, repeating reminders and scheduled requests, each read back from the saved profile (CAT-A142 to A147, CAT-A189).
      {const said=()=>currentChat().messages.at(-1).text,stored=()=>readProfile(dataPath())||{};
        await command('Add finish the Talby design to my tasks.');await command('Set the deadline for next Wednesday.');
        const design=stored().tasks?.find(t=>t.title==='finish the Talby design'),dueAt=design?.due&&new Date(design.due+'T12:00'),days=dueAt&&(dueAt-Date.now())/86400000;
        await command('Add book the dentist to my tasks');await command('Which three tasks should I do first?');const order=/1\. finish the Talby design[^\n]*\n2\. book the dentist/.test(said());
        await command('Mark that task as finished.');const done=stored().tasks?.find(t=>t.title==='book the dentist')?.done===true;
        await command('Show me everything overdue.');const overdue=/^Nothing is overdue/.test(said());
        assert('Add a task, give it a deadline, put tasks in order, finish one and check what is overdue, all saved to disk (CAT-A143, CAT-A144, CAT-A145, CAT-A146, CAT-A147)',dueAt?.getDay()===3&&days>0&&days<15&&order&&done&&overdue);
        await command('Remind me every Sunday to review my week.');const weekly=stored().reminders?.find(r=>r.text==='review my week');
        assert('“Remind me every Sunday to review my week” saves a weekly reminder for the next Sunday and answers in the user’s terms (CAT-A142)',weekly?.rule?.weekday===0&&new Date(weekly.next).getDay()===0&&weekly.next>Date.now()&&/to review your week/.test(said()));
        await command('Every Monday at 9, give me my briefing');const briefing=stored().schedules?.find(x=>x.text==='give me my briefing');
        assert('“Every Monday at 9, give me my briefing” saves a schedule that next runs on a Monday at 09:00 (CAT-A189)',briefing?.rule?.weekday===1&&new Date(briefing.next).getDay()===1&&new Date(briefing.next).getHours()===9);
        // One “undo that” for Talby’s own changes, read back from the saved profile (improvement 3).
        {await command('Add water the plants to my tasks');const added=stored().tasks?.some(t=>t.title==='water the plants'),speed=currentChat().messages.at(-1).doneMs;
          assert('The reply carries the measured time for the request (speed badge) · '+speed+' ms',Number.isInteger(speed)&&speed>=0&&speed<5000);
          {const reply=[...currentChat().messages].reverse().find(m=>m.role==='assistant'&&/water the plants/i.test(m.text||''));assert('A local action says it was done on this PC (answer source, N1) · '+(reply?.route||'none'),reply?.route==='pc');}
          {const since=currentChat().sequence||0;await command('Is Talby OK?').catch(()=>{});const said=currentChat().messages.filter(m=>m.role==='assistant'&&m.sequence>since).map(m=>m.text).join(' ');
            assert('“Is Talby OK?” runs the self-check and answers in plain words (B7) · '+said.slice(0,70),/Everything looks good|problems? found|things? to look at/.test(said));}
          {const since=currentChat().sequence||0;await command('Test yourself').catch(()=>{});const said=currentChat().messages.filter(m=>m.role==='assistant'&&m.sequence>since).map(m=>m.text).join(' ');
            assert('“Test yourself” runs its look-only checks on this PC and all of them work (CAT-A621) · '+said.replace(/\n/g,' | ').slice(0,400),/^All 12 checks worked/.test(said));}
          {await command('Open Qwvzz Studio').catch(()=>{});await command('That didn\'t work');const kept=stored().problems||[];await command('Copy the problem report');const copied=String(await clip.readText());
            assert('“That didn’t work” notes the request on this PC and the report is copied (CAT-A437)',kept.at(-1)?.asked==='Open Qwvzz Studio'&&/I asked: Open Qwvzz Studio/.test(copied));await command('Clear my problem notes');}
          {const lines=await main.webContents.executeJavaScript(`(async()=>{const box=document.getElementById('command'),type=async(words,settled)=>{box.value=words;box.dispatchEvent(new Event('input',{bubbles:true}));const line=()=>document.getElementById('privacy-line').textContent;for(let i=0;i<50;i++){await new Promise(done=>setTimeout(done,100));if(settled(line()))break;}return line();},first=await type('what is the weather tomorrow',t=>t==='Looks online · no AI');return [first,await type('',t=>t!==first),await type('128 * 7',t=>t==='896')];})()`);
            assert('The line under the box says where typed words will go, before they are sent (CAT-A439) · '+lines.join(' → '),lines[0]==='Looks online · no AI'&&lines[1]!==lines[0]);
            assert('A sum is answered under the box before Enter (CAT-A460) · '+lines[2],lines[2]==='896');}
          {const said=async words=>{const since=currentChat().sequence||0;await command(words).catch(()=>{});return currentChat().messages.filter(m=>m.role==='assistant'&&m.sequence>since).map(m=>m.text).join(' ');};
            const battery=await said('show battery'),sum=await said('add a 20% tip to 45');
            assert('The battery question and a tip are answered on this PC (CAT-A644) · '+battery.slice(0,60)+' · '+sum.slice(0,60),/batter/i.test(battery)&&/\$?9\.00|\b9\b/.test(sum)&&/54/.test(sum));}
          {const since=currentChat().sequence||0;await command('What did you hear?').catch(()=>{});const said=currentChat().messages.filter(m=>m.role==='assistant'&&m.sequence>since).map(m=>m.text).join(' ');
            assert('“What did you hear?” lists voice requests or says none, and says audio is never saved (N7) · '+said.slice(0,70),/Audio is never saved|never saves recordings/.test(said));}
          {const tries=[];for(let i=0;i<2;i++){const since=currentChat().sequence||0;await command('Open Zyxqwa Studio').catch(()=>{});tries.push(currentChat().messages.filter(m=>m.role==='assistant'&&m.sequence>since));}
            const firstFailed=tries[0].some(m=>m.kind==='error'),second=tries[1].map(m=>m.text).join(' ');
            assert('A request that fails twice offers another way that works, not the same error again (N5) · '+(firstFailed?second.slice(-90):'first try was not an error: '+tries[0].map(m=>m.kind).join(',')),!firstFailed||/That didn’t work twice, so let’s try another way: say “Find Zyxqwa Studio on this PC”/.test(second));}
          {noteCrash({where:'window',kind:'crashed',detail:'Smoke check crash at C:\\Users\\smoke\\file.txt'});const said=[];
            for(const ask of ['Show the crash report','Send the crash report','Delete the crash report']){const since=currentChat().sequence||0;await command(ask).catch(()=>{});said.push(currentChat().messages.filter(m=>m.role==='assistant'&&m.sequence>since).map(m=>m.text).join(' '));}
            assert('A crash is noted on this PC only, shown without folders, mailed only through the person’s own email app, and deleted on request (P4) · '+said.map(t=>t.slice(0,40)).join(' | '),/everything in the crash report/.test(said[0])&&/window/.test(said[0])&&!/Users\\smoke/.test(said[0])&&/email app would open/.test(said[1])&&/Deleted the crash report/.test(said[2])&&crashLog().read().entries.length===0);}
          {const since=currentChat().sequence||0;await command('Play back what you heard').catch(()=>{});const said=currentChat().messages.filter(m=>m.role==='assistant'&&m.sequence>since).map(m=>m.text).join(' ');
            assert('“Play back what you heard” plays the last recording from memory or says there is none, never saved (B6) · '+said.slice(0,70),/Playing what I heard|nothing to play back/.test(said)&&/never saved|only while it is running/.test(said));}
          {const since=currentChat().sequence||0;const started=Date.now();await command('Find my best microphone').catch(()=>{});const said=currentChat().messages.filter(m=>m.role==='assistant'&&m.sequence>since).map(m=>m.text).join(' ');
            assert('“Find my best microphone” compares the inputs and answers in plain words, then frees the microphone (N4) · '+said.slice(0,70),/Switched to the|already the clearest|Only one microphone|didn’t hear a sentence|couldn’t (?:open|compare)|took too long/.test(said)&&inputTest===null&&Date.now()-started<20000);}
          await command('Undo that');const undone=!stored().tasks?.some(t=>t.title==='water the plants')&&/^Undone/.test(said())&&!!stored().schedules?.find(x=>x.text==='give me my briefing');
          await command('Add Kubernetes to my dictionary');const learned=stored().settings?.dictationDictionary?.some(e=>e.write==='Kubernetes');
          await command('Undo that');const forgot=!stored().settings?.dictationDictionary?.some(e=>e.write==='Kubernetes');
          await command('Switch to dictation mode');assert('“Switch to dictation mode” explains how to dictate with the shortcut, or says plainly that the shortcut could not be registered (CAT-A015) · '+said().slice(0,90),dictationView().shortcut?/press Ctrl \+ (?:Shift|Alt) \+ D and speak/.test(said()):/could not be registered/.test(said()));
          await command('Switch to command mode.');assert('“Switch to command mode” says Talby is already listening for requests (CAT-A015) · '+said().slice(0,70),/already in command mode/.test(said()));
          await command('Start meeting notes');assert('Meeting notes stay switched off until the consent wording is approved, and nothing is recorded',MEETING_NOTES_RELEASED||/switched off.*Nothing was recorded/.test(said())&&!meeting.active);
          assert('“Undo that” takes back the last task and then the last dictionary word, read back from the saved profile, and leaves older changes alone',added&&undone&&learned&&forgot);}
        {await command('Add buy milk to my tasks');await command('Add call the bank to my tasks');
          await command('What did you just do?');const listed=said();
          await command('Undo the last two things');const gone=!stored().tasks?.some(t=>['buy milk','call the bank'].includes(t.title))&&!!stored().tasks?.some(t=>t.title==='finish the Talby design');
          assert('“What did you just do?” lists the newest change first, and “Undo the last two things” takes back exactly two tasks and nothing older',/^In the last 30 minutes/.test(listed)&&/^1\. .*call the bank/m.test(listed)&&gone&&/Undone: .*call the bank/.test(said())&&/Undone: .*buy milk/.test(said()));}
        {const begun=performance.now();await command('Give me my daily briefing');const ms=Math.round(performance.now()-begun),brief=said(),day=new Date().toLocaleDateString('en-GB',{weekday:'long'});
          assert('“Give me my daily briefing” builds today’s briefing on this PC from the saved tasks, without AI, and says what isn’t connected (CAT-A151) · '+ms+' ms',
            brief.startsWith(day)&&/^Tasks: .*\(1 open in total\)\.$/m.test(brief)&&/^1\. finish the Talby design · due /m.test(brief)&&!/book the dentist/.test(brief)&&/Calendar and email aren’t connected yet/.test(brief)&&ms<5000);}
        await command('Stop the reminder to review my week');await command('Stop my briefing schedule');}
      // A page watch, end to end against a page served on this PC: saved, baseline fetched, a real change reported, then stopped (CAT-A190).
      {let page='<html><body><h1>Prices</h1><p>Coffee costs 3 euros.</p></body></html>';const server=require('node:http').createServer((req,res)=>{res.writeHead(200,{'content-type':'text/html; charset=utf-8'});res.end(page);});
        await new Promise(r=>server.listen(0,'127.0.0.1',r));const url=`http://127.0.0.1:${server.address().port}/prices`;let saved=null,baseline=false,reported='',stopped=false;
        try{await command(`Watch ${url} and tell me when it changes`);saved=(readProfile(dataPath())?.schedules||[]).find(x=>x.kind==='watch'&&x.url===url)||null;
          if(saved){await scheduleTick(new Date(saved.next+1000));baseline=/^[0-9a-f]{64}$/.test(db.watchState[saved.id]?.hash||'');
            page=page.replace('</p>','</p><p>Tea now costs 2 euros.</p>');const item=db.schedules.find(x=>x.id===saved.id);await scheduleTick(new Date(item.next+1000));
            reported=currentChat().messages.at(-1).text;}
          await command('Stop watching 127.0.0.1');stopped=!(readProfile(dataPath())?.schedules||[]).some(x=>x.kind==='watch');}
        finally{server.close();}
        assert('“Watch this page and tell me when it changes” saves the watch, notices a real change on the page, quotes it, and stops on request (CAT-A190) · '+(reported.split('\n')[0]||'no report').slice(0,120),
          !!saved&&saved.interval==='daily'&&baseline&&/^127\.0\.0\.1 changed\. New: .*Tea now costs 2 euros/.test(reported)&&stopped);}
      // Price watch (CAT-A249): baseline names the first price, a drop below the target is reported once, then stopped.
      {let page='<html><body><h1>Kettle</h1><p>Now €89.99</p></body></html>';const server=require('node:http').createServer((req,res)=>{res.writeHead(200,{'content-type':'text/html; charset=utf-8'});res.end(page);});
        await new Promise(r=>server.listen(0,'127.0.0.1',r));const url=`http://127.0.0.1:${server.address().port}/kettle`;let saved=null,first='',dropped='',again='',stopped=false;
        const newText=since=>currentChat().messages.filter(m=>m.role==='assistant'&&m.sequence>since).map(m=>m.text).join(' ');
        try{await command(`Watch ${url} and tell me when the price drops below 80`);saved=db.schedules.find(x=>x.kind==='watch'&&x.url===url)||null;
          if(saved){let since=currentChat().sequence||0;await scheduleTick(new Date(saved.next+1000));first=newText(since);
            page=page.replace('€89.99','€74.99');since=currentChat().sequence||0;let item=db.schedules.find(x=>x.id===saved.id);await scheduleTick(new Date(item.next+1000));dropped=newText(since);
            page=page.replace('€74.99','€72.00');since=currentChat().sequence||0;item=db.schedules.find(x=>x.id===saved.id);await scheduleTick(new Date(item.next+1000));again=newText(since);}
          await command('Stop watching 127.0.0.1');stopped=!db.schedules.some(x=>x.kind==='watch');}
        finally{server.close();}
        assert('Price watch: names the first price it found, tells once when it drops below the target, stays quiet while it stays low, and stops (CAT-A249) · '+dropped.split('\n')[0].slice(0,100),
          saved?.when?.op==='below'&&saved.when.value===80&&/the first price on the page is €89\.99/.test(first)&&/the price is €74\.99, below €80/.test(dropped)&&!/price is/.test(again)&&stopped);}
      // Speed (CAT-A330): a calendar that never answers must not hold up “what’s next?”; the answer says it is missing, and the next ask with a ready calendar is immediate.
      {const own=sources.defs.calendar,at=Date.now()+40*60000;let slow='',fast='',slowMs=0,fastMs=0;const last=()=>currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
        try{sources.forget('calendar');sources.defs.calendar={...own,load:()=>new Promise(()=>{})};let from=Date.now();await command('Tolby, what’s next?');slowMs=Date.now()-from;slow=last();
          sources.forget('calendar');sources.defs.calendar={...own,load:async()=>({connected:true,events:parseICS('BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:speed\r\nSUMMARY:Speed check\r\nDTSTART:'+new Date(at).toISOString().replace(/[-:]|\.\d+/g,'')+'\r\nDTEND:'+new Date(at+1800000).toISOString().replace(/[-:]|\.\d+/g,'')+'\r\nEND:VEVENT\r\nEND:VCALENDAR')})};
          sources.warm(['calendar']);await new Promise(r=>setTimeout(r,50));from=Date.now();await command('Tolby, what’s next?');fastMs=Date.now()-from;fast=last();}
        finally{sources.defs.calendar=own;sources.forget('calendar');}
        assert(`“What’s next?” never waits for a slow calendar and says it is missing; with the calendar warmed it answers at once (CAT-A330) · ${slowMs} ms hung, ${fastMs} ms warmed · ${slow.slice(0,60)} | ${fast.slice(0,60)}`,
          slowMs<2500&&/Your calendar didn’t answer in time/.test(slow)&&fastMs<1000&&fastMs<slowMs&&!/didn’t answer/.test(fast));}
      // A big calendar (CAT-A403): 2,000 events in named time zones, a tenth of them repeating for years, are read and searched without freezing the app.
      {const pad=x=>String(x).padStart(2,'0'),wall=t=>{const d=new Date(t);return `${d.getUTCFullYear()}${pad(d.getUTCMonth()+1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00`;},zones=['Europe/Athens','America/New_York','Europe/London','Asia/Tokyo'],now=Date.now(),list=['BEGIN:VCALENDAR'];
        for(let i=0;i<2000;i++){const at=Math.floor((now-(1900-i)*6*3600000)/900000)*900000,zone=zones[i%4];list.push('BEGIN:VEVENT','UID:big'+i,'SUMMARY:Big '+i,`DTSTART;TZID=${zone}:${wall(at)}`,`DTEND;TZID=${zone}:${wall(at+1800000)}`,...(i%10===0?['RRULE:FREQ='+(i%20?'WEEKLY':'DAILY')]:[]),'DESCRIPTION:'+'Agenda. '.repeat(30),'END:VEVENT');}
        const text=[...list,'END:VCALENDAR'].join('\r\n');let from=performance.now();const events=parseICS(text),readMs=Math.round(performance.now()-from);from=performance.now();const found=calendarEventsBetween(events,now,now+48*3600000),askMs=Math.round(performance.now()-from);
        assert(`A calendar with 2,000 events in four time zones is read and searched in a moment (CAT-A403) · read ${readMs} ms, searched ${askMs} ms · ${found.length} in the next two days`,events.length===2000&&found.length>=200&&readMs<1500&&askMs<500);}
      // Real commitments (CAT-A404): “What did I miss?” over a calendar with focus time, a called-off meeting and two real meetings that clash.
      {const own=sources.defs.calendar,level=db.settings.tolby,dismissed=db.settings.tolbyDismissed,stamp=min=>new Date(Math.floor(Date.now()/60000)*60000+min*60000).toISOString().replace(/[-:]|\.\d+/g,''),entry=(title,from,to,...more)=>['BEGIN:VEVENT','UID:'+title,'SUMMARY:'+title,'DTSTART:'+stamp(from),'DTEND:'+stamp(to),...more,'END:VEVENT'];let said='';
        const ics=['BEGIN:VCALENDAR',...entry('Zebra focus',20,200,'TRANSP:TRANSPARENT'),...entry('Canceled: Zebra sync',30,90),...entry('Zebra planning',60,180),...entry('Zebra bank call',120,135),'END:VCALENDAR'].join('\r\n');
        try{db.settings.tolby='suggest';db.settings.tolbyDismissed=[];sources.forget('calendar');sources.defs.calendar={...own,load:async()=>({connected:true,events:parseICS(ics)})};await command('What did I miss?');said=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';}
        finally{db.settings.tolby=level;db.settings.tolbyDismissed=dismissed;sources.defs.calendar=own;sources.forget('calendar');}
        assert('“What did I miss?” finds the real clash and ignores focus time and a called-off meeting (CAT-A404) · '+(said.split('\n').find(x=>/overlap/.test(x))||said).slice(0,150),/“Zebra planning” and “Zebra bank call” overlap/.test(said)&&!/Zebra focus|Zebra sync/.test(said));}
      // Your own reply (CAT-A405): a declined meeting is not a clash, and an unanswered invitation is pointed out. The owner comes from the link, as it does for a real one.
      {const own=sources.defs.calendar,cached=calendarCache,level=db.settings.tolby,dismissed=db.settings.tolbyDismissed,me='talby.check@example.com',link='https:'+'//calendar.google.com/calendar/ical/'+encodeURIComponent(me)+'/private-0/basic.ics',stamp=min=>new Date(Math.floor(Date.now()/60000)*60000+min*60000).toISOString().replace(/[-:]|\.\d+/g,''),entry=(title,from,to,reply)=>['BEGIN:VEVENT','UID:'+title,'SUMMARY:'+title,'DTSTART:'+stamp(from),'DTEND:'+stamp(to),'ATTENDEE;PARTSTAT='+reply+':mailto:'+me,'ATTENDEE;PARTSTAT=DECLINED:mailto:someone@example.com','END:VEVENT'];let said='';
        const ics=['BEGIN:VCALENDAR',...entry('Heron review',60,120,'ACCEPTED'),...entry('Heron social',70,130,'DECLINED'),...entry('Heron budget',300,330,'NEEDS-ACTION'),'END:VCALENDAR'].join('\r\n');
        try{db.settings.tolby='suggest';db.settings.tolbyDismissed=[];sources.forget('calendar');sources.defs.calendar={...own,load:async()=>{keepCalendar(link,ics);return {connected:true,events:readCalendar(ics)};}};await command('What did I miss?');said=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';}
        finally{db.settings.tolby=level;db.settings.tolbyDismissed=dismissed;sources.defs.calendar=own;calendarCache=cached;sources.forget('calendar');}
        assert('“What did I miss?” leaves out a meeting you declined and points out an invitation you have not answered (CAT-A405) · '+(said.split('\n').find(x=>/answered/.test(x))||said).slice(0,150),/not answered the invitation to “Heron budget”/.test(said)&&/“Heron review” starts/.test(said)&&!/Heron social|overlap/.test(said));}
      // Everyday words (CAT-A406): typed as people say them, without Tolby's name.
      {const quiet=db.settings.tolbyQuietUntil,level=db.settings.tolby,kept=db.schedules,last=()=>currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';let next='',calm='',until=0,rule=null,took=0;
        try{db.settings.tolby='suggest';const from=performance.now();await command('What’s next?');took=Math.round(performance.now()-from);next=last();await command('Leave me alone for an hour');calm=last();until=db.settings.tolbyQuietUntil;await command('You can talk again');
          db.schedules=[{id:'smoke-brief',text:'Tolby morning brief',rule:{freq:'weekdays',time:'08:00'},next:Date.now()+86400000,createdAt:Date.now()}];await command('Move my morning brief to 9');rule=db.schedules.find(x=>x.text==='Tolby morning brief')?.rule;}
        finally{persistField('schedules',kept);persistField('settings',{...db.settings,tolby:level,tolbyQuietUntil:quiet});}
        assert('Everyday words reach Tolby without its name: “What’s next?”, “Leave me alone for an hour”, and “Move my morning brief to 9” keeps weekdays (CAT-A406) · '+took+' ms · '+next.slice(0,70)+' · '+calm.slice(0,70)+' · '+JSON.stringify(rule),
          /^(?:Next: |Nothing )/.test(next)&&Math.abs(until-Date.now()-3600000)<60000&&rule?.freq==='weekdays'&&rule?.time==='09:00');}
      // “Let me know when my download finishes” (CAT-A407): a real file grows, is renamed the way Chrome does it, and Talby says so; Tolby is off meanwhile.
      {const dir=path.join(app.getPath('userData'),'smoke-downloads'),was=downloadsDir,level=db.settings.tolby,last=()=>currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'',part=path.join(dir,'Heron film.mp4.crdownload');let going='',asked='',told='',late=0;
        try{fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'Old file.pdf'),'old');downloadsDir=()=>dir;db.settings.tolby='off';fs.writeFileSync(part,Buffer.alloc(2e6));
          const grow=setInterval(()=>{try{fs.appendFileSync(part,Buffer.alloc(3e5));}catch{}},100);
          await command('How’s my download going?');going=last();await command('Let me know when my download finishes');asked=last();clearInterval(grow);
          await new Promise(r=>setTimeout(r,300));fs.renameSync(part,path.join(dir,'Heron film.mp4'));const from=Date.now();
          while(Date.now()-from<15000&&!/^Download finished/.test(last()))await new Promise(r=>setTimeout(r,100));told=last();late=Date.now()-from;}
        finally{downloadAsk?.stop();downloadsDir=was;db.settings.tolby=level;try{fs.rmSync(dir,{recursive:true,force:true});}catch{}}
        assert('“Let me know when my download finishes” tells you when a real file is complete, and “How’s my download going?” says how fast it arrives (CAT-A407) · '+going.slice(0,80)+' · '+told.slice(0,70)+' · '+late+' ms',
          /“Heron film\.mp4”: \d+ MB so far, .* a second/.test(going)&&/^I’ll tell you the moment/.test(asked)&&/^Download finished: “Heron film\.mp4” \(\d+ MB\)\.$/.test(told));}
      // Saving with a long history (CAT-A402): a made-up profile of 100 conversations with 300 messages each, in its own file; the same bytes and the same check on disk, without rebuilding what did not change.
      {const {ProfileJson}=require('./core/profile-json.cjs'),file=path.join(app.getPath('userData'),'speed-probe.json'),big={settings:{n:0},timers:[],chats:Array.from({length:100},(_,c)=>({id:'p'+c,title:'Probe',messages:Array.from({length:300},(_,i)=>({id:c+'-'+i,role:i%2?'assistant':'user',time:i,text:i%2?'A typical answer with a few useful sentences in it. '.repeat(8):'What did I miss today?'}))}))};
        const middle=run=>{const t=[];for(let i=0;i<5;i++){const from=performance.now();run(i);t.push(performance.now()-from);}return Math.round(t.sort((x,y)=>x-y)[2]);};let ok=true,before=0,after=0;const w=new ProfileJson();
        try{before=middle(i=>{big.settings={n:i};atomicWrite(file,JSON.stringify(big));ok&&=readProfile(file).settings.n===i;});atomicWrite(file,w.bytes(big));w.saved();
          after=middle(i=>{big.settings={n:'x'+i};big.chats[0].messages[0].text='edit '+i;atomicWrite(file,w.bytes(big));w.saved();ok&&=w.onDisk('settings',fs.readFileSync(file))===JSON.stringify(big.settings);});ok&&=fs.readFileSync(file,'utf8')===JSON.stringify(big);}
        finally{try{fs.unlinkSync(file);}catch{}}
        assert(`Saving one change with 30,000 kept messages writes and checks the same file in less time (CAT-A402) · ${before} ms before, ${after} ms now`,ok&&after<before);}
      // Head start (CAT-A401): the real message box starts loading what a question needs before Enter; a Downloads folder that hangs cannot hold the answer up, and is named instead of being called fine.
      {const cal=sources.defs.calendar,down=sources.defs.downloads,level=db.settings.tolby;let loads=0,before=0,release=()=>{},ms=0,said='',quiet=-1;
        const pause=t=>new Promise(r=>setTimeout(r,t)),box=script=>main.webContents.executeJavaScript(script);
        try{sources.forget('calendar');sources.defs.calendar={...cal,load:async()=>{loads++;return {connected:false,events:null};}};
          await box("{const c=document.getElementById('command');c.value='Open Notepad';c.dispatchEvent(new Event('input',{bubbles:true}));}");await pause(500);quiet=loads;await box("{const c=document.getElementById('command');c.value='Tolby, what’s next?';c.dispatchEvent(new Event('input',{bubbles:true}));}");for(let w=0;w<30&&!loads;w++)await pause(50);before=loads;await box("{const c=document.getElementById('command');c.value='';c.dispatchEvent(new Event('input',{bubbles:true}));}");
          sources.forget('downloads');sources.defs.downloads={...down,load:()=>new Promise(r=>{release=r;})};
          const from=Date.now();await command('What did I miss?');ms=Date.now()-from;said=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';}
        finally{release(null);await pause(20);sources.defs.calendar=cal;sources.defs.downloads=down;sources.forget('calendar');sources.forget('downloads');db.settings.tolby=level;}
        assert(`Typing a question starts loading its answer before Enter, other words load nothing, and a hanging Downloads folder is named instead of waited for (CAT-A401) · ${quiet} then ${before} loads before Enter, ${ms} ms · ${said.replace(/\n/g,' ').slice(-110)}`,
          quiet===0&&before===1&&ms<2700&&/Your Downloads folder didn’t answer in time/.test(said)&&!/Downloads look fine/.test(said));}
      // Followed topic (CAT-A309): silent on a single-source story, one message when a second outlet carries it, quiet after, holds during quiet time, stops.
      {const H=3600000,item=(title,source,h)=>`<item><title>${title} - ${source}</title><link>https://news.example.com/${encodeURIComponent(source)}</link><pubDate>${new Date(Date.now()-h*H).toUTCString()}</pubDate><source url="https://${source.toLowerCase()}.example.com">${source}</source></item>`;
        const old=['opens a museum in Lisbon','hires a new finance chief','sells its old factory building','sponsors the winter marathon','publishes yearly safety figures','moves its office to Bristol','wins a design award in Oslo'].map((x,i)=>item('Zebrakite '+x,'Paper'+i,20+i));
        let feed=[...old],asked='';const server=require('node:http').createServer((req,res)=>{asked=decodeURIComponent(req.url);res.writeHead(200,{'content-type':'application/rss+xml; charset=utf-8'});res.end('<rss version="2.0"><channel>'+feed.join('')+'</channel></rss>');});
        await new Promise(r=>server.listen(0,'127.0.0.1',r));topicFeedFor=topic=>`http://127.0.0.1:${server.address().port}/?q=${encodeURIComponent(topic)}`;
        let saved=null,start='',solo='x',held='x',hit='',again='x',waiting='',stopped=false;const newText=since=>currentChat().messages.filter(m=>m.role==='assistant'&&m.sequence>since).map(m=>m.text).join(' ');
        const look=async()=>{const since=currentChat().sequence||0,it=db.schedules.find(x=>x.id===saved.id);await scheduleTick(new Date(it.next+1000));return newText(since);};
        try{await command('Follow news about Zebrakite');saved=db.schedules.find(x=>x.kind==='topic')||null;
          if(saved){start=await look();feed.push(item('Zebrakite recalls electric scooters after battery fires','Reuters',2));solo=await look();
            await command('Tolby, what’s waiting?');waiting=currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';
            feed.push(item('Battery fires force Zebrakite scooter recall across Europe','BBC',1));
            await command('Tolby, quiet for 2 hours');held=await look();await command('Tolby, you can talk again');hit=await look();again=await look();}
          await command('Stop following Zebrakite');stopped=!db.schedules.some(x=>x.kind==='topic')&&(!saved||!db.watchState[saved.id]);}
        finally{topicFeedFor=null;server.close();}
        assert('“Follow news about …”: stays silent on a single-source story, tells once when a second outlet carries it, waits for quiet time, and stops (CAT-A309) · '+hit.slice(0,140).replace(/\n/g,' '),
          saved?.topic==='Zebrakite'&&/\?q=Zebrakite$/.test(asked)&&/^Following Zebrakite\./.test(start)&&solo===''&&/Waiting for a second outlet:/.test(waiting)&&/recalls electric scooters/.test(waiting)&&held===''&&/^News on Zebrakite, which you follow:\n1\. \[[^\]]*recall/.test(hit)&&/✓ 2 outlets/.test(hit)&&again===''&&stopped);}
      // Phrase watch (CAT-A291): tells once when the page newly mentions the words, quoting the sentence; quiet while it stays.
      {let page='<html><body><h1>Kettle</h1><p>Sold out for now.</p></body></html>';const server=require('node:http').createServer((req,res)=>{res.writeHead(200,{'content-type':'text/html; charset=utf-8'});res.end(page);});
        await new Promise(r=>server.listen(0,'127.0.0.1',r));const url=`http://127.0.0.1:${server.address().port}/kettle`;let saved=null,first='',hit='',again='',stopped=false;
        const newText=since=>currentChat().messages.filter(m=>m.role==='assistant'&&m.sequence>since).map(m=>m.text).join(' ');
        try{await command(`Watch ${url} and tell me when it mentions back in stock`);saved=db.schedules.find(x=>x.kind==='watch'&&x.url===url)||null;
          if(saved){let since=currentChat().sequence||0;await scheduleTick(new Date(saved.next+1000));first=newText(since);
            page=page.replace('Sold out for now.','The zebra kettle is back in stock today.');since=currentChat().sequence||0;let item=db.schedules.find(x=>x.id===saved.id);await scheduleTick(new Date(item.next+1000));hit=newText(since);
            since=currentChat().sequence||0;item=db.schedules.find(x=>x.id===saved.id);await scheduleTick(new Date(item.next+1000));again=newText(since);}
          await command('Stop watching 127.0.0.1');stopped=!db.schedules.some(x=>x.kind==='watch');}
        finally{server.close();}
        assert('Phrase watch: says it is not there yet, tells once with the sentence when it appears, stays quiet after, and stops (CAT-A291) · '+hit.slice(0,100),
          saved?.when?.op==='mentions'&&/doesn’t mention “back in stock” yet/.test(first)&&/now mentions “back in stock”: “[^”]*The zebra kettle is back in stock today\.”/.test(hit)&&!/mentions/.test(again)&&stopped);}
      // Folder watch (CAT-A250): a new file in Downloads is reported once by name; a partial download is ignored.
      {const dir=app.getPath('downloads'),stamp=Date.now(),done=path.join(dir,`talby-smoke-${stamp}.pdf`),partial=path.join(dir,`talby-smoke-${stamp}.zip.crdownload`);let saved=null,reported='',stopped=false;
        const newText=since=>currentChat().messages.filter(m=>m.role==='assistant'&&m.sequence>since).map(m=>m.text).join(' ');
        try{await fs.promises.mkdir(dir,{recursive:true});await command('Tell me when a new file appears in Downloads');saved=db.schedules.find(x=>x.kind==='folder')||null;
          if(saved){await scheduleTick(new Date(saved.next+1000));await fs.promises.writeFile(done,'%PDF-1.4 smoke');await fs.promises.writeFile(partial,'x');
            const since=currentChat().sequence||0,item=db.schedules.find(x=>x.id===saved.id);await scheduleTick(new Date(item.next+1000));reported=newText(since);}
          await command('Stop watching Downloads');stopped=!db.schedules.some(x=>x.kind==='folder');}
        finally{await fs.promises.rm(done,{force:true});await fs.promises.rm(partial,{force:true});}
        assert('Folder watch: “Tell me when a new file appears in Downloads” reports a new file by name once, ignores a partial download, and stops (CAT-A250) · '+reported.slice(0,100),
          !!saved&&new RegExp(`^Downloads changed\\. New: “talby-smoke-${stamp}\\.pdf”\\.$`).test(reported)&&!/crdownload/.test(reported)&&stopped);}
      {const begun=performance.now();await command('What does ephemeral mean?');const ms=Math.round(performance.now()-begun),said=currentChat().messages.at(-1).text;
        assert('“What does ephemeral mean?” answers from Wiktionary without waiting for an AI, with the source (CAT-A054) · '+ms+' ms · '+said.split('\n').slice(0,2).join(' ').slice(0,110),
          /^\*\*ephemeral\*\*\n\*adjective\*: /.test(said)&&/Source: Wiktionary/.test(said)&&ms<5000);}
      // Browser history and bookmarks, read through the real sqlite and JSON readers from a stand-in Chrome profile (CAT-A119, CAT-A120).
      {const fake=fs.mkdtempSync(path.join(app.getPath('temp'),'talby-browsers-')),profile=path.join(fake,'Google','Chrome','User Data','Default');fs.mkdirSync(profile,{recursive:true});
        const {DatabaseSync}=require('node:sqlite');const store=new DatabaseSync(path.join(profile,'History'));const visited=ms=>BigInt(ms)*1000n+11644473600000000n;
        try{store.exec('CREATE TABLE urls(id INTEGER PRIMARY KEY,url LONGVARCHAR,title LONGVARCHAR,visit_count INTEGER DEFAULT 0 NOT NULL,typed_count INTEGER DEFAULT 0 NOT NULL,last_visit_time INTEGER NOT NULL,hidden INTEGER DEFAULT 0 NOT NULL)');
          const add=store.prepare('INSERT INTO urls(url,title,visit_count,last_visit_time,hidden) VALUES(?,?,?,?,0)');
          add.run('https://www.electronjs.org/blog/electron-45-0','Electron 45 release notes',3,visited(Date.now()-2*86400000));
          add.run('https://www.electronjs.org/docs/latest/api/browser-window','BrowserWindow | Electron',2,visited(Date.now()-3*86400000));
          add.run('https://open-meteo.com/','Free weather API',1,visited(Date.now()-86400000));}finally{store.close();}
        fs.writeFileSync(path.join(profile,'Bookmarks'),JSON.stringify({roots:{bookmark_bar:{type:'folder',name:'Bookmarks bar',children:[{type:'folder',name:'Design',children:[{type:'url',name:'Type scale references',url:'https://typescale.com/'}]},{type:'url',name:'Pasta recipes',url:'https://www.example.org/pasta'}]},other:{type:'folder',name:'Other bookmarks',children:[]}}}));
        const saved=process.env.LOCALAPPDATA;let history='',marks='';
        try{process.env.LOCALAPPDATA=fake;await command('Find the website I visited last week about Electron');history=currentChat().messages.at(-1).text;
          await command('Find my saved design references.');marks=currentChat().messages.at(-1).text;}
        finally{process.env.LOCALAPPDATA=saved;fs.rmSync(fake,{recursive:true,force:true});}
        assert('“Find the website I visited last week about Electron” reads real Chrome history and lists only the matching pages (CAT-A119) · '+(history.split('\n')[0]||'').slice(0,90),
          /^2 pages you visited .* match “electron”/.test(history)&&/\]\(https:\/\/www\.electronjs\.org\/blog\/electron-45-0\)/.test(history)&&/\]\(https:\/\/www\.electronjs\.org\/docs\/latest\/api\/browser-window\)/.test(history)&&!/open-meteo/.test(history));
        assert('“Find my saved design references” searches real Chrome bookmarks, folders included, and opens nothing (CAT-A120) · '+(marks.split('\n')[0]||'').slice(0,90),
          /^One bookmark matches “design references”/.test(marks)&&marks.includes('typescale.com · Design')&&!/pasta/i.test(marks));}
      {const begun=performance.now();await command('Research the electric scooter market and produce a detailed report with evidence');const took=((performance.now()-begun)/1000).toFixed(1);const said=currentChat().messages.at(-1).text,name=/Talby reports › ([^(]+?\.md) \(/.exec(said)?.[1];
        let saved='';try{saved=fs.readFileSync(path.join(app.getPath('userData'),'smoke-reports',name||'-'),'utf8');}catch{}
        assert('“Research the electric scooter market and produce a detailed report with evidence” saves a cited report on that market from live Wikipedia sources (CAT-A184) · '+took+' s · '+(/without AI/.test(said.split('\n')[0])?'without AI':'AI-written')+' · '+said.split('\n')[0].slice(0,120),
          !!name&&/electric scooter/i.test(said.split('\n')[0])&&/\[1\]/.test(saved)&&/^1\. \[[^\]]+\]\(https:\/\/en\.wikipedia\.org\/wiki\/[^)\s]+\)/m.test(saved));}
      {await command('How much battery do I have?');const said=currentChat().messages.at(-1).text;
        assert('“How much battery do I have?” answers from Windows’ own power status (CAT-A039) · '+said.slice(0,100),/^This computer has no battery|^Windows did not report a battery level|\d{1,3}%/.test(said));}
      {await command('Turn on dark mode');await command('Is dark mode on?');const on=currentChat().messages.at(-1).text;await command('Turn it off');const off=currentChat().messages.at(-1).text;await command('Is dark mode on?');const read=currentChat().messages.at(-1).text;
        assert('“Is dark mode on?” is read from Windows, and “Turn it off” right after changes that same thing (CAT-A384) · '+[on,off,read].map(t=>t.slice(0,40)).join(' / '),/^Dark mode is on\./.test(on)&&/^Dark mode is off\./.test(off)&&/^Dark mode is off\./.test(read));
        // Later, and for a while (CAT-A386): the timer check runs them by itself, and Windows is asked again afterwards.
        const settled=async(re,from)=>{for(let i=0;i<60;i++){const hit=currentChat().messages.filter((m,i,all)=>m.role==='assistant'&&i>all.findIndex(x=>x.id===from)&&re.test(m.text)).at(-1);if(hit)return hit.text;await new Promise(r=>setTimeout(r,250));}return '';};
        const lastId=()=>currentChat().messages.at(-1).id;
        await command('Turn on dark mode in two seconds');const promise=currentChat().messages.at(-1).text,waited=await settled(/^Dark mode is on\./,lastId());
        const before=lastId();await command('Turn off dark mode for two seconds');const back=await settled(/^Dark mode is on\./,before);await command('Turn off dark mode');
        assert('“Turn on dark mode in two seconds” happens by itself, and “for two seconds” is put back by itself (CAT-A386) · '+[promise,waited,back].map(t=>t.slice(0,45)).join(' / '),/^I’ll turn on dark mode in 2 s/.test(promise)&&!!waited&&!!back&&!db.timers.some(t=>t.run&&!t.fired));
        await command('Is Bluetooth on?');const radio=currentChat().messages.at(-1).text;await command('What’s the volume?');const sound=currentChat().messages.at(-1).text;
        assert('“Is Bluetooth on?” and “What’s the volume?” answer from Windows, also when the PC has neither (CAT-A384) · '+radio.slice(0,60)+' / '+sound.slice(0,60),/Bluetooth is (?:on|off)|This PC has no Bluetooth/.test(radio)&&/volume is at \d+%|sound is muted|doesn’t see any speakers/.test(sound));}
      // Small daily things (CAT-A391, CAT-A392): the drives as Windows lists them, and rings around the real pointer.
      {await command('Eject my USB stick');const none=currentChat().messages.at(-1).text;await command('Where’s my mouse?');const here=currentChat().messages.at(-1).text;let near=false,quiet=false;
        for(let i=0;i<30&&!near;i++){await new Promise(r=>setTimeout(r,50));const ring=mouseRing;if(!ring||ring.isDestroyed()||!ring.isVisible())continue;const b=ring.getBounds(),p=screen.getCursorScreenPoint();near=Math.hypot(b.x+b.width/2-p.x,b.y+b.height/2-p.y)<=8;quiet=!ring.isFocused();}
        for(let i=0;i<40&&mouseRing;i++)await new Promise(r=>setTimeout(r,150));
        assert('“Eject my USB stick” asks Windows for its drives, and “Where’s my mouse?” puts rings around the real pointer that go away by themselves (CAT-A391, CAT-A392) · '+none.slice(0,60)+' / '+here+' / around the pointer '+near,/I don’t see a USB stick|safe to take out|Which one\?|couldn’t eject/.test(none)&&near&&quiet&&!mouseRing);}
      // Rules (CAT-A389): one that runs once after a timer, and one that notices a real window opening.
      {const wait=async(re,from)=>{for(let i=0;i<60;i++){const all=currentChat().messages,at=all.findIndex(m=>m.id===from),hit=all.slice(at+1).find(m=>m.role==='assistant'&&re.test(m.text));if(hit)return hit.text;await new Promise(r=>setTimeout(r,250));}return '';},last=()=>currentChat().messages.at(-1);
        await command('Turn off dark mode');await command('When the timer ends, turn on dark mode');const promised=last().text;await command('Set a timer for 2 seconds');const ran=await wait(/^Dark mode is on\./,last().id),used=rulesOf().length;await command('Turn off dark mode');
        await command('Tell me when Notepad opens');const asked=last().text,from=last().id;await new Promise(r=>setTimeout(r,1500));await command('Open Notepad');const told=await wait(/^Notepad is open now\.|^Microsoft Notepad is open now\./,from);
        await command('Whenever I open Calculator, mute');await command('Show my rules');const list=last().text;await command('Delete rule 1');const gone=last().text,left=rulesOf().length;await command('Undo that');const again=rulesOf().length;await command('Delete all my rules');
        await command('When I unplug the charger, turn on dark mode');const cable=last().text;if(rulesOf().length)await command('Delete all my rules');
        assert('“When the timer ends, turn on dark mode” runs once by itself, “Tell me when Notepad opens” notices the real window, and rules can be listed, deleted and brought back (CAT-A389) · '+[promised,ran,asked,told,list,gone,cable].map(t=>t.slice(0,55)).join(' / '),
          /^When the timer ends, I’ll turn on dark mode\./.test(promised)&&!!ran&&used===0&&!!told&&/^You have one rule:/.test(list)&&/^Deleted: every time/.test(gone)&&left===0&&again===1&&/no battery|Every time you unplug/.test(cable)&&!rulesOf().length&&!ruleTimer);}
      // Who uses the camera (CAT-A397): this machine has none, so the note Windows would write for Zoom is written here and
      // read back through Windows' own tool. The key is removed again.
      {const reg=(...args)=>require('./core/pc-info.cjs').runTool('reg.exe',args),key='HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\webcam\\NonPackaged\\C:#TalbySmoke#Zoom.exe';
        const note=(name,ms)=>reg('add',key,'/v',name,'/t','REG_QWORD','/d',ms?String((BigInt(ms)+11644473600000n)*10000n):'0','/f'),last=()=>currentChat().messages.at(-1).text;let before='',promised='',told='',now='',after='';
        try{await command('Is anyone using my camera?');before=last();await command('Tell me when an app uses my camera');promised=last();const from=currentChat().messages.at(-1).id;await new Promise(r=>setTimeout(r,2500));
          await note('LastUsedTimeStart',Date.now());await note('LastUsedTimeStop',0);
          for(let i=0;i<60&&!told;i++){await new Promise(r=>setTimeout(r,250));const all=currentChat().messages,at=all.findIndex(m=>m.id===from);told=all.slice(at+1).find(m=>/started using your camera/.test(m.text))?.text||'';}
          await command('Is anyone using my camera?');now=last();await note('LastUsedTimeStop',Date.now());await command('Who used my camera last?');after=last();
        }finally{await reg('delete',key,'/f').catch(()=>{});if(rulesOf().length)await command('Delete all my rules');}
        assert('“Is anyone using my camera?” reads Windows’ own note, and “Tell me when an app uses my camera” says it by name within seconds (CAT-A397) · '+[before,promised,told,now,after].map(t=>t.slice(0,70)).join(' / '),
          /^No\. Windows sees no app using your camera/.test(before)&&/^Every time an app uses your camera, I’ll tell you\./.test(promised)&&/^Zoom just started using your camera\./.test(told)&&/^Zoom is using your camera right now, since \d/.test(now)&&/^No\..* Zoom was the last, today at \d/.test(after));}
      // Time at the desk (CAT-A398): counted from Windows' own idle clock.
      {const last=()=>currentChat().messages.at(-1).text;await command('How long have I been working?');const now=last();await command('Remind me to take a break every hour');const asked=last(),kept=rulesOf().find(r=>r.on==='desk');
        await command('Delete all my rules');assert('“How long have I been working?” counts real time at the PC, and “Remind me to take a break every hour” keeps a rule about that time (CAT-A398) · '+[now,asked].map(t=>t.slice(0,80)).join(' / '),/^(?:You just got here\.|You’ve been at it for )/.test(now)&&/^I’ll tell you to take a break after every hour you really work\./.test(asked)&&kept?.at===60);}
      // There when the PC starts (CAT-A400): Windows' own start-up list is written, read back and cleaned again.
      {const last=()=>currentChat().messages.at(-1).text,run=()=>require('./core/pc-info.cjs').runTool('reg.exe',['query','HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run','/v','Talby self-test']).catch(()=>'');let on='',entry='',asked='',off='',after='',promised='',hit=0;
        try{await command('Start with Windows');on=last();entry=await run();await command('Do you start with Windows?');asked=last();await command('Don’t start with Windows');off=last();after=await run();
          await command('When I’m away for 10 minutes, turn on dark mode');promised=last();const rules=rulesOf();hit=ruleWatch.away(rules,9*60000).length*100+ruleWatch.away(rules,11*60000).length*10+ruleWatch.away(rules,12*60000).length;
        }finally{app.setLoginItemSettings({openAtLogin:false,path:process.execPath,args:['--at-login'],name:'Talby self-test'});if(rulesOf().length)await command('Delete all my rules');}
        assert('“Start with Windows” writes Windows’ own start-up list, “Don’t start with Windows” clears it, and “When I’m away for 10 minutes, …” acts once per absence (CAT-A400) · '+[on,asked,off,promised].map(t=>t.slice(0,60)).join(' / '),/^From now on I start with Windows/.test(on)&&/--at-login/.test(entry)&&/^Yes\. I start with Windows/.test(asked)&&/^I won’t start/.test(off)&&!after&&/^Every time you’ve been away for 10 minutes, I’ll turn on dark mode/.test(promised)&&hit===10);}
      // A rule firing while Talby is busy waits its turn (CAT-A447).
      // Only what may run unattended is used (dark mode off): the check is about waiting.
      // The smoke chat is at its message cap, so replies are told apart by id, not counted.
      {const kept=runningSource,said=()=>currentChat().messages.at(-1)?.id;commandPending=true;runningSource='text';const before=said(),turn=command('Turn off dark mode',{source:'schedule',later:true}).then(()=>'ran',error=>error.message);
        await new Promise(r=>setTimeout(r,600));const early=said();commandPending=false;runningSource=kept;const got=await turn,after=said();
        assert('A rule that fires while Talby is busy waits its turn and then runs (CAT-A447) · '+got,early===before&&got==='ran'&&after!==before);}
      // Rules with a clock (CAT-A411), "do that every morning" (CAT-A412) and the real radio script (CAT-A414).
      {const last=()=>currentChat().messages.at(-1).text;let promised='',list='',taught='',ran=0,twice=0,first=0,said='',radio=null;
        // A rule that ran by itself may still be finishing: a command then is refused as busy.
        const free=async()=>{for(let i=0;i<80&&(commandPending||runtime.controller);i++)await new Promise(r=>setTimeout(r,250));};
        try{await free();await command('Turn off dark mode');await command('Turn on dark mode every weekday at 9');promised=last();
          // The next weekday at a minute past nine, without waiting for it.
          const day=new Date();do day.setDate(day.getDate()+1);while([0,6].includes(day.getDay()));day.setHours(9,1,0,0);const from=currentChat().messages.at(-1).id;
          ran=clockRules(day,true).length;twice=clockRules(day,true).length;
          for(let i=0;i<60&&!said;i++){await new Promise(r=>setTimeout(r,250));const all=currentChat().messages,at=all.findIndex(m=>m.id===from);said=all.slice(at+1).find(m=>m.role==='assistant'&&/dark mode/i.test(m.text))?.text||'';}
          await free();await command('Turn off dark mode');await command('Do that every morning');taught=last();await command('Show my rules');list=last();
          day.setDate(day.getDate()+7);day.setHours(7,30,0,0);first=clockRules(day,false).length*10+clockRules(day,true).length;
          for(let i=0;i<40&&(ruleWatch.waiting.length||commandPending);i++)await new Promise(r=>setTimeout(r,250));
          radio=await require('./core/radios.cjs').restartRadio('wifi');
        }finally{if(rulesOf().length)await command('Delete all my rules');await command('Turn off dark mode');}
        assert('“Turn on dark mode every weekday at 9” runs once on its day, “Do that every morning” waits until somebody is there, and “Restart my Wi-Fi” asks the real radio (CAT-A411, A412, A414) · '+[promised,said,taught,radio?.message||radio?.why||''].map(t=>t.slice(0,80)).join(' / '),
          /^Every weekday at 09:00, I’ll turn on dark mode, starting /.test(promised)&&ran===1&&twice===0&&/dark mode/i.test(said)&&/^Every day, when you first use your PC, I’ll turn off dark mode/.test(taught)&&/1\. Every weekday at 09:00: turn on dark mode\n2\. Every day, when you first use your PC: turn off dark mode/.test(list)&&first===1&&/off and on again|was off|no Wi-Fi radio|doesn’t let apps/.test(radio?.message||radio?.why||''));}
      // Headphones and Bluetooth devices (CAT-A416): Windows' own device list, also on a PC that has none.
      {const last=()=>currentChat().messages.at(-1).text;await command('Are my headphones connected?');const ears=last();await command('What’s connected over Bluetooth?');const near=last();
        assert('“Are my headphones connected?” and “What’s connected over Bluetooth?” answer from Windows’ own lists (CAT-A416) · '+[ears,near].map(t=>t.slice(0,90)).join(' / '),/^(?:Yes\. Your sound plays through |Yes, |No\. |No, Windows doesn’t see any headphones right now\.)/.test(ears)&&/^(?:Connected over Bluetooth: |Nothing is (?:connected|paired))/.test(near));}
      // "Join my meeting" (CAT-A415): the link comes out of a calendar file; in the self-test nothing is opened.
      {const last=()=>currentChat().messages.at(-1).text,kept={file:calendarFile,cache:calendarCache},link='https://calendar.google.com/calendar/ical/self%40test.example/private-x/basic.ics',now=Date.now(),utc=ms=>new Date(ms).toISOString().replace(/[-:]|\.\d+/g,'');
        const event=(uid,title,from,to,more)=>`BEGIN:VEVENT\r\nUID:${uid}\r\nSUMMARY:${title}\r\nDTSTART:${utc(from)}\r\nDTEND:${utc(to)}\r\n${more}\r\nEND:VEVENT\r\n`;let joined='',early='',quiet=false,over='';
        try{calendarFile={read:async()=>link,write:async()=>{}};calendarCache={at:Date.now(),url:link,events:null,text:'BEGIN:VCALENDAR\r\n'+event('a','Long workshop',now-3*3600000,now+3600000,'LOCATION:https://meet.google.com/abc-defg-hij')+event('b','Design review',now+4*60000,now+34*60000,'DESCRIPTION:Dial in or join\\nhttps://us02web.zoom.us/j/123456789?pwd=x\\nSee https://example.com/j/1')+event('c','Retro',now+5*3600000,now+6*3600000,'LOCATION:https://meet.google.com/abc-defg-hij')+'END:VCALENDAR'};
          await command('Join my meeting');joined=last();quiet=situations.silent(db.settings.situation);await command('The call’s over');over=last();await command('Join the retro');early=last();
        }finally{calendarFile=kept.file;calendarCache=kept.cache;if(db.settings.situation)await endSituation();}
        assert('“Join my meeting” picks the one about to start, by its Zoom link, and goes quiet until it ends (CAT-A415) · '+[joined,over,early].map(t=>t.slice(0,90)).join(' / '),/^Opening Design review in Zoom; it starts in [345] minutes\./.test(joined)&&/until \d\d:\d\d/.test(joined)&&quiet&&/^Your next meeting is Retro at /.test(early));}
      // Settings by their symptom (CAT-A419): the real Windows settings are changed, read back and put back as they were.
      if(systemHost?.available){const last=()=>currentChat().messages.at(-1).text,read=async name=>(await systemHost.call({action:'setting',name},{timeout:5000}).catch(error=>({value:error.message})))?.value,names=['mouse-speed','mouse-swap','taskbar-hide','desktop-icons','file-endings','hidden-files','sticky-keys','taskbar-left','screen-turn'],was={},said=[];let slower=0,back=0,shown=0;const off=[];
        for(const n of names)was[n]=await read(n);
        try{await command('My mouse is too fast');said.push(last());slower=await read('mouse-speed');await command('Undo');said.push(last());back=await read('mouse-speed');
          await command('My screen is upside down');said.push(last());
          for(const [ask,name] of [['Show file extensions','file-endings'],['Show hidden files','hidden-files'],['Hide the taskbar','taskbar-hide'],['Hide my desktop icons','desktop-icons'],['Turn off sticky keys','sticky-keys'],['Move the start menu to the left','taskbar-left'],['Swap my mouse buttons','mouse-swap']]){
            const from=await read(name);await command(ask).catch(error=>{off.push(name+': '+error.message);});const to=await read(name);if(to===from&&!off.some(x=>x.startsWith(name))&&!/already/.test(last()))off.push(name+' stayed '+to);else shown++;said.push(last());}
        }finally{for(const n of names)if(Number.isInteger(was[n])&&await read(n)!==was[n])await systemHost.call({action:'setting',name:n,value:was[n]},{timeout:5000}).catch(error=>off.push(n+' not restored: '+error.message));}
        const after=[];for(const n of names)after.push(await read(n));
        assert('“My mouse is too fast” slows the real pointer and “Undo” puts it back; file endings, hidden files, taskbar, desktop icons, Sticky Keys and mouse buttons change and are restored (CAT-A419) · '+[JSON.stringify(was),off.join('; '),...said.map(t=>t.slice(0,45))].join(' / '),Number.isInteger(was['mouse-speed'])&&slower<was['mouse-speed']&&back===was['mouse-speed']&&!off.length&&shown===7&&names.every((n,i)=>after[i]===was[n]));}
      // What is really wrong (CAT-A440): a program that works hard is found by name, and Windows' own answers are read.
      if(systemHost?.available){const last=()=>currentChat().messages.at(-1).text,ask=async t=>{const at=Date.now();await command(t).catch(error=>error);return {text:last(),ms:Date.now()-at};},said={};let work=null;
        try{work=require('node:child_process').spawn('powershell.exe',['-NoProfile','-NonInteractive','-Command','$t=[Diagnostics.Stopwatch]::StartNew();while($t.Elapsed.TotalSeconds -lt 25){}'],{windowsHide:true,stdio:'ignore'});await new Promise(r=>setTimeout(r,2500));
          said.hot=await ask('My laptop is so loud');}finally{work?.kill();}
        for(const [k,t] of [['mic','Nobody can hear me'],['full','My disk is full'],['drain','My battery drains fast'],['safe','Is my computer safe?']])said[k]=await ask(t);
        const bin=await systemHost.call({action:'bin'},{timeout:5000}).catch(error=>({error:error.message}));
        assert('“My laptop is so loud” names the program at work; “Nobody can hear me”, “My disk is full”, “My battery drains fast” and “Is my computer safe?” are answered by Windows (CAT-A440) · bin '+JSON.stringify(bin)+' · '+Object.entries(said).map(([k,v])=>`${k} ${v.ms} ms: ${v.text.slice(0,110)}`).join(' / '),
          /power ?shell/i.test(said.hot.text)&&said.hot.ms<6000&&/^(?:Windows doesn’t see any microphone|.+ (?:is|was) (?:on|muted|turned))/.test(said.mic.text)&&/(?:left out of|It isn’t full)/.test(said.full.text)&&Number.isFinite(bin.size)&&/battery|power/.test(said.drain.text)&&/^(?:Yes\.|Mostly|Not fully|.+ protects this PC|Windows didn’t share)/.test(said.safe.text));}
      // Windows' own scanner (CAT-A442): a harmless file, and the standard harmless test file when the workflow made one.
      if(process.platform==='win32'){const last=()=>currentChat().messages.at(-1).text,kept=downloadsDir,dir=path.join(app.getPath('userData'),'scan-check');fs.mkdirSync(dir,{recursive:true});let clean='',bad='',ms=0,raw={code:'none',out:''};
        const settle=async()=>{for(let i=0;i<240&&virusScan?.active;i++)await new Promise(r=>setTimeout(r,250));await new Promise(r=>setTimeout(r,50));return last();};
        try{downloadsDir=()=>dir;fs.writeFileSync(path.join(dir,'holiday plan.txt'),'Pack the sunscreen.');
          // A real file on disk: in the installed app Talby’s own code sits inside app.asar, which the scanner can’t open.
          raw=await require('./core/virus-scan.cjs').runScanner(['-Scan','-ScanType','3','-File',path.join(dir,'holiday plan.txt'),'-DisableRemediation']).catch(error=>({code:'none',out:error.message}));
          const at=Date.now();await command('Is the file I just downloaded safe?');clean=await settle();ms=Date.now()-at;
          const test=process.env.TALBY_SCAN_TEST;if(test&&fs.existsSync(test)){downloadsDir=()=>path.dirname(test);await command('Is the file I just downloaded safe?');bad=await settle();}
        }finally{downloadsDir=kept;}
        assert('“Is the file I just downloaded safe?” asks Windows’ own scanner, and says it plainly when the scanner is off (CAT-A442) · scanner '+raw.code+' '+raw.out.replace(/\s+/g,' ').slice(-160)+' · '+[ms+' ms',clean,bad].join(' / '),raw.code===0?/^“holiday plan\.txt” looks clean/.test(clean)&&(!bad||/^Don’t open/.test(bad)):/^Windows’ virus scanner didn’t answer/.test(clean));}
      // One window stays and the rest come back (CAT-A441), on the real desktop.
      if(systemHost?.available){const last=()=>currentChat().messages.at(-1).text,list=async()=>((await systemHost.call({action:'apps'},{timeout:5000}).catch(()=>null))?.windows||[]).filter(w=>w.pid!==process.pid),small=w=>w.width<=200&&w.height<=40;let only='',back='',before=[],during=[],after=[];
        const names=l=>l.filter(w=>!small(w)).map(w=>w.app).sort();
        await command('Open Notepad').catch(()=>{});for(let i=0;i<20&&!(await list()).some(w=>/notepad/i.test(w.app));i++)await new Promise(r=>setTimeout(r,300));
        before=names(await list());await command('Close everything except Notepad').catch(error=>error);only=last();during=names(await list());await command('Bring them back').catch(error=>error);back=last();after=names(await list());
        const others=before.filter(a=>!/notepad/i.test(a)).length;
        assert('“Close everything except Notepad” leaves Notepad and closes nothing, and “Bring them back” returns the rest (CAT-A441) · '+[before.join(' '),only,during.join(' '),back,after.join(' ')].join(' / '),before.some(a=>/notepad/i.test(a))&&during.length&&during.every(a=>/notepad/i.test(a))&&(others?/closed nothing/.test(only)&&/back\.$/.test(back):/already/.test(only))&&after.join()===before.join());}
      // Reminders tied to a moment (CAT-A418): a short answer, coming back, a meeting that moves, and the document in front.
      {const last=()=>currentChat().messages.at(-1).text,kept={file:calendarFile,cache:calendarCache,timers:db.timers},link='https://calendar.google.com/calendar/ical/self%40test.example/private-x/basic.ics',now=Math.floor(Date.now()/60000)*60000,utc=ms=>new Date(ms).toISOString().replace(/[-:]|\.\d+/g,'');
        const feed=from=>({at:Date.now(),url:link,events:null,text:`BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:move\r\nSUMMARY:Budget\r\nDTSTART:${utc(from)}\r\nDTEND:${utc(from+3600000)}\r\nEND:VEVENT\r\nEND:VCALENDAR`});let asked='',set='',promised='',back='',meet='',followed='',named='',due=0,shift=0;
        try{await command('Remind me to call Alex');asked=last();await command('in twenty minutes');set=last();
          await command('Remind me when I get back to water the plants');promised=last();const from=currentChat().messages.at(-1).id;ruleWatch.leave();backLook();if(!/water/.test(rulesOf()[0]?.tell||''))promised+=' (gone too early)';hitRules(ruleWatch.back(rulesOf(),0));
          for(let i=0;i<40&&!back;i++){await new Promise(r=>setTimeout(r,250));const all=currentChat().messages,at=all.findIndex(m=>m.id===from);back=all.slice(at+1).find(m=>/^Welcome back/.test(m.text))?.text||'';}
          calendarFile={read:async()=>link,write:async()=>{}};calendarCache=feed(now+2*3600000);await command('Remind me ten minutes before my meeting to print the slides');meet=last();due=db.timers.at(-1)?.due||0;
          calendarCache=feed(now+3*3600000);await followMeetings();followed=last();shift=(db.timers.at(-1)?.due||0)-due;
          await command('Remind me about this tomorrow');named=db.timers.at(-1)?.label||'';
          // From 4 to 9 in the morning, 9 AM tomorrow is more than a day away and Talby asks for the time instead.
          if(new Date().getHours()<9&&/^What time tomorrow\?/.test(last()))named=last();
        }finally{calendarFile=kept.file;calendarCache=kept.cache;if(rulesOf().length)await command('Delete all my rules');saveTimers(kept.timers);save();broadcast();}
        assert('“Remind me to call Alex” takes “in twenty minutes” as the answer, “when I get back” waits for it, and a reminder follows its meeting when that moves (CAT-A418) · '+[asked,set,back,meet,followed,named].map(t=>t.slice(0,70)).join(' / '),
          /^When should I remind you to call Alex\?/.test(asked)&&/^I’ll remind you at .+, in 20 minutes: call Alex\.$/.test(set)&&/^When you’re back at this PC, I’ll remind you: water the plants\.$/.test(promised)&&back==='Welcome back. You wanted a reminder: water the plants.'&&/^I’ll remind you to print the slides 10 minutes before Budget, /.test(meet)&&/^Budget moved to .*so your reminder moved too/.test(followed)&&shift===3600000&&/09:00\)$|^What time tomorrow/.test(named));}
      // An app that stopped answering (CAT-A410): a real window that sleeps for a while, then wakes up.
      {const all=()=>currentChat().messages,last=()=>all().at(-1).text;let none='',said='',back='',child=null;await command('Is anything frozen?');none=last();
        const script="Add-Type -AssemblyName System.Windows.Forms;$f=New-Object System.Windows.Forms.Form;$f.Text='Talby zebra sleeper';$t=New-Object System.Windows.Forms.Timer;$t.Interval=500;$t.Add_Tick({$t.Stop();[System.Threading.Thread]::Sleep(16000)});$f.Add_Shown({$t.Start()});[System.Windows.Forms.Application]::Run($f)";
        try{child=spawn('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-Command',script],{windowsHide:false,stdio:'ignore'});
          for(let i=0;i<120;i++){await new Promise(r=>setTimeout(r,250));const w=((await systemHost.call({action:'apps'},{timeout:4000}).catch(()=>null))?.windows||[]).find(x=>/Talby zebra sleeper/.test(x.title));if(w?.hung)break;}
          await command('Something is frozen');said=last();const from=all().at(-1).id;
          for(let i=0;i<120&&!back;i++){await new Promise(r=>setTimeout(r,250));back=all().slice(all().findIndex(m=>m.id===from)+1).find(m=>/ is back\./.test(m.text))?.text||'';}
        }finally{stuckWatch?.stop();child?.kill();}
        assert('“Something is frozen” names the app Windows says stopped answering, and Talby says when it is back (CAT-A410) · '+[none,said,back].map(t=>t.slice(0,80)).join(' / '),/^Every open app is answering/.test(none)&&/isn’t answering Windows\./.test(said)&&/ is back\./.test(back));}
      // What the person tells about their own life (CAT-A409).
      {const last=()=>currentChat().messages.at(-1).text,ask=async t=>{await command(t);return last();};const saved=await ask('I put my passport in the top drawer'),there=await ask('Where is my passport?'),none=await ask('Where did I park?'),secret=await ask('Remember my wifi password is zebra'),gone=await ask('Forget where my passport is'),left=(db.settings.told||[]).length;
        assert('“I put my passport in the top drawer” is kept without being asked, “Where is my passport?” answers it at once, and passwords are refused (CAT-A409) · '+[saved,there,none,secret,gone].map(t=>t.slice(0,60)).join(' / '),/^Got it: you put your passport/.test(saved)&&/^You put your passport in the top drawer\. You told me/.test(there)&&/^You haven’t told me/.test(none)&&/password manager/.test(secret)&&/^Forgotten:/.test(gone)&&left===0);}
      // Until something happens (CAT-A408): now, and back by itself when a real timer ends.
      {const last=()=>currentChat().messages.at(-1).text;let none='',said='',awake=false,back=false;await command('Turn off dark mode');
        await command('Turn on dark mode until the timer ends');none=last();
        try{await command('Set a timer for 3 seconds');await command('Keep my PC awake until the timer ends');said=last();awake=!!keepAwake;
          for(let i=0;i<60&&!back;i++){await new Promise(r=>setTimeout(r,250));back=!keepAwake&&!rulesOf().length;}
        }finally{if(rulesOf().length)await command('Delete all my rules');if(keepAwake)await command('Let my PC sleep');}
        assert('“Keep my PC awake until the timer ends” holds a real wake request and lets go when the timer ends; with no timer it changes nothing (CAT-A408) · '+[none,said].map(t=>t.slice(0,90)).join(' / '),/^No timer is running, .*I changed nothing\.$/.test(none)&&/^Your PC and screen stay awake\. When the timer ends/.test(said)&&awake&&back);}
      // Bring back what was closed (CAT-A399): a real document in Notepad, closed for real, then opened again by voice.
      {const last=()=>currentChat().messages.at(-1).text,doc=path.join(app.getPath('documents'),'Talby zebra list.txt'),host=x=>systemHost.call(x,{timeout:3000}),all=async()=>(await host({action:'apps'})).windows||[];
        const mineIs=w=>/^\W*Talby zebra list/.test(w.title),wait=async(ok,n=40)=>{for(let i=0;i<n;i++){const got=await ok();if(got)return got;await new Promise(r=>setTimeout(r,250));}return null;};let asked='',said='',seen=false,shut=false,back=null,secret=true;
        try{fs.writeFileSync(doc,'one\r\ntwo\r\n');shell.writeShortcutLink(path.join(recentItemsDir(),'Talby zebra list.txt.lnk'),'create',{target:doc});await shell.openPath(doc);
          const w=await wait(async()=>(await all()).find(mineIs));if(w){await host({action:'window',op:'focus',target:{handle:w.handle,pid:w.pid},talbyPid:process.pid}).catch(()=>{});seen=!!await wait(()=>[...justClosed.seen.values()].some(mineIs))||(justClosed.look(w),false);
            await host({action:'window',op:'close',target:{handle:w.handle,pid:w.pid},talbyPid:process.pid});shut=!!await wait(async()=>!(await all()).some(mineIs));}
          await command('What did I just close?');asked=last();await command('Open what I just closed');said=last();back=await wait(async()=>(await all()).find(mineIs));
          justClosed.look({handle:'1',pid:1,app:'chrome',title:'Gifts - Google Chrome (Incognito)',className:'Chrome_WidgetWin_1'});secret=justClosed.seen.has('1:1');
        }finally{if(back)await host({action:'window',op:'close',target:{handle:back.handle,pid:back.pid},talbyPid:process.pid}).catch(()=>{});for(const f of [doc,path.join(recentItemsDir(),'Talby zebra list.txt.lnk')])fs.rmSync(f,{force:true});}
        assert('“What did I just close?” names the document that was in Notepad, and “Open what I just closed” opens it again (CAT-A399) · '+[asked,said].map(t=>t.slice(0,90)).join(' / ')+` · seen in front: ${seen}`,shut&&!!back&&!secret&&/Talby zebra list\.txt/.test(asked)&&/^Opened “Talby zebra list\.txt”/.test(said));}
      // Say what is happening (CAT-A388): dark mode is read from Windows before, during and after.
      {const theme=async()=>{await command('Is dark mode on?');return currentChat().messages.at(-1).text;},last=()=>currentChat().messages.at(-1).text;
        await command('Turn off dark mode');await command('Movie time');const movie=last(),held=!!keepAwake,hush=!speaksAnswers()&&situations.silent(db.settings.situation),during=await theme();
        await command('The movie’s over');const over=last(),after=await theme();
        await command('Be right back');const away=last();await command('I’m back');const back=currentChat().messages.filter(m=>m.role==='assistant').at(-1).text;
        assert('“Movie time” turns Windows dark, keeps the screen on and answers in writing, “The movie’s over” puts it back, and “I’m back” ends “Be right back” (CAT-A388) · '+[movie,during,over,after,away,back].map(t=>t.slice(0,60)).join(' / '),
          /turned dark mode on and kept the screen on/.test(movie)&&held&&hush&&/^Dark mode is on/.test(during)&&/^Light mode is back\./.test(over)&&!keepAwake&&/^Dark mode is off/.test(after)&&/hold nudges until/.test(away)&&/^Welcome back\./.test(back)&&!db.settings.situation&&!db.settings.tolbyQuietUntil);}
      {await command('Turn on dark mode');const on=currentChat().messages.at(-1).text;await command('Undo that');const back=currentChat().messages.at(-1).text;
        assert('“Turn on dark mode” switches Windows to dark for real and reads it back, and “Undo that” puts the old theme back · '+on.slice(0,40)+' / '+back.slice(0,40),/^Dark mode (?:is|was already) on\./.test(on)&&(/^Dark mode was already on/.test(on)?/nothing for Talby to undo|can’t undo/.test(back)||/^Undone/.test(back):/^Undone\. Dark mode is off\./.test(back)));}
      // A calendar from its private iCal link: a public test feed with one event every day (tests/fixtures/talby-test-calendar.ics).
      {const feed='https://raw.githubusercontent.com/Michalis21/talby-project/claude/project-thread-49t4ts/tests/fixtures/talby-test-calendar.ics';
        await command(feed);const connected=currentChat().messages.at(-1).text,hidden=currentChat().messages.filter(m=>m.role==='user').at(-1)?.text;
        const begun=performance.now();await command('What’s on my calendar this week?');const week=currentChat().messages.at(-1).text,ms=Math.round(performance.now()-begun);
        await command('When am I free tomorrow?');const free=currentChat().messages.at(-1).text;await command('Do I have any overlapping events?');const clash=currentChat().messages.at(-1).text;
        assert('“When am I free tomorrow?” and “Do I have any overlapping events?” are worked out from the connected calendar · '+free.split('\n').at(-1)+' · '+clash,/^Free between 9:00 and 18:00/.test(free)&&/^Tomorrow: /m.test(free)&&/^No overlapping events in the next 7 days\./.test(clash));
        {const at=new Date();at.setUTCDate(at.getUTCDate()+1);at.setUTCHours(23,0,0,0);const local=at.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}),day=at.toLocaleDateString('en-GB',{day:'numeric',month:'long'}).toLowerCase();
          await command(`Add Talby smoke event on ${day} at ${local} for 30 minutes to my calendar`);const said=currentChat().messages.filter(m=>m.role==='assistant').at(-1)?.text||'';
          const file=path.join(app.getPath('userData'),'calendar-events','Talby smoke event.ics'),ics=await fs.promises.readFile(file,'utf8').catch(()=>''),back=parseICS(ics)[0];
          assert('“Add … to my calendar” writes a standard event file for the calendar app and warns about a clash with the connected calendar (CAT-A195) · '+said.slice(0,140).replace(/\n/g,' / '),back?.summary==='Talby smoke event'&&!!back.start&&/overlaps “Talby calendar check”/.test(said));}
        await command('Disconnect my calendar');const gone=currentChat().messages.at(-1).text;
        assert('Pasting a private calendar link connects it (the link is hidden in the chat), “What’s on my calendar this week?” lists the events from the feed, and “Disconnect my calendar” forgets it · '+ms+' ms · '+[connected.slice(0,50),hidden.slice(0,40),week.split('\n').slice(0,3).join(' / ').slice(0,120),gone.slice(0,50)].join(' | '),/^Connected your /.test(connected)&&hidden==='(Your private calendar link, hidden)'&&/Talby calendar check \(Test room\)/.test(week)&&/^Forgot your calendar link/.test(gone));}
      {const begun=performance.now();await command('How much RAM do I have?');const ram=currentChat().messages.at(-1).text;await command('What version of Windows do I have?');const ver=currentChat().messages.at(-1).text;await command('Why is my computer slow?');const health=currentChat().messages.at(-1).text;const ms=Math.round(performance.now()-begun);
        assert('PC questions (RAM, Windows version, “why is my computer slow”) are answered from Windows’ own numbers on this PC, not by AI · '+ms+' ms for three · '+ver.slice(0,60),/^This PC has \d+ GB of memory \(RAM\)\./.test(ram)&&/^This PC runs Windows (?:10|11|Server)/.test(ver)&&/^Processor: /.test(health)&&/^Memory: \d+% in use/m.test(health)&&ms<4000);}
        {const health=[...currentChat().messages].reverse().find(m=>m.role==='assistant'&&/^Processor: /.test(m.text))?.text||'';assert('“Why is my computer slow?” names the apps holding the memory from Windows’ own process list (innovation 20) · '+(health.match(/Using the most memory: [^\n]*/)||['none'])[0].slice(0,90),/^Using the most memory: \S/m.test(health));}
        {await net.fetch('https://www.msftconnecttest.com/connecttest.txt',{signal:AbortSignal.timeout(8000),cache:'no-store'}).catch(()=>{});await command('What left my PC today?');const left=currentChat().messages.at(-1).text;assert('“What left my PC today?” names the servers Talby contacted, heard from the app’s own network stack (CAT-A435) · '+left.replace(/\n/g,' ').slice(-200),/msftconnecttest\.com \(checking the internet\)/.test(left));}
      {const begun=performance.now();await command('How much disk space do I have?');const said=currentChat().messages.at(-1).text,ms=Math.round(performance.now()-begun);
        assert('“How much disk space do I have?” answers from the drive itself on this PC, instantly, instead of opening Settings · '+ms+' ms · '+said.slice(0,80),/^You have [\d.]+ (?:GB|MB) free on C:, out of [\d.]+ GB \(\d{1,3}% free\)\./.test(said)&&ms<1500);}
      {await command('What’s 100 divided by 7?');const div=currentChat().messages.filter(m=>m.role==='assistant').at(-1)?.text||'';await command('Work out 15% of 80');const pct=currentChat().messages.filter(m=>m.role==='assistant').at(-1)?.text||'';await command('What is 2 to the power of 10?');const pow=currentChat().messages.filter(m=>m.role==='assistant').at(-1)?.text||'';
        assert('Everyday sums answer on this PC with a real number: “100 divided by 7”, “Work out 15% of 80”, “2 to the power of 10” (CAT-A196) · '+[div,pct,pow].map(t=>t.slice(0,40)).join(' | '),/14\.2857142857/.test(div)&&/\b12\b/.test(pct)&&/1024/.test(pow));}
      {await command('Keep my PC awake for 2 hours');const on=currentChat().messages.filter(m=>m.role==='assistant').at(-1)?.text||'',held=!!keepAwake&&powerSaveBlocker.isStarted(keepAwake.id),id=keepAwake?.id;
        await command('Let my PC sleep');const off=currentChat().messages.filter(m=>m.role==='assistant').at(-1)?.text||'';
        assert('“Keep my PC awake for 2 hours” holds a real Windows wake request and “Let my PC sleep” releases it (CAT-A197) · '+on.slice(0,70)+' | '+off.slice(0,40),held&&/stay awake until \d{2}:\d{2} \(2 hours\)/.test(on)&&!keepAwake&&id!==undefined&&!powerSaveBlocker.isStarted(id)&&/sleep again/.test(off));}
      {await command('Is my PC 64-bit?');const bits=currentChat().messages.filter(m=>m.role==='assistant').at(-1)?.text||'';await command('What is my MAC address?');const mac=currentChat().messages.filter(m=>m.role==='assistant').at(-1)?.text||'';
        assert('“Is my PC 64-bit?” and “What is my MAC address?” are answered from Windows itself (CAT-A199) · '+bits.slice(0,50)+' | '+mac.slice(0,60),/^This PC runs (?:64|32)-bit Windows/.test(bits)&&/MAC address is (?:[0-9A-F]{2}-){5}[0-9A-F]{2}|No network adapter/.test(mac));}
      {const begun=performance.now();await command('What graphics card do I have?');const gpu=currentChat().messages.filter(m=>m.role==='assistant').at(-1)?.text||'';await command('Check my battery health');const bat=currentChat().messages.filter(m=>m.role==='assistant').at(-1)?.text||'';const ms=Math.round(performance.now()-begun);
        assert('“What graphics card do I have?” and “Check my battery health” are read from Windows’ own tools (CAT-A200) · '+ms+' ms · '+gpu.slice(0,70)+' | '+bat.slice(0,70),/^This PC’s graphics: .+\./.test(gpu)&&/^(?:Your battery holds \d+%|This PC has no battery)/.test(bat));}
      {const last=()=>currentChat().messages.filter(m=>m.role==='assistant').at(-1)?.text||'';await command('What’s my screen resolution?');const res=last();
        assert('“What’s my screen resolution?” reads the real display size, refresh rate and scaling (CAT-A201) · '+res.slice(0,90),/^(?:Your screen is|You have \d+ screens\.) .*\d+ × \d+.*scaled to \d+%/.test(res));}
      {const last=()=>currentChat().messages.filter(m=>m.role==='assistant').at(-1)?.text||'';await command('Turn on caps lock');const on=last();await command('Is caps lock on?');const read=last();await command('Turn off caps lock');const off=last();
        // Never leave Caps Lock on for the checks that type text after this one.
        let after=null;try{after=(await systemHost.call({action:'caps-lock',state:'off'}))?.on;}catch{}
        assert('“Turn on caps lock”, “Is caps lock on?” and “Turn off caps lock” set and read the real key state (CAT-A202) · '+on.slice(0,30)+' | '+read.slice(0,30)+' | '+off.slice(0,30),/^Caps Lock (?:is|was already) on\./.test(on)&&/^Caps Lock is on, so letters/.test(read)&&/^Caps Lock (?:is|was already) off\./.test(off)&&after===false);}
      {const last=()=>currentChat().messages.filter(m=>m.role==='assistant').at(-1)?.text||'';const begun=performance.now();await command('How long until Christmas?');const xmas=last();await command('What’s the tip on $45?');const tip=last();await command('Split 120 between 4 people');const split=last();await command('How do you spell necessary?');const spell=last();const ms=Math.round(performance.now()-begun);
        assert('Countdown, tip, bill split and spelling answer on the spot (CAT-A203) · '+ms+' ms for 4 · '+xmas.slice(0,40),/^(?:\d+ days? until|That’s today).*25 December/.test(xmas)&&/^Tip on 45: 15% is 6\.75/.test(tip)&&split==='120 split 4 ways is 30 each.'&&/^N-E-C-E-S-S-A-R-Y/.test(spell));}
      {const last=()=>currentChat().messages.filter(m=>m.role==='assistant').at(-1)?.text||'';const begun=performance.now();await command('What week number is it?');const week=last();await command('Is it a leap year?');const leapYear=last();await command('What’s the time difference with New York?');const diff=last();await command('What’s the moon phase?');const moon=last();await command('Generate a password');const pw=last();const ms=Math.round(performance.now()-begun);await command('What’s my username?');const user=last();
        assert('Week number, leap year, time difference, moon phase, a fresh password and the Windows user name answer on this PC (CAT-A204) · '+ms+' ms for 5 · '+diff.slice(0,50)+' | '+moon.slice(0,40)+' | '+user.slice(0,50),/^It’s week \d+ of \d{4}/.test(week)&&/leap year/.test(leapYear)&&/^New York is (?:\d+(?:\.\d+)? hours? (?:ahead of|behind) you|on the same time)/.test(diff)&&/^Tonight it’s a /.test(moon)&&/^\S{16}\nThat’s 16 characters/.test(pw)&&/^You’re signed in to Windows as “.+”/.test(user));}
      {const last=()=>currentChat().messages.filter(m=>m.role==='assistant').at(-1)?.text||'';const asks=['What’s 25 percent off 80?','Add 24% VAT to 100','Is 91 a prime number?','What’s 5 feet 10 in cm?','How many tablespoons in a cup?','What’s 7 factorial?','Roman numerals for 2026','What’s my BMI if I weigh 70 kg and am 175 cm?','What year is it?','What time will it be in 3 hours?'];const got=[];const begun=performance.now();for(const q of asks){await command(q);got.push(last());}const ms=Math.round(performance.now()-begun);
        const want=[/^25% off 80 is 60/,/^100 plus 24% is 124/,/^No, 91 isn’t prime/,/^5 ft 10 in = 177\.8 cm/,/^1 cup = 16 tablespoons/,/^7! = 5,040/,/MMXXVI/,/^That’s a BMI of 22\.9/,/^It’s \d{4}\./,/^It will be \d{2}:\d{2}/];
        assert('Discounts, VAT, primes, feet and inches, kitchen units, factorials, Roman numerals, BMI and “time in 3 hours” answer on this PC (CAT-A205) · '+ms+' ms for 10 · '+got.map((g,i)=>want[i].test(g)?'':'✗'+asks[i]+'→'+g.slice(0,40)).join(''),got.every((g,i)=>want[i].test(g)));}
      {const last=()=>currentChat().messages.filter(m=>m.role==='assistant').at(-1)?.text||'';const asks=['How many minutes until midnight?','How long until 5:30 pm?','What’s 3/4 as a percentage?','What is 0.25 as a fraction?','Yes or no?'];const got=[];const begun=performance.now();for(const q of asks){await command(q);got.push(last());}const ms=Math.round(performance.now()-begun);
        const want=[/^\d+ minutes? until midnight\.$/,/^(?:\d+ hours?(?: and \d+ minutes?)?|\d+ minutes?|Less than a minute) until /,/^3\/4 is 75%\.$/,/^0\.25 is 1\/4\.$/,/^(?:Yes|No)\.$/];
        assert('“Minutes until midnight”, “how long until 5:30 pm”, fractions as percentages and back, and “yes or no” answer on this PC instead of the AI (CAT-A207) · '+ms+' ms for 5 · '+got.map((g,i)=>want[i].test(g)?'':'✗'+asks[i]+'→'+g.slice(0,40)).join(''),got.every((g,i)=>want[i].test(g)));}
      await command('Remind me in five minutes to drink water');assert('Reminder retains its actual message',snapshot().timers.some(t=>t.label==='drink water'&&t.reminder));
      {await command('Set a timer for 10 minutes');await command('Remind me in 20 minutes to water the plants');await command('Remind me on Sunday at 6 pm to call Dad');const sameDay=new Date().getDay()===0&&new Date().getHours()<18,weekly=snapshot().timers.find(t=>(sameDay?/^call Dad \(18:00\)$/:/^call Dad \((?:tomorrow|Sunday) 18:00\)$/).test(t.label||'')&&t.reminder);
        assert('“Remind me on Sunday at 6 PM” rings on that day, labelled with the day (CAT-A229) · '+(weekly?.label||'none'),!!weekly&&weekly.seconds<=608400);
        await command('Remind me in 10, no, 15 minutes to stretch');const fixed=snapshot().timers.filter(t=>/^stretch/i.test(t.label||'')&&t.reminder);
        assert('“Remind me in 10, no, 15 minutes” sets only the corrected 15-minute reminder (B1) · '+fixed.map(t=>t.seconds).join(','),fixed.length===1&&fixed[0].seconds===900);
        await command('Cancel all reminders');const left=snapshot().timers.filter(t=>!t.fired);
        assert('“Cancel all reminders” removes reminders and keeps a running timer (CAT-A228)',!left.some(t=>t.reminder)&&left.some(t=>!t.reminder&&t.seconds===600));}
      if(new Date().getHours()<4){report.observations.push({feature:'remind-tomorrow-11pm',skipped:'just after midnight “tomorrow” means today, so the far-reminder and before-dawn checks do not apply at this hour'});}
      else if(new Date().getHours()<6){const since=currentChat().sequence||0;await command('Remind me tomorrow at 11 pm to lock up').catch(()=>{});const said=currentChat().messages.filter(m=>m.role==='assistant'&&m.sequence>since).map(m=>m.text).join(' ');
        assert('Before dawn, “Remind me tomorrow at 11 PM” asks whether tomorrow means today instead of guessing (CAT-A228) · '+said.slice(0,80),/Before dawn, “tomorrow” could mean this morning/.test(said)&&!snapshot().timers.some(t=>/^lock up/.test(t.label||'')));}
      else{await command('Remind me tomorrow at 11 pm to lock up');const far=snapshot().timers.find(t=>t.label==='lock up (tomorrow 23:00)'&&t.reminder);const since=currentChat().sequence||0;await command('What timers do I have').catch(()=>{});const listed=currentChat().messages.filter(m=>m.role==='assistant'&&m.sequence>since).map(m=>m.text).join(' ');
        assert('“Remind me tomorrow at 11 PM” is set past 24 hours, labelled tomorrow, and listed in hours, not seconds (CAT-A228) · '+listed.slice(0,80),!!far&&far.seconds>3600&&far.seconds<=172800&&/lock up \(tomorrow 23:00\) — \d+ h/.test(listed)&&!/seconds left/.test(listed));}
      await command('Cancel all timers');assert('Timer cancellation changes persistent state',snapshot().timers.length===0);
      // Pick the new timer by id: a timer that already rang earlier in the run can still be listed first.
      const timersBefore=new Set(snapshot().timers.map(t=>t.id));await command('Set a timer for 90 seconds');const interactiveTimer=snapshot().timers.find(t=>!timersBefore.has(t.id)&&!t.fired);const liveTimer=()=>snapshot().timers.find(t=>t.id===interactiveTimer.id);
      await main.webContents.executeJavaScript(`window.talby.timerControl({id:${JSON.stringify(interactiveTimer.id)},action:'pause'})`);
      const paused=liveTimer(),pausedLeft=paused.remainingMs;await new Promise(resolve=>setTimeout(resolve,1100));
      assert('Native timer IPC pauses the actual persistent timer',paused.paused&&remaining(paused)===pausedLeft&&JSON.parse(fs.readFileSync(dataPath(),'utf8')).timers.find(t=>t.id===interactiveTimer.id)?.paused===true);
      // Hidden windows intentionally suspend visualization updates. Verify the
      // visible renderer against the actual retained duration, not an assumed
      // zero-latency pause at exactly ninety seconds. (90 s, not 20: on a slow runner Windows speech can hold the reply long enough for a short timer to ring first.)
      main.show();
      await main.webContents.executeJavaScript('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
      const widget=await main.webContents.executeJavaScript(`({clock:document.querySelector('.moment-clock')?.textContent,phase:document.querySelector('#action-moment .action-viz')?.getAttribute('class'),count:window.TalbyActionVisuals.recipes.length,visible:!document.hidden})`);
      const pausedSeconds=Math.ceil(pausedLeft/1000),expectedClock=String(Math.floor(pausedSeconds/60)).padStart(2,'0')+':'+String(pausedSeconds%60).padStart(2,'0');
      report.observations.push({feature:'paused-timer-renderer',remainingMs:pausedLeft,expectedClock,...widget});
      assert('Native renderer shows paused timer and all 108 visual recipes',pausedLeft>0&&pausedLeft<=90000&&widget.visible&&widget.clock===expectedClock&&widget.phase?.includes('phase-paused')&&widget.count===108);
      await main.webContents.executeJavaScript(`window.talby.timerControl({id:${JSON.stringify(interactiveTimer.id)},action:'extend'})`);
      assert('Native timer adds a minute while paused',liveTimer().remainingMs===pausedLeft+60000);
      await main.webContents.executeJavaScript(`window.talby.timerControl({id:${JSON.stringify(interactiveTimer.id)},action:'resume'})`);
      assert('Native timer resumes with its retained duration',liveTimer().paused===false&&Math.abs(remaining(liveTimer())-(pausedLeft+60000))<1000);
      await command('Cancel all timers');
      await main.webContents.executeJavaScript(`window.talby.memory({action:'preference',key:'language',value:'el'})`);
      const memoryFiles=fs.readdirSync(path.join(app.getPath('userData'),'personal-memory')).filter(name=>name.endsWith('.enc'));
      const storedMemory=await vault.load(memoryFiles[0].slice(0,-4));assert('Native personal preferences persist through Windows encryption',storedMemory.preferences.language==='el'&&!fs.readFileSync(path.join(app.getPath('userData'),'personal-memory',memoryFiles[0])).includes(Buffer.from('"language":"el"')));
      await main.webContents.executeJavaScript(`window.talby.memory({action:'learning',enabled:true})`);
      await main.webContents.executeJavaScript(`window.talby.memory({action:'save-shortcut',name:'My smoke focus',commands:'Set a timer for 20 seconds and set a timer for 30 seconds'})`);
      await command('My smoke focus');assert('Personal phrase executes its validated actual workflow',snapshot().timers.length===2);
      await Promise.allSettled([...memoryWrites]); // the learning record is written asynchronously after the task finishes
      if(snapshot().personal.metrics.recorded!==1)report.observations.push({feature:'learning-record',metrics:snapshot().personal.metrics,sources:snapshot().personal.events.map(e=>e.source)});
      assert('Learning records actual local outcomes without raw prompts',snapshot().personal.metrics.recorded===1&&snapshot().personal.events[0].source==='shortcut'&&!('text' in snapshot().personal.events[0]));
      await main.webContents.executeJavaScript(`window.TalbyPersonal.open()`);
      assert('Native Personal memory preferences and Quicker Actions UI opens',await main.webContents.executeJavaScript(`document.getElementById('modal').open&&document.querySelectorAll('[data-personal-tab]').length===4`));
      await main.webContents.executeJavaScript(`document.querySelector('[data-personal-tab="shortcuts"]').click()`);
      assert('Native Quicker Action UI shows the saved real workflow',await main.webContents.executeJavaScript(`document.querySelector('.personal-shortcut')?.textContent.includes('My smoke focus')===true`));
      await main.webContents.executeJavaScript(`document.getElementById('modal').close();window.talby.memory({action:'reset'})`);
      assert('Personal memory reset removes preferences, learning and saved workflows',snapshot().personal.shortcuts.length===0&&snapshot().personal.preferences.language==='auto'&&snapshot().personal.enabled===false);
      await command('Cancel all timers');
      assert('Consumer settings exclude API credentials and provider configuration',!('provider' in snapshot().settings)&&!('keyConfigured' in snapshot().settings));
      const folderRoot=path.join(app.getPath('userData'),'Connected project');fs.mkdirSync(folderRoot,{recursive:true});fs.writeFileSync(path.join(folderRoot,'report.csv'),'Item,Value\nOne,12\nTwo,8');
      const directAccess=await main.webContents.executeJavaScript(`document.getElementById('settings-button').click();document.getElementById('settings-access').click();new Promise((resolve,reject)=>{const end=performance.now()+4000;function check(){if(document.getElementById('access-choose'))resolve(document.querySelectorAll('#access-browser [role="switch"]').length===1);else if(performance.now()>end)reject(new Error('Access & extensions did not open directly from Settings'));else requestAnimationFrame(check);}check();})`);
      assert('Settings opens direct folder access and one Chrome switch',directAccess);
      assert('Native Settings opens the actual Access & extensions panel',await main.webContents.executeJavaScript(`document.getElementById('access-mode').value==='read'&&document.getElementById('access-panel').textContent.includes('No folders connected')`));
      smokeIO={folder:folderRoot};
      await main.webContents.executeJavaScript(`document.getElementById('access-name').value='Smoke Project';document.getElementById('access-connect').requestSubmit();void 0;`);
      const folderDeadline=Date.now()+15000;
      let folderView;
      while(Date.now()<folderDeadline){
        folderView=await main.webContents.executeJavaScript(`({rendered:Boolean(document.querySelector('.access-folder')),error:document.getElementById('access-error')?.textContent||''})`);
        if(folderView.rendered||folderView.error)break;
        await new Promise(resolve=>setTimeout(resolve,40));
      }
      if(!folderView?.rendered)throw new Error(folderView?.error?'Native folder grant failed: '+folderView.error:'Native folder grant did not render');
      const granted=(await folderAccess.view(memoryScope())).folders[0];assert('System-picker folder selection creates a real read-only grant',granted.label==='Smoke Project'&&granted.mode==='read'&&granted.root===folderRoot);
      const permissionFile=fs.readdirSync(path.join(app.getPath('userData'),'folder-access')).find(f=>f.endsWith('.enc')),permissionBytes=fs.readFileSync(path.join(app.getPath('userData'),'folder-access',permissionFile));
      const restoredFolders=new FolderAccess({load:id=>folderVault.load(id),save:(id,data)=>folderVault.save(id,data)});
      assert('Folder grants persist through actual Windows encryption and reload',!permissionBytes.includes(Buffer.from(folderRoot))&&(await restoredFolders.view(memoryScope())).folders[0].id===granted.id);
      await command('List files in "Smoke Project"');assert('Folder-list command reads actual directory entries',currentChat().messages.at(-1).text.includes('report.csv'));
      // Preview (CAT-A064) and compare (CAT-A080) a named file in the connected folder, with no AI.
      fs.copyFileSync(path.join(app.getPath('userData'),'natural-report.pdf'),path.join(folderRoot,'report.pdf'));
      fs.writeFileSync(path.join(folderRoot,'plan v1.txt'),'Launch plan\nPrice is 10 euro.\nShip on Monday.\nThanks');fs.writeFileSync(path.join(folderRoot,'plan v2.txt'),'Launch plan\nPrice is 12 euro.\nThanks\nInvite the press.');
      let looked=performance.now();await command('Show me what’s inside report.pdf');const preview=currentChat().messages.at(-1).text;looked=Math.round(performance.now()-looked);
      assert(`“Show me what’s inside report.pdf” shows its type, size and opening text from the connected folder (CAT-A064, ${looked} ms)`,/^report\.pdf · PDF · .+ words in Smoke Project/.test(preview)&&/One|Item|12/.test(preview));
      looked=performance.now();await command('Compare plan v1.txt and plan v2.txt');const compared=currentChat().messages.at(-1).text;looked=Math.round(performance.now()-looked);
      assert(`“Compare plan v1.txt and plan v2.txt” lists what changed, was added and was removed (CAT-A080, ${looked} ms)`,/^From plan v1\.txt to plan v2\.txt: 3 differences/.test(compared)&&compared.includes('“Price is 10 euro.” → “Price is 12 euro.”')&&compared.includes('Removed: “Ship on Monday.”')&&compared.includes('Added: “Invite the press.”'));
      for(const name of ['report.pdf','plan v1.txt','plan v2.txt'])fs.rmSync(path.join(folderRoot,name));
      const secondTable=path.join(folderRoot,'second.tsv'),combinedPDF=path.join(app.getPath('userData'),'combined-verified.pdf');
      fs.writeFileSync(secondTable,'Name\tCount\nAlpha\t13\nBeta\t7');
      const foundFiles=await command('Find files matching ".tsv" in "Smoke Project"');
      assert('Filename and extension search returns only matching real files',foundFiles.message.includes('second.tsv')&&!foundFiles.message.includes('report.csv'));
      const previousSelections=smokeIO;
      smokeIO={save:combinedPDF};
      try{
        const combined=await command('Create a combined CSV report from "Smoke Project"');
        assert('Combined report reads two real tables and verifies the saved PDF',combined.message.includes('2 table summaries')&&fs.readFileSync(combinedPDF).subarray(0,5).toString()==='%PDF-');
        fs.writeFileSync(secondTable,'Broken\nNot a table');
        smokeIO={save:path.join(app.getPath('userData'),'unverified-combined.pdf')};
        let blockedReport=false;
        try{await command('Create a combined CSV report from "Smoke Project"');}catch(error){blockedReport=error.message.includes('second.tsv')&&error.message.includes('No PDF was saved');}
        assert('Malformed input stops the combined report before saving',blockedReport&&!fs.existsSync(smokeIO.save));
      }finally{smokeIO=previousSelections;fs.unlinkSync(secondTable);}
      const briefNote=path.join(folderRoot,'weekly.md'),baseline=path.join(folderRoot,'baseline.csv'),actualTable=path.join(folderRoot,'actual.tsv');
      const briefPDF=path.join(app.getPath('userData'),'cowork-weekly.pdf'),reconciledPDF=path.join(app.getPath('userData'),'cowork-reconciliation.pdf');
      const baselineText='ID,Amount\nA,100\nB,250\nC,500',actualText='Amount\tID\n100\tA\n260\tB\n800\tD';
      fs.writeFileSync(briefNote,'# Decisions\n- Use the narrower launch group.\n# Updates\n- Shipped the approved release notes.\n# Action items\n- [ ] Review access with Ana.');
      fs.writeFileSync(baseline,baselineText);fs.writeFileSync(actualTable,actualText);
      try{
        smokeIO={save:briefPDF};
        const brief=await command('Create a weekly brief from Smoke Project');
        assert('Weekly brief executes against real permitted notes and saves a verified PDF',brief.kind==='report'&&brief.message.includes('3 cited excerpts from 1 note')&&fs.readFileSync(briefPDF).subarray(0,5).toString()==='%PDF-');
        smokeIO={save:reconciledPDF};
        const reconciled=await command('Reconcile baseline.csv and actual.tsv by ID in Smoke Project');
        const originalPDF=fs.readFileSync(reconciledPDF);
        assert('Reconcile compares the real rows and preserves both source tables',reconciled.message.includes('1 unchanged · 1 changed · 1 only in baseline.csv · 1 only in actual.tsv')&&originalPDF.subarray(0,5).toString()==='%PDF-'&&fs.readFileSync(baseline,'utf8')===baselineText&&fs.readFileSync(actualTable,'utf8')===actualText);
        smokeIO={save:reconciledPDF};
        let preserved=false;
        try{await command('Reconcile baseline.csv and actual.tsv by ID in Smoke Project');}catch(error){preserved=error.message.includes('already exists');}
        assert('Reconciliation will not replace an existing PDF',preserved&&fs.readFileSync(reconciledPDF).equals(originalPDF));
        fs.writeFileSync(actualTable,actualText+'\n120\tB');
        const denied=path.join(app.getPath('userData'),'cowork-ambiguous.pdf');
        smokeIO={save:denied};
        let duplicate=false;
        try{await command('Reconcile baseline.csv and actual.tsv by ID in Smoke Project');}catch(error){duplicate=error.message.includes('actual.tsv')&&error.message.includes('more than once');}
        assert('Duplicate real keys fail before the reconciliation save is opened',duplicate&&smokeIO.save===denied&&!fs.existsSync(denied));
        let permission=false;
        try{await command('Create a weekly brief from Unconnected Folder');}catch(error){permission=error.message.includes('Connect that folder');}
        assert('Unconnected notes cannot generate a brief',permission&&smokeIO.save===denied&&!fs.existsSync(denied));
      }finally{smokeIO=previousSelections;for(const file of [briefNote,baseline,actualTable])fs.unlinkSync(file);}
      await command('Read "report.csv" from "Smoke Project"');fs.writeFileSync(path.join(folderRoot,'report.csv'),'Item,Value\nOne,10\nTwo,20');await command('Analyze this CSV');assert('Connected-file analysis rechecks access and reads the current file',currentChat().messages.at(-1).text.includes('total 30'));
      let deniedWrite=false;
      try{await command('Save note "No write" as "blocked.txt" in "Smoke Project"');}
      catch(error){deniedWrite=error.code==='resource-permission'&&error.notStarted===true&&error.message.includes('reading only');}
      const denialTrace=actionDiagnostics?.snapshot().recent;
      const deniedTask=denialTrace?.at(-1)?.taskId;
      assert('Read-only folder permission blocks the real create executor',deniedWrite&&!fs.existsSync(path.join(folderRoot,'blocked.txt'))&&
        !!deniedTask&&denialTrace.some(event=>event.taskId===deniedTask&&event.tool==='talby.folder-create'&&event.outcome==='denied')&&
        !denialTrace.some(event=>event.taskId===deniedTask&&event.stage==='started'));
      // Dispatch as a normal UI event, then release the renderer invocation.
      // Short readbacks let the real IPC reply settle independently of frames.
      async function waitAccessMode(mode,{failure=false,replaced=false}={}){const end=Date.now()+5000;let actual;while(Date.now()<end){actual=await main.webContents.executeJavaScript(`(()=>{const current=document.querySelector('.access-folder select');return {visibility:document.visibilityState,mode:current?.value,disabled:current?.disabled,replaced:current!==window.__talbyAccessBefore,error:document.getElementById('access-error')?.textContent};})()`);if(actual.mode===mode&&actual.disabled===false&&(!failure||actual.error?.includes('fixture failure'))&&(!replaced||actual.replaced))return;await new Promise(resolve=>setTimeout(resolve,20));}throw new Error('Permission UI did not settle: '+JSON.stringify(actual));}
      const originalFolderSave=folderAccess.save;folderAccess.save=async()=>{throw new Error('Permission save fixture failure.');};
      try{await main.webContents.executeJavaScript(`(()=>{const select=document.querySelector('.access-folder select');window.__talbyAccessBefore=select;select.value='create';select.dispatchEvent(new Event('change'));})()`);await waitAccessMode('read',{failure:true});}catch(error){report.observations.push({feature:'folder-permission-save-timeout',backendMode:folderAccess.peek(memoryScope()).folders[0]?.mode,...await main.webContents.executeJavaScript(`({visibility:document.visibilityState,selectValue:document.querySelector('.access-folder select')?.value,selectDisabled:document.querySelector('.access-folder select')?.disabled,errorText:document.getElementById('access-error')?.textContent})`)});throw error;}finally{folderAccess.save=originalFolderSave;}
      assert('Failed permission save leaves both UI and actual grant read-only',folderAccess.peek(memoryScope()).folders[0].mode==='read'&&await main.webContents.executeJavaScript(`document.querySelector('.access-folder select').value==='read'`));
      await main.webContents.executeJavaScript(`(()=>{const select=document.querySelector('.access-folder select');window.__talbyAccessBefore=select;select.value='create';select.dispatchEvent(new Event('change'));})()`);await waitAccessMode('create',{replaced:true});await main.webContents.executeJavaScript('delete window.__talbyAccessBefore');
      assert('Actual native access selector enables create permission',folderAccess.peek(memoryScope()).folders[0].mode==='create');
      const accessDesktop=await main.webContents.capturePage();fs.writeFileSync(path.join(app.getPath('userData'),'access-desktop.png'),accessDesktop.toPNG());const savedWindowSize=main.getSize();main.setSize(720,Math.min(savedWindowSize[1],850));
      await main.webContents.executeJavaScript(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);assert('Visible access controls fit the supported narrow native window',await main.webContents.executeJavaScript(`const panel=document.getElementById('access-panel').getBoundingClientRect();const controls=[...document.querySelectorAll('#access-panel input,#access-panel select,#access-panel button')].filter(e=>e.getClientRects().length);controls.length>0&&controls.every(e=>{const r=e.getBoundingClientRect();return r.left>=panel.left-1&&r.right<=panel.right+1})`));fs.writeFileSync(path.join(app.getPath('userData'),'access-narrow.png'),(await main.webContents.capturePage()).toPNG());main.setSize(...savedWindowSize);
      const openNoteEditor=()=>main.webContents.executeJavaScript(`window.TalbyAccess.open().then(()=>{document.querySelector('[id^="access-browse-"]').click();return new Promise((resolve,reject)=>{const end=performance.now()+3000;function check(){const button=document.getElementById('access-new-note');if(button){button.click();resolve();}else if(performance.now()>end)reject(new Error('Folder note editor did not open'));else requestAnimationFrame(check);}check();});})`);
      await openNoteEditor();await main.webContents.executeJavaScript(`document.getElementById('access-note-name').value='native-note.txt';document.getElementById('access-note-text').value='Καλημέρα — verified local note.';document.getElementById('access-note-form').requestSubmit();new Promise((resolve,reject)=>{const end=performance.now()+5000;function check(){if(!document.getElementById('modal').open)resolve();else if(performance.now()>end)reject(new Error('Native note creation did not finish'));else requestAnimationFrame(check);}check();})`);
      assert('Native folder note form creates and verifies the actual file',fs.readFileSync(path.join(folderRoot,'native-note.txt'),'utf8')==='Καλημέρα — verified local note.');
      await require('./dev/extensions-smoke.cjs')({main,pill,profile:app.getPath('userData'),command,snapshot,assert,observe:value=>report.observations.push(value),policyStore:{load:id=>policyVault.load(id),save:(id,data)=>policyVault.save(id,data)},scope:memoryScope,task:()=>activeTaskId,folder:{id:granted.id,label:granted.label,root:folderRoot}});
      await openNoteEditor();await main.webContents.executeJavaScript(`document.getElementById('access-note-name').value='native-note.txt';document.getElementById('access-note-text').value='Keep this draft';document.getElementById('access-note-form').requestSubmit();new Promise((resolve,reject)=>{const end=performance.now()+3000;function check(){if(document.getElementById('access-error').textContent.includes('already exists'))resolve();else if(performance.now()>end)reject(new Error('Existing-file error did not render'));else requestAnimationFrame(check);}check();})`);
      assert('Failed creation preserves the draft and the existing file',await main.webContents.executeJavaScript(`document.getElementById('modal').open&&document.getElementById('access-note-text').value==='Keep this draft'`)&&fs.readFileSync(path.join(folderRoot,'native-note.txt'),'utf8')==='Καλημέρα — verified local note.');
      await command('Create a text file called meeting notes in Smoke Project that says Agenda first');assert('“Create a text file called meeting notes” makes a real new file in the connected folder and reads it back (CAT-A067)',fs.readFileSync(path.join(folderRoot,'meeting notes.txt'),'utf8')==='Agenda first\r\n'&&currentChat().messages.at(-1).kind==='file');
      // Everyday file requests on the same connected folder with organize access, each read back from disk (CAT-A059 to A075).
      {await folderAccess.change(memoryScope(),{id:granted.id,mode:'organize'});const last=()=>currentChat().messages.at(-1).text,at=(...p)=>path.join(folderRoot,...p);
        await command('Find my meeting notes');const byName=/meeting notes\.txt/.test(last());
        await command('List the CSV files in Smoke Project');const byType=/report\.csv/.test(last())&&!/second\.tsv|meeting notes/.test(last());
        await command('Find the document that mentions Agenda first');const byText=/meeting notes\.txt/.test(last());
        await command('Show me the files I edited today');const recent=/meeting notes\.txt/.test(last());
        assert('Find by name, by type, by what a file says and by when it changed all answer from the real folder (CAT-A059, CAT-A060, CAT-A061, CAT-A062)',byName&&byType&&byText&&recent);
        await command('Create a folder called Talby Research in Smoke Project');const made=fs.statSync(at('Talby Research')).isDirectory();
        await command('Rename meeting notes.txt to Agenda');const renamed=!fs.existsSync(at('meeting notes.txt'))&&fs.readFileSync(at('Agenda.txt'),'utf8')==='Agenda first\r\n';
        await command('Copy report.csv to Talby Research');const copied=fs.readFileSync(at('Talby Research','report.csv')).equals(fs.readFileSync(at('report.csv')));
        await command('Move Agenda.txt into Talby Research');const moved=!fs.existsSync(at('Agenda.txt'))&&fs.readFileSync(at('Talby Research','Agenda.txt'),'utf8')==='Agenda first\r\n';
        assert('Create a folder, rename, copy and move change the real files and keep their contents (CAT-A066, CAT-A068, CAT-A069, CAT-A070)',made&&renamed&&copied&&moved);
        await command('Find duplicate documents in Smoke Project');const dupes=/report\.csv\s+=\s+Talby Research[\\/]report\.csv/.test(last())&&fs.existsSync(at('report.csv'));
        await command('Compress the Talby Research folder into a ZIP file.');const zipped=fs.readFileSync(at('Talby Research.zip')).subarray(0,2).toString()==='PK'&&/2 files/.test(last());
        await command('Extract Talby Research.zip');const unzipped=fs.readFileSync(at('Talby Research (2)','Talby Research','Agenda.txt'),'utf8')==='Agenda first\r\n';
        assert('Duplicates are listed without deleting anything, and a folder zips and unzips to the same files (CAT-A073, CAT-A074, CAT-A075)',dupes&&zipped&&unzipped);
        // Pictures and charts made with Windows' own image code, each new file decoded again from disk (CAT-A076, A077, A078, A180).
        {const pixels=Buffer.alloc(1200*600*4);for(let k=0;k<pixels.length;k+=4){pixels[k]=k%4800<2400?200:40;pixels[k+1]=90;pixels[k+2]=30;pixels[k+3]=255;}
          fs.writeFileSync(at('logo.png'),nativeImage.createFromBitmap(pixels,{width:1200,height:600}).toPNG());const original=fs.readFileSync(at('logo.png'));
          const made=async request=>{await command(request);const name=/Saved as “([^”]+)”/.exec(last())?.[1];if(!name)return null;const bytes=fs.readFileSync(at(name));return {name,bytes,size:nativeImage.createFromBuffer(bytes).getSize()};};
          const jpg=await made('Convert logo.png to JPG.'),small=await made('Resize logo.png to 800 pixels wide.'),turned=await made('Rotate logo.png 90 degrees to the right.');
          assert('Convert, resize and rotate a real picture: each new file opens at the right size and the original is untouched (CAT-A076, CAT-A077, CAT-A078)',jpg?.bytes[0]===0xff&&jpg.bytes[1]===0xd8&&jpg.size.width===1200&&jpg.size.height===600&&small?.size.width===800&&small.size.height===400&&turned?.size.width===600&&turned.size.height===1200&&fs.readFileSync(at('logo.png')).equals(original));
          const chart=await made('Make a chart from report.csv');
          assert('“Make a chart from report.csv” saves a real chart picture beside the table (CAT-A180)',/\.png$/.test(chart?.name||'')&&chart.size.width>=600&&chart.size.height>=300);
          {const at=performance.now(),b=nativeImage.createFromBuffer(await renderSvg('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#0a7d5a"/></svg>',{width:640,height:360})).crop({x:600,y:320,width:2,height:2}).toBitmap();
            assert(`A chart picture is drawn completely, down to its last corner · ${Math.round(performance.now()-at)} ms · bottom corner ${[...b.subarray(0,3)]}`,Math.abs(b[0]-0x5a)<8&&Math.abs(b[1]-0x7d)<8&&Math.abs(b[2]-0x0a)<8);}}
        // Batch changes show a preview, run only on “Go ahead”, and undo completely (CAT-A071, CAT-A072).
        {const trip=at('Holiday');fs.mkdirSync(trip);fs.copyFileSync(at('logo.png'),path.join(trip,'beach.png'));fs.copyFileSync(at('logo.png'),path.join(trip,'sunset.png'));fs.writeFileSync(path.join(trip,'notes.txt'),'packing list');fs.writeFileSync(path.join(trip,'plan.pdf'),'%PDF-1.4');
          const list=()=>fs.readdirSync(trip).sort().join(',');const before=list();
          await command('Number the photos in Holiday.');const previewed=list()===before&&/Nothing has changed yet/.test(last());await command('Go ahead');const numbered=list()==='Holiday 001.png,Holiday 002.png,notes.txt,plan.pdf';
          await command('Undo the last file change');const restored=list()===before;
          assert('“Number the photos in Holiday” previews first, renames only on “Go ahead”, and undo puts the names back (CAT-A072)',previewed&&numbered&&restored);
          await command('Sort Holiday by type.');await command('Go ahead');const sorted=fs.existsSync(path.join(trip,'Images','beach.png'))&&fs.existsSync(path.join(trip,'PDFs','plan.pdf'));
          await command('Undo the last file change');
          assert('“Sort Holiday by type” files pictures, documents and PDFs into folders, and undo leaves the folder exactly as it was (CAT-A071)',sorted&&list()===before);}
        // Open a file, show it in File Explorer, and turn a table into Excel, checked on the real desktop (CAT-A063, CAT-A065, CAT-A177).
        {const windows=async()=>{try{return (await systemHost.call({action:'apps'},{timeout:3000}))?.windows||[];}catch{return [];}};
          const appear=async test=>{const end=Date.now()+10000;while(Date.now()<end){const found=(await windows()).find(test);if(found)return found;await new Promise(r=>setTimeout(r,400));}return null;};
          const close=async w=>{if(w)try{await systemHost.call({action:'window',op:'close',target:{handle:w.handle,pid:w.pid},talbyPid:process.pid},{timeout:5000});}catch{}};
          const seen=w=>w?`${w.app} “${w.title}”`:'no window';
          fs.writeFileSync(at('readme.txt'),'Opened by Talby');
          await command('Open readme.txt');const openReply=last();const pad=await appear(w=>/notepad/i.test(w.app)&&/readme/i.test(w.title));await close(pad);
          await command('Show readme.txt in its folder');const showReply=last();const explorer=await appear(w=>/^explorer$/i.test(w.app)&&w.title.includes('Connected project'));await close(explorer);
          assert('“Open readme.txt” opens it in Notepad and “Show readme.txt in its folder” opens File Explorer at it (CAT-A063, CAT-A065) · '+seen(pad)+' · '+seen(explorer),
            /^Opened readme\.txt/.test(openReply)&&/Opened it in File Explorer/.test(showReply)&&!!pad&&!!explorer);
          const table=fs.readFileSync(at('report.csv'));await command('Turn report.csv into an Excel spreadsheet');const made=/Made “([^”]+\.xlsx)”/.exec(last())?.[1];let sheet='';
          try{const {readZip,entryData}=require('./core/zip.cjs');const bytes=fs.readFileSync(at(made));sheet=readZip(bytes).filter(e=>/\.xml$/.test(e.name)).map(e=>entryData(bytes,e).toString('utf8')).join('');}catch{}
          assert('“Turn report.csv into an Excel spreadsheet” saves a real .xlsx with the rows and working Total formulas (CAT-A177) · '+(made||'no file'),
            !!made&&sheet.includes('Two')&&/<f>SUM\(/.test(sheet)&&fs.readFileSync(at('report.csv')).equals(table));}
        // With the shipped on-device model: analyze a table from the connected folder, and one brief from several files (CAT-A179, CAT-A185).
        if(process.env.TALBY_SMOKE_AI_SUITE==='1'){
          const reply=async request=>{const begun=performance.now();let error='';try{await command(request);}catch(e){error=String(e?.message||e);}const m=currentChat().messages.at(-1)||{};return {text:error||String(m.text||''),local:!error&&m.kind==='ai-local',s:((performance.now()-begun)/1000).toFixed(1)};};
          const brief=t=>t.replace(/\s+/g,' ').slice(0,160);
          fs.writeFileSync(at('sales.csv'),'Month,Sales,Returns\nJanuary,1200,30\nFebruary,950,25\nMarch,1810,40\nApril,1020,95\n');
          let r=await reply('Analyze sales.csv and identify important patterns.');
          assert(`“Analyze sales.csv and identify important patterns” names the pattern with figures computed on this PC (CAT-A179) · ${r.s} s · ${brief(r.text)}`,r.local&&/total 4,980/.test(r.text)&&/March/.test(r.text)&&/April/.test(r.text));
          fs.writeFileSync(at('meeting.txt'),'Team meeting, 3 March. Anna will finish the landing page by Friday. Ben is fixing the login bug.');
          fs.writeFileSync(at('budget.txt'),'Budget update: design costs 4,000 euros; hosting costs 600 euros a year.');
          r=await reply('Create one brief from meeting.txt and budget.txt.');
          assert(`“Create one brief from meeting.txt and budget.txt” brings both files into one brief (CAT-A185) · ${r.s} s · ${brief(r.text)}`,r.local&&/landing page|login/i.test(r.text)&&/4,?000|hosting/i.test(r.text));
          // A PDF summary, a length-limited summary and a translation, all from files in the folder (CAT-A079, CAT-A103, CAT-A104).
          {const body='BT /F1 12 Tf 72 720 Td (Quarterly report: revenue grew 12 percent to 4.2 million euros. The Athens office opens in May.) Tj ET';
            fs.writeFileSync(at('quarter.pdf'),Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length '+body.length+'>>stream\n'+body+'\nendstream endobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF','latin1'));
            let d=await reply('Summarize quarter.pdf.');
            assert(`“Summarize quarter.pdf” summarizes the PDF's own text on this PC (CAT-A079) · ${d.s} s · ${brief(d.text)}`,d.local&&/12/.test(d.text)&&/Athens|May/i.test(d.text));
            fs.writeFileSync(at('story.txt'),'The library opened in 1901. It was paid for by the town. In 1950 a new wing was added. In 1999 the roof was repaired after a storm. Today it lends ebooks as well as books. It is open every day except Sunday. Volunteers run a reading club on Thursdays. The town plans a café for next year.');
            d=await reply('Summarize story.txt in two sentences.');const sentences=(d.text.replace(/\n+/g,' ').match(/[^.!?]+[.!?]/g)||[]).length;
            assert(`“Summarize story.txt in two sentences” keeps to the length asked for (CAT-A103) · ${d.s} s · ${sentences} sentences · ${brief(d.text)}`,d.local&&sentences>=1&&sentences<=2&&/1901|library/i.test(d.text));
            fs.writeFileSync(at('note-es.txt'),'Thank you for your order. It will arrive on Friday.');
            d=await reply('Translate note-es.txt into Spanish.');
            assert(`“Translate note-es.txt into Spanish” translates the file on this PC (CAT-A104) · ${d.s} s · ${brief(d.text)}`,d.local&&/gracias/i.test(d.text)&&/viernes/i.test(d.text));}
          // A workflow across apps: documents in the folder → Talby's task list → a Word status report saved back in the folder (CAT-A186).
          r=await reply('Review the project documents in Smoke Project, update my task list, and prepare a status report.');
          const report=fs.readdirSync(folderRoot).find(n=>/status report.*\.docx$/i.test(n));let reportText='';
          try{reportText=report?require('./core/document-text.cjs').extractDocumentText('.docx',fs.readFileSync(at(report))):'';}catch{}
          const added=(db.tasks||[]).some(t=>/landing page/i.test(t.title));
          assert(`“Review the project documents, update my task list, and prepare a status report” reads the folder, adds the action items and saves a Word report (CAT-A186) · ${r.s} s · ${report||'no report'} · task ${added?'added':'missing'} · ${brief(reportText)}`,r.local&&added&&!!report&&/landing page/i.test(reportText));}}
      await main.webContents.executeJavaScript(`window.TalbyAccess.open().then(()=>{document.querySelector('[id^="access-revoke-"]').click();return new Promise((resolve,reject)=>{const end=performance.now()+3000;function check(){if(!document.querySelector('.access-folder'))resolve();else if(performance.now()>end)reject(new Error('Folder revocation did not render'));else requestAnimationFrame(check);}check();});})`);
      let revokedRead=false;try{await command('Read "report.csv" from "Smoke Project"');}catch(error){revokedRead=error.message.includes('Connect that folder');}assert('Remove access revokes later commands and clears the cached selection',revokedRead&&selectedFile===null&&folderAccess.peek(memoryScope()).folders.length===0&&fs.existsSync(path.join(folderRoot,'native-note.txt')));await main.webContents.executeJavaScript(`document.getElementById('modal').close()`);
      await require('./dev/browser-smoke.cjs')({bridge:browserBridge,main,profile:app.getPath('userData'),command,snapshot,assert,
        withSaveFile:async(file,run)=>{const previous=smokeIO;smokeIO={...previous,save:file};try{return await run();}finally{smokeIO=previous;}}
      });
      await require('./dev/finder-smoke.cjs')({main,assert,settings:()=>db.settings});
      const windowQA=await require('./dev/desktop-smoke.cjs')({bridge:desktopBridge,main,pill,profile:app.getPath('userData'),command,snapshot,assert,observe:value=>report.observations.push(value),unattended:process.env.TALBY_SMOKE_UNATTENDED==='1'});
      if(windowQA.focusBlocked)report.errors.push('Windows foreground focus needs a physical confirmation.');
      const messagesBeforeReview=currentChat().messages.length;audioEvent({type:'review',id:'11111111-1111-4111-8111-111111111111:1',text:'Do not set a timer for 23 minutes.'});
      assert('Unclear speech is retained for review without submitting a command',snapshot().voice.preview.text==='Do not set a timer for 23 minutes.'&&currentChat().messages.length===messagesBeforeReview);
      await main.webContents.executeJavaScript(`new Promise((resolve,reject)=>{const end=performance.now()+3000;function check(){const button=document.querySelector('#status-line button');if(button){button.click();resolve();}else if(performance.now()>end)reject(new Error('Voice review did not render'));else requestAnimationFrame(check);}check();})`);
      assert('Native speech review preserves the original negation in an editable field',await main.webContents.executeJavaScript(`document.getElementById('voice-review-text').value==='Do not set a timer for 23 minutes.'`));
      const retainedId=voicePreview.id;
      const staleId='11111111-1111-4111-8111-111111111111:2';
      const staleReview=await main.webContents.executeJavaScript(`window.talby.submitCommand({text:'Set a timer for 23 minutes',reviewId:${JSON.stringify(staleId)}})`);
      assert('Stale captured speech cannot authorize a new timer',!staleReview.ok&&!staleReview.commandAdmitted&&voicePreview.id===retainedId&&snapshot().messages.length===messagesBeforeReview);
      await command('List my timers');
      assert('An unrelated typed command preserves captured speech',voicePreview.id===retainedId&&voicePhase==='review');
      const staleDiscard=await main.webContents.executeJavaScript(`window.talby.voiceReview({action:'discard',id:${JSON.stringify(staleId)}}).then(()=>false,error=>error.message.includes('capture changed'))`);
      assert('A stale voice review cannot discard a newer capture',staleDiscard&&voicePreview.id===retainedId);
      await main.webContents.executeJavaScript(`window.talby.voiceReview({action:'discard',id:${JSON.stringify(retainedId)}}).then(()=>document.getElementById('modal').close())`);
      assert('Explicit voice discard clears the matching capture',voicePreview===null&&voicePhase==='wake');
      runtime.set('idle','Ready when you are');
      const waitForVoice=async()=>{const end=Date.now()+5000;while(Date.now()<end){if(!voiceInbox.size&&!voiceDraining&&!commandPending&&!runtime.controller)return;await new Promise(resolve=>setTimeout(resolve,20));}throw new Error('Voice queue did not settle.');};
      const speech=(id,seconds)=>({type:'transcript',id:'22222222-2222-4222-8222-222222222222:'+id,text:'Set a timer for '+seconds+' seconds'});
      let releaseQueue;const queueBarrier=runtime.run(()=>new Promise(resolve=>releaseQueue=resolve));
      audioEvent(speech(101,71));audioEvent(speech(101,71));audioEvent(speech(102,73));
      assert('Busy native executor preserves two ordered voice requests and rejects duplicate IDs',voiceInbox.size===2);
      releaseQueue({message:'Voice test barrier finished'});await queueBarrier;await waitForVoice();
      const delivered=currentChat().messages.filter(m=>m.role==='user'&&m.source==='voice'&&m.utteranceId?.startsWith('22222222-2222-4222-8222-222222222222:'));
      assert('Queued native voice requests execute once in arrival order',delivered.length===2&&delivered[0].utteranceId.endsWith(':101')&&delivered[1].utteranceId.endsWith(':102')&&snapshot().timers.some(t=>t.seconds===71)&&snapshot().timers.some(t=>t.seconds===73));
      {const before=snapshot().timers.length;const again=await command('Set a timer for 71 seconds',{source:'voice',utteranceId:'22222222-2222-4222-8222-222222222222:101'});
        assert('The same utterance delivered twice makes one timer, not two (CAT-A334)',again?.duplicate===true&&snapshot().timers.length===before);}
      const persistedVoice=JSON.parse(fs.readFileSync(dataPath(),'utf8')).chats.find(c=>c.id===db.active).messages.filter(m=>m.source==='voice');
      assert('Actual submitted voice requests retain their utterance IDs in local chat history',persistedVoice.length===2&&persistedVoice.every(m=>validUtteranceId(m.utteranceId)));
      voicePreview={id:'22222222-2222-4222-8222-222222222222:199',text:'Do not delete my files.'};pill.showInactive();
      await command('List my timers',{source:'voice',utteranceId:'22222222-2222-4222-8222-222222222222:200'});await new Promise(resolve=>setTimeout(resolve,5200));
      assert('Another completed voice task cannot auto-dismiss retained unclear speech',voicePreview?.text==='Do not delete my files.');voicePreview=null;pill.hide();
      runtime.set('success','Dismissal guard fixture');schedulePillDismiss(35);voicePreview={id:'22222222-2222-4222-8222-222222222222:201',text:'Keep this review.'};await new Promise(resolve=>setTimeout(resolve,70));assert('An already-scheduled pill dismissal rechecks and preserves a newly retained review',voicePreview?.text==='Keep this review.');voicePreview=null;
      runtime.set('success','Capture dismissal guard fixture');schedulePillDismiss(35);voicePhase='capturing';await new Promise(resolve=>setTimeout(resolve,70));assert('An already-scheduled pill dismissal cannot cancel a newer recording',voicePhase==='capturing');voicePhase='wake';runtime.set('idle','Ready when you are');
      await command('Cancel all timers');
      let releaseRemoval;const removalBarrier=runtime.run(()=>new Promise(resolve=>releaseRemoval=resolve));audioEvent(speech(103,81));audioEvent(speech(104,83));
      await main.webContents.executeJavaScript(`new Promise((resolve,reject)=>{const end=performance.now()+3000;function check(){const button=[...document.querySelectorAll('#status-line button')].find(b=>b.textContent==='2 waiting');if(button){button.click();resolve();}else if(performance.now()>end)reject(new Error('Voice queue button did not render'));else requestAnimationFrame(check);}check();})`);
      assert('Native voice queue shows both actual recognized requests',await main.webContents.executeJavaScript(`document.querySelectorAll('#voice-queue-list li').length===2&&document.getElementById('voice-queue-list').textContent.includes('81 seconds')&&document.getElementById('voice-queue-list').textContent.includes('83 seconds')`));
      await main.webContents.executeJavaScript(`document.querySelector('[data-voice-remove="22222222-2222-4222-8222-222222222222:103"]').click();new Promise((resolve,reject)=>{const end=performance.now()+3000;function check(){if(document.querySelectorAll('#voice-queue-list li').length===1)resolve();else if(performance.now()>end)reject(new Error('Voice queue removal did not render'));else requestAnimationFrame(check);}check();})`);
      assert('Native queue removal cancels only the chosen waiting request',voiceInbox.size===1&&voiceInbox.view(voiceContext())[0].id.endsWith(':104'));
      await main.webContents.executeJavaScript(`document.getElementById('modal').close()`);
      releaseRemoval({message:'Queue removal barrier finished'});await removalBarrier;await waitForVoice();assert('Removed voice work is never executed later',!snapshot().timers.some(t=>t.seconds===81)&&snapshot().timers.some(t=>t.seconds===83));await command('Cancel all timers');
      let releaseFull;const fullBarrier=runtime.run(()=>new Promise(resolve=>releaseFull=resolve));audioEvent(speech(105,91));audioEvent(speech(106,93));audioEvent(speech(107,95));activate(false);
      assert('Full native voice queue refuses another capture without replacing existing requests',voiceInbox.size===3&&voiceNotice.includes('Three voice requests')&&!voice.enabled);
      await main.webContents.executeJavaScript(`window.talby.voiceQueue({action:'clear'})`);releaseFull({message:'Full queue barrier finished'});await fullBarrier;await waitForVoice();assert('Cleared voice requests cannot execute after the current task finishes',snapshot().timers.length===0);
      voicePhase='capturing';voiceInbox.offer(speech(108,97),voiceContext());await drainVoiceInbox();
      assert('Waiting work cannot interrupt a newer active recording',voiceInbox.size===1&&snapshot().timers.length===0);
      audioEvent({type:'empty'});await waitForVoice();assert('Waiting work resumes after the newer recording ends',snapshot().timers.some(t=>t.seconds===97));await command('Cancel all timers');
      let finishAnswer;
      runtime.activity='ai';
      const answerInProgress=runtime.run(()=>new Promise(resolve=>finishAnswer=resolve),{kind:'ai',scope:memoryScope(),conversationId:db.active});
      activate(false);
      assert('Waking during an answer preserves the active request and starts a separate recording',runtime.controller?.signal.aborted===false&&voicePhase==='capturing');
      audioEvent(speech(109,99));
      finishAnswer({message:'The previous answer completed.'});
      await answerInProgress;await waitForVoice();
      assert('New wake command runs once after the previous answer completes',snapshot().timers.filter(t=>t.seconds===99).length===1);
      await command('Cancel all timers');
      // Real renderer IPC and executor, controlled microphone transport only.
      // This verifies authorization/lifecycle, not physical speech recognition.
      const savedVoiceSettings={voiceEnabled:db.settings.voiceEnabled,followUpEnabled:db.settings.followUpEnabled},savedSend=voice.send,followupPackets=[];
      try{
        Object.defineProperty(voice,'ready',{configurable:true,get:()=>true});Object.defineProperty(voice,'running',{configurable:true,get:()=>true});voice.send=packet=>{followupPackets.push(packet);return true;};db.settings.voiceEnabled=true;db.settings.followUpEnabled=true;
        const ack=async()=>{const message=currentChat().messages.at(-1);await pill.webContents.executeJavaScript('window.talby.responseVisible('+JSON.stringify({conversationId:db.active,messageId:message.id})+')');};
        await command('List my timers');pill.showInactive();await ack();assert('A typed result cannot authorize follow-up microphone capture through real pill IPC',!followupPackets.some(packet=>packet.type==='followup'));
        activate(false);audioEvent(speech(301,101));await waitForVoice();await ack();await ack();assert('A verified voice-origin result authorizes exactly one follow-up despite repeated visible acknowledgements',followupPackets.filter(packet=>packet.type==='followup').length===1);
        audioEvent({type:'capture-started'});audioEvent(speech(302,103));await waitForVoice();await ack();assert('The same explicit voice session permits its bounded second automatic window',followupPackets.filter(packet=>packet.type==='followup').length===2);
        audioEvent({type:'capture-started'});audioEvent(speech(303,105));await waitForVoice();await ack();assert('Automatic answers cannot indefinitely rearm the microphone',followupPackets.filter(packet=>packet.type==='followup').length===2&&voicePhase==='wake');
        activate(false);audioEvent(speech(304,107));await waitForVoice();await ack();audioEvent({type:'capture-started'});const beforeTyped=followupPackets.filter(packet=>packet.type==='cancel').length;await command('List my timers');await ack();assert('Typing during automatic listening revokes that capture without reopening it',followupPackets.filter(packet=>packet.type==='cancel').length>beforeTyped&&followupPackets.filter(packet=>packet.type==='followup').length===3&&voicePhase==='wake');
        const retryCaptureId='22222222-2222-4222-8222-222222222222:305',capturesBeforeRetry=followupPackets.filter(packet=>packet.type==='capture').length;
        voicePreview={id:retryCaptureId,text:'Unsubmitted review'};
        activate(true);
        assert('Mic activation preserves the retained review and does not capture again without an explicit discard',voicePreview?.id===retryCaptureId&&voicePhase==='review'&&followupPackets.filter(packet=>packet.type==='capture').length===capturesBeforeRetry);
        await main.webContents.executeJavaScript(`window.talby.voiceReview({action:'discard',id:${JSON.stringify(retryCaptureId)}})`);
        activate(true);
        assert('Explicitly discarding the reviewed recording allows a new capture',!voicePreview&&followupPackets.at(-1)?.type==='capture'&&voicePhase==='starting');
        {// VOICE-001: from the shortcut's activation to visible feedback in the pill.
          const pillMode=()=>pill.webContents.executeJavaScript("document.getElementById('desktop-pill').dataset.mode");
          voicePreview=null;voicePhase='wake';broadcast();pill.showInactive();
          for(let i=0;i<50&&['thinking','listening'].includes(await pillMode());i++)await new Promise(r=>setTimeout(r,20));
          const started=performance.now();activate(true);let shown=null;
          while(performance.now()-started<2000){if(['thinking','listening'].includes(await pillMode())){shown=Math.round(performance.now()-started);break;}}
          report.observations.push({feature:'push-to-talk-feedback',ms:shown});
          assert(`Push-to-talk shows visible feedback in the pill within 150 ms (${shown??'none'} ms, VOICE-001)`,shown!==null&&shown<150);}
        const health=await main.webContents.executeJavaScript('window.talby.voiceDiagnostics("view")');assert('Actual diagnostics IPC returns technical state without conversation content or account identity',health.version===app.getVersion()&&!JSON.stringify(health).includes('Unsubmitted review')&&!('messages' in health)&&!('account' in health)&&!('settings' in health));
        const deniedHealth=await pill.webContents.executeJavaScript('window.talby.voiceDiagnostics("view").then(()=>false,()=>true)');assert('Only the main application may export voice diagnostics',deniedHealth);
        voicePreview=null;voicePhase='wake';activate(false);audioEvent(speech(306,109));await waitForVoice();await ack();const beforeDisconnect=voiceSessionToken;audioEvent({type:'status',state:'off',message:'Owned disconnection fixture'});assert('Microphone disconnection revokes prior automatic-session authorization',!!beforeDisconnect&&voiceSessionToken===null&&!voiceCaptureAutomatic&&!followupSession.isCurrent(beforeDisconnect,voiceContext()));
        activate(false);const beforeError=voiceSessionToken;audioEvent({type:'error',message:'Owned microphone error fixture',recoverable:true});assert('A recoverable worker error cannot retain automatic listening authorization',!!beforeError&&voiceSessionToken===null&&!voiceCaptureAutomatic&&!followupSession.isCurrent(beforeError,voiceContext()));
      }finally{voice.send=savedSend;delete voice.ready;delete voice.running;Object.assign(db.settings,savedVoiceSettings);resetVoiceRequests();save();await command('Cancel all timers');pill.hide();}
      await command('Set a timer');const clarification=snapshot().interaction.pending;assert('Missing timer duration creates a durable question without a timer',clarification?.kind==='timer'&&snapshot().state==='waiting'&&snapshot().timers.length===0);
      await command('five minutes');assert('Bare duration continues the same task exactly once',snapshot().timers.some(t=>t.seconds===300)&&snapshot().messages.at(-1).taskId===clarification.taskId&&!snapshot().interaction.pending);
      pill.showInactive();await new Promise(resolve=>setTimeout(resolve,350));const canonical=snapshot().messages.at(-1);fs.writeFileSync(path.join(app.getPath('userData'),'pill-current-response.png'),(await pill.webContents.capturePage()).toPNG());assert('Active pill renders the same canonical message ID and current text as the dashboard',await pill.webContents.executeJavaScript('document.querySelector("#pill-history article:last-child")?.dataset.messageId==='+JSON.stringify(canonical.id)+'&&document.getElementById("pill-history").textContent.includes('+JSON.stringify(canonical.text)+')'));
      await new Promise(resolve=>setTimeout(resolve,6300));assert('Completed response contracts to the persistent idle capsule while preserving the canonical answer',pill.isVisible()&&snapshot().interaction.compact===true&&snapshot().messages.at(-1).id===canonical.id);fs.writeFileSync(path.join(app.getPath('userData'),'pill-capsule-rest.png'),(await pill.webContents.capturePage()).toPNG());
      const compactBounds=pill.getBounds();assert('Adaptive pill stays compact and top centered without a legacy expansion toolbar',compactBounds.width<=364&&compactBounds.height<=160&&compactBounds.y===screen.getDisplayMatching(compactBounds).workArea.y+12&&await pill.webContents.executeJavaScript('!document.getElementById("pill-expand")&&!document.getElementById("pill-form")'));
      assert('Adaptive pill shows only the current assistant answer, never past replies',await pill.webContents.executeJavaScript('document.querySelectorAll("#pill-history article").length===1&&document.querySelector("#pill-history article").dataset.messageId==='+JSON.stringify(canonical.id)));
      const invalidLayout=await pill.webContents.executeJavaScript('window.talby.pillView({mode:"invented",width:9000,height:9000}).then(()=>false,()=>true)');assert('Native window rejects invalid renderer layout states without expanding',invalidLayout&&pill.getBounds().height<=160);
      const wrongSender=await main.webContents.executeJavaScript('window.talby.pillView({mode:"idle",width:276,height:84}).then(()=>false,()=>true)');assert('Dashboard cannot resize the pill through a renderer-only layout command',wrongSender);

      await command('Cancel all timers');await command('Set a timer');const preserved=snapshot().interaction.pending;audioEvent({type:'empty',reason:'followup-timeout'});assert('Listening inactivity preserves the unresolved question',snapshot().interaction.pending?.id===preserved.id);dismiss();await new Promise(resolve=>setTimeout(resolve,300));assert('Explicit dismissal preserves pending conversation state',snapshot().interaction.pending?.id===preserved.id&&!pill.isVisible());cancelInteraction();
      await command('Set a timer');const languagePending=snapshot().interaction.pending,preservedMessages=snapshot().messages.length;audioEvent({type:'review',id:'33333333-3333-4333-8333-333333333333:1',text:'اجعلي and شيء',language:'ar',review_reason:'language-conflict'});pill.showInactive();
      assert('Unexpected-language review preserves the configured locale, pending task and original text without submission',snapshot().settings.language==='auto'&&snapshot().interaction.pending?.id===languagePending.id&&snapshot().messages.length===preservedMessages&&snapshot().voice.preview.text==='اجعلي and شيء');
      audioEvent({type:'status',state:'off',message:'Microphone fixture disconnected'});assert('Microphone loss preserves the question and cannot display an active recording',snapshot().interaction.pending?.id===languagePending.id&&snapshot().voice.phase!=='capturing'&&pill.isVisible());
      await pill.webContents.executeJavaScript('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');fs.writeFileSync(path.join(app.getPath('userData'),'pill-language-review.png'),(await pill.webContents.capturePage()).toPNG());
      cancelInteraction();
      const originalSnapshot=personalMemory.snapshot,savedPersonalView=await originalSnapshot.call(personalMemory,memoryScope());let releaseLookup;
      personalMemory.snapshot=()=>new Promise(resolve=>releaseLookup=resolve);const preparing=command('Set a timer for 99 seconds');const cancelledPreparation=preparing.then(()=>false,error=>error.message==='Task cancelled.');
      assert('Native request admission blocks overlap before any executor starts',commandPending&&!runtime.controller);cancelInteraction();personalMemory.snapshot=originalSnapshot;releaseLookup(savedPersonalView);
      assert('Cancelling during personal-context lookup prevents the pending action',await cancelledPreparation&&snapshot().timers.length===0);
      // With no AI, a plain “who was” question is answered from Wikipedia itself (CAT-A466). Judged only when Wikipedia
      // answers this runner: it turns busy shared addresses away.
      if(!localAI.installed()&&freeCloud?.usable()!==true){try{await command('Who was Ada Lovelace?');const reply=currentChat().messages.at(-1);assert('Without any AI, a who-was question is answered from Wikipedia with its link · '+String(reply.text).slice(0,90),reply.kind==='research'&&/From Wikipedia: \[Ada Lovelace\]/.test(reply.text));}catch(error){console.log('Wikipedia answer not checked: '+error.message);}}
      if(localAI.installed()){await command('Answer with just the number: What is 12 plus 15?');assert('Actual on-device AI answers without sign-in',currentChat().messages.at(-1).kind==='ai-local'&&currentChat().messages.at(-1).text.trim()==='27');
        // Everyday AI requests with the exact model Talby ships, on this PC's processor (TALBY_SMOKE_AI_SUITE).
        if(process.env.TALBY_SMOKE_AI_SUITE==='1'){
          const ask=async(request,copied)=>{if(copied!==undefined)await clip.writeText(copied);const begun=performance.now();await command(request);const reply=currentChat().messages.at(-1);return {text:String(reply.text||''),local:reply.kind==='ai-local',s:((performance.now()-begun)/1000).toFixed(1)};};
          // A failed check prints the whole answer (up to 400 characters) so the log shows why.
          const show=r=>` · ${r.s} s · ${r.text.length} chars · ${r.text.replace(/\s+/g,' ').slice(0,110)}`,aiCheck=(label,r,ok)=>assert(label+(ok?show(r):show(r).replace(/ · [^·]*$/,' · '+r.text.replace(/\s+/g,' ').slice(0,400))+(r.local?'':' · not on-device')),ok);
          let r=await ask('Fix the grammar in what I copied','we has a meeting tomorow and Anna will sends the slides by friday.');
          aiCheck('“Fix the grammar in what I copied” corrects the copied text with the on-device AI (CAT-A094)',r,r.local&&!r.text.includes('"""')&&/tomorrow/i.test(r.text)&&/\bwe have\b/i.test(r.text)&&!/\bwe has\b/i.test(r.text));
          const notes='Team notes. Anna will send the slides by Friday. Ben books the meeting room for Monday. Lunch was very nice and everyone enjoyed it.';
          r=await ask('Find all the tasks in what I copied',notes);
          aiCheck('“Find all the tasks in what I copied” lists each task and its owner (CAT-A101)',r,r.local&&/Anna/.test(r.text)&&/slides/i.test(r.text)&&/Ben/.test(r.text)&&/room/i.test(r.text)&&!/lunch/i.test(r.text));
          r=await ask('Turn what I copied into bullet points',notes);
          aiCheck('“Turn what I copied into bullet points” returns a bulleted list (CAT-A100)',r,r.local&&(r.text.match(/^\s*[-•*]\s+\S/gm)||[]).length>=2);
          const long='Our team spent most of the last quarter rebuilding the onboarding flow. We interviewed twenty customers, found that the sign-up form asked for too much, removed four fields, and added a short welcome tour. Since the change, more people finish sign-up and fewer contact support in their first week. Next quarter we will look at the billing pages in the same way.';
          r=await ask('Make the copied text shorter',long);
          aiCheck('“Make the copied text shorter” returns a clearly shorter version (CAT-A096)',r,r.local&&r.text.length>20&&r.text.length<long.length*0.8&&/onboarding|sign-?up/i.test(r.text));
          r=await ask('Make what I copied more professional','hey, cant make it today, stuff came up. lets do tmrw?');
          aiCheck('“Make what I copied more professional” rewrites it in a professional tone (CAT-A095)',r,r.local&&/tomorrow/i.test(r.text)&&!/\b(?:hey|tmrw|cant)\b/i.test(r.text));
          r=await ask('Translate "good morning, how are you" into German.');
          aiCheck('“Translate “good morning, how are you” into German” answers in German (CAT-A055)',r,r.local&&/guten morgen/i.test(r.text)&&/wie geht/i.test(r.text));
          r=await ask('Translate the copied text into English.','Καλημέρα, τι κάνεις; Θα αργήσω δέκα λεπτά.');
          aiCheck('“Translate the copied text into English” translates what was copied (CAT-A086)',r,r.local&&/good morning|hello/i.test(r.text)&&/(?:ten|10) minutes/i.test(r.text));
          r=await ask('Summarize what I just copied.',long);
          aiCheck('“Summarize what I just copied” summarises the copied text (CAT-A087)',r,r.local&&/onboarding|sign-?up/i.test(r.text)&&r.text.length<long.length);
          // Any request about copied text reaches the AI with that text: meetings, explanations, expansions, tone, titles.
          const meeting='Meeting notes, 2 December. Anna: the beta ships on Friday, and she will write the release notes. Ben will fix the login bug by Thursday. We decided to drop the dark theme for version 1. Chris will book the demo room for Monday.';
          r=await ask('Summarize the transcript I copied and extract the decisions.',meeting);
          aiCheck('“Summarize the transcript I copied and extract the decisions” names the decision from the meeting (CAT-A174)',r,r.local&&/dark theme/i.test(r.text));
          r=await ask('List every task and its assigned owner in what I copied.',meeting);
          aiCheck('“List every task and its assigned owner in what I copied” pairs each task with its owner (CAT-A175)',r,r.local&&/Anna/.test(r.text)&&/Ben/.test(r.text)&&/login/i.test(r.text)&&/Chris/.test(r.text)&&/demo room/i.test(r.text));
          // “Create meeting notes from what I copied as a Word document” writes a real .docx from the copied transcript (CAT-A173).
          {const notesRoot=path.join(app.getPath('userData'),'Meeting notes check');fs.mkdirSync(notesRoot,{recursive:true});
            const notesFolder=await folderAccess.connect(memoryScope(),{root:notesRoot,name:'Meeting Notes',mode:'create'});
            try{r=await ask('Create meeting notes from what I copied as a Word document.',meeting);
              const saved=fs.readdirSync(notesRoot).filter(f=>f.endsWith('.docx'));
              const text=saved.length===1?extractDocumentText('.docx',fs.readFileSync(path.join(notesRoot,saved[0]))):'';
              aiCheck(`“Create meeting notes from what I copied as a Word document” saves a real .docx with the decisions and owners (CAT-A173) · ${saved[0]||'no file'}`,{...r,text:text||r.text},r.local&&/Saved as Meeting Notes\//.test(r.text)&&/dark theme/i.test(text)&&/Anna/.test(text)&&/Ben/.test(text)&&/login/i.test(text));}
            finally{await folderAccess.revoke(memoryScope(),notesFolder.id).catch(()=>{});}}
          r=await ask('Explain what I copied in simple words.','The API rate limiter uses a token bucket: each client gets 100 tokens per minute, every request consumes one token, and when the bucket is empty further requests are rejected with HTTP 429 until tokens refill.');
          aiCheck('“Explain what I copied in simple words” explains the copied text plainly (CAT-A099)',r,r.local&&/100/.test(r.text)&&/minute/i.test(r.text));
          const brief='Backups: keep three copies, on two kinds of storage, with one copy off-site.';
          r=await ask('Expand what I copied into a detailed explanation.',brief);
          aiCheck('“Expand what I copied into a detailed explanation” returns a much fuller version (CAT-A097)',r,r.local&&r.text.length>brief.length*3&&/off-?site|another (?:place|location)|different location/i.test(r.text));
          const stern='Submit the report by 5 PM. Late reports will not be accepted.';
          r=await ask('Make what I copied friendlier.',stern);
          aiCheck('“Make what I copied friendlier” keeps the facts in a warmer tone (CAT-A098)',r,r.local&&r.text.trim()!==stern&&/report/i.test(r.text)&&/\b5\b/.test(r.text));
          r=await ask('Give what I copied a better title.',long);
          aiCheck('“Give what I copied a better title” returns one short title (CAT-A102)',r,r.local&&r.text.trim().length>3&&r.text.trim().length<100&&r.text.trim().split('\n').length<=2);
          r=await ask('Write an email asking for more information about the pricing.');
          aiCheck('“Write an email asking for more information about the pricing” drafts the email (CAT-A105)',r,r.local&&/pric/i.test(r.text)&&/\b(?:dear|hi|hello)\b/i.test(r.text));
          r=await ask('Write a professional LinkedIn announcement about launching our new note-taking app.');
          aiCheck('“Write a professional LinkedIn announcement” drafts the post (CAT-A107)',r,r.local&&/launch/i.test(r.text)&&/note/i.test(r.text)&&r.text.length>150);
          r=await ask('Create an outline for a presentation about remote work.');
          aiCheck('“Create an outline for a presentation about remote work” returns a structured outline (CAT-A108)',r,r.local&&/remote/i.test(r.text)&&(r.text.match(/^\s*(?:[-•*]|\d+[.)]|#+|[IVX]+\.)\s+\S/gm)||[]).length>=4);
          r=await ask('Write a quick message explaining that I will be late.');
          const first=r.text;aiCheck('“Write a quick message explaining that I will be late” drafts the message (CAT-A106)',r,r.local&&/\blate\b|\blater than\b|running behind|\bdelay(?:ed)?\b/i.test(r.text));
          r=await ask('Make it more formal.');
          aiCheck('A follow-up (“Make it more formal”) rewrites the previous answer in context (CAT-A010)',r,r.local&&r.text!==first&&/\blater?\b|delay|apolog|behind/i.test(r.text));
          r=await ask('Plan my day');
          aiCheck('“Plan my day” plans around the saved tasks without inventing calendar events (CAT-A148)',r,r.local&&/Talby design/i.test(r.text));
          // “Cancel that.” while a long answer is being written stops it at once, and the next request still works (CAT-A005).
          {const before=currentChat().messages.length,long=command('Explain the history of railways in detail, in about 900 words.').then(()=>'finished',e=>'stopped: '+String(e?.message||e).slice(0,60));
            const begun=performance.now();while(!runtime.controller&&performance.now()-begun<5000)await new Promise(res=>setTimeout(res,50));
            await new Promise(res=>setTimeout(res,1500));const asked=performance.now();await command('Cancel that.');const outcome=await long,stopS=((performance.now()-asked)/1000).toFixed(1);
            const finished=currentChat().messages.slice(before).some(m=>m.role==='assistant'&&m.status==='completed');
            r=await ask('Translate "thank you" into Spanish.');
            assert(`“Cancel that.” stops a long on-device answer within 3 s and the next request still answers (CAT-A005) · ${outcome} · stopped in ${stopS} s · next ${r.s} s`,outcome!=='finished'&&Number(stopS)<3&&!runtime.controller&&!commandPending&&!finished&&r.local&&/gracias/i.test(r.text));}
          // Writing, plans and real Office files (src/dev/writing-smoke.cjs).
          await require('./dev/writing-smoke.cjs')({command,currentChat,clipboard,settings:()=>db.settings,profile:app.getPath('userData'),assert});
          // Free cloud outage drills (AI-004): a real refusal from Groq, then a network outage and a stream cut mid-answer.
          // Talby must finish on this PC with the same conversation, or keep the shown words and stop.
          {const realFetch=freeCloud.fetcher,realAccounts=freeCloud.accounts;
            const connect=()=>{let key='gsk_'+'0'.repeat(48);freeCloud.accounts={key:()=>key,remove:async()=>{key=null;},act:async()=>''};freeCloud.error=null;freeCloud.offline=false;};
            const assistants=()=>currentChat().messages.filter(m=>m.role==='assistant').length;
            try{
              // A fresh conversation: earlier answers in this run hold times and numbers, which rightly keep a chat off the cloud.
              newChat();
              r=await ask('Answer with just the word: what is the capital of France?');
              connect();const hard='Write a one-sentence travel strategy for visiting that city.';
              assert('The drill question would go to free cloud AI',isHardRequest(hard)&&freeCloud.usable()&&freeEligibility({text:hard,history:cloudHistory(currentChat().messages.filter(m=>['ai','ai-local'].includes(m.kind))),hard:true,localAvailable:true}).ok);
              r=await ask(hard);
              aiCheck('A real Groq refusal (invalid key) falls back to the on-device AI with the same conversation (AI-004)',r,r.local&&/paris|louvre|montmartre|eiffel|seine|saint-germain|latin quarter/i.test(r.text)&&lastRouting?.route==='local');
              assert('After the refusal Talby asks to connect free AI again instead of retrying it',freeCloud.snapshot().state==='reconnect');
              connect();freeCloud.fetcher=async()=>{throw new TypeError('fetch failed');};
              r=await ask('Write a one-sentence strategy for learning to cook.');
              aiCheck('A network outage before any words falls back to the on-device AI (AI-004)',r,r.local&&/cook|recipe|kitchen|dish/i.test(r.text));
              assert('The outage shows free AI as offline',freeCloud.snapshot().state==='offline');
              connect();const encoder=new TextEncoder();
              freeCloud.fetcher=async()=>new Response(new ReadableStream({start(c){c.enqueue(encoder.encode('data: '+JSON.stringify({model:'drill',choices:[{delta:{content:'A good strategy is to'}}]})+'\n\n'));setTimeout(()=>c.error(new TypeError('network lost')),50);}}),{status:200,headers:{'content-type':'text/event-stream'}});
              const before=assistants();let thrown='';try{await command('Write a one-sentence strategy for learning to swim.');}catch(error){thrown=error.message;}
              const last=currentChat().messages.at(-1);
              assert(`A stream cut mid-answer keeps the shown words, marks them interrupted and is never finished by another model (AI-004) · ${last.status} · ${JSON.stringify(String(last.text).slice(0,60))} · ${thrown.slice(0,80)}`,assistants()===before+1&&last.status==='interrupted'&&String(last.text).trim()==='A good strategy is to');
            }finally{freeCloud.fetcher=realFetch;freeCloud.accounts=realAccounts;freeCloud.error=null;freeCloud.offline=false;}
          }
        }}
      else{
        assert('First-run native UI offers direct on-device AI setup',await main.webContents.executeJavaScript(`!document.getElementById('ai-setup').hidden&&document.getElementById('ai-setup-start').textContent==='Enable AI'`));
        try{await command('Answer with just the number: What is 12 plus 15?');assert('Missing AI assets require an explicit download',false);}catch(error){assert('Missing AI assets explain account-free activation',error.message.includes('one-time 2.5 GB download')&&!error.message.includes('Sign in'));}
      }
      if(process.platform==='win32')await require('./dev/early-smoke.cjs').run({assert,report,db,audioEvent,early,askAhead,liveChip:()=>voiceLive?.chip,voiceTrace,acks:on=>{smokeAcks=on?[]:null;return smokeAcks;},canSpeak:async()=>{const voices=await speechEngine.voices(),voice=pickVoice(voices,{lang:'en'});return voice?speechEngine.speak({text:'Hello.',voice:voice.name,lang:voice.lang}):{started:false,reason:'no voice'};},frontNow,currentChat,command,openExternal:url=>shell.openExternal(url),busy:()=>commandPending||!!runtime.controller||!!voiceInbox.size||voiceDraining,windows:async()=>(await systemHost.call({action:'apps'},{timeout:4000}))?.windows||[]});
      // Roll call (CAT-A614), last so nothing it leaves behind can disturb another check: every everyday action that is safe to run here
      // is asked for by its plain words, once, for real. Each one has to answer without an error. This test PC has no speakers.
      if(process.platform==='win32'){const say=async text=>{try{await command(text);}catch(e){return String(e?.message||e)+(e?.code?' ['+e.code+']':'');}return currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||'';};
        const roll=['Is Notepad installed?','Show connected folders','Show shared browser tabs','Show desktop windows','Show my desktop','Show my desktop',
          'Set a timer for 9 minutes','Add 5 minutes to my timer','Show my timers','Cancel my timer','Start a stopwatch','Stop the stopwatch',
          'Show my notes','Show my snippets','What’s playing right now?','Set the volume to 30','Undo that','What did you change?',
          'Add finish the roll call to my tasks','Add Kubernetes to my dictionary','What’s on my calendar today?','Give me my daily briefing',
          'Find my saved design references','Repeat that','Open the Recycle Bin','Set a timer for 3 minutes','Pause my timer','Resume my timer','Cancel my timer',
          'Start a focus session','Cancel my timer','What time is it','What’s 18 percent of 240','How much battery do I have','How much disk space is left','Is my PC slow',
          'Put buy milk in my notes','Show my clipboard history','Show my downloads folder','Mute',
          'How many tasks do I have?','What’s due today?','Finish the last task','How long until my timer?','What does the stopwatch say?','How’s my battery?','Give me a random number','Tip 15 percent on 60','Split ninety euros four ways','Convert five miles to kilometers','How many days until March third','How much did you do without AI?'],lines=[],broken=[];
        for(const ask of roll){const t0=Date.now(),said=await say(ask),ms=Date.now()-t0;lines.push(ask+' → '+ms+' ms '+said.replace(/\s+/g,' ').slice(0,70));
          if(!said.trim()||!/^No speakers or headphones/.test(said)&&(/couldn’t|could not|failed|went wrong|didn’t work|not a function|is not defined|cannot read|undefined/i.test(said)||/\[[a-z_]+\]$/i.test(said)))broken.push(ask+' → '+said.slice(0,160));}
        if(!/^This month Talby did [\d,]+ things? itself, with no AI and no tokens/.test(currentChat().messages.filter(x=>x.role==='assistant').at(-1)?.text||''))broken.push('the free count did not add up');
        assert('Roll call: '+roll.length+' everyday actions each answer for real without an error (CAT-A614) · '+(broken.length?'BROKEN: '+broken.join(' | ')+' · ':'')+lines.join(' | '),!broken.length);
        await say('Cancel my timer');}
      // Real voice pipeline with a virtual microphone and the shipped speech model (TALBY_SMOKE_VOICE_SUITE).
      if(process.env.TALBY_SMOKE_VOICE_SUITE==='1')await require('./dev/voice-smoke.cjs').run({assert,report,app,db,mic,voice,standardSpeech,audioStart,audioStop,activate,command,snapshot,currentChat,cancelInteraction,personalMemory,phase:()=>voicePhase,busy:()=>commandPending||!!runtime.controller});
    }catch(error){report.errors.push(error.message+(error instanceof TypeError&&error.stack?' at '+error.stack.split('\n').slice(1,4).map(l=>l.trim().replace(/^at\s+/,'')).join(' < '):''));}finally{smokeFinished=true;clearTimeout(smokeDeadline);await desktopBridge?.dispose().catch(()=>{});report.finalSourceDigest=sourceDigest(__dirname);if(report.finalSourceDigest!==report.sourceDigest)report.errors.push('Application sources changed during verification; rerun against frozen sources.');fs.writeFileSync(path.join(app.getPath('userData'),'smoke-report.json'),JSON.stringify(report,null,2));console.log('Smoke result:',report.errors.length?'FAIL':'PASS');closing=true;browserBridge?.dispose();voice?.dispose();localAI?.dispose();globalShortcut.unregisterAll();app.exit(report.errors.length?1:0);}},2200);
  }
}).catch(error=>{
  if(closing)return;
  console.error('Talby could not finish startup:',error.code||error.name);
  if(smokeMode){process.exitCode=1;app.quit();return;}
  if(error.code==='PROFILE_UNREADABLE'){
    dialog.showErrorBox('Talby could not open your saved data','Your saved data file is preserved. Check access to the Talby data folder or restore a known-good copy of talby.json before reopening.');
  }else if(error.code==='PERSISTENCE_UNAVAILABLE'){
    dialog.showErrorBox('Talby could not save your profile',error.message);
  }else{
    dialog.showErrorBox('Talby could not start','Close Talby and reopen it. If the problem persists, try a fresh copy of the Windows preview.');
  }
  app.quit();
});
app.on('before-quit',event=>{
  speechTuning?.stop();
  closing=true;
  screenMemory.stop();
  dictationCursor.stop();
  try{naturalModel?.cancel();naturalVoice?.close();meaningModel?.cancel();meaning?.stop();}catch{}
  try{require('./core/spotify-media.cjs').warmShell.close();}catch{}try{require('./core/media-session.cjs').warmShell.close();}catch{}
  try{require('./core/screen-text.cjs').closeOcr();}catch{}
  try{require('./core/radios.cjs').closeRadios();}catch{}try{systemHost?.stop?.();}catch{}try{require('./core/helper-server.cjs').HelperServer.stopAll();}catch{}
  if(shutdownComplete)return;
  event.preventDefault();
  if(shutdownPending)return;
  shutdownPending=true;
  clearTimeout(pillRestTimer);
  clearTimeout(voiceHealthTimer);
  for(const resource of [localSpeech,extensionPolicy,browserBridge,voice,localAI]){
    try{resource?.dispose();}catch(error){console.error('Talby cleanup:',error.message);}
  }
  if(app.isReady())globalShortcut.unregisterAll();
  try{tray?.destroy();}catch(error){console.error('Talby tray cleanup:',error.message);}finally{tray=null;}
  // A downloaded, verified update installs as Talby quits (unless "Restart and update" already started it).
  const pendingUpdate=updater?.enabled&&updater.state==='ready'&&updater.auto?updater.install({restart:false}).catch(error=>console.error('Talby update:',error.message)):null;
  try{updater?.dispose();}catch{}
  Promise.allSettled([Promise.resolve().then(()=>desktopBridge?.dispose()),actionDiagnostics?.flush(),pendingUpdate,...memoryWrites])
    .finally(()=>{shutdownComplete=true;app.quit();});
});
app.on('window-all-closed',()=>{});
}
