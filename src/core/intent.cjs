'use strict';
const {rx}=require('./rx.cjs');
const {parseLiveData}=require('./live-data.cjs');
const {parseSystemCommand,validateSystemStep}=require('./system-controls.cjs');
const {parseWindowCommand,validateWindowStep}=require('./window-control.cjs');
const {parseClipboardCommand,validateClipboardStep,parseCopiedTextRequest}=require('./clipboard-tools.cjs');
const {parseScreenshotCommand,validateScreenshotStep}=require('./screenshots.cjs');
const {parseScreenTextCommand,validateScreenTextStep}=require('./screen-text.cjs');
const {parseNotesCommand,validateNotesStep}=require('./quick-notes.cjs');
const {parseSiteFind,validateSiteFindStep,parseBookmarkSearch,validateBookmarkSearchStep}=require('./site-finder.cjs');
const {parseHistorySearch,validateHistorySearchStep}=require('./browser-history.cjs');
const {parseResearchCommand,validateResearchStep}=require('./research.cjs');
const {parseNewsCommand,validateNewsStep}=require('./news.cjs');
const {parseDefineCommand,validateDefineStep}=require('./definitions.cjs');
const {parseFileCommand,validateFileStep}=require('./file-operations.cjs');
const {parseDocumentAsk,validateDocumentAsk}=require('./document-ask.cjs');
const {parseProjectReview,validateProjectReview}=require('./project-review.cjs');
const {parseSpeechCommand,validateSpeechStep}=require('./speech-output.cjs');
const {parsePlanning}=require('./planning.cjs');
const {parseAppSearch,validateAppSearch}=require('./installed-apps.cjs');
const {parseDeliverable,validateDeliverable}=require('./deliverables.cjs');
const {parseWorkstreams,validateWorkstreams}=require('./workstreams.cjs');
const {parseSchedule,validateScheduleStep}=require('./scheduled.cjs');
const {parseSiteSearch,SITES:SEARCH_SITES}=require('./site-search.cjs');
const {parseSearchOpen,parseWatch,canOpenTop}=require('./search-open.cjs');const {parseSiteThen}=require('./site-then.cjs');
const {sessionControl}=require('./session-controls.cjs');
const {parseClipboardHistory,validateClipHistoryStep}=require('./clipboard-history.cjs');
const {parseScreenMemory,validateScreenMemoryStep}=require('./screen-memory.cjs');
const {parseTeach,validateTeachStep}=require('./teach.cjs');
const {parseWeatherCommand,validateWeatherStep}=require('./weather.cjs');
const {parseMediaCommand,validateMediaStep}=require('./media-controls.cjs');
const {parseTaskCommand,parseRecurring,parseRecurringManage,parseSnippetCommand,parseRepeat,validateProductivityStep}=require('./productivity.cjs');
const {parseFocus,parseStopwatch,parseMultipleTimers,parseClockReminder,parseClockAlarm,STOPWATCH_OPS}=require('./everyday-commands.cjs');
const {normalizeRequest}=require('./command-request.cjs');
const {styleRequest}=require('./write-mode.cjs');
const {parseFolderCommand,validateFolderStep}=require('./folder-commands.cjs');
const {parseBrowserCommand,validateBrowserStep,parseChromeSearch}=require('./browser-commands.cjs');
const {parseDesktopCommand,validateDesktopStep}=require('./desktop-commands.cjs');
const {parseSpotifyLookup,parseSpotifyFollowup,spotifyQuery,mediaActions}=require('./spotify-command.cjs');
const {appNames,appKey}=require('./app-catalog.cjs');
const {webAddress,knownFolder,plausibleAppName,KNOWN_FOLDERS}=require('./open-anything.cjs');
const {parseEverydayExtras,validateEverydayStep}=require('./everyday-extras.cjs');
const {parseMeetingCommand}=require('./meeting-notes.cjs');
const {parseUndoCommand,validateUndoStep}=require('./undo-journal.cjs');
const {parseDictionaryCommand,validateDictionaryStep}=require('./dictionary-learning.cjs');
const {parseKeyCommand,validateKeyStep,parseClickCommand,validateClickStep,parseNumbersCommand,validateNumbersStep}=require('./key-press.cjs');
const WEBSITES = Object.freeze({
  chess:'https://www.chess.com/play/computer',sudoku:'https://sudoku.com/',solitaire:'https://solitr.com/',
  '2048':'https://play2048.co/',minesweeper:'https://minesweeper.online/',wordle:'https://www.nytimes.com/games/wordle/',
  youtube:'https://www.youtube.com/', 'youtube analytics':'https://studio.youtube.com/', spotify:'https://open.spotify.com/', google:'https://www.google.com/', gmail:'https://mail.google.com/', calendar:'https://calendar.google.com/', notion:'https://www.notion.so/',
  // Everyday sites people open by name. Apps that also have a website (Discord, Teams…) open the installed app first.
  reddit:'https://www.reddit.com/',netflix:'https://www.netflix.com/',amazon:'https://www.amazon.com/',wikipedia:'https://www.wikipedia.org/','google maps':'https://www.google.com/maps',
  linkedin:'https://www.linkedin.com/',instagram:'https://www.instagram.com/',twitter:'https://x.com/',facebook:'https://www.facebook.com/','google drive':'https://drive.google.com/',
  'google docs':'https://docs.google.com/','google sheets':'https://sheets.google.com/','google slides':'https://slides.google.com/','google photos':'https://photos.google.com/',
  'google translate':'https://translate.google.com/',github:'https://github.com/',twitch:'https://www.twitch.tv/',pinterest:'https://www.pinterest.com/',tiktok:'https://www.tiktok.com/',
  ebay:'https://www.ebay.com/',chatgpt:'https://chatgpt.com/',claude:'https://claude.ai/','prime video':'https://www.primevideo.com/','disney plus':'https://www.disneyplus.com/'});
