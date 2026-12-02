'use strict';
const {EventEmitter}=require('node:events');
const {spawn}=require('node:child_process');

// Chrome's debugging pipe is inherited by the owned process. No listener,
// localhost port, default profile, or externally supplied protocol endpoint.
class ChromePipe extends EventEmitter{
  constructor(executable,profile){
    super();
    this.pending=new Map();
    this.sequence=0;
    this.buffer=Buffer.alloc(0);
    this.closed=false;
    this.child=spawn(executable,['--remote-debugging-pipe','--user-data-dir='+profile,
      '--no-first-run','--no-default-browser-check','--disable-background-mode','--new-window','about:blank'],
    {stdio:['ignore','ignore','ignore','pipe','pipe'],shell:false});
    this.input=this.child.stdio[3];this.output=this.child.stdio[4];
    this.input?.on('error',()=>this.end());
    this.output?.on('error',()=>this.end());
    this.output?.on('data',chunk=>this.receive(chunk));
    this.output?.once('end',()=>this.end());
    this.child.once('error',()=>this.end());
    this.child.once('exit',()=>this.end());
  }
  receive(chunk){
    if(this.closed)return;
    if(this.buffer.length+chunk.length>2*1024*1024){this.end();return;}
    this.buffer=Buffer.concat([this.buffer,chunk]);
    let end;
    while((end=this.buffer.indexOf(0))!==-1){
      const bytes=this.buffer.subarray(0,end);
      this.buffer=this.buffer.subarray(end+1);
      try{
        const response=JSON.parse(bytes.toString('utf8'));
        const job=this.pending.get(response.id);
        if(!job)continue;
        job.finish(response.error?new Error('Chrome rejected the workspace request.'):null,response.result);
      }catch{this.end();return;}
    }
  }
  // The first answer can take longer: Chrome's cold start on a slow or freshly set up PC.
  send(method,params={},sessionId,signal,timeoutMs=5500){
    if(signal?.aborted)return Promise.reject(signal.reason);
    if(this.closed||!this.input||this.pending.size>=16)return Promise.reject(new Error('The Talby Chrome workspace is unavailable.'));
    const id=++this.sequence;
    return new Promise((resolve,reject)=>{
      const finish=(error,result)=>{
        if(!this.pending.delete(id))return;
        clearTimeout(timeout);
        signal?.removeEventListener('abort',abort);
        if(error)reject(error);else resolve(result);
      };
      const timeout=setTimeout(()=>finish(new Error('Chrome did not answer in time.')),timeoutMs);
      timeout.unref();
      this.pending.set(id,{finish});
      const abort=()=>finish(signal.reason);
      signal?.addEventListener('abort',abort,{once:true});
      const request=JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})})+'\0';
      this.input.write(request,error=>{if(error)finish(new Error('The Talby Chrome workspace disconnected.'));});
    });
  }
  end(){
    if(this.closed)return;
    this.closed=true;
    for(const job of this.pending.values())job.finish(new Error('The Talby Chrome workspace disconnected.'));
    this.input?.destroy();this.output?.destroy();
    this.child.unref();
    this.emit('closed');
  }
}
module.exports={ChromePipe};
