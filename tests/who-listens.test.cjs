'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {validateAction}=require('../src/core/action-registry.cjs');
const {runSystemAction}=require('../src/core/system-controls.cjs');
const {readUses,usesMessage,readWhoUses,liveNames,nameOf}=require('../src/core/who-listens.cjs');
const {RuleWatch,cleanRules,addedMessage,toldMessage}=require('../src/core/rules.cjs');
const {hasEar}=require('../src/core/sound-device.cjs');
const NOW=new Date(2026,11,22,15,0).getTime(),MIN=60000,ft=ms=>'0x'+(ms?(BigInt(ms)+11644473600000n)*10000n:0n).toString(16);
const ROOT='HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\';
const note=(key,start,stop)=>`${ROOT}webcam\\${key}\r\n    Value    REG_SZ    Allow\r\n    LastUsedTimeStart    REG_QWORD    ${ft(start)}\r\n    LastUsedTimeStop    REG_QWORD    ${ft(stop)}\r\n\r\n`;
const ZOOM='NonPackaged\\C:#Users#sam#AppData#Zoom#bin#Zoom.exe',TALBY='NonPackaged\\C:#Program Files#Talby#resources#audio-runtime#python.exe',PY='C:\\Program Files\\Talby\\resources\\audio-runtime\\python.exe';
const what=text=>{const a=interpretRequest(text);return a.type==='system'&&a.control==='state'?a.what:null;};