const aliases=Object.freeze({
  ημερολογιο:'calendar','youtube studio':'youtube analytics','google calendar':'calendar',
  maps:'google maps','x.com':'twitter','disney+':'disney plus','gdrive':'google drive','βικιπαιδεια':'wikipedia'
});
const openVerbs='open|launch|start|ανοιξε|ανοιγμα|εκκινησε';
const openTarget=rx('^(?:'+openVerbs+')\\s+(?:(?:me|μου)\\s+)?(?:(?:the|my|το|τον|τη|την|τα)\\s+)?');
function normalize(text) { return text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim(); }
function parseOpenTarget(raw,{onlyNative=false}={}){
  const name=normalize(raw).replace(/^(?:(?:the|my|το|τον|τη|την|τα)\s+)/,'').replace(/[.!?;;]+$/,'').replace(/(?:,?\s+(?:please|only|for me))+$/,'').replace(/\s+(?:app|application|program)$/,'')
    .replace(/\s+(?:in|on|from)\s+(?:(?:my|the|this)\s+)?(?:windows(?: desktop| pc)?|desktop|computer)$/,'').trim();
  const key=appKey(name)||appKey(name.replace(/ (?:browser|window)$/,''));
  if(key)return {type:'app',target:key};
  const canonical=Object.hasOwn(aliases,name)?aliases[name]:name;
  if(onlyNative)return null;
  if(Object.hasOwn(WEBSITES,canonical))return {type:'website',target:canonical,url:WEBSITES[canonical]};
  if(/^(?:spotify|σποτιφαι) (?:in (?:the )?browser|web|στον browser)$/.test(name))return {type:'website',target:'spotify',url:WEBSITES.spotify};
  const browser=name.match(/^(.+?) (?:in|using) (?:google )?chrome$/);
  if(browser){
    const key=Object.hasOwn(aliases,browser[1])?aliases[browser[1]]:browser[1];
    if(Object.hasOwn(WEBSITES,key))return {type:'website',target:key,url:WEBSITES[key],browser:'chrome'};
  }
  return null;
}
// Anything else after "open": a typed web address, a standard folder, or any app in the Start menu.
function openAnything(rawName){
  const name=String(rawName||'').replace(/^(?:(?:the|my|το|τον|τη|την|τα)\s+)(?=\S+\.\S)/i,'').replace(/[.!?;]+$/,'').trim();
  if(!name)return null;
  const address=webAddress(name);if(address)return {type:'address',host:address.host,url:address.url};
  const folder=knownFolder(name);if(folder)return {type:'known-folder',folder};
  if(/^(?:the )?folder (?:of|for|with) (?:my |the )?(?:latest|last|most recent|newest) download$/i.test(name))return {type:'known-folder',folder:'downloads'};
  const app=name.replace(/^(?:the|my)\s+/i,'').replace(/\s+(?:app|application|program)$/i,'').trim();
  if(plausibleAppName(app))return {type:'start-app',name:app.slice(0,40)};
  return null;
}
const COMMAND_VERB=/^(?:type|press|hit|set|play|search|turn|mute|unmute|take|save|write|close|show|remind|snap|put|go|minimi[sz]e|maximi[sz]e|pause|resume|lock|switch|scroll|click|copy|paste|start|stop|move|arrange|split|tell|watch|give|read|find|make|add|send|select|cut|undo|redo|delete|zoom|refresh|reload|print|bookmark|clear|scratch)\b/;
function parseAppList(text){
  const request=normalize(text);
  const prefix=request.match(openTarget);
  if(!prefix)return null;
  const names=request.slice(prefix[0].length).split(/\s*,\s*(?:(?:and|και)\s+)?|\s+(?:and|και|&)\s+/);
  if(names.length<2||names.some(name=>!name))return null;
  // "Open Notepad and type hello", "Open Word, set a timer…": a later command verb ends the app list.
  if(names.slice(1).some(name=>COMMAND_VERB.test(name)))return null;
  // "Open Discord and Spotify": built-in apps first, then any Start menu app (only after open or launch).
  const anyApp=/^(?:open|launch|ανοιξε)\s/.test(prefix[0]);
  // "Open my email and calendar": each name may carry its own "my".
  const actions=names.map(raw=>{const name=raw.replace(/^(?:my|the)\s+/i,'');if(anyApp&&/^(?:e-?mail|inbox)$/i.test(name))return {type:'start-app',name:'mail'};
    return parseOpenTarget(name,{onlyNative:true})||(anyApp&&plausibleAppName(name)?{type:'start-app',name:name.trim().slice(0,40)}:null);});
  if(actions.some(action=>!action))return null;
  if(actions.length>6)throw new Error('Split your request into at most six local actions.');
  return actions;
}
const DURATION_WORDS={zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90,ενα:1,ενας:1,μια:1,δυο:2,τρια:3,τρεις:3,τεσσερα:4,τεσσερις:4,πεντε:5,εξι:6,επτα:7,εφτα:7,οκτω:8,οχτω:8,εννεα:9,εννια:9,δεκα:10,εντεκα:11,δωδεκα:12,δεκατρια:13,δεκατεσσερα:14,δεκαπεντε:15,δεκαεξι:16,δεκαεπτα:17,δεκαοκτω:18,δεκαεννεα:19,εικοσι:20,τριαντα:30,σαραντα:40,πενηντα:50,εξηντα:60,εβδομηντα:70,ογδοντα:80,ενενηντα:90,εκατο:100,δεκατρεις:13,δεκατεσσερις:14,δεκαεφτα:17,δεκαοχτω:18,δεκαεννια:19,εναμιση:1.5,εναμισι:1.5,μιαμιση:1.5,μιαμισι:1.5,δυομισι:2.5,τρεισημισι:3.5,τρισημισι:3.5,τεσσερισημισι:4.5,πεντεμισι:5.5,μιση:0.5,μισο:0.5};
const DURATION_UNITS='hours?|hrs?|minutes?|mins?|seconds?|secs?|ωρες|ωρα|ωρων|λεπτα|λεπτο|λεπτων|δευτερολεπτα|δευτερολεπτο|δευτερολεπτων';
// Built once: these used to be rebuilt on every request.
const HALF_AFTER=rx('(\\d+(?:\\.\\d+)?) (?:and|και) (?:a half|0\\.5) ('+DURATION_UNITS+')(?=$|[\\s,])','gu');
const HALF_TRAILING=rx('(\\d+(?:\\.\\d+)?) ('+DURATION_UNITS+') (?:and|και) (?:a half|0\\.5)(?! (?:'+DURATION_UNITS+'))(?=$|[\\s,])','gu');
function durationNumbers(text){
  const words=DURATION_WORDS;
  const prepared=text.replace(/\b(\d{1,2})h ?(\d{1,2})\b( ?(?:minutes?|mins?|m)\b)?/g,(m,h,min)=>h+' hours '+min+' minutes').replace(/\b(\d{1,3})m\b/g,'$1 minutes').replace(/\b(?:one|a) hundred\b|\bhundred\b/g,'100').replace(/\ba couple of (?=(?:seconds|minutes|hours)\b)/g,'2 ').replace(/one and a half/g,'1.5').replace(/half an? hour/g,'0.5 hour').replace(/half an? minute/g,'0.5 minute')
    .replace(/\bthree quarters of an hour\b/g,'0.75 hour').replace(/\b(?:an? )?quarter (?:of an )?hour\b/g,'0.25 hour')
    .replace(/(?:^|\s)τρια τεταρτα(?: της ωρας)?(?=\s|$)/gu,' 0.75 ωρα').replace(/(?:^|\s)(?:ενα )?τεταρτο(?: της ωρας)?(?=\s|$)/gu,' 0.25 ωρα')
    .replace(/\b(?:an?) (?=(?:hours?|minutes?|seconds?)\b)/g,'1 ');
  const output=[];let value=null;for(const token of prepared.split(/\s+/)){if(Object.hasOwn(words,token)){value=(value??0)+words[token];}else{if(value!==null){output.push(String(value));value=null;}output.push(token);}}if(value!==null)output.push(String(value));
  // "2 and a half hours", "3 minutes and a half", "δύο ώρες και μισή" are one duration.
  return halves(output.join(' ').replace(HALF_AFTER,(_,n,u)=>(Number(n)+0.5)+' '+u)
    .replace(HALF_TRAILING,(_,n,u)=>(Number(n)+0.5)+' '+u));
}
// “An hour and a half”, “2 and a half minutes” and “1 ώρα και μισή” are one
// duration, never two clauses or a whole-hour truncation.
const durationUnit='hours?|hrs?|minutes?|mins?|seconds?|secs?|ωρες|ωρα|ωρων|λεπτα|λεπτο|λεπτων|δευτερολεπτα|δευτερολεπτο|δευτερολεπτων';
function halves(text){
  const plus=n=>String(Number(n.replace(',','.'))+0.5);
  return text.replace(/\b(?:a|an) (?=hours?\b|minutes?\b)/g,'1 ')
    .replace(rx('(\\d+(?:[.,]\\d+)?) ('+durationUnit+') (?:and a half|και (?:μιση|μισο|0\\.5))(?=$|[\\s,.!?])','gu'),(_,n,u)=>plus(n)+' '+u)
    .replace(rx('(\\d+) (?:and a half|και (?:μιση|μισο|0\\.5)) ('+durationUnit+')(?=$|[\\s,.!?])','gu'),(_,n,u)=>plus(n)+' '+u);
}
const durationFragment=rx('^(?:(?:a|an) )?(?:half|μιση|μισο|0[.,]5|\\d+(?:[.,]\\d+)? ?(?:'+durationUnit+'))$','u');
// Keep the reminder body literal, including numbers and other action verbs.
function parseReminder(clean) {
  const body = clean.replace(/^(?:remind me|(?:υπενθ|θ)[ύυ]μισ[έε](?: μου)?)\s*/iu, '').replace(/[.!?;;]+$/, '').trim();
  const leading = !/^(?:to|να)\s/iu.test(body) && body.match(/^(?:(?:in|after|σε|μετ[άα] απ[όο])\s+)?(.+?)(?:\s+(?:to|για να|να)\s+(.+))?$/iu);
  const trailing = !leading && body.match(/^(?:to|να)\s+(.+)\s+(?:in|after|σε|μετ[άα] απ[όο])\s+(.+)$/iu);
  const duration = leading?.[1] || trailing?.[2];
  const label = leading?.[2] || trailing?.[1] || 'Your reminder';
  if (duration) {
    const numeric = durationNumbers(normalize(duration).replace(/(?<=[a-z])-(?=[a-z])/g, ' '))
      .replace(/\b(?:a|an) (?=hour|minute|second)/g, '1 ');
    const unit = /(-?\d+(?:[.,]\d+)?)\s*(hours?|hrs?|minutes?|mins?|seconds?|secs?|ωρες|ωρα|ωρων|λεπτα|λεπτο|λεπτων|δευτερολεπτα|δευτερολεπτο|δευτερολεπτων)(?=$|[\s,])/gu;
    const remainder = numeric.replace(unit, '').replace(/(?:^|\s)(?:and|και)(?=\s|$)|[\s,]/gu, '');
    const parts = [...numeric.matchAll(unit)];
    if (!remainder && parts.length && parts.every(part => Number(part[1].replace(',', '.')) > 0)) {
      const result = parseIntent('timer ' + parts.map(part => part[0]).join(' '));
      if (result.type === 'timer') return {...result, label: label.slice(0, 240)};
      return result;
    }
  }
  const folded = normalize(body);
  // Say plainly what Talby can't hold yet, instead of asking for a time the person already gave.
  const far = folded.match(/(?:\s|^)(?:(?:on|by|for|this|next|coming) )*(?:the )?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|weekend|week|month|year|day after tomorrow|(?:in )?(?:\d+|two|three|four|five|six|seven|a few|a couple of|a) (?:days?|weeks?|months?)|\d{1,2}(?:st|nd|rd|th)|(?:january|february|march|april|may|june|july|august|september|october|november|december) \d{1,2}(?:st|nd|rd|th)?)(?=\s|$)/);
  if (far && !/^(?:in )?(?:a|an)? ?(?:\d+ )?(?:minutes?|hours?|seconds?)/.test(far[0].trim())) {
    // Name the task-list route with the person's own words, because a task can hold any date.
    const task = folded.replace(far[0], ' ').replace(/(?:^|\s)(?:at|around) \S+(?: [ap]m)?(?=\s|$)/, ' ').replace(/^\s*(?:to|about)\s+/, '').replace(/\s+(?:to|about)\s+/, ' ').replace(/\s+/g, ' ').trim();
    const when = far[0].trim().replace(/^(?:on|for|by) /, '').replace(/\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|may|june|july|august|september|october|november|december)\b/g, w => w[0].toUpperCase() + w.slice(1));
    // Only suggest a phrasing that Talby itself reads as a dated task.
    const offer = task && task.length <= 60 && (/^in /.test(when) ? [`Add task ${task} ${when}`] : [`Add task ${task} by ${when}`]).find(text => { const step = parseIntent(text); return step.type === 'task' && step.due && step.title === task; });
    const hint = offer ? ` Say “${offer}” to keep it on your task list.` : ' You can keep it on your task list instead.';
    // A bare weekday only lacks a time: ask for one, and still offer the task list.
    if (/^(?:this |next |coming )?(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)$/.test(when) && task && task.length <= 60)
      return {type:'clarify', message:`What time on ${when.replace(/^(?:this|next|coming) /,'')}? Say “Remind me on ${when.replace(/^(?:this|next|coming) /,'')} at 9 AM to ${task}”.` + (offer ? ` Or say “${offer}” to keep it on your task list.` : ''), clarification:{kind:'timer'}};
    return {type:'clarify', message:'Talby reminders ring at a time within the next week, so I can’t set that one yet.' + hint};
  }
  if (/(?:^|\s)tomorrow(?:\s|$)/.test(folded) && !/\d|noon|midnight/.test(folded)) {
    // No time given: 9 AM, the default people choose most, instead of one more question. The reply shows the time.
    const rest = body.replace(/\btomorrow\b/i, ' ').replace(/\s+/g, ' ').trim().replace(/^(?:to|about)\s+/i, '');
    if (rest && !/\b(?:minutes?|hours?|seconds?|mins?|hrs?|in|or|after|for|every|each)\b/.test(folded)) { const again = parseIntent('Remind me tomorrow at 9 AM to ' + rest); if (again.type !== 'clarify' && again.type !== 'ai') return again; }
    return {type:'clarify', message:'What time tomorrow? Try “Remind me tomorrow at 9 to call the bank”.'};
  }
  return {type:'clarify', message:'When should I remind you? Try “Remind me to call Alex in five minutes”.'};
}
// An alarm is a labelled timer: "in 20 minutes" counts down, "for 7 am" rings at the next 07:00
// (parseClockAlarm). Anything else asks again instead of guessing.
// Spoken clock times: "six thirty" -> "6:30", "half past seven" -> "7:30", "quarter to seven" -> "6:45", "eight o'clock" -> "8".
const HOUR_WORDS={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12};
const MINUTE_WORDS={'fifty five':55,'fifty':50,'forty five':45,'forty':40,'thirty five':35,'thirty':30,'twenty five':25,'twenty':20,'fifteen':15,'ten':10,'oh five':5,'oh ten':10,'oh one':1,'oh two':2,'oh three':3,'oh four':4,'oh six':6,'oh seven':7,'oh eight':8,'oh nine':9};
// "six thirty" would otherwise be added up as a duration (36): read hour + minute words as a clock first.
function clockWords(text){
  const minute=Object.keys(MINUTE_WORDS).sort((a,b)=>b.length-a.length).join('|').replace(/ /g,'[ -]');
  return String(text).replace(rx(`\\b(${Object.keys(HOUR_WORDS).join('|')}) (${minute})(?! ?(?:minutes?|mins?|hours?|hrs?|seconds?|secs?|days?|weeks?|percent|%))\\b`,'gi'),
    (_m,h,mm)=>HOUR_WORDS[h.toLowerCase()]+':'+String(MINUTE_WORDS[mm.toLowerCase().replace(/-/g,' ')]).padStart(2,'0'));
}
function spokenClock(text){
  return String(text)
    .replace(/\b(?:half past|half after) (\d{1,2})\b/g,'$1:30')
    .replace(/\bquarter (?:past|after) (\d{1,2})\b/g,'$1:15')
    .replace(/\bquarter (?:to|till|before) (\d{1,2})\b/g,(_m,h)=>((Number(h)+10)%12+1)+':45')
    .replace(/\b(\d{1,2}) o'?clock\b/g,'$1')
    .replace(/\b(\d{1,2}) (\d{2})(?= ?(?:am|pm|a\.m\.|p\.m\.|in the (?:morning|evening|afternoon)|tonight|tomorrow|$))/g,(m,h,mm)=>Number(h)<=24&&Number(mm)<60?h+':'+mm:m);
}
function parseAlarm(rest,greek){
  const relative=rest.match(/^(?:in|for|after|σε|για|μετα απο)\s+(.+)$/u);
  if(relative){
    const timer=parseIntent('Set a timer for '+relative[1]);
    if(timer.type==='timer')return {...timer,label:greek?'Ξυπνητήρι':'Alarm'};
  }
  const clock=parseClockAlarm(spokenClock(durationNumbers(clockWords(rest))),greek);if(clock)return clock;
  return {type:'clarify',message:greek?'Πότε να χτυπήσει; Πες «Βάλε ξυπνητήρι στις 7 το πρωί» ή «σε 20 λεπτά».':
    'When should it ring? Say “Set an alarm for 7 AM” or “Set an alarm in 20 minutes”.',clarification:{kind:'timer',slots:{alarm:true}}};
}
// Timer control by voice. Without a timer word nothing matches, so "pause" stays a media key.
function parseTimerControl(s){
  const T='(?:(?:the|my|this|that) )?(?:timer|alarm|reminder|countdown)';const G='(?:το |την )?(?:χρονομετρο|ξυπνητηρι|υπενθυμιση)';
  if(rx(`^(?:pause|hold|freeze) ${T}$|^(?:παγωσε|παυσε|σταματα προσωρινα) ${G}$`).test(s))return {type:'timer-control',op:'pause'};
  if(rx(`^(?:resume|unpause|continue) ${T}$|^(?:συνεχισε|ξεκινα ξανα) ${G}$`).test(s))return {type:'timer-control',op:'resume'};
  const m=s.match(rx(`^(?:add|put) (\\d{1,3}) (?:more )?(minutes?|mins?|hours?) (?:to|on) ${T}$|^(?:extend|snooze) ${T} (?:by|for) (\\d{1,3}) (minutes?|mins?|hours?)$|^(?:give me|i need) (\\d{1,3}) more (minutes?|mins?)$|^(?:προσθεσε|βαλε) (\\d{1,3}) (?:ακομα )?(λεπτα|λεπτο|ωρα|ωρες) (?:στο |στην )?(?:χρονομετρο|ξυπνητηρι|υπενθυμιση)$`));
  if(m){const n=Number(m[1]||m[3]||m[5]||m[7]),unit=m[2]||m[4]||m[6]||m[8];const minutes=/^(?:h|ω)/.test(unit)?n*60:n;
    if(!Number.isInteger(minutes)||minutes<1||minutes>240)return {type:'clarify',message:/[\u0370-\u03ff]/.test(s)?'Μπορώ να προσθέσω από 1 λεπτό έως 4 ώρες.':'I can add between 1 minute and 4 hours to a timer.',clarification:{kind:'command'}};
    return {type:'timer-control',op:'extend',minutes};}
  // Snooze comes after an alarm has rung, when no timer is left to extend: it sets a new 5-minute alarm.
  if(/^snooze(?: (?:the |my |this )?(?:alarm|timer|reminder))?(?: for 5 minutes)?$|^αναβολη$/.test(s))return {type:'timer',seconds:300,label:/αναβολη/.test(s)?'Αναβολή ξυπνητηριού':'Snoozed alarm'};
  return null;
}
// Phones and many keyboards type ’ in contractions (“What’s playing?”). When a request with one is not
// understood, read it again with a plain apostrophe; text that already worked keeps its typography.
// People correct themselves mid-sentence: "Open Spotify, no, YouTube", "Set a timer for 5 minutes,
// actually 10". Only the correction runs. The part after the correction word is read alone, then with
// the first part's verb ("open") or with the number swapped in, and only a confident action is taken.
const {takenBack}=require('./take-back.cjs');
const CORRECTION=/^(.{3,120}?)(?:,\s*|\s+)(?:no(?:,? no)?(?:,? wait)?|nope|sorry|i mean|i meant|actually|wait(?:,? no)?|scratch that|make (?:that|it)|or rather|όχι|οχι|εννοώ|εννοω|ή μάλλον|ή μαλλον|συγγνώμη|συγνώμη|συγγνωμη)[,.]?\s+(.{1,120})$/i;
// A marker said between commas ("10, no, 15") or a spoken repair phrase is a deliberate correction;
// only these may swap words, so "open Spotify no ads" never becomes "open ads".
const DELIBERATE=/(?:,\s*(?:no|nope|sorry|wait)\b|\bsorry,? (?:i meant?|make it)\b|\b(?:i mean|i meant|actually|scratch that|make (?:that|it)|or rather|no,? wait|wait,? no)\b|(?:,\s*|\s)(?:όχι|οχι|εννοώ|εννοω|ή μάλλον|ή μαλλον|συγγνώμη|συγνώμη|συγγνωμη)(?=[\s,.]|$))/i;
const NUM_WORD='zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|ninety|half';
const NUMBER=rx(`(?:\\d+(?:[.:,]\\d+)?|\\b(?:${NUM_WORD})\\b)`,'i');
const LAST_NUMBER=rx(`(?:\\d+(?:[.:,]\\d+)?|\\b(?:${NUM_WORD})\\b)(?!.*(?:\\d|\\b(?:${NUM_WORD})\\b))`,'i');
const BARE_NUMBER=rx(`^(?:\\d+(?:[.:,]\\d+)?|${NUM_WORD})(?:\\s*(?:am|pm|a\\.m\\.|p\\.m\\.))?$`,'i');
const SELF_CORRECTED=new WeakSet();
const isSelfCorrected=intent=>!!intent&&typeof intent==='object'&&SELF_CORRECTED.has(intent);
// Candidate readings of "<before>, no, <after>", most specific first:
// "timer for 10 minutes, no, 15" keeps "minutes"; "timer for 10, no, 15 minutes" and
// "remind me at 5, no, 6 to call Mom" replace from the old number on; "turn the volume up, no,
// down" swaps the last word(s) but never the verb.
function correctionTries(before,after,deliberate,earlier){
  const tries=[];const b=before.trim();
  // A correction of the thing a request was about ("search for MrBeast, actually PewDiePie") swaps that phrase
  // in the earlier words. It never turns the corrected words alone into a new request ("open PewDiePie").
  if(deliberate&&earlier&&!NUMBER.test(after))for(const key of ['query','text','name','target']){const v=earlier[key];
    if(typeof v==='string'&&v.length>=2&&b.toLowerCase().endsWith(v.toLowerCase())&&!v.includes(' and '))tries.push(b.slice(0,b.length-v.length)+after);}
  const last=LAST_NUMBER.exec(b);
  if(last&&NUMBER.test(after.split(/\s+/)[0])&&rx(`^${NUMBER.source}`,'i').test(after)){
    const head=b.slice(0,last.index),tail=b.slice(last.index+last[0].length);
    if(BARE_NUMBER.test(after))tries.push(head+after+tail);
    tries.push(head+after);
  }
  // "Remind me at five, no, at six" and "on Spotify, no, on YouTube": the same small word marks what to replace.
  const prep=/^(at|on|in|to|from|for|by)\s+\S/i.exec(after);
  if(prep&&deliberate){const at=b.toLowerCase().lastIndexOf(' '+prep[1].toLowerCase()+' ');if(at>0)tries.push(b.slice(0,at+1)+after);}
  // "Remind me to call Anna, no, Maria, at five": one word is replaced and the sentence goes on.
  const middle=deliberate&&/^([\p{L}'’-]+),?\s+((?:at|on|in|to|for|from|tomorrow|today|tonight)\b.*)$/iu.exec(after);
  if(middle&&!NUMBER.test(middle[1]))tries.push(b.replace(/\S+$/,middle[1])+' '+middle[2]);
  if(last&&/,/.test(after)&&new RegExp(`^${NUMBER.source},\\s`,'i').test(after))tries.push(b.slice(0,last.index)+after.replace(/,\s*/,' '));
  // "Close Chrome, no, Notepad" closes Notepad. A bare name must never flip closing into opening.
  const keep=/^((?:force )?close|quit|exit|minimi[sz]e|maximi[sz]e|restore|hide|mute|unmute|pause|stop)\b/i.exec(b);
  if(keep&&deliberate&&after.split(/\s+/).length<=3&&!/^(?:open|play|launch|start|close|quit|exit|minimi[sz]e|maximi[sz]e|restore|hide|show|mute|unmute|pause|stop|set|turn|switch|go)\b/i.test(after))return [...tries,keep[1]+' '+after];
  tries.push(after);
  const verb=/^(open|play|launch|start|close|search for|search|set|turn|switch to|go to|show|find)\b/i.exec(b);
  if(verb&&deliberate)tries.push(verb[1]+' '+after);
  // A bare new number ("set a timer for twenty minutes, actually twelve"): keep the unit, swap the number.
  if(deliberate&&/^[\w-]+$/.test(after)&&/\b(?:minutes?|mins?|hours?|hrs?|seconds?|secs?)\b/i.test(b))tries.push(b.replace(/\b[\w-]+(\s+(?:minutes?|mins?|hours?|hrs?|seconds?|secs?)\b)/i,after+'$1'));
  const words=b.split(/\s+/),n=after.split(/\s+/).length;
  if(deliberate&&words.length>=2&&n<=3&&!NUMBER.test(after))for(const k of new Set([Math.min(n,words.length-1),1]))tries.push(words.slice(0,words.length-k).join(' ')+' '+after);
  return tries;
}
function corrected(raw){
  const text=raw.trim().replace(/[.!]+$/,'');const m=CORRECTION.exec(text);if(!m)return null;
  // “No rush”, “no later than five” and “no ads” are part of the request, not a correction of it.
  if(/\bno (?:rush|hurry|worries|problem|pressure|stress|big deal|matter|need|longer|more|less|later|earlier|sooner|ads?|sound|one|idea)\b/i.test(text))return null;
  const before=m[1],after=m[2].replace(/^(?:(?:no|wait|sorry|actually|i mean|i meant|make (?:it|that)(?: to)?|όχι|οχι|εννοώ|εννοω|ή μάλλον|ή μαλλον|συγγνώμη|συγνώμη|συγγνωμη)[,.]?\s+)+/i,'').trim(),earlier=parseIntentOnce(before);if(!earlier||earlier.type==='ai'||!after)return null;
  const afterBare=after.replace(/^(?:το|τον|την|τη|τα|τις|ο|η)\s+(?=\S)/i,'');
  for(const attempt of correctionTries(before,/[\u0370-\u03ff]/.test(after)?afterBare:after,DELIBERATE.test(text),earlier)){let next;try{next=parseIntentOnce(attempt);}catch{continue;}if(next&&next.type!=='ai'&&next.type!=='clarify'){if(typeof next==='object')SELF_CORRECTED.add(next);return next;}}
  return null;
}
function parseIntent(raw){
  if(takenBack(raw))return {type:'cancel'};
  const fixed=typeof raw==='string'&&raw.length<=260?corrected(raw):null;if(fixed)return fixed;
  const first=parseIntentOnce(raw);
  if(first?.type==='ai'){const meant=typoFixed(raw);if(meant)return meant;}
  if(first?.type!=='ai'||typeof raw!=='string'||!/[\u2018\u2019]/.test(raw))return first;
  const again=parseIntentOnce(raw.replace(/[\u2018\u2019]/g,"'"));
  return again?.type==='ai'?first:again;
}
// "opn spotify", "volum up": one slip in a command word is forgiven (CAT-A645). Only for a short request, only when
// the words as typed mean nothing here, and only when the mended words are an action that is easy to take back.
const SLIP_WORDS=['open','volume','timer','weather','brightness','screenshot','spotify','notepad','calculator','settings','minutes','seconds','remind'];
const oneSlip=(a,b)=>{if(a===b||Math.abs(a.length-b.length)>1)return false;let i=0;while(a[i]===b[i])i++;
  return a.slice(i+1)===b.slice(i+1)||a.slice(i)===b.slice(i+1)||a.slice(i+1)===b.slice(i)||a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2);};
const REAL=new Set(['oven','upon','pen','tier','time','times','tiger','timber','whether','leather','feather','second','minute','setting','volumes','opens','opened','mind','rewind','remand']);
function typoFixed(raw){
  if(typeof raw!=='string'||raw.length>60||/[?\n]/.test(raw))return null;
  const words=raw.trim().split(/\s+/);if(words.length>7)return null;
  let slips=0;const mended=words.map(word=>{const low=word.toLowerCase();if(low.length<3||SLIP_WORDS.includes(low)||REAL.has(low))return word;
    const meant=SLIP_WORDS.filter(known=>oneSlip(low,known));if(meant.length!==1)return word;slips++;return meant[0];});
  if(slips!==1)return null;
  const step=parseIntentOnce(mended.join(' '));
  return ['app','timer','weather','screenshot'].includes(step?.type)||step?.type==='system'&&/^(?:volume-|brightness-|mute$|unmute$)/.test(step.control)?step:null;
}
function parseIntentOnce(raw) {
  if(typeof raw !== 'string' || !raw.trim() || raw.length>8000) throw new Error('Write a command between 1 and 8,000 characters.');
  let clean=normalizeRequest(raw);
  // An already captured, narrow app-open request may contain a misheard
  // salutation. This does not add “Toby” to the always-listening wake detector.
  const capturedOpen=clean.match(/^(?:hey|hi)\s+toby[, :]\s*(open (?:spotify|(?:google )?chrome|notepad|calculator)[.!?]*)$/i);
  if(capturedOpen)clean=capturedOpen[1];
  // "Go to the top" is scrolling, not an app called Top.
  {const t=/^(?:go to|switch to|jump to) (?:the )?(?:(?:first|second|third|fourth|fifth|sixth|seventh|eighth|last) tab|tab (?:number )?\d)[.!]?$/i.exec(raw.trim().replace(/^(?:hey |ok |okay )?talby[,!]?\s*/i,'').replace(/\s+please$/i,''));if(t){const k=parseKeyCommand(t[0].toLowerCase().replace(/[.!]$/,''));if(k)return validateKeyStep(k);}}
  {const k=/^(?:go to|jump to|scroll to) (?:the )?(?:top|bottom|start|beginning|end)(?: of (?:the|this) page)?[.!]?$/i.test(raw.trim().replace(/^(?:hey |ok |okay )?talby[,!]?\s*/i,'').replace(/\s+please$/i,''))?parseKeyCommand('go to the '+(/bottom|end/i.test(raw)?'bottom':'top')):null;if(k)return validateKeyStep(k);}
  {const sc=require('./screen-control.cjs').parseScreenControl(clean);if(sc)return sc;}
  {const sa=/\b(?:okay|ok|done|all set|confirmations)\b/i.test(raw)?require('./spoken-ack.cjs').parseAckCommand(raw):null;if(sa)return sa;}
  {const es=/\b(?:finish|done|speaking|talking|speak|talk)/i.test(clean)?require('./early-start.cjs').parseEarlyCommand(clean):null;if(es)return es;}
  const desktopCommand=parseDesktopCommand(clean);if(desktopCommand)return desktopCommand.type==='clarify'?desktopCommand:validateDesktopStep(desktopCommand);
  // "Add Kubernetes to my dictionary": the spelling is kept exactly as written.
  // "Undo that": Talby reverses its own most recent change.
  const undoCommand=parseUndoCommand(clean);if(undoCommand)return undoCommand;
  // "Start meeting notes" / "Stop meeting notes": on-device notes, handled before any AI.
  const meetingCommand=parseMeetingCommand(clean);if(meetingCommand)return meetingCommand;
  const dictionaryCommand=parseDictionaryCommand(clean);if(dictionaryCommand)return validateDictionaryStep(dictionaryCommand);
  // “Search X and open the first result” goes straight to the top result.
  const searchOpen=parseSearchOpen(clean);if(searchOpen)return searchOpen;
  {const w=parseWatch(clean);if(w)return w.type==='open'?parseIntent('open '+w.name):w;}
  const chromeSearch=parseChromeSearch(clean);if(chromeSearch)return chromeSearch;
  // “Let me type this” and “keep listening for my next instruction” control Talby itself.
  const control=sessionControl(clean);if(control==='typing')return {type:'help',topic:'typing'};if(control==='listen')return {type:'listen'};
  // “Forget my writing style” works from the main box too, not only in Write mode.
  if(styleRequest(clean)==='forget')return {type:'help',topic:'forget-style'};
  // "Save what I copied as my writing style": the copied text is the sample (main.cjs reads it).
  if(styleRequest(clean)==='save')return {type:'style-save'};
  const subject=normalize(clean);
  if(/^(?:how (?:can|do) (?:i|we)|πως)(?:\s|$)/.test(subject)&&/\bchrome\b/.test(subject)&&/permission|access|προσβαση/.test(subject)){
    return {type:'help',topic:'chrome'};
  }
  // Dictation types into the app in front, so it starts from its shortcut there, not from Talby's own box.
  if(/^(?:start|begin|turn on|enable|use|open|switch to|go to|change to|switch into)?\s*(?:the )?(?:voice )?(?:dictation|dictating|dictate)(?: mode)?(?: now| please)?$|^(?:switch|change|go) (?:to )?(?:the )?(?:voice )?(?:dictation|typing by voice)(?: mode)?$|^(?:περασε|αλλαξε|γυρνα) σε (?:λειτουργια )?υπαγορευσης$|^(?:how (?:do|can) i|can i|i want to) (?:dictate|use dictation|type with my voice|start dictation)(?:\s.*)?$|^(?:type|write) (?:with|using) my voice$/.test(subject.replace(/[.!?]+$/,'')))
    return {type:'help',topic:'dictation'};
  // Talby is always in command mode in its own window; saying so is quicker than a mode switch.
  if(/^(?:switch|change|go|get) (?:back )?(?:to|into) (?:the )?(?:command|commands|normal|assistant|talking)(?: mode)?$|^(?:stop|exit|leave|end) (?:the )?dictation(?: mode)?$|^(?:stop dictating|done dictating|i(?:'| a)?m done dictating)$/.test(subject.replace(/[.!]+$/,"")))
    return {type:'help',topic:'command-mode'};
  // Lost and found (innovation 5): files Windows saw opened, and what the person asked Talby, by time.
  {const lost=require('./lost-found.cjs').parseLostFound(clean);if(lost)return lost;}
  {const week=require('./week-recap.cjs').parseWeek(clean);if(week)return week;}
  {const note=require('./screen-note.cjs').parseNote(clean);if(note)return note;}
  {const sc=require('./screen-copy.cjs').parseScreenCopy(clean);if(sc)return sc;}
  {const sx=require('./screen-xray.cjs').parseXray(clean);if(sx)return sx;}
  {const sh=require('./screen-has.cjs').parseScreenHas(clean);if(sh)return sh;}
  {const sm=require('./screen-math.cjs').parseScreenMath(clean);if(sm)return sm;}
  {const sr=require('./screen-has.cjs').parseScreenRead(clean);if(sr)return sr;}
  {const sa=require('./screen-ask.cjs').parseScreenAsk(clean);if(sa)return sa;}
  {const gs=require('./control-guide.cjs').parseGuideSpeed(clean);if(gs)return gs;}
  {const rc=require('./receipts.cjs').parseReceipts(clean);if(rc)return rc;}
  {const rh=require('./rehearse.cjs').parseRehearse(clean);if(rh)return rh;}
  {const pm=require('./private-mode.cjs').parsePrivate(clean);if(pm)return pm;}
  {const sw=require('./screen-watch.cjs').parseWatch(clean);if(sw)return sw;}
  if(require('./teach.cjs').isPickUp(clean))return {type:'help',topic:'pick-up'};
  // Email glance (T7): connect with an app password, then "Any unread email?".
  {const mail=require('./imap-mail.cjs').parseMail(clean);if(mail)return mail;}
  // Tolby (V3): "What did I miss?", its permission level, and running what it prepared.
  {const tolby=require('./tolby.cjs').parseTolby(clean);if(tolby)return tolby;}
  // Tolby routines (Premium): a morning brief and an evening wrap on a schedule, or right now.
  {const routine=require('./tolby-agent.cjs').parseRoutine(clean);if(routine)return routine.type==='schedule'?validateScheduleStep(routine):routine;}
  {const mark=require('./spoken-bookmarks.cjs').parseSpokenBookmark(clean);if(mark)return mark;}
  {const point=require('./pointer-ask.cjs').parsePointerAsk(clean);if(point)return point;}
  {const again=require('./say-again.cjs').parseSayAgain(clean);if(again)return again.type==='speak'?validateSpeechStep(again):again;}
  {const heard=require('./voice-heard.cjs').parseVoiceHeard(clean);if(heard)return heard;}
  {const doctor=require('./mic-doctor.cjs').parseMicDoctor(clean);if(doctor)return doctor;}
  {const crash=require('./crash-log.cjs').parseCrashAsk(clean);if(crash)return crash;}
  {const check=require('./self-check.cjs').parseSelfCheckAsk(clean)||require('./self-test.cjs').parseSelfTest(clean);if(check)return check;}
  {const problem=require('./problem-notes.cjs').parseProblemAsk(clean);if(problem)return problem;}
  // Transparency on demand (authentic Talby, innovations 12–14).
  {const q=subject.replace(/[?.!]+$/,"");
    if(/^(?:i(?:'m| am) (?:done|finished) (?:for (?:today|the day|tonight)|with (?:today|the day))|close (?:the|my) day|end (?:the|my) day|wrap up (?:my day|the day|for (?:today|the day))|that'?s it for today|good ?night(?: talby)?|clock(?:ing)? off|i(?:'m| am) (?:logging|signing) off(?: for (?:today|the day))?)$/.test(q))return {type:'help',topic:'close-day'};
    if(/^(?:(?:start|open|begin) (?:my|the) day|let'?s start the day|morning briefing)$/.test(q))return {type:'briefing'};
    if(/^(?:what can you (?:see|access|read)(?: right now| now)?|what (?:are you|is talby) (?:using|watching|seeing)(?: right now| now)?|what do you have access to|privacy check|show (?:me )?(?:your |the )?privacy glass)$/.test(q))return {type:'help',topic:'privacy-glass'};
    if(/^(?:what (?:did|have) you (?:send|sent|upload(?:ed)?)(?: online| to the cloud| to the internet)?(?: this week| today)?|privacy report|what went online(?: today)?|(?:what|who) (?:did|has) (?:talby|you) (?:connect(?:ed)? to|contact(?:ed)?)(?: today)?|what (?:left|has left) my (?:pc|computer)(?: today)?|did anything (?:leave|go off) my (?:pc|computer)|how much (?:stays|stayed) on (?:my|this) (?:pc|computer))$/.test(q))return {type:'help',topic:'kept-local'};
    if(/^(?:why did you (?:say|answer|do) (?:that|this|it)|how did you (?:get|work out|come up with) (?:that|this)|where did (?:that|this) (?:answer )?come from|show (?:me )?your working)$/.test(q))return {type:'help',topic:'why-answer'};
    if(/^(?:what did you get wrong(?: this week| today| lately)?|what have you learned(?: this week| lately)?|(?:show )?your mistakes(?: this week)?|learning log)$/.test(q))return {type:'help',topic:'learning-log'};
  }
  // "How did you know?": Talby names the signal behind anything personal it said (authentic Talby, rule 2).
  if(/^(?:how (?:did|do) you know(?: (?:that|this|about (?:that|this|it)))?|why (?:did|do) you (?:show|mention|suggest) (?:that|this)|what (?:do you|did you) know about me|what have you (?:noticed|learned) about me)$/.test(subject.replace(/[?.!]+$/,"")))
    return {type:'help',topic:'how-i-knew'};
  // “Rewind 30 seconds” and “Skip to 2:30” move inside what is playing, before “go back” and “jump to” mean a page or a window.
  {const mixer=require('./app-volume.cjs').parseAppVolume(durationNumbers(clean));if(mixer)return validateSystemStep(mixer);}
  {const seek=require('./media-seek.cjs').parseSeek(clean);if(seek)return validateMediaStep(seek);}
  const browserCommand=parseBrowserCommand(clean,WEBSITES);if(browserCommand)return browserCommand.type==='clarify'?browserCommand:validateBrowserStep(browserCommand);
  const folderCommand=parseFolderCommand(clean);if(folderCommand)return folderCommand.type==='clarify'?folderCommand:validateFolderStep(folderCommand);
  // "Research A and B, compare them, and prepare a document": several steps into one file.
  const streams=parseWorkstreams(clean);if(streams)return streams;
  const deliverable=parseDeliverable(clean);if(deliverable)return deliverable.type==='clarify'?deliverable:deliverable.type==='deliverable'?validateDeliverable(deliverable):validateFileStep(deliverable);
  const review=parseProjectReview(clean);if(review)return validateProjectReview(review);
  const docAsk=parseDocumentAsk(clean);if(docAsk)return docAsk.type==='clarify'?docAsk:validateDocumentAsk(docAsk);
  // "Find my saved design references" searches bookmarks before files.
  const historySearch=parseHistorySearch(clean);if(historySearch)return validateHistorySearchStep(historySearch);
  const bookmarkSearch=parseBookmarkSearch(clean);if(bookmarkSearch)return validateBookmarkSearchStep(bookmarkSearch);
  {const big=clean.match(/^how (?:big|large|much space) (?:is|does) (?:my |the )?(documents|downloads|desktop|pictures|music|videos)(?: folder)?(?: (?:takes?|uses?))?\??$|^how (?:big|large) is (?:my |the )?(documents|downloads|desktop|pictures|music|videos)(?: folder)?\??$|^(?:what(?:'s| is) the )?size of (?:my |the )?(documents|downloads|desktop|pictures|music|videos)(?: folder)?\??$/i);
   const bf=big&&(big[1]||big[2]||big[3]);if(bf&&knownFolder('my '+bf.toLowerCase()))return {type:'known-folder',folder:knownFolder('my '+bf.toLowerCase()),size:true};}
  {const inFolder=clean.match(/^(?:show me )?what(?:'s| is) in my (documents|downloads|desktop|pictures|music|videos)(?: folder)?\??$/i);if(inFolder&&knownFolder(inFolder[1].toLowerCase()))return {type:'known-folder',folder:knownFolder(inFolder[1].toLowerCase())};}
  const fileCommand=parseFileCommand(clean);if(fileCommand)return fileCommand.type==='clarify'?fileCommand:validateFileStep(fileCommand);
  const reminder=normalize(clean).match(/^(?:(?:set|create|make|give)(?: me)?\s+)?(?:(?:a|the|my)\s+)?reminder(?=\s|$)/);
  // "Set a reminder for 5 pm to leave" = "Remind me at 5 pm to leave"; "for tomorrow morning" keeps its words.
  if(reminder){let rest=clean.slice(reminder[0].length).replace(/^\s+for\s+(?=\d|noon|midnight|tomorrow|tonight|this |in the )/i,' ');if(/^\s+\d+(?:[.,]\d+)?\s*(?:minutes?|mins?|hours?|hrs?|seconds?|secs?)\b/i.test(rest))rest=rest.replace(/^\s+/,' in ');else if(/^\s+\d/.test(rest))rest=rest.replace(/^\s+/,' at ');clean='Remind me'+rest;}
  const s=normalize(clean).replace(/[.!?]+$/,'');
  if(/^(?:(?:play|resume)(?: music| playback)? (?:on |in )?spotify|(?:παιξε|συνεχισε)(?: μουσικη)? στο spotify)$/.test(s))return {type:'spotify-media',action:'play'};
  if(/^(?:(?:pause|stop) (?:music on )?spotify|(?:παυσε|σταματα)(?: τη μουσικη)? (?:στο |το )?spotify)$/.test(s))return {type:'spotify-media',action:'pause'};
  if(/^(?:(?:skip|next track|next song) (?:on )?spotify|επομενο τραγουδι στο spotify)$/.test(s))return {type:'spotify-media',action:'next'};
  if(/^(?:(?:previous track|previous song) (?:on )?spotify|προηγουμενο τραγουδι στο spotify)$/.test(s))return {type:'spotify-media',action:'previous'};
  const spotify=parseSpotifyLookup(clean);if(spotify)return spotify;
  // "Open the website where I manage my projects" looks through the person's bookmarks.
  const siteFind=parseSiteFind(clean);if(siteFind)return validateSiteFindStep(siteFind);
  // "Search YouTube and open MrBeast's show" is one request; "Search YouTube" alone opens YouTube.
  {const found=parseSiteThen(clean,name=>['app','website','known-folder','system'].includes(parseIntent('open '+name).type));
   if(found?.open&&WEBSITES[found.open])return {type:'website',target:found.open,url:WEBSITES[found.open]};if(found&&!found.open)return found;}
  const siteSearch=parseSiteSearch(clean);if(siteSearch)return siteSearch;
  // Copied text and screenshots come before notes: "make a note from what I copied".
  {const ws=require('./workspaces.cjs').parseWorkspace(clean);if(ws)return validateTeachStep(ws);}
  const teach=parseTeach(clean);if(teach)return validateTeachStep(teach);
  const screenMemory=parseScreenMemory(clean);if(screenMemory)return validateScreenMemoryStep(screenMemory);
  const clipHistory=parseClipboardHistory(clean);if(clipHistory)return validateClipHistoryStep(clipHistory);
  const clip=parseClipboardCommand(s);if(clip)return clip.type==='clipboard'?validateClipboardStep(clip):clip;
  // "Read the text in this screenshot" reads; "Take a screenshot" captures.
  const reading=parseScreenTextCommand(s);if(reading)return reading.type==='clarify'?reading:validateScreenTextStep(reading);
  // "Define ephemeral", "What does ubiquitous mean?": an instant dictionary answer.
  const define=parseDefineCommand(clean);if(define)return define;
  // "Research …", "Check whether …": a cited brief from public sources.
  const news=parseNewsCommand(s,clean);if(news)return validateNewsStep(news);
  const research=parseResearchCommand(s,clean);if(research)return research.type==='clarify'?research:validateResearchStep(research);
  const shot=parseScreenshotCommand(s);if(shot)return validateScreenshotStep(shot);
  // Tasks, repeating reminders, snippets and "repeat that" (before one-off reminders and notes).
  const scheduled=parseSchedule(clean,parseIntent);if(scheduled)return scheduled.type==='clarify'?scheduled:validateScheduleStep(scheduled);
  const planning=parsePlanning(clean);if(planning)return planning;
  const appSearch=parseAppSearch(clean);if(appSearch)return validateAppSearch(appSearch);
  const personal=parseTaskCommand(clean)||parseRecurring(clean)||parseRecurringManage(clean)||parseSnippetCommand(clean)||parseRepeat(clean);if(personal)return personal.type==='clarify'?personal:validateProductivityStep(personal);
  const weather=parseWeatherCommand(clean);if(weather)return validateWeatherStep(weather);
  const media=parseMediaCommand(clean);if(media)return validateMediaStep(media);
  if(/^(?:it'?s|it is|that'?s|that is|this is) (?:way |much |a bit |far )?too quiet$/.test(s))return {type:'system',control:'volume-up'};
  if(/^(?:send (?:this|it) to (?:the )?printer|print (?:it|this page|this document))$/.test(s))return parseIntent('print this');
  if(/^(?:show|check)(?: me)?(?: the| my)? battery(?: level| status)?$/.test(s))return {type:'system',control:'battery'};
  {const more=s.match(/^(louder|quieter|brighter|dimmer) again$/);if(more)return parseIntent(more[1]);}
  {const down=s.match(/^count ?down (?:from |for )?(.+?)$/);if(down&&/\d.*(?:second|minute|hour)/.test(down[1]))return parseIntent('set a timer for '+down[1]);}
  if(/^(?:i (?:want|would like) to (?:hear|listen to) (?:some )?music|put (?:some )?music on|put on (?:some )?music)$/.test(s))return {type:'media',key:'play'};
  // Said as a complaint, meant as a command: each is one press that the opposite press takes back.
  if(/^(?:it'?s|it is|that'?s|that is|this is) (?:way |much |a bit |far )?too (?:loud|bright)$|^too (?:loud|bright)$/.test(s))return {type:'system',control:s.endsWith('loud')?'volume-down':'brightness-down'};
  const notes=parseNotesCommand(s);if(notes)return validateNotesStep(notes);
  // "Add milk to my notes", "put the venue number in my notes": the words before are the note. "This" and the selection or clipboard are not words to keep.
  const noted=clean.match(/^(?:add|put|save|write|jot(?: down)?)\s+(?:to (?:my |the )?notes?[:,]?\s+(.+?)|(.+?)\s+(?:to|in|into|on|onto)\s+(?:my |the )?notes?)[.!]?$/i);
  if(noted){const text=(noted[1]||noted[2]).trim();if(!/^(?:this|that|it|these|those|them|everything|(?:a |the |my )?(?:new )?(?:note|reminder|task))\b|\b(?:selected|selection|copied|clipboard|highlighted)\b|^what\b/i.test(text))return {type:'note',text};}
  // "Note that …", "Jot down …", "Make a note that …": the words after are the note.
  const note=s.match(/^(?:(?:save|make|create|write|take|jot down|add|start)(?:\s+(?:me|a|an|the|my|new)){0,3}\s+note|new note|note(?=\s+that\s)|note(?=\s+(?!(?:to|that|down|taking|takers?|this|it|these|those|worthy|how|what|why|is|was|the difference)\b)[^:,.\s])|note to self(?=[\s,.])|jot down(?=[\s,])|write down(?=[\s,])|note:|σημειωση:|(?:αποθηκευσε|φτιαξε|γραψε|δημιουργησε|κρατα)(?: μου)?(?: μια| τη| την)? σημειωση)(?=\s|[:,.]|$)(?:\s*(?:[:,.]|saying|that says|with the text|that(?=\s)))*\s*/);
  if(note){const text=clean.slice(note[0].length).trim();return text?{type:'note',text}:{type:'clarify',message:'What would you like to save in your note?',clarification:{kind:'note'}};}
  // Pause, resume or add time to a running timer or alarm: "pause the timer", "add 5 minutes to my timer".
  const timerControl=parseTimerControl(durationNumbers(s));if(timerControl)return timerControl;
  if(/^(cancel|stop|delete|remove|clear|turn off|switch off|dismiss|silence|end|ακυρωσε|σβησε|σταματα)\s+(?:(all|all my|all the|the|my|last|ολα τα|το|τα|το τελευταιο)\s+)?(?:timers?|χρονομετρα|χρονομετρο)$/.test(s))return {type:'timer-cancel',all:/\ball\b|ολα/.test(s)};
  // "Cancel all reminders" leaves a running cooking timer alone.
  if(/^(?:cancel|delete|remove|clear|dismiss)\s+(?:(all|all my|all the|the|my|that|this)\s+)?reminders?$/.test(s))return {type:'timer-cancel',all:/\ball\b/.test(s),reminder:true};
  // "Cancel my alarm" touches only alarms, never a cooking timer that is also running.
  if(/^(?:cancel|delete|remove|clear|turn off|switch off|disable|stop|dismiss|silence)\s+(?:(?:all|the|my|all my|all the|tomorrow's|the morning|this|that)\s+)?(?:alarms?|wake[- ]?up(?: alarms?| calls?)?)(?: for tomorrow)?$|^(?:ακυρωσε|σβησε|κλεισε)\s+(?:(?:ολα )?(?:το|τα) )?ξυπνητηρια?$/.test(s))return {type:'timer-cancel',all:/\ball\b|alarms\b|ολα|ξυπνητηρια/.test(s),alarm:true};
  // One-off reminders are timers with a label, so asking for them lists the timers.
  if(/^(?:show|list|check|read)(?: me)?(?: all)?(?: my| the| all my)? (?:upcoming |active )?reminders$|^what(?: are|'re)(?: all)?(?: my| the)? (?:upcoming |active )?reminders(?: for today| today| for tomorrow| this week)?$|^what reminders (?:do i have|are set|have i set)(?: today| for today)?$|^(?:do i have|have i set) any reminders(?: set)?$/.test(s))return {type:'timer-list'};
  if(/^(?:what|which|show|list|show me|check)(?: are)?(?: my| the)? alarms?(?: do i have| are set| have i set)?$|^(?:do i have|have i set|is there) (?:an? |any )?alarms?(?: set)?(?: for tomorrow)?$/.test(s))return {type:'timer-list'};
  const speech=parseSpeechCommand(s);if(speech)return validateSpeechStep(speech);
  if(/^(?:unmute|turn on|switch on|enable)(?: the| my)? (?:microphone|mic)$/.test(s))return {type:'listen'};
  if(/^(?:(?:please |ok(?:ay)? )?start listening|listen to me|(?:i want to|let me) (?:speak|talk)|ξεκινα να ακους|ακουσε με|ακου με)$/.test(s))return {type:'listen'};
  if(/^(?:mute|turn off|disable|stop)(?: the| my)? (?:microphone|mic|voice|listening)$|^(?:κλεισε|απενεργοποιησε)(?: το)? μικροφωνο$/.test(s))return {type:'mic-off'};
  const extra=parseEverydayExtras(s,{durationNumbers});if(extra)return extra.type==='clarify'?extra:extra.type==='system'?extra:validateEverydayStep(extra);
  {const typed=require('./key-press.cjs').parseTypeCommand(clean);if(typed)return validateKeyStep(typed);}
  const keys=parseKeyCommand(s);if(keys)return keys.type==='clarify'?keys:validateKeyStep(keys);
  const numbers=parseNumbersCommand(s);if(numbers)return validateNumbersStep(numbers);
  const click=parseClickCommand(s);if(click)return validateClickStep(click);
  // "Wake me up in an hour" is a reminder with a duration, not a clock alarm.
  // "Show me my pictures": a standard folder, only with "my" so "show me pictures of cats" stays a question.
  const showFolder=clean.match(/^(?:(?:show|take)\s+(?:me\s+)?(?:to\s+)?|(?:show\s+me\s+)?what(?:'s|\s+is)\s+in\s+)(my\s+(?:pictures|photos|downloads|documents|music|videos|desktop)(?:\s+folder)?)[.!]?$/i)||clean.match(/^(?:δε[ιί]ξε|δε[ιί]ξ)\s+μου\s+(τις\s+(?:φωτογραφ[ιί]ες|λ[ηή]ψεις)\s+μου|τα\s+(?:[εέ]γγραφ[αά]|βιντε[οό])\s+μου)$/i);
  if(showFolder){const named=showFolder[1].normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\bphotos\b/,'pictures').replace(/φωτογραφιες/,'εικονες');const folder=knownFolder(named);if(folder)return {type:'known-folder',folder};}
  // "Μπες στο YouTube", "πήγαινε στο google.com": a site or address opens; an app name stays a window switch.
  const goGreek=s.match(/^(?:μπες|μπειτε|πηγαινε|πανε|παμε) (?:στο|στην|στη|στον) (.{1,80})$/);
  if(goGreek){const target=clean.replace(/^\S+\s+\S+\s+/,'');const opened=parseIntent('open '+target);if(opened.type==='website'||opened.type==='address')return opened;}
  const wake=s.match(/^wake me(?: up)? in (.{1,40})$/);if(wake){const timer=parseIntent('Remind me in '+wake[1]+' to wake up');if(timer.type==='timer')return timer;}
  // "Wake me up at 7", "ξυπνα με στις 7", "ξυπνα με σε 10 λεπτα": an alarm at that time or after that long.
  const wakeAt=s.match(/^(?:wake me(?: up)?|ξυπνα με|ξυπνησε με)\s+((?:tomorrow |αυριο )?(?:at|for|στις|για τις|σε|in) .{1,40}|(?:tomorrow|αυριο) .{1,40})$/u);
  if(wakeAt){let when=wakeAt[1];
    // Waking up is a morning thing: "wake me at 6:30" means 6:30 am.
    if(/^(?:tomorrow )?(?:at|for) (?:[1-9]|1[01])(?::[0-5]\d)?$/.test(when))when+=' am';
    const alarm=parseAlarm(when,/[\u0370-\u03ff]/.test(s));if(alarm.type==='timer'||alarm.clarification?.slots?.alarm)return alarm;}
  // "Open YouTube and search lofi" is one search on that site, not two steps.
  const siteThenSearch=clean.match(/^open\s+(youtube|wikipedia|amazon|reddit|github|ebay|spotify)\s+and\s+(?:search|look up|find)(?:\s+for)?\s+(.{1,200})$/i);
  if(siteThenSearch){const search=parseSiteSearch('search '+siteThenSearch[1]+' for '+siteThenSearch[2]);if(search)return search;}
  // "New document in Word": open the app that makes it.
  const newDoc=s.match(/^(?:create|make|start|open)?\s*(?:a\s+)?(?:new|blank) (?:(word) )?(document|doc|spreadsheet|sheet|presentation|slide deck|deck)(?: in (word|excel|powerpoint))?$/);
  if(newDoc){const kind=newDoc[2],app=newDoc[3]||newDoc[1]||(/sheet/.test(kind)?'excel':/doc/.test(kind)?'word':'powerpoint');if(!(app==='word'&&/sheet|deck|presentation/.test(kind))&&!(app==='excel'&&/doc|deck|presentation/.test(kind)))return {type:'app',target:app};}
  // Opening a web page in the default browser is a new tab, so "open a new tab" opens Google in one.
  if(/^(?:open|start|create|make|give me)?\s*(?:a |another )?new (?:browser )?tab(?: in (?:my |the )?browser)?$|^ανοιξε (?:μια )?(?:νεα|καινουρια|καινουργια) καρτελα$/.test(s))return {type:'website',target:'google',url:WEBSITES.google};
  {const ics=require('./ics-calendar.cjs'),cal=ics.parseCalendarCommand(s)||ics.parseAddEvent(durationNumbers(s),new Date(),clean);if(cal)return cal;}
  if(/^(?:open|show me|launch) (?:the |my )?(?:file manager|files|windows explorer)$|^ανοιξε (?:τα αρχεια μου|την εξερευνηση αρχειων)$/.test(s))return {type:'app',target:'explorer'};
  if(/^(?:open|check|show me|go to) (?:my )?(?:email|e-mail|mail|inbox)$|^(?:start|open) (?:a )?new (?:email|e-mail|mail)$|^new (?:email|e-mail)$/.test(s))return {type:'start-app',name:'email'};
  const tally=require('./tally.cjs').parseTally(s);if(tally)return tally;
  const systemControl=parseSystemCommand(durationNumbers(s));if(systemControl)return systemControl;
  const everyday=parseStopwatch(s)||parseFocus(durationNumbers(s))||parseMultipleTimers(durationNumbers(s));if(everyday)return everyday;
  const windowCommand=parseWindowCommand(s);if(windowCommand)return windowCommand.type==='clarify'?windowCommand:windowCommand.type==='desktop-position'?validateDesktopStep(windowCommand):validateWindowStep(windowCommand);
  if(/^(?:take|snap) a (?:picture|photo|selfie)(?: of me)?$/.test(s))return {type:'start-app',name:'camera'};
  if(/^(?:show|list)(?: me)?(?: my| the)?(?: recent| latest)? screenshots$|^where (?:did|do) (?:my )?screenshots? go$|^where (?:is|are) (?:my |the )?screenshots?(?: saved)?$/.test(s))return {type:'known-folder',folder:'screenshots'};
  if(/^where (?:did|has) (?:my|that|the) window (?:go|gone)$/.test(s))return {type:'window',op:'restore',target:'current'};
  if(/^ποσος (?:χρονος|ωρα) (?:εμεινε|μενει|απομενει)(?: (?:στο|στα) (?:χρονομετρο|χρονομετρα))?$|^ποση ωρα εμεινε$/.test(s))return {type:'timer-list'};
  if(/^how long (?:until|till|before) (?:my |the )?(?:next )?(?:alarm|timer)(?: rings| goes off)?$/.test(s))return {type:'timer-list'};
  if(/^(?:show|list)(?: me)?(?: my| the| all| active| all my)? (?:active )?(?:timers|reminders and timers|timers and reminders)$|^what(?: are|'re)(?: my| the) (?:active )?timers$|^(?:what timers|how much time)(?:.*)$|^how long until (?:my |the )?(?:timer|alarm|reminder)(?: is)? (?:done|up|finished|over|goes off|ends)$|^how much longer(?: is left)? (?:on|for)(?: my| the)? (?:timer|countdown|alarm)$|^how long(?: is| 's)? left(?: on| for| in)?(?: my| the)? (?:timers?|countdown)$|^(?:check|how's|how is)(?: my| the) timers?$|^(?:δειξε|ποια ειναι)(?: τα)? χρονομετρα$/.test(s))return {type:'timer-list'};
  if(/^(?:(?:cancel|stop)(?: (?:this|the|current|my) (?:task|request|action|workflow)| (?:it|that|this|everything|now))?|(?:ακυρωσε|σταματα)(?: (?:το|την) (?:εργασια|ενεργεια|αιτημα))?)$/.test(s)||/^(?:never ?mind|forget (?:it|that)|scratch that|(?:wait|hold on|no)[,.!]? (?:stop|cancel)(?: (?:it|that))?|stop[,.!]? (?:wait|stop)|ακυρο|ασ ?το|αστο|ξεχνα το|(?:περιμενε|οχι)[,]? (?:σταματα|ακυρωσε))$/.test(s.replace(/[.!]+$/,'').replace(/['’]/g,' ').replace(/\s+/g,' ').trim()))return {type:'cancel'};
  // The beginner's guide, and turning its pages by voice.
  if(/^(?:(?:show|open|start)(?: me)?(?: the| my| talby's)? (?:beginner(?:'s|s)? |talby )?(?:guide|tutorial)|teach me (?:talby|how to use talby))$/.test(s))return {type:'help',topic:'guide',op:'open'};
  const turn=s.match(/^(?:(next|previous|back a) guide page|(close) the tutorial)$/);if(turn)return {type:'help',topic:'guide',op:turn[2]?'close':turn[1]==='next'?'next':'back'};
  if(/^(?:show me (?:some )?examples|give me (?:some )?examples|(?:give me |take me on |start )(?:a |the )?(?:tour|walkthrough|quick tour)|teach me (?:your|the) commands|what are your (?:best |main |top )?(?:features|commands)|show me what you can do|what should i try)$/.test(s)) return {type:'help'};
  if(/^(?:help|help me|βοηθεια|what can you do|what else can you do|what are you able to do|what can i (?:say|ask|do here)|what (?:commands|things) can i (?:say|use)|what do i say|how do i use (?:you|talby)|τι μπορεις(?: να κανεις)?)(?:\s+(?:talby|for me|here|now))?[;;]?$|^(?:what can you do|τι μπορεις να κανεις)(?![\p{L}])/u.test(s)) return {type:'help'};
  // "In ten minutes remind me to call mom": the duration first, as people often say it.
  const durationFirst=clean.match(/^in\s+(.{1,40}?),?\s+remind me\s+(?:to|about)\s+(.{1,200})$/i);
  if(durationFirst){const timer=parseIntent('Remind me in '+durationFirst[1]+' to '+durationFirst[2]);if(timer.type==='timer')return timer;}
  if (/^remind me\b|^(?:υπεν)?θυμισε(?:\s|$)/u.test(s)) return parseClockReminder(spokenClock(durationNumbers(clockWords(s))),new Date(),clean) || parseReminder(clean);
  const alarm=s.match(/^(?:(?:set|start|create|make|give|put|βαλε|ορισε|φτιαξε|κανε)(?: me| μου)?\s+)?(?:(?:an?|the|my|ενα|το)\s+)?(alarm|ξυπνητηρι)(?:\s+(.*))?$/);
  if(alarm)return parseAlarm(alarm[2]||'',alarm[1]==='ξυπνητηρι');
  // An alarm time that could not be read asks again instead of guessing.
  if(/^(?:(?:set|create|make|add)(?: me)?(?: an?| the| my)? alarm\b.*\b(?:for|at)\b|wake me(?: up)? (?:at|for)\b)/.test(s)&&/\d|\b(?:noon|midnight|morning|tonight)\b/.test(s)||/^(?:(?:βαλε|ορισε|φτιαξε)(?: μου)?(?: ενα| το)? ξυπνητηρι|ξυπνα με|ξυπνησε με)(?=\s).*(?:στις|για τις)\s/u.test(s))
    return /[\u0370-\u03ff]/.test(s)?{type:'clarify',message:'Δεν κατάλαβα την ώρα. Πες π.χ. «ξύπνα με στις 7 το πρωί» ή «σε 45 λεπτά».',clarification:{kind:'timer',slots:{alarm:true}}}
      :{type:'clarify',message:'I couldn’t read that time. Try “Wake me up at 7 AM” or “Set an alarm in 45 minutes”.',clarification:{kind:'timer',slots:{alarm:true}}};
  const leadingDuration=s.match(/^(?:(?:set|start|create|make)(?: me)?(?: an?| the)? |an? )?(.{1,48}?)\s+timer$/)||s.match(/^(?:start (?:an? )?)?count ?down(?: (?:for|of))? (.{1,48})$/);
  if(leadingDuration){
    const duration=durationNumbers(leadingDuration[1].replace(/-/g,' '));
    if(/^-?\d+(?:[.,]\d+)?\s+(?:seconds?|secs?|minutes?|mins?|hours?|hrs?)$/.test(duration))return parseIntent('Set a timer for '+duration);
  }
  const timerLead=s.replace(/^(?:(?:set|start|create|make|give|put|βαλε|ξεκινα|ορισε|φτιαξε|κανε)\s+)?(?:(?:me|μου)\s+)?(?:(?:a|an|the|my|ενα|το)\s+)?(?=timer\b|χρονο\s*μετρ)/,'');
  if(/^timer\s+(?:app|application|code|program|widget|design|component|function|example)\b/.test(timerLead))return {type:'ai',text:raw.trim()};
  if(/^timer\b|^χρονο\s*μετρ/.test(timerLead)) {
    const durationClause=s.split(/\bto\b|(?:^|\s)(?:για να|να)\s/)[0];
    const prepared=durationNumbers(durationClause);
    const durationPattern=/(-?\d+(?:[.,]\d+)?)\s*(seconds?|secs?|s\b|δευτερολεπτα|δευτερολεπτο|δευτερολεπτων|minutes?|mins?|m\b|λεπτα|λεπτο|λεπτων|hours?|hrs?|h\b|ωρες|ωρα|ωρων)/g;
    const matches=[...prepared.matchAll(durationPattern)];
    if(!matches.length) return {type:'clarify',message:'For how long? Try “5 minutes” or “5 λεπτά”.',clarification:{kind:'timer'}};
    // Never run a timer with part of the spoken length dropped ("1 hour 20", "an hour and a bit").
    if(/\d|\b(?:half|quarter|bit|few|couple)\b|μισ|τεταρτ|κατι|λιγο/u.test(prepared.replace(/^.*?(?:timer|χρονο\s*μετρ\S*)/u,'').replace(durationPattern,' ')))return {type:'clarify',message:'I couldn’t read the whole duration. How long exactly? Try “1 hour 30 minutes” or “90 λεπτά”.',clarification:{kind:'timer'}};
    const seconds=matches.reduce((total,m)=>total+Number(m[1].replace(',','.'))*(/^(h|ω)/.test(m[2])?3600:/^(s|δευ)/.test(m[2])?1:60),0);
    if(seconds<1 || seconds>86400) return {type:'clarify',message:'Choose a timer between 1 second and 24 hours.'};
    if(matches.some(m=>Number(m[1].replace(',','.'))<=0))return {type:'clarify',message:'Use a positive duration for each part of the timer.'};
    return {type:'timer',seconds};
  }
  if(/^(?:read|choose|select|attach|open)(?: me)?(?: a| my| the| this)?(?: selected| attached)? (?:text |csv |markdown |json |tsv )?file(?: i (?:selected|attached))?$|^(?:διαβασε|διαλεξε|ανοιξε)(?: μου)?(?: ενα| το| αυτο το)? αρχειο$/.test(s))return {type:'file'};
  if(/^(?:analy[sz]e|summari[sz]e)(?: this| my| the| a)?(?: selected| attached)?(?: csv| tsv| data| table| file| spreadsheet)?$|^(?:give me|show me|run)(?: a| an)? (?:summary|analysis) (?:of|on) (?:this|my|the|a) (?:csv|table|file|data|spreadsheet)$|^(?:αναλυσε|αναλυση)(?: μου)?(?: αυτο| το| αυτο το)?(?: αρχειο| csv| πινακα)?$/.test(s))return {type:'analyze'};
  if(/^(?:(?:create|make|generate|save|give)(?: me)?(?: a| the| my)?)?\s*(?:pdf(?: report)?|report as pdf)(?: (?:from|of|for) (?:this|my|the|selected|attached)(?: selected| attached)? (?:file|data|table|conversation))?$|^(?:φτιαξε|κανε|δημιουργησε|αποθηκευσε)(?: μου)?(?: μια| ενα)?(?: αναφορα)? pdf$/.test(s))return {type:'report'};
  if(/^(?:export|save|download)(?: the| my| this)? (?:conversation|chat)(?: as markdown)?$|^εξαγωγη συνομιλιας$|^(?:αποθηκευσε|εξαγε)(?: μου)? (?:τη|την) συνομιλια$/.test(s))return {type:'export'};
  if(/^(?:mute|turn off|disable)(?: the| my)? (?:microphone|voice)$|^(?:κλεισε|απενεργοποιησε)(?: το)? μικροφωνο$/.test(s))return {type:'mic-off'};
  // News, prices, scores, exchange rates and traffic change by the hour: a live search, never stale model memory.
  const live=parseLiveData(clean);if(live)return live;
  const search=clean.match(/^(?:search(?: the web)? for|look up|find on the web|google(?: search)?(?: for)?(?=\s+\S)(?!\s+(?:it|that|this|me|is|was|are|were|has|had|does|did|will|can|could|should|would|makes?|made|owns?|bought|says?|said|announced|chrome|calendar|maps|docs|drive|sheets|translate|play|home|photos|meet|pixel)\b)|αναζ[ηή]τησε|ψ[αά]ξε(?: για)?)\s+(.+)$/i);if(search)return {type:'search',query:search[1].slice(0,1000)};
  const launch=s.match(openTarget);
  if(launch)return parseOpenTarget(s.slice(launch[0].length))||(/^(?:open|launch|ανοιξε)\s/.test(launch[0])?openAnything(s.slice(launch[0].length)):null)||
    {type:'clarify',message:'Which app or site should I open? Try “Open Spotify”, “Open PowerPoint”, or “Open YouTube”.',clarification:{kind:'open'}};
  // A known app or site said on its own ("Spotify", "YouTube") means open it.
  if(s.split(' ').length<=3){const bare=parseOpenTarget(s);if(bare)return bare;}
  const copied=parseCopiedTextRequest(clean);if(copied)return copied;
  return {type:'ai',text:raw.trim()};
}
function resolveSpotifyFollowup(raw,messages,now=Date.now()){
  const followup=parseSpotifyFollowup(raw);
  if(!followup)return null;
  const previous=messages?.findLast(message=>message.role==='user');
  if(!previous||!Number.isFinite(previous.time)||now-previous.time<0||now-previous.time>120000||typeof previous.text!=='string'||!previous.text.trim()||previous.text.length>8000)return null;
  const anchor=parseIntent(previous.text);
  const namedApp=previous.kind==='app'&&/^(?:spotify|σποτιφαι|σποτιφι)[.!?]*$/.test(normalize(previous.text));
  return anchor.type==='spotify-find'||anchor.type==='spotify-media'||anchor.type==='app'&&anchor.target==='spotify'||namedApp?followup:null;
}
function validatePlanStep(step) {
  if(!step || typeof step!=='object') throw new Error('Invalid action.');
  const desktopStep=validateDesktopStep(step);if(desktopStep)return desktopStep;
  const browserStep=validateBrowserStep(step);if(browserStep)return browserStep;
  const folderStep=validateFolderStep(step);if(folderStep)return folderStep;
  const systemStep=validateSystemStep(step);if(systemStep)return systemStep;
  const windowStep=validateWindowStep(step);if(windowStep)return windowStep;
  const clipboardStep=validateClipboardStep(step);if(clipboardStep)return clipboardStep;
  const screenshotStep=validateScreenshotStep(step);if(screenshotStep)return screenshotStep;
  const screenTextStep=validateScreenTextStep(step);if(screenTextStep)return screenTextStep;
  const notesStep=validateNotesStep(step);if(notesStep)return notesStep;
  const siteFindStep=validateSiteFindStep(step);if(siteFindStep)return siteFindStep;
  const historyStep=validateHistorySearchStep(step);if(historyStep)return historyStep;
  const bookmarkStep=validateBookmarkSearchStep(step);if(bookmarkStep)return bookmarkStep;
  const researchStep=validateResearchStep(step);if(researchStep)return researchStep;
  const newsStep=validateNewsStep(step);if(newsStep)return newsStep;
  const streamsStep=validateWorkstreams(step);if(streamsStep)return streamsStep;
  const defineStep=validateDefineStep(step);if(defineStep)return defineStep;
  const fileStep=validateFileStep(step);if(fileStep)return fileStep;
  const personalStep=validateProductivityStep(step);if(personalStep)return personalStep;
  const weatherStep=validateWeatherStep(step);if(weatherStep)return weatherStep;
  const mediaStep=validateMediaStep(step);if(mediaStep)return mediaStep;
  if(step.type==='speak')return validateSpeechStep(step);
  if(step.type==='briefing'&&Object.keys(step).length===1)return {type:'briefing'};
  const appSearchStep=validateAppSearch(step);if(appSearchStep)return appSearchStep;
  const scheduleStep=validateScheduleStep(step);if(scheduleStep)return scheduleStep;
  const teachStep=validateTeachStep(step);if(teachStep)return teachStep;
  const screenMemoryStep=validateScreenMemoryStep(step);if(screenMemoryStep)return screenMemoryStep;
  const clipHistoryStep=validateClipHistoryStep(step);if(clipHistoryStep)return clipHistoryStep;
  if(step.type==='timer' && Number.isFinite(step.seconds) && step.seconds>=1 && step.seconds<=(step.label?608400:86400)){if(step.label!==undefined&&(typeof step.label!=='string'||step.label.length>240))throw new Error('Invalid reminder text.');if(step.run!==undefined&&(typeof step.run!=='string'||!step.run.trim()||step.run.length>100||!step.label)||step.back!==undefined&&(step.back!==true||!step.run))throw new Error('Invalid delayed request.');return {type:'timer',seconds:step.seconds,...(step.label?{label:step.label}:{}),...(step.run?{run:step.run}:{}),...(step.back?{back:true}:{})};}
  if(step.type==='website' && Object.hasOwn(WEBSITES,step.target) && (step.browser===undefined || step.browser==='chrome')) return {type:'website',target:step.target,url:WEBSITES[step.target],...(step.browser?{browser:step.browser}:{})};
  if(step.type==='app' && Object.hasOwn(appNames,step.target)) return {type:'app',target:step.target};
  const everydayStep=validateEverydayStep(step);if(everydayStep)return everydayStep;
  const keyStep=validateKeyStep(step);if(keyStep)return keyStep;
  const clickStep=validateClickStep(step);if(clickStep)return clickStep;
  const numbersStep=validateNumbersStep(step);if(numbersStep)return numbersStep;
  const undoStep=validateUndoStep(step);if(undoStep)return undoStep;
  const calendarStep=require('./ics-calendar.cjs').validateCalendarStep(step);if(calendarStep)return calendarStep;
  const dictionaryStep=validateDictionaryStep(step);if(dictionaryStep)return dictionaryStep;
  if(step.type==='address'&&typeof step.host==='string'){const a=webAddress(step.url||'');if(!a||a.host!==step.host||Object.keys(step).some(k=>!['type','host','url'].includes(k)))throw new Error('This web address is not valid.');return {type:'address',host:a.host,url:a.url};}
  if(step.type==='known-folder'&&Object.hasOwn(KNOWN_FOLDERS,step.folder)&&Object.keys(step).length===2)return {type:'known-folder',folder:step.folder};
  if(step.type==='known-folder'&&Object.hasOwn(KNOWN_FOLDERS,step.folder)&&step.size===true&&Object.keys(step).length===3)return {type:'known-folder',folder:step.folder,size:true};
  if(step.type==='start-app'&&typeof step.name==='string'&&plausibleAppName(step.name)&&Object.keys(step).length===2)return {type:'start-app',name:step.name.trim().slice(0,40)};
  if(step.type==='spotify-media'&&mediaActions.includes(step.action))return {type:'spotify-media',action:step.action};
  if(step.type==='spotify-find'&&typeof step.play==='boolean')return {type:step.type,query:spotifyQuery(step.query),play:step.play};
  if(step.type==='note' && typeof step.text==='string' && step.text.length>0 && step.text.length<=40000) return {type:'note',text:step.text};
  if(['file','analyze','report','export','timer-list','mic-off','tally'].includes(step.type))return {type:step.type};
  if(step.type==='timer-cancel'&&typeof step.all==='boolean'&&(step.alarm===undefined||typeof step.alarm==='boolean')&&(step.reminder===undefined||typeof step.reminder==='boolean')&&!(step.alarm&&step.reminder))return {type:step.type,all:step.all,...(step.alarm?{alarm:true}:{}),...(step.reminder?{reminder:true}:{})};
  if(step.type==='timer-control'&&['pause','resume','extend'].includes(step.op)&&Object.keys(step).every(k=>['type','op','minutes'].includes(k))&&(step.op==='extend'?Number.isInteger(step.minutes)&&step.minutes>=1&&step.minutes<=240:step.minutes===undefined))return step.op==='extend'?{type:step.type,op:'extend',minutes:step.minutes}:{type:step.type,op:step.op};
  if(step.type==='stopwatch'&&STOPWATCH_OPS.includes(step.op)&&Object.keys(step).length===2)return {type:'stopwatch',op:step.op};
  if(step.type==='search'&&typeof step.query==='string'&&step.query.trim()&&step.query.length<=1000&&
    (step.browser===undefined||['chrome','talby-chrome'].includes(step.browser))&&(step.site===undefined||Object.hasOwn(SEARCH_SITES,step.site)&&step.browser!=='talby-chrome'&&step.query.length<=500)&&
    (step.lucky===undefined||step.lucky===true&&step.browser!=='talby-chrome'&&step.query.length<=500&&canOpenTop(step.site)))return {type:'search',query:step.query,...(step.site?{site:step.site}:{}),...(step.browser?{browser:step.browser}:{}),...(step.lucky?{lucky:true}:{})};
  throw new Error('This action is outside Talby’s supported tools.');
}
module.exports={isSelfCorrected,WEBSITES,appNames,durationNumbers,durationFragment,parseOpenTarget,parseAppList,normalize,parseIntent,resolveSpotifyFollowup,validatePlanStep};
