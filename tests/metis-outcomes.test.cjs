'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {runCloudAction}=require('../src/core/cloud-actions.cjs');
// Independent state readback. A transition alone must never pass these checks.
for(const [goal,app,sequence,success,wrong] of [
  ['Bold and freeze the first row','EXCEL.EXE',['Row 1','Bold','View','Freeze Panes','Freeze Top Row'],'First row bold\nFirst row frozen','First row bold'],
  ['Set Firefox as my default browser','SystemSettings.exe',['Apps','Default apps','Firefox','Set default'],'Default browser: Firefox','Default browser: Google Chrome'],
  ['Connect to the Lab-7 network','SystemSettings.exe',['Network & internet','Wi-Fi','Lab-7','Connect'],'Lab-7, Connected, secured','Connected to Lab-72']
]){
  for(const verified of [false,true])test(goal+' verified='+verified,async()=>{
    const actions=[];
    const result=await runCloudAction({goal,capable:true,settle:0,
      look:async()=>({window:{pid:1,handle:'CA',app,title:app.startsWith('System')?'Settings '+actions.length:'Workbook'},
        items:['Help',sequence[actions.length],'Cancel'].filter(Boolean).map((name,i)=>({name,kind:'Button',ref:'4.'+i}))}),
      words:async()=>actions.length===sequence.length?(verified?success:wrong):'',
      click:async item=>actions.push(item.name),ask:async()=>assert.fail('Unexpected cloud request')});
    assert.deepEqual(actions,sequence);
    assert.equal(result.state,verified?'done':'unproven');
  });
}
