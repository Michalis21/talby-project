'use strict';
const fs=require('node:fs'),fsp=require('node:fs/promises'),path=require('node:path');
const {EventEmitter}=require('node:events');const {spawn}=require('node:child_process');const {randomUUID}=require('node:crypto');
const {digest,download}=require('./ai-assets.cjs');
const shippedModel=require('../speech-model-manifest.json'),shippedGpu=require('../speech-gpu-manifest.json');
const modelSource=path.join(__dirname,'../speech-model-manifest.json'),gpuSource=path.join(__dirname,'../speech-gpu-manifest.json');
function relativeFile(value){if(typeof value!=='string'||!value||value.length>240||value.includes('\\')||value.split('/').some(part=>!part||part==='.'||part==='..')||path.isAbsolute(value)||/[\x00-\x1f:]/.test(value))throw new Error('Invalid speech asset path.');return value;}
function asset(value){relativeFile(value.file);if(!Number.isSafeInteger(value.bytes)||value.bytes<1||!/^[a-f0-9]{64}$/.test(value.sha256))throw new Error('Invalid speech asset identity.');const url=new URL(value.url);if(url.protocol!=='https:'||url.username||url.password)throw new Error('Invalid speech download destination.');return value;}
async function directory(root,create=true){
  const absolute=path.resolve(root);let cursor=path.parse(absolute).root;
  for(const segment of absolute.slice(cursor.length).split(path.sep).filter(Boolean)){cursor=path.join(cursor,segment);let stat;try{stat=await fsp.lstat(cursor);}catch(error){if(error.code!=='ENOENT'||!create)throw error;await fsp.mkdir(cursor);stat=await fsp.lstat(cursor);}if(!stat.isDirectory()||stat.isSymbolicLink())throw new Error('Choose a regular folder for enhanced speech. Linked folders are not supported.');}
  return absolute;
}
async function verifiedFile(root,entry,{verifyContents=true}={}){
  let cursor=await directory(root,false);for(const segment of relativeFile(entry.file).split('/')){cursor=path.join(cursor,segment);const stat=await fsp.lstat(cursor);if(stat.isSymbolicLink())throw new Error('Speech assets cannot be linked files.');}
  const stat=await fsp.lstat(cursor);if(!stat.isFile()||stat.size!==entry.bytes||verifyContents&&await digest(cursor)!==entry.sha256)throw new Error('Enhanced speech files could not be verified. Standard speech remains available.');
}
class LocalSpeech extends EventEmitter{
  constructor({load,save,python,extractor,modelManifest=shippedModel,gpuManifest=shippedGpu,downloadAsset=download,runHelper}={}){
    super();if(typeof load!=='function'||typeof save!=='function')throw new Error('Speech installation needs secure storage.');
    for(const item of modelManifest.files||[])asset(item);
    for(const item of gpuManifest.packages||[]){asset(item);for(const member of item.members||[]){relativeFile(member.file);relativeFile(member.archivePath);if(!Number.isSafeInteger(member.bytes)||member.bytes<1||!/^[a-f0-9]{64}$/.test(member.sha256))throw new Error('Invalid speech library identity.');}}
    if(!modelManifest.files?.length||!gpuManifest.packages?.length)throw new Error('Missing speech asset manifest.');
    Object.assign(this,{load,save,python,extractor,modelManifest,gpuManifest,downloadAsset});this.runHelper=runHelper||((args,signal)=>this.helper(args,signal));this.state='not-installed';this.message='Standard speech is available. Enhanced speech is optional.';this.root=null;this.validated=false;this.installing=null;this.controller=null;this.progress=null;this.closed=false;
  }
  snapshot(){return {state:this.state,message:this.message,installed:this.validated,location:this.validated?this.root:null,download:this.progress,downloadBytes:this.modelManifest.files.reduce((n,file)=>n+file.bytes,0)+this.gpuManifest.packages.reduce((n,file)=>n+file.bytes,0),installedBytes:this.modelManifest.files.reduce((n,file)=>n+file.bytes,0)+this.gpuManifest.packages.flatMap(file=>file.members).reduce((n,file)=>n+file.bytes,0)};}
  update(state,message){this.state=state;this.message=message;this.emit('update',this.snapshot());}
  helper(args,signal){return new Promise((resolve,reject)=>{
    let bytes=0,parts=[],settled=false;const child=spawn(this.python,['-u',this.extractor,...args],{stdio:['ignore','pipe','pipe'],shell:false,windowsHide:true});
    const finish=(error,result)=>{if(settled)return;settled=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);error?reject(error):resolve(result);};
    const abort=()=>{child.kill();finish(new Error('Speech installation paused.'));};
    const timer=setTimeout(()=>{child.kill();finish(new Error('Speech installation verification timed out.'));},180000);timer.unref();
    child.stdout.on('data',chunk=>{bytes+=chunk.length;if(bytes>32768){child.kill();finish(new Error('Invalid speech installation response.'));}else parts.push(chunk);});child.stderr.on('data',()=>{});
    child.once('error',()=>finish(new Error('The local speech installer could not start.')));child.once('exit',code=>{if(settled)return;try{const result=JSON.parse(Buffer.concat(parts).toString('utf8'));if(code!==0||result.error)throw new Error();finish(null,result);}catch{finish(new Error('Enhanced speech could not be installed or verified. Standard speech remains available.'));}});
    signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
  });}
  async verify(root,options){
    const base=await directory(root,false);
    for(const file of this.modelManifest.files)await verifiedFile(path.join(base,'whisper-turbo'),file,options);
    for(const item of this.gpuManifest.packages)for(const file of item.members)await verifiedFile(path.join(base,'gpu-runtime'),file,options);
    return base;
  }
  async manifests(root){
    // Copy exact shipped bytes so the Python verifier can pin their identities;
    // a Python process cannot read inside Electron's app.asar archive.
    for(const [name,source] of [['speech-model-manifest.json',modelSource],['speech-gpu-manifest.json',gpuSource]]){const temp=path.join(root,'.speech-'+randomUUID()+'.tmp');try{await fsp.writeFile(temp,await fsp.readFile(source),{flag:'wx'});await fsp.rename(temp,path.join(root,name));}finally{await fsp.rm(temp,{force:true});}}
  }
  async fetchAsset(entry,file,options){
    await directory(path.dirname(file));
    for(const candidate of [file,file+'.part']){let stat;try{stat=await fsp.lstat(candidate);}catch(error){if(error.code==='ENOENT')continue;throw error;}if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink>1)throw new Error('Speech downloads cannot replace linked files.');}
    return this.downloadAsset(entry,file,options);
  }
  async initialize({verifyContents=true}={}){
    // Startup only locates the installation; the worker hashes every pinned
    // asset before loading any DLL/model. Install/adopt and default callers
    // retain full verification here. File presence must never imply readiness.
    try{const saved=await this.load();if(!saved)return this.snapshot();if(saved.schema!==1||typeof saved.root!=='string'||!path.isAbsolute(saved.root))throw new Error('Invalid speech installation.');this.update('verifying','Checking enhanced speech files…');this.root=await this.verify(saved.root,{verifyContents});await this.manifests(this.root);this.validated=true;this.update('installed',verifyContents?'Enhanced speech files are ready. Voice checks GPU compatibility when it starts.':'Enhanced speech is installed. Voice verifies file integrity and GPU compatibility before listening.');}
    catch{this.validated=false;this.update('error','Enhanced speech files are unavailable or changed. Standard speech remains available.');}
    return this.snapshot();
  }
  options(){return this.validated?{qualityModel:path.join(this.root,'whisper-turbo'),qualityManifest:path.join(this.root,'speech-model-manifest.json'),gpuRuntime:path.join(this.root,'gpu-runtime'),gpuManifest:path.join(this.root,'speech-gpu-manifest.json')}:{};}
  async adopt(root){
    if(this.installing)throw new Error('Wait for speech installation to finish.');const base=await this.verify(root);await this.manifests(base);await this.save({schema:1,root:base});this.root=base;this.validated=true;this.update('installed','Enhanced speech files are ready. Voice checks GPU compatibility when it starts.');return this.snapshot();
  }
  setup(root){
    if(this.closed)throw new Error('Talby is closing.');if(this.installing)return this.installing;
    this.controller=new AbortController();const signal=this.controller.signal;
    this.installing=this.install(root,signal).catch(error=>{if(signal.aborted){this.update('paused','Speech download paused. Your verified files and partial download are preserved.');return this.snapshot();}this.update('error',error.message);throw error;}).finally(()=>{this.controller=null;this.installing=null;});return this.installing;
  }
  async install(root,signal){
    const capability=await this.runHelper(['--capabilities'],signal);if(capability.supported!==true||!Number.isSafeInteger(capability.cudaDevices)||capability.cudaDevices<1)throw new Error('Enhanced speech needs a compatible NVIDIA GPU. Standard speech remains available.');
    const base=await directory(root),model=await directory(path.join(base,'whisper-turbo')),gpu=await directory(path.join(base,'gpu-runtime')),cache=await directory(path.join(base,'downloads'));
    const space=await fsp.statfs(base);if(Number(space.bavail)*Number(space.bsize)<this.snapshot().downloadBytes+this.gpuManifest.packages.flatMap(item=>item.members).reduce((n,file)=>n+file.bytes,0)+512*1024*1024)throw new Error('Choose a drive with at least 5 GB free for enhanced speech installation.');
    await this.manifests(base);let completed=0;const total=this.snapshot().downloadBytes;
    const progress=(stage,received)=>{this.progress={stage,received:completed+received,total};this.update('downloading','Downloading enhanced speech on this device…');};
    for(const file of this.modelManifest.files){signal.throwIfAborted();await this.fetchAsset(file,path.join(model,file.file),{signal,onProgress:received=>progress('model',received)});completed+=file.bytes;progress('model',0);}
    for(const item of this.gpuManifest.packages){signal.throwIfAborted();let ready=true;try{for(const file of item.members)await verifiedFile(gpu,file);}catch{ready=false;}
      if(!ready){const archive=path.join(cache,item.file);await this.fetchAsset(item,archive,{signal,onProgress:received=>progress('acceleration',received)});this.update('verifying','Verifying speech acceleration files…');const result=await this.runHelper(['--gpu-manifest',path.join(base,'speech-gpu-manifest.json'),'--archive',archive,'--destination',gpu,'--package',item.id],signal);if(result.installed!==true)throw new Error('Speech acceleration files were not verified.');}
      completed+=item.bytes;progress('acceleration',0);
    }
    signal.throwIfAborted();this.update('verifying','Checking the complete speech installation…');await this.verify(base);signal.throwIfAborted();await this.save({schema:1,root:base});this.root=base;this.validated=true;this.progress=null;this.update('installed','Enhanced speech files are ready. Voice checks GPU compatibility when it starts.');return this.snapshot();
  }
  pause(){this.controller?.abort();return this.snapshot();}
  dispose(){this.closed=true;this.pause();this.removeAllListeners();}
}
module.exports={LocalSpeech,relativeFile,verifiedFile};
