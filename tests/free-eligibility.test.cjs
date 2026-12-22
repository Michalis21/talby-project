const test=require("node:test"),assert=require("node:assert/strict");

test('screen, pointer and task origins never leave the PC, even with no sensitive words (CAT-A332)',()=>{
  const {eligibility,originsOf}=require('../src/core/free-eligibility.cjs');
  const text='Summarise the quarterly roadmap in three bullet points and compare the two options';
  assert.equal(eligibility({text,hard:true,localAvailable:true}).ok,true);
  for(const flag of ['fromScreen','fromPointer','fromTasks','fromDeliverable','fromSomethingNew']){
    const origins=originsOf({type:'ai',text,[flag]:{app:'x'}});
    assert.deepEqual(origins,[flag]);
    const r=eligibility({text,hard:true,localAvailable:true,origins});assert.equal(r.ok,false,flag);assert.equal(r.reason,'local-material');
  }
  assert.deepEqual(originsOf({type:'ai',fromScreen:false}),[]);
});
