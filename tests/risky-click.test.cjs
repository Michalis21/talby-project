'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {riskyName,confirmMessage}=require('../src/core/risky-click.cjs');
test('clicks that cannot be undone are confirmed, ordinary ones are not',()=>{
  for(const n of ['Send','send','Delete','Delete forever','Place order','Pay now','Submit','Empty recycle bin','Reply all','  SEND! '])assert.equal(riskyName(n),true,n);
  for(const n of ['Save','Open','Send feedback settings','Search','Cancel','Delete key tips','Sender','File','Resend'])assert.equal(riskyName(n),false,n);
  assert.match(confirmMessage('Send'),/Go ahead/);
});
test('irreversible clicks beyond the bare verb are confirmed too (before: only exact names like "Send" were held)',()=>{
  for(const n of ['Checkout','Complete purchase','Delete account','Send money','Place your order','Cancel subscription','Unsubscribe','Close account','Clear all','Transfer money','Αποστολή','Διαγραφή','Send message','Confirm purchase','Reply all'])assert.equal(riskyName(n),true,n);
  for(const n of ['Send us a message','Pay attention','Format text','Remove background','Sign out','Allow','Yes','OK','Postcode','Cancel'])assert.equal(riskyName(n),false,n);
});
