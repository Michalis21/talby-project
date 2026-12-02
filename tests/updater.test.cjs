'use strict';
// Automatic updates (plan item 14): signed, hash-checked, newer-only, off until the owner configures them.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {makeTempDir,removeTempDir}=require('../scripts/safe-temp.cjs');
const {Updater,compareVersions,signedPayload}=require('../src/core/updater.cjs');
const {keygen,sign}=require('../scripts/release-update.cjs');

const FEED='https://updates.example.test/talby/';
function keys(){const {publicKey,privateKey}=crypto.generateKeyPairSync('ed25519');return {privateKey,raw:publicKey.export({type:'spki',format:'der'}).subarray(-32).toString('base64')};}
function release({privateKey,version='1.0.1',bytes=crypto.randomBytes(1024*1024+77),file='Talby-Setup-1.0.1.exe',tamper}={}){
  const m={schema:1,version,file,size:bytes.length,sha512:crypto.createHash('sha512').update(bytes).digest('base64'),releaseDate:'2026-11-29T00:00:00.000Z'};
  m.signature=crypto.sign(null,Buffer.from(signedPayload(m)),privateKey).toString('base64');
  if(tamper)tamper(m);
  return {manifest:m,bytes};
}
function fakeFetch(routes,calls=[]){return async url=>{calls.push(url);const body=routes[url];if(body===undefined)return new Response('missing',{status:404});return new Response(body,{status:200,headers:typeof body==='string'?{}:{'content-length':String(body.length)}});};}
function setup(t,{installed=true,feedUrl=FEED,key,routes={},spawned=[]}={}){
  const dir=makeTempDir('updates');t.after(()=>removeTempDir(dir));
  const k=key||keys();
  const u=new Updater({config:{updates:{feedUrl,publicKey:k.raw}},currentVersion:'1.0.0',dir:path.join(dir,'updates'),installed,fetchImpl:fakeFetch(routes),
    spawnImpl:(file,args,opts)=>{spawned.push({file,args,opts});return {unref(){}};}});
  return {u,dir,k,spawned};
}

test('versions compare by semantic version rules, prereleases included',()=>{
  assert.equal(compareVersions('1.0.0-rc.47-dev.10','1.0.0-rc.47-dev.9'),1);
  assert.equal(compareVersions('1.0.0','1.0.0-rc.47-dev.10'),1);
  assert.equal(compareVersions('1.0.0-rc.47','1.0.0-rc.47-dev.1'),-1);
  assert.equal(compareVersions('1.2.0','1.10.0'),-1);
  assert.equal(compareVersions('2.0.0','2.0.0'),0);
});

test('updates stay off for the portable exe, dev runs, and without an https address and key',t=>{
  assert.equal(setup(t,{installed:false}).u.enabled,false);
  assert.match(setup(t,{installed:false}).u.offReason,/installed version/);
  const none=new Updater({config:{},currentVersion:'1.0.0',dir:'/nowhere',installed:true});
  assert.equal(none.enabled,false);assert.match(none.offReason,/signed update service/);
  const http=new Updater({config:{updates:{feedUrl:'http://x.test/',publicKey:keys().raw}},currentVersion:'1.0.0',dir:'/nowhere',installed:true});
  assert.equal(http.enabled,false);assert.match(http.offReason,/https/);
  const shipped=JSON.parse(fs.readFileSync(path.join(__dirname,'..','src','release-config.json'),'utf8'));
  assert.equal(shipped.updates.feedUrl,null,'a checkout must never update from anywhere until the owner sets it');
  assert.equal(shipped.updates.publicKey,null);
});

test('a signed newer release downloads, verifies and installs silently into the same folder',async t=>{
  const k=keys(),{manifest,bytes}=release({privateKey:k.privateKey});
  const routes={[FEED+'latest.json']:JSON.stringify(manifest),[FEED+manifest.file]:bytes};
  const spawned=[],{u}=setup(t,{key:k,routes,spawned});
  const status=await u.check();
  assert.equal(status.state,'ready',status.error);assert.equal(status.ready.version,'1.0.1');
  assert.ok(fs.existsSync(path.join(u.dir,manifest.file)));assert.equal(fs.existsSync(path.join(u.dir,manifest.file+'.partial')),false);
  await u.install({restart:true});
  assert.equal(spawned.length,1);assert.equal(spawned[0].file,path.join(u.dir,manifest.file));
  assert.deepEqual(spawned[0].args,['/S','--updated','--force-run']);assert.equal(spawned[0].opts.shell,false);
});

test('a bad signature, a tampered field, an older version or a foreign key is ignored',async t=>{
  const k=keys();
  for(const [label,tamper] of [['size',m=>{m.size+=1;}],['file',m=>{m.file='Other.exe';}],['version',m=>{m.version='9.9.9';}],['signature',m=>{m.signature=Buffer.alloc(64).toString('base64');}]]){
    const {manifest,bytes}=release({privateKey:k.privateKey,tamper});
    const spawned=[],{u}=setup(t,{key:k,routes:{[FEED+'latest.json']:JSON.stringify(manifest),[FEED+manifest.file]:bytes},spawned});
    const s=await u.check();assert.equal(s.state,'error',label);assert.equal(s.ready,null);assert.equal(spawned.length,0);
  }
  const other=keys(),{manifest}=release({privateKey:other.privateKey});
  assert.match((await setup(t,{key:k,routes:{[FEED+'latest.json']:JSON.stringify(manifest)}}).u.check()).error,/signature/);
  const old=release({privateKey:k.privateKey,version:'0.9.0'});
  assert.equal((await setup(t,{key:k,routes:{[FEED+'latest.json']:JSON.stringify(old.manifest)}}).u.check()).state,'current');
  const same=release({privateKey:k.privateKey,version:'1.0.0'});
  assert.equal((await setup(t,{key:k,routes:{[FEED+'latest.json']:JSON.stringify(same.manifest)}}).u.check()).state,'current');
});

