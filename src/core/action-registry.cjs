'use strict';
// Contracts describe the existing executors. They never grant authority: the
// folder, Chrome and Windows adapters re-check the concrete target at dispatch.
const {validatePlanStep, WEBSITES}=require('./intent.cjs');
const {SITES:SEARCH_SITES}=require('./site-search.cjs');
const {apps}=require('./app-catalog.cjs');
const {mediaActions}=require('./spotify-command.cjs');
const {CONTROLS,PAGES,KEYBOARDS,describeControl}=require('./system-controls.cjs');
const {OPS:WINDOW_OPS}=require('./window-control.cjs');
const {OPS:CLIPBOARD_OPS,TRANSFORMS}=require('./clipboard-tools.cjs');
const {describeKeys}=require('./key-press.cjs');
const {OPS:FILE_OPS,KINDS:FILE_KINDS}=require('./file-operations.cjs');
const {EDITS:IMAGE_EDITS,FORMATS:IMAGE_FORMATS}=require('./images.cjs');
const {OPS:SPEECH_OPS}=require('./speech-output.cjs');
const {KEYS:MEDIA_KEYS,APPS:MEDIA_APPS}=require('./media-controls.cjs');
const {STOPWATCH_OPS}=require('./everyday-commands.cjs');
const advertised=require('../ui/commands.json');
const plain=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&(Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null);
function freeze(value){if(value&&typeof value==='object'&&!Object.isFrozen(value)){for(const item of Object.values(value))freeze(item);Object.freeze(value);}return value;}
const string=maxLength=>({type:'string',minLength:1,maxLength});
const integer=(minimum,maximum)=>({type:'integer',minimum,maximum});
const choice=values=>({type:'string',enum:values});
const windowIndex={anyOf:[integer(1,99),{const:'current'}]};
const definitions={
  app:['local-utilities','execute','moderate',['apps.launch'],{target:choice(Object.keys(apps))},['target'],'Confirm an existing or newly opened window for the selected installed app.'],
  'spotify-media':['local-utilities','execute','moderate',['media.spotify'],{action:choice(mediaActions)},['action'],'Spotify’s Windows media session must acknowledge the request. A shuffled track is reported only after Windows confirms a track change and playback.'],
  'spotify-find':['local-utilities','execute','moderate',['media.spotify','apps.launch'],{query:string(200),play:{type:'boolean'}},['query','play'],'Verify playback when the selected track matches, or verify the Spotify Desktop window after sending the exact search or track link.'],
  website:['local-utilities','execute','moderate',['browser.open'],{target:choice(Object.keys(WEBSITES)),url:{type:'string',enum:Object.values(WEBSITES)},browser:{const:'chrome'}},['target'],'Handoff of a supported address. Verify the named browser window when one is requested; page content is not checked.'],
  timer:['local-utilities','create','low',['timers.create'],{seconds:{type:'number',minimum:1,maximum:86400},label:string(240)},['seconds'],'Timer is persisted on this computer; notification requires Talby running.'],
  'timer-list':['local-utilities','read','low',['timers.read'],{},[],'Read the actual active local timer records.'],
  'timer-control':['local-utilities','write','low',['timers.write'],{op:choice(['pause','resume','extend']),minutes:integer(1,240)},['op'],'Pause, resume or add minutes to the one active timer, then read the saved timer back. With several active timers Talby asks which one.'],
  'timer-cancel':['local-utilities','write','low',['timers.cancel'],{all:{type:'boolean'},alarm:{type:'boolean'}},['all'],'Remove the selected timer records; multiple timers require an explicit all request. With alarm, only alarms are considered.'],
  file:['local-files','read','moderate',['files.picker.read'],{},[],'Read only the user-selected regular text file, maximum 256 KB.'],
  analyze:['local-files','read','low',['files.selected.read'],{},[],'Calculate the parsed local table summary; connected selections are re-authorized.'],
  report:['local-files','create','moderate',['files.picker.write'],{},[],'Check the generated PDF signature and verify the saved bytes.'],
  note:['local-files','create','low',['files.documents.write'],{text:string(40000)},['text'],'Add one dated line to Documents\\Talby notes.md and read the file back before saying it is saved.'],
  define:['local-utilities','read','low',['web.wiktionary','ai.text'],{word:string(95)},['word'],'Sends only the word to Wiktionary. If Wiktionary has no entry or can’t be reached, your own AI answers and the reply says so.'],
  workstreams:['local-utilities','create','low',['web.wikipedia','ai.text','files.documents.write'],{streams:{type:'array',maxItems:4,items:string(120)},compare:{type:'boolean'},format:choice(['docx','pptx','xlsx']),parallel:{type:'boolean'},aspects:string(80)},['streams','format'],'Reads public Wikipedia sources for every workstream at the same time, sends only those sources and the topics to the person’s own AI, saves one new cited Word, PowerPoint or Excel file (never replacing one) and reads it back.'],
  research:['local-utilities','read','low',['web.wikipedia','ai.text','files.documents.write'],{mode:choice(['brief','verify','report']),topic:string(160)},['mode','topic'],'Sends only the topic to Wikipedia’s public API and only public source text plus the topic to the person’s own AI; every fact in the brief is cited to a numbered source with its link. A report is also saved as a new Markdown file in Documents\\Talby reports (never overwriting one). A personal topic is refused before anything is sent.'],
  'history-search':['local-utilities','read','low',['browser.history.read'],{query:string(80),when:choice(['today','yesterday','week','2weeks','month','2months'])},['query'],'Reads page titles and addresses from your Chrome, Edge and Brave history on this PC, then lists the matches or opens the one clear match in your browser. Nothing is sent anywhere.'],
  'bookmark-search':['local-utilities','read','low',['browser.bookmarks.read'],{query:string(80)},['query'],'Reads your Chrome, Edge and Brave bookmark titles, addresses and folders on this PC and lists the ones that match. Nothing is opened or sent.'],
  'site-find':['local-utilities','read','low',['browser.bookmarks.read','browser.open'],{description:string(120)},['description'],'Reads your Chrome, Edge and Brave bookmark titles and addresses on this PC (nothing is sent anywhere) and opens the one that clearly fits your description; otherwise lists the closest few without opening anything.'],
  notes:['local-files','read','low',['files.documents.read'],{op:choice(['list','open'])},['op'],'Read the newest lines of Documents\\Talby notes.md, or open that file in its usual app.'],
  export:['local-files','export','moderate',['files.picker.write','conversation.export'],{},[],'Save the current conversation to the chosen location and verify the bytes.'],
  search:['local-utilities','execute','moderate',['browser.open'],{query:string(1000),site:choice(Object.keys(SEARCH_SITES)),browser:choice(['chrome','talby-chrome']),lucky:{const:true}},['query'],'Open Google Search, or the named site’s own search page (YouTube, Wikipedia, Amazon…), in the requested browser. In Talby Chrome, verify the loaded Google search page. “Open the first result” goes straight to the top result through DuckDuckGo’s forwarding address.'],
  system:['local-utilities','execute','low',['system.controls'],{control:choice(CONTROLS),level:integer(0,100),step:integer(1,100),language:choice(Object.keys(KEYBOARDS)),page:choice(Object.keys(PAGES)),state:choice(['on','off'])},['control'],'The Windows controls helper reads volume, mute, brightness, battery or keyboard language back after each change. Lock is confirmed by the lock screen. Wi-Fi, Bluetooth, Night light and named Settings pages open in Windows Settings.'],
  window:['local-utilities','execute','low',['windows.control'],{op:choice(WINDOW_OPS),app:string(60),target:{const:'current'}},['op'],'The Windows controls helper reads the window state back: minimized, maximized, in front, or gone after closing. Closing asks the app to close normally, so it can still ask to save.'],
  clipboard:['local-utilities','write','moderate',['clipboard.read','clipboard.write','files.picker.write'],{op:choice(CLIPBOARD_OPS),transform:choice(TRANSFORMS)},['op'],'Reads the copied text only when asked. A change is read back from the clipboard, and the previous text is kept in memory for undo. Saving as a note uses the normal note save.'],
  screenshot:['local-files','create','moderate',['screen.capture','files.pictures.write'],{target:choice(['screen','window']),app:string(60)},['target'],'Captures only when asked, saves a new PNG in Pictures\\Screenshots without replacing any file, and reads the saved bytes back.'],
  'screen-text':['local-files','read','moderate',['screen.capture','files.pictures.read','clipboard.write'],{source:choice(['screen','screenshot','screenshots']),copy:{const:true},query:string(80)},['source'],'Reads text with the OCR engine built into Windows, on this computer only. A capture made just for reading is deleted right away; screenshots are only read, never changed.'],
  files:['local-files','write','moderate',['folders.read','folders.create','folders.organize'],{op:choice(FILE_OPS),name:string(120),to:string(120),folder:string(60),days:integer(0,90),only:{const:true},query:string(100),kind:choice([...Object.keys(FILE_KINDS),'images','all']),edit:choice(IMAGE_EDITS),degrees:{type:'integer',enum:[90,180,270]},width:integer(1,20000),height:integer(1,20000),percent:integer(1,400),format:choice(Object.keys(IMAGE_FORMATS)),text:string(6000)},['op'],'Works only inside connected folders. New folders, copies, ZIPs and extracted files never replace anything; renames and moves need organize access. Each change is read back from disk, and undo sends anything Talby made to the Recycle Bin.'],
  task:['local-utilities','write','low',['tasks'],{op:choice(['add','due','done','list','prioritize']),title:string(200),due:string(10),ref:string(200),filter:choice(['open','overdue','today','shopping']),count:integer(1,10)},['op'],'Tasks are kept in Talby’s profile on this computer and read back after each change.'],
  recurring:['local-utilities','create','low',['reminders.recurring'],{op:choice(['add','list','stop']),text:string(200),match:string(200),rule:{type:'object',required:['freq','time'],additionalProperties:false,properties:{freq:choice(['daily','weekdays','weekly','hourly']),time:string(5),weekday:integer(0,6),every:integer(1,12)}}},['op'],'Repeating reminders are kept on this computer and fire while Talby is running.'],
  snippet:['local-utilities','write','low',['snippets','clipboard.read','clipboard.write'],{op:choice(['save','use','list']),name:string(60),source:choice(['clipboard','last-answer'])},['op'],'Snippets are kept on this computer. Using one puts it on the clipboard and reads it back. An existing snippet is never replaced.'],
  repeat:['local-utilities','read','low',['conversation.read'],{},[],'Repeats Talby’s last answer in this conversation.'],
  'clip-history':['local-utilities','write','moderate',['clipboard.read','clipboard.write','snippets'],{op:choice(['on','off','list','find','copy','pin']),kind:choice(['link','email','number','text']),query:string(80),item:integer(1,30)},['op'],'Off unless you turn it on, and only for this session: the last 30 copied texts are kept in memory, never on disk, and erased when turned off or when Talby closes. Passwords and text marked private by password managers are skipped. Copying an item back is read back from the clipboard; pinning saves it as a snippet.'],
  schedule:['local-utilities','create','moderate',['schedule.local','web.fetch'],{op:choice(['add','list','stop','watch']),text:string(300),match:string(200),url:string(600),interval:choice(['hourly','daily']),rule:{type:'object',required:['freq','time'],additionalProperties:false,properties:{freq:choice(['daily','weekdays','weekly']),time:string(5),weekday:integer(0,6)}}},['op'],'Scheduled requests are kept on this computer and run while Talby is running, only for requests that change nothing (briefings, weather, plans, questions). A page watch fetches only that address and compares its text. Each change is saved and read back.'],
  'start-app':['local-utilities','execute','moderate',['apps.launch'],{name:string(40)},['name'],'Opens the best unambiguous match among your own Start menu apps and confirms a new or existing window for it. Several matches ask which one; an app that is not installed may open its official web version.'],
  address:['local-utilities','execute','moderate',['browser.open'],{host:string(253),url:string(2048)},['host','url'],'Opens a web address you typed or said, over https, in your default browser. Never taken from an AI answer or a web page; the page itself is not checked.'],
  'known-folder':['local-files','read','low',['folders.open'],{folder:choice(['downloads','documents','desktop','pictures','music','videos'])},['folder'],'Opens your standard Windows folder in File Explorer. Nothing is read or changed.'],
  click:['local-utilities','execute','moderate',['windows.control'],{name:string(80),pick:integer(1,9)},['name'],'Clicks the button, link, tab or check box with that visible name in the app in front, like Windows Voice Access. When several match it lists them and clicks nothing; never in Talby, sign-in screens, password managers or password fields.'],
  undo:['local-utilities','write','low',['settings'],{op:choice(['again','list']),count:integer(1,5)},[],'Reverses Talby’s own most recent change from the last 30 minutes (a saved list or setting, volume, brightness, Wi-Fi or Bluetooth, the clipboard or a file change), only if nothing changed it since. Actions Talby can’t reverse are named instead of undoing something older.'],
  dictionary:['local-utilities','write','low',['settings'],{op:choice(['add','remove','list']),word:string(60),heard:{type:'array',maxItems:8,items:string(60)}},['op'],'Your dictation dictionary, kept in Talby’s settings on this computer. Talby types these words exactly as written and also learns a name or term when you correct it by voice. Adding never replaces a word; removing only takes out the word you name.'],
  numbers:['local-utilities','execute','moderate',['windows.control'],{op:choice(['show','hide','click','find']),number:integer(1,99),query:string(80)},['op'],'Shows a number next to every clickable control in the app in front (an overlay that never takes clicks), then “click 7” clicks that control. “Where’s the share button?” rings the best matches instead and clicks nothing. Numbers clear after a click, after 60 seconds, or with “hide numbers”.'],
  keys:['local-utilities','execute','moderate',['windows.control'],{combo:string(40),scroll:choice(['up','down']),repeat:integer(1,20)},['repeat'],'Presses a key or everyday shortcut (Enter, Save, Paste, Zoom in, Go back) or scrolls in the app in front, like Windows Voice Access. Only a fixed list of keys; never shortcuts that control Windows itself, sign-in screens or password managers.'],
  'show-desktop':['local-utilities','execute','low',['windows.control'],{},[],'Asks Windows to show the desktop (the same as Windows+D). Saying it again brings the windows back.'],
  'recycle-bin':['local-files','read','low',['folders.open'],{op:choice(['open','empty'])},['op'],'Opens the Recycle Bin in File Explorer. Talby never deletes files itself: to empty it, choose Empty Recycle Bin there.'],
  power:['local-utilities','execute','high',['system.power'],{op:choice(['shutdown','restart','sleep','signout','cancel']),delay:integer(0,86400)},['op'],'Shut down, restart, sleep or sign out always ask you first. Windows still asks to save open work, and a scheduled shutdown or restart can be cancelled.'],
  'app-search':['local-utilities','read','low',['apps.list'],{query:string(60),list:{const:true}},[],'Reads the names of Start menu shortcuts (yours and all users’). Nothing is opened or run.'],
  briefing:['local-utilities','read','low',['tasks.read','weather.network'],{},[],'Builds the briefing from your saved tasks, repeating reminders and running timers, plus the forecast for your saved home place (only the place is sent to Open-Meteo). Calendar and email are not included until they are connected.'],
  speak:['local-utilities','execute','low',['audio.output','conversation.read'],{op:choice(SPEECH_OPS),change:choice(['slower','faster']),value:{type:'number',minimum:0.5,maximum:2},gender:choice(['female','male']),next:{const:true},name:string(60),enabled:{type:'boolean'}},['op'],'Reads the last answer with a voice installed in Windows, only when asked or after a voice request with Read answers aloud on. Reading counts only once speech has actually started. Speed, voice and the read-aloud setting are saved and read back.'],
  weather:['local-utilities','read','low',['web.weather'],{op:choice(['forecast','home']),day:choice(['today','tomorrow','week']),question:choice(['general','rain','snow','temperature']),part:choice(['morning','afternoon','evening','night']),place:string(60)},['op'],'Reads the forecast from Open-Meteo. Only the place name and its coordinates are sent.'],
  media:['local-utilities','execute','low',['media.keys'],{key:choice(MEDIA_KEYS),app:choice(MEDIA_APPS)},['key'],'Controls the player through Windows’ media session and reads its state back; falls back to a media key (a handoff) only when Windows’ media sessions are unavailable.'],
  'now-playing':['local-utilities','read','low',['windows.titles'],{},[],'Reads the title and artist players share with Windows, then Spotify, VLC and media browser-tab window titles. Nothing is recorded.'],
  stopwatch:['local-utilities','execute','low',['stopwatch'],{op:choice(STOPWATCH_OPS)},['op'],'Stopwatch state is kept in Talby while it runs and read back for each answer.'],
  'mic-off':['local-utilities','execute','low',['microphone.pause'],{},[],'Stop the local audio worker; this does not change Windows microphone policy.'],
  'folder-connections':['local-files','read','low',['folders.grants.read'],{},[],'Read grants only for the current local or verified account scope.'],
  'folder-list':['local-files','read','moderate',['folders.read'],{folder:string(60)},['folder'],'Re-check folder identity and path containment; list at most 200 entries.'],
  'folder-find':['local-files','read','moderate',['folders.read'],{folder:string(60),query:string(100)},['folder','query'],'Filter actual regular files in the connected folder’s top level; disclose incomplete listings.'],
  'folder-report':['local-files','create','moderate',['folders.read','files.picker.write'],{folder:string(60)},['folder'],'Read up to eight CSV or TSV files within the connected folder and verify the PDF at the chosen save location.'],
  'folder-brief':['local-files','create','moderate',['folders.read','files.picker.write'],{folder:string(60),purpose:choice(['weekly','meeting','project','checklist'])},['folder','purpose'],'Read up to eight local notes and verify a new PDF with citations to the source lines.'],
  'folder-reconcile':['local-files','create','moderate',['folders.read','files.picker.write'],{folder:string(60),left:string(240),right:string(240),key:string(100)},['folder','left','right','key'],'Compare two local tables by key and verify a new PDF at the chosen save location.'],
  'folder-read':['local-files','read','moderate',['folders.read'],{folder:string(60),relative:string(240)},['folder','relative'],'Re-check connected folder/path/file identity and bounded UTF-8 content.'],
  'folder-create':['local-files','create','moderate',['folders.read','folders.create'],{folder:string(60),relative:string(240),text:string(6000)},['folder','relative','text'],'Exclusive create only, no overwrite/delete; sync and read back exact bytes.'],
  'browser-tabs':['chrome','read','low',['browser.grants.read'],{},[],'List only currently shared, unexpired tabs for this scope.'],
  'browser-read':['chrome','read','moderate',['browser.tab.read'],{tab:integer(1,20)},[],'Validate current shared URL, bounded page text and unique element references.'],
  'browser-manage':['chrome','execute','moderate',['browser.workspace.manage'],{op:choice(['duplicates','tidy','close','others','switch']),match:string(60)},['op'],'Close or bring forward the exact Talby Chrome tabs named in the review, then read Chrome’s tab list back. At least one tab always stays open.'],
  'browser-capture':['chrome','execute','moderate',['browser.workspace.open','browser.tab.read','files.picker.write'],{mode:choice(['open','read','brief','pdf','ask','compare','tabs','form']),tab:integer(1,20),url:string(2048),question:string(300)},['mode'],'Verify the named or shared page, then read its visible text, answer a question about it with your own AI, or save a local PDF when requested.'],
  'browser-click':['chrome','execute','high',['browser.tab.interact','browser.action.once'],{index:integer(1,80)},['index'],'Confirm dispatch to the approved current item; business outcome needs a fresh page read.'],
  'browser-type':['chrome','write','high',['browser.tab.interact','browser.action.once'],{index:integer(1,80),value:string(2000)},['index','value'],'Confirm allowed-field update; no Enter/Submit, and website autosave may occur.'],
  'browser-fill':['chrome','write','high',['browser.tab.interact','browser.action.once'],{info:string(1500)},[],'Fill the empty text fields that match what you said, in one approval naming every field and value; each value is read back from the page. Passwords, card and code fields are never touched, and nothing is submitted.'],
  'browser-download':['chrome','create','moderate',['browser.tab.read','files.downloads.write'],{pick:integer(-1,20),kind:choice(['pdf']),match:string(80)},[],'Download a public file the page links to into Downloads as a new file, then read it back and check it is really that type of file.'],
  'browser-scroll':['chrome','execute','low',['browser.tab.read'],{direction:choice(['up','down'])},['direction'],'The extension reports whether the shared page moved.'],
  'desktop-windows':['windows','read','low',['windows.grants.read'],{},[],'List only currently connected windows, without reading screen contents.'],
  'desktop-inspect':['windows','read','moderate',['windows.observe'],{index:windowIndex},['index'],'Inspect native geometry against current HWND/PID/process-start/capability identity.'],
  'desktop-focus':['windows','execute','moderate',['windows.manage'],{index:windowIndex},['index'],'Independently check actual foreground window; Windows may require a fresh click.'],
  'desktop-position':['windows','execute','moderate',['windows.manage'],{index:windowIndex,position:choice(['left','right','center','maximize'])},['index','position'],'Check actual native geometry after positioning.'],
  'desktop-read':['windows','read','moderate',['windows.read'],{index:windowIndex},['index'],'Read the visible controls and text of the connected window through Windows accessibility. Password fields are never read; nothing is sent off this computer.'],
  'desktop-act':['windows','execute','high',['windows.control'],{index:windowIndex,element:integer(1,150),op:choice(['click','toggle','select','expand','type']),text:string(2000)},['index','element','op'],'Use one numbered control from the latest reading of the connected window, after your approval. Toggle, select, expand and typed text are read back; a click is reported as sent.'],
  'desktop-split':['windows','execute','moderate',['windows.manage'],{left:windowIndex,right:windowIndex},['left','right'],'Preflight both windows and verify both geometries; report partial/uncertain execution.']
};
const rectangle={type:'object',additionalProperties:false,required:['x','y','width','height'],properties:{x:integer(-1000000,1000000),y:integer(-1000000,1000000),width:integer(0,100000),height:integer(0,100000)}};
// Native window read-back: numbers and physical-pixel rectangles only.
const windowChecks={type:'object',additionalProperties:false,required:['requested','confirmed','windows'],properties:{
  requested:integer(1,2),confirmed:integer(0,2),
  windows:{type:'array',maxItems:2,items:{type:'object',additionalProperties:false,required:['index','operation','verified'],properties:{
    index:integer(1,99),operation:choice(['focus','position']),position:choice(['left','right','center','maximize']),verified:{const:true},expected:rectangle,actual:rectangle
  }}}
}};
const resultSchema=freeze({type:'object',required:['message','kind'],additionalProperties:false,properties:{
  message:string(100000),kind:string(40),saved:{type:'boolean'},committed:{type:'boolean'},commitMessage:string(1000),
  evidence:{type:'object',additionalProperties:false,required:['state','method'],properties:{
    state:choice(['verified','handoff','partial','unchanged']),
    method:choice(['uia-invoke','uia-read-back','uia-read','send-input','wiktionary','chrome-tab-read-back','history-scan','bookmark-scan','system-read-back','system-lock-event','system-settings-uri','win32-window','win32-window-state','win32-foreground','win32-geometry','spotify-session','media-session','spotify-uri','browser-url-handoff','timer-read-back','local-state','clipboard-read-back','open-meteo','media-key','speech-started','start-menu-scan','built-in-check','spotify-search-results','chrome-page-load','chrome-current-page','file-read-back','windows-ocr','uia-read-back','uia-dispatch','shell-launch','shell-open-folder','shell-open-file','wikipedia-sources','power-command','chrome-field-read-back']),
    checks:windowChecks
  }},
  visual:{type:'object',additionalProperties:false,required:['values','rows','columns'],properties:{values:{type:'array',maxItems:6,items:{type:'number',minimum:0,maximum:1}},rows:integer(0,1000000),columns:integer(0,1000000)}}
}});
const resultKinds={workstreams:['research'],define:['define'],app:['app'],website:['website'],'start-app':['app','clarify'],address:['website'],'known-folder':['file'],'show-desktop':['window'],keys:['window'],click:['window'],numbers:['window'],dictionary:['dictionary'],undo:['undo'],'recycle-bin':['file'],power:['system'],timer:['timer'],'timer-list':['timer'],'timer-control':['timer','clarify'],'timer-cancel':['timer','clarify'],file:['file'],analyze:['analysis'],report:['report'],note:['note'],export:['file'],search:['website'],'mic-off':['voice'],system:['system'],window:['window'],clipboard:['clipboard','note'],screenshot:['screenshot'],'screen-text':['screen-text'],notes:['note'],'site-find':['website','clarify'],'bookmark-search':['website','clarify'],'history-search':['website','clarify'],research:['research'],files:['file'],task:['task'],recurring:['timer'],snippet:['snippet'],repeat:['repeat'],speak:['speech'],briefing:['briefing'],'app-search':['app-search'],schedule:['schedule'],'clip-history':['clip-history'],weather:['weather'],media:['media'],'now-playing':['media'],stopwatch:['stopwatch'],'folder-connections':['file'],'folder-list':['file'],'folder-read':['file'],'folder-create':['note'],'folder-find':['file'],'folder-report':['report'],'folder-brief':['report'],'folder-reconcile':['report'],'browser-tabs':['browser'],'browser-manage':['browser'],'browser-read':['browser'],'browser-click':['browser'],'browser-type':['browser'],'browser-scroll':['browser'],'browser-fill':['browser'],'browser-download':['file'],'desktop-windows':['desktop'],'desktop-inspect':['desktop'],'desktop-read':['desktop'],'desktop-act':['desktop'],'desktop-focus':['desktop'],'desktop-position':['desktop'],'desktop-split':['desktop']};
const evidenceRequired=new Set(['undo','dictionary','numbers','click','keys','define','browser-manage','history-search','bookmark-search','site-find','timer-control','show-desktop','recycle-bin','power','start-app','address','known-folder','clip-history','speak','briefing','app-search','schedule','system','window','screenshot','screen-text','note','notes','research','files','task','recurring','snippet','weather','media','now-playing','app','website','search','timer','spotify-media','spotify-find','browser-capture','desktop-focus','desktop-position','desktop-split']);
const contracts=freeze(Object.fromEntries(Object.entries(definitions).map(([type,[extension,effect,risk,scopes,properties,required,verification]])=>{
  const info=advertised.find(item=>item.id===type),browser=type.startsWith('browser-'),windows=type.startsWith('desktop-');
  return [type,{id:'talby.'+type,type,version:1,extension,title:info.title,description:info.title+'. '+verification,
    inputSchema:{type:'object',required:['type',...required],additionalProperties:false,properties:{type:{const:type},...properties}},outputSchema:{...resultSchema,required:evidenceRequired.has(type)?[...resultSchema.required,'evidence']:resultSchema.required,properties:{...resultSchema.properties,kind:choice(type.startsWith('spotify-')?resultKinds.app:type==='browser-capture'?['browser','report']:resultKinds[type]),
      ...(type==='timer'?{timerId:string(36)}:{}),
      ...(type==='system'?{undo:{type:'object',additionalProperties:false,required:['type','control'],properties:{type:{const:'system'},control:string(40),level:integer(0,100),state:choice(['on','off'])}}}:{}),
      ...(['note','folder-create','clipboard','screen-text'].includes(type)?{preview:{type:'object',required:['text','truncated'],additionalProperties:false,properties:{text:string(6000),truncated:{type:'boolean'}}}}:{})
    }},
    effect,risk,scopes,authorization:{enforcement:'adapter-specific',approval:['browser-click','browser-type','browser-fill'].includes(type)?'one-use-current-target':type==='folder-create'?'explicit-folder-create-grant':windows?'expiring-window-grant':type.startsWith('folder-')?'connected-folder-scope':effect==='create'||effect==='export'?'explicit-command-or-system-picker':'explicit-command',modelMayGrant:false},
    timeout:{executionMs:type==='browser-capture'?27000:browser&&type!=='browser-tabs'?15000:windows&&type!=='desktop-windows'?5000:type==='app'?15000:null,approvalMs:['browser-click','browser-type','browser-fill'].includes(type)?60000:null,enforcedBy:browser?'browser-bridge':windows?'desktop-bridge':type==='app'?'windows-apps':'executor-cancellation'},
    retry:{automaticAttempts:0,onUncertainOutcome:'inspect-source-before-user-retry'},idempotency:['read'].includes(effect)?'read-only':type==='app'?'observe-before-launch':type==='desktop-position'||type==='desktop-split'?'same-target-layout':'no-replay-guarantee',verification
  }];
})));
function checkSchema(value,schema,path='action'){
  if(schema.anyOf){if(!schema.anyOf.some(option=>{try{checkSchema(value,option,path);return true;}catch{return false;}}))throw new Error('Invalid '+path+'.');return;}
  if(Object.hasOwn(schema,'const')&&value!==schema.const)throw new Error('Invalid '+path+'.');
  if(schema.enum&&!schema.enum.includes(value))throw new Error('Invalid '+path+'.');
  if(schema.type==='object'){
    if(!plain(value))throw new Error('Invalid '+path+'.');
    for(const required of schema.required||[])if(!Object.hasOwn(value,required))throw new Error('Missing '+path+'.'+required+'.');
    for(const key of Object.keys(value)){if(!Object.hasOwn(schema.properties,key))throw new Error('Unexpected '+path+' field.');checkSchema(value[key],schema.properties[key],path+'.'+key);}
  }else if(schema.type==='array'){
    if(!Array.isArray(value)||value.length>(schema.maxItems??Infinity))throw new Error('Invalid '+path+'.');
    for(const item of value)checkSchema(item,schema.items,path);
  }else if(schema.type==='string'){
    if(typeof value!=='string'||value.length<(schema.minLength??0)||value.length>(schema.maxLength??Infinity))throw new Error('Invalid '+path+'.');
  }else if(schema.type==='boolean'){
    if(typeof value!=='boolean')throw new Error('Invalid '+path+'.');
  }else if(schema.type==='number'||schema.type==='integer'){
    if(!Number.isFinite(value)||schema.type==='integer'&&!Number.isSafeInteger(value)||value<(schema.minimum??-Infinity)||value>(schema.maximum??Infinity))throw new Error('Invalid '+path+'.');
  }
}
function actionContract(type){if(!Object.hasOwn(contracts,type))throw new Error('This action is outside Talby’s supported tools.');return contracts[type];}
function validateAction(value){
  if(!plain(value)||typeof value.type!=='string')throw new Error('Invalid action.');
  const contract=actionContract(value.type);checkSchema(value,contract.inputSchema);
  const canonical=validatePlanStep(value);
  // Website URLs always come from the trusted allowlist, never an AI or page.
  if(value.url!==undefined&&value.url!==canonical.url)throw new Error('This website URL does not match its supported destination.');
  return canonical;
}
const requiredEvidence={
  app:[['verified','win32-window']],website:[['handoff','browser-url-handoff']],'start-app':[['verified','win32-window'],['handoff','shell-launch'],['handoff','browser-url-handoff'],['unchanged','start-menu-scan']],address:[['handoff','browser-url-handoff']],'known-folder':[['handoff','shell-open-folder']],'show-desktop':[['handoff','shell-launch']],keys:[['handoff','send-input']],click:[['handoff','uia-invoke'],['verified','uia-read-back'],['unchanged','uia-read']],numbers:[['handoff','uia-invoke'],['verified','uia-read-back'],['unchanged','uia-read']],dictionary:[['verified','local-state'],['unchanged','local-state']],undo:[['verified','local-state'],['unchanged','local-state']],'recycle-bin':[['handoff','shell-open-folder']],power:[['handoff','power-command'],['verified','power-command'],['unchanged','power-command']],
  timer:[['verified','timer-read-back']],
  'timer-control':[['verified','timer-read-back'],['unchanged','timer-read-back'],['unchanged','local-state']],
  system:[['verified','system-read-back'],['handoff','system-read-back'],['verified','system-lock-event'],['handoff','system-lock-event'],['handoff','system-settings-uri']],
  window:[['verified','win32-window-state'],['handoff','win32-window-state']],
  screenshot:[['verified','file-read-back']],
  workstreams:[['verified','file-read-back'],['partial','file-read-back']],
  research:[['verified','wikipedia-sources'],['unchanged','wikipedia-sources']],define:[['verified','wiktionary'],['unchanged','wiktionary']],
  'browser-manage':[['verified','chrome-tab-read-back']],'browser-fill':[['verified','chrome-field-read-back'],['handoff','chrome-field-read-back']],'browser-download':[['verified','file-read-back']],
  note:[['verified','file-read-back']],'site-find':[['handoff','browser-url-handoff'],['unchanged','bookmark-scan']],'bookmark-search':[['verified','bookmark-scan'],['unchanged','bookmark-scan']],'history-search':[['verified','history-scan'],['unchanged','history-scan'],['handoff','browser-url-handoff']],notes:[['verified','file-read-back'],['unchanged','file-read-back'],['handoff','shell-open-file']],
  'screen-text':[['verified','windows-ocr'],['unchanged','windows-ocr'],['verified','clipboard-read-back']],
  files:[['verified','file-read-back'],['handoff','file-read-back']],
  task:[['verified','local-state'],['unchanged','local-state']],recurring:[['verified','local-state'],['unchanged','local-state']],snippet:[['verified','local-state'],['verified','clipboard-read-back']],
  weather:[['verified','open-meteo'],['verified','local-state']],speak:[['verified','local-state'],['verified','speech-started']],briefing:[['verified','local-state']],schedule:[['verified','local-state'],['unchanged','local-state']],'clip-history':[['verified','local-state'],['unchanged','local-state'],['verified','clipboard-read-back']],'app-search':[['verified','start-menu-scan'],['unchanged','start-menu-scan'],['verified','built-in-check']],media:[['handoff','media-key'],['verified','media-session'],['unchanged','media-session'],['handoff','media-session']],'now-playing':[['verified','win32-window-state'],['verified','media-session']],
  'spotify-media':[['verified','spotify-session'],['handoff','spotify-session']],
  'spotify-find':[['verified','spotify-session'],['handoff','spotify-uri'],['partial','spotify-uri'],['partial','spotify-search-results']],
  'desktop-focus':[['verified','win32-foreground']],
  'desktop-position':[['verified','win32-geometry']],
  'desktop-split':[['verified','win32-geometry'],['partial','win32-geometry']]
};
// A verified window result must confirm every requested window against the
// requested target; partial must confirm some but not all.
function checkWindowEvidence(type,evidence,action){
  const checks=evidence.checks,windows=checks?.windows||[];
  if(!checks||checks.confirmed!==windows.length)throw new Error('Invalid result.evidence for this action.');
  const wanted=type==='desktop-focus'?[{index:action?.index,operation:'focus'}]:type==='desktop-position'?[{index:action?.index,operation:'position',position:action?.position}]:[{index:action?.left,operation:'position',position:'left'},{index:action?.right,operation:'position',position:'right'}];
  if(checks.requested!==wanted.length)throw new Error('Invalid result.evidence for this action.');
  const complete=evidence.state==='verified';
  if(complete?checks.confirmed!==wanted.length:!(checks.confirmed>0&&checks.confirmed<wanted.length))throw new Error('Invalid result.evidence for this action.');
  windows.forEach((item,i)=>{const want=wanted[i];
    if(item.operation!==want.operation||want.position&&item.position!==want.position||want.index!=='current'&&item.index!==want.index)throw new Error('Invalid result.evidence for this action.');
    if(item.operation==='position'&&(!item.expected||!item.actual||['x','y','width','height'].some(k=>Math.abs(item.expected[k]-item.actual[k])>2)))throw new Error('Invalid result.evidence for this action.');
  });
}
function validateActionResult(type,value,action){
  checkSchema(value,actionContract(type).outputSchema,'result');
  if(value.timerId&&!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value.timerId))throw new Error('Invalid result.timerId.');
  if(Object.hasOwn(requiredEvidence,type)&&!requiredEvidence[type].some(([state,method])=>value.evidence?.state===state&&value.evidence.method===method))throw new Error('Invalid result.evidence for this action.');
  if(type.startsWith('desktop-')&&Object.hasOwn(requiredEvidence,type))checkWindowEvidence(type,value.evidence,action);
  else if(value.evidence?.checks)throw new Error('Invalid result.evidence for this action.');
  if(type==='system'){
    const control=action?.control||'',settings=/-settings$|^settings$/.test(control),lock=control==='lock',method=value.evidence?.method;
    // Only a keyboard switch may report an unconfirmed read-back; every other value is confirmed or the action fails.
    // A radio switch is either confirmed by reading the radio back or handed to its Settings page.
    const radio=settings&&action?.state!==undefined&&(method==='system-read-back'&&value.evidence.state==='verified'||method==='system-settings-uri');
    if(!radio&&(settings?method!=='system-settings-uri':lock?method!=='system-lock-event':method!=='system-read-back'||value.evidence.state!=='verified'&&control!=='keyboard'&&control!=='screen-off'))throw new Error('Invalid result.evidence for this control.');
  }
  // Every clipboard result except a saved note reports what the clipboard holds now.
  if(type==='clipboard'&&action?.op!=='note'&&!(value.evidence?.method==='clipboard-read-back'&&['verified','unchanged'].includes(value.evidence.state)))throw new Error('Invalid result.evidence for this clipboard action.');
  if(type==='search'){
    const expected=action?.browser==='talby-chrome'?['verified','chrome-page-load']:['handoff','browser-url-handoff'];
    if(value.evidence?.state!==expected[0]||value.evidence.method!==expected[1])throw new Error('Invalid result.evidence for this search.');
  }
  if(type==='browser-capture'){
    const expected=action?.mode==='pdf'?'file-read-back':action?.mode==='open'?'chrome-page-load':'chrome-current-page';
    if(value.evidence?.state!=='verified'||value.evidence.method!==expected||
      (expected==='file-read-back'?(value.kind!=='report'||value.saved!==true):value.kind!=='browser')){
      throw new Error('The requested browser result was not verified.');
    }
  }
  return value;
}
function describeActions(){return Object.values(contracts);}
function policyTools(action){
  const own=actionContract(action.type).id;
  if(action.type==='spotify-find')return [own,'talby.app',...(action.play?['talby.spotify-media']:[])];
  if(action.type==='website'&&action.browser==='chrome')return [own,'talby.app'];
  if(action.type==='search'&&action.browser==='chrome')return [own,'talby.app','talby.website'];
  if(action.type==='search'&&action.browser==='talby-chrome')return [own,'talby.browser-capture','talby.website'];
  if(action.type!=='browser-capture')return [own];
  return [own,...(action.url?['talby.website']:[]),...(action.mode==='open'?[]:['talby.browser-read']),
    ...(action.mode==='pdf'?['talby.report']:[])];
}
function actionReview(value){
  const action=validateAction(value),contract=actionContract(action.type),type=action.type;
  const review={operation:contract.title,target:'Talby on this computer',data:contract.verification,recipient:'No external recipient is added by this action.',reversibility:'Review the result before deciding whether another action is needed.',scope:'One current action. Existing resource permissions still apply.'};
  if(type==='timer')Object.assign(review,{data:'Create a '+action.seconds+'-second '+(action.label?'reminder: '+action.label:'timer')+'.',reversibility:'You can cancel the timer in Talby.'});
  else if(type==='timer-control')Object.assign(review,{data:action.op==='extend'?'Add '+action.minutes+' minutes to the only active timer.':action.op==='pause'?'Pause the only active timer.':'Resume the only paused timer.',reversibility:action.op==='pause'?'Say “resume the timer”.':action.op==='resume'?'Say “pause the timer”.':'Cancel or let the timer finish; added time is not removed automatically.'});
  else if(type==='timer-cancel')Object.assign(review,{data:action.alarm?(action.all?'Cancel all alarms.':'Cancel the only alarm; several alarms require a separate choice.'):action.all?'Cancel all active local timers.':'Cancel the only active timer; multiple timers require a separate choice.',reversibility:'Cancelled timers are not automatically restored.'});
  else if(type==='app')Object.assign(review,{target:action.target,data:'Launch this supported installed application. No arbitrary command is run.',reversibility:'You can close the application yourself. Talby does not undo a launch.'});
  else if(type==='spotify-media'&&action.action==='random')Object.assign(review,{target:'Spotify Desktop',data:'Turn on shuffle in Spotify’s active queue if needed and try to play the next shuffled track.',reversibility:'Spotify’s shuffle setting can be changed from its player.'});
  else if(type==='spotify-find')Object.assign(review,{target:'Spotify Desktop',data:action.query,recipient:'Spotify receives the track link or search query when the desktop app opens it.'});
  else if(type==='website'||type==='search'){
    const siteName=action.site?SEARCH_SITES[action.site].name:'Google';const searchTarget=action.browser==='talby-chrome'?'Google Search in Talby Chrome':action.lucky?'Top '+(action.site?siteName+' ':'web ')+'result'+(action.browser==='chrome'?' in Chrome':''):action.browser==='chrome'?siteName+' search in Chrome':siteName+' search';
    Object.assign(review,{target:type==='website'?action.url:searchTarget,data:type==='search'?(action.lucky?'Open the top '+(action.site?SEARCH_SITES[action.site].name+' ':'')+'result for “'+action.query+'”.':'Search for “'+action.query+'”.'):'Open this supported address in your browser.',recipient:type==='search'?(action.lucky?'DuckDuckGo receives the search query and forwards your browser to the top result, which then receives the visit.':(action.site?SEARCH_SITES[action.site].name:'Google')+' receives the search query when the browser opens.'):'The destination website receives the browser request.',reversibility:'Closing the page does not undo a request already sent.'});
  }
  else if(type==='system')Object.assign(review,{target:'This computer',data:describeControl(action)+'.',reversibility:action.control==='lock'?'Sign in again to unlock.':'You can change it back the same way.'});
  else if(type==='clipboard')Object.assign(review,{target:'Your clipboard',data:({read:'Show the text you copied.',transform:'Change the copied text ('+action.transform+') and put it back on the clipboard.',note:'Save the copied text as a note in a location you choose.',undo:'Put the text from before the last clipboard change back.','copy-answer':'Put the last answer on the clipboard.'})[action.op],reversibility:['transform','copy-answer'].includes(action.op)?'Say “Undo the clipboard change” to put the original back.':'Nothing to undo.'});
  else if(type==='screenshot')Object.assign(review,{target:action.target==='screen'?'Your screen':action.app,data:'Capture '+(action.target==='screen'?'the screen under the pointer':'this app’s window')+' and save it as a new PNG in Pictures\\Screenshots.',recipient:'The picture stays on this computer.',reversibility:'Delete the file if you don’t need it. Talby never replaces an existing file.'});
  else if(type==='define')Object.assign(review,{target:'Wiktionary',data:`Look up “${action.word}”.`,recipient:'Wiktionary receives only the word. Your own AI answers only if Wiktionary has no entry.',reversibility:'Nothing changes.'});
  else if(type==='workstreams')Object.assign(review,{target:'Wikipedia, your own AI and a new file in Documents',data:`${action.compare?'Compare':'Research'} ${action.streams.join(', ')} and save a ${({docx:'Word document',pptx:'PowerPoint presentation',xlsx:'Excel spreadsheet'})[action.format]}.`,reversibility:'Creates a new file; nothing is replaced or sent.'});
  else if(type==='research')Object.assign(review,{target:'Wikipedia and your own AI',data:(action.mode==='verify'?'Check this claim: “':action.mode==='report'?'Write a cited report on “':'Write a cited brief on “')+action.topic+'”.',recipient:'Wikipedia receives only the topic. Your AI receives the topic and the public source text.',reversibility:action.mode==='report'?'A new file is added to Documents\\Talby reports; delete it to undo.':'Nothing is changed.'});
  else if(type==='screen-text')Object.assign(review,{target:action.source==='screen'?'Your screen':'Pictures\\Screenshots',data:action.source==='screenshots'?'Look for “'+action.query+'” in the text of your newest screenshots.':action.source==='screen'?'Capture the screen under the pointer, read its text, then delete the capture.':'Read the text in your newest screenshot.',recipient:'Read on this computer by Windows. Nothing is sent anywhere.',reversibility:'Nothing is changed'+(action.copy?' except the clipboard.':'.')});
  else if(type==='clip-history')Object.assign(review,{target:'Your clipboard history (this session only)',data:({on:'Start keeping what you copy, in memory only, until you turn it off or close Talby.',off:'Stop clipboard history and erase everything it kept.',list:'Show what you copied this session.',find:`Find the ${action.kind||'text'} you copied${action.query?` about “${action.query}”`:''} and put it on the clipboard.`,copy:`Put copied item ${action.item} back on the clipboard.`,pin:`Save copied item ${action.item} as a snippet that is kept.`})[action.op],reversibility:action.op==='pin'?'You can delete the snippet later.':'Nothing is saved to disk.'});
  else if(type==='schedule')Object.assign(review,{target:'Talby’s schedule on this PC',data:action.op==='add'?`Run “${action.text}” on a schedule. It only runs requests that change nothing.`:action.op==='watch'?`Check ${action.url} ${action.interval==='hourly'?'every hour':'once a day'} and tell you when it changes. Only that page is fetched.`:action.op==='stop'?`Stop the scheduled item matching “${action.match}”.`:'List scheduled requests and page watches.',reversibility:action.op==='list'?'Nothing changes.':'Say “Show my scheduled tasks” to review or stop them.'});
  else if(type==='start-app')Object.assign(review,{target:action.name,data:`Open the Start menu app that matches “${action.name}”.`,reversibility:'Close the app to undo.'});
  else if(type==='address')Object.assign(review,{target:action.url,data:'Open this web address in your browser.',recipient:'The website receives the browser request.',reversibility:'Closing the page does not undo a request already sent.'});
  else if(type==='undo')Object.assign(review,{target:'Talby’s most recent change',data:'Put back what Talby changed last, if nothing changed it since.',reversibility:'Do the action again to redo it.'});
  else if(type==='dictionary')Object.assign(review,{target:'Your dictation dictionary',data:action.op==='list'?'Show the words Talby knows.':action.op==='add'?`Add “${action.word}”${action.heard?.length?' (heard as '+action.heard.join(', ')+')':''}.`:`Remove “${action.word}”.`,reversibility:action.op==='list'?'Nothing to undo.':'Say the opposite to undo it.'});
  else if(type==='numbers')Object.assign(review,{target:'The app in front',data:action.op==='find'?`Point at “${action.query}” in the app in front, without clicking.`:action.op==='show'?'Show numbers on the clickable controls.':action.op==='hide'?'Hide the numbers.':`Click number ${action.number}.`,reversibility:action.op==='click'?'Depends on the app.':'Nothing to undo.'});
  else if(type==='click')Object.assign(review,{target:'The app in front',data:`Click “${action.name}”${action.pick?` (match ${action.pick})`:''}.`,reversibility:'Depends on the app.'});
  else if(type==='keys')Object.assign(review,{target:'The app in front',data:describeKeys(action)+'.',reversibility:'Depends on the app: most keys can be undone there with Ctrl+Z.'});
  else if(type==='show-desktop')Object.assign(review,{target:'Windows desktop',data:'Minimize all windows to show the desktop.',reversibility:'Say it again to bring the windows back.'});
  else if(type==='recycle-bin')Object.assign(review,{target:'Recycle Bin',data:'Open the Recycle Bin in File Explorer.',reversibility:'Nothing is deleted.'});
  else if(type==='power')Object.assign(review,{target:'This computer',data:action.op==='cancel'?'Cancel a scheduled shutdown or restart.':action.op==='sleep'?'Put the computer to sleep.':action.op==='signout'?'Sign you out of Windows now. Open apps close.':`${action.op==='shutdown'?'Shut down':'Restart'} the computer${action.delay?` in ${action.delay} seconds`:' now'}.`,reversibility:action.op==='cancel'||action.op==='sleep'?'Nothing is lost.':action.op==='signout'?'Windows asks to save open work first. Sign back in to continue.':action.delay?'Say “Cancel the shutdown” before then.':'Windows asks to save open work first; it cannot be undone after that.'});
  else if(type==='known-folder')Object.assign(review,{target:action.folder,data:'Open this folder in File Explorer.',reversibility:'Nothing changes.'});
  else if(type==='history-search')Object.assign(review,{target:'Your browser history on this PC',data:`Find pages about “${action.query}” you visited${action.when?' ('+action.when.replace('2weeks','last two weeks').replace('2months','last two months')+')':''}, and open the one clear match.`,reversibility:'Nothing in your history changes; at most one page opens in your browser.'});
  else if(type==='bookmark-search')Object.assign(review,{target:'Your browser bookmarks',data:`List bookmarks that match “${action.query}”.`,reversibility:'Nothing changes.'});
  else if(type==='site-find')Object.assign(review,{target:'Your browser bookmarks',data:`Find the bookmarked site for “${action.description}” and open it if one clearly fits.`,reversibility:'Close the tab to undo.'});
  else if(type==='app-search')Object.assign(review,{target:'Start menu',data:action.list?'List the apps in your Start menu.':`Look for “${action.query}” among your Start menu apps.`,reversibility:'Nothing changes.'});
  else if(type==='briefing')Object.assign(review,{target:'Your tasks, reminders and saved place',data:'Read your tasks, reminders and timers, and fetch today’s forecast for your saved place.',reversibility:'Nothing changes.'});
  else if(type==='speak')Object.assign(review,{target:'Talby’s voice',data:{read:'Read the last answer aloud.',selection:'Read the selected text in the app you are using aloud.',stop:'Stop reading.',rate:'Change the speaking speed.',voice:'Change the voice Talby speaks with.',voices:'List the voices installed in Windows.',auto:action.enabled?'Read answers aloud after voice requests.':'Stop reading answers aloud.'}[action.op],reversibility:'Change it back any time.'});
  else if(['task','recurring','snippet','repeat','weather','media','now-playing'].includes(type))Object.assign(review,{target:({task:'Your task list',recurring:'Your repeating reminders',snippet:'Your snippets',repeat:'This conversation',weather:action.place||'Your saved place',media:'The media that is playing','now-playing':'Open media windows'})[type],
    data:type==='weather'?'Ask Open-Meteo for the forecast. Only the place is sent.':type==='media'?'Press the '+action.key+' media key.':type==='snippet'&&action.op==='use'?'Put the snippet on the clipboard.':type==='repeat'?'Show the last answer again.':'Update or read this local list.',
    recipient:type==='weather'?'Open-Meteo receives the place name and coordinates.':'Nothing leaves this computer.',reversibility:type==='task'||type==='recurring'?'Change it back the same way.':'Nothing to undo.'});
  else if(type==='files')Object.assign(review,{target:action.folder||(action.op==='recent'?'Your connected folders':'A connected folder'),data:({mkdir:`Create the folder “${action.name}”.`,copy:`Copy “${action.name}” to “${action.to}”. Existing files are never replaced.`,move:`Move “${action.name}” to “${action.to}”.`,rename:`Rename “${action.name}” to “${action.to}”.`,zip:`Compress “${action.name}” into a new ZIP file.`,extract:`Extract “${action.name}” into a new folder.`,recent:'List files that changed recently.',reveal:`Show “${action.name}” in File Explorer.`,undo:'Undo the last file change. Anything Talby made goes to the Recycle Bin.',open:action.name?`Open “${action.name}” in its usual app.`:`Open your latest ${action.kind}.`,search:`Look inside documents for “${action.query}”. Nothing changes.`,duplicates:'Find files with exactly the same contents. Nothing is deleted.',number:`Preview numbering the ${action.kind==='images'?'pictures':'files'} in “${action.name}”. Nothing is renamed until you confirm.`,sort:`Preview sorting “${action.name}” into folders by type. Nothing moves until you confirm.`,confirm:'Apply the file changes you previewed.',spreadsheet:`Make a new Excel file from “${action.name}”, with summary formulas.`,chart:`Draw a bar chart of “${action.name}” and save it as a new picture.`,newfile:`Create the new text file “${action.name}”${action.text?' with the text below':''}. Existing files are never replaced.`,image:action.edit==='rotate'?`Rotate “${action.name}” and save it as a new picture.`:action.edit==='resize'?`Resize “${action.name}” and save it as a new picture.`:`Save “${action.name}” as a new ${action.format==='png'?'PNG':'JPEG'} file.`})[action.op],reversibility:['recent','reveal'].includes(action.op)?'Nothing changes.':'Say “Undo the last file change” while Talby is open.'});
  else if(type==='window')Object.assign(review,{target:action.app||(action.op==='list'?'Open app windows':'The window you were using'),data:({focus:'Bring this app to the front.',minimize:'Minimize this app’s window.',maximize:'Maximize this app’s window.',restore:'Restore this app’s window.',close:'Ask this app to close. It can still ask you to save.',list:'List the apps with open windows, by name only.'})[action.op],reversibility:action.op==='close'?'Open the app again. Unsaved work is only at risk if you tell the app not to save.':'You can change the window back the same way.'});
  else if(type==='mic-off')Object.assign(review,{data:'Stop Talby’s local microphone worker.',reversibility:'You can enable voice again in Settings.'});
  else if(type.startsWith('folder-')){
    review.target=action.folder?(action.folder+(action.relative?' / '+action.relative:'')):'Connected folder permissions for this profile';
    if(type==='folder-create')Object.assign(review,{data:'Create a new file with the exact note below. Existing files are not overwritten.',recipient:'Anyone with access to the chosen folder may be able to read the new file.',reversibility:'The file persists until you remove it. Talby does not automatically delete it on cancellation.'});
    else if(type==='folder-report')Object.assign(review,{data:'Read up to eight CSV or TSV files at the top level and make a local PDF of their totals. Choose a save location in Windows.',recipient:'Anyone with access to the selected save location may be able to read the PDF.'});
    else if(type==='folder-brief'||type==='folder-reconcile')Object.assign(review,{
      data:type==='folder-brief'?'Read up to eight top-level TXT or Markdown notes. The PDF cites the original notes and lines.':`Compare ${action.left} and ${action.right} using the “${action.key}” column.`,
      recipient:'The PDF is saved to the location you choose. Anyone with access to that location may be able to read it.',
      reversibility:'Source files stay intact. Existing files cannot be replaced by this action.'
    });
    else if(type==='folder-find')review.data='Find regular files with a name or extension matching “'+action.query+'”.';
    else review.data=type==='folder-list'?'List entries inside this explicitly connected folder.':type==='folder-read'?'Read this file locally after checking the current folder permission.':'List the folder grants for this profile.';
  }else if(['file','analyze','note','report','export'].includes(type)){
    review.target=type==='analyze'?'The currently selected local file':'The location you choose in the Windows file dialog';
    if(['note','report','export'].includes(type))Object.assign(review,{data:type==='export'?'Save the full current conversation.':type==='report'?'Save a local PDF of the selected data or conversation.':'Save the exact note below.',recipient:'Anyone with access to the chosen save location may be able to read the saved file.',reversibility:'The saved file persists. An overwrite, if confirmed in Windows, may not be reversible.'});
    else Object.assign(review,{data:type==='file'?'Read a supported text file you choose, up to 256 KB.':'Read the selected file and calculate a table summary locally.',reversibility:'This action does not change the source file.'});
  }else if(type==='browser-manage'){
    Object.assign(review,{target:'Tabs in Talby Chrome',data:action.op==='switch'?'Bring the tab matching “'+action.match+'” to the front.':action.op==='duplicates'?'Close the duplicate tabs listed below, keeping one copy of each page.':action.op==='tidy'?'Close duplicate tabs and finished search pages, listed below.':action.op==='others'?'Close every tab except the one Talby is using.':'Close the tabs matching “'+action.match+'”, listed below.',reversibility:action.op==='switch'?'Nothing closes.':'Press Ctrl+Shift+T in Talby Chrome to reopen a closed tab.'});
  }else if(type==='browser-fill'){
    Object.assign(review,{target:'The form on the current Talby Chrome page',data:action.info?'Fill the matching empty fields with what you said: '+action.info.slice(0,300):'Fill the matching empty fields with what you told Talby earlier in this conversation.',recipient:'The website receives the typed values when you submit; some pages save field changes as you type. Talby never presses submit.',reversibility:'You can change or clear any field yourself before submitting.'});
  }else if(type==='browser-download'){
    Object.assign(review,{target:'A file linked from the current Talby Chrome page',data:'Download '+(action.match?'the file matching “'+action.match+'”':action.pick?'file '+(action.pick===-1?'the last':action.pick)+' of the page’s links':'the '+(action.kind==='pdf'?'PDF':'file')+' the page links to')+' into Downloads as a new file.',recipient:'Talby asks the file’s website for it directly, without your browser sign-in.',reversibility:'The file is saved as a new file in Downloads. Delete it there if you don’t need it.'});
  }else if(type==='browser-capture'){
    review.target=action.url||'The explicitly shared Chrome page';
    review.data=action.mode==='pdf'?'Read the page and save a PDF with source excerpts at a location you choose.':contract.verification;
    review.recipient=action.mode==='ask'?'Your own AI reads the page text to answer: on this PC when on-device AI is on, otherwise your free cloud AI (never for sign-in, mail, banking or health pages).':action.url?'Chrome will contact the named website. Page analysis happens on this device.':'Page analysis happens on this device.';
    if(action.mode==='ask')review.data='Answer “'+action.question+'” from the shared page.';
    if(action.mode==='compare'||action.mode==='tabs'){review.target='Every page open in Talby Chrome or shared with Talby (up to 6)';review.data=action.mode==='compare'?'Compare the open pages'+(action.question?' by '+action.question:'')+', using only what they say.':'Summarize each open page in a sentence or two.';review.recipient='Your own AI reads the pages’ text: on this PC when on-device AI is on, otherwise your free cloud AI (sign-in, mail, banking and health pages stay on this PC).';}
    if(action.mode==='form')Object.assign(review,{data:'List what each field of the form holds now, flag empty required fields and anything the page marks as invalid. Nothing is typed, clicked or submitted; password, card and code fields only show whether they are filled.',recipient:'Read on this PC only. Nothing is sent anywhere.'});
    review.reversibility=action.mode==='pdf'?'The PDF is created as a new file. You can remove it from the chosen location.':'You can close any tab opened for this request.';
  }else if(type.startsWith('browser-')){
    review.target=action.index?'Item '+action.index+' on the explicitly shared Chrome page':'The explicitly shared Chrome page';
    if(['browser-click','browser-type'].includes(type))Object.assign(review,{data:type==='browser-click'?'Prepare a click on this page item. The exact current page and target require a separate browser approval.':'Prepare the exact text below for this field. The exact current page and field require a separate browser approval.',recipient:'The website may receive the interaction or save field changes automatically. Review the destination in the browser approval.',reversibility:'Website actions may have external effects that cannot be undone. No Enter or separate Submit is sent by the typing tool.'});
    else Object.assign(review,{data:type==='browser-scroll'?'Scroll the shared page '+action.direction+'.':type==='browser-read'?'Read the currently shared page text and allowed items.':'List only tabs explicitly shared with Talby.',reversibility:'The page content is not modified by this action.'});
  }else if(type.startsWith('desktop-')){
    review.target=type==='desktop-act'?'Control '+action.element+' ('+action.op+') in connected window '+action.index+(action.op==='type'?' · Text: '+String(action.text||'').slice(0,200):''):type==='desktop-split'?'Connected windows '+action.left+' and '+action.right:action.index?'Connected window '+action.index:'The currently connected Windows windows';
    Object.assign(review,{data:contract.verification,reversibility:['desktop-windows','desktop-inspect','desktop-read'].includes(type)?'This action does not change the application.':type==='desktop-act'?(action.op==='type'?'Talby replaces the text in this field with the text below. Undo it in the app if needed.':'The app reacts as if you used this control yourself. Some apps can’t undo that.'):'You can move or refocus the windows yourself. Talby does not restore the previous layout automatically.'});
  }
  return review;
}
const extensionMetadata=freeze([
  {id:'local-utilities',name:'Local actions',category:'Productivity',description:'Timers, reminders, quick computer controls, app windows, supported app launches and browser destinations.',reads:['Local timers'],writes:['Local timer records'],requires:['Talby running for notifications'],setup:'Use a supported command; no provider account is needed.'},
  {id:'local-files',name:'Files & folders',category:'Files & Desktop',description:'Choose files, connect working folders, read text and tables, and save notes or reports.',reads:['Files selected in Windows','Explicitly connected folders'],writes:['User-selected save locations','New files inside folders granted create access'],requires:['Windows file or folder picker','Explicit read or create access'],setup:'Choose a working folder and its access level in Access & extensions.'},
  {id:'chrome',name:'Chrome',category:'Browser & Web',description:'Read pages in Talby Chrome and approve individual page interactions.',reads:['Text and allowed elements in currently shared tabs'],writes:['Only approved current page items and fields'],requires:['Verified Google Chrome installation','Chrome access switched on'],setup:'Turn on Chrome access, then open a page in the Chrome window Talby starts. The extension is optional for ordinary Chrome tabs.'},
  {id:'windows',name:'Windows',category:'Files & Desktop',description:'Inspect geometry and arrange explicitly connected application windows.',reads:['Chosen window titles and geometry'],writes:['Foreground focus and window position for manage grants'],requires:['Windows','Explicit short-lived window connection'],setup:'Enable Window access, choose a window and select Geometry only or Focus & positioning.'}
]);
function extensionCatalog(state={}, {platform=process.platform}={}){
  if(!plain(state))throw new Error('Invalid extension state.');
  return extensionMetadata.map(meta=>{
    const browser=state.browser||{},desktop=state.desktop||{},access=state.access||{};
    const native=platform==='win32',count=meta.id==='chrome'?(Array.isArray(browser.shared)?browser.shared.length:0):meta.id==='windows'?(Array.isArray(desktop.windows)?desktop.windows.length:0):meta.id==='local-files'?(Array.isArray(access.folders)?access.folders.length:0):0;
    const adapter=meta.id==='chrome'?browser:meta.id==='windows'?desktop:null;
    const status=!native&&['chrome','windows'].includes(meta.id)?'unavailable':adapter?.state==='error'?'error':adapter?.enabled?(count?'connected':'awaiting-selection'):adapter?'setup-required':count?'connected':'available';
    return {...meta,version:1,origin:'Talby first-party',execution:'local',distribution:['chrome','windows'].includes(meta.id)?'development-unsigned':'built-in',status,connectedResources:count,policyEnforcement:'adapter-specific',actions:describeActions().filter(action=>action.extension===meta.id).map(action=>action.id),mayDelete:false,maySend:meta.id==='chrome'?'Only when an individually approved website action causes it':false};
  });
}
module.exports={actionContract,describeActions,validateAction,validateActionResult,actionReview,extensionCatalog,policyTools};
