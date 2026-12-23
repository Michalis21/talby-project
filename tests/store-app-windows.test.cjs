'use strict';
const test=require('node:test'),assert=require('node:assert');
const {runWindowAction}=require('../src/core/window-control.cjs');

const host=(windows,sent=[])=>({call:async request=>{if(request.action==='apps')return {windows};sent.push(request);return {state:'closed',closed:true,window:windows[0]};}});
test('a minimized Store app is still found by its name, in Greek Windows too',async()=>{
  const windows=[{handle:'A1',pid:7,app:'ApplicationFrameHost',title:'Αριθμομηχανή'}];
  const open=await runWindowAction({type:'window',op:'check',app:'calculator'},{host:host(windows)});
  assert.match(open.message,/^Yes, Calculator is open/);
});
test('another app in the same frame is not taken for it',async()=>{
  const windows=[{handle:'A1',pid:7,app:'ApplicationFrameHost',title:'Settings'},{handle:'A2',pid:8,app:'ApplicationFrameHost',title:'Calculator tips'}];
  const open=await runWindowAction({type:'window',op:'check',app:'calculator'},{host:host(windows)});
  assert.match(open.message,/^No, /);
});
