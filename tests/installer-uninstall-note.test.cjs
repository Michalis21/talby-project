'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const fs=require('fs');const path=require('path');
const root=path.join(__dirname,'..');
const pkg=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
test('installer includes the uninstall note and keeps user data',()=>{
  assert.equal(pkg.build.nsis.include,'scripts/nsis/installer.nsh');
  assert.equal(pkg.build.nsis.deleteAppDataOnUninstall,false);
  const nsh=fs.readFileSync(path.join(root,'scripts/nsis/installer.nsh'),'utf8');
  assert.match(nsh,/!macro customUnInstall/);
  assert.match(nsh,/\$\{ifNot\} \$\{isUpdated\}/,'note must not show during automatic updates');
  assert.match(nsh,/IfSilent/,'silent uninstalls must not show a dialog');
  assert.match(nsh,/were kept/);
  assert.doesNotMatch(nsh,/RMDir|Delete /,'uninstall note must never delete files');
});
test('DPI check is wired as a script',()=>{
  assert.equal(pkg.scripts['check:electron-dpi'],'node scripts/electron-dpi-check.cjs');
  assert.ok(fs.existsSync(path.join(root,'scripts/electron-dpi-check.cjs')));
});