test('a download that does not match the signed checksum is deleted and never run',async t=>{
  const k=keys(),{manifest}=release({privateKey:k.privateKey});
  const wrong=crypto.randomBytes(manifest.size);
  const spawned=[],{u}=setup(t,{key:k,routes:{[FEED+'latest.json']:JSON.stringify(manifest),[FEED+manifest.file]:wrong},spawned});
  const s=await u.check();
  assert.equal(s.state,'error');assert.match(s.error,/checksum/);
  assert.deepEqual(fs.readdirSync(u.dir).filter(n=>n.endsWith('.exe')||n.endsWith('.partial')),[]);
  await assert.rejects(u.install(),/No update is ready/);assert.equal(spawned.length,0);
});

test('an installer changed on disk after download is not run',async t=>{
  const k=keys(),{manifest,bytes}=release({privateKey:k.privateKey});
  const spawned=[],{u}=setup(t,{key:k,routes:{[FEED+'latest.json']:JSON.stringify(manifest),[FEED+manifest.file]:bytes},spawned});
  assert.equal((await u.check()).state,'ready');
  fs.appendFileSync(path.join(u.dir,manifest.file),'x');
  await assert.rejects(u.install(),/changed on disk/);assert.equal(spawned.length,0);
});

test('with automatic download off, Talby only reports the update; the choice is remembered',async t=>{
  const k=keys(),{manifest,bytes}=release({privateKey:k.privateKey});
  const {u}=setup(t,{key:k,routes:{[FEED+'latest.json']:JSON.stringify(manifest),[FEED+manifest.file]:bytes}});
  u.setAuto(false);
  assert.equal((await u.check()).state,'available');
  assert.equal(new Updater({config:{updates:{feedUrl:FEED,publicKey:k.raw}},currentVersion:'1.0.0',dir:u.dir,installed:true}).auto,false);
  assert.equal((await u.download()).state,'ready');
});

test('cleanup removes only Talby\'s own old installers in its own updates folder',async t=>{
  const k=keys(),{manifest,bytes}=release({privateKey:k.privateKey});
  const {u}=setup(t,{key:k,routes:{[FEED+'latest.json']:JSON.stringify(manifest),[FEED+manifest.file]:bytes}});
  u.ensureDir();
  fs.writeFileSync(path.join(u.dir,'Talby-Setup-0.9.exe'),'old');fs.writeFileSync(path.join(u.dir,'notes.txt'),'keep');
  await u.check();
  const left=fs.readdirSync(u.dir).sort();
  assert.ok(left.includes(manifest.file));assert.ok(left.includes('notes.txt'));assert.ok(!left.includes('Talby-Setup-0.9.exe'));
});

test('the release tool keeps the private key outside the source and signs what Talby verifies',async t=>{
  const dir=makeTempDir('release-keys');t.after(()=>removeTempDir(dir));
  assert.throws(()=>keygen(path.join(__dirname,'..','keys')),/outside the Talby source/);
  const {file,publicKey}=keygen(path.join(dir,'keys'));
  assert.throws(()=>keygen(path.join(dir,'keys')),/will not replace/);
  const exe=path.join(dir,'Talby-Setup-1.0.1.exe');const bytes=crypto.randomBytes(1024*1024+5);fs.writeFileSync(exe,bytes);
  const {manifest}=await sign({key:file,installer:exe,version:'1.0.1'});
  const routes={[FEED+'latest.json']:JSON.stringify(manifest),[FEED+manifest.file]:bytes};
  const {u}=setup(t,{key:{raw:publicKey},routes});
  assert.equal((await u.check()).state,'ready');
});

test('main wires updates to the installed build only and installs a ready update on quit',()=>{
  const main=fs.readFileSync(path.join(__dirname,'..','src','main.cjs'),'utf8');
  assert.match(main,/installed:!smokeMode&&installKind\(\)==='installed'/);
  assert.match(main,/Uninstall Talby\.exe/);
  assert.match(main,/updater\?\.enabled&&updater\.state==='ready'&&updater\.auto\?updater\.install\(\{restart:false\}\)/);
  assert.match(main,/handle\('updates',async\(action,event\)=>\{\s*if\(event\.sender!==main\.webContents\)/);
});

test('GitHub Releases on the public repository works as the free update address',()=>{
  const {feedBase,validateManifest}=require('../src/core/updater.cjs');
  const base=feedBase('https://github.com/Michalis21/talby-project/releases/latest/download/');
  assert.equal(base.href,'https://github.com/Michalis21/talby-project/releases/latest/download/');
  assert.equal(new URL('latest.json',base).href,'https://github.com/Michalis21/talby-project/releases/latest/download/latest.json');
  assert.throws(()=>feedBase('https://github.com/Michalis21/talby-project/releases?x=1'),/plain https/);
  assert.equal(typeof validateManifest,'function');
});
