'use strict';
// The routing benchmark is a release gate: every request takes its expected path
// in Automatic, in English, Greek and mixed language, and Local only never
// reaches cloud AI in any case.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {evaluate}=require('../scripts/evaluate-routing.cjs');

test('Automatic routes every benchmark request to its expected path',()=>{
  const r=evaluate();
  assert.deepEqual(r.mismatches,[]);
  for(const [language,v] of Object.entries(r.languages))assert.ok(v.total>=4&&v.correct===v.total,language);
});
test('Local only never reaches cloud, and deterministic commands never use a model in any mode',()=>{
  const r=evaluate();
  assert.deepEqual(r.localOnlyLeaks,[]);
  const deterministic=r.byMode.auto.deterministic;
  for(const mode of Object.keys(r.byMode))assert.equal(r.byMode[mode].deterministic,deterministic,mode);
  assert.ok(deterministic>=10);
});
test('Quality priority does not send short definitions to the advanced tier, and Cost efficient never uses more cloud than Automatic',()=>{
  const r=evaluate();
  assert.ok(r.byMode.quality['cloud-efficient']>0);
  const cloudOf=m=>r.byMode[m]['cloud-efficient']+r.byMode[m]['cloud-advanced'];
  assert.ok(cloudOf('cost')<=cloudOf('auto'));
});
