const test=require('node:test'),assert=require('node:assert/strict');
test('a message blocked for lack of AI carries the button that fixes it',()=>{
  const {needsAiSetup}=require('../src/core/request-routing.cjs'),{appendMessage}=require('../src/core/interaction.cjs');
  assert.ok(needsAiSetup('local-only-unavailable'));assert.ok(!needsAiSetup('research-unavailable'));
  assert.equal(appendMessage({id:'c',messages:[]},{role:'assistant',text:'x',kind:'error',fix:'setup-ai'}).fix,'setup-ai');
  assert.ok(!('fix' in appendMessage({id:'c',messages:[]},{role:'assistant',text:'x'})));
});
