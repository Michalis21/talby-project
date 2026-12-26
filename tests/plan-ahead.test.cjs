'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const ca=require('../src/core/cloud-actions.cjs');
test('a whole multi-screen task is planned once and pressed by name (CAT-A604)',async()=>{
  const screens=[['File'],['Save as','Delete'],['PDF'],['Done']];let at=0,asked=0;
  const pressed=[],look=async()=>({window:{handle:1,app:'editor',title:'Editor '+at},items:screens[at].map((name,i)=>({ref:'r'+at+i,name,kind:'Button'}))});
  const out=await ca.runCloudAction({goal:'export this as a PDF',look,words:async()=>'',click:async item=>{pressed.push(item.name);at++;},keys:async()=>{},open:async()=>true,settleMs:1,
    ask:async()=>{asked++;return JSON.stringify({steps:[{do:'click',n:1},{do:'click',name:'Save as'},{do:'click',name:'PDF'}],finished:true,expect:'Done',say:''});}});
  assert.deepEqual(pressed,['File','Save as','PDF']);assert.equal(asked,1);assert.equal(out.state,'done');
});
test('a named step still waits for a yes when it can’t be undone (CAT-A604)',async()=>{
  let at=0;const out=await ca.runCloudAction({goal:'remove the old draft',look:async()=>({window:{handle:1,app:'editor',title:'T'+at},items:[{ref:'a'+at,name:at?'Delete':'Draft',kind:'Button'}]}),words:async()=>'',click:async()=>{at++;},keys:async()=>{},open:async()=>true,settleMs:1,
    ask:async()=>JSON.stringify({steps:[{do:'click',n:1},{do:'click',name:'Delete'}],finished:true,expect:'',say:''})});
  assert.equal(out.state,'approval');assert.equal(at,1);
});
