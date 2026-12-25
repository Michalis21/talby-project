'use strict';
// "Is Zoom installed?" / "Find Photoshop on my computer": looks through the Windows Start
// menu shortcuts (yours and all users'), which is where installed desktop apps register.
// Only shortcut names are read; nothing is opened or run.
const fs=require('node:fs/promises'),path=require('node:path');

const fold=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const SKIP=/^(?:uninstall|readme|help|license|release notes|website|documentation|manual|changelog)\b|\b(?:uninstall|uninstaller)\b/i;

function parseAppSearch(text){
  const t=String(text||'').trim().replace(/[.!?;]+$/,'');let m;
  if((m=/^(?:is|are) (.{2,60}?) installed(?: on (?:my|this) (?:computer|pc|laptop))?$/i.exec(t))||(m=/^do i have (.{2,60}?) installed(?: on (?:my|this) (?:computer|pc|laptop))?$/i.exec(t))||
     (m=/^(?:find|search for|look for|locate) (?:the )?(?:app |application |program )?(.{2,60}?) (?:on|in) (?:my|this) (?:computer|pc|laptop)$/i.exec(t))||(m=/^(?:find|search for) (?:the )?(?:installed )?(?:app|application|program)s? (?:called |named )?(.{2,60})$/i.exec(t))||
     (m=/^(?:εχω|ειναι) (?:εγκατεστημενο |εγκατεστημενη )?(?:το |την |τον )?(.{2,60}?) (?:εγκατεστημενο|εγκατεστημενη|στον υπολογιστη)(?: μου)?$/i.exec(t.normalize('NFD').replace(/[̀-ͯ]/g,'')))||(m=/^εχω εγκατεστημενο (?:το |την |τον )?(.{2,60})$/i.exec(t.normalize('NFD').replace(/[\u0300-\u036f]/g,'')))||(m=/^βρες (?:το |την |τον )?(.{2,60}?) στον υπολογιστη(?: μου)?$/i.exec(t.normalize('NFD').replace(/[̀-ͯ]/g,''))))
    // “Find the biggest files on my computer” is about files, not an app.
    if(/\b(?:files?|folders?|photos?|pictures?|documents?|videos?)\b/i.test(m[1]))return null;
    else return {type:'app-search',query:m[1].replace(/^(?:the|an?|το|την|τον)\s+/i,'').trim()};
  // Bare "Do I have Notepad?" asks about an app only when the name isn't an everyday noun.
  if((m=/^do i (?:have|got) ([A-Za-z][\w .+-]{1,40}?)(?: (?:on|in) (?:my|this) (?:computer|pc|laptop))?$/i.exec(t))&&!/^(?:any|some|a|an|the|my|to|time|plans?|homework|work|emails?|mail|messages?|events?|meetings?|appointments?|tasks?|reminders?|timers?|notes?|class(?:es)?|money|enough|anything|something|nothing|school|lunch|dinner|fever|covid|cancer|access|permission|internet|wifi|battery|space|storage|updates?|it|this|that|them|these|those|you|kids|children|doctor|dentist|exams?|tests?|tomorrow|today)\b/i.test(m[1]))
    return {type:'app-search',query:m[1].trim()};
  if((m=/^εχω (?:το |την |τον )([A-Za-z][\w .+-]{1,40})$/i.exec(t.normalize('NFD').replace(/[\u0300-\u036f]/g,''))))return {type:'app-search',query:m[1].trim()};
  if(/^(?:what|which) (?:apps|applications|programs) (?:are|do i have) installed$|^(?:list|show)(?: me)? (?:my |the )?installed (?:apps|applications|programs)$|^ποιες εφαρμογες εχω$/i.test(t.normalize('NFD').replace(/[̀-ͯ]/g,'')))return {type:'app-search',list:true};
  return null;
}
function validateAppSearch(step){
  if(!step||step.type!=='app-search')return null;
  if(step.list===true&&Object.keys(step).length===2)return {type:'app-search',list:true};
  if(typeof step.query!=='string'||!step.query.trim()||step.query.length>60||Object.keys(step).length!==2)throw new Error('Name the app in up to 60 characters.');
  return {type:'app-search',query:step.query.trim()};
}
// Lists Start menu shortcut names under the given folders, a few levels deep.
async function startMenuApps(dirs,{signal}={}){
  const names=new Map();
  const walk=async(dir,depth)=>{if(depth>4||names.size>3000)return;let entries;try{entries=await fs.readdir(dir,{withFileTypes:true});}catch{return;}
    for(const e of entries){signal?.throwIfAborted();const full=path.join(dir,e.name);
      if(e.isDirectory())await walk(full,depth+1);
      else if(/\.(?:lnk|url|appref-ms)$/i.test(e.name)){const name=e.name.replace(/\.(?:lnk|url|appref-ms)$/i,'').trim();if(name&&!SKIP.test(name)&&!names.has(fold(name)))names.set(fold(name),name);}}};
  for(const d of dirs)if(d)await walk(d,0);
  return [...names.values()].sort((a,b)=>a.localeCompare(b));
}
function matchApps(names,query){
  const q=fold(query);if(!q)return [];const words=q.split(' ');
  const scored=names.map(n=>{const f=fold(n);let score=0;if(f===q)score=100;else if(f.startsWith(q))score=80;else if(f.split(' ').includes(q))score=70;else if(f.includes(q))score=50;else if(words.length>1&&words.every(w=>f.includes(w)))score=40;return {n,score};}).filter(x=>x.score>0);
  return scored.sort((a,b)=>b.score-a.score||a.n.length-b.n.length).map(x=>x.n);
}
// Apps that ship with Windows. Several (Notepad, Paint, Calculator…) are Store packages with no Start menu shortcut file.
// How to confirm a built-in app on disk: classic executables under %SystemRoot% and Store package names.
const BUILT_IN_SOURCES={notepad:{exe:['System32\\notepad.exe','notepad.exe'],appx:'Microsoft.WindowsNotepad'},paint:{exe:['System32\\mspaint.exe'],appx:'Microsoft.Paint'},calculator:{exe:['System32\\calc.exe'],appx:'Microsoft.WindowsCalculator'},
  'snipping tool':{exe:['System32\\SnippingTool.exe'],appx:'Microsoft.ScreenSketch'},clock:{appx:'Microsoft.WindowsAlarms'},photos:{appx:'Microsoft.Windows.Photos'},camera:{appx:'Microsoft.WindowsCamera'},
  terminal:{appx:'Microsoft.WindowsTerminal'},'windows terminal':{appx:'Microsoft.WindowsTerminal'},'sticky notes':{appx:'Microsoft.MicrosoftStickyNotes'},'media player':{appx:'Microsoft.ZuneMusic'},'microsoft store':{appx:'Microsoft.WindowsStore'},
  'command prompt':{exe:['System32\\cmd.exe']},powershell:{exe:['System32\\WindowsPowerShell\\v1.0\\powershell.exe']},'task manager':{exe:['System32\\Taskmgr.exe']},'control panel':{exe:['System32\\control.exe']},'file explorer':{exe:['explorer.exe']},
  'microsoft edge':{appx:'Microsoft.MicrosoftEdge.Stable'},edge:{appx:'Microsoft.MicrosoftEdge.Stable'},settings:{exe:['ImmersiveControlPanel\\SystemSettings.exe']},wordpad:{exe:['..\\Program Files\\Windows NT\\Accessories\\wordpad.exe']}};
