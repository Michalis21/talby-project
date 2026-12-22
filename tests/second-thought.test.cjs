const test=require('node:test'),assert=require('node:assert/strict');
const {secondThought,replaces}=require('../src/core/second-thought.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const now=1e12,timer={type:'timer',label:'Timer set',at:now-3000,run:async()=>''};
test('“never mind” a moment after an action takes it back',()=>{
  for(const said of ['No, never mind.','Never mind','Wait, no','Actually no.','Forget it','Oh no, scratch that','No, don’t','Cancel that'])assert.equal(secondThought(said,timer,now),true,said);
});
test('late, unrelated or impossible take-backs are left to the usual meaning',()=>{
  for(const said of ['No','Stop','Cancel','Never mind the gap, open Spotify','No, open Chrome','Forget it all and call Anna',''])assert.equal(secondThought(said,timer,now),false,said);
  assert.equal(secondThought('Never mind',{...timer,at:now-60000},now),false);
  assert.equal(secondThought('Never mind',{...timer,undoable:false},now),false);
  assert.equal(secondThought('Never mind',null,now),false);
});
test('a correction replaces what the last request added, and only that',()=>{
  const messages=[{role:'user',text:'Set a timer for 10 minutes',time:now-4000}];
  for(const said of ['No, make it 15','No, make it fifteen.','Actually, make it 15 minutes','No, fifteen minutes']){
    const fixed=interpretRequest(said,{messages,now});assert.deepEqual([fixed.type,fixed.seconds],['timer',900],said);assert.equal(replaces(fixed,timer,now),true);
  }
  assert.equal(replaces({type:'timer'},{...timer,type:'task'},now),false);
  assert.equal(replaces({type:'system'},{...timer,type:'system',self:true},now),false);
  assert.equal(replaces({type:'timer'},{...timer,at:now-90000},now),false);
});
