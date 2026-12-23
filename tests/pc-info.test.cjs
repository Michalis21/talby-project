'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {topMemory,parsePcInfo,runPcInfo,windowsName,localAddresses,duration,checkInternet,CONNECT_TEST}=require('../src/core/pc-info.cjs');
const {parseIntent}=require('../src/core/intent.cjs');
const fakeOs=(over={})=>({platform:()=>'win32',release:()=>'10.0.22631',version:()=>'Windows 10 Pro',type:()=>'Windows_NT',hostname:()=>'ANNA-LAPTOP',uptime:()=>3*86400+7200,
  totalmem:()=>16*1073741824,freemem:()=>4*1073741824,cpus:()=>Array.from({length:8},()=>({model:'Intel(R) Core(TM) i7-1165G7 @ 2.80GHz',times:{user:100,nice:0,sys:0,idle:900,irq:0}})),
  networkInterfaces:()=>({'vEthernet (WSL)':[{family:'IPv4',address:'172.20.0.1',internal:false}],'Wi-Fi':[{family:'IPv4',address:'192.168.1.23',internal:false},{family:'IPv6',address:'fe80::1',internal:false}],Loopback:[{family:'IPv4',address:'127.0.0.1',internal:true}]}),...over});

test('everyday PC questions are answered on the PC, not guessed by the AI',()=>{
  const cases={'How much RAM do I have':'memory','memory usage':'memory','What version of Windows do I have':'windows-version','Am I on Windows 11?':'windows-version','What is my IP address':'ip',
    'What is my computer name':'computer-name','How long has my computer been on':'uptime','Check my CPU usage':'cpu','What processor do I have':'cpu','Is my internet working?':'internet',
    'Am I online?':'internet','How fast is my internet':'internet','Run a speed test':'internet','Why is my computer slow?':'health','My laptop is so slow':'health'};
  for(const [t,control] of Object.entries(cases))assert.deepEqual(parseIntent(t),{type:'system',control},t);
  // Nearby requests keep their meaning.
  assert.notEqual(parseIntent('Open Task Manager').type,'system');
  assert.equal(parseIntent('Write a poem about memory').type,'ai');
  assert.equal(parsePcInfo('what is the windows key for'),null);
});
test('answers use the operating system’s own numbers',async()=>{
  const os=fakeOs(),sleep=async()=>{};
  assert.equal((await runPcInfo('memory',{os})).message,'This PC has 16 GB of memory (RAM). 4 GB is free right now, so 75% is in use.');
  assert.match((await runPcInfo('memory',{os:fakeOs({freemem:()=>1073741824})})).message,/94% is in use\. That’s nearly full/);
  assert.equal((await runPcInfo('windows-version',{os})).message,'This PC runs Windows 11 Pro (build 22631).');
  assert.equal(windowsName(fakeOs({release:()=>'10.0.19045'})).name,'Windows 10 Pro');
  assert.equal((await runPcInfo('computer-name',{os})).message,'This PC is called “ANNA-LAPTOP”.');
  assert.equal((await runPcInfo('uptime',{os})).message,'This PC has been on for 3 days and 2 hours since its last restart.');
  assert.match((await runPcInfo('ip',{os})).message,/^This PC’s address on your network is 192\.168\.1\.23\. It also has 172\.20\.0\.1/);
  assert.deepEqual(localAddresses(fakeOs({networkInterfaces:()=>({})})),[]);
  assert.match((await runPcInfo('cpu',{os,sleep})).message,/It’s an Intel Core i7-1165G7 @ 2\.80GHz with 8 threads\.$/);
  const h=(await runPcInfo('health',{os:fakeOs({uptime:()=>9*86400}),sleep,disk:async()=>({free:5e9,total:256e9})})).message;
  assert.match(h,/^Processor: /);assert.match(h,/Disk: 2% free/);assert.match(h,/nearly full/);assert.match(h,/hasn’t restarted in 9 days/);
  assert.equal(duration(59),'1 minute');assert.equal(duration(3600),'1 hour');assert.equal(duration(90061),'1 day and 1 hour');
});
test('the internet check reaches Windows’ own test address, reports time, and explains each failure',async()=>{
  let asked;const ok=async url=>{asked=url;return {ok:true,text:async()=>'Microsoft Connect Test'};};
  let t=0;const r=await checkInternet({fetch:ok,now:()=>(t+=60)});assert.equal(asked,CONNECT_TEST);assert.deepEqual(r,{ok:true,ms:60});
  assert.equal((await checkInternet({fetch:async()=>({ok:true,text:async()=>'<html>Hotel login</html>'})})).reason,'portal');
  assert.equal((await checkInternet({fetch:async()=>{throw new Error('ENOTFOUND');}})).reason,'offline');
  const os=fakeOs();
  assert.match((await runPcInfo('internet',{os,fetch:ok})).message,/^Your internet is working\. Talby reached Microsoft’s connection test in \d+ ms/);
  assert.match((await runPcInfo('internet',{os,fetch:async()=>({ok:true,text:async()=>'portal'})})).message,/sign-in page/);
  assert.match((await runPcInfo('internet',{os:fakeOs({networkInterfaces:()=>({})}),fetch:async()=>{throw new Error('x');}})).message,/isn’t connected to any network/);
});
test('“turn up the volume a lot” and “how long until my timer is done” are instant',()=>{
  assert.deepEqual(parseIntent('Turn up the volume a lot'),{type:'system',control:'volume-up',step:20});
  assert.deepEqual(parseIntent('How long until my timer is done'),{type:'timer-list'});
});
test('print, save and airplane mode get the right instant action',async()=>{
  assert.deepEqual(parseIntent('Print this'),{type:'keys',combo:'ctrl+p',repeat:1});
  assert.deepEqual(parseIntent('Save this'),{type:'keys',combo:'ctrl+s',repeat:1});
  assert.equal(parseIntent('Print my resume').type,'ai');
  assert.deepEqual(parseIntent('Turn on airplane mode'),{type:'system',control:'settings',page:'airplane'});
  const {runSystemAction}=require('../src/core/system-controls.cjs');let opened;
  const r=await runSystemAction({type:'system',control:'settings',page:'airplane'},{openSettings:async u=>{opened=u;}});
  assert.equal(opened,'ms-settings:network-airplanemode');assert.match(r.message,/doesn’t let apps flip it/);
});
test('“Sign out” is a power action that always asks first and never forces apps closed',()=>{
  const e=require('../src/core/everyday-extras.cjs');
  for(const t of ['Log me out','Sign out','Sign out of Windows','Log off'])assert.deepEqual(parseIntent(t),{type:'power',op:'signout'},t);
  assert.deepEqual(e.powerArgs({type:'power',op:'signout'}),['/l']);
  assert.match(e.powerMessage({type:'power',op:'signout'}),/ask before closing apps with unsaved work/);
});
test('“Why is my PC slow?” names the apps holding memory from Windows’ own process list, adding up each app and leaving Windows services out',async()=>{
  const csv=['"chrome.exe","100","Console","1","1,200,000 K"','"chrome.exe","101","Console","1","2,000,000 K"','"svchost.exe","4","Services","0","900,000 K"','"Memory Compression","5","Services","0","1,500,000 K"','"Teams.exe","7","Console","1","700,000 K"','"notepad.exe","9","Console","1","20,000 K"'].join('\r\n');
  const top=topMemory(csv);assert.deepEqual(top.map(t=>t.name),['Chrome','Teams','Notepad']);
  const sleep=async()=>{};let asked;
  const h=(await runPcInfo('health',{os:fakeOs({freemem:()=>1073741824}),sleep,run:async(file,args)=>{asked=[file,...args].join(' ');return csv;}})).message;
  assert.match(asked,/WorkingSetPrivate|tasklist\.exe \/fo csv \/nh/);assert.match(h,/Using the most memory: Chrome 3\.1 GB, Teams 684 MB/);assert.match(h,/Chrome holds 3\.1 GB of it\. Say “Close Chrome”/);
  const quiet=(await runPcInfo('health',{os:fakeOs(),sleep,run:async()=>{throw new Error('no tasklist');}})).message;assert.doesNotMatch(quiet,/Using the most memory/);
});
test('everyday “what is slowing my PC / using my memory” questions get the health check, not the AI',()=>{
  for(const q of ['What is slowing down my computer?','What is using all my memory?','Which app uses the most memory?','What’s eating my RAM?'])assert.deepEqual(parseIntent(q),{type:'system',control:'health'},q);
});
test('“Why is my PC slow?” reports the same memory figure Task Manager shows, and falls back to tasklist when Windows won’t give it',async()=>{
  const {privateMemory}=require('../src/core/pc-info.cjs');
  const out=['_Total|9000000000','Idle|8192','chrome|1000000000','chrome#1|500000000','talby|200000000','talby#1|100000000','svchost#12|4000000000'].join('\r\n');
  assert.deepEqual(privateMemory(out),[{name:'Chrome',bytes:1500000000},{name:'Talby',bytes:300000000}]);
  const sleep=async()=>{},csv='"chrome.exe","100","Console","1","3,000,000 K"';
  const say=run=>runPcInfo('health',{os:fakeOs(),sleep,run}).then(r=>r.message);
  assert.match(await say(async file=>/powershell/.test(file)?out:csv),/Using the most memory: Chrome 1\.4 GB, Talby 286 MB/);
  assert.match(await say(async file=>{if(/powershell/.test(file))throw new Error('blocked');return csv;}),/Using the most memory: Chrome 2\.9 GB/);
});
