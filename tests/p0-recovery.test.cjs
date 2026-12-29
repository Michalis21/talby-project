const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs'),ca=require('../src/core/cloud-actions.cjs');
const goal=s=>ca.cloudGoal(s,interpretRequest(s),{smart:true});
test('opening an app cannot redirect typing to Chrome or an ambiguous window',async()=>{
  const {verifyFocus}=require('../src/core/plan-focus.cjs');
  const n={pid:12,handle:'AA',app:'Notepad'},other={...n,handle:'BB'};
  const host=(...windows)=>({call:async()=>({windows})});
  await verifyFocus('notepad',n,host(n));
  for(const [front,windows] of [[{...n,app:'chrome'},[n]],[n,[other]],[n,[n,other]],[n,[{...n,pid:13}]],[null,[]]])
    await assert.rejects(verifyFocus('notepad',front,host(...windows)),{notStarted:true});
});
test('desktop requests keep local actions local and distinguish search from playback',()=>{
  const zoom='zoom in on this page twice';
  assert.deepEqual(interpretRequest(zoom),{type:'keys',combo:'ctrl+plus',repeat:2});
  assert.equal(goal(zoom),null);
  assert.equal(interpretRequest('create a new folder').type,'clarify');
  assert.equal(interpretRequest('create a new folder called Sample in Downloads').op,'mkdir');
  for(const s of ['play music on youtube','play some ambient music on YouTube','sort downloads by size','turn on word wrap','draft an email to test@example.com saying hello','write an email to test@example.com saying hello'])assert.equal(goal(s),s,s);
  assert.equal(goal('search youtube for music'),null);
  assert.equal(ca.cloudGoal('play music on youtube',interpretRequest('play music on youtube')),null);
});
test('Downloads sort cannot be used to click other controls or switch apps',async()=>{
  for(const [app,name] of [['explorer','Delete'],['chrome','Size'],['explorer','Name']]){
    let clicks=0;
    const r=await ca.runCloudAction({goal:'sort downloads by size',settle:0,words:async()=>"",
      look:async()=>({window:{app,title:'Downloads',pid:7,handle:'A1'},items:[{name,kind:'Button',ref:'1.4.0'}]}),
      ask:async()=>JSON.stringify({steps:[{do:'click',n:1}],finished:true,expect:'Sorted',say:''}),
      click:async()=>{clicks++;}});
    assert.equal(clicks,0);assert.notEqual(r.state,'done');
  }
});
