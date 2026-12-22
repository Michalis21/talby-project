'use strict';
// Windows PowerShell takes most of a second to start. Spotify controls run one short script per
// request, so "next song, next song" used to pay that start-up every time. After a script runs,
// one spare PowerShell is started and left waiting; the next script is handed to it over stdin
// and runs exactly as an -EncodedCommand would (its own process, its own exit code, then gone).
// The spare is single-use, so no state carries over between requests, and it is closed after a
// few idle minutes or when Talby quits.
const {execFile,spawn}=require('node:child_process');
const {promisify}=require('node:util');

// Reads one line (the script as base64 UTF-8) and runs it in this process's own scope, so
// "exit 0" and errors behave as they do for -EncodedCommand.
const BOOTSTRAP=[
  '[Console]::InputEncoding=New-Object Text.UTF8Encoding $false',
  '$talbyWarmLine=[Console]::In.ReadLine()',
  'if(-not $talbyWarmLine){exit 3}',
  '$talbyWarmScript=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($talbyWarmLine))',
  'Remove-Variable talbyWarmLine',
  '. ([scriptblock]::Create($talbyWarmScript))'
].join('\n');
// prelude: what the next script will need anyway, loaded while the spare waits. If it fails, the script loads it itself.
const encodedBootstrap=prelude=>Buffer.from((prelude?'try{\n. {\n'+prelude+'\n}\n}catch{}\n$ErrorActionPreference=\'Continue\'\n':'')+BOOTSTRAP,'utf16le').toString('base64');

function encodedScript(args){
  if(!Array.isArray(args)||args.length!==4||args[0]!=='-NoProfile'||args[1]!=='-NonInteractive'||args[2]!=='-EncodedCommand'||typeof args[3]!=='string')return null;
  try{return Buffer.from(args[3],'base64').toString('utf16le');}catch{return null;}
}

class WarmPowerShell{
  constructor({binary,spawnProcess=spawn,fallback=promisify(execFile),idleMs=10*60*1000,platform=process.platform,prelude=''}={}){
    Object.assign(this,{binary,spawnProcess,fallback,idleMs,platform});this.bootstrap=encodedBootstrap(prelude);this.spare=null;this.idle=null;this.closed=false;
  }
  #start(){
    if(this.closed||this.spare||this.platform!=='win32')return;
    let child;try{child=this.spawnProcess(this.binary,['-NoProfile','-NonInteractive','-EncodedCommand',this.bootstrap],{stdio:['pipe','pipe','pipe'],windowsHide:true,shell:false});}catch{return;}
    const spare={child,dead:false};
    child.once('error',()=>{spare.dead=true;if(this.spare===spare)this.spare=null;});
    child.once('exit',()=>{spare.dead=true;if(this.spare===spare)this.spare=null;});
    child.stdin?.on('error',()=>{});
    this.spare=spare;
    clearTimeout(this.idle);this.idle=setTimeout(()=>this.#discard(),this.idleMs);this.idle.unref?.();
  }
  #discard(){const spare=this.spare;this.spare=null;if(spare&&!spare.dead){try{spare.child.stdin.end();}catch{}try{spare.child.kill();}catch{}}}
  warm(){this.#start();}
  close(){this.closed=true;clearTimeout(this.idle);this.#discard();}
  // Same contract as promisify(execFile): resolves {stdout,stderr}, rejects on a non-zero exit, timeout or cancel.
  run(binary,args,options={}){
    const script=binary===this.binary?encodedScript(args):null;
    const spare=script!==null&&this.spare&&!this.spare.dead?this.spare:null;
    if(!spare){const result=this.fallback(binary,args,options);if(script!==null)Promise.resolve(result).finally(()=>this.#start()).catch(()=>{});return result;}
    this.spare=null;
    return new Promise((resolve,reject)=>{
      const {child}=spare,maxBuffer=options.maxBuffer??1024*1024,out=[],err=[];let size=0,done=false;
      const finish=(error,value)=>{if(done)return;done=true;clearTimeout(timer);options.signal?.removeEventListener('abort',abort);if(error){try{child.kill();}catch{}reject(error);}else resolve(value);this.#start();};
      const abort=()=>finish(Object.assign(new Error('The operation was aborted'),{name:'AbortError',code:'ABORT_ERR'}));
      const timer=options.timeout?setTimeout(()=>finish(Object.assign(new Error('PowerShell timed out.'),{killed:true,signal:'SIGTERM'})),options.timeout):null;
      child.stdout.on('data',chunk=>{size+=chunk.length;if(size>maxBuffer)finish(Object.assign(new Error('stdout maxBuffer length exceeded'),{code:'ERR_CHILD_PROCESS_STDIO_MAXBUFFER'}));else out.push(chunk);});
      child.stderr.on('data',chunk=>{if(err.length<64)err.push(chunk);});
      child.once('error',error=>finish(error));
      child.once('close',code=>{const stdout=Buffer.concat(out).toString(options.encoding&&options.encoding!=='buffer'?options.encoding:'utf8'),stderr=Buffer.concat(err).toString('utf8');
        if(code===0)finish(null,{stdout,stderr});else finish(Object.assign(new Error('PowerShell exited with code '+code),{code,stdout,stderr}));});
      if(options.signal?.aborted)return abort();
      options.signal?.addEventListener('abort',abort,{once:true});
      try{child.stdin.end(Buffer.from(script,'utf8').toString('base64')+'\n');}catch(error){finish(error);}
    });
  }
}
module.exports={WarmPowerShell,encodedScript,BOOTSTRAP};
