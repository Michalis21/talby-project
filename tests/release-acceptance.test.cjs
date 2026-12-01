'use strict';
const {makeTempDir,removeTempDir,copyTree}=require('../scripts/safe-temp.cjs');
const test=require('node:test'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {initialize,inspect,qualify}=require('../scripts/release-acceptance.cjs');
const {sourceDigest}=require('../src/core/build-identity.cjs');
const source=Array.from({length:24},(_,n)=>'# CHECKPOINT '+String(n).padStart(2,'0')+' — fixture\n- [ ] Required evidence '+n).join('\n');
const bytes=Buffer.from('actual fixed test evidence'),sha256=createHash('sha256').update(bytes).digest('hex');
function reviewed(){const ledger=initialize(source);ledger.sourceDigest='a'.repeat(64);ledger.artifactSha256='b'.repeat(64);for(const item of [...ledger.items,...ledger.supplemental]){item.status='PASS';item.issue='';item.evidence=[{file:'verification/test.json',sha256,explanation:'Controlled positive fixture for the evidence integrity validator, not product acceptance.'}];}return ledger;}
test('new or partially reviewed checklists cannot pass publication',()=>{const ledger=initialize(source);assert.equal(inspect(ledger,source,()=>bytes).ready,false);assert.equal(ledger.items.every(item=>item.status==='FAIL'),true);});
test('deleting, altering or omitting a mandatory checkbox cannot make the gate green',()=>{
  for(const mutate of [ledger=>ledger.items.pop(),ledger=>ledger.items[0].requirement='Easier replacement',ledger=>ledger.items.reverse(),ledger=>ledger.checklistSha256='c'.repeat(64)]){const ledger=reviewed();mutate(ledger);assert.equal(inspect(ledger,source,()=>bytes).ready,false);}
});
test('changed evidence, unsupported statuses and unjustified exclusions fail closed',()=>{
  for(const mutate of [ledger=>ledger.items[0].evidence=[],ledger=>ledger.items[0].status='almost passed',ledger=>{ledger.items[0].status='N/A';ledger.items[0].issue='';},ledger=>ledger.items[0].status='BLOCKED']){const ledger=reviewed();mutate(ledger);assert.equal(inspect(ledger,source,()=>bytes).ready,false);}
  assert.equal(inspect(reviewed(),source,()=>Buffer.from('changed after signoff')).ready,false);
  assert.equal(inspect(reviewed(),source,()=>{throw new Error('missing');}).ready,false);
});
test('complete controlled review passes only with matching evidence and final artifact identities',()=>{
  const ledger=reviewed();assert.equal(inspect(ledger,source,()=>bytes).ready,true);ledger.artifactSha256=null;assert.equal(inspect(ledger,source,()=>bytes).ready,false);
});
test('the additional human latency requirement cannot disappear, be rewritten or be excluded',()=>{
  for(const mutate of [ledger=>delete ledger.supplemental,ledger=>ledger.supplemental=[],ledger=>ledger.supplemental[0].requirement='A less demanding check',ledger=>ledger.supplemental[0].status='N/A',ledger=>ledger.supplemental[0].evidence=[]]){const ledger=reviewed();mutate(ledger);assert.equal(inspect(ledger,source,()=>bytes).ready,false);}
});

function candidateFixture(t){
  const temp=makeTempDir('release-test'),root=path.join(temp,'candidate');fs.mkdirSync(root);
  t.after(()=>removeTempDir(temp));
  function write(relative,content){
    const target=path.join(root,relative);
    fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.writeFileSync(target,typeof content==='string'||Buffer.isBuffer(content)?content:JSON.stringify(content));
  }
  const hash=file=>createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex');
  const entry=file=>({file,sha256:hash(file),matches:true});
  write('package.json',{version:'1.0.0'});
  write('src/main.cjs','desktop source');
  write('src/browser-resources.json',{files:[{path:'extension.js'}]});
  write('src/desktop-host-manifest.json',{files:[{path:'host.exe'}]});
  write('audio/worker.py','audio source');
  write('browser/extension.js','browser source');
  write('desktop/host.exe','desktop source');
  write('candidate/Talby.exe','portable launcher fixture');
  write('package/app.asar','packed app fixture');
  write('verification/test.json',bytes);
  const currentSource=sourceDigest(path.join(root,'src'));
  const bundle={version:'1.0.0',resources:path.join(root,'package'),sourceDigest:currentSource,metadataMatches:true,mismatches:[],files:3,audioFiles:1,browserFiles:1,desktopFiles:1,
    checked:['src/main.cjs','src/browser-resources.json','src/desktop-host-manifest.json'].map(entry),audio:[entry('audio/worker.py')],browser:[entry('browser/extension.js')],desktop:[entry('desktop/host.exe')]};
  const artifact='candidate/Talby.exe',bundleFile='verification/source-bundle-1.0.0.json',portableFile='verification/portable-commands-1.0.0.json';
  const ledger=reviewed();
  ledger.sourceDigest=currentSource;
  ledger.artifactSha256=hash(artifact);
  write('docs/release-1.0/master-acceptance-checklist.md',source);
  write('docs/release-1.0/acceptance-ledger.json',ledger);
  const appAsarSha256=hash('package/app.asar');
  const portable={version:'1.0.0',sourceDigest:currentSource,finalSourceDigest:currentSource,checks:[{passed:true}],errors:[],portable:{qualified:true,exitCode:0,
    sha256:hash(artifact),bytes:fs.statSync(path.join(root,artifact)).size,extracted:{appAsarSha256,files:[{file:'app.asar',sha256:appAsarSha256},...bundle.audio,...bundle.browser,...bundle.desktop]}}};
  write(bundleFile,bundle);
  write(portableFile,portable);
  return {artifact,bundleFile,portableFile,portable,ledger,write,qualify:()=>qualify(root,{artifact,bundleFile})};
}

test('qualification binds the reviewed ledger to the actual artifact and current source bundle',async t=>{
  const fixture=candidateFixture(t);
  const result=await fixture.qualify();
  assert.equal(result.ready,true);
  assert.equal(result.sourceDigest,fixture.ledger.sourceDigest);
  assert.equal(result.artifactSha256,fixture.ledger.artifactSha256);
  fixture.ledger.artifactSha256='d'.repeat(64);
  fixture.write('docs/release-1.0/acceptance-ledger.json',fixture.ledger);
  assert.match((await fixture.qualify()).errors.join('\n'),/different artifact/);
});

test('qualification rejects changed executable, source or bundle resources and prerelease sources',async t=>{
  for(const [file,replacement,message] of [
    ['candidate/Talby.exe','different executable',/exact candidate/],
    ['src/main.cjs','different source',/current source bytes/],
    ['audio/worker.py','different worker',/current sources/],
    ['package/app.asar','different archive',/verified source bundle resources/],
    ['package.json',{version:'1.0.0-rc.1'},/requires a 1.0.0 source tree/]
  ])await t.test(file,async subtest=>{
    const fixture=candidateFixture(subtest);
    fixture.write(file,replacement);
    await assert.rejects(fixture.qualify(),message);
  });
});

test('qualification rejects a same-version report without matching portable extraction evidence',async t=>{
  const fixture=candidateFixture(t);
  fixture.portable.portable.extracted.files.pop();
  fixture.write(fixture.portableFile,fixture.portable);
  await assert.rejects(fixture.qualify(),/verified source bundle resources/);
});
