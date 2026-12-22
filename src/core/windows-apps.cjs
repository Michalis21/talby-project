'use strict';

const fs=require('node:fs/promises');
const path=require('node:path');
const {execFile,spawn}=require('node:child_process');
const {promisify}=require('node:util');
const {setTimeout:wait}=require('node:timers/promises');
const {createHash}=require('node:crypto');
const {WEBSITES}=require('./intent.cjs');
const {apps,appNames}=require('./app-catalog.cjs');
const {findChrome}=require('./chrome-workspace.cjs');
const {shared:verified}=require('./verification-cache.cjs');
const {isChromeSearchURL}=require('./browser-url.cjs');
const manifest=require('../desktop-host-manifest.json');
const {HelperServer}=require('./helper-server.cjs');

const helperEntry=manifest.files.find(file=>file.path==='native-host/TalbyDesktopHost.exe');
const unavailable=message=>Object.assign(new Error(message),{code:'app-unavailable',notStarted:true});
const uncertain=message=>Object.assign(new Error(message),{code:'app-unverified',mayHaveRun:true});
const run=promisify(execFile);
const signatureScript=[
  "$ErrorActionPreference='Stop'",
  '$signature=Get-AuthenticodeSignature -LiteralPath $env:TALBY_APP_BINARY',
  "if($signature.Status -ne 'Valid' -or -not $signature.SignerCertificate){exit 0}",
  "if($signature.SignerCertificate.GetNameInfo('SimpleName',$false) -cne $env:TALBY_APP_PUBLISHER){exit 0}",
  "if($env:TALBY_APP_ORIGINAL -and (Get-Item -LiteralPath $env:TALBY_APP_BINARY).VersionInfo.OriginalFilename -ne $env:TALBY_APP_ORIGINAL){exit 0}",
  "'signed'"
].join('\n');

async function signedFile(file,publisher,original,signal,runProcess){
  const powershell=path.join(process.env.SystemRoot||'C:\\Windows','System32/WindowsPowerShell/v1.0/powershell.exe');
  const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!/^psmodulepath$|^talby_app_(?:binary|publisher|original)$/i.test(key)));
  const {stdout}=await runProcess(powershell,['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(signatureScript,'utf16le').toString('base64')],{
    windowsHide:true,timeout:3500,signal,maxBuffer:1024,
    env:{...env,TALBY_APP_BINARY:file,TALBY_APP_PUBLISHER:publisher,TALBY_APP_ORIGINAL:original}
  });
  return stdout.trim()==='signed';
}
// A signature check starts PowerShell and can take a second or more, so a file that already passed is not checked again
// until it changes (see verification-cache.cjs).
const signedSpotify=(file,signal,runProcess)=>verified.check('signed:Spotify AB:',file,()=>signedFile(file,'Spotify AB','',signal,runProcess));
const signedMicrosoft=(file,filename,signal,runProcess)=>verified.check('signed:Microsoft Corporation:'+filename,file,()=>signedFile(file,'Microsoft Corporation',filename,signal,runProcess));

