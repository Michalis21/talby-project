'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {WindowsApps,safeSpotifyUri}=require('../src/core/windows-apps.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {resolveSplit}=require('../src/core/interaction.cjs');
const {chromeSearchURL}=require('../src/core/browser-url.cjs');

function setup(states,{registered=false,standalone=false,paths=[],verifyRegistered,inspectFile}={}){
  const sent=[],calls=[];
  let clock=0;
  const apps=new WindowsApps({platform:'win32',resources:'fixture',roaming:process.cwd(),systemRoot:process.cwd(),
    isFile:async()=>true,verifySpotify:async()=>standalone,verifyChrome:async()=>process.execPath,
    verifyRegistered,inspectFile,
    spawnProcess(executable,args,options){
      const child=new (require('node:events').EventEmitter)();
      child.unref=()=>{};
      sent.push({executable,args,options});
      queueMicrotask(()=>child.emit('spawn'));
      return child;
    },
    waitFor:async()=>{clock+=1900;},now:()=>clock
  });
  apps.packet=async request=>{
    calls.push(request);
    if(request.action==='locate-app')return {paths};
    return request.action==='launch-package'?{dispatched:true}:{visible:states.shift()??false,registered};
  };
  return {apps,sent,calls};
}

test('a visible, matching app is confirmed without another launch or browser fallback',async()=>{
  for(const target of ['calculator','notepad','explorer','chrome','spotify']){
    const {apps,sent}=setup([true,true],{standalone:true});
    const prepared=await apps.prepare(target);
    assert.deepEqual(await apps.open(prepared),{existing:true,verified:true});
    assert.equal(sent.length,0);
  }
});

test('a machine-registered Microsoft app uses a signed, canonical executable and verifies a native window',async()=>{
  const candidate='C:\\Office\\winword.exe',verified='D:\\Microsoft Office\\WINWORD.EXE';
  const lookedUp=[];
  const {apps,sent,calls}=setup([false,false,true],{
    paths:['C:\\Office\\cmd.exe',candidate],
    inspectFile:async path=>{
      lookedUp.push(path);
      return {path:verified,identity:'one-file'};
    },
    verifyRegistered:async(path,filename)=>path===verified&&filename==='winword.exe'
  });
  const prepared=await apps.prepare('word');
  assert.equal(prepared.executable,verified);
  assert.deepEqual(await apps.open(prepared),{existing:false,verified:true});
  assert.deepEqual(lookedUp,[candidate,verified]);
  assert.equal(calls.filter(call=>call.action==='probe-app').every(call=>call.path===verified),true);
  assert.deepEqual(sent.map(item=>[item.executable,item.args]),[[verified,[]]]);
  assert.equal(sent[0].options.shell,false);
});

test('an altered, unsigned or caller-supplied executable cannot run after Windows app preflight',async()=>{
  const file='C:\\Office\\excel.exe';
  const rejected=setup([],{
    paths:[file,'\\\\shared\\Excel.exe'],
    inspectFile:async path=>({path,identity:'fixture'}),
    verifyRegistered:async()=>false
  });
  await assert.rejects(rejected.apps.prepare('excel'),{code:'app-unavailable',notStarted:true});
  assert.deepEqual(rejected.sent,[]);
  let identity='before';
  const changed=setup([],{
    paths:[file],inspectFile:async path=>({path,identity}),verifyRegistered:async()=>true
  });
  const candidate=await changed.apps.prepare('excel');
  await assert.rejects(changed.apps.open({...candidate}),{notStarted:true});
  identity='after';
  await assert.rejects(changed.apps.open(candidate),{notStarted:true,message:/changed/});
  assert.deepEqual(changed.sent,[]);
});

test('Paint uses its registered Windows package and preserves the older Windows executable route',async()=>{
  const installed=setup([false,false,true],{registered:true});
  assert.deepEqual(await installed.apps.open(await installed.apps.prepare('paint')),{existing:false,verified:true});
  assert.deepEqual(installed.calls.filter(call=>call.action==='launch-package'),[{action:'launch-package',target:'paint'}]);
  assert.deepEqual(installed.sent,[]);
  const older=setup([false,false,true]);
  await older.apps.open(await older.apps.prepare('paint'));
  assert.match(older.sent[0].executable,/System32[\\/]mspaint\.exe$/i);
});

