'use strict';
const {makeTempDir,removeTempDir}=require('../scripts/safe-temp.cjs');
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {LocalSpeech,relativeFile}=require('../src/core/local-speech.cjs');
const bytes=Buffer.from('A small owned model fixture.'),library=Buffer.from('Owned library fixture, never executable.'),hash=value=>crypto.createHash('sha256').update(value).digest('hex');
async function fixture(t,{supported=true,downloadAsset}={}){
  // Always a fresh folder in the system temp folder (or an explicit absolute TALBY_SPEECH_TEST_ROOT), never next to the package.
  const parent=process.env.TALBY_SPEECH_TEST_ROOT?path.resolve(process.env.TALBY_SPEECH_TEST_ROOT):null;if(parent)await fs.mkdir(parent,{recursive:true});
  const root=makeTempDir('speech-assets-test',parent?{parent}:{});t.after(()=>removeTempDir(root));
  const model={files:[{file:'model.bin',bytes:bytes.length,sha256:hash(bytes),url:'https://assets.example/model'}]},gpu={packages:[{id:'gpu-test',file:'gpu.whl',bytes:bytes.length,sha256:hash(bytes),url:'https://assets.example/runtime',members:[{file:'nvidia/runtime/test.dll',archivePath:'nvidia/runtime/test.dll',bytes:library.length,sha256:hash(library)}]}]};
  let saved=null,downloads=0,saves=0;const dir=path.join(root,'installation');
  const options={load:async()=>saved,save:async value=>{saves++;saved=value;},modelManifest:model,gpuManifest:gpu,downloadAsset:downloadAsset||(async(entry,file,{onProgress})=>{downloads++;await fs.writeFile(file,bytes);onProgress?.(bytes.length,bytes.length);}),runHelper:async args=>{if(args[0]==='--capabilities')return {supported,cudaDevices:supported?1:0};const dest=args[args.indexOf('--destination')+1],file=path.join(dest,'nvidia/runtime/test.dll');await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,library);return {installed:true};}};
  return {root,dir,options,create:()=>new LocalSpeech(options),get saved(){return saved;},get saves(){return saves;},get downloads(){return downloads;}};
}
test('enhanced speech installs verified files and restores only a valid secure installation record',async t=>{
  const f=await fixture(t),speech=f.create();await speech.setup(f.dir);assert.equal(speech.snapshot().installed,true);assert.equal(f.downloads,2);assert.equal(f.saves,1);assert.equal(f.saved.root,f.dir);assert.equal(speech.options().qualityModel,path.join(f.dir,'whisper-turbo'));
  const restored=f.create();await restored.initialize();assert.equal(restored.snapshot().installed,true);assert.equal(f.saves,1);assert.equal(await fs.readFile(path.join(f.dir,'whisper-turbo/model.bin'),'utf8'),bytes.toString());
});
test('changed model bytes fail closed without overwriting the saved installation or enabling enhanced inference',async t=>{
  const f=await fixture(t);await f.create().setup(f.dir);await fs.writeFile(path.join(f.dir,'whisper-turbo/model.bin'),Buffer.alloc(bytes.length,0));const speech=f.create();await speech.initialize();assert.equal(speech.snapshot().installed,false);assert.deepEqual(speech.options(),{});assert.equal(f.saves,1);assert.equal(f.saved.root,f.dir);
});
test('startup preparation locates files without asserting their content is ready; explicit verification still rejects changed bytes',async t=>{
  const f=await fixture(t);await f.create().setup(f.dir);await fs.writeFile(path.join(f.dir,'whisper-turbo/model.bin'),Buffer.alloc(bytes.length,0));
  const speech=f.create();await speech.initialize({verifyContents:false});assert.equal(speech.snapshot().installed,true);assert.match(speech.snapshot().message,/verifies file integrity/);assert.equal(f.saves,1);
  await assert.rejects(speech.verify(f.dir),/could not be verified/);
});
test('startup preparation refuses incomplete installations before starting enhanced speech',async t=>{
  const f=await fixture(t);await f.create().setup(f.dir);await fs.writeFile(path.join(f.dir,'whisper-turbo/model.bin'),'short');
  const speech=f.create();await speech.initialize({verifyContents:false});assert.equal(speech.snapshot().installed,false);assert.deepEqual(speech.options(),{});assert.equal(f.saves,1);
});
test('incompatible hardware stops before downloading or creating an installation directory',async t=>{
  const f=await fixture(t,{supported:false});await assert.rejects(f.create().setup(f.dir),/compatible NVIDIA/);assert.equal(f.downloads,0);assert.equal(f.saves,0);await assert.rejects(fs.stat(f.dir),{code:'ENOENT'});
});
test('pausing preserves a partial download and never records an incomplete installation as ready',async t=>{
  let reached;const started=new Promise(resolve=>reached=resolve);const f=await fixture(t,{downloadAsset:async(_entry,file,{signal})=>{await fs.writeFile(file+'.part',bytes.subarray(0,4));reached();await new Promise((resolve,reject)=>{signal.addEventListener('abort',()=>reject(signal.reason),{once:true});});}});
  const speech=f.create(),running=speech.setup(f.dir);await started;speech.pause();await running;assert.equal(speech.snapshot().state,'paused');assert.equal(speech.snapshot().installed,false);assert.equal(f.saves,0);assert.equal((await fs.stat(path.join(f.dir,'whisper-turbo/model.bin.part'))).size,4);
});
test('manifest paths cannot escape the owned speech installation',()=>{
  for(const name of ['../outside.dll','C:/outside.dll','nested\\outside.dll','/absolute.dll','nested//file','nested/./file'])assert.throws(()=>relativeFile(name));
  assert.equal(relativeFile('nvidia/cublas/bin/cublas64_12.dll'),'nvidia/cublas/bin/cublas64_12.dll');
});
test('a hard-linked partial download cannot overwrite another local file',async t=>{
  const f=await fixture(t),outside=path.join(f.root,'preserve.txt'),destination=path.join(f.root,'model.bin');await fs.writeFile(outside,'Preserve these bytes.');await fs.link(outside,destination+'.part');
  await assert.rejects(f.create().fetchAsset({file:'model.bin',bytes:bytes.length,sha256:hash(bytes),url:'https://assets.example/model'},destination,{}),/linked files/);assert.equal(f.downloads,0);assert.equal(await fs.readFile(outside,'utf8'),'Preserve these bytes.');
});
test('linked asset directories cannot be adopted even if their bytes match',async t=>{
  const f=await fixture(t);await f.create().setup(f.dir);const linked=path.join(f.root,'linked-installation');await fs.mkdir(linked);try{await fs.symlink(path.join(f.dir,'whisper-turbo'),path.join(linked,'whisper-turbo'),process.platform==='win32'?'junction':'dir');}catch(error){if(['EPERM','EACCES'].includes(error.code)){t.skip('OS denied creating the owned symlink fixture.');return;}throw error;}
  await assert.rejects(f.create().adopt(linked),/Linked|linked|regular folder/);assert.equal(f.saves,1);
});
