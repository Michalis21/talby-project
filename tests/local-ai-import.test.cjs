'use strict';
// A fresh profile reuses an on-device AI model another Talby profile already verified, never an unverified file.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {makeTempDir,removeTempDir}=require('../scripts/safe-temp.cjs');const {LocalAI}=require('../src/core/local-ai.cjs');
function setup(t,content){
  const root=makeTempDir('ai-import');t.after(()=>removeTempDir(root));
  const source=path.join(root,'installed','on-device-ai'),dir=path.join(root,'dev','on-device-ai'),runtime=path.join(root,'runtime');
  for(const d of [source,runtime])fs.mkdirSync(d,{recursive:true});fs.writeFileSync(path.join(runtime,'llama-server.exe'),'x');
  const model=Buffer.from('verified model bytes');fs.writeFileSync(path.join(source,'model.gguf'),content??model);
  const manifest={runtime:{sha256:'r'.repeat(64)},model:{bytes:model.length,sha256:crypto.createHash('sha256').update(model).digest('hex')}};
  return {ai:new LocalAI({dir,runtimeDir:runtime,manifest}),source,dir};
}
test('a verified model is copied, checked again and marked installed; the source is untouched',async t=>{
  const {ai,source,dir}=setup(t);const before=fs.readFileSync(path.join(source,'model.gguf'));
  assert.equal(ai.installed(),false);assert.equal(await ai.importFrom(source),true);assert.equal(ai.installed(),true);
  assert.deepEqual(fs.readFileSync(path.join(source,'model.gguf')),before);assert.equal(fs.existsSync(path.join(dir,'model.gguf.importing')),false);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'verified.json'),'utf8')).importedFrom,'other-profile');
  assert.equal(await ai.importFrom(source),false,'nothing to do once installed');
});
test('a same-size file with different bytes is never imported',async t=>{
  const {ai,source,dir}=setup(t,Buffer.from('tampered model bytes'));
  assert.equal(await ai.importFrom(source),false);assert.equal(ai.installed(),false);assert.equal(fs.existsSync(path.join(dir,'model.gguf')),false);
});
test('a missing source is a quiet no-op',async t=>{const {ai}=setup(t);assert.equal(await ai.importFrom(path.join(__dirname,'nowhere')),false);});
