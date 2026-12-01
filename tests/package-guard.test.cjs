'use strict';
// Release guard: test leftovers (links, work\tmp, safe-temp folders) never reach an installer.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {makeTempDir,removeTempDir,MARKER}=require('../scripts/safe-temp.cjs'),{findLeftovers,assertPackageSourcesClean}=require('../scripts/package-guard.cjs');
test('work\\tmp, safe-temp folders and links under package sources stop the build; clean sources pass',t=>{
  const root=makeTempDir('package-guard');t.after(()=>removeTempDir(root));
  fs.mkdirSync(path.join(root,'.local-ai','runtime'),{recursive:true});fs.writeFileSync(path.join(root,'.local-ai','runtime','llama.exe'),'x');
  fs.mkdirSync(path.join(root,'src'));fs.writeFileSync(path.join(root,'src','main.cjs'),'');
  assert.deepEqual(findLeftovers(root),[]);assert.equal(assertPackageSourcesClean(root),true);
  fs.mkdirSync(path.join(root,'.local-ai','work','tmp'),{recursive:true});
  const leftover=path.join(root,'audio','talby-folder-tests-AbC123');fs.mkdirSync(leftover,{recursive:true});fs.writeFileSync(path.join(leftover,MARKER),'t');
  fs.symlinkSync(path.join(root,'src'),path.join(root,'src','loop'),process.platform==='win32'?'junction':'dir');
  const found=findLeftovers(root).map(f=>f.why).sort();
  assert.deepEqual(found,['link','test temp folder','work\\tmp folder']);
  assert.throws(()=>assertPackageSourcesClean(root),e=>e.code==='TALBY_PACKAGE_LEFTOVERS'&&/\.local-ai/.test(e.message));
  fs.unlinkSync(path.join(root,'src','loop'));
});
test('build and dist run the package guard before sealing resources',()=>{
  const pkg=require('../package.json');
  for(const k of ['build','dist'])assert.match(pkg.scripts['pre'+k],/package-guard\.cjs.*seal-resources/);
  const runtime=pkg.build.extraResources.find(r=>r.from==='.local-ai/runtime');assert.ok(runtime.filter.includes('!**/work/**'));
});
