'use strict';
// Ship-blocker guard: no test or check script may delete a folder tree except through
// scripts/safe-temp.cjs, and that helper refuses anything it did not create.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {makeTempDir,removeTempDir,copyTree,isLink}=require('../scripts/safe-temp.cjs');
const {findEscapingLinks,assertPackageClean}=require('../scripts/link-guard.cjs');
const {spawnSync}=require('node:child_process');
const ROOT=path.resolve(__dirname,'..');
const unsafe=e=>e.code==='TALBY_UNSAFE_DELETE';

test('removeTempDir refuses every path it did not create',()=>{
  const outside=fs.mkdtempSync(path.join(os.tmpdir(),'talby-not-owned-'));
  try{
    for(const target of ['', ' ', '.', '..', '../..', '..\\..\\..', 'relative/dir', undefined, null, 42,
      process.cwd(), ROOT, path.dirname(ROOT), path.resolve(ROOT,'../../..'), os.homedir(), os.tmpdir(), path.parse(process.cwd()).root,
      outside, path.join(outside,'..',path.basename(outside)), path.join(os.tmpdir(),'talby-never-made')])
      assert.throws(()=>removeTempDir(target),unsafe,String(target));
    assert.ok(fs.existsSync(outside),'a folder that was not made by makeTempDir is never deleted');
  }finally{fs.rmdirSync(outside);}
});

test('removeTempDir deletes its own folder but never follows a link or junction out of it',()=>{
  const victim=makeTempDir('victim'),keep=path.join(victim,'keep.txt');fs.writeFileSync(keep,'must survive');fs.mkdirSync(path.join(victim,'sub'));fs.writeFileSync(path.join(victim,'sub','deep.txt'),'must survive');
  const dir=makeTempDir('owned');fs.mkdirSync(path.join(dir,'a','b'),{recursive:true});fs.writeFileSync(path.join(dir,'a','b','file.txt'),'x');
  let linked=false;
  try{fs.symlinkSync(victim,path.join(dir,'a','to-victim'),process.platform==='win32'?'junction':'dir');linked=true;}catch(error){if(!['EPERM','EACCES'].includes(error.code))throw error;}
  try{fs.symlinkSync(keep,path.join(dir,'file-link'));}catch{}
  if(linked)assert.equal(isLink(path.join(dir,'a','to-victim')),true);
  assert.equal(removeTempDir(dir),true);
  assert.equal(fs.existsSync(dir),false);
  assert.equal(fs.readFileSync(keep,'utf8'),'must survive');
  assert.equal(fs.readFileSync(path.join(victim,'sub','deep.txt'),'utf8'),'must survive');
  assert.throws(()=>removeTempDir(dir),unsafe,'a second call is refused because the record is gone');
  removeTempDir(victim);
});

test('a folder whose owner marker was replaced is refused, and a parent that holds the package is refused',()=>{
  const dir=makeTempDir('marker');fs.writeFileSync(path.join(dir,'.talby-temp-owner'),'someone else');
  assert.throws(()=>removeTempDir(dir),unsafe);assert.ok(fs.existsSync(dir));
  for(const parent of [path.dirname(ROOT),path.resolve(ROOT,'../../..'),path.parse(ROOT).root,os.homedir(),'relative'])assert.throws(()=>makeTempDir('x',{parent}),unsafe,parent);
  fs.unlinkSync(path.join(dir,'.talby-temp-owner'));fs.rmdirSync(dir);
});

test('copyTree skips links and junctions instead of copying what they point at',()=>{
  const from=makeTempDir('copy-from'),to=makeTempDir('copy-to'),victim=makeTempDir('copy-victim');
  try{
    fs.writeFileSync(path.join(from,'a.txt'),'a');fs.mkdirSync(path.join(from,'src'));fs.writeFileSync(path.join(from,'src','b.txt'),'b');fs.writeFileSync(path.join(victim,'secret.txt'),'s');
    try{fs.symlinkSync(victim,path.join(from,'src','outside'),process.platform==='win32'?'junction':'dir');}catch{}
    const out=path.join(to,'app');fs.mkdirSync(out);copyTree(from,out,{skip:new Set(['.talby-temp-owner'])});
    assert.equal(fs.readFileSync(path.join(out,'src','b.txt'),'utf8'),'b');assert.equal(fs.existsSync(path.join(out,'src','outside')),false);
  }finally{removeTempDir(from);removeTempDir(to);removeTempDir(victim);}
});

