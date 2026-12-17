'use strict';
// Every browser action Talby runs, in one place, so the app and the live Chrome check
// (scripts/live-browser-check.cjs) exercise exactly the same code.
// `ask(prompt,{signal,privateOnly})` is the person's own AI (on-device first, then free cloud);
// it returns null when no AI is available, and each action then falls back to the page's own words.
const {browserReadMessage,captureBrowserPage}=require('./browser-source.cjs');
const {checkBrowserTarget}=require('./action-target.cjs');
const {runTabTools}=require('./tab-tools.cjs');
const {runFill,runDownload}=require('./web-tasks.cjs');

function tabsMessage(view){
  if(view?.shared.length)return view.shared.map((g,i)=>(i+1)+'. '+g.title+' · '+g.url+' · '+(g.mode==='interact'?'Interactions with approval':'Read only')).join('\n');
  if(!view||!view.enabled||!view.connected)return 'Chrome isn’t connected to Talby yet. Open Access & extensions → Chrome access and choose Connect Chrome, then share a tab from the Talby button in Chrome.';
  return 'Chrome is connected, but no tab is shared. Click the Talby button in Chrome and choose Share this tab.';
}

async function runBrowserAction(intent,{browser,resource,signal,checkPermission,ask,save,saveDoc,status=()=>{},context='',fetch=globalThis.fetch,downloads}){
  const view=browser?.snapshot();
  if(intent.type==='browser-tabs')return {message:tabsMessage(view),kind:'browser'};
  if(intent.type==='browser-manage'){
    status(intent.op==='switch'?'Switching tabs…':'Closing tabs…');
    return runTabTools(intent,{browser,resource,signal,checkPermission});
  }
  if(intent.type==='browser-capture'){
    status(intent.url?'Opening and verifying the Chrome page…':intent.mode==='compare'||intent.mode==='tabs'?'Reading your open pages…':intent.mode==='form'?'Reading the form…':'Reading the shared Chrome page…',['pdf','docx'].includes(intent.mode)?'report':'browser-read');
    return captureBrowserPage(intent,{browser,resource,save,saveDoc,checkPolicy:checkPermission,signal,ask:typeof ask==='function'?async(prompt,options)=>{
      status(intent.mode==='compare'?'Comparing the pages…':intent.mode==='tabs'?'Summarizing your open pages…':intent.mode==='brief'?'Summarizing the page…':'Answering from the page…');
      return ask(prompt,options);
    }:undefined});
  }
  if(!browser)throw Object.assign(new Error('Chrome access is unavailable.'),{notStarted:true});
  if(intent.type==='browser-fill'){status('Matching what you said to the form…');return runFill(intent,{browser,resource,signal,checkPermission,ask,context});}
  if(intent.type==='browser-download'){
    if(!downloads)throw Object.assign(new Error('Downloads aren’t available here.'),{notStarted:true});
    status('Downloading the file…');return runDownload(intent,{browser,resource,signal,checkPermission,fetch,downloads});
  }
  const id=checkBrowserTarget(browser,resource?.browser);
  browser.select(id);
  if(intent.type==='browser-read')return {message:browserReadMessage(await browser.read(id,signal,checkPermission)),kind:'browser'};
  if(intent.type==='browser-scroll'){
    const result=await browser.scroll(id,intent.direction,signal,checkPermission);
    return {message:result.moved?'Scrolled the shared page '+intent.direction+'. Read it again for current page items.':'The shared page is already at this edge.',kind:'browser',committed:result.moved===true,commitMessage:'The page view changed before cancellation completed.'};
  }
  status('Review this browser action before it runs…');
  await browser.interact(id,{action:intent.type==='browser-click'?'click':'type',index:intent.index,value:intent.value},signal,checkPermission);
  return {message:intent.type==='browser-click'?'Click dispatched to the approved page item. Read the page again to check the result.':'Updated the approved page field. Some pages save automatically; no Enter key or separate Submit action was sent.',kind:'browser',committed:true,commitMessage:'The browser interaction was already dispatched before cancellation completed.'};
}
module.exports={runBrowserAction,tabsMessage};
