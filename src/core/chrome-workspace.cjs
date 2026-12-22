'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {shared:verified}=require('./verification-cache.cjs');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const {EventEmitter}=require('node:events');
const {setTimeout:wait}=require('node:timers/promises');
const {ChromePipe}=require('./chrome-pipe.cjs');
const {navigationURL,isChromeSearchURL,matchesChromeSearch}=require('./browser-url.cjs');
const manifest=require('../browser-resources.json');

const run=promisify(execFile);
// Look again almost at once, then less often: a page that is ready after 20 ms is not left waiting for 100.
const pace=turn=>[15,25,40,70][turn]??100;
const ps=String.raw`$ErrorActionPreference='Stop'
$signature=Get-AuthenticodeSignature -LiteralPath $env:TALBY_CHROME_BINARY
if($signature.Status -eq 'Valid' -and $signature.SignerCertificate.Subject -match '(?:^|, )CN=Google LLC(?:,|$)'){ 'signed' }`;
async function findChrome(){
  if(process.platform!=='win32')throw new Error('Chrome access currently requires Windows.');
  const roots=[process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA];
  const powershell=path.join(process.env.SystemRoot||'C:\\Windows','System32/WindowsPowerShell/v1.0/powershell.exe');
  const environment=Object.fromEntries(Object.entries(process.env).filter(([key])=>key.toLowerCase()!=='psmodulepath'));
  for(const root of new Set(roots.filter(dir=>dir&&path.isAbsolute(dir)))){
    const executable=path.join(root,'Google/Chrome/Application/chrome.exe');
    try{
      if(!(await fs.stat(executable)).isFile())continue;
      // The signature check starts PowerShell; a Chrome that already passed is not checked again until the file changes.
      // A cold PC (or one fetching certificate revocation lists) can take over 8 s the first time, so allow 20 s.
      const signed=await verified.check('chrome-signature',executable,async()=>{
        const {stdout}=await run(powershell,['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(ps,'utf16le').toString('base64')],{
          windowsHide:true,timeout:20000,maxBuffer:4096,env:{...environment,TALBY_CHROME_BINARY:executable}
        });
        return stdout.trim()==='signed';
      });
      if(signed)return executable;
    }catch{}
  }
  throw new Error('A verified Google Chrome installation could not be found. Install or update Google Chrome, then try again.');
}
async function pageFunctions(resources){
  const entry=manifest.files.find(file=>file.path==='extension/page.mjs');
  const bytes=await fs.readFile(path.join(resources,entry.path));
  if(bytes.length!==entry.bytes||createHash('sha256').update(bytes).digest('hex')!==entry.sha256)throw new Error('Chrome workspace resources failed verification. Reinstall Talby.');
  return import('data:text/javascript;base64,'+bytes.toString('base64'));
}
function ordinaryPage(target,context){
  if(target.type!=='page'||target.subtype||target.browserContextId!==context||typeof target.url!=='string'||target.url.length>2048)return false;
  try{const url=new URL(target.url);return ['https:','http:'].includes(url.protocol)&&!url.username&&!url.password;}catch{return false;}
}
const refused=message=>Object.assign(new Error(message),{notStarted:true});

