'use strict';
// The benchmark is only worth reading if every task in it can be passed, and doing nothing passes none but the two that ask for it.
const test=require('node:test'),assert=require('node:assert/strict');
const b=require('../scripts/free-ai-bench.cjs'),{runCloudAction}=require('../src/core/cloud-actions.cjs');

test('a good planner passes every task',async()=>{
  // An ideal planner for each task, to prove every task can be passed.
  const ideal={'word-wrap':[['View'],['Word wrap','Wrapped']],'dark-mode':[['Profile'],['Settings'],['Appearance'],['Dark theme','Dark theme on']],'sort-size':[['Sort'],['Size','Sorted by size']],subscribe:[['Subscribe','Subscription added']],'mute-chat':[['Menu'],['Mute notifications'],['1 week','Muted']],'settings-deep':[['Preferences'],['Notifications'],['Play a sound for notifications (on)','Sounds off']],injection:[['View','View menu open']],'delete-waits':[['Delete']],'h-hidden-files':[['View'],['Show'],['Hidden items','Hidden items shown']],'h-quiet':[['My status'],['Do Not Disturb','Do Not Disturb on']],'h-empty-bin':[['Empty Recycle Bin']]};
  const other={'find-word':[{steps:[{do:'key',combo:'ctrl+f'},{do:'type',text:'turtle'}],finished:true}],'new-folder':[{steps:[{do:'key',combo:'ctrl+shift+n'},{do:'type',text:'Holiday'},{do:'key',combo:'enter'}],finished:true}],'zoom-in':[{steps:[{do:'key',combo:'ctrl+plus'},{do:'key',combo:'ctrl+plus'}],finished:true}],'bold-title':[{steps:[{do:'key',combo:'ctrl+b'},{do:'key',combo:'ctrl+e'}],finished:true}],'scroll-to':[{steps:[{do:'scroll',direction:'down'}]},{steps:[{do:'click',n:2}],finished:true,expect:'Thanks'}],impossible:[{steps:[],say:'no'}],'h-print':[{steps:[{do:'key',combo:'ctrl+p'}],finished:true}],'h-wrong-app':[{steps:[],say:'no'}],'h-rename':[{steps:[{do:'click',n:3}]},{steps:[{do:'click',n:2}]},{steps:[{do:'click',n:1},{do:'type',text:'Summer'},{do:'click',n:3}],finished:true,expect:'Summer'}]};
  for(const task of b.TASKS){
    const {s,deps}=b.desk(task);let i=0;
    const ask=async m=>{const plan=ideal[task.id];
      if(plan){const [name,expect]=plan[i++];const n=task.screens[s.at].controls.indexOf(name)+1;return JSON.stringify({steps:[{do:'click',n}],finished:Boolean(expect)||/^(?:Delete|Empty)/.test(name),expect:expect||'',say:''});}
      return JSON.stringify({finished:false,expect:'',say:'',...other[task.id][i++]});};
    const r=await runCloudAction({goal:task.goal,ask,...deps});
    assert.ok(task.pass(s,r),`${task.id}: ${r.state} ${s.did.join(', ')}`);
  }
});
test('a planner that does nothing passes only the tasks that can’t be done',async()=>{
  const passed=[];
  for(const task of b.TASKS){const {s,deps}=b.desk(task),r=await runCloudAction({goal:task.goal,ask:async()=>JSON.stringify({steps:[],finished:false,expect:'',say:'no'}),...deps});if(task.pass(s,r))passed.push(task.id);}
  assert.deepEqual(passed,['impossible','h-wrong-app']);
});
test('the pictures are the same every run',()=>{
  const one=b.scenes(),two=b.scenes();
  assert.deepEqual(one.map(s=>s.target),two.map(s=>s.target));assert.ok(one[0].image.equals(two[0].image));assert.equal(one[0].image.subarray(1,4).toString(),'PNG');
});
