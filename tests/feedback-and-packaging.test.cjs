'use strict';
// Plan items 9 (smaller download), 14 (installer) and 15 (Send feedback).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {buildReport,redact,mailtoLink,formLink}=require('../src/core/feedback.cjs');
const ROOT=path.join(__dirname,'..');
const pkg=require('../package.json');

test('feedback hides the user name, home folder, emails and keys',()=>{
  const home='C:\\Users\\Mike Smith',username='Mike Smith';
  const text=redact('Error at C:\\Users\\Mike Smith\\AppData\\x and c:/users/mike smith/y by Mike Smith, mail mike@example.com key sk-abcdefghijklmnopqrstu',{home,username});
  assert.doesNotMatch(text,/Mike Smith|mike smith|mike@example|sk-abc/i);
  assert.match(text,/~\\AppData\\x/);assert.match(text,/<email>/);assert.match(text,/<hidden key>/);
  assert.equal(redact('Mikey stays',{username:'Mike'}),'Mikey stays');
});

test('the report holds the person\'s words and technical state only, and details can be left out',()=>{
  const diagnostics={version:'1.0.0-rc.47-dev.11',platform:'win32',architecture:'x64',install:'installed',voice:{enabled:true,ready:true},onDeviceAI:{state:'ready'}};
  const r=buildReport({message:'Notepad did not open',diagnostics,home:'/home/m',username:'mmm'});
  assert.match(r.text,/^Notepad did not open/);assert.match(r.text,/Talby 1\.0\.0-rc\.47-dev\.11/);assert.match(r.text,/Technical details/);
  const short=buildReport({message:'',diagnostics,includeDetails:false});
  assert.match(short.text,/No message written/);assert.doesNotMatch(short.text,/Technical details/);
  assert.equal(buildReport({message:'word '.repeat(2000)}).text.split('\n')[0].length,3999);
});

test('email and form links only for owner-configured, well-formed addresses',()=>{
  const r=buildReport({message:'hi',diagnostics:{version:'1'}});
  assert.equal(mailtoLink(null,r),null);assert.equal(mailtoLink('not an email',r),null);
  const link=mailtoLink('support@talby.app',r);assert.match(link,/^mailto:support@talby\.app\?subject=/);
  const long=buildReport({message:'hi',diagnostics:{version:'1',big:'y '.repeat(3000)}});
  assert.ok(decodeURIComponent(mailtoLink('a@b.co',long,{detailsCopied:true})).length<2200);
  assert.match(decodeURIComponent(mailtoLink('a@b.co',long,{detailsCopied:true})),/on your clipboard/);
  assert.equal(formLink('http://x.test/form'),null);assert.equal(formLink('https://forms.example/talby'),'https://forms.example/talby');
  const config=JSON.parse(fs.readFileSync(path.join(ROOT,'src','release-config.json'),'utf8'));
  // Mike chose Talby's address on 29 Nov; no other address may be invented.
  assert.equal(config.feedback.email,'librys2026@gmail.com');assert.equal(config.feedback.formUrl,null);
  assert.match(mailtoLink(config.feedback.email,r),/^mailto:librys2026@gmail\.com\?/);
});

test('feedback is only reachable from the main window and never sends by itself',()=>{
  const main=fs.readFileSync(path.join(ROOT,'src','main.cjs'),'utf8');
  assert.match(main,/handle\('feedback',async\(value,event\)=>\{\s*if\(event\.sender!==main\.webContents\)/);
  const block=main.slice(main.indexOf("handle('feedback'"),main.indexOf("handle('voice-diagnostics'"));
  assert.doesNotMatch(block,/fetch\(|net\.request|https\.request/,'Talby never uploads feedback');
  const app=fs.readFileSync(path.join(ROOT,'src','ui','app.js'),'utf8');
  assert.match(app,/See exactly what will be shared/);assert.match(app,/id="open-feedback"/);
});

test('the speech model is downloaded on first use instead of shipped; an offline build keeps it',()=>{
  assert.ok(!pkg.build.extraResources.some(r=>r.from==='.voice-model'),'normal builds do not carry the 486 MB speech model');
  const offline=require('../electron-builder.offline.cjs');
  assert.ok(offline.extraResources.some(r=>r.from==='.voice-model'&&r.to==='audio-model'));
  assert.match(offline.portable.artifactName,/offline/);
  const main=fs.readFileSync(path.join(ROOT,'src','main.cjs'),'utf8');
  assert.match(main,/function standardModelDir\(\)\{const bundled=path\.join\(process\.resourcesPath\|\|'','audio-model'\);return app\.isPackaged&&fs\.existsSync\(path\.join\(bundled,'model\.bin'\)\)\?bundled:path\.join\(app\.getPath\('userData'\),'models'\);\}/);
  assert.match(main,/Downloading the speech model \(about /);
  const manifest=JSON.parse(fs.readFileSync(path.join(ROOT,'audio','speech-standard-manifest.json'),'utf8'));
  for(const f of manifest.files){assert.match(f.sha256,/^[0-9a-f]{64}$/);assert.match(f.url,new RegExp(`/resolve/${manifest.revision}/`));}
});

test('the installer is per-user, needs no admin, lets you pick the folder and keeps your data on uninstall',()=>{
  const n=pkg.build.nsis;
  assert.deepEqual(pkg.build.win.target,['nsis','portable']);
  assert.equal(n.oneClick,false);assert.equal(n.perMachine,false);assert.equal(n.allowElevation,false);
  assert.equal(n.allowToChangeInstallationDirectory,true,'Mike installs under D:');
  assert.equal(n.deleteAppDataOnUninstall,false);assert.equal(n.createStartMenuShortcut,true);
  const nsh=fs.readFileSync(path.join(ROOT,'scripts','nsis','installer.nsh'),'utf8');assert.match(nsh,/customInstallMode[\s\S]*isForceCurrentInstall "1"/);assert.match(nsh,/customFinishPage[\s\S]*ExecShellAsUser[^\n]*launchLink/); // CAT-A424: one press, then Talby opens itself
  assert.equal(n.license,undefined,'no terms to accept until the owner approves them');
  assert.match(n.artifactName,/^Talby-Setup-\$\{version\}\.exe$/);
  assert.match(pkg.scripts.dist,/--win nsis portable/);
  for(const k of ['dist:installer','dist:portable','dist:offline'])assert.match(pkg.scripts[k],/package-guard\.cjs && node scripts\/helper-guard\.cjs && node scripts\/portable-handoff-template\.cjs && node scripts\/seal-resources\.cjs && electron-builder/);
});