function executablePath(value,name){
  return typeof value==='string'&&value.length<=2048&&/^[a-z]:\\[^:\x00-\x1f"*?<>|]+$/i.test(value)&&
    path.win32.basename(value).toLowerCase()===name;
}

async function inspectExecutable(file){
  const resolved=await fs.realpath(file),stat=await fs.lstat(resolved,{bigint:true});
  if(!stat.isFile()||stat.ino===0n)throw new Error('Windows could not identify the application file.');
  return {path:resolved,identity:[stat.dev,stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs].join(':')};
}

async function start(executable,args,spawnProcess){
  await new Promise((resolve,reject)=>{
    const child=spawnProcess(executable,args,{shell:false,detached:true,stdio:'ignore',windowsHide:false,cwd:path.dirname(executable)});
    child.once('error',reject);
    child.once('spawn',()=>{child.unref();resolve();});
  });
}

function safeSpotifyUri(uri){
  return typeof uri==='string'&&(/^spotify:track:[A-Za-z0-9]{22}$/.test(uri)||
    /^spotify:search:(?:[A-Za-z0-9_.!~*'()-]|%[a-f0-9]{2}){1,2400}$/i.test(uri));
}

function validateRequest(target,request){
  if(!Object.hasOwn(appNames,target))throw unavailable('Choose one of Talby’s supported Windows apps.');
  if(request!==undefined&&(target==='spotify'?!safeSpotifyUri(request):
    target!=='chrome'||!Object.values(WEBSITES).includes(request)&&!isChromeSearchURL(request)))throw unavailable('The app destination is not supported.');
}

// Program files vanish when a second copy of a portable build cleans up the folder the running copy uses.
const RESOURCES_MISSING='Some of Talby’s program files are missing, so it can’t open apps right now. Quit Talby from the tray icon and start it again.';
class WindowsApps {
  #prepared=new WeakSet();

  constructor({resources,platform=process.platform,runProcess=run,spawnProcess=spawn,verifyChrome=findChrome,
    verifySpotify=signedSpotify,verifyRegistered=signedMicrosoft,inspectFile=inspectExecutable,
    isFile=async file=>(await fs.lstat(file)).isFile(),waitFor=wait,now=()=>performance.now(),
    roaming=process.env.APPDATA,systemRoot=process.env.SystemRoot||'C:\\Windows',serve=manifest.serve===true}){
    Object.assign(this,{resources,platform,runProcess,spawnProcess,verifyChrome,verifySpotify,verifyRegistered,inspectFile,isFile,waitFor,now,roaming,systemRoot,serve});
  }

  // The helper's bytes are checked once per run (it was read and hashed on every app request before).
  // A failed check is not remembered, so a repaired install works without restarting Talby.
  #checkHelper(binary){
    if(!this.helperChecked)this.helperChecked=(async()=>{
      const bytes=await fs.readFile(binary).catch(()=>null);
      if(!bytes)throw unavailable(RESOURCES_MISSING);
      if(bytes.length!==helperEntry.bytes||createHash('sha256').update(bytes).digest('hex')!==helperEntry.sha256){
        throw unavailable('The Windows app verifier could not be verified. Open the app directly or reinstall Talby.');
      }
    })().catch(error=>{this.helperChecked=null;throw error;});
    return this.helperChecked;
  }

  prestart(){
    if(!this.serve||this.platform!=='win32')return;
    const binary=path.resolve(this.resources,helperEntry.path);
    this.#checkHelper(binary).then(()=>HelperServer.shared(binary,this.spawnProcess).prestart()).catch(()=>{});
  }

  async packet(request,signal,beforeSend){
    const binary=path.resolve(this.resources,helperEntry.path);
    await this.#checkHelper(binary);
    signal?.throwIfAborted();
    const name=appNames[request.target]||'the requested app';
    const timeout=request.action==='launch-package'&&apps[request.target]?.selector==='package'?8000:2300;
    const launch=request.action==='launch-package';
    // Kept-running helper first (no process start per request); busy or never started: one-shot below.
    const server=this.serve?HelperServer.shared(binary,this.spawnProcess):null;
    if(server&&!server.busy){
      beforeSend?.();
      let sent=false;
      const pending=server.request(request,{timeout,signal,started:()=>{sent=true;}});
      if(pending){
        let reply;
        try{reply=await pending;}
        catch(error){
          if(error.notStarted&&!error.cancelled)this.serve=false;
          else if(error.cancelled)throw launch&&sent?uncertain('Windows could not confirm the launch request for '+name+'. Check the app before retrying.'):signal.reason;
          else throw launch&&sent?uncertain('Windows could not confirm the launch request for '+name+'. Check the app before retrying.'):unavailable('The Windows app verifier did not respond.');
        }
        if(reply!==undefined){
          if(reply?.ok)return reply.data;
          if(reply?.error?.code==='app_unavailable'&&reply.error.mayHaveRun===false)throw unavailable(name+' is no longer registered for this Windows user.');
          throw launch?uncertain('Windows could not confirm the launch request for '+name+'. Check the app before retrying.'):unavailable('The Windows app verifier did not respond.');
        }
        beforeSend=null; // already checked before the server attempt
      }
    }
    return new Promise((resolve,reject)=>{
      let child,timer,settled=false,sent=false,output='';
      const finish=(error,value)=>{
        if(settled)return;
        settled=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);
        if(error)reject(error);else resolve(value);
      };
      const bad=()=>request.action==='launch-package'&&sent?
        uncertain('Windows could not confirm the launch request for '+name+'. Check the app before retrying.'):
        unavailable('The Windows app verifier did not respond.');
      const cancel=()=>{child?.kill();finish(request.action==='launch-package'&&sent?bad():signal.reason);};
      try{child=this.spawnProcess(binary,[],{stdio:['pipe','pipe','ignore'],windowsHide:true,shell:false});}
      catch{finish(bad());return;}
      timer=setTimeout(()=>{child.kill();finish(bad());},timeout);
      child.once('error',()=>finish(bad()));
      child.stdin.on('error',()=>{});
      child.stdout.setEncoding('utf8');
      child.stdout.on('data',chunk=>{
        output+=chunk;
        if(output.length>4096){child.kill();finish(bad());}
      });
      child.once('close',code=>{
        if(settled)return;
        try{
          const reply=JSON.parse(output);
          if(reply?.ok&&code===0){finish(null,reply.data);return;}
          if(reply?.error?.code==='app_unavailable'&&reply.error.mayHaveRun===false){
            finish(unavailable(name+' is no longer registered for this Windows user.'));
            return;
          }
        }catch{}
        finish(bad());
      });
      signal?.addEventListener('abort',cancel,{once:true});
      if(signal?.aborted){cancel();return;}
      try{beforeSend?.();}catch(error){child.kill();finish(error);return;}
      try{child.stdin.end(JSON.stringify(request));sent=true;}
      catch{child.kill();finish(bad());}
    });
  }

  async registeredExecutable(target,signal){
    const {file,name}=apps[target];
    const data=await this.packet({action:'locate-app',target},signal);
    if(!Array.isArray(data?.paths)||data.paths.length>2)throw unavailable('Windows returned an unreadable app registration.');
    for(const candidate of data.paths){
      if(!executablePath(candidate,file))continue;
      const descriptor=await this.inspectFile(candidate).catch(()=>null);
      if(!descriptor?.identity||!executablePath(descriptor.path,file))continue;
      const verified=await this.verifyRegistered(descriptor.path,file,signal,this.runProcess).catch(()=>false);
      signal?.throwIfAborted();
      if(verified)return descriptor;
    }
    if(!data.paths.length)throw unavailable('Windows has no machine-wide registration for '+name+'. Check whether it opens from Start.');
    throw unavailable('Windows found '+name+' but could not verify its file identity and Microsoft signature.');
  }

  // Quietly runs the slow, repeatable checks (signature of registered apps, Spotify and Chrome) ahead of time, one
  // after another, so the first "open" of the session is as quick as the second. Every failure is ignored.
  async warm(signal){
    if(this.platform!=='win32')return {checked:0};
    let checked=0;
    for(const target of Object.keys(apps)){
      const selector=apps[target].selector;
      if(!['registered','chrome','spotify'].includes(selector))continue;
      if(signal?.aborted)break;
      try{
        if(selector==='registered')await this.registeredExecutable(target,signal);
        else if(selector==='chrome')await this.verifyChrome(signal);
        else{const spotify=this.roaming&&path.isAbsolute(this.roaming)?path.join(this.roaming,'Spotify','Spotify.exe'):null;if(spotify&&await this.isFile(spotify).catch(()=>false))await this.verifySpotify(spotify,signal,this.runProcess);}
        checked++;
      }catch{}
    }
    return {checked};
  }

  async prepare(target,request,signal,{standaloneOnly=false}={}){
    validateRequest(target,request);
    signal?.throwIfAborted();
    if(this.platform!=='win32')throw unavailable('Local app launching is currently available on Windows.');
    const {selector,file,name}=apps[target];
    let executable,identity,installation,packaged=false;
    if(selector==='registered'){
      const descriptor=await this.registeredExecutable(target,signal);
      executable=descriptor.path;
      identity=descriptor.identity;
    }else if(selector==='chrome'){
      try{executable=await this.verifyChrome(signal);}catch(error){signal?.throwIfAborted();throw unavailable(error.message);}
    }else if(selector==='spotify'){
      const directory=this.roaming;
      const spotify=directory&&path.isAbsolute(directory)?path.join(directory,'Spotify','Spotify.exe'):null;
      const standalone=spotify&&await this.isFile(spotify).catch(()=>false)&&await this.verifySpotify(spotify,signal,this.runProcess).catch(()=>false);
      signal?.throwIfAborted();
      if(standalone)executable=spotify;
      else{
        if(standaloneOnly)throw unavailable('Spotify Desktop search from Talby currently needs the standalone Spotify app.');
        packaged=true;
      }
    }else if(selector==='package'){
      packaged=true;
    }else{
      if(selector==='package-with-system-fallback'){
        installation=await this.observe(target,undefined,signal);
        packaged=installation.registered;
      }
      if(!packaged){
        executable=selector==='shell'?path.join(this.systemRoot,file):path.join(this.systemRoot,'System32',file);
        if(!await this.isFile(executable).catch(()=>false))throw unavailable(name+' is unavailable on this PC.');
      }
    }
    installation??=await this.observe(target,executable,signal);
    if(target==='spotify'&&packaged&&!installation.registered){
      throw unavailable('Spotify Desktop could not be found. Install the Windows app or say “Open Spotify in the browser”.');
    }
    if(packaged&&!installation.registered)throw unavailable(name+' is not installed for this Windows user.');
    const prepared=Object.freeze({target,executable,packaged,request,identity,observation:installation,observedAt:this.now()});
    this.#prepared.add(prepared);
    return prepared;
  }

  async observe(target,executable,signal){
    const data=await this.packet({action:'probe-app',target,...(executable?{path:executable}:{})},signal);
    if(typeof data?.visible!=='boolean'||typeof data.registered!=='boolean')throw unavailable('Windows returned an unreadable app status.');
    return data;
  }

  // A window was closed, moved or opened by another step: looks taken before it no longer count as fresh.
  noteWindowChange(){this.changedAt=this.now();}

  async open(prepared,signal,checkPermission){
    if(!this.#prepared.has(prepared))throw unavailable('Prepare the requested Windows app again before opening it.');
    const {target,executable,packaged,request,identity}=prepared;
    validateRequest(target,request);
    // prepare() looked a moment ago; a second look right away only costs another helper process.
    const recent=prepared.observation&&this.now()-prepared.observedAt<1500&&this.now()>=prepared.observedAt&&!(this.changedAt>=prepared.observedAt);
    const before=recent?prepared.observation:await this.observe(target,executable,signal);
    if(packaged&&before.registered!==true)throw unavailable('Windows can no longer find '+appNames[target]+'.');
    if(identity){
      const current=await this.inspectFile(executable).catch(()=>null);
      if(current?.identity!==identity||current.path.toLowerCase()!==executable.toLowerCase()){
        throw unavailable('The installed copy of '+appNames[target]+' changed. Ask me to open it again.');
      }
    }
    signal?.throwIfAborted();
    checkPermission?.();
    if(before.visible&&!request)return {existing:true,verified:true};
    if(packaged){
      const launched=await this.packet({action:'launch-package',target,...(request?{uri:request}:{})},signal,checkPermission);
      if(launched?.dispatched!==true)throw uncertain('Windows returned no launch confirmation for '+appNames[target]+'. Check the app before retrying.');
    }else{
      const args=request?[target==='spotify'?'--protocol-uri='+request:request]:[];
      try{await start(executable,args,this.spawnProcess);}catch{throw unavailable('Windows could not start '+appNames[target]+'.');}
    }
    // Measured on a fresh Windows runner (1 Dec): Chrome's first window took 4.7 s once and over 6.5 s once,
    // so browsers get the same 12 s as registered and packaged apps before Talby calls the result uncertain.
    const detectionMs=['registered','package','chrome'].includes(apps[target].selector)?12000:6500;
    const deadline=this.now()+detectionMs,detection=AbortSignal.timeout(detectionMs);
    const verificationSignal=signal?AbortSignal.any([signal,detection]):detection;
    // One slow or failed look (a busy helper while the browser starts) is not a verdict:
    // keep looking until the deadline. Only the person's cancel ends the wait early.
    const stopped=()=>uncertain('Windows could not verify a '+appNames[target]+' window after requesting it. Check the app before trying again.');
    do{
      if(signal?.aborted)throw stopped();
      let state=null;
      try{state=await this.observe(target,executable,verificationSignal);}catch{if(signal?.aborted)throw stopped();if(detection.aborted)break;}
      // Someone else (an early start) may have looked before this window came up: that look is out of date now.
      if(state?.visible){this.noteWindowChange();return {existing:before.visible,verified:true};}
      try{await this.waitFor(200,undefined,{signal:verificationSignal});}catch{if(signal?.aborted)throw stopped();break;}
    }while(this.now()<deadline);
    throw uncertain('Windows accepted the launch request, but Talby could not verify a '+appNames[target]+' window. Check the app before trying again.');
  }
}
module.exports={RESOURCES_MISSING,WindowsApps,safeSpotifyUri,signedSpotify,signedMicrosoft};
