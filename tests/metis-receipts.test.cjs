const test=require('node:test');
const assert=require('node:assert/strict');
const {playerClock,nextAction}=require('../src/core/guarded-workflows.cjs');
const {runCloudAction}=require('../src/core/cloud-actions.cjs');
const draft=require('../scripts/draft-editor.cjs');

for(const mode of ['delayed','replaced','never']){
  test('draft receipt '+mode+' without repeating save',async()=>{
    const {s,deps}=draft.editor();
    const look=deps.look;
    let polls=0;
    deps.look=async()=>{
      const frame=await look();
      if(mode==='replaced'&&polls>0)frame.window.started='other';
      return frame;
    };
    deps.words=async()=>s.saved&&++polls>=3&&mode!=='never'?'Draft saved':s.body;
    const result=await runCloudAction({goal:draft.goal,...deps,settle:2,capable:true,
      ask:async()=>JSON.stringify({steps:[{do:'type',text:'May I take next Friday off?'}],finished:false,expect:'',say:''})});
    assert.equal(result.state,mode==='delayed'?'done':'unproven');
    assert.equal(s.did.filter(x=>x==='click Save draft').length,1);
    assert.ok(draft.pass(s));
  });
}
test('player timing spans minute boundaries and rejects contradictory clocks',()=>{
  const read=name=>playerClock([{name}]).elapsed;
  assert.equal(read('1 minute of 3 minutes'),60);
  assert.equal(read('1 hour 1 second of 2 hours'),3601);
  assert.equal(read('1:02:03 / 2:00:00'),3723);
  const items=[{name:'Pause (k)',kind:'Button'},{name:'0:00 / 3:20'}];
  const check=()=>nextAction({kind:'play',query:'ambient'},{window:{app:'chrome',title:'Ambient - YouTube'},items},'',[]);
  assert.equal(check(),null);
  items[1].name='0:05 / 3:20';
  assert.ok(check().proof);
  items.push({name:'0:02 / 3:20'});
  assert.equal(check(),null);
  items.pop();
  items.push({name:'Visit advertiser'});
  assert.equal(check(),null);
});
test('source control opens without shortcut hints, existing text is preserved',()=>{
  const items=[{kind:'TabItem',name:'Source Control',ref:'a'}];
  const check=moves=>nextAction({kind:'commit',message:'test'},{window:{app:'Code',title:'Source Control - Visual Studio Code'},items},'',moves);
  assert.equal(check([]).want.ref,'a');
  items.push({name:'Commit message',kind:'Edit',state:'focused',ref:'b',value:'in progress'},{name:'Staged Changes (1)'});
  assert.equal(check(items.slice(0,2)),null);
});
