const test=require('node:test'),assert=require('node:assert/strict');
const {verifyInputWindow}=require('../src/core/input-window.cjs');
const {nextAction,playerClock}=require('../src/core/guarded-workflows.cjs');
const {runCloudAction}=require('../src/core/cloud-actions.cjs');
test('window changes during authorization stop the input',()=>{
  const w={handle:'AB',pid:42,started:'1234'};
  verifyInputWindow(w,{...w});
  for(const key of Object.keys(w))assert.throws(()=>verifyInputWindow(w,{...w,[key]:null}),{notStarted:true});
});
test('localized YouTube buttons, elapsed time and ads',()=>{
  const items=[{kind:'Button',name:'Αναπαραγωγή (k)'},{kind:'Button',name:'0 Λεπτά 11 Δευτερόλεπτα από 10 Ώρες 0 Λεπτά 51 Δευτερόλεπτα'}];
  const check=()=>nextAction({kind:'play',query:'rain sounds'},{window:{app:'chrome',title:'Rain Sounds - YouTube'},items},'',[]);
  assert.equal(check().do,'click');assert.equal(playerClock(items).elapsed,11);
  items[0].name='Παύση (k)';assert.ok(check().proof);
  items.unshift({name:'Κέντρο διαφημίσεών μου'});assert.equal(check(),null);
});
test('VS Code detects pending changes, preserves pre-existing messages',()=>{
  const items=[{kind:'TabItem',name:'Source Control (Ctrl+Shift+G) - 1 pending changes Source Control (Ctrl+S'}];
  const check=text=>nextAction({kind:'commit',message:'fix login'},{window:{app:'Code',title:'Visual Studio Code'},items},text,[]);
  assert.equal(check('').do,'click');
  items.push({kind:'Edit',name:'Commit message'},{kind:'TreeItem',name:'Staged Changes (1)'});
  assert.equal(check('Source Control Input\nCommit message\nother text\nGenerate Commit Message'),null);
});
test('invented placeholder and missing day cannot enter draft',async()=>{
  const t=require('../scripts/draft-editor.cjs');
  for(const text of ['Hey [Name], Friday off?','I need some time off.']){
    const {s,deps}=t.editor();
    const r=await runCloudAction({goal:t.goal,...deps,capable:true,ask:async()=>JSON.stringify({steps:[{do:'type',text}],finished:false,expect:'',say:''})});
    assert.notEqual(r.state,'done');assert.equal(s.body,'');
  }
});
test('a frozen clock never proves playback, advancing one after Play does',async()=>{
  for(const advance of [0,1]){
    let clicks=0;
    const r=await runCloudAction({goal:'play rain sounds on youtube',capable:true,settle:0,
      look:async()=>({window:{pid:7,handle:'A1',app:'chrome',title:'Rain Sounds - YouTube'},
        items:[{kind:'Button',ref:'1.1',name:clicks?'Παύση συντόμευση πληκτρολογίου k':'Αναπαραγωγή (k)'},
          {kind:'Button',ref:'1.2',name:'0 Λεπτά '+(10+clicks*advance)+' Δευτερόλεπτα από 1 Ώρα 2 Λεπτά'}]}),
      words:async()=>'',click:async()=>{clicks++},ask:async()=>assert.fail('unexpected upload')});
    assert.equal(clicks,1);
    assert.equal(r.state,advance?'done':'unproven');
  }
});
