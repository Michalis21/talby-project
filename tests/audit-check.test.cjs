'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {evaluate}=require('../scripts/audit-check.cjs');
const adv=(id,severity='moderate')=>({source:1,name:'x',severity,url:'https://github.com/advisories/'+id});
const chain=(extra={})=>({vulnerabilities:{
  glob:{severity:'moderate',via:[adv('GHSA-c6wh-w8c3-cv3g')]},
  temp:{severity:'moderate',via:['glob']},
  'electron-builder':{severity:'moderate',via:['temp']},...extra}});

test('the excused glob advisory passes when only build tools carry it',()=>{
  const r=evaluate(chain());
  assert.deepEqual(r.blocking,[]);assert.equal(r.allowed.length,3);
});
test('a shipped package carrying it, any other advisory, or a higher severity still blocks',()=>{
  assert.deepEqual(evaluate(chain({electron:{severity:'moderate',via:['glob']}})).blocking,['electron (moderate)']);
  assert.deepEqual(evaluate(chain(),new Set(['electron','temp'])).blocking,['temp (moderate)','electron-builder (moderate)']);
  assert.equal(evaluate({vulnerabilities:{glob:{severity:'moderate',via:[adv('GHSA-other')]}}}).blocking.length,1);
  assert.equal(evaluate({vulnerabilities:{glob:{severity:'high',via:[adv('GHSA-c6wh-w8c3-cv3g','high')]}}}).blocking.length,1);
  // The ID is excused only on glob itself, not on another package that reports it directly.
  assert.equal(evaluate({vulnerabilities:{other:{severity:'moderate',via:[adv('GHSA-c6wh-w8c3-cv3g')]}}}).blocking.length,1);
});
test('low and info advisories never block',()=>{
  assert.deepEqual(evaluate({vulnerabilities:{left:{severity:'low',via:[adv('GHSA-low','low')]}}}).blocking,[]);
});
