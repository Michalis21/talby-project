const test=require('node:test'),assert=require('node:assert/strict');
const {runCloudAction}=require('../src/core/cloud-actions.cjs');
for(const mode of ['already','slow','missing','other process','replaced','duplicate','takeover','paused']){
  test('single switch press '+mode,async()=>{
    let clicks=0,reads=0,asked=0;
    const r=await runCloudAction({goal:'Turn on word wrap',capable:true,settle:1,
      paused:()=>mode==='paused'||mode==='takeover'&&reads>0,
      look:async()=>{
        if(clicks)reads++;
        const item={kind:'CheckBox',ref:clicks&&mode==='replaced'?'2':'1',name:'Word wrap',
          state:mode==='already'||clicks&&(mode!=='slow'||reads>=3)?'on':'off'};
        return {window:{app:'notepad',handle:'A',pid:clicks&&mode==='other process'?9:1},
          items:clicks&&mode==='missing'?[]:clicks&&mode==='duplicate'?[item,{...item,ref:'3'}]:[item]};
      },words:async()=>'',click:async()=>{clicks++},ask:async()=>{asked++;throw Error('unexpected')}});
    assert.equal(clicks,['already','paused'].includes(mode)?0:1);
    assert.equal(asked,0);
    assert.equal(r.state,['already','slow'].includes(mode)?'done':['paused','takeover'].includes(mode)?'paused':'unproven');
  });
}
