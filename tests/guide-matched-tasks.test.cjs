'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {matches}=require('../src/core/control-guide.cjs');
// Named control lists model the active window. No requests go to another app or service.
const tasks=[
  ['Where is the Share button?', ['Save','Share','Share with team'],[1]],
  ['Where is the Print button?', ['&Print…','Print preview'],[0]],
  ['Where is the Save As button?', ['Save','Open'],[]],
  ['Where is the Save As PDF button?', ['Save','Print to PDF'],[]],
  ['Where is the Delete account button?', ['Delete photo','Account settings'],[]],
  ['Where is the Sign out button?', ['Sign in'],[]],
  ['Where is the Print preview button?', ['Print','Print preview…'],[1]],
  ['Where is the Share button?', ['Share','Share'],[0,1]],
  ['Where is the Export button?', ['Home','File'],[]],
  ['Πού είναι το κουμπί Εκτύπωση;', ['Αρχείο','Εκτύπωση'],[1]],
  ['Circle the Share button', ['Save','Share'],[1]],
  ['Where is the Preferences button?', ['Settings and more'],[0]]
];
for(const [prompt,names,expected] of tasks){
  test(prompt+' / '+names.join(', '),()=>{
    const action=interpretRequest(prompt);
    assert.equal(action.type,'numbers');
    assert.equal(action.op,'find');
    const items=names.map((name,index)=>({name,index,kind:'Button'}));
    assert.deepEqual(matches(items,action.query).map(i=>i.index),expected);
  });
}
