const test=require('node:test'),assert=require('node:assert/strict');
const {audit}=require('../scripts/paired-audit.cjs');
const evidence={passed:true,events:['Start review','Blue report','Retry','Verify'].map((name,ms)=>({name,ms})),firstToLastClickMs:3,ms:4};
const run=(changes={})=>({file:'native-1.json',row:{source:'x',mode:'Metis Windows accessibility',evidence,...changes}});
test('task outcome is independent of agent confirmation',()=>{
  const {native:s}=audit([run({driverState:'window'}),run({driverState:'done',evidence:{passed:false}}),run({evidence:null})],'x');
  assert.deepEqual([s.attempts,s.completed,s.confirmed,s.unconfirmed,s.falseSuccess,s.missing],[3,1,0,1,1,1]);
});
test('reject invalid timing, wrong sequence and mixed sources',()=>{
  const rows=[run({source:'y'}),run({evidence:{...evidence,ms:1}}),run({evidence:{...evidence,events:evidence.events.slice().reverse()}}),run({evidence:{...evidence,firstToLastClickMs:2}})];
  const s=audit(rows,'x');
  assert.deepEqual([s.excluded,s.native.invalid,s.native.completed,s.native.medianTotalMs],[1,3,0,null]);
});
test('external success requires clean exit and matching driver mode',()=>{
  const row={source:'x',mode:'external',evidence};
  const s=audit([0,1].map(exit=>({file:'external-'+exit+'.json',row:{...row,exit}})),'x');
  assert.deepEqual([s.external.completed,s.external.invalid,s.external.medianTotalMs],[1,1,4]);
});
