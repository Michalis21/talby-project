const test=require('node:test'),assert=require('node:assert/strict');
const {runCloudAction}=require('../src/core/cloud-actions.cjs');
for(const change of ['tab','focus','same label','after click','stable']){
  test('input binding '+change,async()=>{
    let planned=false,clicked=false,writes=0;
    const r=await runCloudAction({goal:'Enter a sample',capable:true,settle:0,
      look:async()=>({window:{handle:'1',pid:42,app:'chrome',title:planned&&change==='tab'?'Other':'Sample'},
        items:[{name:'Title',kind:'Edit',ref:planned&&change==='same label'?'new':'1',
          state:planned&&change==='focus'||clicked&&change==='after click'?undefined:'focused'}]}),
      words:async()=>writes?'Entry accepted':'',
      ask:async()=>{planned=true;return JSON.stringify({steps:[...(change==='after click'?[{do:'click',n:1}]:[]),{do:'type',text:'example'}],finished:true,expect:'Entry accepted',say:''})},
      click:async()=>{clicked=true},keys:async()=>{writes++}});
    assert.equal(writes,change==='stable'?1:0);
    assert.equal(r.state,change==='stable'?'done':'paused');
  });
}
test('final dispatch checks tab title against the native reader limit',()=>{
  const {verifyInputWindow}=require('../src/core/input-window.cjs');
  const w={pid:7,handle:'B',started:'1234',title:'Review'};
  assert.throws(()=>verifyInputWindow(w,{...w,title:'Inbox'}),{notStarted:true});
  verifyInputWindow({...w,title:'a'.repeat(180)},{...w,title:'a'.repeat(200)});
});