test('Minecraft game and launcher select distinct Windows packages without a web fallback',async()=>{
  for(const [text,target] of [['I want you to open minecraft in my windows desktop','minecraft-launcher'],
    ['Open Minecraft for Windows','minecraft'],['Open Minecraft Launcher','minecraft-launcher']]){
    assert.deepEqual(interpretRequest(text),{type:'app',target});
    const installed=setup([false,false,true],{registered:true});
    assert.deepEqual(await installed.apps.open(await installed.apps.prepare(target)),{existing:false,verified:true});
    assert.deepEqual(installed.calls.filter(call=>call.action==='launch-package'),[{action:'launch-package',target}]);
    assert.deepEqual(installed.sent,[]);
    const absent=setup([]);
    await assert.rejects(absent.apps.prepare(target),{code:'app-unavailable',notStarted:true});
    assert.equal(absent.calls.some(call=>call.action==='launch-package'),false);
  }
});

test('ordinary Chrome accepts only a fixed website or a safely encoded Google search',async()=>{
  const {apps,sent}=setup([true,true,true]);
  const url=chromeSearchURL('Talby & Chrome');
  const prepared=await apps.prepare('chrome',url);
  await apps.open(prepared);
  assert.deepEqual(sent[0].args,[url]);
  assert.equal(sent[0].options.shell,false);
  for(const destination of ['https://another.test/search?q=Talby','https://www.google.com/search?q=Talby&extra=1']){
    await assert.rejects(apps.prepare('chrome',destination),{code:'app-unavailable',notStarted:true});
  }
});

test('Office and browser launch requests use the same typed contract, including ordered app lists',()=>{
  for(const [request,target] of [['Open Word','word'],['Open Microsoft Excel','excel'],['Could you open Power Point?','powerpoint'],
    ['Άνοιξε τη Ζωγραφική','paint'],['Open Microsoft Edge','edge']]){
    assert.deepEqual(interpretRequest(request),{type:'app',target},request);
  }
  const list=interpretRequest('Open Edge, Word, Excel, and PowerPoint.');
  assert.deepEqual(list.steps.map(action=>action.target),['edge','word','excel','powerpoint']);
  assert.equal(interpretRequest('Open Word and then send an email.').type,'blocked');
  assert.equal(interpretRequest('Do not open Word, Excel or Paint.').type,'ai');
  assert.notEqual(interpretRequest('Open Word C:\\Users\\example\\document.docm').type,'app');
});

test('a named split identifies the owning app even when a browser tab uses another app name as its title',()=>{
  const expiresAt=Date.now()+30000;
  const windows=[
    {id:'fake',index:1,title:'Excel - Google Chrome',app:'chrome',mode:'manage',expiresAt},
    {id:'excel',index:2,title:'Budget - Microsoft Excel',app:'EXCEL.EXE',mode:'manage',expiresAt},
    {id:'word',index:3,title:'Planning - Word',app:'WINWORD',mode:'manage',expiresAt}
  ];
  const pending={slots:{requested:{left:'Excel',right:'Microsoft Word'}}};
  assert.deepEqual(resolveSplit(pending,'',windows).intent,{type:'desktop-split',left:2,right:3});
  assert.equal(resolveSplit(pending,'',[windows[0],windows[2]]).needsWindowAccess,true);
});

test('spawn acceptance requires observed window, with no second dispatch on timeout',async()=>{
  const {apps,sent}=setup([false,false,false,true]);
  const planned=await apps.prepare('notepad');
  assert.deepEqual(await apps.open(planned),{existing:false,verified:true});
  assert.equal(sent.length,1);
  assert.equal(sent[0].options.shell,false);

  const missing=setup([]);
  const attempt=await missing.apps.prepare('calculator');
  await assert.rejects(missing.apps.open(attempt),{code:'app-unverified',mayHaveRun:true});
  assert.equal(missing.sent.length,1);
});

