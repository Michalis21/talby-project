const test=require('node:test'),assert=require('node:assert/strict');
const {parseIntent}=require('../src/core/intent.cjs');
test('one slip in a command word is forgiven, and only for actions easy to take back (CAT-A645)',()=>{
  assert.deepEqual(parseIntent('opn spotify'),parseIntent('open spotify'));
  assert.deepEqual(parseIntent('volum up'),parseIntent('volume up'));
  assert.deepEqual(parseIntent('set a timmer for 5 minutes'),parseIntent('set a timer for 5 minutes'));
  assert.deepEqual(parseIntent('turn up the brightnes'),parseIntent('turn up the brightness'));
  assert.deepEqual(parseIntent('count down from 3 minutes'),parseIntent('set a timer for 3 minutes'));
  assert.deepEqual(parseIntent('put some music on'),{type:'media',key:'play'});
  for(const no of ['tell me whether it works','oven timer advice please','is the volum up to date?','the tiger is open to ideas and more besides'])assert.equal(parseIntent(no).type,'ai',no);
});
