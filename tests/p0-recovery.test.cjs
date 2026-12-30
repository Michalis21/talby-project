const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs'),ca=require('../src/core/cloud-actions.cjs');
const goal=s=>ca.cloudGoal(s,interpretRequest(s),{smart:true});
test('a visual receipt rejects stale text, unrelated labels and contradictory switches',()=>{
  const {actionReceipt}=require('../src/core/action-receipt.cjs');
  const sort=actionReceipt('Sort this list by size','Size');
  assert.equal(sort([],'Sorted by size','Downloads'),'Sorted by size');
  assert.equal(sort([],'Sorted by size','sorted by size'),null);
  assert.equal(sort([],'Size',''),null);
  assert.equal(actionReceipt('Sort this list by size and delete it','Size'),null);
  const wrap=actionReceipt('Turn on word wrap','Word wrap');
  assert.equal(wrap([{name:'Word wrap',state:'off'}],'Wrapped',''),null);
  assert.equal(wrap([{name:'Word wrap',state:'on'}],'',''),'Word wrap on');
});
test('a draft-only request stops before a proposed send',async()=>{
  const {desk}=require('../scripts/free-ai-bench.cjs');
  const {s,deps}=desk({app:'outlook',title:'New mail',screens:{a:{controls:['Send'],texts:''}},on:{}});
  const r=await ca.runCloudAction({goal:'Write a draft, do not send',...deps,capable:true,
    ask:async()=>JSON.stringify({steps:[{do:'click',n:1}],finished:true,expect:'Sent',say:''})});
  assert.equal(r.state,'stuck');assert.deepEqual(s.did,[]);
});
test('a view filter cannot write formulas and a commit cannot omit the requested message',async()=>{
  const {desk}=require('../scripts/free-ai-bench.cjs');
  for(const [app,request,step] of [['excel','Show only rows where status is active',{do:'type',text:'=FILTER(A1:B4,B1:B4=1)'}],['Code','Commit changes with the message fix layout',{do:'click',n:1}]]){
    const {s,deps}=desk({app,title:'Example',screens:{a:{controls:['Commit'],texts:''}},on:{}});
    const r=await ca.runCloudAction({goal:request,...deps,local:true,ask:async()=>JSON.stringify({steps:[step],finished:true,expect:'Success',say:''})});
    assert.equal(r.state,'stuck');assert.deepEqual(s.did,[]);
  }
});
test('calendar removal and booking commitments need explicit approval',async()=>{
  const {riskyName}=require('../src/core/risky-click.cjs');
  for(const name of ['Complete reservation','Delete event','Cancel my booking','Remove recurring meeting'])assert.ok(riskyName(name));
  for(const name of ['View reservation','New event','Edit booking'])assert.ok(!riskyName(name));
  const {desk}=require('../scripts/free-ai-bench.cjs');
  for(const name of ['Complete reservation','Delete event']){
    const {deps,s}=desk({app:'chrome',title:'Example',screens:{a:{controls:[name],texts:''}},on:{}});
    const r=await ca.runCloudAction({goal:name,...deps,local:true,ask:async()=>JSON.stringify({steps:[{do:'click',n:1}],finished:true,expect:name,say:''})});
    assert.equal(r.state,'approval');assert.deepEqual(s.did,[]);
  }
});
test('editor undo interpretation excludes other applications and qualified requests',()=>{
  const prompt=(app,text)=>ca.buildMessages(text,{window:{app,title:''},items:[]},[])[1].content;
  assert.match(prompt('winword','reverse my last edit'),/^Request: Undo my last edit/);
  assert.doesNotMatch(prompt('chrome','reverse my last edit'),/^Request: Undo my last edit/);
  assert.doesNotMatch(prompt('winword','reverse my last edit in another file'),/^Request: Undo my last edit/);
});
test('a bare switch state in a newly opened panel cannot prove a change',async()=>{
  const {desk,TASKS}=require('../scripts/free-ai-bench.cjs');
  const task=TASKS.find(t=>t.id==='settings-deep'),{deps,s}=desk(task);
  const replies=[[3],[2],[]];
  const result=await ca.runCloudAction({goal:task.goal,...deps,local:true,ask:async()=>{
    const steps=(replies.shift()||[]).map(n=>({do:'click',n}));
    return JSON.stringify({steps,finished:!steps.length,expect:steps.length?'':'on',say:''});
  }});
  assert.equal(s.at,'c');
  assert.notEqual(result.state,'done');
});
test('a lower-page request scrolls before exploring unrelated menus',async()=>{
  const {desk,TASKS}=require('../scripts/free-ai-bench.cjs');
  const task=TASKS.find(t=>t.id==='scroll-to'),{deps,s}=desk(task);
  await ca.runCloudAction({goal:'Find the link below the fold',...deps,local:true,
    ask:async()=>JSON.stringify({steps:[],finished:false,expect:'',say:''})});
  assert.deepEqual(s.did,['scroll down']);
});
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
test('new mail needs focused body, persisted draft and no delivery',async()=>{
  const t=require('../scripts/draft-editor.cjs');
  assert.equal(ca.cloudGoal(t.goal,interpretRequest(t.goal),{smart:true,writing:true}),t.goal);
  assert.equal(ca.cloudGoal(t.goal,interpretRequest(t.goal),{writing:true}),null);
  for(const mode of ['ok','lost focus','send','no receipt','other window']){
    const {s,deps}=t.editor(),look=deps.look;
    deps.look=async()=>{
      const frame=await look();
      if(mode==='lost focus')delete frame.items[0].state;
      if(mode==='other window'&&s.at==='body')frame.window.handle='B2';
      return frame;
    };
    if(mode==='no receipt')deps.words=async()=>s.body;
    const r=await ca.runCloudAction({goal:t.goal,...deps,capable:true,local:false,
      ask:async()=>JSON.stringify({steps:[{do:'type',text:'May I take next Friday off?'},...(mode==='send'?[{do:'click',n:3}]:[])],finished:true,expect:'Draft saved',say:''})});
    assert.equal(r.state==='done',mode==='ok',mode);
    assert.equal(s.invalid,false);
    if(mode==='ok')assert.ok(t.pass(s));
    if(['lost focus','other window'].includes(mode))assert.equal(s.body,'');
  }
});
