const test=require('node:test'),assert=require('node:assert/strict');
const {actionReceipt,exportFormat}=require('../src/core/action-receipt.cjs');
const {runCloudAction}=require('../src/core/cloud-actions.cjs');
const goal='Export this design as a PNG';
test('match the requested format without retaining filenames',()=>{
  const read=actionReceipt(goal,'Download now');
  assert.equal(read([],'Private slide.png downloaded',''),'PNG export confirmed');
  assert.equal(read([],'Private slide.png downloaded','private slide png downloaded'),null);
  assert.equal(read([{kind:'Button',name:'PNG export complete'}],'PNG export complete',''),null);
  assert.equal(read([{kind:'Edit'}],'PNG export complete',''),null);
  assert.equal(actionReceipt('Save this image as a JPG','Save')([],'Saved as JPEG',''),'JPG export confirmed');
  assert.equal(exportFormat(goal+' and email it'),null);
});
for(const label of ['PNG export complete','Download now done','Report.pdf saved','PNG export failed']){
  test('verify download '+label,async()=>{
    let clicks=0;
    const r=await runCloudAction({goal,capable:true,settle:0,
      look:async()=>({window:{app:'chrome',title:'Design',handle:'A',pid:2},items:[{ref:'1',kind:'Button',name:'Download now'}]}),
      words:async()=>clicks?label:'',
      click:async()=>{clicks++},
      ask:async()=>JSON.stringify({steps:[{do:'click',n:1}],finished:true,expect:label,say:''})});
    assert.equal(clicks,1);
    assert.equal(r.state,label==='PNG export complete'?'done':'unproven');
  });
}
