'use strict';
// Simulated 100-profile programme: every persona's everyday requests must route like the plain wording.
const test=require('node:test');const assert=require('node:assert/strict');
const {run}=require('../scripts/evaluate-personas.cjs');
test('100 simulated personas, 500 requests, all routed like the plain wording',()=>{
  const r=run();assert.equal(r.personas,100);assert.equal(r.requests,500);
  assert.deepEqual(r.failures.map(f=>f.said),[]);
});
test('courtesy is trimmed from commands but never from words that carry meaning',()=>{
  const {normalizeRequest}=require('../src/core/command-request.cjs');
  assert.equal(normalizeRequest('Create a folder called Invoices, thank you so much!'),'Create a folder called Invoices');
  assert.equal(normalizeRequest('Remind me in 5 minutes to check the oven now'),'Remind me in 5 minutes to check the oven now');
  assert.equal(normalizeRequest('Hey Jude'),'Hey Jude');
  assert.equal(normalizeRequest('Talby is great'),'Talby is great');
  assert.equal(normalizeRequest('What is the capital of France?'),'What is the capital of France?');
});
