'use strict';
// Workspaces: "Save my open apps as work mode" keeps the apps that are open right now (names only, never window
// titles or contents) as a Quicker Action. "Start work mode" then opens them all at once. Only apps Talby can
// open by name are kept (up to six), and what was left out is said plainly.
const {apps,appMatchesProcess}=require('./app-catalog.cjs');
const clean=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[“”"‘’]/g,'').replace(/\s+/g,' ').replace(/[.!?]+$/,'').trim();
const SKIP=new Set(['explorer']);
function parseWorkspace(text){
  const s=clean(text).replace(/^hey talby,? /,'').replace(/ please$/,'');
  const m=/^(?:save|remember|keep|store) (?:my |the |these |those |all my )?(?:open |running |current )?(?:apps|windows|programs|workspace|setup|layout)(?: right now| i have open| i have open now| i'?m using)? as (?:my |the |a )?(.{3,60})$/.exec(s)||/^(?:save|remember|keep) (?:this|my current|the current) (?:workspace|setup|layout|desktop) as (?:my |the |a )?(.{3,60})$/.exec(s);
  if(!m||/\b(?:snippet|note|clipboard|copied|file|pdf)\b/.test(m[1]))return null;
  return {type:'teach',name:m[1].trim(),from:'open-apps'};
}
function validateWorkspaceStep(step){
  if(!step||step.type!=='teach'||step.from!=='open-apps')return null;
  if(Object.keys(step).some(k=>!['type','name','from'].includes(k)))throw new Error('A workspace can only be saved.');
  if(typeof step.name!=='string'||step.name.trim().length<3||step.name.trim().length>60||/[\x00-\x1f<>]/.test(step.name))throw new Error('Choose a name between 3 and 60 characters.');
  return {type:'teach',name:step.name.trim(),from:'open-apps'};
}
// windows: [{app,pid}] from the Windows helper. Returns app steps in the order they were found.
function stepsFromWindows(windows,{talbyPid=process.pid}={}){
  const keys=[],other=new Set();
  for(const w of windows||[]){
    if(!w||w.pid===talbyPid||typeof w.app!=='string')continue;
    const key=Object.keys(apps).find(k=>appMatchesProcess(k,w.app));
    if(key&&!SKIP.has(key)){if(!keys.includes(key))keys.push(key);}else if(!key)other.add(w.app);
  }
  return {steps:keys.slice(0,6).map(target=>({type:'app',target})),names:keys.slice(0,6).map(k=>apps[k].name),skipped:Math.max(0,keys.length-6)+other.size};
}
async function runWorkspace(step,{host,save,talbyPid}){
  const a=validateWorkspaceStep(step);
  const {windows=[]}=await host.call({action:'apps'},{});
  const {steps,names,skipped}=stepsFromWindows(windows,{talbyPid});
  if(!steps.length)return {message:'I don’t see any open apps I can reopen by name. Open the ones you want, then say “Save my open apps as '+a.name+'”.',kind:'teach',evidence:{state:'unchanged',method:'win32-window-state'}};
  try{await save(a.name,steps);}catch(error){return {message:/already in use/i.test(error.message)?`“${a.name}” is already a saved action. Pick another name, or change it in Memory.`:(error.message||'Talby couldn’t save that.'),kind:'teach',evidence:{state:'unchanged',method:'local-state'}};}
  return {message:`Saved “${a.name}”: ${names.join(', ')}.${skipped?` I left out ${skipped} other window${skipped===1?'':'s'} I can’t reopen by name.`:''} Say “Start ${a.name}” any time to open them together. Only app names are kept, never what’s inside the windows.`,kind:'teach',saved:true,evidence:{state:'verified',method:'local-state'}};
}
module.exports={parseWorkspace,validateWorkspaceStep,stepsFromWindows,runWorkspace};
