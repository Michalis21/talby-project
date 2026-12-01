'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {prepareTarget,checkBrowserTarget}=require('../src/core/action-target.cjs');
test('disconnected Windows access explains the required permission before resolving a target',async()=>{
  let resolved=false;const desktop={snapshot:()=>({enabled:false,windows:[]}),currentIndex:async()=>{resolved=true;return 1;}};
  await assert.rejects(prepareTarget({type:'desktop-inspect',index:1},{desktop}),/Enable Window access/);
  await assert.rejects(prepareTarget({type:'desktop-position',index:'current',position:'left'},{desktop}),/Enable Window access/);assert.equal(resolved,false);
});
test('folder labels are pinned to an existing grant before review, without creating another grant',async()=>{
  const folder={id:'11111111-1111-4111-8111-111111111111',label:'Project',mode:'create'};
  const ready=await prepareTarget({type:'folder-create',folder:'Project',relative:'note.txt',text:'Hello'},{scope:'local',folders:{folder:async(scope,reference)=>{assert.equal(scope,'local');assert.equal(reference,'Project');return folder;}}});
  assert.equal(ready.action.folder,folder.id);assert.equal(ready.target.resourceId,folder.id);assert.equal(ready.target.label,'Project / note.txt');
});
test('current window resolves once to a concrete connected index before approval',async()=>{
  let calls=0;const ready=await prepareTarget({type:'desktop-position',index:'current',position:'left'},{desktop:{currentIndex:async()=>{calls++;return 7;},snapshot:()=>({windows:[{index:7,id:'grant-7',title:'Chosen window',mode:'manage'}]})}});
  assert.equal(calls,1);assert.equal(ready.action.index,7);assert.equal(ready.target.resourceId,'grant-7');
});
test('changing browser selection cannot retarget an approved request; replacing the document identity fails closed',async()=>{
  const grants=new Map([['one',{id:'one',url:'https://one.example/',title:'One',mode:'read',clientId:'client-one'}],['two',{id:'two',url:'https://two.example/',title:'Two',mode:'read',clientId:'client-two'}]]);
  let selected='one';const browser={snapshot:()=>({selected,shared:[...grants.values()]}),grant:id=>{if(!grants.has(id))throw new Error('Grant expired');return grants.get(id);}};
  const ready=await prepareTarget({type:'browser-read'},{browser});selected='two';assert.equal(checkBrowserTarget(browser,ready.browser),'one');
  grants.get('one').url='https://changed.example/';assert.throws(()=>checkBrowserTarget(browser,ready.browser),/changed/);
  grants.delete('one');assert.throws(()=>checkBrowserTarget(browser,ready.browser),/expired/);
});
