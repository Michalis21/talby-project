'use strict';
const {makeTempDir,removeTempDir}=require('../scripts/safe-temp.cjs');
// RC47 review blocker 3: setup installs the standard speech model through the
// pinned, hash-checked installer instead of an unpinned first-run download.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {EventEmitter}=require('node:events');
const {PassThrough}=require('node:stream');
const {StandardSpeech,FAILURE}=require('../src/core/standard-speech.cjs');

function fixture(t,behaviour){
  const dir=makeTempDir('std');t.after(()=>removeTempDir(dir));
  const manifest=path.join(dir,'manifest.json'),destination=path.join(dir,'models');
  fs.writeFileSync(manifest,JSON.stringify({schema:1,model:'fixture/small',revision:'r1',files:[{file:'model.bin',bytes:8,sha256:'a'.repeat(64)},{file:'config.json',bytes:2,sha256:'b'.repeat(64)}]}));
  const calls=[],progress=[];
  const spawnProcess=(python,args)=>{
    calls.push(args);
    const child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();child.kill=()=>{child.killed=true;setImmediate(()=>child.emit('close',null));};
    setImmediate(()=>behaviour(child,destination));
    return child;
  };
  const speech=new StandardSpeech({python:'python',script:'install_model.py',manifest,destination,spawnProcess,onProgress:p=>progress.push(p)});
  return {speech,calls,progress,destination};
}
const line=(child,value)=>child.stdout.write(JSON.stringify(value)+'\n');
function installs(child,destination){
  line(child,{event:'progress',file:'model.bin',received:4,total:8});
  fs.writeFileSync(path.join(destination,'model.bin'),'12345678');fs.writeFileSync(path.join(destination,'config.json'),'{}');
  line(child,{event:'progress',file:'model.bin',received:8,total:8});
  line(child,{event:'progress',file:'config.json',received:2,total:2});
  line(child,{installed:true,model:'fixture/small',downloaded:['model.bin','config.json']});
  child.stdout.end();child.emit('close',0);
}

test('a missing model is downloaded once through the pinned installer with progress',async t=>{
  const f=fixture(t,installs);
  assert.equal(f.speech.ready(),false);
  const [a,b]=await Promise.all([f.speech.ensure(),f.speech.ensure()]);
  assert.equal(f.calls.length,1,'one installer process for concurrent starts');
  assert.deepEqual(f.calls[0],['-u','install_model.py','--destination',f.destination,'--progress']);
  assert.deepEqual(a,{installed:true,downloaded:['model.bin','config.json']});assert.equal(a,b);
  assert.deepEqual(f.progress.map(p=>p.percent),[40,80,100]);
  assert.equal(f.speech.ready(),true);
});
test('an installed model starts without running the installer',async t=>{
  const f=fixture(t,()=>assert.fail('installer must not run'));
  fs.mkdirSync(f.destination,{recursive:true});
  fs.writeFileSync(path.join(f.destination,'model.bin'),'12345678');fs.writeFileSync(path.join(f.destination,'config.json'),'{}');
  assert.deepEqual(await f.speech.ensure(),{installed:true,downloaded:[]});
  assert.equal(f.calls.length,0);
});
test('a wrong-size file counts as missing',async t=>{
  const f=fixture(t,installs);
  fs.mkdirSync(f.destination,{recursive:true});
  fs.writeFileSync(path.join(f.destination,'model.bin'),'short');fs.writeFileSync(path.join(f.destination,'config.json'),'{}');
  assert.equal(f.speech.ready(),false);
  await f.speech.ensure();assert.equal(f.calls.length,1);
});
test('a failed verification reports one plain message and leaves voice unprepared',async t=>{
  const f=fixture(t,child=>{line(child,{installed:false,error:'C:\\Users\\private\\models digest failed'});child.stdout.end();child.emit('close',1);});
  await assert.rejects(f.speech.ensure(),error=>error.message===FAILURE&&!error.message.includes('private'));
  assert.equal(f.speech.status().installing,false);
});
test('an installer that claims success without the files is not trusted',async t=>{
  const f=fixture(t,child=>{line(child,{installed:true});child.stdout.end();child.emit('close',0);});
  await assert.rejects(f.speech.ensure(),{message:FAILURE});
});
test('cancel stops the download and a later start can retry',async t=>{
  let first=true;
  const f=fixture(t,(child,destination)=>{if(first){first=false;line(child,{event:'progress',file:'model.bin',received:2,total:8});return;}installs(child,destination);});
  const pending=f.speech.ensure();
  await new Promise(r=>setTimeout(r,20));f.speech.cancel();
  await assert.rejects(pending,{message:FAILURE});
  await f.speech.ensure();assert.equal(f.calls.length,2);assert.equal(f.speech.ready(),true);
});
test('the shipped standard manifest is the one install_model.py pins',()=>{
  const crypto=require('node:crypto');
  const file=path.join(__dirname,'..','audio','speech-standard-manifest.json');
  const pinned=fs.readFileSync(path.join(__dirname,'..','audio','install_model.py'),'utf8').match(/STANDARD_MANIFEST_SHA256 = "([a-f0-9]{64})"/)[1];
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'),pinned);
  const speech=new StandardSpeech({python:'p',script:'s',manifest:file,destination:os.tmpdir()});
  assert.ok(speech.downloadBytes>400e6&&speech.downloadBytes<500e6);
});

