'use strict';
// Opening anything the person names: any Start menu app, a typed web address, or a standard folder.
const test=require('node:test'),assert=require('node:assert/strict');
const {webAddress,knownFolder,plausibleAppName,chooseApp,StartIndex,runStartApp,windowMatches,validAppId,startEntries}=require('../src/core/open-anything.cjs');
const {parseIntent}=require('../src/core/intent.cjs');
const {validateAction,actionReview}=require('../src/core/action-registry.cjs');

const ENTRIES=[{name:'Discord',shortcut:'C:\\Start\\Discord.lnk'},{name:'Google Chrome',shortcut:'C:\\Start\\Google Chrome.lnk'},{name:'Google Chrome Canary',shortcut:'C:\\Start\\Canary.lnk'},
  {name:'Visual Studio Code',shortcut:'C:\\Start\\Code.lnk'},{name:'Visual Studio 2022',shortcut:'C:\\Start\\VS.lnk'},{name:'Microsoft Teams',appId:'MSTeams_8wekyb3d8bbwe!MSTeams'},{name:'Steam',shortcut:'C:\\Start\\Steam.lnk'}];
function harness({entries=ENTRIES,windows=[[]],verifyMs=60,permission}={}){
  const calls=[];let poll=0;
  const index=new StartIndex({load:async()=>{calls.push('scan');return entries;}});
  const deps={index,talbyPid:1,verifyMs,pollMs:5,
    readShortcut:file=>({target:file.includes('Discord')?'C:\\Users\\a\\AppData\\Local\\Discord\\app-1.0\\Discord.exe':file.includes('Steam')?'C:\\Steam\\steam.exe':'C:\\x\\code.exe'}),
    openShortcut:async file=>{permission?.();calls.push('open:'+file);},openAppId:async id=>{permission?.();calls.push('appid:'+id);},openUrl:async url=>{permission?.();calls.push('url:'+url);},
    listWindows:async()=>windows[Math.min(poll++,windows.length-1)]};
  return {deps,calls};
}

