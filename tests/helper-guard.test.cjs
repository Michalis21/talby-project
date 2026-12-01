'use strict';
// A Windows helper changed in source but not recompiled must stop the build, not ship broken.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {makeTempDir,removeTempDir}=require('../scripts/safe-temp.cjs');
const {stale}=require('../scripts/helper-guard.cjs');
const entry=(p,b)=>({path:p,bytes:b.length,sha256:crypto.createHash('sha256').update(b).digest('hex')});
test('helpers that match their manifest pass; a changed source or missing exe is refused with the fix',t=>{
  const root=makeTempDir('helpers');t.after(()=>removeTempDir(root));
  fs.mkdirSync(path.join(root,'src'));fs.mkdirSync(path.join(root,'desktop','native-host'),{recursive:true});
  const cs=Buffer.from('class A{}'),exe=Buffer.from('MZ...');
  fs.writeFileSync(path.join(root,'desktop','native-host','TalbyDesktopHost.cs'),cs);fs.writeFileSync(path.join(root,'desktop','native-host','TalbyDesktopHost.exe'),exe);
  fs.writeFileSync(path.join(root,'src','desktop-host-manifest.json'),JSON.stringify({files:[entry('native-host/TalbyDesktopHost.cs',cs),entry('native-host/TalbyDesktopHost.exe',exe)]}));
  assert.deepEqual(stale(root),[]);
  fs.writeFileSync(path.join(root,'desktop','native-host','TalbyDesktopHost.cs'),'class B{}');
  assert.match(stale(root)[0],/TalbyDesktopHost\.cs does not match.*npm run build:desktop-host on Windows/);
  fs.rmSync(path.join(root,'desktop','native-host','TalbyDesktopHost.exe'));
  assert.ok(stale(root).some(p=>/TalbyDesktopHost\.exe is missing/.test(p)));
});
test('every packaging script runs the helper guard before building',()=>{
  const s=require('../package.json').scripts;
  for(const k of ['predist','prebuild','dist:installer','dist:portable','dist:offline'])assert.match(s[k],/node scripts\/helper-guard\.cjs && /,k);
});
