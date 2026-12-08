'use strict';
// PKG-007: every release download gets a SHA-256 line people can check with sha256sum or Get-FileHash.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {makeTempDir,removeTempDir}=require('../scripts/safe-temp.cjs');
const {write,verify,NAME}=require('../scripts/release-checksums.cjs');

test('checksums cover the release downloads only and verify again',async t=>{
  const dir=makeTempDir('sums');t.after(()=>removeTempDir(dir));
  const setup=crypto.randomBytes(5000);
  fs.writeFileSync(path.join(dir,'Talby-Setup-1.0.0.exe'),setup);
  fs.writeFileSync(path.join(dir,'latest.json'),'{}');
  fs.writeFileSync(path.join(dir,'Talby-1.0.0-Windows.exe'),'portable');
  fs.writeFileSync(path.join(dir,'builder-debug.yml'),'x');
  const lines=await write(dir);
  assert.equal(lines.length,2);
  assert.equal(lines[1],`${crypto.createHash('sha256').update(setup).digest('hex')}  Talby-Setup-1.0.0.exe`);
  assert.match(fs.readFileSync(path.join(dir,NAME),'utf8'),/^[0-9a-f]{64} {2}Talby-1\.0\.0-Windows\.exe\n/);
  assert.deepEqual((await verify(dir)).map(r=>r.ok),[true,true]);
});

test('a changed, missing or smuggled file fails verification',async t=>{
  const dir=makeTempDir('sums');t.after(()=>removeTempDir(dir));
  fs.writeFileSync(path.join(dir,'Talby-Setup-1.0.0.exe'),'a');
  fs.writeFileSync(path.join(dir,'Talby-1.0.0-Windows.exe'),'b');
  await write(dir);
  fs.writeFileSync(path.join(dir,'Talby-Setup-1.0.0.exe'),'tampered');
  fs.rmSync(path.join(dir,'Talby-1.0.0-Windows.exe'));
  fs.appendFileSync(path.join(dir,NAME),`${'0'.repeat(64)}  ../outside.exe\n`);
  const r=await verify(dir);
  assert.deepEqual(r.map(x=>x.reason),['missing','checksum differs','not a plain file name']);
});

test('an empty release folder is an error, not an empty checksum file',async t=>{
  const dir=makeTempDir('sums');t.after(()=>removeTempDir(dir));
  await assert.rejects(write(dir),/No release files/);
  assert.equal(fs.existsSync(path.join(dir,NAME)),false);
});
