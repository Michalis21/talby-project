'use strict';
// r5.8: a second launch of the portable exe spent ~2 minutes unpacking 600 MB before Electron's single-instance
// lock handed off. The launcher now checks for a running Talby before unpacking. Also: Windows file and product
// versions must carry the dev build instead of 1.0.0.0.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {makeTempDir,removeTempDir}=require('../scripts/safe-temp.cjs');
const handoff=require('../scripts/portable-handoff-template.cjs');
const instance=require('../src/core/portable-instance.cjs');
const ROOT=path.join(__dirname,'..');
const SAMPLE='!include "common.nsh"\n!include "extractAppPackage.nsh"\n\nFunction .onInit\n  !ifndef SPLASH_IMAGE\n    SetSilent silent\n  !endif\n\n  !insertmacro check64BitAndSetRegView\nFunctionEnd\n\nSection\n\tExecWait "$INSTDIR\\${APP_EXECUTABLE_FILENAME} $R0" $0\nSectionEnd\n';
test('the handoff is added once, before unpacking, and re-applying changes nothing',()=>{
  const once=handoff.patchText(SAMPLE,'/x/portable-handoff.nsh');
  assert.ok(once.startsWith(handoff.MARK));
  assert.equal((once.match(/Call TalbyPortableHandoff/g)||[]).length,1);
  assert.ok(once.indexOf('Call TalbyPortableHandoff')<once.indexOf('Section'),'handoff runs in .onInit, before the unpack Section');
  assert.equal(handoff.patchText(once,'/x/portable-handoff.nsh'),once);
  const moved=handoff.patchText(once,'/y/portable-handoff.nsh');
  assert.match(moved,/!include "\/y\/portable-handoff\.nsh"/);assert.doesNotMatch(moved,/\/x\//);
  assert.equal((moved.match(/Call TalbyPortableHandoff/g)||[]).length,1);
  const crlf=handoff.patchText(SAMPLE.replace(/\n/g,'\r\n'),'/x/a.nsh');assert.match(crlf,/check64BitAndSetRegView\r\n  Call TalbyPortableHandoff\r\nFunctionEnd/);
});
test('an unknown template or an unsafe include path is refused instead of patched',()=>{
  assert.throws(()=>handoff.patchText(SAMPLE.replace('check64BitAndSetRegView','somethingElse'),'/x/a.nsh'),/template changed/);
  assert.throws(()=>handoff.patchText(SAMPLE.replace('ExecWait','Exec'),'/x/a.nsh'),/template changed/);
  assert.throws(()=>handoff.patchText(SAMPLE,'C:\\Talby$x\\a.nsh'),/\$, quotes/);
});
test('the installed electron-builder portable template accepts the patch (on a copy)',t=>{
  let template;try{template=handoff.templatePath();}catch{return;}
  if(!fs.existsSync(template))return;
  const dir=makeTempDir('handoff');t.after(()=>removeTempDir(dir));
  const copy=path.join(dir,'portable.nsi');fs.copyFileSync(template,copy);
  const before=fs.readFileSync(template,'utf8');
  assert.equal(handoff.apply({template:copy}).changed,!before.startsWith(handoff.MARK));
  assert.equal(handoff.apply({template:copy}).changed,false);
  assert.match(fs.readFileSync(copy,'utf8'),/!insertmacro check64BitAndSetRegView\r?\n  Call TalbyPortableHandoff/);
});
test('the launcher only hands off to a live process running the recorded exe, otherwise unpacks as before',()=>{
  const nsh=fs.readFileSync(handoff.includeFile(),'utf8');
  assert.match(nsh,new RegExp(`\\$APPDATA\\\\talby-desktop\\\\${instance.FILE.replace('.','\\.')}`));
  assert.match(nsh,/FileReadUTF16LE/);
  assert.match(nsh,/OpenProcess\(i 0x1000/);assert.match(nsh,/IntCmp \$5 259/);assert.match(nsh,/QueryFullProcessImageNameW/);
  assert.match(nsh,/StrCmp \$7 \$2 0 talby_handoff_done/);assert.match(nsh,/Exec '"\$2" \$R0'\r?\n  Quit/);
  assert.doesNotMatch(nsh,/RMDir|Delete /,'the handoff never deletes anything');
  const pkg=require('../package.json');
  assert.equal(pkg.name,'talby-desktop');assert.equal(pkg.productName,undefined,'the standard data folder must stay %APPDATA%\\talby-desktop, where the launcher looks (the marker goes there even when the person chose another data folder)');
  for(const k of ['predist','prebuild'])assert.match(pkg.scripts[k],/package-guard\.cjs && node scripts\/helper-guard\.cjs && node scripts\/portable-handoff-template\.cjs && node scripts\/seal-resources\.cjs/);
  const main=fs.readFileSync(path.join(ROOT,'src','main.cjs'),'utf8');
  assert.match(main,/app\.on\('second-instance',\(_event,argv\)=>\{if\(!require\('\.\/core\/start-up\.cjs'\)\.atLogin\(argv\)\)showMain\(\);\}\);app\.on\('activate',showMain\);\nif\(app\.isPackaged&&!smokeMode&&process\.env\.PORTABLE_EXECUTABLE_FILE\)\{const portableDir=profileLocation\.standardDir\(app\.getPath\('appData'\)\);try\{portableInstance\.write\(portableDir\);/);
  assert.match(main,/app\.on\('will-quit',\(\)=>portableInstance\.clear\(portableDir\)\)/);
});
test('the running-copy marker is UTF-16LE, keeps non-ASCII paths, and is only cleared by its owner',t=>{
  const dir=makeTempDir('instance');t.after(()=>removeTempDir(dir));
  const exe='C:\\Users\\Μιχάλης\\AppData\\Local\\Temp\\nsk1.tmp\\app\\Talby.exe';
  const file=instance.write(dir,4242,exe);
  const raw=fs.readFileSync(file);assert.notEqual(raw[0],0xff,'no BOM');assert.equal(raw.toString('utf16le'),`4242\r\n${exe}\r\n`);
  assert.deepEqual(instance.read(dir),{pid:4242,exe});
  assert.equal(instance.clear(dir,999),false);assert.ok(fs.existsSync(file));
  assert.equal(instance.clear(dir,4242),true);assert.equal(fs.existsSync(file),false);
  assert.equal(instance.read(dir),null);assert.equal(instance.clear(dir,4242),false);
});
test('Windows file and product versions carry the dev build number',()=>{
  const pkg=require('../package.json');
  const m=pkg.version.match(/^(\d+)\.(\d+)\.(\d+)-rc\.(\d+)-dev\.(\d+)$/);assert.ok(m,pkg.version);
  const n=String(Number(m[4])*100+Number(m[5]));
  assert.equal(pkg.build.buildNumber,n);assert.equal(pkg.build.buildVersion,`${m[1]}.${m[2]}.${m[3]}.${n}`);
  assert.ok(Number(n)<=65535);
  // electron-builder: inner exe productVersion = getVersionInWeirdWindowsForm() (major.minor.patch.buildNumber), fileVersion = buildVersion.
  const appInfo=path.join(ROOT,'node_modules','app-builder-lib','out','appInfo.js');
  if(fs.existsSync(appInfo)){const {AppInfo}=require(appInfo);const info=new AppInfo({metadata:{version:pkg.version,description:''},config:pkg.build,devMetadata:{}},null);
    assert.equal(info.getVersionInWeirdWindowsForm(),pkg.build.buildVersion);assert.equal(info.buildVersion,pkg.build.buildVersion);}
});
