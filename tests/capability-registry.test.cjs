'use strict';
// The capability registry is the honest scoreboard for the 190-action catalogue.
// These checks stop it drifting from the code: every action that claims to work
// must be recognized from its own example phrases.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const registry=require('../capabilities/registry.json');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const STATUSES=new Set(registry.statuses);

test('the registry lists all 190 actions once, with valid fields',()=>{
  assert.equal(registry.actions.length,190);
  registry.actions.forEach((a,i)=>{
    assert.equal(a.id,i+1);assert.ok(STATUSES.has(a.status),a.key);
    assert.ok([1,2,3,4].includes(a.difficulty),a.key);assert.ok(['low','modify','high','privacy'].includes(a.permission),a.key);
    assert.ok(a.examples.en.length>=1,a.key);
    if(a.status==='BLOCKED')assert.ok(a.limitations,'BLOCKED needs a stated reason: '+a.key);
  });
});

test('actions that claim to work are recognized from every example',()=>{
  for(const a of registry.actions){
    if(!['IMPLEMENTED','VERIFIED'].includes(a.status)||!a.expect)continue;
    for(const phrase of [...a.examples.en,...(a.examples.el||[])]){
      // A sample copied text stands in for the clipboard, read only by clipboard requests.
      const got=interpretRequest(phrase,{readClipboard:()=>'Sample copied text'});
      for(const [k,v] of Object.entries(a.expect))assert.deepEqual(got[k],v,`${a.key} "${phrase}" → ${JSON.stringify(got)}`);
    }
  }
});

test('verified actions cite test evidence that exists',()=>{
  for(const a of registry.actions.filter(a=>a.status==='VERIFIED')){
    assert.ok(a.evidence.length,a.key+' has no evidence');
    for(const e of a.evidence)assert.ok(fs.existsSync(path.join(__dirname,'..',e.split('#')[0])),a.key+' missing '+e);
  }
});

// A local action that parses but fails the action schema would be refused at run time
// (this caught file search, "open my latest…" and numbering, which parsed but were refused).
test('every catalogued example that becomes a local action passes the action schema and has review text',()=>{
  const {validateAction,actionReview}=require('../src/core/action-registry.cjs');
  const routed=new Set(['ai','clarify','plan','cancel','help','preference','calculation','blocked','document-ask','listen','plan-ask','deliverable','style-save','project-review']);
  for(const a of registry.actions)for(const phrase of [...a.examples.en,...(a.examples.el||[])]){
    const got=interpretRequest(phrase,{readClipboard:()=>'Sample copied text'});if(routed.has(got.type))continue;
    assert.doesNotThrow(()=>validateAction(got),`${a.key} "${phrase}" → ${JSON.stringify(got)}`);
    assert.ok(actionReview(got).data,`${a.key} "${phrase}" has no review text`);
  }
});
