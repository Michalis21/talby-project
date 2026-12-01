'use strict';
// r6.5: the installed Talby opened an old profile in %APPDATA% while Mike's live data was on D:.
// Talby now offers, once, to use existing data, remembers the chosen folder, backs it up first,
// and never copies, merges or deletes a profile.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {makeTempDir,removeTempDir}=require('../scripts/safe-temp.cjs');
const P=require('../src/core/profile-location.cjs');

function world(t){
  const root=makeTempDir('profiles');t.after(()=>removeTempDir(root));
  const appData=path.join(root,'AppData','Roaming'),standard=path.join(appData,'talby-desktop'),live=path.join(root,'D','Talby-dev','current','profile');
  const profile=(dir,chats,when)=>{fs.mkdirSync(dir,{recursive:true});const f=path.join(dir,'talby.json');fs.writeFileSync(f,JSON.stringify({chats:Array.from({length:chats},(_,i)=>({id:'c'+i})),settings:{}}));if(when)fs.utimesSync(f,when,when);return dir;};
  return {root,appData,standard,live,profile};
}

test('a folder must be a real directory with readable Talby data',t=>{
  const w=world(t);
  assert.match(P.inspect('relative/path').reason,/full folder path/);
  assert.match(P.inspect(path.join(w.root,'missing')).reason,/isn't there.*connect the drive/);
  fs.mkdirSync(path.join(w.root,'empty'));assert.match(P.inspect(path.join(w.root,'empty')).reason,/no Talby data/);
  fs.mkdirSync(path.join(w.root,'bad'));fs.writeFileSync(path.join(w.root,'bad','talby.json'),'{nope');assert.match(P.inspect(path.join(w.root,'bad')).reason,/couldn't read/);
  w.profile(w.live,3);const ok=P.inspect(w.live);assert.equal(ok.ok,true);assert.equal(ok.chats,3);
  if(process.platform!=='win32'){fs.symlinkSync(w.live,path.join(w.root,'link'));assert.match(P.inspect(path.join(w.root,'link')).reason,/not a shortcut or link/);}
});

test('choosing a folder backs up its data, points Talby there, and leaves the standard folder untouched',t=>{
  const w=world(t);w.profile(w.standard,1,new Date('2026-11-22'));w.profile(w.live,7);
  const before=fs.readFileSync(path.join(w.standard,'talby.json'),'utf8');
  const chosen=P.choose({appData:w.appData,target:w.live,version:'1.0.0-rc.47-dev.15',now:new Date('2026-11-29T13:00:00Z')});
  assert.equal(fs.readFileSync(chosen.backup,'utf8'),fs.readFileSync(path.join(w.live,'talby.json'),'utf8'));
  assert.match(path.basename(chosen.backup),/^talby-2026-11-29T13-00-00-000Z-before-1\.0\.0-rc\.47-dev\.15\.json$/);
  const pointer=P.readPointer(w.appData);assert.equal(pointer.ok,true);assert.equal(pointer.path,path.resolve(w.live));
  assert.equal(fs.readFileSync(path.join(w.standard,'talby.json'),'utf8'),before,'standard data unchanged');
  P.useStandard({appData:w.appData,version:'x'});
  assert.equal(P.readPointer(w.appData).exists,false);
  assert.equal(fs.readFileSync(path.join(w.standard,'talby.json'),'utf8'),before);
  assert.ok(fs.existsSync(path.join(w.live,'talby.json')),'switching back deletes nothing');
});

test('a missing drive falls back without touching anything and explains why',t=>{
  const w=world(t);w.profile(w.live,2);P.choose({appData:w.appData,target:w.live,version:'v'});
  fs.renameSync(w.live,w.live+'-away');
  const p=P.readPointer(w.appData);assert.equal(p.exists,true);assert.equal(p.ok,false);assert.match(p.reason,/connect the drive/);
  fs.renameSync(w.live+'-away',w.live);assert.equal(P.readPointer(w.appData).ok,true,'works again once the drive is back');
  fs.writeFileSync(path.join(w.standard,P.POINTER),'{broken');assert.match(P.readPointer(w.appData).reason,/damaged/);
});

test('the offer appears once, only for the installed app, and only when there is data to choose',t=>{
  const w=world(t);
  const ask=extra=>P.shouldOffer({appData:w.appData,current:w.standard,installed:true,pointer:{exists:false},currentHadData:false,...extra});
  assert.equal(ask(),false,'a brand-new PC with no data is not asked');
  assert.equal(ask({currentHadData:true}),true,'old data in the standard folder: ask');
  assert.equal(ask({currentHadData:true,installed:false}),false,'portable and dev copies are never asked');
  w.profile(path.join(w.appData,'Talby'),4);assert.equal(ask(),true,'another profile was found: ask');
  assert.equal(P.candidates({appData:w.appData,current:w.standard})[0].chats,4);
  P.markOfferAnswered(w.appData,'v');assert.equal(ask({currentHadData:true}),false,'asked once');
});

test('main applies the chosen folder before anything opens user data, and the launcher marker stays in the standard folder',()=>{
  const main=fs.readFileSync(path.join(__dirname,'..','src','main.cjs'),'utf8');
  const apply=main.indexOf("profilePointer=profileLocation.readPointer(app.getPath('appData'));if(profilePointer.ok)app.setPath('userData',profilePointer.path);");
  assert.ok(apply>0);
  assert.ok(apply<main.indexOf('requestSingleInstanceLock'),'before the single-instance lock, which is keyed to the data folder');
  assert.ok(apply<main.indexOf("const dataPath=()=>"));
  assert.ok(main.indexOf('profileHadData=profileLocation.inspect')>apply,'measured before Talby writes its own talby.json');
  assert.match(main,/const portableDir=profileLocation\.standardDir\(app\.getPath\('appData'\)\)/);
  assert.match(main,/if\(installKind\(\)!=='installed'\)throw new Error\('Switching data folders works in the installed Talby\.'\)/);
  assert.match(main,/handle\('profile',async\(value,event\)=>\{\s*if\(event\.sender!==main\.webContents\)/);
});
