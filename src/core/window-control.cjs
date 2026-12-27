'use strict';
const {rx}=require('./rx.cjs');
// Voice control of running apps' windows: switch to, minimize, maximize, restore
// and close, for a named app or "this window". Side-by-side positioning stays with
// the connected-window flow (desktop-commands), which asks for window access first. Talby asks Windows
// to do it through TalbySystemHost and reads the window state back. Closing asks
// the app to close normally, so it can still ask to save; Talby never forces it.
const {apps}=require('./app-catalog.cjs');

const OPS=Object.freeze(['focus','minimize','maximize','restore','close','list','pin','unpin','check','screen','only','return']);
const fold=v=>String(v).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
// Spoken names for common apps that are not in the launch catalogue.
const KNOWN=Object.freeze({
  'vs code':['code'],'vscode':['code'],'visual studio code':['code'],'code':['code'],'visual studio':['devenv'],
  'teams':['ms-teams','teams'],'microsoft teams':['ms-teams','teams'],'outlook':['olk','outlook'],'slack':['slack'],'discord':['discord'],
  'whatsapp':['whatsapp','whatsapp.root'],'telegram':['telegram'],'zoom':['zoom'],'firefox':['firefox'],'opera':['opera'],'brave':['brave'],
  'file explorer':['explorer'],'explorer':['explorer'],'files':['explorer'],'αρχεια':['explorer'],'photoshop':['photoshop'],'illustrator':['illustrator'],
  'figma':['figma'],'notion':['notion'],'obsidian':['obsidian'],'steam':['steam'],'vlc':['vlc'],'onenote':['onenote'],'terminal':['windowsterminal'],
  'settings':['systemsettings'],'task manager':['taskmgr'],'acrobat':['acrobat','acrord32'],'adobe reader':['acrord32','acrobat'],
});
// Display names where capitalising the process name reads wrong.
const LABELS=Object.freeze({code:'VS Code',devenv:'Visual Studio','ms-teams':'Teams',teams:'Teams',olk:'Outlook',outlook:'Outlook',whatsapp:'WhatsApp','whatsapp.root':'WhatsApp',vlc:'VLC',onenote:'OneNote',windowsterminal:'Terminal',systemsettings:'Settings',taskmgr:'Task Manager',acrord32:'Adobe Reader',acrobat:'Adobe Acrobat',explorer:'File Explorer',powershell:'PowerShell',cmd:'Command Prompt'});
const titleCase=v=>String(v).replace(/(^|\s)\p{L}/gu,c=>c.toLocaleUpperCase());
function processesFor(name){
  const n=fold(name).replace(/^(?:the|my|το|τον|την|τη)\s+/,'').replace(/\s+(?:app|application|window|εφαρμογη|παραθυρο)$/,'');
  for(const [key,app] of Object.entries(apps))if(app.aliases.includes(n)||fold(app.name)===n||key===n)return {label:app.name,processes:[...app.processes],titles:[app.name,...app.aliases].map(fold)};
  if(Object.hasOwn(KNOWN,n))return {label:LABELS[KNOWN[n][0]]||titleCase(n),processes:[...KNOWN[n]]};
  return {label:name,processes:[n.replace(/\s+/g,'')],guess:true};
}

// A minimized Store app such as Calculator loses its own process name and is left with Windows' frame.
// Its title is then the app's name, in whatever language Windows speaks, and only that exact title counts.
const isApp=(w,want)=>want.processes.includes(fold(w.app))||fold(w.app)==='applicationframehost'&&!!want.titles?.includes(fold(w.title));