test('no test or check script deletes a folder tree except through safe-temp',()=>{
  const offenders=[];
  for(const dir of ['tests','scripts','scripts/benchmark']){
    const abs=path.join(ROOT,dir);if(!fs.existsSync(abs))continue;
    for(const name of fs.readdirSync(abs)){
      if(!/\.(c?js|mjs)$/.test(name)||name==='safe-temp.cjs'||name==='safe-temp.test.cjs')continue;
      const text=fs.readFileSync(path.join(abs,name),'utf8');
      // Node calls anywhere; shell forms only in scripts, because tests quote "rm -rf /" as a request Talby must refuse.
      if(/\brm(?:Sync)?\s*\([^)]*recursive|rmdir(?:Sync)?\s*\([^)]*recursive|\brimraf\b|cpSync\s*\(|\bfs\.cp\s*\(/.test(text)||dir!=='tests'&&/Remove-Item[^\n]*-Recurse|\brd\s+\/s|\brmdir\s+\/s|rm\s+-rf/i.test(text))offenders.push(dir+'/'+name);
    }
  }
  assert.deepEqual(offenders,[]);
});

const linkType=process.platform==='win32'?'junction':'dir';
function tryLink(target,at){try{fs.symlinkSync(target,at,linkType);return true;}catch(error){if(['EPERM','EACCES'].includes(error.code))return false;throw error;}}

test('the link guard finds links and junctions that point outside the package, and only those',t=>{
  const temp=makeTempDir('link-guard');t.after(()=>removeTempDir(temp));
  const pkg=path.join(temp,'Talby'),outside=path.join(temp,'repo');fs.mkdirSync(path.join(pkg,'src','deep'),{recursive:true});fs.mkdirSync(path.join(pkg,'node_modules','pkg'),{recursive:true});fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside,'precious.txt'),'keep');
  assert.deepEqual(findEscapingLinks(pkg),[]);
  if(!tryLink(path.join(pkg,'src'),path.join(pkg,'src-alias')))return t.skip('links unavailable');
  assert.deepEqual(findEscapingLinks(pkg),[],'a link inside the package is allowed');
  tryLink(outside,path.join(pkg,'node_modules','pkg','linked'));
  assert.deepEqual(findEscapingLinks(pkg),[],'npm-managed node_modules contents are not walked');
  tryLink(outside,path.join(pkg,'.voice-model'));tryLink(outside,path.join(pkg,'src','deep','.local-ai'));
  assert.deepEqual(findEscapingLinks(pkg).map(x=>x.link.split(path.sep).join('/')).sort(),['.voice-model','src/deep/.local-ai']);
  assert.throws(()=>assertPackageClean(pkg),e=>e.code==='TALBY_ESCAPING_LINK'&&/\.voice-model/.test(e.message));
  const pkg2=path.join(temp,'Talby2');fs.mkdirSync(pkg2);tryLink(outside,path.join(pkg2,'node_modules'));
  assert.equal(findEscapingLinks(pkg2).length,1,'a node_modules that is itself a link out is refused');
  assert.equal(fs.readFileSync(path.join(outside,'precious.txt'),'utf8'),'keep');
});

test('tests and scripts refuse to start in a package with an escaping link',t=>{
  const temp=makeTempDir('link-start');t.after(()=>removeTempDir(temp));
  const pkg=path.join(temp,'Talby'),outside=path.join(temp,'repo');fs.mkdirSync(path.join(pkg,'scripts'),{recursive:true});fs.mkdirSync(outside);
  fs.copyFileSync(path.join(ROOT,'scripts','link-guard.cjs'),path.join(pkg,'scripts','link-guard.cjs'));
  const run=()=>spawnSync(process.execPath,['--require',path.join(pkg,'scripts','link-guard.cjs'),'-e','console.log("ran")'],{encoding:'utf8'});
  let r=run();assert.equal(r.status,0);assert.match(r.stdout,/ran/);
  if(!tryLink(outside,path.join(pkg,'.voice-runtime')))return t.skip('links unavailable');
  r=run();assert.equal(r.status,1);assert.doesNotMatch(r.stdout,/ran/);assert.match(r.stderr,/links that point outside/);
});

test('this package is clean, npm test preloads the guard, and every script that copies, moves or deletes files checks it first',()=>{
  assert.deepEqual(findEscapingLinks(ROOT),[]);
  assert.match(JSON.parse(fs.readFileSync(path.join(ROOT,'package.json'),'utf8')).scripts.test,/--require \.\/scripts\/link-guard\.cjs/);
  const missing=[];
  for(const dir of ['scripts','scripts/benchmark']){
    for(const name of fs.readdirSync(path.join(ROOT,dir))){
      if(!name.endsWith('.cjs')||['safe-temp.cjs','link-guard.cjs','trial-log.cjs'].includes(name))continue;
      const text=fs.readFileSync(path.join(ROOT,dir,name),'utf8');
      // Every script that copies, moves or deletes files must check for escaping links first.
      const touches=/\b(?:rm|rmSync|rmdir|rmdirSync|unlink|unlinkSync|rename|renameSync|copyFile|copyFileSync|cp|cpSync|copyTree|removeTempDir|makeTempDir)\s*\(/.test(text);
      if(touches&&!/require\('\.\.?\/(?:\.\.\/)?link-guard\.cjs'\)\.assertPackageClean\(\)/.test(text))missing.push(dir+'/'+name);
    }
  }
  assert.deepEqual(missing,[]);
  assert.match(fs.readFileSync(path.join(ROOT,'audio','conftest.py'),'utf8'),/escaping_links/);
});
test('a relative or in-package TEMP is refused with one clear message',t=>{
  const os=require('node:os'),path=require('node:path'),original=os.tmpdir;
  t.after(()=>{os.tmpdir=original;});
  const {makeTempDir}=require('../scripts/safe-temp.cjs');
  os.tmpdir=()=>path.join('node_modules','work','tmp');
  assert.throws(()=>makeTempDir('relative'),e=>e.code==='TALBY_TEMP_RELATIVE'&&/absolute folder outside the Talby folder/.test(e.message));
  os.tmpdir=()=>path.resolve(__dirname,'..');
  assert.throws(()=>makeTempDir('inside'),e=>e.code==='TALBY_TEMP_INSIDE_PACKAGE');
});