// r6.5: the first-run download must recover from a dropped connection and explain every other failure.
function retrying(t,behaviours){
  const dir=makeTempDir('std-retry');t.after(()=>removeTempDir(dir));
  const manifest=path.join(dir,'manifest.json'),destination=path.join(dir,'models');
  fs.writeFileSync(manifest,JSON.stringify({schema:1,model:'fixture/small',revision:'r1',files:[{file:'model.bin',bytes:8,sha256:'a'.repeat(64)},{file:'config.json',bytes:2,sha256:'b'.repeat(64)}]}));
  let run=0;const retries=[],sleeps=[];
  const spawnProcess=()=>{const child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();child.kill=()=>{setImmediate(()=>child.emit('close',null));};const b=behaviours[Math.min(run++,behaviours.length-1)];setImmediate(()=>b(child,destination));return child;};
  const speech=new StandardSpeech({python:'p',script:'s',manifest,destination,spawnProcess,onRetry:r=>retries.push(r),sleep:async ms=>{sleeps.push(ms);}});
  return {speech,retries,sleeps,runs:()=>run};
}
const fails=(code,at=4)=>(child)=>{line(child,{event:'progress',file:'model.bin',received:at,total:8});line(child,{installed:false,code});child.stdout.end();child.emit('close',1);};
test('a dropped connection retries by itself and continues the download',async t=>{
  const f=retrying(t,[fails('network'),fails('network',6),installs]);
  assert.equal((await f.speech.ensure()).installed,true);
  assert.equal(f.runs(),3);assert.deepEqual(f.sleeps,[3000,15000]);
  assert.deepEqual(f.retries.map(r=>r.percent),[40,60]);
});
test('after the retries, a network failure says where it paused and how to continue',async t=>{
  const f=retrying(t,[fails('network')]);
  await assert.rejects(f.speech.ensure(),e=>e.code==='network'&&/paused at 40%.*Turn voice on again to continue/.test(e.userMessage));
  assert.equal(f.runs(),3);
});
test('disk and checksum problems are explained at once, without pointless retries',async t=>{
  const disk=retrying(t,[fails('disk',0)]);
  await assert.rejects(disk.speech.ensure(),e=>/free disk space/.test(e.userMessage));assert.equal(disk.runs(),1);
  const bad=retrying(t,[fails('checksum')]);
  await assert.rejects(bad.speech.ensure(),e=>/arrived damaged, so Talby deleted it/.test(e.userMessage));assert.equal(bad.runs(),1);
});
test('turning voice off stops the download and its retries; main shows MB progress and uses the plain message',async t=>{
  const f=retrying(t,[fails('network')]);
  f.speech.sleep=async()=>{f.speech.cancel();};
  await assert.rejects(f.speech.ensure());assert.equal(f.runs(),1);
  const main=fs.readFileSync(path.join(__dirname,'..','src','main.cjs'),'utf8');
  assert.match(main,/Downloading the speech model: \$\{Math\.round\(received\/1e6\)\} of \$\{Math\.round\(total\/1e6\)\} MB/);
  assert.match(main,/if\(persist\)\{db\.settings\.voiceEnabled=false;save\(\);standardSpeech\?\.cancel\(\);\}/);
  const voice=fs.readFileSync(path.join(__dirname,'..','src','core','voice.cjs'),'utf8');
  assert.match(voice,/this\.fail\(typeof error\.userMessage==='string'\?error\.userMessage:/);
});
