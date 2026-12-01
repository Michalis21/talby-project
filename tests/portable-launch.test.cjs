'use strict';
// Release blocker (28 Nov): every launch of the portable exe unpacked into the same %TEMP% folder, and a
// second launch deleted the running copy's helpers. Each launch must unpack into its own folder.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
test('portable builds unpack per launch with the pinned electron-builder semantics',()=>{
  const pkg=require('../package.json');
  assert.equal(pkg.build.portable.unpackDirName,true);
  // electron-builder 26.18.0 sets a fixed per-build folder for a string or a falsy value (false included, despite
  // its docs) and only `true` leaves $PLUGINSDIR, which is unique to each launch. Re-check if the builder changes.
  const target=path.join(__dirname,'..','node_modules','app-builder-lib','out','targets','nsis','NsisTarget.js');
  if(!fs.existsSync(target))return;
  const source=fs.readFileSync(target,'utf8');
  assert.match(source,/if \(typeof unpackDirName === "string" \|\| !unpackDirName\) \{\s*defines\.UNPACK_DIR_NAME = unpackDirName \|\| \(0, builder_util_1\.generateKsuid\)\(\);/);
  const condition=u=>typeof u==='string'||!u;assert.equal(condition(true),false);assert.equal(condition(false),true);
});
test('missing helper files say "restart Talby" instead of a verification error',async()=>{
  const {WindowsApps,RESOURCES_MISSING}=require('../src/core/windows-apps.cjs');
  const apps=new WindowsApps({resources:path.join(__dirname,'no-such-folder'),platform:'win32'});
  await assert.rejects(apps.packet({target:'notepad',action:'launch'}),e=>e.message===RESOURCES_MISSING);
  assert.match(RESOURCES_MISSING,/Quit Talby from the tray icon and start it again/);
  const main=fs.readFileSync(path.join(__dirname,'..','src','main.cjs'),'utf8');assert.match(main,/checkProgramFiles/);
});