test('people ask who is watching or listening, and other questions stay questions',()=>{
  for(const text of ['Is my camera on?','Is anyone using my camera?','Which app is using my webcam?','Who used my camera last?','Is someone watching me through my webcam?','Is the camera being used?'])assert.equal(what(text),'camera-use',text);
  for(const text of ['What’s using my microphone?','Is something listening to me?','Am I being recorded?','Is anyone listening in?','Which apps are using the mic right now?'])assert.equal(what(text),'microphone-use',text);
  assert.equal(what('Is my mic muted?'),'microphone');
  for(const text of ['Is my camera working?','Who is watching the game?','Is anyone listening to Coldplay?','Which camera should I buy?','Open the camera'])assert.equal(what(text),null,text);
  validateAction({type:'system',control:'state',what:'camera-use'});
});
test('Windows’ note is read: who has it now, who had it last, and what was never finished before a restart',()=>{
  const uses=readUses(`${ROOT}webcam\r\n    Value    REG_SZ    Allow\r\n\r\n`+note(ZOOM,NOW-5*MIN,0)+note('Microsoft.WindowsCamera_8wekyb3d8bbwe',NOW-90*MIN,NOW-80*MIN)+note('NonPackaged\\C:#Old#obs64.exe',NOW-5000*MIN,0)+note('NonPackaged\\C:#x#never.exe',0,0),{bootedAt:NOW-300*MIN});
  assert.deepEqual(uses.map(u=>[u.name,!u.stop]).slice(0,2),[['Zoom',true],['Camera',false]]);assert.equal(uses.length,3);assert.deepEqual(liveNames(uses),['Zoom'],'a crash before the restart is not a use now');
  assert.equal(usesMessage('camera-use',uses,NOW),'Zoom is using your camera right now, since 14:55. Say “Open camera settings” to decide which apps may.');
  assert.equal(usesMessage('camera-use',uses.slice(1),NOW),'No. Windows sees no app using your camera right now. Camera was the last, today at 13:30.');
  assert.equal(usesMessage('camera-use',[],NOW),'No. Windows sees no app using your camera right now.');
  assert.match(usesMessage('camera-use',[{name:'Chrome',start:NOW-MIN,stop:0}],NOW),/^A page in Chrome is using your camera right now, since 14:59\./);
  assert.equal(nameOf('MSTeams_8wekyb3d8bbwe'),'Teams');assert.equal(nameOf('Contoso.PhotoBooth_1234567890abc'),'Photo Booth');assert.deepEqual(readUses(''),[]);assert.deepEqual(readUses('ERROR: nonsense\r\n    LastUsedTimeStart REG_QWORD'),[]);
});
test('Talby counts itself: “only me”, never “nobody”',async()=>{
  const run=async(file,args)=>{assert.equal(file,'reg.exe');if(args[1].startsWith('HKLM'))throw new Error('no key');return note(TALBY,NOW-60*MIN,0)+note(ZOOM,NOW-1441*MIN,NOW-1440*MIN);};
  const uses=await readWhoUses('microphone-use',{run,mine:[PY]});
  assert.equal(usesMessage('microphone-use',uses,NOW),'Only me, so I can hear you. Windows sees no other app using your microphone. Zoom was the last other one, yesterday at 14:59.');assert.deepEqual(liveNames(uses),[]);
  assert.match(usesMessage('microphone-use',[...uses,{name:'Discord',start:NOW-MIN,stop:0}],NOW),/^Discord is using your microphone right now, since 14:59\. I’m listening too, so I can hear you\./);
  const r=await runSystemAction({type:'system',control:'state',what:'microphone-use'},{host:{},pcInfo:{run,mine:[PY],bootedAt:0}});assert.match(r.message,/^Only me/);
  await assert.rejects(readWhoUses('camera-use',{run:async()=>{throw new Error('blocked');}}),/didn’t say which apps use the camera/);
  // A new account: Windows keeps notes, but no app of this person ever used the camera.
  const missing=Object.assign(new Error('not found'),{code:1});
  assert.deepEqual(await readWhoUses('camera-use',{run:async(_,args)=>{if(args[1].startsWith('HKCU'))throw missing;return '';}}),[]);
  await assert.rejects(readWhoUses('camera-use',{run:async()=>{throw missing;}}),/didn’t say/);
});
test('the lookout says each new app by name and goes on looking',()=>{
  const a=interpretRequest('Tell me when an app uses my camera');assert.deepEqual(a.rule,{on:'camera',tell:'it',every:true});assert.equal(addedMessage(a.rule),'Every time an app uses your camera, I’ll tell you. Say “Stop that rule” to end it.');
  const rules=cleanRules([{id:'1',...a.rule}]),w=new RuleWatch();assert.equal(rules.length,1);
  assert.deepEqual(w.uses(rules,'camera',['Zoom']),[],'already open is not news');assert.deepEqual(w.uses(rules,'camera',['Zoom']),[]);
  const hit=w.uses(rules,'camera',['Zoom','Chrome']);assert.equal(toldMessage(hit[0]),'Chrome just started using your camera. Say “Open camera settings” to decide which apps may.');
  w.uses(rules,'camera',[]);assert.equal(w.uses(rules,'camera',['Zoom']).length,1);assert.deepEqual(w.uses(rules,'microphone',['Zoom']),[]);
  assert.equal(interpretRequest('Warn me if something is listening to me').rule.on,'microphone');
});
test('headphones in or out, not the charger and not the laptop',()=>{
  const rule=text=>interpretRequest(text).rule;
  assert.deepEqual(rule('When I unplug my headphones, pause the music'),{on:'headphones-off',run:'Pause the music',every:true});assert.equal(rule('When I put on my headphones, set the volume to 30').on,'headphones-on');assert.equal(rule('When I unplug my laptop, pause the music').on,'unplug');
  const rules=[{id:'1',on:'headphones-off'},{id:'2',on:'headphones-on'}],w=new RuleWatch(),ids=x=>x.map(r=>r.id).join();
  assert.equal(ids(w.headphones(rules,true)),'');assert.equal(ids(w.headphones(rules,false)),'1');assert.equal(ids(w.headphones(rules,false)),'');assert.equal(ids(w.headphones(rules,true)),'2');
  assert.equal(toldMessage({on:'headphones-off',tell:'it'}),'You just disconnected your headphones.');
  assert.equal(hasEar([{id:'1',name:'Speakers (Realtek)',form:1}]),false);assert.equal(hasEar([{id:'2',name:'Headset (Jabra)',form:5}]),true);assert.equal(hasEar(undefined),false);
});
