const test=require('node:test'),assert=require('node:assert/strict');
const {foresee}=require('../src/core/foresee.cjs'),{interpretRequest}=require('../src/core/request-routing.cjs');
test('the line under the box says where typed words will go, before they are sent',()=>{
  const line=(words,mode='auto')=>foresee(interpretRequest(words),mode);
  assert.deepEqual(line('set a timer for 5 minutes'),{place:'local',text:'Runs on this PC · no AI'});
  assert.equal(line('what is the weather tomorrow').place,'cloud');
  assert.equal(line('who invented the telephone').text,'A question for AI');
  assert.equal(line('who invented the telephone','local').text,'A question · stays on this PC');
  assert.equal(line('delete all my files').text,'Talby can’t do this yet');
});