test('the Store package is discovered by exact name, and missing Spotify never opens the web',async()=>{
  const store=setup([false,false,true],{registered:true});
  await store.apps.open(await store.apps.prepare('spotify'));
  assert.equal(store.calls.filter(call=>call.action==='launch-package').length,1);
  assert.equal(store.sent.length,0);

  const missing=setup([]);
  await assert.rejects(missing.apps.prepare('spotify'),{code:'app-unavailable',notStarted:true});
  assert.deepEqual(missing.sent,[]);
  assert.equal(missing.calls.some(call=>call.action==='launch-package'),false);
});

test('only selected Chrome URLs and typed Spotify destinations can be passed to adapters',async()=>{
  const {apps,sent}=setup([true,true,true,true,true,true],{standalone:true});
  for(const value of ['https://example.invalid/','file:///C:/WINDOWS','--unsafe-argument','javascript:alert(1)']){
    await assert.rejects(apps.prepare('chrome',value),{code:'app-unavailable'});
    await assert.rejects(apps.prepare('spotify',value),{code:'app-unavailable'});
  }
  assert.equal(safeSpotifyUri('spotify:search:%not-an-escape'),false);
  assert.equal(safeSpotifyUri('spotify:search:One%20Two'),true);
  await apps.open(await apps.prepare('chrome','https://www.youtube.com/'));
  await apps.open(await apps.prepare('spotify','spotify:search:One%20Two',null,{standaloneOnly:true}));
  assert.deepEqual(sent.map(call=>call.args),[['https://www.youtube.com/'],['--protocol-uri=spotify:search:One%20Two']]);
});

test('named searches target the registered Spotify package when standalone is absent',async()=>{
  const {apps,calls,sent}=setup([false,false,true],{registered:true});
  const uri='spotify:search:Blinding%20Lights';
  await apps.open(await apps.prepare('spotify',uri));
  assert.deepEqual(calls.filter(x=>x.action==='launch-package'),[{action:'launch-package',target:'spotify',uri}]);
  assert.deepEqual(sent,[]);
});

test('a slow first Chrome window (about 8 s, seen on a fresh PC) is still confirmed, not reported as uncertain',async()=>{
  // before-launch look, then four empty looks (1.9 s apart on the fake clock), then the window
  const {apps,sent}=setup([false,false,false,false,false,true]);
  const prepared=await apps.prepare('chrome');
  assert.deepEqual(await apps.open(prepared),{existing:false,verified:true});
  assert.equal(sent.length,1);
});

test('one failed window look while the browser starts does not end the check early',async()=>{
  const {apps}=setup([false]);
  const prepared=await apps.prepare('chrome');
  const looks=[()=>{throw new Error('Windows did not respond in time.');},()=>({visible:false,registered:false}),()=>({visible:true,registered:false})];
  const original=apps.packet;apps.packet=async request=>request.action==='probe-app'&&looks.length?looks.shift()():original(request);
  assert.deepEqual(await apps.open(prepared),{existing:false,verified:true});
});

test('after another step closed a window, the earlier look at the app is not reused (restart an app)',async()=>{
  // prepare() saw Notepad open; a step then closed it; open() must look again and launch it, not say "already open".
  const {apps,sent}=setup([true,false,true],{standalone:true});
  const prepared=await apps.prepare('notepad');
  apps.noteWindowChange();
  const opened=await apps.open(prepared);
  assert.equal(opened.existing,false);
});

// Seen on Windows: "Open Notepad" began early, the finished request had looked just before that window came up, and two opened.
test('an app that opened after the look is not opened a second time',async()=>{
  const {apps,sent}=setup([false,false,true,true]);
  const early=await apps.prepare('notepad'),final=await apps.prepare('notepad');
  assert.equal((await apps.open(early)).existing,false);assert.equal(sent.length,1);
  assert.deepEqual(await apps.open(final),{existing:true,verified:true});assert.equal(sent.length,1);
});
