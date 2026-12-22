'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {runSystemAction,validateSystemStep,describeControl}=require('../src/core/system-controls.cjs');
const {validateActionResult}=require('../src/core/action-registry.cjs');
const {radioScript}=require('../src/core/radios.cjs');
const {nightLight,wifiInfo,WHAT}=require('../src/core/pc-state.cjs');
const {readyPause}=require('../src/core/request-ready.cjs');
const plain=text=>JSON.parse(JSON.stringify(interpretRequest(text)));
const after=(first,text)=>{const {type,...rest}=interpretRequest(text,{messages:[{role:'user',text:first},{role:'assistant',text:'x'}]});return type==='system'?rest:type;};
const read=async(what,deps)=>{const action={type:'system',control:'state',what},result=await runSystemAction(action,deps);validateActionResult('system',result,action);return result.message;};

test('questions about the PC’s own switches are read, not guessed',()=>{
  for(const [text,what] of [['Is Bluetooth on?','bluetooth'],['Is my wifi off?','wifi'],['Did I leave Bluetooth on?','bluetooth'],['Is dark mode on?','dark-mode'],['Am I in light mode?','dark-mode'],['Is night light on?','night-light'],
    ['What’s the volume?','volume'],['How loud is it?','volume'],['Is my computer muted?','volume'],['How bright is my screen?','brightness'],['What’s my Wi-Fi called?','wifi-name'],['How strong is the wifi signal?','wifi-name']])
    assert.deepEqual(plain(text),{type:'system',control:'state',what},text);
  // Neighbours keep their own meaning.
  assert.equal(plain('Is my wifi working?').control,'internet');
  assert.equal(plain('Turn on Bluetooth').control,'bluetooth-settings');
  assert.equal(plain('Turn the volume up').control,'volume-up');
  assert.equal(plain('How loud is a jet engine?').type,'ai');
  assert.equal(readyPause('is bluetooth on',interpretRequest),0.6,'answered soon after the last word');
});

test('“turn it off” right after changes that same thing, and only then',()=>{
  assert.deepEqual(after('Is Bluetooth on?','Turn it off'),{control:'bluetooth-settings',state:'off'});
  assert.deepEqual(after('Turn off Bluetooth','Turn it back on, please'),{control:'bluetooth-settings',state:'on'});
  assert.deepEqual(after('What’s my Wi-Fi called?','okay, switch it off'),{control:'wifi-settings',state:'off'});
  assert.deepEqual(after('Is dark mode on?','enable it'),{control:'dark-mode',state:'on'});
  assert.deepEqual(after('Is caps lock on?','turn it off'),{control:'caps-lock',state:'off'});
  assert.deepEqual(after('How bright is my screen?','turn it down a bit'),{control:'brightness-down'});
  assert.deepEqual(after('What’s the volume?','turn it down'),{control:'volume-down'});
  assert.deepEqual(after('Is night light on?','turn it off'),{control:'nightlight-settings'});
  assert.equal(after('Tell me a joke','turn it off'),'ai');
  assert.equal(interpretRequest('turn it off').type,'ai');
});

test('volume and brightness come from Windows, and a missing one is said plainly',async()=>{
  const host=status=>({host:{call:async packet=>{assert.deepEqual(packet,{action:'status'});return status;}}});
  assert.equal(await read('volume',host({volume:{level:40,muted:false}})),'The volume is at 40%.');
  assert.equal(await read('volume',host({volume:{level:40,muted:true}})),'The sound is muted. It’s set to 40%.');
  assert.equal(await read('brightness',host({brightness:70})),'The screen is at 70% brightness.');
  await assert.rejects(read('volume',host({volume:null})),/doesn’t see any speakers/);
  await assert.rejects(read('brightness',host({brightness:null})),/outside monitor/);
});

test('dark mode, Night light and the Wi-Fi name use Windows’ own tools with fixed arguments',async()=>{
  const calls=[],tool=out=>({pcInfo:{run:async(file,args)=>{calls.push([file,...args].join(' '));if(out instanceof Error)throw out;return out;}}});
  assert.equal(await read('dark-mode',tool('    AppsUseLightTheme    REG_DWORD    0x0\r\n')),'Dark mode is on.');
  assert.match(await read('dark-mode',tool('    AppsUseLightTheme    REG_DWORD    0x1\r\n')),/^Dark mode is off\./);
  await assert.rejects(read('dark-mode',tool(new Error('x'))),/didn’t say which theme/);
  const data=byte=>`    Data    REG_BINARY    434201000A0201002A06B6A2C0BB062A2B0E${byte}43420100`;
  assert.equal(nightLight(data('15')),true);assert.equal(nightLight(data('13')),false);assert.equal(nightLight(data('99')),null);assert.equal(nightLight(''),null);
  assert.equal(await read('night-light',tool(data('13'))),'Night light is off.');
  await assert.rejects(read('night-light',tool(data('99'))),/Open night light settings/);
  const wlan='    Name                   : Wi-Fi\r\n    SSID                   : Cafe: Corner\r\n    BSSID                  : aa:bb:cc:dd:ee:ff\r\n    Signal                 : 86% \r\n';
  assert.deepEqual(wifiInfo(wlan),{name:'Cafe: Corner',signal:86});
  assert.equal(await read('wifi-name',tool(wlan)),'You’re on “Cafe: Corner”. The signal is strong, at 86%.');
  assert.equal(await read('wifi-name',tool('    State : disconnected\r\n')),'You’re not on Wi-Fi right now.');
  assert.ok(calls.every(call=>/^(?:reg\.exe query HKCU|netsh\.exe wlan show interfaces$)/.test(call)),'only ever reads');
});

test('radios are only looked at',async()=>{
  const radio=answer=>({setRadio:async(kind,state)=>{assert.equal(state,'read');return answer;}});
  assert.equal(await read('bluetooth',radio({found:true,state:'On'})),'Bluetooth is on.');
  assert.match(await read('wifi',radio({found:true,state:'Disabled'})),/^Wi-Fi is off, and Windows is holding it off/);
  assert.match(await read('bluetooth',radio({found:false})),/no Bluetooth/);
  await assert.rejects(read('bluetooth',radio({found:true,state:'Unknown'})),/didn’t say whether Bluetooth/);
  const script=radioScript('bluetooth','read');
  assert.ok(script.indexOf('exit 0}')>0&&script.indexOf('state=$before} -Compress));exit 0')<script.indexOf('SetStateAsync'),'leaves before the switch');
  assert.doesNotMatch(script,/RequestAccessAsync/);
  assert.throws(()=>radioScript('bluetooth','toggle'));
});

test('only known settings can be asked for, and each has a label',()=>{
  assert.throws(()=>validateSystemStep({type:'system',control:'state',what:'camera'}));
  assert.throws(()=>validateSystemStep({type:'system',control:'state',what:'wifi',level:3}));
  for(const what of WHAT)assert.match(describeControl({type:'system',control:'state',what}),/^Read \S/);
});

test('the file that just arrived and the screenshots folder are found by what people call them',()=>{
  for(const text of ['Where did my download go?','Show me my latest download','What did I download last?','Where is the file I downloaded?'])assert.deepEqual(plain(text),{type:'files',op:'recent',folder:'downloads',days:3},text);
  for(const text of ['Open my screenshots folder','Open the folder with my screenshots','Open screenshots'])assert.deepEqual(plain(text),{type:'known-folder',folder:'screenshots'},text);
  assert.equal(plain('Take a screenshot').type,'screenshot');
});
