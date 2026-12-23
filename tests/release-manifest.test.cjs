'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {manifest}=require('../scripts/release-manifest.cjs');
test('the download manifest is filled from the real installer, never by hand',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'talby-manifest-')),file=path.join(dir,'Talby-Setup-1.0.0-rc.47-dev.24.exe');
  const data=Buffer.alloc(2e6,1);data.write('MZ');fs.writeFileSync(file,data);
  const url='https://downloads.example/1.0.0-rc.47-dev.24/Talby-Setup-1.0.0-rc.47-dev.24.exe';
  const made=manifest(file,url,{date:'2026-12-23'});
  assert.equal(made.status,'available');assert.equal(made.pending,null);assert.equal(made.release.signed,false);
  assert.equal(made.notes.version,'1.0.0-rc.47-dev.24');assert.ok(made.notes.items.length&&made.requirements.length,'the page keeps its notes and requirements');
  assert.deepEqual(made.release.artifacts[0],{kind:'installer',arch:'x64',file:path.basename(file),url,bytes:2e6,sha256:crypto.createHash('sha256').update(data).digest('hex')});
  assert.equal(manifest(file,url,{publisher:'Talby'}).release.signed,true);
  assert.throws(()=>manifest(file,'https://downloads.example/latest.exe'),/with 1\.0\.0-rc\.47-dev\.24 in it/);
  assert.throws(()=>manifest(path.join(dir,'setup.exe'),url),/Talby-Setup/);
});