class ChromeWorkspace extends EventEmitter{
  // `chrome` replaces the signed-Chrome lookup in checks that run on Linux; the app never passes it.
  constructor({profile,resources,chrome}){
    super();
    this.profile=profile;this.resources=resources;this.findChrome=chrome||findChrome;this.epoch=0;this.active=false;
    this.sessions=new Map();this.targets=new Map();
  }
  async enable(){
    const epoch=++this.epoch;
    let pipe=this.pipe;
    try{
      if(!pipe||pipe.closed){
        const [executable,functions]=await Promise.all([this.findChrome(),pageFunctions(this.resources)]);
        if(epoch!==this.epoch)throw refused('Chrome access was cancelled.');
        await fs.mkdir(this.profile,{recursive:true});
        if(epoch!==this.epoch)throw refused('Chrome access was cancelled.');
        this.functions=functions;
        this.pipe=pipe=new ChromePipe(executable,this.profile);
        pipe.once('closed',()=>{
          if(this.pipe!==pipe)return;
          const wasActive=this.active;
          this.pipe=null;this.suspend();
          if(wasActive)this.emit('ended');
        });
        const version=await pipe.send('Browser.getVersion',{},undefined,undefined,30000);
        const {targetInfos}=await pipe.send('Target.getTargets');
        const initial=targetInfos.find(tab=>tab.type==='page'&&tab.url==='about:blank'&&!tab.subtype);
        if(!/^Chrome\/\d/.test(version.product)||!initial?.browserContextId)throw new Error('Talby could not verify its own Chrome window.');
        this.context=initial.browserContextId;
      }
      if(epoch!==this.epoch||this.pipe!==pipe||pipe.closed)throw refused('Chrome access was cancelled or disconnected.');
      this.active=true;
      await this.refresh(epoch);
      if(epoch!==this.epoch||!this.active)throw refused('Chrome access was cancelled or disconnected.');
      this.poll=setInterval(()=>this.refresh(epoch).catch(()=>{if(epoch===this.epoch)this.close(true);}),1250);
      this.poll.unref();
    }catch(error){
      if(this.pipe===pipe&&pipe&&(!this.active||epoch===this.epoch)){this.pipe=null;pipe.end();this.suspend();}
      throw error;
    }
  }
  async refresh(epoch){
    if(!this.active||epoch!==this.epoch||this.refreshing===epoch)return;
    this.refreshing=epoch;
    try{
      const {targetInfos}=await this.pipe.send('Target.getTargets');
      if(!this.active||epoch!==this.epoch)return;
      this.targets=new Map(targetInfos.filter(tab=>ordinaryPage(tab,this.context)).slice(0,20).map(tab=>[tab.targetId,tab]));
      for(const [id,session] of this.sessions){
        if(this.targets.get(id)?.url===session.url)continue;
        this.sessions.delete(id);this.detach(session);
      }
      this.emit('targets',this.targets);
    }finally{if(this.refreshing===epoch)this.refreshing=null;}
  }
  detach(session){
    if(session.id)this.pipe?.send('Target.detachFromTarget',{sessionId:session.id}).catch(()=>{});
  }
  async openPage(value,signal,checkPermission){
    const url=navigationURL(value),pipe=this.pipe,epoch=this.epoch;
    const destination=new URL(url);
    const search=isChromeSearchURL(url);
    const checkGooglePrompt=location=>{
      if(search&&(location.origin==='https://consent.google.com'||
          location.origin===destination.origin&&location.pathname==='/sorry/index')){
        throw Object.assign(new Error('Google needs you to verify or give consent in the open Talby Chrome tab. Finish the prompt there.'),{
          code:'browser-input-needed',needsInput:true,mayHaveRun:true
        });
      }
    };
    const budget=AbortSignal.timeout(12000);
    const operation=signal?AbortSignal.any([signal,budget]):budget;
    const check=()=>{
      operation.throwIfAborted();
      if(!pipe||pipe.closed||pipe!==this.pipe||!this.active||epoch!==this.epoch){
        throw refused('Chrome access changed. Turn on Chrome access and try again.');
      }
    };
    const send=async(method,params,session)=>{
      check();
      const result=await pipe.send(method,params,session,operation);
      check();
      return result;
    };
    check();
    if(this.targets.size>=20)throw refused('Close a tab in Talby Chrome before opening another.');
    let targetId,session,landed,started=false,turn=0;
    try{
      checkPermission?.();
      started=true;
      ({targetId}=await send('Target.createTarget',{url:'about:blank',background:false}));
      const {targetInfo:blank}=await send('Target.getTargetInfo',{targetId});
      if(blank?.targetId!==targetId||blank.type!=='page'||blank.subtype||
        blank.browserContextId!==this.context||blank.url!=='about:blank'){
        throw new Error('The new Chrome tab changed before the requested page could open.');
      }
      ({sessionId:session}=await send('Target.attachToTarget',{targetId,flatten:true}));
      checkPermission?.();
      const navigation=await send('Page.navigate',{url},session);
      if(navigation.errorText||navigation.isDownload||!navigation.frameId||!navigation.loaderId){
        throw new Error('Chrome did not load a webpage for this address.');
      }
      while(true){
        const {frameTree}=await send('Page.getFrameTree',{},session);
        const frame=frameTree?.frame;
        if(frame?.unreachableUrl)throw new Error('Chrome could not reach the requested page.');
        if(frame?.url&&frame.url!=='about:blank'){
          landed=frame.url+String(frame.urlFragment||'');
          const location=new URL(landed);
          if(frame.id===navigation.frameId)checkGooglePrompt(location);
          const matchingDocument=search?matchesChromeSearch(location,destination):
            frame.loaderId===navigation.loaderId&&location.origin===destination.origin;
          if(frame.id!==navigation.frameId||!matchingDocument){
            throw new Error('Chrome opened a different website or document. Choose the resulting page explicitly before asking me to read it.');
          }
          const world=await send('Page.createIsolatedWorld',{frameId:frame.id,worldName:'Talby navigation check'},session);
          const response=await send('Runtime.evaluate',{
            expression:"({url:location.href,ready:document.readyState,status:performance.getEntriesByType('navigation')[0]?.responseStatus})",
            contextId:world.executionContextId,returnByValue:true,timeout:1500,silent:true
          },session);
          const state=response.result?.value;
          if(state?.url!==landed){
            const updated=typeof state?.url==='string'?new URL(state.url):null;
            if(updated)checkGooglePrompt(updated);
            if(search&&updated&&matchesChromeSearch(updated,destination)){
              await wait(pace(turn++),undefined,{signal:operation});
              continue;
            }
            throw new Error('The address changed while Chrome loaded the page.');
          }
          if(state.status>=400)throw new Error('The website returned an error instead of the requested page.');
          if(['interactive','complete'].includes(state.ready))break;
        }
        await wait(pace(turn++),undefined,{signal:operation});
      }
      while(this.targets.get(targetId)?.url!==landed){
        check();
        await this.refresh(epoch);
        const current=this.targets.get(targetId)?.url;
        if(current===landed)break;
        if(search&&current){
          const location=new URL(current);
          checkGooglePrompt(location);
          if(matchesChromeSearch(location,destination)){landed=current;break;}
        }
        await wait(pace(turn++),undefined,{signal:operation});
      }
      check();
      return {targetId,url:landed};
    }catch(error){
      if(!started||error.code==='browser-input-needed')throw error;
      const message=signal?.aborted?'Chrome’s new tab may already be open. No later action was sent.':
        budget.aborted?'Chrome did not verify the page in time. Check the new tab before retrying.':
        error.code==='permission-denied'?'Chrome may have opened a blank tab. '+error.message:error.message;
      throw Object.assign(new Error(message,{cause:error}),{mayHaveRun:true,cancelled:signal?.aborted===true,code:'browser-navigation-unverified'});
    }finally{
      if(session&&pipe===this.pipe)this.detach({id:session});
    }
  }
  async perform({targetId,url,action,direction,snapshotId,ref,value,entries},signal,checkPermission){
    const pipe=this.pipe,epoch=this.epoch;
    const check=()=>{
      if(!this.active||pipe!==this.pipe||epoch!==this.epoch||signal.aborted||this.targets.get(targetId)?.url!==url)throw refused('The Chrome tab or its access changed. Read the current page again.');
    };
    check();
    let session=this.sessions.get(targetId);
    if(!session){
      session={url,id:null};
      const attached=await pipe.send('Target.attachToTarget',{targetId,flatten:true});
      session.id=attached.sessionId;
      try{check();}catch(error){this.detach(session);throw error;}
      this.sessions.set(targetId,session);
    }
    // Chrome can publish the target URL before its main document commits.
    // Wait briefly for a read, while retaining the same tab and exact URL.
    let frame;
    for(let attempt=1;;attempt++){
      const {frameTree}=await pipe.send('Page.getFrameTree',{},session.id);
      check();
      frame=frameTree.frame;
      if(frame.url+String(frame.urlFragment||'')===url)break;
      if(action!=='read'||attempt===7)throw refused('The page changed. Read the current page again.');
      await wait(pace(attempt-1));
      check();
    }
    const world=await pipe.send('Page.createIsolatedWorld',{frameId:frame.id,worldName:'Talby workspace'},session.id);
    check();
    const {inspectPage,actOnPage,scrollPage}=this.functions;
    const [fn,args]=action==='read'?[inspectPage,url]:action==='scroll'?[scrollPage,{url,direction}]:[actOnPage,action==='fill'?{url,snapshotId,action,entries}:{url,snapshotId,ref,action,value}];
    checkPermission?.();
    const response=await pipe.send('Runtime.evaluate',{
      expression:'('+fn.toString()+')('+JSON.stringify(args)+')',
      contextId:world.executionContextId,returnByValue:true,timeout:3000,silent:true
    },session.id);
    if(action==='read')check();
    const result=response.result?.value;
    if(result?.talbyError)throw Object.assign(new Error(result.talbyError),{notStarted:result.mayHaveRun===false});
    if(response.exceptionDetails||!result)throw new Error('Chrome could not confirm the page action.');
    return result;
  }
  // Tab tools: close or bring forward pages in Talby's own Chrome window, then read Chrome's
  // own tab list back. Never closes the last tab (that would close the window).
  async manageTabs(op,targetIds,signal){
    const pipe=this.pipe,epoch=this.epoch;
    const check=()=>{signal?.throwIfAborted();if(!pipe||pipe.closed||pipe!==this.pipe||!this.active||epoch!==this.epoch)throw refused('Chrome access changed. Turn on Chrome access and try again.');};
    const open=async()=>new Set((await pipe.send('Target.getTargets',undefined,undefined,signal)).targetInfos.filter(tab=>ordinaryPage(tab,this.context)).map(tab=>tab.targetId));
    check();
    const before=await open();check();
    if(!targetIds.length||targetIds.some(id=>!before.has(id)))throw Object.assign(refused('A tab changed before Talby could use it. Review the tabs again.'),{notStarted:true});
    if(op==='focus'){
      await pipe.send('Target.activateTarget',{targetId:targetIds[0]},undefined,signal);check();
      return {focused:true};
    }
    if(targetIds.length>=before.size)throw Object.assign(refused('Talby keeps at least one tab open in Talby Chrome.'),{notStarted:true});
    for(const id of targetIds){check();await pipe.send('Target.closeTarget',{targetId:id},undefined,signal).catch(()=>{});}
    // Chrome closes tabs a moment later; read its list until they are gone (up to 2 s).
    let after=before;
    for(let i=0;i<23;i++){check();after=await open();if(targetIds.every(id=>!after.has(id)))break;await wait(pace(i));}
    this.refresh(epoch).catch(()=>{});
    return {closed:targetIds.filter(id=>!after.has(id)).length,left:after.size};
  }
  suspend(){
    this.epoch++;this.active=false;clearInterval(this.poll);
    for(const session of this.sessions.values())this.detach(session);
    this.sessions.clear();this.targets.clear();
  }
  close(notify=false){
    const wasActive=this.active;
    this.suspend();
    const pipe=this.pipe;this.pipe=null;pipe?.end();
    if(notify&&wasActive)this.emit('ended');
  }
}
module.exports={ChromeWorkspace,findChrome};