const BUILT_IN=['notepad','paint','calculator','snipping tool','clock','photos','camera','settings','file explorer','microsoft edge','edge','terminal','windows terminal','command prompt','powershell','task manager','control panel','sticky notes','media player','windows media player','microsoft store','wordpad'];
// startApps (optional): lists every Start entry, desktop and Store (AppX) apps alike, e.g. from PowerShell Get-StartApps.
async function runAppSearch(action,{dirs,signal,startApps,builtIn}={}){
  const a=validateAppSearch(action);
  const names=await startMenuApps(dirs,{signal});
  if(typeof startApps==='function'){let extra=[];try{extra=await startApps({signal});}catch{}
    const known=new Set(names.map(fold));for(const n of Array.isArray(extra)?extra:[]){const name=String(n||'').trim().slice(0,120);if(name&&!SKIP.test(name)&&!known.has(fold(name))){known.add(fold(name));names.push(name);}}
    names.sort((x,y)=>x.localeCompare(y));}
  const evidence={state:'verified',method:'start-menu-scan'};
  if(!names.length)return {message:'Talby couldn’t read the Start menu on this PC, so it can’t tell which apps are installed.',kind:'app-search',evidence:{state:'unchanged',method:'start-menu-scan'}};
  if(a.list)return {message:`${names.length} apps in your Start menu. The first 40:\n`+names.slice(0,40).join(', ')+(names.length>40?', …':''),kind:'app-search',evidence};
  const hits=matchApps(names,a.query);
  // Store apps such as Notepad on Windows 11 can be missing from both the Start menu folders and Get-StartApps.
  if(!hits.length&&BUILT_IN_SOURCES[fold(a.query)]&&typeof builtIn==='function'){let found=false;try{found=await builtIn(BUILT_IN_SOURCES[fold(a.query)],{signal})===true;}catch{}
    if(found)return {message:`Yes, ${a.query.replace(/^./,c=>c.toUpperCase())} is installed. It comes with Windows.`,kind:'app-search',evidence:{state:'verified',method:'built-in-check'}};}
  if(!hits.length&&BUILT_IN.includes(fold(a.query)))return {message:`${a.query} normally comes with Windows, but I couldn’t find it in your Start menu. If it’s missing, you can reinstall it free from the Microsoft Store.`,kind:'app-search',evidence};
  if(!hits.length)return {message:`I couldn’t find “${a.query}” in your Start menu, so it doesn’t look installed.${typeof startApps==='function'?'':' (Some Microsoft Store apps don’t appear there.)'}`,kind:'app-search',evidence};
  return {message:hits.length===1?`Yes, ${hits[0]} is installed.`:`Found ${hits.length} matches: ${hits.slice(0,8).join(', ')}${hits.length>8?', …':''}.`,kind:'app-search',evidence};
}
module.exports={BUILT_IN_SOURCES,parseAppSearch,validateAppSearch,startMenuApps,matchApps,runAppSearch};
