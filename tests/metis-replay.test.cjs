const test=require('node:test'),assert=require('node:assert/strict');
const {runCloudAction}=require('../src/core/cloud-actions.cjs');
for(const [app,action,proof] of [['Photo editor','Crop','Cropped'],['Spreadsheet','Insert chart','Chart inserted'],['Video editor','Split clip','Clip split']]){
  for(const mode of ['moved','interrupted','wrong window']){
    test(app+' replay '+mode,async()=>{
      let reads=0,clicks=0;
      const result=await runCloudAction({goal:action,settle:2,
        known:{moves:[{do:'click',name:action,kind:'Button'}],expect:proof},
        look:async()=>{
          reads++;
          return {window:{app,title:'Sample',pid:42,handle:mode==='wrong window'&&reads>2?'B':'A'},
            items:clicks?[{ref:'9',kind:'Text',name:proof}]:reads<4?[]:[{ref:'8',kind:'Button',name:action}]};
        },
        words:async()=>clicks?proof:'',paused:()=>mode==='interrupted'&&reads>=3,
        click:async i=>{assert.equal(i.ref,'8');clicks++},ask:async()=>assert.fail('should recover locally')});
      assert.equal(clicks,mode==='moved'?1:0);
      assert.equal(result.state,mode==='moved'?'done':'paused');
    });
  }
}
