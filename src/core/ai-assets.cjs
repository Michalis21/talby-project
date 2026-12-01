'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');const {Readable}=require('node:stream');const {pipeline}=require('node:stream/promises');const {spawn}=require('node:child_process');
async function digest(file){const sum=crypto.createHash('sha256');for await(const chunk of fs.createReadStream(file))sum.update(chunk);return sum.digest('hex');}
async function download(asset,file,{signal,onProgress=()=>{}}={}){
  if(fs.existsSync(file)&&fs.statSync(file).size===asset.bytes&&await digest(file)===asset.sha256)return;
  fs.mkdirSync(path.dirname(file),{recursive:true});const partial=file+'.part';let offset=fs.existsSync(partial)?fs.statSync(partial).size:0;if(offset>asset.bytes){fs.rmSync(partial);offset=0;}
  if(offset===asset.bytes){if(await digest(partial)===asset.sha256){fs.renameSync(partial,file);onProgress(asset.bytes,asset.bytes);return;}fs.rmSync(partial);offset=0;}
  signal?.throwIfAborted();
  const response=await fetch(asset.url,{headers:offset?{Range:`bytes=${offset}-`}:{},signal:AbortSignal.any([signal||new AbortController().signal,AbortSignal.timeout(1800000)])});
  if(!response.ok)throw new Error('The local AI download is unavailable. Try again later.');
  if(offset&&response.status!==206)offset=0;
  if(response.status===206&&!response.headers.get('content-range')?.startsWith(`bytes ${offset}-`))throw new Error('Invalid download continuation.');
  let received=offset,last=0;const stream=Readable.fromWeb(response.body);stream.on('data',chunk=>{received+=chunk.length;if(received>asset.bytes)stream.destroy(new Error('Unexpected download size.'));const now=Date.now();if(now-last>250){last=now;onProgress(received,asset.bytes);}});
  await pipeline(stream,fs.createWriteStream(partial,{flags:offset?'a':'w'}),{signal});
  if(received!==asset.bytes||await digest(partial)!==asset.sha256){fs.rmSync(partial,{force:true});throw new Error('Download verification failed. Please retry.');}
  fs.renameSync(partial,file);onProgress(asset.bytes,asset.bytes);
}
async function install({manifest,dir,python,extractor,runtimeDir,signal,onProgress=()=>{}}){
  const archive=path.join(dir,'runtime.zip'),runtime=runtimeDir||path.join(dir,'runtime'),model=path.join(dir,'model.gguf');
  if(!runtimeDir||!fs.existsSync(path.join(runtime,'llama-server.exe'))){
  await download(manifest.runtime,archive,{signal,onProgress:(received,total)=>onProgress({stage:'runtime',received,total})});
  if(!fs.existsSync(path.join(runtime,'llama-server.exe'))){await new Promise((resolve,reject)=>{const child=spawn(python,[extractor,archive,runtime],{shell:false,windowsHide:true,stdio:'ignore'});const abort=()=>child.kill();signal?.addEventListener('abort',abort,{once:true});child.once('error',reject);child.once('exit',code=>{signal?.removeEventListener('abort',abort);code===0?resolve():reject(new Error('The local AI runtime could not be installed.'));});});}
  }
  signal?.throwIfAborted();
  await download(manifest.model,model,{signal,onProgress:(received,total)=>onProgress({stage:'model',received,total})});
  fs.writeFileSync(path.join(dir,'verified.json'),JSON.stringify({runtime:manifest.runtime.sha256,model:manifest.model.sha256,bytes:manifest.model.bytes}));return {runtime,model};
}
// Optional graphics-card build of the same llama.cpp release. It is extracted next to the CPU engine;
// the CPU engine stays the fallback and is never replaced.
async function installGpu({manifest,dir,gpuDir,python,extractor,signal,onProgress=()=>{}}){
  const asset=manifest.gpuRuntime;if(!asset)throw new Error('No graphics-card engine is listed for this build.');
  const archive=path.join(dir,'runtime-gpu.zip'),target=gpuDir||path.join(dir,'runtime-gpu');
  await download(asset,archive,{signal,onProgress:(received,total)=>onProgress({stage:'gpu-runtime',received,total})});
  signal?.throwIfAborted();
  if(!fs.existsSync(path.join(target,'llama-server.exe'))){
    await new Promise((resolve,reject)=>{const child=spawn(python,[extractor,archive,target],{shell:false,windowsHide:true,stdio:'ignore'});const abort=()=>child.kill();signal?.addEventListener('abort',abort,{once:true});child.once('error',reject);child.once('exit',code=>{signal?.removeEventListener('abort',abort);code===0?resolve():reject(new Error('The graphics-card engine could not be unpacked.'));});});
  }
  if(!fs.existsSync(path.join(target,'llama-server.exe')))throw new Error('The graphics-card engine is incomplete.');
  fs.writeFileSync(path.join(dir,'gpu.json'),JSON.stringify({runtime:asset.sha256,version:asset.version}));
  fs.rmSync(archive,{force:true});
  return target;
}
module.exports={digest,download,install,installGpu};
