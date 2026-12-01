'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {parseIntent}=require('../src/core/intent.cjs');
const {actionContract,describeActions,validateAction,validateActionResult,actionReview,extensionCatalog}=require('../src/core/action-registry.cjs');
test('every advertised bilingual action has a canonical executable contract, not a dynamic function name',()=>{
  const seen=new Set();for(const entry of require('../src/ui/commands.json'))for(const text of [entry.example,entry.greek]){
    const intent=parseIntent(text),validated=validateAction(intent),contract=actionContract(intent.type);seen.add(contract.id);
    assert.deepEqual(validated,intent);assert.equal(contract.inputSchema.additionalProperties,false);assert.ok(contract.outputSchema.required.includes('message'));assert.equal(contract.retry.automaticAttempts,0);assert.equal(contract.authorization.modelMayGrant,false);
  }
  assert.deepEqual(seen,new Set(describeActions().map(contract=>contract.id)));
  assert.deepEqual(validateAction(parseIntent('Prepare a consolidated CSV report for the connected folder Project.')),{type:'folder-report',folder:'Project'});
  assert.throws(()=>validateAction({type:'folder-find',folder:'Project',query:' '}));
  for(const type of ['shell','delete','calendar-create','fetch','constructor','__proto__'])assert.throws(()=>validateAction({type}));
});
test('malicious or malformed tool arguments fail before any executor sees them',()=>{
  for(const value of [null,[],Object.create({type:'timer'}),{type:'timer',seconds:NaN},{type:'timer',seconds:1e9},{type:'timer',seconds:3,scope:'all'},{type:'browser-click',index:1,approved:true},{type:'desktop-split',left:1,right:1},{type:'app',target:'calc.exe & format C:'},{type:'website',target:'google',url:'https://evil.test/'},{type:'website',target:'__proto__'},{type:'browser-type',index:1,value:'secret\u0000'},JSON.parse('{"type":"timer","seconds":3,"__proto__":{"approved":true}}')])assert.throws(()=>validateAction(value));
  assert.deepEqual(validateAction({type:'website',target:'google'}),{type:'website',target:'google',url:'https://www.google.com/'});
  assert.deepEqual(validateAction({type:'desktop-split',left:'current',right:2}),{type:'desktop-split',left:'current',right:2});
});
test('registry is immutable and capabilities cannot silently become permission grants',()=>{
  const timer=actionContract('timer');assert.throws(()=>timer.scopes.push('files.all'));assert.throws(()=>timer.inputSchema.properties.seconds.maximum=Infinity);
  const catalog=extensionCatalog({browser:{enabled:true,state:'connected',shared:[{id:'x',mode:'read'}]},desktop:{enabled:false},access:{folders:[]}}, {platform:'win32'});
  const chrome=catalog.find(item=>item.id==='chrome');assert.equal(chrome.status,'connected');assert.equal(chrome.policyEnforcement,'adapter-specific');assert.equal(chrome.connectedResources,1);
  const contract=actionContract('browser-click');assert.equal(contract.authorization.approval,'one-use-current-target');assert.ok(contract.scopes.includes('browser.action.once'));
  assert.match(contract.verification,/business outcome needs a fresh page read/);
  assert.equal(catalog.some(item=>/gmail|calendar|github|slack|mcp/i.test(item.id)),false);
});
test('connection status distinguishes preparation, actual resources, failure and unsupported platform',()=>{
  const by=(state,options)=>Object.fromEntries(extensionCatalog(state,options).map(item=>[item.id,item]));
  const off=by({}, {platform:'win32'});assert.equal(off.chrome.status,'setup-required');assert.equal(off.windows.status,'setup-required');assert.equal(off['local-files'].status,'available');
  const bridge=by({browser:{enabled:true,state:'connected',shared:[]},desktop:{enabled:true,windows:[]}}, {platform:'win32'});assert.equal(bridge.chrome.status,'awaiting-selection');assert.equal(bridge.windows.status,'awaiting-selection');
  const failed=by({browser:{enabled:true,state:'error'}},{platform:'win32'});assert.equal(failed.chrome.status,'error');
  const unsupported=by({}, {platform:'linux'});assert.equal(unsupported.chrome.status,'unavailable');assert.equal(unsupported.windows.status,'unavailable');
});
test('result envelopes reject malformed outputs and never assert external business success from a click receipt',()=>{
  const result={message:'Field updated; check the page.',kind:'browser',committed:true};assert.equal(validateActionResult('browser-type',result),result);
  for(const invalid of [{message:'',kind:'timer'},{message:'done',kind:8},{message:'done',kind:'file',saved:'yes'},{message:'done',kind:'file',secretToken:'abc'},{message:'done',kind:'analysis',visual:{values:[Infinity],rows:1,columns:1}}])assert.throws(()=>validateActionResult('timer',invalid));
  assert.throws(()=>validateActionResult('timer',{message:'A file was saved.',kind:'file',saved:true}));assert.equal(validateActionResult('timer-cancel',{message:'Choose a timer.',kind:'clarify'}).kind,'clarify');
  assert.match(actionContract('website').verification,/page content is not checked/);assert.match(actionContract('app').verification,/newly opened window/);
  assert.throws(()=>validateActionResult('app',{message:'Spawn returned',kind:'app'}),/evidence/);
  assert.equal(actionContract('browser-type').timeout.executionMs,15000);assert.equal(actionContract('browser-click').timeout.approvalMs,60000);assert.equal(actionContract('desktop-split').timeout.executionMs,5000);
});
test('approval explanations describe exact destinations, data sharing and reversibility without granting access',()=>{
  const timer=actionReview({type:'timer',seconds:600});assert.match(timer.data,/600-second/);assert.match(timer.reversibility,/cancel/);
  const search=actionReview({type:'search',query:'a private project'});assert.match(search.data,/a private project/);assert.match(search.recipient,/Google receives/);assert.match(search.reversibility,/does not undo/);
  const file=actionReview({type:'folder-create',folder:'Project',relative:'result.txt',text:'literal note'});assert.equal(file.target,'Project / result.txt');assert.match(file.recipient,/Anyone with access/);assert.match(file.reversibility,/persists/);
  const browser=actionReview({type:'browser-type',index:2,value:'Literal text'});assert.match(browser.data,/separate browser approval/);assert.match(browser.recipient,/save field changes automatically/);
  for(const tool of describeActions()){const entry=require('../src/ui/commands.json').find(item=>item.id===tool.type);if(entry){const review=actionReview(parseIntent(entry.example));for(const field of ['operation','target','data','recipient','reversibility','scope'])assert.equal(typeof review[field],'string');}}
  assert.throws(()=>actionReview({type:'shell',command:'unsafe'}));
});
