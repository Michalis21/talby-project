'use strict';
// A Windows helper kept running between requests. Starting a .NET helper process costs about
// 75 ms on Windows (measured by scripts/measure-windows-latency.cjs on CI), which every system
// action used to pay; a running helper answers in a few milliseconds. One request at a time:
// a second caller while one is in flight gets null and falls back to a one-shot helper, so a
// long request (holding a key) never delays a quick one. Any timeout, cancel or bad reply ends
// the process, and the next request starts a fresh one.
const MAX_REPLY=65536;
const shared=new Map();

class HelperServer {
  constructor({binary,spawnProcess,idleMs=5*60*1000}){Object.assign(this,{binary,spawnProcess,idleMs});this.child=null;this.busy=false;this.idleTimer=null;this.pending=null;this.buffer='';}
  #start(){
    const child=this.spawnProcess(this.binary,['--serve'],{stdio:['pipe','pipe','pipe'],windowsHide:true,shell:false});
    child.stdin.on('error',()=>{});child.stderr.on('data',()=>{});child.stdout.setEncoding('utf8');
    child.stdout.on('data',chunk=>{
      if(this.child!==child)return;this.buffer+=chunk;
      if(this.buffer.length>MAX_REPLY){this.#fail(child,new Error('Windows returned too much information.'));return;}
      const end=this.buffer.indexOf('\n');if(end<0)return;
      const line=this.buffer.slice(0,end);this.buffer=this.buffer.slice(end+1);
      const pending=this.pending;this.pending=null;
      let reply;try{reply=JSON.parse(line);}catch{this.#fail(child,new Error('Windows returned an invalid result.'));pending?.reject(new Error('Windows returned an invalid result.'));return;}
      pending?.resolve(reply);
    });
    // No pid means the process never started, so nothing ran and the caller may answer one-shot.
    const gone=()=>{if(this.child!==child)return;this.child=null;this.buffer='';const pending=this.pending;this.pending=null;pending?.reject(Object.assign(new Error('The Windows helper stopped.'),{stopped:true,...(child.pid===undefined?{notStarted:true}:{})}));};
    child.once('error',gone);child.once('close',gone);
    this.child=child;this.buffer='';
    return child;
  }
  #fail(child,error){if(this.child===child){this.child=null;this.buffer='';}try{child.kill();}catch{}const pending=this.pending;this.pending=null;pending?.reject(error);}
  // An idle helper must not keep Talby (or a test run) from exiting; a busy one must.
  #hold(on){const child=this.child;if(!child)return;for(const handle of [child,child.stdin,child.stdout,child.stderr])try{on?handle?.ref?.():handle?.unref?.();}catch{}}
  #idle(){this.#hold(false);clearTimeout(this.idleTimer);this.idleTimer=setTimeout(()=>this.stop(),this.idleMs);this.idleTimer.unref?.();}
  // Start the helper ahead of a likely request (someone began speaking), so the first action of a
  // session doesn't pay start-up either. No-op if it is already running or busy; never throws.
  prestart(){if(this.child||this.busy)return false;try{this.#start();this.#idle();return true;}catch{return false;}}
  // Resolves with the helper's parsed reply, or null when the server is busy (use a one-shot helper).
  // started(): called once the request is written, so callers know it may have run.
  request(packet,{timeout,signal,started}={}){
    if(this.busy)return null;
    this.busy=true;clearTimeout(this.idleTimer);
    return new Promise((resolve,reject)=>{
      let child,done=false;
      const finish=(error,value)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);this.busy=false;if(error){if(child)this.#fail(child,error);reject(error);}else{this.#idle();resolve(value);}};
      const abort=()=>finish(Object.assign(new Error('Cancelled.'),{cancelled:true}));
      const timer=setTimeout(()=>finish(new Error('Windows did not respond in time. Nothing was retried.')),timeout);timer.unref?.();
      try{child=this.child||this.#start();this.#hold(true);}catch{finish(Object.assign(new Error('The Windows helper could not start.'),{notStarted:true}));return;}
      this.pending={resolve:value=>finish(null,value),reject:error=>finish(error)};
      signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)return abort();
      try{child.stdin.write(JSON.stringify(packet)+'\n');started?.();}catch{finish(Object.assign(new Error('The request could not be delivered to Windows.'),{notStarted:true}));}
    });
  }
  // One running helper per binary, shared by every module that uses it (the window helper serves
  // both app checks and window access), so Talby never keeps two copies of the same process.
  static shared(binary,spawnProcess){const key=require('node:path').resolve(binary);let server=shared.get(key);if(!server||server.spawnProcess!==spawnProcess){server?.stop();server=new HelperServer({binary:key,spawnProcess});shared.set(key,server);}return server;}
  static stopAll(){for(const server of shared.values())server.stop();shared.clear();}
  stop(){clearTimeout(this.idleTimer);const child=this.child;this.child=null;if(child){try{child.stdin.end();}catch{}setTimeout(()=>{try{child.kill();}catch{}},1000).unref?.();}}
}

module.exports={HelperServer};
