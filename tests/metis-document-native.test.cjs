const test=require('node:test'),assert=require('node:assert/strict');
const {runCloudAction}=require('../src/core/cloud-actions.cjs');
const {registerLabels}=require('../src/core/window-labels.cjs');
const goal='Open Notepad and write a short paragraph about the sea';
for(const mode of ['success','selected','dirty','other window','duplicate','unreadable','missing text','tab changed']){
  test('restored Notepad tab '+mode,async()=>{
    let opened=false,added=0,writes=0,asks=0;
    const look=async()=>{
      if(!opened)return {window:{app:'chrome',handle:'A',pid:1},items:[]};
      const window={app:'Notepad',handle:'B',pid:mode==='other window'&&added?3:2,
        title:added?(mode==='tab changed'&&asks?'Other.txt - Notepad':(writes?'*':'')+'Χωρίς τίτλο - Σημειωματάριο'):'*Private.txt - Notepad'};
      registerLabels(window,async()=>({window,texts:[]}),async(ref,text)=>{
        assert.equal(ref,'2');
        if(mode==='unreadable')throw Error('unreadable');
        return {window,ready:mode!=='selected',empty:mode!=='dirty'&&!writes,
          match:mode==='duplicate'&&text!==' '||writes>0&&mode!=='missing text'};
      });
      return {window,items:[{ref:'1',kind:'Button',name:'Προσθήκη νέας καρτέλας'},{ref:'2',kind:'Document',state:'focused',name:'Editor'}]};
    };
    const r=await runCloudAction({goal,look,capable:true,settle:0,open:async()=>opened=true,
      click:async item=>{assert.equal(item.ref,'1');added++},words:async()=>'',
      keys:async step=>{assert.equal(step.text,'Sea waves.');writes++},
      ask:async m=>{asks++;assert.doesNotMatch(JSON.stringify(m),/Private|Editor/);return JSON.stringify({steps:[{do:'type',text:'Sea waves.'}],finished:false,expect:'',say:''})}});
    assert.equal(added,1);
    assert.equal(writes,['success','missing text'].includes(mode)?1:0);
    assert.equal(r.state==='done',mode==='success');
    if(['dirty','selected','unreadable','other window'].includes(mode))assert.equal(asks,0);
  });
}