test('a spoken name opens the one clear Start menu match and Windows confirms its new window',async()=>{
  // Windows timers tick at about 15 ms, so three 5 ms polls can pass 60 ms on a busy machine: allow a full second.
  const {deps,calls}=harness({windows:[[],[],[{app:'Discord',title:'Discord',pid:9,handle:'h9'}]],verifyMs:1000});
  const result=await runStartApp({type:'start-app',name:'discord'},deps);
  assert.deepEqual(calls,['scan','open:C:\\Start\\Discord.lnk']);
  assert.equal(result.message,'Opened Discord. Windows confirmed its window.');
  assert.deepEqual(result.evidence,{state:'verified',method:'win32-window'});
});
test('an app that is already open is reported as already open, not as newly opened',async()=>{
  const open=[{app:'steam',title:'Steam',pid:4,handle:'s1'}];
  const {deps}=harness({windows:[open,open]});
  const result=await runStartApp({type:'start-app',name:'Steam'},deps);
  assert.match(result.message,/^Steam is already open/);assert.equal(result.committed,false);
});
test('Store apps launch by their AppID; a window that never appears is a handoff, not a success',async()=>{
  const {deps,calls}=harness({windows:[[]]});
  const result=await runStartApp({type:'start-app',name:'teams'},deps);
  assert.deepEqual(calls,['scan','appid:MSTeams_8wekyb3d8bbwe!MSTeams']);
  assert.deepEqual(result.evidence,{state:'handoff',method:'shell-launch'});assert.match(result.message,/hasn’t appeared yet/);
});
test('several equally good matches ask which one and launch nothing',async()=>{
  const {deps,calls}=harness();
  const result=await runStartApp({type:'start-app',name:'visual studio'},deps);
  assert.equal(result.kind,'clarify');assert.match(result.message,/Visual Studio 2022, Visual Studio Code/);assert.ok(!calls.some(c=>c.startsWith('open')));
  assert.equal(chooseApp(ENTRIES,'chrome').match.name,'Google Chrome');
  assert.equal(chooseApp(ENTRIES,'vs code').match.name,'Visual Studio Code');
});
test('a missing app with an official web version opens it on the web; anything else says it is not installed',async()=>{
  const {deps,calls}=harness({entries:[{name:'Steam',shortcut:'C:\\Start\\Steam.lnk'}]});
  const slack=await runStartApp({type:'start-app',name:'slack'},deps);
  assert.deepEqual(calls.at(-1),'url:https://app.slack.com/');assert.match(slack.message,/isn’t installed on this PC, so I opened Slack on the web/);
  const missing=await runStartApp({type:'start-app',name:'blender'},deps);
  assert.equal(missing.kind,'clarify');assert.match(missing.message,/couldn’t find “blender”/);
});
test('the Start menu is read once and kept warm; a miss on an old list rescans once before giving up',async()=>{
  let t=0;const loads=[];const index=new StartIndex({now:()=>t,load:async()=>{loads.push(t);return loads.length===1?[]:[{name:'Blender',shortcut:'C:\\b.lnk'}];}});
  await index.get();await index.get();assert.equal(loads.length,1);
  t=60000;const {deps}=harness();deps.index=index;deps.listWindows=undefined;
  const result=await runStartApp({type:'start-app',name:'blender'},deps);
  assert.equal(loads.length,2);assert.match(result.message,/Asked Windows to open Blender/);
});
test('the permission check runs before any launch, and a refusal launches nothing',async()=>{
  const {deps,calls}=harness({permission:()=>{throw Object.assign(new Error('Blocked'),{code:'permission-denied'});}});
  await assert.rejects(runStartApp({type:'start-app',name:'discord'},deps),/Blocked/);
  assert.ok(!calls.some(c=>c.startsWith('open')));
});
test('cancelling while waiting for the window stops the wait',async()=>{
  const {deps}=harness({windows:[[]],verifyMs:5000});const controller=new AbortController();
  const run=runStartApp({type:'start-app',name:'discord'},deps,{signal:controller.signal});setTimeout(()=>controller.abort(new Error('Cancelled.')),30);
  await assert.rejects(run,/Cancelled/);
});
test('window matching uses the program file first and never Talby itself',()=>{
  assert.ok(windowMatches({app:'Discord',title:'#general'},{exe:'discord',name:'Discord'}));
  assert.ok(windowMatches({app:'Code',title:'main.js - Visual Studio Code'},{exe:'',name:'Visual Studio Code'}));
  assert.ok(!windowMatches({app:'chrome',title:'Discord - Google Search'},{exe:'discord',name:'Discord'}));
});
test('only real names become app requests; sentences, paths and prototype names never do',()=>{
  for(const name of ['discord','Call of Duty','vs code','OBS','Microsoft Teams'])assert.ok(plausibleAppName(name),name);
  for(const name of ['tell me a joke','calculator from the taskbar','__proto__','constructor','c:\\windows\\cmd.exe','x'.repeat(41),'Gmail από Chrome'])assert.ok(!plausibleAppName(name),name);
  for(const id of ['Microsoft.WindowsCalculator_8wekyb3d8bbwe!App','{6D809377-6AF0-444B-8957-A3773F02200E}\\notepad.exe'])assert.ok(validAppId(id),id);
  for(const id of ['a"b','a&b','..\\x','\\\\server\\share','x'.repeat(301)])assert.ok(!validAppId(id),id);
});
test('web addresses: https only, real public names, no files, ports, user names or look-alikes',()=>{
  assert.deepEqual(webAddress('youtube dot com'),{host:'youtube.com',url:'https://youtube.com/'});
  assert.deepEqual(webAddress('http://www.bbc.co.uk/news'),{host:'www.bbc.co.uk',url:'https://www.bbc.co.uk/news'});
  for(const t of ['notes.md','report.pdf','192.168.1.1','localhost','router.local','evil.test','a@b.com','site.com:8080','xn--pple-43d.com','javascript:alert(1)','file:///c:/x','two words.com'])assert.equal(webAddress(t),null,t);
});
test('standard folders open by name; "music" alone stays an app name',()=>{
  assert.equal(knownFolder('my downloads'),'downloads');assert.equal(knownFolder('the documents folder'),'documents');assert.equal(knownFolder('τις λήψεις'),'downloads');
  assert.equal(knownFolder('music'),null);assert.equal(knownFolder('my music'),'music');assert.equal(knownFolder('desktop'),null);assert.equal(knownFolder('constructor'),null);
});
test('the parser routes open requests: catalog app, site, address, folder, then any Start menu app',()=>{
  assert.deepEqual(parseIntent('open calculator'),{type:'app',target:'calculator'});
  assert.deepEqual(parseIntent('open reddit'),{type:'website',target:'reddit',url:'https://www.reddit.com/'});
  assert.deepEqual(parseIntent('go to github.com'),{type:'address',host:'github.com',url:'https://github.com/'});
  assert.deepEqual(parseIntent('open my downloads'),{type:'known-folder',folder:'downloads'});
  assert.deepEqual(parseIntent('could you open discord for me'),{type:'start-app',name:'discord'});
  assert.deepEqual(parseIntent('open the steam app'),{type:'start-app',name:'steam'});
  // "Start" is also an everyday word ("start my workday"), so only open and launch reach the Start menu.
  assert.equal(parseIntent('start my workday').type,'clarify');
  for(const text of ['open it','open a new tab','open the file'])assert.notEqual(parseIntent(text).type,'start-app',text);
  for(const action of [{type:'start-app',name:'discord'},{type:'known-folder',folder:'downloads'},{type:'address',host:'github.com',url:'https://github.com/'}]){
    assert.deepEqual(validateAction(action),action);const review=actionReview(action);for(const field of ['target','data','reversibility'])assert.equal(typeof review[field],'string');}
  assert.throws(()=>validateAction({type:'start-app',name:'tell me a joke'}));assert.throws(()=>validateAction({type:'known-folder',folder:'windows'}));
});
test('Start entries merge shortcut files with Windows’ Start list and drop uninstallers',async()=>{
  const entries=await startEntries({dirs:[],startApps:async()=>[{name:'Discord',appId:'Discord.Discord'},{name:'Uninstall Discord',appId:'x'},{name:'Bad',appId:'a"b'}]});
  assert.deepEqual(entries,[{name:'Discord',appId:'Discord.Discord'}]);
});
