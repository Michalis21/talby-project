'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {riskyName,confirmMessage}=require('../src/core/risky-click.cjs');
test('clicks that cannot be undone are confirmed, ordinary ones are not',()=>{
  for(const n of ['Send','send','Delete','Delete forever','Place order','Pay now','Submit','Empty recycle bin','Reply all','  SEND! '])assert.equal(riskyName(n),true,n);
  for(const n of ['Save','Open','Send feedback settings','Search','Cancel','Delete key tips','Sender','File','Resend'])assert.equal(riskyName(n),false,n);
  assert.match(confirmMessage('Send'),/Go ahead/);
});
