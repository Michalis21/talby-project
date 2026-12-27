'use strict';
// SEC-009: secrets are stored only encrypted, never in plaintext, and saving fails
// plainly when Windows secure storage is unavailable.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {secureFile}=require('../src/core/secure-file.cjs');
const {makeTempDir,removeTempDir}=require('../scripts/safe-temp.cjs');
const fake=(available=true)=>({isAsyncEncryptionAvailable:async()=>available,
  encryptStringAsync:async t=>Buffer.concat([Buffer.from('v10'),Buffer.from(t).map(b=>b^0x5a)]),
  decryptStringAsync:async b=>({result:Buffer.from(b.subarray(3)).map(x=>x^0x5a).toString()})});
function dir(t){const d=makeTempDir('secure');t.after(()=>removeTempDir(d));return d;}
test('a saved session is encrypted on disk and reads back exactly',async t=>{
  const f=secureFile({file:path.join(dir(t),'account.enc'),safeStorage:fake()});
  const secret=JSON.stringify({access:'tok-123',refresh:'ref-456',email:'a@example.invalid'});
  await f.write(secret);const raw=fs.readFileSync(f.file);
  for(const part of ['tok-123','ref-456','a@example.invalid'])assert.ok(!raw.includes(Buffer.from(part)),part);
  assert.equal(await f.read(),secret);assert.ok(!fs.existsSync(f.file+'.tmp'),'no temporary copy is left');
  if(process.platform!=='win32')assert.equal(fs.statSync(f.file).mode&0o777,0o600);
});
test('without secure storage nothing is written and the message is plain',async t=>{
  const f=secureFile({file:path.join(dir(t),'account.enc'),safeStorage:fake(false),unavailable:'Secure account storage is unavailable on this computer, so sign-in was not saved.'});
  await assert.rejects(f.write('secret'),/sign-in was not saved/);assert.ok(!fs.existsSync(f.file));
});
test('an encryptor that returns the plaintext is refused',async t=>{
  const f=secureFile({file:path.join(dir(t),'k.enc'),safeStorage:{isAsyncEncryptionAvailable:async()=>true,encryptStringAsync:async t=>Buffer.from(t)}});
  await assert.rejects(f.write('gsk_abc'));assert.ok(!fs.existsSync(f.file));
});
test('signing out removes the file and any temporary copy; a missing file reads as signed out',async t=>{
  const f=secureFile({file:path.join(dir(t),'account.enc'),safeStorage:fake()});
  await f.write('x');fs.writeFileSync(f.file+'.tmp','left over');await f.write(null);
  assert.ok(!fs.existsSync(f.file)&&!fs.existsSync(f.file+'.tmp'));assert.equal(await f.read(),null);
});
test('the app stores the session and the free AI key only through secure files',()=>{
  const main=fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8');
  assert.match(main,/accountStore=secureFile\(\{file:sessionFile,safeStorage/);
  assert.match(main,/createAccounts\(\{store:secureFile\(\{file:[^}]*own-ai\.enc/);
  assert.doesNotMatch(main,/writeFileSync\([^)]*(?:sessionFile|free-ai\.enc)/);
});
