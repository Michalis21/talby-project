'use strict';
const {validateAction}=require('./action-registry.cjs');
const {requireFolderCreate}=require('./folder-access.cjs');
const {chromeSearchURL}=require('./browser-url.cjs');
const {planTabs,describeTabs}=require('./tab-tools.cjs');
const blocked=message=>Object.assign(new Error(message),{code:'resource-permission',notStarted:true});
const label=value=>String(value||'').replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,300);
// Resolve mutable words such as "current", a folder name or a selected tab
// before asking. The receipt still needs the adapters' concrete resource grant.
async function prepareTarget(intent,{scope,folders,desktop,browser,signal}){
  let action=validateAction(intent);signal?.throwIfAborted();
  if(action.type.startsWith('folder-')&&action.folder){
    let folder;
    try{folder=await folders?.folder(scope,action.folder);}catch(error){error.code='resource-permission';error.notStarted=true;throw error;}
    if(!folder)throw blocked('Choose a connected folder in Access & extensions.');
    signal?.throwIfAborted();
    if(action.type==='folder-create')requireFolderCreate(folder);
    action=validateAction({...action,folder:folder.id});
    const files=action.relative||(action.type==='folder-reconcile'?action.left+' and '+action.right:'');
    return {action,target:{label:label(folder.label+(files?' / '+files:'')),resourceId:folder.id,mode:folder.mode}};
  }
  if(['desktop-inspect','desktop-read','desktop-act','desktop-focus','desktop-position','desktop-split'].includes(action.type)){
    if(!desktop||desktop.snapshot().enabled===false)throw blocked('Enable Window access and choose the application windows first.');
    const fields=action.type==='desktop-split'?['left','right']:['index'];
    for(const field of fields)if(action[field]==='current')action={...action,[field]:await desktop.currentIndex(signal)};
    signal?.throwIfAborted();action=validateAction(action);const windows=desktop.snapshot().windows;
    const targets=fields.map(field=>windows.find(window=>window.index===action[field]));
    if(targets.some(target=>!target))throw blocked('The chosen window is no longer connected. Review the target again.');
    if(['desktop-read','desktop-act'].includes(action.type)&&targets.some(target=>target.mode!=='control'))throw blocked('This window doesn’t allow reading or using its controls. Choose “Read and use controls” for it in Access & extensions.');
    if(!['desktop-inspect','desktop-read','desktop-act'].includes(action.type)&&targets.some(target=>target.mode!=='manage'&&target.mode!=='control'))throw blocked('This window allows geometry checks only. Allow focus & positioning before changing it.');
    const pinned=targets.map(({index,id,mode})=>({index,id,mode}));
    return {action,target:{label:label(targets.map(target=>target.index+'. '+target.title).join(' · ')),resourceId:targets.map(target=>target.id).join(','),mode:targets.every(target=>target.mode==='control')?'control':targets.every(target=>target.mode==='manage'||target.mode==='control')?'manage':'observe'},
      check:()=>{const view=desktop.snapshot();if(view.enabled===false||pinned.some(pin=>!view.windows.some(window=>window.index===pin.index&&window.id===pin.id&&window.mode===pin.mode)))throw blocked('Window access changed. Review the target again.');}};
  }
  const chromeSearch=action.type==='search'&&action.browser==='talby-chrome';
  if(chromeSearch||action.type==='browser-capture'&&action.url){
    if(!browser)throw blocked('Turn on Chrome access in Access & extensions to open the page in Talby Chrome.');
    const navigation=browser.prepareNavigation();
    const url=chromeSearch?chromeSearchURL(action.query):action.url;
    return {action,navigation,target:{label:chromeSearch?'Google Search in Talby Chrome':'Talby Chrome',url,mode:chromeSearch?'open':action.mode},
      check:()=>browser.checkNavigation(navigation)};
  }
  // Several open pages at once: pin every shared page now, so a page that changes or closes
  // before the action runs stops it instead of being read in its new state.
  if(action.type==='browser-capture'&&['compare','tabs'].includes(action.mode)){
    const shared=(browser?.snapshot()?.shared||[]).slice(0,6);
    if(!shared.length)throw blocked('Turn on Chrome access in Access & extensions and open the pages in Talby Chrome first.');
    if(action.mode==='compare'&&shared.length<2)throw blocked('Open at least two pages in Talby Chrome to compare them. Only one is open now.');
    const pins=shared.map(({id})=>{const grant=browser.grant(id);return {id,url:grant.url,mode:grant.mode,clientId:grant.clientId};});
    return {action,target:{label:label(shared.map(g=>g.title||g.url).join(' · ')),resourceId:pins.map(p=>p.id).join(','),mode:'read'},browsers:pins,
      check:()=>{for(const pin of pins)checkBrowserTarget(browser,pin);}};
  }
  // Tab tools: the exact tabs are chosen now, named in the review, and pinned to their pages.
  if(action.type==='browser-manage'){
    const view=browser?.snapshot();
    if(!view?.workspace)throw blocked('Talby manages tabs in Talby Chrome. Turn on Chrome access in Access & extensions first.');
    const plan=planTabs(action,view.shared,view.selected);
    if(plan.error)throw blocked(plan.error);
    const tabs=plan.tabs.map(t=>({id:t.id,url:browser.grant(t.id).url,title:t.title}));
    return {action,tabs,target:{label:label((action.op==='switch'?'Switch to: ':'Close '+tabs.length+(tabs.length===1?' tab: ':' tabs: '))+describeTabs(plan.tabs)),resourceId:tabs.map(t=>t.id).join(','),mode:'manage'},
      check:()=>browser.workspaceTabs(tabs)};
  }
  if(action.type.startsWith('browser-')&&action.type!=='browser-tabs'){
    const view=browser?.snapshot(),id=action.tab?view?.shared[action.tab-1]?.id:view?.shared.find(grant=>grant.id===view.selected)?.id||(view?.shared.length===1?view.shared[0].id:null);
    if(!id)throw blocked('Turn on Chrome access in Access & extensions and open a webpage in Talby Chrome. Choose a tab there if several are open.');
    const grant=browser.grant(id);
    const pinned={id,url:grant.url,mode:grant.mode,clientId:grant.clientId};
    if(['browser-click','browser-type','browser-fill'].includes(action.type)&&grant.mode!=='interact')throw blocked('This browser tab is read only. Share it with interactions before using this action.');
    return {action,target:{label:label(grant.title||grant.url||'Shared Chrome tab'),resourceId:id,url:grant.url,mode:grant.mode},browser:pinned,
      check:()=>checkBrowserTarget(browser,pinned)};
  }
  return {action,target:null};
}
function checkBrowserTarget(browser,pinned){
  if(!pinned)throw blocked('Review the browser target again.');
  let current;try{current=browser.grant(pinned.id);}catch(error){error.code='resource-permission';error.notStarted=true;throw error;}
  if(current.url!==pinned.url||current.mode!==pinned.mode||current.clientId!==pinned.clientId)throw blocked('The shared browser target changed. Review the action again.');
  return pinned.id;
}
module.exports={prepareTarget,checkBrowserTarget};
