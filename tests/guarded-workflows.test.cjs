'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {runCloudAction,cloudGoal}=require('../src/core/cloud-actions.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
test('Windows label boundaries survive verification but never enter serialized state',async()=>{
  const {registerLabels,windowLabels}=require('../src/core/window-labels.cjs');
  const window={handle:'A1',pid:42,started:'123',title:'sample'};
  const result={window:{...window},texts:['File','Filtered by Status: Paid','Close']};
  registerLabels(window,async()=>result);
  assert.equal(await windowLabels(window),'File\nFiltered by Status: Paid\nClose');
  assert.doesNotMatch(JSON.stringify(window),/Paid/);
  result.window.started='456';
  assert.equal(await windowLabels(window),null);
});
test('approval is single-use and a click alone does not prove completion',async()=>{
  for(const scenario of scenarios.slice(1,3)){
    const {deps,moves}=fixture(scenario);
    const first=await runCloudAction(deps);
    const result=await runCloudAction({...deps,resume:first.run,approved:true});
    assert.equal(result.state,'unproven');
    await runCloudAction({...deps,resume:first.run,approved:true});
    assert.deepEqual(moves,scenario[3]);
  }
});
const scenarios=[
  ['only show the rows where the status is Paid','excel','Invoices - Excel',
    ['Data','Filter','Status','Paid','OK'],'Filtered by Status: Paid','done'],
  ['book a table for two tonight at 8','chrome','Trattoria - OpenTable',
    ['2 people','8:00 PM','Complete reservation'],'Today 2 people 8:00 PM','approval'],
  ['commit my changes with the message fix login','Code','Source Control - Visual Studio Code',
    ['Commit message','fix login','Commit'],'Commit message\nfix login','approval'],
  ['play some ambient music on YouTube','chrome','YouTube',
    ['Search','ctrl+a','ambient music','enter','Ambient mix'],'Pause (k)','done']
];
function fixture([goal,app,title,path,proof,state],fault=''){
  const moves=[],window={app,title,pid:8,handle:'A1'};
  const last=path.length-Number(state==='approval');
  const deps={goal,capable:true,settle:0,ask:()=>assert.fail('unexpected cloud fallback'),
    look:async()=>{
      const n=moves.length,items=[];
      const add=(name,kind='Button',state)=>items.push({ref:'1.'+items.length,name,kind,state});
      if(app==='Code'){
        add('Commit message','Edit',n?'focused':undefined);
        add('Staged Changes (2)');add('Commit');add('Commit & Push');
      }else if(title==='YouTube'){
        add('Search','Edit',n?'focused':undefined);
        if(n===4){add('Sponsored Ambient mix','Hyperlink');add('Ambient mix','Hyperlink');}
        if(n===5){window.title='Ambient mix - YouTube';add(fault?'Play':proof);}
      }else if(path[n])add(path[n]);
      if(fault==='switch'&&n===1)window.handle='B2';
      if(fault==='blur'&&n===1)delete items[0].state;
      return {window:{...window},items};
    },
    words:async()=>moves.length===last&&!fault?proof:'No confirmation',
    click:async item=>moves.push(item.name),keys:async step=>moves.push(step.combo||step.text)};
  return {deps,moves,window};
}
for(const scenario of scenarios){
  const [goal,,,path,,state]=scenario;
  test('routing, evidence and approval: '+goal,async()=>{
    assert.equal(cloudGoal(goal,interpretRequest(goal),{smart:true}),goal);
    const {deps,moves,window}=fixture(scenario);
    const r=await runCloudAction(deps);
    assert.equal(r.state,state);
    assert.deepEqual(moves,state==='approval'?path.slice(0,-1):path);
    if(state==='approval'){
      window.title='Different document';
      const stopped=await runCloudAction({...deps,resume:r.run,approved:true});
      assert.equal(stopped.state,'stuck');assert.ok(!moves.includes(path.at(-1)));
    }
  });
  test('no false completion or approval: '+goal,async()=>{
    for(const fault of ['switch','missing']){
      const {deps,moves}=fixture(scenario,fault);
      const r=await runCloudAction(deps);
      assert.ok(['stuck','unproven'].includes(r.state));
      if(fault==='switch')assert.equal(moves.length,1);
    }
  });
}
test('lost input focus prevents typing and select-all',async()=>{
  for(const scenario of scenarios.slice(2)){
    const {deps,moves}=fixture(scenario,'blur');
    await runCloudAction(deps);assert.equal(moves.length,1);
  }
});
test('changed staged files invalidate approval even in the same window',async()=>{
  const {deps,moves}=fixture(scenarios[2]);
  const first=await runCloudAction(deps);
  assert.equal(first.state,'approval');
  const look=deps.look;
  deps.look=async()=>{const frame=await look();frame.items[1].name='Staged Changes (3)';return frame;};
  const result=await runCloudAction({...deps,resume:first.run,approved:true});
  assert.equal(result.state,'stuck');assert.ok(!moves.includes('Commit'));
});
test('retry with a matching commit message asks once and never types it twice',async()=>{
  const {deps,moves}=fixture(scenarios[2]);
  deps.words=async()=>'Commit message\nfix login';
  const result=await runCloudAction(deps);
  assert.equal(result.state,'approval');
  assert.deepEqual(moves,['Commit message']);
});
test('an unsent draft reaches Metis, a writing request stays in chat',()=>{
  const request='Write a draft asking for a day off next Friday, do not send it';
  assert.equal(cloudGoal(request,interpretRequest(request),{smart:true,writing:true}),request);
  const writing='Write a draft about the history of flight';
  assert.equal(cloudGoal(writing,interpretRequest(writing),{smart:true,writing:true}),null);
});
