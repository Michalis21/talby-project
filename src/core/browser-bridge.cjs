'use strict';
const {EventEmitter}=require('node:events'),fs=require('node:fs/promises'),path=require('node:path'),net=require('node:net'),crypto=require('node:crypto'),{spawn}=require('node:child_process');
const {readiness}=require('./browser-readiness.cjs');
const {frame,BrowserFrames}=require('./browser-wire.cjs'),config=require('../browser-config.json'),hostManifest=require('../browser-host-manifest.json');
const resourceManifest=require('../browser-resources.json');
const {ChromeWorkspace}=require('./chrome-workspace.cjs');
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value);
const {validForm}=require('./form-review.cjs');
const validText=(value,max)=>typeof value==='string'&&value.length<=max&&!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value);
function webURL(value){if(typeof value!=='string'||value.length>2048)throw new Error('Invalid shared page.');const url=new URL(value);if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw new Error('Share an ordinary HTTP or HTTPS page.');return url;}
const displayURL=value=>{const url=webURL(value);return (url.origin+url.pathname).slice(0,240);};
const validFiles=list=>Array.isArray(list)?list.slice(0,20).flatMap(f=>{try{if(!validText(f?.label,180))return [];const url=webURL(f.url);return [{label:f.label||'File',url:url.href}];}catch{return [];}}):[];
const workspaceTitle=target=>target.title?.replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,180)||displayURL(target.url);
class BrowserBridge extends EventEmitter{
  constructor({dir,resources,scope,now=Date.now,requestTimeout=15000,approvalTimeout=60000,chrome}){
    super();Object.assign(this,{dir,resources,scope,now,requestTimeout,approvalTimeout,chrome});this.clients=new Map();this.grants=new Map();this.pending=new Map();this.server=null;this.state='off';this.message='Browser is not connected.';this.approval=null;this.selected=null;this.enabled=false;this.settingUp=false;
    this.expiry=setInterval(()=>{let changed=false;for(const [id,grant]of this.grants)if(grant.expiresAt<=this.now()){this.removeGrant(id);changed=true;}if(changed)this.update();},5000);this.expiry.unref();
  }
  update(){this.emit('update',this.snapshot());}
  snapshot(){
    const scope=this.scope(),workspace=this.workspaceClient?.scope===scope&&!!this.workspace?.active;
    const starting=this.workspaceStarting?.scope===scope;
    const extensionConnected=[...this.clients.values()].filter(c=>c.socket&&c.ready&&c.scope===scope).length;
    const state=workspace?'connected':starting?'installing':this.state;
    const message=workspace?'Talby Chrome is connected. Open the page you want to use in that window.':starting?'Opening a dedicated Chrome window…':this.message;
    const view={state,message,workspace,workspaceStarting:starting,enabled:workspace||this.enabled,extensionEnabled:this.enabled,extensionConnected,connected:extensionConnected+Number(workspace),extensionId:config.extensionId,selected:this.selected,shared:[...this.grants.values()].filter(g=>g.scope===scope&&g.expiresAt>this.now()).map(({id,title,url,mode,expiresAt})=>({id,title,url:displayURL(url),mode,expiresAt})),approval:this.approval&&this.approval.scope===scope?{id:this.approval.id,action:this.approval.action,label:this.approval.label,value:this.approval.value,url:displayURL(this.approval.url),expiresAt:this.approval.expiresAt}:null};
    // A proof only counts for the same profile and a tab that is still shared.
    const probe=this.lastRead?.scope===scope&&this.grants.has(this.lastRead.grantId)?this.lastRead:null;
    const {state:proof,message:proofMessage}=readiness(view,{probe,now:this.now()});
    return {...view,proof,proofMessage};
  }
  async enableWorkspace(){
    const scope=this.scope();
    if(!scope)throw new Error('Wait for a verified profile before connecting Chrome.');
    if(this.workspaceClient?.scope===scope&&this.workspace?.active)return this.snapshot();
    if(this.workspaceStarting)throw new Error('Talby is already opening Chrome.');
    if(this.workspaceScope!==scope){
      this.stopWorkspace(true);
      this.workspaceScope=scope;
      this.workspace=new ChromeWorkspace({profile:path.join(this.dir,'chrome',crypto.createHash('sha256').update(scope).digest('hex')),resources:this.resources,chrome:this.chrome});
      this.workspace.on('targets',targets=>this.workspaceTargets(targets));
      const workspace=this.workspace;
      workspace.on('ended',()=>{
        if(this.workspace!==workspace)return;
        this.clearWorkspaceClient();
        if(!this.enabled)this.message='The Talby Chrome window closed. Turn on Chrome access to reopen it.';
        this.update();
      });
    }
    const workspace=this.workspace,starting={scope};
    this.workspaceStarting=starting;this.update();
    try{
      await workspace.enable();
      if(this.scope()!==scope||this.workspaceStarting!==starting||!workspace.active)throw new Error('Chrome access was cancelled or disconnected.');
      const client={id:crypto.randomUUID(),scope,authenticated:true,ready:true,actions:new Map()};
      this.workspaceClient=client;this.clients.set(client.id,client);
      this.workspaceTargets(workspace.targets);
    }finally{
      if(this.workspaceStarting===starting)this.workspaceStarting=null;
      this.update();
    }
    return this.snapshot();
  }
  workspaceTargets(targets){
    const client=this.workspaceClient;
    if(!client||client.scope!==this.scope())return;
    let changed=false;
    for(const [id,grant] of this.grants){
      if(grant.clientId!==client.id)continue;
      const target=targets.get(grant.targetId);
      if(target?.url!==grant.url){this.removeGrant(id);changed=true;continue;}
      grant.expiresAt=this.now()+600000;
      const title=workspaceTitle(target);
      if(title!==grant.title){grant.title=title;changed=true;}
    }
    const existing=new Set([...this.grants.values()].filter(g=>g.clientId===client.id).map(g=>g.targetId));
    for(const [targetId,target] of targets){
      if(existing.has(targetId)||this.grants.size>=20)continue;
      const id=crypto.randomUUID();
      this.grants.set(id,{id,clientId:client.id,scope:client.scope,targetId,title:workspaceTitle(target),url:target.url,mode:'interact',expiresAt:this.now()+600000,snapshot:null});
      this.selected??=id;changed=true;
    }
    if(!this.selected&&this.grants.size){this.selected=this.grants.keys().next().value;changed=true;}
    if(changed)this.update();
  }
  stopWorkspace(close=false){
    this.workspaceStarting=null;
    if(close){this.workspace?.close();this.workspace=null;this.workspaceScope=null;}
    else this.workspace?.suspend();
    this.clearWorkspaceClient();
  }
  clearWorkspaceClient(){
    const client=this.workspaceClient;this.workspaceClient=null;
    if(!client)return;
    for(const controller of client.actions.values())controller.abort();
    this.clients.delete(client.id);
    for(const [id,grant] of this.grants)if(grant.clientId===client.id)this.removeGrant(id);
    if(!this.selected)this.selected=[...this.grants.values()].find(grant=>grant.scope===this.scope())?.id??null;
  }
  send(client,packet,checkPermission){
    if(client.socket){client.socket.write(frame(packet));return;}
    if(packet.type==='cancel'){client.actions.get(packet.id)?.abort();return;}
    const grant=this.grant(packet.grantId),controller=new AbortController();
    client.actions.set(packet.id,controller);
    const deliver=result=>{
      if(this.workspaceClient===client&&client.scope===this.scope())this.packet(client,{type:'result',id:packet.id,...result});
    };
    this.workspace.perform({...packet,targetId:grant.targetId,url:grant.url},controller.signal,checkPermission).then(
      data=>deliver({ok:true,data}),
      error=>{
        if(error.code==='permission-denied')this.pending.get(packet.id)?.fail(error);
        else deliver({ok:false,error:error.message,notStarted:error.notStarted});
      }
    ).finally(()=>client.actions.delete(packet.id)).catch(()=>this.pending.get(packet.id)?.fail(new Error('Chrome returned an invalid result.')));
  }
  async host(args,input){
    const binary=path.join(this.dir,'TalbyBrowserHost.exe');return new Promise((resolve,reject)=>{
      let child,parts=[],size=0,done=false;const finish=(error,result)=>{if(done)return;done=true;clearTimeout(timer);if(error)reject(error);else resolve(result);};
      const timer=setTimeout(()=>{child?.kill();finish(new Error('Browser bridge setup timed out.'));},10000);timer.unref();
      try{child=spawn(binary,args,{stdio:['pipe','pipe','pipe'],windowsHide:true,shell:false});}catch{finish(new Error('Windows browser bridge is unavailable.'));return;}
      child.stdin.on('error',()=>{});child.stderr.on('data',()=>{});child.stdout.on('data',bytes=>{size+=bytes.length;if(size>8192){child.kill();finish(new Error('Browser bridge returned invalid setup data.'));}else parts.push(bytes);});child.once('error',()=>finish(new Error('Windows browser bridge could not start.')));
      child.once('close',code=>{try{const result=JSON.parse(Buffer.concat(parts).toString('utf8'));if(code!==0)throw new Error();finish(null,result);}catch{finish(new Error('Windows browser bridge setup failed. Reconnect it from Access & extensions.'));}});child.stdin.end(input?JSON.stringify(input):'');
    });
  }
  async verifiedHost(){
    const bytes=await fs.readFile(path.join(this.dir,'TalbyBrowserHost.exe'));
    return crypto.createHash('sha256').update(bytes).digest('hex')===hostManifest.sha256;
  }
  async restoreExtension(){
    if(process.platform!=='win32'||this.enabled||this.settingUp||this.disabling||this.extensionRestore)return;
    const attempt={};this.extensionRestore=attempt;
    try{
      if(!await this.verifiedHost()||this.extensionRestore!==attempt)return;
      const status=await this.host(['--status']);
      if(this.extensionRestore!==attempt||this.enabled||this.settingUp||!status.configured)return;
      if(!status.registered){
        this.fail('The Chrome host is no longer registered to this Talby profile. Set up tab sharing to reconnect.');
        return;
      }
      return await this.setup({register:false});
    }catch(error){
      if(error.code!=='ENOENT'&&this.extensionRestore===attempt&&this.state!=='error'){
        this.fail('Talby could not restore Chrome tab sharing. Set it up again from Access & extensions.');
      }
    }finally{if(this.extensionRestore===attempt)this.extensionRestore=null;}
  }
  async setup({register=true}={}){
    if(process.platform!=='win32')throw new Error('The browser connection currently requires Windows.');if(this.settingUp||this.disabling)throw new Error('Wait for the current Chrome connection change to finish.');this.settingUp=true;
    let settle;this.setupSettled=new Promise(resolve=>{settle=resolve;});
    const setup={};this.setupRun=setup;
    const check=()=>{if(this.setupRun!==setup)throw new Error('Chrome extension setup was cancelled.');};
    try{
      this.closeConnections();this.state='installing';this.message='Preparing the local Chrome connection…';this.update();
      if(resourceManifest.protocol!==1||resourceManifest.extensionId!==config.extensionId||!Array.isArray(resourceManifest.files)||resourceManifest.files.length!==9)throw new Error('Browser resource manifest is invalid. Reinstall Talby.');
      for(const entry of resourceManifest.files){const root=path.resolve(this.resources),file=path.resolve(root,entry.path);if(typeof entry.path!=='string'||!file.startsWith(root+path.sep)||entry.path.split(/[\\/]/).includes('..'))throw new Error('Invalid browser resource path.');const stat=await fs.lstat(file);if(!stat.isFile()||stat.isSymbolicLink())throw new Error('Browser resources must be regular files.');const resource=await fs.readFile(file);if(resource.length!==entry.bytes||crypto.createHash('sha256').update(resource).digest('hex')!==entry.sha256)throw new Error('Browser resource integrity check failed. Reinstall Talby.');}
      const source=path.join(this.resources,'native-host/TalbyBrowserHost.exe'),bytes=await fs.readFile(source);if(crypto.createHash('sha256').update(bytes).digest('hex')!==hostManifest.sha256)throw new Error('Browser bridge integrity check failed. Reinstall Talby.');
      const extensionRoot=path.join(this.resources,'extension');this.extensionManifest=JSON.parse(await fs.readFile(path.join(extensionRoot,'manifest.json'),'utf8'));
      for(const name of ['background.mjs','page.mjs','popup.html','popup.mjs'])await fs.access(path.join(extensionRoot,name));
      const allowed=new Set(['nativeMessaging','activeTab','scripting','storage','alarms']);if(this.extensionManifest.manifest_version!==3||!Array.isArray(this.extensionManifest.permissions)||this.extensionManifest.permissions.length!==allowed.size||this.extensionManifest.permissions.some(p=>!allowed.has(p))||this.extensionManifest.host_permissions?.length||this.extensionManifest.optional_host_permissions?.length||this.extensionManifest.optional_permissions?.length||this.extensionManifest.content_scripts?.length||this.extensionManifest.externally_connectable||this.extensionManifest.web_accessible_resources?.length)throw new Error('Unexpected browser extension permissions.');
      const keyBytes=Buffer.from(this.extensionManifest.key,'base64'),id=[...crypto.createHash('sha256').update(keyBytes).digest().subarray(0,16)].map(b=>String.fromCharCode(97+(b>>4),97+(b&15))).join('');if(id!==config.extensionId)throw new Error('Unexpected browser extension identity.');
      await fs.mkdir(this.dir,{recursive:true});const destination=path.join(this.dir,'TalbyBrowserHost.exe');let exists;try{exists=await fs.readFile(destination);}catch(error){if(error.code!=='ENOENT')throw error;}if(!exists?.equals(bytes))await fs.writeFile(destination,bytes,{mode:0o700});
      this.extensionDir=path.join(this.dir,'extension');await fs.cp(extensionRoot,this.extensionDir,{recursive:true,force:true});
      check();
      this.pipeName='talby-browser-'+crypto.randomUUID().replaceAll('-','');this.token=crypto.randomBytes(32).toString('hex');
      const server=net.createServer(socket=>this.connection(socket));this.server=server;
      await new Promise((resolve,reject)=>{server.once('error',reject);server.once('close',()=>reject(new Error('Chrome extension setup was cancelled.')));server.listen('\\\\.\\pipe\\'+this.pipeName,()=>{server.removeListener('error',reject);server.on('error',()=>{if(this.server===server)this.fail('The local browser connection stopped. Reconnect it.');});resolve();});});
      check();
      this.enabled=true;const result=await this.host([register?'--provision':'--provision-no-register'],{pipe:this.pipeName,token:this.token});check();if(!result.ok||register&&!result.registered)throw new Error('Chrome native host could not be registered for this Windows user.');
      this.state='waiting';this.message='Local bridge ready. Connect the Talby Chrome extension and share a tab.';this.update();return {...this.snapshot(),extensionDir:this.extensionDir};
    }catch(error){if(this.setupRun===setup){this.closeConnections();this.enabled=false;this.state='error';this.message=error.message;this.update();}throw error;}finally{if(this.setupRun===setup)this.setupRun=null;this.settingUp=false;this.setupSettled=null;settle();}
  }
  connection(socket){
    if(!this.enabled||this.clients.size>=8){socket.destroy();return;}const client={id:crypto.randomUUID(),socket,ready:false,authenticated:false,scope:null};this.clients.set(client.id,client);
    const timeout=setTimeout(()=>{if(!client.ready)socket.destroy();},5000);timeout.unref();
    const parser=new BrowserFrames(packet=>{try{this.packet(client,packet);}catch{socket.destroy();}},()=>socket.destroy());socket.on('data',bytes=>parser.push(bytes));socket.on('error',()=>{});socket.once('close',()=>{clearTimeout(timeout);if(this.clients.get(client.id)!==client)return;this.clients.delete(client.id);for(const [id,g]of this.grants)if(g.clientId===client.id)this.removeGrant(id);for(const job of this.pending.values())if(job.clientId===client.id)job.fail(new Error('The browser disconnected. The action was not retried.'));this.state=this.enabled?([...this.clients.values()].some(c=>c.ready)?'connected':'waiting'):'off';if(this.enabled)this.message=this.state==='connected'?'Chrome is connected.':'Chrome disconnected. Reconnect the extension to share a tab.';this.update();});
  }
  packet(client,packet){
    if(client.socket?(!this.enabled||client.socket.destroyed):client!==this.workspaceClient)throw new Error();
    if(!client.authenticated){
      const secret=typeof packet.token==='string'?Buffer.from(packet.token):Buffer.alloc(0),expected=Buffer.from(this.token||'');const scope=this.scope();
      if(packet.type!=='host-hello'||packet.protocol!==1||packet.origin!=='chrome-extension://'+config.extensionId+'/'||secret.length!==expected.length||!expected.length||!crypto.timingSafeEqual(secret,expected)||!scope)throw new Error();
      client.authenticated=true;client.scope=scope;client.socket.write(frame({type:'session',protocol:1,id:client.id}));return;
    }
    if(client.scope!==this.scope())throw new Error();
    if(!client.ready){if(packet.type!=='extension-info'||packet.version!==this.extensionManifest.version)throw new Error();client.ready=true;client.socket.write(frame({type:'ready',id:client.id}));this.state='connected';this.message='Chrome connected. Share a tab from the extension.';this.update();return;}
    if(packet.type==='grant'){
      if(!uuid(packet.id)||!Number.isSafeInteger(packet.tabId)||packet.tabId<0||!validText(packet.title,180)||!['read','interact'].includes(packet.mode)||!Number.isFinite(packet.expiresAt)||packet.expiresAt<=this.now()||packet.expiresAt>this.now()+600000||this.grants.size>=20&&!this.grants.has(packet.id))throw new Error();webURL(packet.url);
      const existing=this.grants.get(packet.id);if(existing&&existing.clientId!==client.id)throw new Error();
      this.removeGrant(packet.id);this.grants.set(packet.id,{id:packet.id,clientId:client.id,scope:client.scope,tabId:packet.tabId,title:packet.title,url:packet.url,mode:packet.mode,expiresAt:packet.expiresAt,snapshot:null});this.selected=packet.id;this.update();return;
    }
    if(packet.type==='revoke'){if(!uuid(packet.id))throw new Error();if(this.grants.get(packet.id)?.clientId===client.id)this.removeGrant(packet.id);this.update();return;}
    if(packet.type==='result'){
      const job=this.pending.get(packet.id);if(!job||job.clientId!==client.id)return;
      if(packet.ok!==true){if(job.action!=='read'){const grant=this.grants.get(job.grantId);if(grant)grant.snapshot=null;}job.fail(Object.assign(new Error(validText(packet.error,300)?packet.error:'The browser action failed.'),{notStarted:packet.notStarted===true}));return;}
      try{job.done(this.result(job,packet.data));}catch(error){job.fail(error);}return;
    }
    if(packet.type==='ping'){client.socket.write(frame({type:'pong'}));return;}
    throw new Error();
  }
  removeGrant(id){const grant=this.grants.get(id);if(!grant)return;this.grants.delete(id);if(this.selected===id)this.selected=null;if(this.approval?.grantId===id)this.approval.reject(new Error('Tab sharing ended before approval.'));for(const job of this.pending.values())if(job.grantId===id)job.fail(new Error('Tab access changed. Share the current page again.'));}
  grant(id=this.selected){const grant=this.grants.get(id),client=grant&&this.clients.get(grant.clientId);if(!grant||grant.expiresAt<=this.now()||grant.scope!==this.scope()||!client?.ready)throw new Error('Open a webpage in Talby Chrome or choose a shared tab in Access & extensions.');return grant;}
  select(id){this.grant(id);this.selected=id;this.update();return this.snapshot();}
  // Tab tools work on Talby Chrome's own tabs only, and only on tabs still at the pinned page.
  workspaceTabs(pins){
    const client=this.workspaceClient;
    if(!client||client.scope!==this.scope()||!this.workspace?.active)throw Object.assign(new Error('Talby can manage tabs only in Talby Chrome. Turn on Chrome access first.'),{notStarted:true});
    return pins.map(pin=>{const grant=this.grant(pin.id);if(grant.clientId!==client.id||grant.url!==pin.url)throw Object.assign(new Error('A tab changed before Talby could use it. Review the tabs again.'),{notStarted:true});return grant.targetId;});
  }
  async closeTabs(pins,signal,checkPermission){const ids=this.workspaceTabs(pins);checkPermission?.();return this.workspace.manageTabs('close',ids,signal);}
  async focusTab(pin,signal,checkPermission){const [id]=this.workspaceTabs([pin]);checkPermission?.();const result=await this.workspace.manageTabs('focus',[id],signal);this.selected=pin.id;this.update();return result;}
  result(job,data){
    const grant=this.grant(job.grantId);if(!data||data.url!==grant.url)throw new Error('The page changed. Share the current tab again.');
    if(job.action==='read'){
      if(!uuid(data.snapshotId)||!validText(data.title,180)||!validText(data.text,20000)||!Array.isArray(data.elements)||data.elements.length>80)throw new Error('The browser returned an invalid page snapshot.');const seen=new Set();
      const elements=data.elements.map(e=>{if(!uuid(e.ref)||seen.has(e.ref)||!validText(e.label,180)||!['link','button','input','textarea'].includes(e.role)||typeof e.editable!=='boolean')throw new Error('The browser returned an invalid page target.');seen.add(e.ref);return {ref:e.ref,label:e.label,role:e.role,editable:e.editable};});
      grant.snapshot={id:data.snapshotId,elements};const form=validForm(data.form),files=validFiles(data.files);return {title:data.title,text:data.text,elements,snapshotId:data.snapshotId,url:displayURL(data.url),...(form?{form}:{}),...(files.length?{files}:{})};
    }
    if(job.action==='fill'){
      if(data.completed!==true||!Array.isArray(data.filled)||data.filled.length!==job.count||data.filled.some(f=>!uuid(f?.ref)||typeof f.ok!=='boolean'))throw new Error('The browser could not confirm the form fill.');
      grant.snapshot=null;return {completed:true,url:displayURL(data.url),filled:data.filled.map(f=>({ref:f.ref,ok:f.ok}))};
    }
    if(data.completed!==true||job.action==='scroll'&&typeof data.moved!=='boolean')throw new Error('The browser could not confirm the action.');grant.snapshot=null;return {completed:true,url:displayURL(data.url),...(job.action==='scroll'?{moved:data.moved}:{})};
  }
  #request(action,id,args={},signal,checkPermission){
    if(!['read','scroll','click','type','fill'].includes(action))return Promise.reject(new Error('Unsupported browser action.'));let grant;try{signal?.throwIfAborted();grant=this.grant(id);if(['click','type','fill'].includes(action)&&(grant.mode!=='interact'||grant.snapshot?.id!==args.snapshotId))throw new Error('Tab interaction permission or page snapshot changed.');}catch(error){return Promise.reject(error);}
    const client=this.clients.get(grant.clientId),requestId=crypto.randomUUID();let dispatched=false;return new Promise((resolve,reject)=>{
      const cleanup=()=>{clearTimeout(timeout);signal?.removeEventListener('abort',abort);this.pending.delete(requestId);};const fail=error=>{if(!this.pending.has(requestId))return;if(action!=='read')grant.snapshot=null;if(dispatched&&action!=='read'&&!error.notStarted){error.mayHaveRun=true;error.message+=' The action may already have run. Check the page before trying again.';}cleanup();reject(error);};const done=data=>{if(!this.pending.has(requestId))return;cleanup();resolve(data);};
      const abort=()=>{if(dispatched){try{this.send(client,{type:'cancel',id:requestId});}catch{}}fail(Object.assign(new Error(dispatched?'Browser request cancelled after dispatch.':'Browser request cancelled before dispatch.'),{cancelled:true,notStarted:!dispatched}));};
      const timeout=setTimeout(()=>fail(new Error('The browser did not respond in time. The action was not retried.')),this.requestTimeout);timeout.unref();
      this.pending.set(requestId,{id:requestId,clientId:client.id,grantId:grant.id,action,count:action==='fill'?args.entries.length:undefined,done,fail});signal?.addEventListener('abort',abort,{once:true});
      try{
        this.emit('dispatch',{action});
        if(!this.pending.has(requestId)||signal?.aborted)return;
        checkPermission?.();
      }catch(error){fail(error);return;}
      try{
        dispatched=true;
        this.send(client,{type:'action',id:requestId,grantId:grant.id,action,...args},checkPermission);
      }catch{fail(new Error('The browser disconnected.'));}
    });
  }
  // Every read the person asks for is also the live proof behind “Connected” (CAT-A314). Talby never reads a page only to test itself.
  async read(id,signal,checkPermission){
    const grantId=id??this.selected,scope=this.scope();
    const note=(ok,reason)=>{this.lastRead={ok,reason,at:this.now(),grantId,scope};this.update();};
    try{const page=await this.#request('read',id,{},signal,checkPermission);note(true);return page;}
    catch(error){
      if(!error?.cancelled&&!error?.notStarted&&error?.name!=='AbortError'&&this.grants.has(grantId))note(false,/did not respond in time/.test(error?.message)?'timeout':'unknown');
      throw error;
    }
  }
  prepareNavigation(){
    const workspace=this.workspace,client=this.workspaceClient;
    if(!workspace?.active||!client?.ready||client.scope!==this.scope()){
      throw Object.assign(new Error('Turn on Chrome access in Access & extensions to open the page in Talby Chrome.'),{code:'resource-permission',notStarted:true});
    }
    if(this.grants.size>=20||workspace.targets.size>=20){
      throw Object.assign(new Error('Close or unshare a tab before opening another page in Talby Chrome.'),{notStarted:true});
    }
    return {workspace,client,epoch:workspace.epoch};
  }
  checkNavigation(prepared){
    const current=this.prepareNavigation();
    if(prepared.workspace!==current.workspace||prepared.client!==current.client||prepared.epoch!==current.epoch){
      throw Object.assign(new Error('Chrome access changed. Review the destination again.'),{code:'resource-permission',notStarted:true});
    }
  }
  async openPage(url,prepared,signal,checkPermission){
    signal?.throwIfAborted();
    this.checkNavigation(prepared);
    const page=await prepared.workspace.openPage(url,signal,checkPermission);
    const grant=[...this.grants.values()].find(item=>item.clientId===prepared.client.id&&item.targetId===page.targetId&&item.url===page.url);
    if(!grant||!this.snapshot().workspace||prepared.workspace.epoch!==prepared.epoch||signal?.aborted){
      throw Object.assign(new Error('Chrome opened a tab, but Talby lost access before it could confirm the page.'),{
        code:'browser-navigation-unverified',mayHaveRun:true,cancelled:signal?.aborted===true
      });
    }
    this.select(grant.id);
    return {id:grant.id,title:grant.title,url:displayURL(grant.url),loadedURL:page.url};
  }
  scroll(id,direction,signal,checkPermission){if(!['up','down'].includes(direction))throw new Error('Choose scroll up or down.');return this.#request('scroll',id,{direction},signal,checkPermission);}
  async interact(id,{action,index,value},signal,checkPermission){
    signal?.throwIfAborted();
    if(!['click','type'].includes(action)||!Number.isInteger(index)||index<1||index>80)throw new Error('Choose an item number from the most recent browser snapshot.');if(action==='type'&&(!validText(value,2000)||!value))throw new Error('Enter text up to 2,000 characters.');
    const grant=this.grant(id);if(grant.mode!=='interact')throw new Error('Enable interactions when sharing this tab in Chrome.');const item=grant.snapshot?.elements[index-1];if(!item||action==='type'&&!item.editable)throw new Error('Read the page again and choose a supported field or button.');if(this.approval)throw new Error('Another browser action is waiting for approval.');
    const snapshotId=grant.snapshot.id;
    await new Promise((resolve,reject)=>{
      const approvalId=crypto.randomUUID();const finish=error=>{if(this.approval?.id!==approvalId)return;clearTimeout(timeout);signal?.removeEventListener('abort',abort);this.approval=null;this.update();error?reject(error):resolve();};
      const abort=()=>finish(new Error('Browser action cancelled before approval.'));const timeout=setTimeout(()=>finish(new Error('Browser approval expired. No action was sent.')),this.approvalTimeout);timeout.unref();
      this.approval={id:approvalId,scope:this.scope(),grantId:grant.id,url:grant.url,action,label:item.label,value:action==='type'?value:undefined,expiresAt:this.now()+this.approvalTimeout,resolve:()=>finish(),reject:finish};signal?.addEventListener('abort',abort,{once:true});this.update();
    });
    signal?.throwIfAborted();this.grant(grant.id);if(grant.snapshot?.id!==snapshotId)throw new Error('The page snapshot changed before the action. Read it again.');return this.#request(action,grant.id,{snapshotId,ref:item.ref,...(action==='type'?{value}:{})},signal,checkPermission);
  }
  // Fill several text fields in one approved step (Talby Chrome only). `entries` are item numbers
  // from the latest read; the approval names every field and value, and each value is read back.
  async fill(id,entries,signal,checkPermission){
    signal?.throwIfAborted();
    const grant=this.grant(id);if(grant.mode!=='interact')throw Object.assign(new Error('Enable interactions when sharing this tab in Chrome.'),{notStarted:true});
    if(this.clients.get(grant.clientId)?.socket)throw Object.assign(new Error('Filling a whole form works in Talby Chrome. Open the page there, or fill one field at a time here.'),{notStarted:true});
    if(!Array.isArray(entries)||!entries.length||entries.length>30)throw Object.assign(new Error('Choose between 1 and 30 fields to fill.'),{notStarted:true});
    const items=entries.map(({index,value})=>{const item=grant.snapshot?.elements[index-1];if(!Number.isInteger(index)||!item?.editable||!validText(value,2000)||!value)throw Object.assign(new Error('Read the page again and choose supported fields.'),{notStarted:true});return {item,value};});
    if(new Set(items.map(i=>i.item.ref)).size!==items.length)throw Object.assign(new Error('Each field can be filled once.'),{notStarted:true});
    if(this.approval)throw Object.assign(new Error('Another browser action is waiting for approval.'),{notStarted:true});
    const snapshotId=grant.snapshot.id;
    await new Promise((resolve,reject)=>{
      const approvalId=crypto.randomUUID();const finish=error=>{if(this.approval?.id!==approvalId)return;clearTimeout(timeout);signal?.removeEventListener('abort',abort);this.approval=null;this.update();error?reject(Object.assign(error,{notStarted:true})):resolve();};
      const abort=()=>finish(new Error('Form fill cancelled before approval.'));const timeout=setTimeout(()=>finish(new Error('Browser approval expired. Nothing was typed.')),this.approvalTimeout);timeout.unref();
      this.approval={id:approvalId,scope:this.scope(),grantId:grant.id,url:grant.url,action:'fill',label:'Fill '+items.length+(items.length===1?' field':' fields'),value:items.map(i=>i.item.label+': '+i.value).join('\n').slice(0,2000),expiresAt:this.now()+this.approvalTimeout,resolve:()=>finish(),reject:finish};signal?.addEventListener('abort',abort,{once:true});this.update();
    });
    signal?.throwIfAborted();this.grant(grant.id);if(grant.snapshot?.id!==snapshotId)throw Object.assign(new Error('The page changed before the fill. Read it again.'),{notStarted:true});
    const result=await this.#request('fill',grant.id,{snapshotId,entries:items.map(i=>({ref:i.item.ref,value:i.value}))},signal,checkPermission);
    const ok=new Map(result.filled.map(f=>[f.ref,f.ok]));
    return {...result,fields:items.map(i=>({label:i.item.label,value:i.value,ok:ok.get(i.item.ref)===true}))};
  }
  approve(id,allowed){const approval=this.approval;if(!approval||approval.id!==id||approval.scope!==this.scope()||approval.expiresAt<=this.now()||typeof allowed!=='boolean')throw new Error('That browser approval is no longer active.');allowed?approval.resolve():approval.reject(new Error('Browser action was not approved.'));}
  closeConnections(){this.closeClients();this.server?.close();this.server=null;}
  resetContext(){this.revoke(true);this.update();}
  closeClients(){
    for(const client of this.clients.values()){
      if(!client.socket)continue;
      this.clients.delete(client.id);client.socket.destroy();
      for(const [id,grant] of this.grants)if(grant.clientId===client.id)this.removeGrant(id);
    }
  }
  fail(message){this.closeConnections();this.enabled=false;this.state='error';this.message=message;this.update();}
  revoke(close=false){
    this.extensionRestore=null;this.setupRun=null;this.stopWorkspace(close);this.closeConnections();this.enabled=false;
    this.state='off';this.message='Chrome access is off.';
  }
  async disable(){
    if(this.disabling)return this.snapshot();
    const unregister=this.enabled||this.extensionRestore||this.settingUp;
    const settled=this.setupSettled;
    this.disabling=true;
    try{
      this.revoke();this.update();
      await settled;
      if(unregister&&await this.verifiedHost().catch(()=>false))await this.host(['--unregister']).catch(()=>{});
      return this.snapshot();
    }finally{this.disabling=false;}
  }
  dispose(){clearInterval(this.expiry);this.revoke(true);}
}
module.exports={BrowserBridge,displayURL};
