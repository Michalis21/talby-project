import {inspectPage,actOnPage,scrollPage} from './page.mjs';
const HOST='com.talby.browser',grants=new Map(),jobs=new Map(),inFlight=new Set(),navigationPending=new Set();
let port=null,session=null,state='off',message='Connect to your local Talby desktop app.',enabled=false;
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value);
const publicState=()=>({state,message:state==='connected'&&grants.size?grants.size+' tab'+(grants.size===1?' is':'s are')+' shared with Talby.':message,enabled,grants:[...grants.values()].filter(g=>g.expiresAt>Date.now()).map(({id,tabId,title,url,mode,expiresAt})=>({id,tabId,title,url:new URL(url).origin+new URL(url).pathname,mode,expiresAt}))});
function update(){chrome.action.setBadgeText({text:state==='connected'?(grants.size?String(grants.size):''):state==='connecting'?'…':''}).catch(()=>{});chrome.action.setBadgeBackgroundColor({color:'#6977ac'}).catch(()=>{});chrome.runtime.sendMessage({type:'talby-status',data:publicState()}).catch(()=>{});}
function post(value){if(!port||state!=='connected')throw new Error('Connect to Talby before sharing a tab.');port.postMessage(value);}
function revoke(id){const grant=grants.get(id);if(!grant)return;grants.delete(id);try{post({type:'revoke',id});}catch{}update();}
function revokeTab(tabId){for(const grant of grants.values())if(grant.tabId===tabId)revoke(grant.id);}
async function schedule(){if(enabled)await chrome.alarms.create('talby-reconnect',{delayInMinutes:1});}
function connect(){
  if(port)return;state='connecting';message='Connecting to Talby on this Windows user…';update();
  try{const current=chrome.runtime.connectNative(HOST);port=current;
    current.onMessage.addListener(packet=>{
      if(current!==port)return;
      if(packet?.type==='session'&&packet.protocol===1&&uuid(packet.id)){session=packet.id;grants.clear();jobs.clear();current.postMessage({type:'extension-info',version:chrome.runtime.getManifest().version});return;}
      if(packet?.type==='ready'&&packet.id===session){state='connected';message='Talby is connected. Share the current tab to get started.';chrome.alarms.clear('talby-reconnect');update();return;}
      if(packet?.type==='action'&&state==='connected')execute(packet);if(packet?.type==='cancel'){const job=jobs.get(packet.id);if(job)job.cancelled=true;}
    });
    current.onDisconnect.addListener(()=>{void chrome.runtime.lastError;if(current!==port)return;port=null;session=null;grants.clear();jobs.clear();inFlight.clear();navigationPending.clear();state=enabled?'waiting':'off';message=enabled?'Open Talby and enable its Chrome connection. Use Connect to retry now.':'Browser connection is off.';update();schedule().catch(()=>{});});
  }catch{port=null;state='waiting';message='The local Talby bridge is unavailable. Enable it in Talby’s Access & extensions.';update();schedule().catch(()=>{});}
}
async function share(mode){
  if(state!=='connected'||!['read','interact'].includes(mode))throw new Error('Connect to Talby and choose an access level first.');
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});let url;try{url=new URL(tab?.url);}catch{throw new Error('Open an ordinary website before sharing a tab.');}
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||tab.incognito)throw new Error('Share an ordinary HTTP or HTTPS page outside Incognito.');
  await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>true});
  revokeTab(tab.id);const grant={id:crypto.randomUUID(),tabId:tab.id,windowId:tab.windowId,title:(tab.title||url.hostname).slice(0,180),url:tab.url,mode,expiresAt:Date.now()+590000};grants.set(grant.id,grant);post({type:'grant',...grant});update();return publicState();
}
async function execute(packet){
  const existing=jobs.get(packet.id);if(existing){existing.promise.then(result=>{if(existing.session===session&&!existing.cancelled){try{post(result);}catch{}}});return;}
  const job={cancelled:false,grantId:packet.grantId,session};const jobSession=session;
  job.promise=(async()=>{try{
    if(!uuid(packet.id)||!uuid(packet.grantId)||!['read','scroll','click','type'].includes(packet.action))throw new Error('Unsupported browser request.');
    const grant=grants.get(packet.grantId);if(!grant||grant.expiresAt<=Date.now())throw new Error('Tab sharing expired. Share it again.');
    if(['click','type'].includes(packet.action)&&grant.mode!=='interact')throw new Error('This tab allows reading only.');
    const tab=await chrome.tabs.get(grant.tabId);if(tab.url!==grant.url||job.cancelled||jobSession!==session)throw new Error('The page or connection changed. Share the page again.');
    let func,args;if(packet.action==='read'){func=inspectPage;args=[grant.url];}
    else if(packet.action==='scroll'){if(!['up','down'].includes(packet.direction))throw new Error('Invalid scroll direction.');func=scrollPage;args=[{url:grant.url,direction:packet.direction}];}
    else{if(!uuid(packet.snapshotId)||!uuid(packet.ref)||packet.action==='type'&&(typeof packet.value!=='string'||!packet.value||packet.value.length>2000))throw new Error('Invalid page target.');func=actOnPage;args=[{url:grant.url,snapshotId:packet.snapshotId,ref:packet.ref,action:packet.action,value:packet.value}];await chrome.tabs.update(grant.tabId,{active:true});await chrome.windows.update(grant.windowId,{focused:true});}
    if(job.cancelled||jobSession!==session||grants.get(grant.id)!==grant)throw new Error('Browser request cancelled before dispatch.');if(inFlight.has(grant.tabId))throw new Error('Another action is still running in this tab.');job.tabId=grant.tabId;inFlight.add(grant.tabId);
    job.dispatched=true;const results=await chrome.scripting.executeScript({target:{tabId:grant.tabId},func,args});const data=results.find(r=>r.frameId===0)?.result;if(!data)throw new Error('The page did not return a result.');if(data.talbyError)throw Object.assign(new Error(data.talbyError),{notStarted:data.mayHaveRun===false});return {type:'result',id:packet.id,ok:true,data};
  }catch(error){return {type:'result',id:packet.id,ok:false,error:String(error?.message||'Browser action failed.').slice(0,300),notStarted:error?.notStarted===true||!job.dispatched};}})();
  jobs.set(packet.id,job);while(jobs.size>256)jobs.delete(jobs.keys().next().value);
  const result=await job.promise;if(jobSession===session&&!job.cancelled){try{post(result);}catch{}}
  if(job.tabId!==undefined){inFlight.delete(job.tabId);if(navigationPending.delete(job.tabId))revokeTab(job.tabId);}
}
chrome.tabs.onUpdated.addListener((tabId,change)=>{if(change.url||change.status==='loading'){if(inFlight.has(tabId))navigationPending.add(tabId);else revokeTab(tabId);}});
chrome.tabs.onRemoved.addListener(tabId=>revokeTab(tabId));
chrome.alarms.onAlarm.addListener(alarm=>{if(alarm.name==='talby-reconnect'&&enabled)connect();if(alarm.name==='talby-expire')for(const grant of grants.values())if(grant.expiresAt<=Date.now())revoke(grant.id);});
chrome.runtime.onMessage.addListener((packet,sender,reply)=>{
  if(sender.id!==chrome.runtime.id||!sender.url?.startsWith(chrome.runtime.getURL('popup.html')))return;
  (async()=>{
    await restored;
    if(packet?.action==='status')return publicState();
    if(packet?.action==='connect'){enabled=true;await chrome.storage.local.set({talbyEnabled:true});connect();return publicState();}
    if(packet?.action==='disconnect'){enabled=false;await chrome.storage.local.set({talbyEnabled:false});await chrome.alarms.clear('talby-reconnect');const old=port;port=null;old?.disconnect();session=null;grants.clear();jobs.clear();state='off';message='Browser connection is off.';update();return publicState();}
    if(packet?.action==='share')return share(packet.mode);
    if(packet?.action==='revoke'){revoke(packet.id);return publicState();}
    throw new Error('Choose an extension action.');
  })().then(data=>reply({ok:true,data}),error=>reply({ok:false,error:error.message}));return true;
});
chrome.alarms.create('talby-expire',{periodInMinutes:1});
const restored=chrome.storage.local.get('talbyEnabled').then(data=>{enabled=data.talbyEnabled===true;if(enabled)connect();});
chrome.runtime.onStartup.addListener(()=>{restored.then(()=>{if(enabled)connect();});});
