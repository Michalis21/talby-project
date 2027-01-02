'use strict';
const {EventEmitter}=require('node:events'),fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto'),{spawn}=require('node:child_process');
const manifest=require('../desktop-host-manifest.json');
const {HelperServer}=require('./helper-server.cjs');
const canManage=mode=>mode==='manage'||mode==='control';
const text=(v,max)=>typeof v==='string'&&v.length>0&&v.length<=max&&!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v);
function bounds(value){if(!value||!['x','y','width','height'].every(k=>Number.isSafeInteger(value[k]))||Math.abs(value.x)>1000000||Math.abs(value.y)>1000000||value.width<0||value.height<0||value.width>100000||value.height>100000)throw new Error('Windows returned invalid window geometry.');return {x:value.x,y:value.y,width:value.width,height:value.height};}
const {windowReason}=require('./target-lifecycle.cjs');
// The app's own answer about a selection: its text, whether it can be edited, and the characters beside it.
function picked(data){
  const near=v=>typeof v==='string'?v.slice(0,2):'';
  return {selected:typeof data.selected==='string'?data.selected.slice(0,4000):null,editable:typeof data.editable==='boolean'?data.editable:null,before:near(data.before),after:near(data.after)};
}
function cleanWindow(value){
  if(!value||!text(value.handle,16)||!/^[A-Fa-f0-9]+$/.test(value.handle)||!Number.isSafeInteger(value.pid)||value.pid<1||!text(value.started,20)||!/^\d{15,20}$/.test(value.started)||!text(value.className,256)||!text(value.title,180)||!text(value.app,180)||!['minimized','maximized','resizable'].every(k=>typeof value[k]==='boolean'))throw new Error('Windows returned invalid window information.');
  return {...Object.fromEntries(['handle','pid','started','className','title','app','minimized','maximized','resizable'].map(k=>[k,value[k]])),bounds:bounds(value.bounds)};
}
class DesktopBridge extends EventEmitter {
  #grants=new Map();#candidates=new Map();#children=new Map();#busy=false;#generation=0;#scope=null;#nextIndex=1;#rememberedIndex=null;#focusRequest=null;
  constructor({resources,scope,now=Date.now,timeout=5000,spawnProcess=spawn,serve=manifest.serve===true}){super();Object.assign(this,{resources,scope,now,timeout,spawnProcess,serve});this.enabled=false;this.state='off';this.message='Window access is off.';this.expiry=setInterval(()=>{for(const grant of [...this.#grants.values()])if(grant.expiresAt<=this.now())this.#remove(grant);if(this.#focusRequest&&this.#focusRequest.expiresAt<=this.now()){const request=this.#focusRequest;this.#focusRequest=null;this.update();this.emit('focus-expired',{scope:this.#scope,id:request.id});}},1000);this.expiry.unref();this.monitor=setInterval(()=>{if(!this.enabled||!this.#grants.size||this.#busy||this.#children.size)return;const generation=this.#generation;this.#refresh().catch(()=>{if(generation===this.#generation&&this.enabled){this.state='error';this.message='Window status could not be refreshed. Check the connection or reconnect window access.';this.update();}});},5000);this.monitor.unref();}
  snapshot(){const valid=this.enabled&&this.#scope===this.scope(),request=this.#focusRequest,focusRequest=valid&&request&&request.expiresAt>this.now()&&this.#grants.has(request.grantId)?{id:request.id,index:request.index,expiresAt:request.expiresAt}:null;return {enabled:valid,state:valid?this.state:'off',message:valid?this.message:'Window access is off.',busy:this.#busy,focusRequest,windows:valid?[...this.#grants.values()].filter(g=>g.expiresAt>this.now()).map(g=>({id:g.id,index:g.index,title:g.window.title,app:g.window.app,bounds:{...g.window.bounds},mode:g.mode,expiresAt:g.expiresAt})):[]};}
  update(){this.emit('update',this.snapshot());}
  #assertEnabled(){if(!this.enabled||!this.scope()||this.#scope!==this.scope())throw new Error('Enable Window access in Access & extensions, then choose a window.');}
  #grant(index,manage=false,control=false){this.#assertEnabled();const grant=[...this.#grants.values()].find(g=>g.index===index&&g.expiresAt>this.now());if(!grant)throw new Error('Choose that window again in Access & extensions.');if(control&&grant.mode!=='control')throw new Error('This window doesn’t allow reading or using its controls. Choose “Read and use controls” for it in Access & extensions.');if(manage&&!canManage(grant.mode))throw new Error('This window allows geometry checks only. Allow focus & positioning before changing it.');return grant;}
  async #exclusive(work){if(this.#busy)throw new Error('A window operation is running. Wait for it or cancel it first.');this.#busy=true;this.update();try{return await work();}finally{this.#busy=false;this.update();}}
  // A kept-running helper (--serve) answers in milliseconds instead of paying .NET and UI Automation
  // start-up on every window action. Busy (a parallel release) or never started: answer one-shot.
  // Same errors, same "may already have run" truth, same cancel-by-grant as the one-shot path.
  async #call(packet,options={}){
    const {signal,mutating=false,grantId=null}=options;signal?.throwIfAborted();
    const server=this.serve?HelperServer.shared(path.join(this.resources,'native-host/TalbyDesktopHost.exe'),this.spawnProcess):null;
    const control=new AbortController(),job={abort:()=>control.abort(),grantId},forward=()=>control.abort();let sent=false;
    const pending=server?.request(packet,{timeout:this.timeout,signal:control.signal,started:()=>{sent=true;}});
    if(pending){
      const key=Symbol('served');this.#children.set(key,job);signal?.addEventListener('abort',forward,{once:true});
      let result;
      try{result=await pending;}
      catch(error){
        if(error.notStarted&&!error.cancelled){this.serve=false;return this.#oneShot(packet,options);}
        const failure=error.cancelled?Object.assign(new Error('Window operation cancelled.'),{cancelled:true,notStarted:!sent}):/in time/.test(error.message)?new Error('Windows did not respond in time. The action was not retried.'):new Error('Windows returned an invalid window result.');
        throw this.#uncertain(failure,mutating,sent);
      }
      finally{this.#children.delete(key);signal?.removeEventListener('abort',forward);}
      return this.#settle(result,mutating);
    }
    return this.#oneShot(packet,options);
  }
  #uncertain(error,mutating,sent){if(mutating&&sent&&!error.notStarted){error.mayHaveRun=true;if(!/may already/.test(error.message))error.message+=' The window action may already have run. Check the window before trying again.';}return error;}
  #settle(result,mutating){
    if(result?.ok===true)return result.data;const e=result?.error;
    if(!e||!text(e.message,300))throw this.#uncertain(new Error('Windows returned an invalid window result.'),mutating,true);
    throw this.#uncertain(Object.assign(new Error(e.message),{notStarted:e.mayHaveRun!==true,...(text(e.code,40)&&/^[a-z_]+$/.test(e.code)?{code:e.code}:{}),...(e.mayHaveRun?{mayHaveRun:true}:{})}),mutating,true);
  }
  #oneShot(packet,{signal,mutating=false,grantId=null,timeout=this.timeout}={}){
    signal?.throwIfAborted();const binary=path.join(this.resources,'native-host/TalbyDesktopHost.exe');return new Promise((resolve,reject)=>{
      let child,done=false,sent=false,parts=[],size=0;
      const finish=(error,value)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);if(child)this.#children.delete(child);if(error){child?.kill();if(mutating&&sent&&!error.notStarted){error.mayHaveRun=true;if(!/may already/.test(error.message))error.message+=' The window action may already have run. Check the window before trying again.';}reject(error);}else resolve(value);};
      const abort=()=>finish(Object.assign(new Error('Window operation cancelled.'),{cancelled:true,notStarted:!sent}));
      const timer=setTimeout(()=>finish(new Error('Windows did not respond in time. The action was not retried.')),timeout);timer.unref();
      try{child=this.spawnProcess(binary,[],{stdio:['pipe','pipe','pipe'],windowsHide:true,shell:false});}catch{finish(Object.assign(new Error('The Windows window helper is unavailable.'),{notStarted:true}));return;}
      this.#children.set(child,{abort,grantId});child.stdin.on('error',()=>{});child.stderr.on('data',()=>{});child.stdout.on('data',chunk=>{size+=chunk.length;if(size>65536)finish(new Error('Windows returned too much window information.'));else parts.push(chunk);});child.once('error',()=>finish(Object.assign(new Error('The Windows window helper could not start.'),{notStarted:true})));
      child.once('close',code=>{if(done)return;try{const result=JSON.parse(Buffer.concat(parts).toString('utf8'));if(!result.ok){const e=result.error;if(!e||!text(e.message,300))throw new Error();finish(Object.assign(new Error(e.message),{notStarted:e.mayHaveRun!==true,...(text(e.code,40)&&/^[a-z_]+$/.test(e.code)?{code:e.code}:{}),...(e.mayHaveRun?{mayHaveRun:true}:{})}));}else if(code!==0)throw new Error();else finish(null,result.data);}catch{finish(new Error('Windows returned an invalid window result.'));}});
      signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted){abort();return;}try{sent=true;child.stdin.end(JSON.stringify(packet));}catch{finish(new Error('The Windows window request could not be delivered.'));}
    });
  }
  async enable(){return this.#exclusive(async()=>{
    if(this.enabled){this.#assertEnabled();return this.snapshot();}if(process.platform!=='win32'||process.arch!=='x64')throw new Error('Window management currently requires 64-bit Windows.');const scope=this.scope(),generation=this.#generation;if(!scope)throw new Error('Wait for a verified profile before enabling window access.');
    if(manifest.protocol!==1||manifest.platform!=='windows-x64'||manifest.files?.length!==3)throw new Error('The Windows helper manifest is invalid. Reinstall Talby.');
    for(const entry of manifest.files){const root=path.resolve(this.resources),file=path.resolve(root,entry.path);if(!file.startsWith(root+path.sep)||entry.path.includes('..'))throw new Error('Invalid Windows helper path.');const stat=await fs.lstat(file),bytes=await fs.readFile(file);if(!stat.isFile()||stat.isSymbolicLink()||bytes.length!==entry.bytes||crypto.createHash('sha256').update(bytes).digest('hex')!==entry.sha256)throw new Error('Windows helper integrity check failed. Reinstall Talby.');}
    const result=await this.#call({action:'version'});if(result?.protocol!==1||result?.platform!=='windows-x64')throw new Error('The Windows helper is incompatible.');if(this.#generation!==generation||scope!==this.scope())throw new Error('Window access was cancelled while it was being enabled.');this.#scope=scope;this.enabled=true;this.state='ready';this.message='Choose the windows Talby may observe or position.';this.update();return this.snapshot();
  });}
  async candidates(){this.#assertEnabled();return this.#exclusive(async()=>{
    const generation=this.#generation,result=await this.#call({action:'windows'});this.#assertEnabled();if(generation!==this.#generation||!Array.isArray(result?.windows)||result.windows.length>80)throw new Error('Window selection changed. Open it again.');this.#candidates.clear();const list=[];
    for(const item of result.windows){const window=cleanWindow(item);if(window.pid===process.pid)continue;const id=crypto.randomUUID();this.#candidates.set(id,{window,expiresAt:this.now()+30000});list.push({id,title:window.title,app:window.app,minimized:window.minimized,resizable:window.resizable});}return {windows:list,expiresAt:this.now()+30000,limit:80};
  });}
  async allow(id,mode){this.#assertEnabled();if(!['observe','manage','control'].includes(mode))throw new Error('Choose geometry only, focus & positioning, or read and use controls.');return this.#exclusive(async()=>{
    if(this.#grants.size>=12||this.#nextIndex>99)throw new Error('You can connect up to 12 windows. Disconnect window access to start a new session.');const candidate=this.#candidates.get(id);if(!candidate||candidate.expiresAt<=this.now())throw new Error('This window selection expired. Refresh the list and choose it again.');if([...this.#grants.values()].some(g=>g.window.handle===candidate.window.handle))throw new Error('This window is already connected. Remove it before changing its access.');
    const generation=this.#generation,nonce=crypto.randomBytes(32).toString('hex'),packet={action:'bind',target:candidate.window,nonce};
    try{const result=await this.#call(packet);this.#assertEnabled();if(generation!==this.#generation||result?.bound!==true)throw new Error('Window access changed before it was connected.');const grant={id:crypto.randomUUID(),index:this.#nextIndex++,nonce,window:cleanWindow(result.window),mode,expiresAt:this.now()+590000};this.#grants.set(grant.id,grant);this.#candidates.delete(id);this.update();return this.snapshot();}catch(error){this.#call({...packet,action:'release'}).catch(()=>{});throw error;}
  });}
  #remove(grant){this.#grants.delete(grant.id);if(this.#focusRequest?.grantId===grant.id){const request=this.#focusRequest;this.#focusRequest=null;this.emit('focus-expired',{scope:this.#scope,id:request.id,reason:'access-ended'});}if(this.#rememberedIndex===grant.index)this.#rememberedIndex=null;for(const job of this.#children.values())if(job.grantId===grant.id)job.abort();this.#call({action:'release',target:grant.window,nonce:grant.nonce}).catch(()=>{});this.update();}
  revoke(id){this.#assertEnabled();const grant=this.#grants.get(id);if(!grant)throw new Error('That window is no longer connected.');this.#remove(grant);return this.snapshot();}
  resetContext(){this.#generation++;this.enabled=false;this.state='off';this.message='Window access is off.';this.#scope=null;this.#rememberedIndex=null;this.#focusRequest=null;for(const job of [...this.#children.values()])job.abort();const grants=[...this.#grants.values()];this.#grants.clear();this.#candidates.clear();this.#nextIndex=1;this.update();return Promise.allSettled(grants.map(g=>this.#call({action:'release',target:g.window,nonce:g.nonce})));}
  disable(){return this.resetContext().then(()=>this.snapshot());}
  async #refresh(){
    this.#assertEnabled();const generation=this.#generation,grants=[...this.#grants.values()];if(!grants.length)return this.snapshot();const result=await this.#call({action:'check',windows:grants.map(g=>({id:g.id,target:g.window,nonce:g.nonce}))});if(generation!==this.#generation||!this.enabled||this.#scope!==this.scope())return this.snapshot();if(!Array.isArray(result?.windows)||result.windows.length!==grants.length||new Set(result.windows.map(w=>w.id)).size!==grants.length)throw new Error('Windows returned an invalid connection status.');
    for(const item of result.windows){const expected=grants.find(g=>g.id===item.id),grant=this.#grants.get(item.id);if(!expected||typeof item.available!=='boolean')throw new Error('Windows returned an invalid connection status.');if(!grant)continue;if(!item.available){this.#remove(grant);continue;}const window=cleanWindow(item.window);if(!['handle','pid','started','className'].every(k=>window[k]===grant.window[k])){this.#remove(grant);continue;}grant.window=window;}
    this.state='ready';this.message='Only your connected windows are available. Closed windows and ended permissions are removed automatically.';this.update();return this.snapshot();
  }
  refresh(){return this.#exclusive(()=>this.#refresh());}
  #matching(window){return [...this.#grants.values()].find(g=>g.expiresAt>this.now()&&['handle','pid','started','className'].every(k=>g.window[k]===window[k]));}
  // "Click Save" in the app in front (no connected window needed, like Windows Voice Access).
  // Returns {clicked, kind, window} or {choices:[{name,kind}], total} when several controls match.
  async clickFront(name,{pick,want,part,talbyPid,signal}={}){
    if(typeof name!=='string'||!name.trim()||name.length>80)throw Object.assign(new Error('Say the name of the button to click.'),{notStarted:true});
    if(pick!==undefined&&!(Number.isInteger(pick)&&pick>=1&&pick<=9))throw Object.assign(new Error('Choose 1 to 9.'),{notStarted:true});
    const data=await this.#call({action:'click-front',name:name.trim(),...(pick?{pick}:{}),...(want==='on'||want==='off'?{want}:{}),...(part==='field'||part==='dropdown'?{part}:{}),...(talbyPid?{talbyPid}:{})},{signal,mutating:true});
    const window=cleanWindow(data?.window);
    if(Array.isArray(data?.choices)){const choices=data.choices.slice(0,9).filter(c=>text(c?.name,120)).map(c=>({name:c.name,kind:text(c.kind,40)?c.kind:'Control'}));return {window,choices,total:Number.isSafeInteger(data.total)?data.total:choices.length};}
    if(!text(data?.clicked,120))throw new Error('Windows did not confirm the click.');
    return {window,clicked:data.clicked,kind:text(data.kind,40)?data.kind:'Control',verified:data.verified===true,...(data.unchanged===true?{unchanged:true}:{}),...(typeof data.state==='string'?{state:data.state.slice(0,20)}:{})};
  }
  // The window in front, as the window helper describes it (frame bounds in physical pixels).
  async foregroundWindow({signal}={}){const data=await this.#call({action:'foreground'},{signal});return cleanWindow(data?.window);}
  // A click at a screen point found by reading the window (click-by-sight.cjs). The helper re-checks the window.
  async clickPoint({x,y,handle,how},{talbyPid,signal}={}){
    if(![x,y].every(Number.isSafeInteger)||typeof handle!=='string'||!/^[0-9A-F]{1,16}$/i.test(handle))throw Object.assign(new Error('Invalid point to click.'),{notStarted:true});
    const data=await this.#call({action:'click-point',x,y,handle,...(how==='right'||how==='double'?{how}:{}),...(talbyPid?{talbyPid}:{})},{signal,mutating:true});
    if(data?.clicked!==true)throw new Error('Windows did not confirm the click.');
    return {window:cleanWindow(data?.window)};
  }
  // Drags what is at one point onto another in the same window (CAT-A538).
  async dragPoint({x,y,toX,toY,handle},{talbyPid,signal}={}){
    if(![x,y,toX,toY].every(Number.isSafeInteger)||typeof handle!=='string'||!/^[0-9A-F]{1,16}$/i.test(handle))throw Object.assign(new Error('Invalid drag.'),{notStarted:true});
    const data=await this.#call({action:'click-point',x,y,toX,toY,handle,how:'drag',...(talbyPid?{talbyPid}:{})},{signal,mutating:true});
    if(data?.clicked!==true)throw new Error('Windows did not confirm the drag.');
    return {window:cleanWindow(data?.window)};
  }
  // Selects the text between two points: a click, then a Shift-click. `selected` is the app's own answer, or null when it gives none.
  async selectBetween({x,y,toX,toY,handle,trim},{talbyPid,signal}={}){
    if(![x,y,toX,toY].every(Number.isSafeInteger)||typeof handle!=='string'||!/^[0-9A-F]{1,16}$/i.test(handle))throw Object.assign(new Error('Invalid text to select.'),{notStarted:true});
    const data=await this.#call({action:'click-point',x,y,toX,toY,handle,how:'select',...(trim?{trim:true}:{}),...(talbyPid?{talbyPid}:{})},{signal,mutating:true});
    if(data?.clicked!==true)throw new Error('Windows did not confirm the selection.');
    return {window:cleanWindow(data?.window),...picked(data)};
  }
  // The same through the app's own text, without a picture or the mouse. state: selected, several (count), absent or unsupported.
  async selectText({query,until,nth,handle,whole},{talbyPid,signal}={}){
    if(![query,until??'x'].every(v=>typeof v==='string'&&v.trim()&&v.length<=80)||typeof handle!=='string'||!/^[0-9A-F]{1,16}$/i.test(handle)||nth!==undefined&&!(Number.isInteger(nth)&&nth>=0&&nth<60))throw Object.assign(new Error('Invalid text to select.'),{notStarted:true});
    const data=await this.#call({action:'select-text',query:query.trim(),handle,...(until?{until:until.trim(),...(whole?{whole:true}:{})}:{}),...(nth!==undefined?{nth}:{}),...(talbyPid?{talbyPid}:{})},{signal,mutating:true});
    const state=['selected','several','absent'].includes(data?.state)?data.state:'unsupported';
    return {window:cleanWindow(data?.window),state,count:Number.isSafeInteger(data?.count)?data.count:0,...(state==='selected'?picked(data):{})};
  }
  // Words further along in the page, looked up in the app's own text and scrolled into view. state: found, moved (in view, place unknown),
  // absent (whole: the app shares all its text, so it really isn't there; a web page may still load more; not in the text the app shares) or unsupported (the app shares none).
  async seekText({query,way},{talbyPid,signal}={}){
    if(typeof query!=='string'||!query.trim()||query.length>80)throw Object.assign(new Error('Say the words to look for.'),{notStarted:true});
    const data=await this.#call({action:'seek-text',query:query.trim(),...(way==='up'?{up:true}:{}),...(talbyPid?{talbyPid}:{})},{signal,mutating:true}),state=['found','moved','absent'].includes(data?.state)?data.state:'unsupported';
    return {window:cleanWindow(data?.window),state,...(state==='found'?{moved:data.moved===true,name:text(data.name,120)?data.name:query,bounds:bounds(data.bounds)}:{}),...(state==='absent'?{whole:data.whole===true}:{})};
  }
  // What stands at that spot, by name and kind only; presses nothing. Same checks as the click itself.
  async lookPoint({x,y,handle},{talbyPid,signal}={}){
    if(![x,y].every(Number.isSafeInteger)||typeof handle!=='string'||!/^[0-9A-F]{1,16}$/i.test(handle))throw Object.assign(new Error('Invalid point.'),{notStarted:true});
    const data=await this.#call({action:'click-point',x,y,handle,look:true,...(talbyPid?{talbyPid}:{})},{signal});
    return {name:typeof data?.name==='string'?data.name.slice(0,80):'',kind:text(data?.kind,40)?data.kind:''};
  }
  // The app's own text at that spot (CAT-A608): the paragraph, where in it the mouse is (-1: not known) and the box of the word there. null when it shares none.
  async textAt({x,y,handle},{talbyPid,signal}={}){
    if(![x,y].every(Number.isSafeInteger)||typeof handle!=='string'||!/^[0-9A-F]{1,16}$/i.test(handle))throw Object.assign(new Error('Invalid point.'),{notStarted:true});
    const data=await this.#call({action:'click-point',x,y,handle,look:true,text:true,...(talbyPid?{talbyPid}:{})},{signal});
    if(typeof data?.text!=='string'||!data.text.trim()||data.text.length>4000)return null;
    return {text:data.text,at:Number.isSafeInteger(data.at)&&data.at>=0&&data.at<=data.text.length?data.at:-1,box:data.box?bounds(data.box):null};
  }
  // "Show numbers": clickable controls of the app in front with their screen rectangles (physical pixels).
  // Why the window a target lives in no longer matches the one in front: null, or {reason,detail} (CAT-A312).
  async foregroundReason(target,{signal}={}){
    const data=await this.#call({action:'foreground'},{signal});
    return windowReason(target,cleanWindow(data?.window));
  }
  async foregroundMatches(target,{signal}={}){return !await this.foregroundReason(target,{signal});}
  async locateGuide(target,item,{signal,current=()=>true,lost=()=>{}}={}){
    if(!item.ref){lost({reason:'lost'});return null;}
    const gone=await this.foregroundReason(target,{signal});
    if(gone){lost(gone);return null;}
    if(!current())return null;
    const front=await this.listFront({talbyPid:process.pid,signal});
    const changed=windowReason(target,front.window);
    if(changed){lost(changed);return null;}
    const matches=front.items.filter(candidate=>candidate.ref===item.ref);
    if(matches.length!==1||matches[0].name!==item.name||matches[0].kind!==item.kind){lost({reason:'lost'});return null;}
    return matches[0].bounds;
  }
  async listFront({talbyPid,popups,signal}={}){
    const data=await this.#call({action:'list-front',...(talbyPid?{talbyPid}:{}),...(popups?{popups:true}:{})},{signal});const window=cleanWindow(data?.window);
    const items=(Array.isArray(data?.items)?data.items:[]).slice(0,99).filter(i=>text(i?.ref,200)&&/^-?\d{1,10}(?:\.-?\d{1,10}){0,15}$/.test(i.ref)).map(i=>{try{return {ref:i.ref,name:typeof i.name==='string'?i.name.slice(0,80):'',kind:text(i.kind,40)?i.kind:'Control',bounds:bounds(i.bounds),...(i.popup===true?{popup:true}:{}),...(/^(?:on|off|selected|focused)$/.test(i.state)?{state:i.state}:{})};}catch{return null;}}).filter(Boolean);
    // The window's own Minimize, Maximize and Close come last: the low numbers are the ones easiest to say, and they belong to the contents.
    const frame=i=>/^(?:system|minimi[sz]e|maximi[sz]e|restore(?: down)?|close)$/i.test(i.name)&&/^(?:Button|MenuItem)$/.test(i.kind)&&i.bounds.y<window.bounds.y+60;
    require('./window-labels.cjs').registerLabels(window,()=>this.contextFront(window.handle,{signal}),
      async(ref,needle)=>{
        const data=await this.#call({action:'document-check',handle:window.handle,ref,needle},{signal});
        return {window:cleanWindow(data?.window),ready:data.ready===true,match:data.match,empty:data.empty===true};
      });
    return {window,items:[...items.filter(i=>!frame(i)),...items.filter(frame)]};
  }
  // "Watch me" (CAT-A518): the controls the person presses until they pause. Its own helper process, as it waits for them.
  async watchClicks({talbyPid,signal}={}){
    const data=await this.#oneShot({action:'watch-clicks',...(talbyPid?{talbyPid}:{})},{signal,timeout:50000});
    return (Array.isArray(data?.steps)?data.steps:[]).slice(0,13).map(s=>({name:typeof s?.name==='string'?s.name.slice(0,80):'',kind:text(s?.kind,40)?s.kind:'Control',app:text(s?.app,60)?s.app:'',right:s?.right===true,at:Number(s?.at)||0}));
  }
  // "What's this?": the UI element under the mouse pointer (x/y only for tests). Read-only; passwords are refused by the helper.
  async pointElement({x,y}={},{signal,open=false}={}){
    // `open`: a box just listed by listFront is read without the screen-controls switch, as its click is (CAT-A591).
    if(!open)this.#assertEnabled();
    const at=Number.isInteger(x)&&Number.isInteger(y)&&Math.abs(x)<100000&&Math.abs(y)<100000?{x,y}:{};
    const data=await this.#call({action:'point',...at},{signal});
    const e=data?.element||{},str=(v,n)=>typeof v==='string'?v.replace(/\s+/g,' ').trim().slice(0,n):'';
    return {window:cleanWindow(data?.window),element:{name:str(e.name,600),kind:str(e.kind,40),value:str(e.value,1200),help:str(e.help,300),parent:str(e.parent,200)}};
  }
  // Dictation context: short visible texts of the window Talby is about to type into.
  async contextFront(handle,{signal}={}){
    if(!text(handle,16)||!/^[A-Fa-f0-9]+$/.test(handle))throw Object.assign(new Error('Invalid window.'),{notStarted:true});
    const data=await this.#call({action:'context-front',handle},{signal});
    return {window:cleanWindow(data?.window),texts:(Array.isArray(data?.texts)?data.texts:[]).slice(0,400).filter(t=>typeof t==='string'&&t.trim()&&t.length<=400)};
  }
  async clickRef(ref,handle,{signal}={}){
    if(!text(ref,200)||!/^-?\d{1,10}(?:\.-?\d{1,10}){0,15}$/.test(ref)||!text(handle,16)||!/^[A-Fa-f0-9]+$/.test(handle))throw Object.assign(new Error('Say “show numbers” again.'),{notStarted:true});
    const data=await this.#call({action:'click-front',ref,handle},{signal,mutating:true});
    if(!text(data?.clicked,120))throw new Error('Windows did not confirm the click.');
    return {window:cleanWindow(data?.window),clicked:data.clicked,kind:text(data.kind,40)?data.kind:'Control',verified:data.verified===true,...(typeof data.state==='string'?{state:data.state.slice(0,20)}:{})};
  }
  async rememberForeground(signal){if(!this.enabled)return;const generation=this.#generation;try{const data=await this.#call({action:'foreground'},{signal}),window=cleanWindow(data?.window);if(generation===this.#generation&&this.enabled&&this.#scope===this.scope()&&window.pid!==process.pid)this.#rememberedIndex=this.#matching(window)?.index??null;}catch{if(generation===this.#generation)this.#rememberedIndex=null;}}
  async currentIndex(signal){this.#assertEnabled();const data=await this.#call({action:'foreground'},{signal}),window=cleanWindow(data?.window);this.#assertEnabled();const index=window.pid===process.pid?this.#rememberedIndex:this.#matching(window)?.index;if(!index)throw new Error('The current window is not connected. Choose it in Access & extensions, or use a connected window number.');this.#grant(index);return index;}
  async #operate(index,action,args,signal){
    signal?.throwIfAborted();if(index==='current')index=await this.currentIndex(signal);const grant=this.#grant(index,action!=='inspect'),generation=this.#generation;const result=await this.#call({action,target:grant.window,nonce:grant.nonce,...args},{signal,mutating:action!=='inspect',grantId:grant.id});
    try{
      if(generation!==this.#generation||!this.#grants.has(grant.id)||grant.expiresAt<=this.now())throw new Error('Window access ended while the operation was running.');const window=cleanWindow(result?.window);if(window.handle!==grant.window.handle||window.pid!==grant.window.pid||window.started!==grant.window.started||window.className!==grant.window.className)throw new Error('The window identity changed while verifying the result.');
      if(action==='focus'&&result.focused!==true||action==='position'&&(result.verified!==true||!text(result.display,32)))throw new Error('Windows did not verify the requested window action.');const output={index:grant.index,title:window.title,app:window.app,bounds:{...window.bounds},minimized:window.minimized,maximized:window.maximized,verified:true,...(action==='focus'?{focused:true}:{}),...(action==='position'?{position:args.position,display:result.display,expected:bounds(result.expected)}:{})};grant.window=window;this.update();return output;
    }catch(error){if(action!=='inspect')throw Object.assign(new Error(error.message+' The window action may already have run. Check the window before trying again.'),{mayHaveRun:true,cancelled:signal?.aborted===true});throw error;}
  }
  inspect(index,signal){return this.#exclusive(()=>this.#operate(index,'inspect',{},signal));}
  focus(index,signal){return this.#exclusive(async()=>{if(index==='current')index=await this.currentIndex(signal);const grant=this.#grant(index,true);try{return await this.#operate(index,'focus',{},signal);}catch(error){if(error.code==='focus_denied'&&!signal?.aborted){this.#grant(index,true);this.#focusRequest={id:crypto.randomUUID(),grantId:grant.id,index,expiresAt:this.now()+60000};this.update();error.needsInput=true;error.message='Windows needs a click in Talby to bring window '+index+' forward. Use Bring window forward. The window may have been restored; focus has not been verified.';}throw error;}});}
  cancelFocusRequest(){if(!this.#focusRequest)return;this.#focusRequest=null;this.update();}
  consumeFocusRequest(id){this.#assertEnabled();if(this.#busy)throw new Error('Wait for the current window operation to finish, then try again.');const request=this.#focusRequest;if(!request||request.id!==id||request.expiresAt<=this.now())throw new Error('That window action expired. Ask Talby to focus the window again.');const grant=this.#grant(request.index,true);if(grant.id!==request.grantId)throw new Error('The connected window changed.');this.#focusRequest=null;this.update();return request.index;}
  position(index,position,signal){if(!['left','right','center','maximize'].includes(position))throw new Error('Choose left, right, center or maximize.');return this.#exclusive(()=>this.#operate(index,'position',{position},signal));}
  split(left,right,signal){return this.#exclusive(async()=>{
    if(left==='current')left=await this.currentIndex(signal);if(right==='current')right=await this.currentIndex(signal);if(left===right)throw new Error('Choose two different connected windows.');this.#grant(left,true);this.#grant(right,true);for(const index of [left,right]){await this.#operate(index,'inspect',{},signal);if(!this.#grant(index,true).window.resizable)throw new Error('Window '+index+' does not allow resizing. No layout was started.');}signal?.throwIfAborted();const screen=await this.#call({action:'display'},{signal});if(!text(screen?.device,32))throw new Error('The active display is unavailable.');const completed=[];
    try{completed.push(await this.#operate(left,'position',{position:'left',display:screen.device},signal));completed.push(await this.#operate(right,'position',{position:'right',display:screen.device},signal));return {completed,verified:true,display:screen.device};}catch(error){if(completed.length)throw Object.assign(new Error('Window '+left+' was placed on the left and verified. The second window was not confirmed: '+error.message),{mayHaveRun:true,cancelled:signal?.aborted===true||error.cancelled===true,cause:error,partial:{completed:[...completed],pending:right}});throw error;}
  });}
  // Window contents through Windows accessibility (UI Automation). Needs the
  // "Read and use controls" grant. Password fields are never read or typed into.
  #elements=new Map();
  async #content(index,packet,signal,mutating){
    signal?.throwIfAborted();if(index==='current')index=await this.currentIndex(signal);const grant=this.#grant(index,false,true),generation=this.#generation;
    const result=await this.#call({...packet,target:grant.window,nonce:grant.nonce},{signal,mutating,grantId:grant.id});
    if(generation!==this.#generation||!this.#grants.has(grant.id)||grant.expiresAt<=this.now())throw Object.assign(new Error('Window access ended while Talby was working.'),mutating?{mayHaveRun:true}:{});
    const window=cleanWindow(result?.window);if(['handle','pid','started','className'].some(k=>window[k]!==grant.window[k]))throw Object.assign(new Error('The window changed while Talby was working.'),mutating?{mayHaveRun:true}:{});
    return {grant,window,result};
  }
  read(index,signal){return this.#exclusive(async()=>{
    const {grant,window,result}=await this.#content(index,{action:'read'},signal,false);
    const raw=result?.contents;if(!raw||!Array.isArray(raw.elements)||raw.elements.length>MAX_ELEMENTS)throw new Error('Windows returned unreadable window contents.');
    const elements=raw.elements.map(cleanElement).filter(Boolean).slice(0,MAX_ELEMENTS).map((item,i)=>({number:i+1,...item}));
    const view={index:grant.index,title:window.title,app:window.app,truncated:raw.truncated===true,elements:elements.map(({ref,...item})=>item)};
    this.#elements.set(grant.id,{at:this.now(),refs:new Map(elements.map(item=>[item.number,item.ref])),view});
    return view;
  });}
  act(index,element,op,text,signal){return this.#exclusive(async()=>{
    if(!ACT_OPS.has(op))throw new Error('Choose click, toggle, select, expand or type.');
    if(!Number.isSafeInteger(element)||element<1||element>MAX_ELEMENTS)throw new Error('Choose a control number from the last window reading.');
    if(op==='type'&&(typeof text!=='string'||!text||text.length>2000))throw new Error('Say what to type, up to 2,000 characters.');
    if(index==='current')index=await this.currentIndex(signal);const grant=this.#grant(index,false,true),read=this.#elements.get(grant.id);
    if(!read||this.now()-read.at>READ_TTL_MS||!read.refs.has(element))throw new Error('Read window '+grant.index+' again first, so Talby uses its current controls.');
    const {result}=await this.#content(index,{action:'act',ref:read.refs.get(element),op,...(op==='type'?{text}:{})},signal,true);
    this.#elements.delete(grant.id);// controls may have changed; a new reading is needed
    if(result?.done!==true)throw Object.assign(new Error('Windows did not confirm the action.'),{mayHaveRun:true});
    // The reading the person chose from, so the caller can compare it with a fresh one.
    return {index:grant.index,element,op,verified:result.verified===true,state:typeof result.state==='string'?result.state.slice(0,40):null,before:read.view||null};
  });}
  dispose(){clearInterval(this.expiry);clearInterval(this.monitor);return this.resetContext().finally(()=>{if(this.serve)HelperServer.shared(path.join(this.resources,'native-host/TalbyDesktopHost.exe'),this.spawnProcess).stop();});}
}
const MAX_ELEMENTS=150,READ_TTL_MS=120000,ACT_OPS=new Set(['click','toggle','select','expand','type']);
const ROLE=/^[A-Za-z]{1,40}$/,REF=/^-?\d{1,10}(?:\.-?\d{1,10}){0,15}$/;
function cleanElement(item){
  if(!item||typeof item!=='object'||typeof item.ref!=='string'||!REF.test(item.ref)||typeof item.role!=='string'||!ROLE.test(item.role))return null;
  const clip=(v,max)=>typeof v==='string'?v.replace(/[\x00-\x1f\x7f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max):'';
  const actions=Array.isArray(item.actions)?[...new Set(item.actions.filter(a=>ACT_OPS.has(a)))]:[];
  const password=item.password===true;
  return {ref:item.ref,role:item.role,name:clip(item.name,160),value:password?'':clip(item.value,240),enabled:item.enabled!==false,password,actions:password?actions.filter(a=>a!=='type'):actions};
}
module.exports={DesktopBridge,cleanElement,canManage};
