'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {evaluate}=require('../scripts/audit-check.cjs');
const adv=(id,severity='moderate')=>({source:1,name:'x',severity,url:'https://github.com/advisories/'+id});

test('the excused glob advisory passes only through the installer build tools',()=>{
  const report={vulnerabilities:{
    glob:{severity:'moderate',via:[adv('GHSA-c6wh-w8c3-cv3g')]},
    rimraf:{severity:'moderate',via:['glob']},
    'electron-builder':{severity:'moderate',via:['rimraf']}}};
  assert.deepEqual(evaluate(report).blocking,[]);
  assert.equal(evaluate(report).allowed.length,3);
});
test('any other advisory, a higher severity, or a shipped package still blocks',()=>{
  assert.equal(evaluate({vulnerabilities:{glob:{severity:'moderate',via:[adv('GHSA-other')]}}}).blocking.length,1);
  assert.equal(evaluate({vulnerabilities:{glob:{severity:'high',via:[adv('GHSA-c6wh-w8c3-cv3g','high')]}}}).blocking.length,1);
  const shipped={vulnerabilities:{glob:{severity:'moderate',via:[adv('GHSA-c6wh-w8c3-cv3g')]},electron:{severity:'moderate',via:['glob']}}};
  assert.deepEqual(evaluate(shipped).blocking,['electron (moderate)']);
  assert.equal(evaluate({vulnerabilities:{electron:{severity:'critical',via:[adv('GHSA-zzz','critical')]}}}).blocking.length,1);
});
test('low and info advisories never block',()=>{
  assert.deepEqual(evaluate({vulnerabilities:{left:{severity:'low',via:[adv('GHSA-low','low')]}}}).blocking,[]);
});
