'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const w=require('../src/core/whats-wrong.cjs'),{interpretRequest}=require('../src/core/request-routing.cjs'),{runSystemAction,validateSystemStep,describeControl}=require('../src/core/system-controls.cjs');
const {validateActionResult}=require('../src/core/action-registry.cjs'),{mayRunLater}=require('../src/core/later.cjs');
const about=t=>{const a=interpretRequest(t);return a.control==='check'?a.about:a.type;};
// A stand-in for Windows: the helper, the registry and the privacy page.
function windows({mic={present:true,name:'Headset (Jabra)',level:80,muted:false},denied='',using='',apps=[],busy=5,battery={present:true,percent:60},brightness=100,bin={size:0},stuck=false,defender}={}){
  const calls=[],opened=[];
  const host={call:async p=>{calls.push(p);
    if(p.action==='microphone'){if(p.open&&!stuck){mic={...mic,muted:false,level:mic.level<20?80:mic.level};}return mic;}
    if(p.action==='busy')return {busy,apps};if(p.action==='bin')return bin;if(p.action==='status')return {battery,brightness};throw new Error(p.action);}};
  const run=async(file,args)=>{
    if(file==='reg.exe'&&args.includes('Value'))return `\r\n    Value    REG_SZ    ${args[1].startsWith('HKCU')&&(args[1].endsWith('NonPackaged')?denied==='desktop':denied==='all')?'Deny':'Allow'}\r\n`;
    if(file==='reg.exe')return using&&args[1].startsWith('HKCU')?`HKEY_CURRENT_USER\\x\\microphone\\NonPackaged\\C:#Apps#${using}.exe\r\n    LastUsedTimeStart    REG_QWORD    0x1db54a3c0d2a000\r\n    LastUsedTimeStop    REG_QWORD    0x0\r\n`:'';
    if(defender)return JSON.stringify(defender);throw new Error('not here');};
  const go=async text=>{const step=validateSystemStep(interpretRequest(text)),got=await runSystemAction(step,{host,openSettings:async uri=>opened.push(uri),pcInfo:{run,mine:[],bootedAt:0},diskSpace:async()=>({drive:'C:',free:4.2e9,total:237e9})});validateActionResult('system',got,step);return got.message;};
  return {calls,opened,go};
}
test('a complaint is heard the way people say it, and a story is not (CAT-A440)',()=>{
  const all={unheard:['Nobody can hear me','no one can hear me on the call',"They can't hear me on Zoom","Why can't they hear me?",'my mic is muted',"my microphone isn't working",'the mic is not working',"people can't hear me in Teams",'fix my mic'],
    hot:['my laptop is hot','My PC is so loud','why is my computer so hot','the fan is really loud',"my laptop's fan won't stop",'my computer is overheating','Ugh, my laptop is overheating again','why are my fans loud'],
    drain:['my battery drains so fast',"my battery doesn't last",'why does my battery die so fast?',"what's draining my battery",'my laptop battery is dying quickly'],
    full:['my disk is full','my C drive is almost full',"I'm running out of space",'not enough space','my computer is full',"what's eating my storage"],
    safe:['is my computer safe?','Do I have a virus?','is my antivirus on','am I protected','check my PC for viruses']};
  for(const [name,list] of Object.entries(all))for(const t of list)assert.equal(about(t),name,t);
  for(const t of ['nobody can hear me cry in this novel','my coffee is hot','my day is full','is it safe to eat raw eggs','my social battery drains fast around people','write a story about a hot laptop','is my password safe'])assert.notEqual(interpretRequest(t).control,'check',t);
});
test('a switch Talby already has is found from the complaint too',()=>{
  assert.deepEqual(interpretRequest('caps lock is stuck'),{type:'system',control:'caps-lock',state:'off'});assert.equal(interpretRequest('my keyboard types capitals').control,'caps-lock');assert.equal(interpretRequest('why am I typing in all caps?').control,'caps-lock');
  assert.equal(interpretRequest('my screen is yellow').control,'nightlight-settings');assert.equal(interpretRequest('stop the notifications').page,'notifications');assert.deepEqual(interpretRequest('turn on live captions'),{type:'start-app',name:'live captions'});
});
test('nobody can hear me: the real cause is found, and only that is changed',async()=>{
  let pc=windows({mic:{present:true,name:'Headset (Jabra)',level:80,muted:true}});
  assert.equal(await pc.go('Nobody can hear me'),'Headset (Jabra) was muted in Windows. It’s on now, at 80%. Try again.');
  pc=windows({mic:{present:true,name:'Mic',level:4,muted:false}});assert.match(await pc.go('Nobody can hear me'),/turned down to 4% in Windows\. It’s on now, at 80%/);
  pc=windows({denied:'desktop'});assert.match(await pc.go('Nobody can hear me'),/blocking the microphone for desktop apps/);assert.deepEqual(pc.opened,['ms-settings:privacy-microphone']);assert.ok(!pc.calls.some(c=>c.open));
  pc=windows({using:'ms-teams'});assert.match(await pc.go('Nobody can hear me'),/Teams is listening to it.*Ctrl\+Shift\+M/);assert.ok(!pc.calls.some(c=>c.open));
  assert.match(await windows().go('Nobody can hear me'),/no app is listening.*choose “Headset \(Jabra\)”/);
  assert.match(await windows({mic:{present:false}}).go('Nobody can hear me'),/doesn’t see any microphone/);
  await assert.rejects(windows({mic:{present:true,level:50,muted:true},stuck:true}).go('Nobody can hear me'),/kept the microphone muted/);
});
test('the app that works the PC hardest is named, and Windows’ own work is not blamed on the person',async()=>{
  assert.equal(await windows({busy:70,apps:[{name:'chrome',share:40.2},{name:'chrome',share:12},{name:'Teams',share:11},{name:'Idle',share:30}]}).go('My laptop is hot'),'Chrome is working your PC the hardest, with 52% of the processor. Teams is next, with 11%. Say “Close Chrome” if you’re done with it.');
  assert.match(await windows({busy:60,apps:[{name:'MsMpEng',share:55}]}).go('the fan is loud'),/^Windows’ virus scan .*stops by itself/);
  assert.match(await windows({busy:3,apps:[{name:'chrome',share:2}]}).go('my pc is hot'),/^Nothing is working your PC hard right now: the processor is 3% busy/);
  const talby=w.hotMessage({busy:40,apps:[{name:'electron',share:38}]});assert.match(talby,/^Talby .*That’s me/);assert.doesNotMatch(talby,/Close/);
  assert.match(await windows({apps:[{name:'chrome',share:20}]}).go('my battery drains fast'),/^Chrome is using the most power .*screen is at 100%/);
  assert.match(await windows({battery:{present:false}}).go('my battery drains fast'),/no battery/);
});
test('a full disk: what is left, and the quickest place to win space back',async()=>{
  assert.match(await windows({bin:{size:6.1e9}}).go('my disk is full'),/^You have 4\.2 GB left out of 237 GB\. The quickest place to win space back: 6\.1 GB in the Recycle Bin/);
  assert.match(w.fullMessage({free:1e11,total:2e11},{}),/^It isn’t full/);assert.match(w.fullMessage({free:1e9,total:2e11},{bin:{size:1e9},downloads:{bytes:9e9,partial:true}}),/spaces? .*more than 9\.0 GB in Downloads.*, and 1\.0 GB in the Recycle Bin/);
});
test('is my computer safe: Windows’ own answer, never a guess',async()=>{
  assert.equal(await windows({defender:{on:true,list:0,quick:2,full:4294967295,other:''}}).go('Is my computer safe?'),'Yes. Windows’ virus protection is on and up to date. The last scan was 2 days ago.');
  assert.match(await windows({defender:{on:false,list:0,quick:4294967295,full:4294967295,other:''}}).go('am I protected'),/^Not fully/);
  assert.match(w.safeMessage({on:true,list:30,quick:1}),/^Mostly.*30 days old/);assert.match(w.safeMessage({on:false,other:'Norton 360'}),/^Norton 360 protects this PC/);
  await assert.rejects(windows().go('Is my computer safe?'),/Open Windows Security/);
});
test('a check never runs unattended, and it says beforehand what it may do',()=>{
  const step={type:'system',control:'check',about:'unheard'};assert.equal(mayRunLater(step),false);assert.match(describeControl(step),/unmute the microphone if/);
  for(const bad of [{about:'other'},{},{about:'hot',level:3}])assert.throws(()=>validateSystemStep({type:'system',control:'check',...bad}));
  for(const a of w.ABOUT)assert.ok(w.LABELS[a]);
  const cs=fs.readFileSync(path.join(__dirname,'../desktop/native-host/TalbySystemHost.cs'),'utf8');for(const a of ['busy','bin'])assert.ok(cs.includes(`action=="${a}"`));
});
