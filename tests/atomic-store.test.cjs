'use strict';
const {makeTempDir,removeTempDir}=require('../scripts/safe-temp.cjs');
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {atomicWrite,readProfile}=require('../src/core/atomic-store.cjs');
function fixture(t){const temp=makeTempDir('atomic'),root=path.join(temp,'store');fs.mkdirSync(root);t.after(()=>removeTempDir(temp));return {root,file:path.join(root,'talby.json')};}
test('atomic commit writes complete JSON and leaves no temporary file after success',t=>{const {root,file}=fixture(t);fs.writeFileSync(file,'old');atomicWrite(file,JSON.stringify({messages:['Preserved words']}));assert.deepEqual(JSON.parse(fs.readFileSync(file)),{messages:['Preserved words']});assert.deepEqual(fs.readdirSync(root),['talby.json']);});
test('a missing profile can start fresh and older valid data still loads',t=>{
  const {file}=fixture(t);
  assert.equal(readProfile(file),null);
  const old={chats:[{id:'old',title:'Saved chat',messages:[]}],timers:[],settings:{language:'el'}};
  fs.writeFileSync(file,JSON.stringify(old));
  assert.deepEqual(readProfile(file),old);
});
test('a damaged, incompatible or inaccessible profile cannot be mistaken for a new one',t=>{
  const {file}=fixture(t);
  for(const content of ['{"chats":[','{"chats":[],"timers":{}}','null']){
    fs.writeFileSync(file,content);
    assert.throws(()=>readProfile(file),{code:'PROFILE_UNREADABLE'});
    assert.equal(fs.readFileSync(file,'utf8'),content);
  }
  const denied={readFileSync(){throw Object.assign(new Error('private path'),{code:'EACCES'});}};
  assert.throws(()=>readProfile(file,denied),error=>error.code==='PROFILE_UNREADABLE'&&!error.message.includes('private path'));
});
test('transient Windows rename locks retry within the fixed budget without deleting the previous file',t=>{
  const {file}=fixture(t);fs.writeFileSync(file,'old');let attempts=0;const waits=[];
  atomicWrite(file,'new',{io:{...fs,renameSync:(from,to)=>{attempts++;if(attempts<3){assert.equal(fs.readFileSync(file,'utf8'),'old');throw Object.assign(new Error('private internal path'),{code:'EPERM'});}fs.renameSync(from,to);}},wait:ms=>waits.push(ms)});
  assert.equal(attempts,3);assert.deepEqual(waits,[10,20]);assert.equal(fs.readFileSync(file,'utf8'),'new');
});
test('persistent sharing failure preserves old data and a complete recovery copy; later success cleans it',t=>{
  const {root,file}=fixture(t);fs.writeFileSync(file,'old');let attempts=0;
  assert.throws(()=>atomicWrite(file,'new',{io:{...fs,renameSync:()=>{attempts++;throw Object.assign(new Error('SECRET C:\\private'),{code:'EACCES'});}},wait:()=>{}}),error=>error.code==='PERSISTENCE_UNAVAILABLE'&&error.recoveryAvailable&&!error.message.includes('SECRET'));
  assert.equal(attempts,5);assert.equal(fs.readFileSync(file,'utf8'),'old');const recovery=fs.readdirSync(root).find(name=>name.includes('.pending-'));assert.equal(fs.readFileSync(path.join(root,recovery),'utf8'),'new');
  atomicWrite(file,'newest');assert.equal(fs.readFileSync(file,'utf8'),'newest');assert.deepEqual(fs.readdirSync(root),['talby.json']);
});
test('a partial disk-full write cannot replace the existing profile or claim a complete recovery',t=>{
  const {root,file}=fixture(t);fs.writeFileSync(file,'old');
  assert.throws(()=>atomicWrite(file,'new',{io:{...fs,writeFileSync:()=>{throw Object.assign(new Error('ENOSPC private path'),{code:'ENOSPC'});}}}),error=>error.code==='PERSISTENCE_UNAVAILABLE'&&!error.recoveryAvailable&&!error.message.includes('private path'));
  assert.equal(fs.readFileSync(file,'utf8'),'old');assert.deepEqual(fs.readdirSync(root),['talby.json']);
});
