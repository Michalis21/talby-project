'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const n=require('../src/core/nearby-devices.cjs');
const {hasEar}=require('../src/core/sound-device.cjs');
const {runSystemAction}=require('../src/core/system-controls.cjs');
const isEar=d=>hasEar([d]),out=(name,current,form)=>({id:name,name,current,form});
const LIST=JSON.stringify({devices:[
  {id:'BTHENUM\\DEV_AABBCCDDEEFF\\7&1&0&BLUETOOTHDEVICE_AABBCCDDEEFF',name:'WH-1000XM4',on:true,battery:null},
  {id:'BTHENUM\\{0000111E-0000-1000-8000-00805F9B34FB}_VID&0002054C\\7&1&0&AABBCCDDEEFF_C00000000',name:'WH-1000XM4 Hands-Free AG',on:null,battery:80},
  {id:'BTHLE\\DEV_112233445566\\7&2&0&112233445566',name:'MX Master 3',on:true,battery:15},
  {id:'BTHENUM\\DEV_998877665544\\7&1&0&X_998877665544',name:'JBL Buds',on:false,battery:null}]});

test('asked the way people ask (CAT-A416)',()=>{
  const what=text=>interpretRequest(text).what;
  for(const text of ['Are my headphones connected?','Is my headset still connected?','How much battery do my headphones have?','Headphone battery','Are my AirPods charged?'])assert.equal(what(text),'headphones',text);
  for(const text of ['Mouse battery','Is my mouse battery low?','What’s connected over Bluetooth?','What bluetooth devices do I have?','How much battery is left on my mouse?'])assert.equal(what(text),'bluetooth-devices',text);
  for(const text of ['How much battery is left?','Is my battery low?'])assert.equal(interpretRequest(text).control,'battery',text);
  assert.equal(interpretRequest('Connect to my headphones').control,'bluetooth-settings');
  for(const text of ['What is a wireless mouse?','Is my keyboard working?'])assert.notEqual(interpretRequest(text).type,'system',text);
});
test('the entries of one device are read as one',()=>{
  const d=n.groupDevices(LIST);assert.deepEqual(d,[{name:'WH-1000XM4',on:true,battery:80},{name:'MX Master 3',on:true,battery:15},{name:'JBL Buds',on:false,battery:null}]);
  assert.equal(n.groupDevices('x'),null);assert.deepEqual(n.groupDevices('{"devices":[]}'),[]);
  assert.equal(n.devicesMessage(d),'Connected over Bluetooth: WH-1000XM4 (80%) and MX Master 3 (15%). MX Master 3 needs charging soon.');
  assert.match(n.devicesMessage([]),/^Nothing is paired/);assert.match(n.devicesMessage(d.slice(2)),/^Nothing is connected over Bluetooth right now\. JBL Buds is paired/);
});
test('connected is not the same as playing',()=>{
  const d=n.groupDevices(LIST),say=(outputs,devices=d)=>n.headphonesMessage(outputs,devices,isEar);
  assert.equal(say([out('Headphones (WH-1000XM4 Stereo)',true,3)]),'Yes. Your sound plays through WH-1000XM4. 80% battery left.');
  assert.match(say([out('Speakers (Realtek)',true,1),out('Headphones (WH-1000XM4 Stereo)',false,3)]),/is connected, but the sound plays through Speakers \(Realtek\)\. Say “Switch to my headphones”/);
  assert.match(say([out('Speakers (Realtek)',true,1)],d.slice(2)),/^No\. JBL Buds is paired with this PC but not connected/);
  assert.match(say([out('Speakers (Realtek)',true,1)],null),/^No, Windows doesn’t see any headphones right now\. The sound plays through Speakers/);
  assert.match(say([out('Headphones (WH-1000XM4 Stereo)',true,3)],[{name:'WH-1000XM4',on:true,battery:12}]),/Only 12% battery is left, so charge them soon/);
});
test('Windows staying silent about Bluetooth never hides the answer about sound',async()=>{
  const ask=(what,run)=>runSystemAction({type:'system',control:'state',what},{host:{call:async()=>({devices:[out('Headset (USB)',true,5)]})},pcInfo:{run}});
  assert.match((await ask('headphones',async()=>{throw new Error('no');})).message,/^Yes\. Your sound plays through Headset \(USB\)/);
  await assert.rejects(ask('bluetooth-devices',async()=>{throw new Error('no');}),/didn’t share its list/);
  assert.match((await ask('bluetooth-devices',async()=>LIST)).message,/^Connected over Bluetooth/);
});
