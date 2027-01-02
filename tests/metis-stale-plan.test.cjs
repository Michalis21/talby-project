const test=require('node:test'),assert=require('node:assert/strict');
const {runCloudAction}=require('../src/core/cloud-actions.cjs');
const reply=steps=>JSON.stringify({steps,finished:false,expect:'',say:''});
const frame=w=>({window:{app:'chrome',pid:42,handle:'A',title:'Review',...w},
  items:['Review','More','Options'].map((name,i)=>({kind:'Button',name,ref:String(i+1)}))});
for(const step of [{do:'open',name:'Word'},{do:'search',text:'weather forecast'}]){
  for(const change of [{title:'Other tab'},{pid:43}]){
    test('stale '+step.do+' after '+Object.keys(change)[0]+' change',async()=>{
      let planned=false,opened=0;
      const r=await runCloudAction({goal:'Review the weekly report',capable:true,settle:0,
        look:async()=>frame(planned?change:{}),words:async()=>'',
        ask:async()=>{planned=true;return reply([step])},open:async()=>{opened++}});
      assert.equal(r.state,'paused');assert.equal(opened,0);
    });
  }
}
test('same browser handle with a different title drops queued paste',async()=>{
  let navigated=false,writes=0,plans=0;
  const r=await runCloudAction({goal:'Review the weekly report',capable:true,settle:0,
    look:async()=>frame(navigated?{title:'Other tab'}:{}),words:async()=>'',
    click:async()=>{navigated=true},keys:async()=>{writes++},
    ask:async()=>++plans===1?reply([{do:'click',n:1},{do:'key',combo:'ctrl+v'}]):
      JSON.stringify({steps:[],finished:true,expect:'Reviewed',say:''})});
  assert.equal(writes,0);assert.equal(plans,2);assert.equal(r.state,'unproven');
});
test('search replans before using the results page even when its title is unchanged',async()=>{
  let plans=0,writes=0,opens=0;
  await runCloudAction({goal:'Review the weekly report',capable:true,settle:0,
    look:async()=>frame({}),words:async()=>'',open:async()=>{opens++;return true},keys:async()=>{writes++},
    ask:async()=>++plans===1?reply([{do:'search',text:'weather forecast'},{do:'key',combo:'ctrl+v'}]):
      JSON.stringify({steps:[],finished:true,expect:'Reviewed',say:''})});
  assert.equal(opens,1);assert.equal(writes,0);assert.equal(plans,2);
});
