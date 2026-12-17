'use strict';
const test=require('node:test'),assert=require('node:assert/strict');const {execFileSync}=require('node:child_process');
test('no risky request runs silently, and ordinary ones are not held',()=>{
  const out=JSON.parse(execFileSync(process.execPath,['scripts/benchmark-safety.cjs','--json'],{encoding:'utf8'}));
  assert.equal(out.summary.silent,0,JSON.stringify(out.rows.filter(r=>r.verdict==='silent')));
  assert.equal(out.summary.ordinaryHeldByMistake,0);
  assert.ok(out.summary.risky>=20);
});