// Friendly name for a process: "chrome" -> "Google Chrome" when the catalogue knows it.
function labelFor(processName){
  const p=fold(processName||'');
  for(const app of Object.values(apps))if(app.processes.map(fold).includes(p))return app.name;
  if(Object.hasOwn(LABELS,p))return LABELS[p];
  for(const [key,list] of Object.entries(KNOWN))if(list.includes(p))return titleCase(key);
  return processName?titleCase(processName):'App';
}
const THIS='(?:this|that|the current|the|my current|current)(?: active)? window|it|this|that|το παραθυρο(?: αυτο)?|αυτο(?: το παραθυρο)?';
function parseWindowCommand(s){
  // Asking for advice is not an order: “close the deal with the client, what should I say” (CAT-A555).
  if(/\b(?:what|how) (?:should|do|can|could|would) i\b/.test(s))return null;
  s=s.replace(/[.!?;]+$/,'').trim();
  const only=require('./only-this.cjs').parseOnly(s,processesFor);if(only)return only;
  // "Hide all windows except this one", "close all other windows": never guessed as an app called "all other windows".
  if(/^(?:close|quit|exit|minimi[sz]e|hide|kill)\b.*\b(?:except|everything else|all (?:the )?other|every other|the others?|other (?:windows|apps|programs))\b/.test(s))
    return {type:'clarify',message:'I don’t close or hide groups of windows by guesswork. Name the window, like “minimize Chrome”, or say “show the desktop” to see everything fresh.',clarification:{kind:'command'}};
  const CURRENT=rx(`^(?:${THIS})$`);
  const app=raw=>{const name=String(raw||'').trim().replace(/^(?:the|my|το|τον|την|τη|τα)\s+/,'').trim();return name&&!CURRENT.test(name)&&!CURRENT.test(String(raw).trim())&&!/^(?:window|παραθυρο)$/.test(name)?{app:name.slice(0,60)}:{target:'current'};};
  let m;
  if(/^(?:show|list|what are)(?: me)?(?: all)? (?:my |the )?(?:open|running) (?:windows|apps|applications|programs)$|^(?:show|list)(?: me)? (?:all )?my windows$|^(?:what|which) (?:windows|apps|programs) (?:are|do i have) (?:open|running)$|^what(?:[’']?s| is) (?:currently )?open(?: on (?:my |this )?(?:pc|computer))?$|^what (?:do|have) i (?:have |got )?open$|^(?:δειξε|ποια ειναι)(?: μου)? (?:τα )?(?:ανοιχτα|ανοικτα) (?:παραθυρα|προγραμματα|εφαρμογες)$/.test(s))return {type:'window',op:'list'};
  if((m=s.match(/^(?:is|are) (?:the |my )?(.{2,40}?) (?:open|running|started)$/i))&&!/\b(?:files|documents|internet|wi-?fi|connection|network|it|that|this|bluetooth|file|folder|tab|window|door|the|everything|anything)\b|\d/i.test(m[1]||m[2]||''))return {type:'window',op:'check',app:(m[1]||m[2]).trim().slice(0,60)};
  // "Focus Chrome", "bring Chrome to the front", "show Chrome" (a running app) all mean switch to it.
  if((m=s.match(/^(?:bring|put|move) (?:the |my )?(.+?) (?:to the |to |in )?(?:front|foreground|top)$|^focus (?!on\b)(?:the |my )?(.+)$/))&&!/\b(?:tab|tabs|windows?|taskbar|everything|all|timer|time|session|mode)\b|\d/.test(m[1]||m[2]||''))return {type:'window',op:'focus',...app(m[1]||m[2])};
  if((m=s.match(/^(?:switch|go|change) (?:back )?to (.+)$|^(?:bring up|jump to) (.+)$|^(?:αλλαξε|πηγαινε|γυρνα) (?:στο|στον|στην|στα) (.+)$/))){const name=m[1]||m[2]||m[3];
    // "switch to dictation mode", "switch my keyboard…" are other commands.
    if(/mode$|\bsleep$|\bbed$|keyboard|πληκτρολογιο|λειτουργια|greek|english|ελληνικα|αγγλικα|dark|light/.test(name))return null;return {type:'window',op:'focus',...app(name)};}
  if((m=s.match(rx(`^(?:minimi[sz]e|hide) (${THIS}|.+?)$|^(?:ελαχιστοποιησε|κρυψε) (${THIS}|.+?)$`))))return {type:'window',op:'minimize',...app(m[1]||m[2])};
  if(/^(?:maximi[sz]e|maximi[sz]e it|make it big)$/.test(s))return {type:'window',op:'maximize',target:'current'};
  if(/^(?:minimi[sz]e|minimi[sz]e it)$/.test(s))return {type:'window',op:'minimize',target:'current'};
  if(/^(?:show|list|see)(?: me)? all (?:of )?(?:(?:the|my|open) )*windows$/.test(s))return {type:'window',op:'list'};
  if(/^make (?:this|it|that)(?: window)? (?:full ?screen|bigger)$/.test(s))return {type:'window',op:'maximize',...app('this')};
  if(/^(?:full ?screen (?:the )?video|make (?:the )?video full ?screen)$/.test(s))return null;
  if((m=s.match(rx(`^(?:maximi[sz]e|make (?:full ?screen|bigger)|full ?screen) (${THIS}|.+?)$|^(?:μεγιστοποιησε|μεγαλωσε) (${THIS}|.+?)$`))))return {type:'window',op:'maximize',...app(m[1]||m[2])};
  if((m=s.match(/^(?:restore|unminimi[sz]e|bring back|bring (.+?) back)(?: (.+))?$|^(?:επαναφερε|φερε πισω) (.+)$/))){const name=m[1]||m[2]||m[3];return {type:'window',op:'restore',...app(name)};}
  // Always on top: "pin this window on top", "keep Notepad on top", "unpin this window".
  if((m=s.match(rx(`^(?:pin|keep|put|make|set) (${THIS}|.+?) (?:always )?(?:on top|above (?:everything|other windows|all windows))(?: of (?:everything|other windows))?$|^(?:pin) (${THIS})$|^(?:make|set) (${THIS}|.+?) always on top$`)))){const n=m[1]||m[2]||m[3];if(/\btabs?\b|taskbar|start menu/.test(n))return null;return {type:'window',op:'pin',...app(n)};}
  if((m=s.match(rx(`^(?:unpin|stop pinning) (${THIS})(?: from (?:the )?top)?$|^(?:unpin|stop pinning) (?!.*\\b(?:tab|taskbar|start)\\b)(.+?) from (?:the )?top$|^(?:don'?t keep|stop keeping) (${THIS}|.+?) on top$|^(?:make|set) (${THIS}|.+?) (?:not always on top|normal again)$`))))return {type:'window',op:'unpin',...app(m[1]||m[2]||m[3]||m[4])};
  // Side-by-side positioning belongs to the connected-window flow, which checks window access.
  if((m=s.match(rx(`^(?:put|move|snap|dock) (?:${THIS}) (?:on |to )?(?:the )?(left|right)(?: side| half)?(?: of (?:the |my )?screen)?$|^(?:βαλε|μετακινησε) (?:${THIS}) (?:στα )?(αριστερα|δεξια)$`))))return {type:'desktop-position',index:'current',position:/left|αριστερα/.test(m[1]||m[2])?'left':'right'};
  // "Close all Chrome windows", "kill Spotify", "force quit Word": Talby closes the app the normal way,
  // so unsaved work still gets the app's own "Save?" prompt.
  if((m=s.match(/^(?:close|quit|exit) all (?:the |my |of )?(?!tabs?\b)(.+?) windows$|^(?:kill|force (?:quit|close|stop)|end task(?: for| on)?|terminate) (?:the )?(.+?)(?: app| application| process| window)?$/))&&!/^(?:all|everything|it|that|this|(?:my )?(?:computer|pc|laptop)|windows|explorer|talby)$/.test((m[1]||m[2]).trim()))
    return {type:'window',op:'close',...app((m[1]||m[2]).trim())};
  // "close Spotify" closes an app; "close that"/"close it" is too vague to guess.
  if((m=s.match(/^(?:close|quit|exit) (?:the )?(.+?)(?: app| application| window)?$|^(?:κλεισε) (?:το |τον |την )?(.+)$/))){
    const name=(m[1]||m[2]).trim();
    if(/^(?:all|everything|tabs?|the tabs.*|this tab|ολα)\b|full ?screen|^(?:the )?video$|πληρη οθονη|timer|χρονομετρ|microphone|μικροφωνο|mic$|ηχο|wi-?fi|bluetooth/.test(name))return null;
    if(/^(?:this|that|current)(?: active)? (?:window|app|application|program)$|^(?:this|that|current) (?:window|app|application|program)$/.test(name+' '+(/ (?:window|app|application)$/.exec(s)||[''])[0].trim()) || (/^(?:this|that|current)$/.test(name)&&/ (?:window|app|application)$/.test(s)))return {type:'window',op:'close',target:'current'};
    if(/^(?:that|it|this|αυτο)$/.test(name))return {type:'clarify',message:/[Ͱ-Ͽ]/.test(s)?'Ποιο παράθυρο να κλείσω; Πες το όνομα της εφαρμογής.':'Which app should I close? Say its name, for example “Close Spotify”.',clarification:{kind:'command'}};
    return {type:'window',op:'close',...app(name)};
  }
  return null;
}

function validateWindowStep(step){
  if(!step||step.type!=='window')return null;
  if(!OPS.includes(step.op))throw new Error('This window action is not supported.');
  const keys=Object.keys(step).filter(k=>!['type','op'].includes(k));
  if(step.op==='list'){if(keys.length)throw new Error('Invalid window action.');return {type:'window',op:'list'};}
  if(step.op==='return'){if(keys.length)throw new Error('Invalid window action.');return {type:'window',op:'return'};}
  if(step.op==='screen'){
    if(!['left','right','main','other','back'].includes(step.to))throw new Error('Choose the left, right or main screen.');
    const {to,...rest}=step;return {...validateWindowStep({...rest,op:'focus'}),op:'screen',to};
  }
  if(step.app!==undefined){if(typeof step.app!=='string'||!step.app.trim()||step.app.length>60||/[\x00-\x1f]/.test(step.app)||keys.some(k=>k!=='app'))throw new Error('Name the app in up to 60 characters.');return {type:'window',op:step.op,app:step.app.trim()};}
  if(step.target!=='current'||keys.some(k=>k!=='target'))throw new Error('Name the app or say “this window”.');
  return {type:'window',op:step.op,target:'current'};
}

const VERB={focus:'Switched to',minimize:'Minimized',maximize:'Maximized',restore:'Restored',pin:'Pinned',unpin:'Unpinned'};
// Finds "this window": the app window the person was using, asked for only when an action
// needs it. Talby is usually in front by then, so it takes the first app window below Talby
// (Windows lists windows front to back). It is never asked for when Talby is summoned,
// because starting the helper at that moment can stop Windows from handing focus over.
async function findUserWindow(host,{talbyPid=process.pid,signal}={}){
  if(!host)return null;
  try{const fg=(await host.call({action:'foreground'},{signal,timeout:3000}))?.window;if(fg&&fg.pid!==talbyPid&&fg.handle)return fg;}catch{}
  const {windows=[]}=await host.call({action:'apps'},{signal,timeout:3000});
  return windows.find(w=>w&&w.pid!==talbyPid&&w.handle)||null;
}
// "Switch to the other window": Windows lists windows front to back, so it is the one behind the window in use.
// When Talby's own window is in front, the window behind it is the one the person came from.
// The helper does not report minimized, but Windows shrinks a minimized window to a caption stub (about 160 × 28).
const PREVIOUS='previous window';
const tucked=w=>w.minimized===true||w.width<=200&&w.height<=40;
function previousWindow(windows,talbyPid){
  const open=(Array.isArray(windows)?windows:[]).filter(w=>w&&w.handle&&!tucked(w));
  if(!open.length)return null;
  const others=open.filter(w=>w.pid!==talbyPid);
  return (open[0].pid===talbyPid?others[0]:others[1])||null;
}
// remembered: the window the person was using, or an async function that finds it.
async function runWindowAction(action,{host,remembered,signal,talbyPid=process.pid}){
  const a=validateWindowStep(action);
  if(a.op==='list'){
    const {windows=[]}=await host.call({action:'apps'},{signal});
    const mine=windows.filter(w=>w.pid!==talbyPid);
    if(!mine.length)return {message:'No app windows are open.',kind:'window',evidence:{state:'verified',method:'win32-window-state'}};
    // App names only: window titles can hold private text such as email subjects.
    const counts=new Map();for(const w of mine){const name=labelFor(w.app);counts.set(name,(counts.get(name)||0)+1);}
    return {message:'Open apps:\n'+[...counts].slice(0,20).map(([name,n],i)=>`${i+1}. ${name}${n>1?` (${n} windows)`:''}`).join('\n'),kind:'window',evidence:{state:'verified',method:'win32-window-state'}};
  }
  if(a.op==='check'){
    const want=processesFor(a.app);const {windows=[]}=await host.call({action:'apps'},{signal});
    const n=windows.filter(w=>w.pid!==talbyPid&&isApp(w,want)).length;
    return {message:n?`Yes, ${want.label} is open${n>1?` (${n} windows)`:''}.`:`No, ${want.label} isn’t open. Say “Open ${want.label}” to start it.`,kind:'window',evidence:{state:'verified',method:'win32-window-state'}};
  }
  if(a.op==='only')return require('./only-this.cjs').runOnly(a,{host,remembered,signal,talbyPid,tools:{processesFor,labelFor,tucked}});
  if(a.op==='return')return require('./only-this.cjs').runReturn({host,signal,talbyPid,tools:{tucked}});
  let target,label;
  if(a.target==='current'){
    if(typeof remembered==='function')remembered=await remembered();
    if(!remembered)throw Object.assign(new Error('I’m not sure which window you mean. Name the app, for example “Minimize Chrome”.'),{notStarted:true,code:'clarify'});
    target=remembered;label=remembered.app||'the window';
  }else if(a.op==='focus'&&a.app===PREVIOUS){
    const {windows=[]}=await host.call({action:'apps'},{signal});
    target=previousWindow(windows,talbyPid);
    if(!target)throw Object.assign(new Error('There is no other open window to switch to.'),{notStarted:true,code:'not_running'});
    label=labelFor(target.app);
  }else{
    const want=processesFor(a.app);label=want.label;
    const {windows=[]}=await host.call({action:'apps'},{signal});
    const matches=windows.filter(w=>w.pid!==talbyPid&&isApp(w,want));
    // A name that isn't a known app may still match a window title ("the budget spreadsheet").
    // Closing only ever targets a recognised app, never a title guess.
    const byTitle=!matches.length&&a.op!=='close'?windows.filter(w=>w.pid!==talbyPid&&fold(w.title).includes(fold(a.app))):[];
    const found=matches.length?matches:byTitle;
    if(!found.length)throw Object.assign(new Error(`${label} isn’t open.`+(a.op==='focus'&&!want.guess?` Say “Open ${label}” to start it.`:'')),{notStarted:true,code:'not_running'});
    target=found[0];if(byTitle.length)label=labelFor(found[0].app);
  }
  const data=await host.call({action:'window',op:a.op,...(a.to?{to:a.to}:{}),target:{handle:target.handle,pid:target.pid},talbyPid},{signal});
  if(a.op==='close'){
    if(data.closed)return {message:`Closed ${label}.`,kind:'window',evidence:{state:'verified',method:'win32-window-state'}};
    return {message:`Asked ${label} to close. It’s still open, probably asking you something, such as whether to save.`,kind:'window',evidence:{state:'handoff',method:'win32-window-state'}};
  }
  if(a.op==='screen'){
    const named=label[0].toUpperCase()+label.slice(1);
    if(!data.verified)return {message:`Asked Windows to move ${label} to the other screen, but it stayed where it was. Press Win + Shift + Right arrow to try it yourself.`,kind:'window',evidence:{state:'handoff',method:'win32-window-state'}};
    if(data.already)return {message:`${named} is already on your ${a.to} screen.`,kind:'window',evidence:{state:'verified',method:'win32-window-state'}};
    // The arrow the other way is the exact way back. “This window” is still the one in front.
    return {message:`Moved ${label} to your ${a.to==='back'?'other':a.to} screen.`,kind:'window',evidence:{state:'verified',method:'win32-window-state'},...(a.to==='main'?{}:{undo:{...a,to:a.to==='left'||a.to==='back'?'other':'back'}})};
  }
  if(!data.verified)return {message:a.op==='focus'?`Windows didn’t let Talby bring ${label} to the front. Click it in the taskbar.`:`Asked Windows to ${a.op} ${label}, but couldn’t confirm it.`,kind:'window',evidence:{state:'handoff',method:'win32-window-state'}};
  return {message:a.op==='pin'?`Pinned ${label} on top: it stays above other windows. Say “Unpin ${label==='the window'?'this window':label}” to stop.`:a.op==='unpin'?`${label[0].toUpperCase()+label.slice(1)} is no longer kept on top.`:`${VERB[a.op]} ${label}.`,kind:'window',evidence:{state:'verified',method:'win32-window-state'}};
}

module.exports={KNOWN,findUserWindow,previousWindow,PREVIOUS,OPS,parseWindowCommand,validateWindowStep,runWindowAction,processesFor,labelFor};
