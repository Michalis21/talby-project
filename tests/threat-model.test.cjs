'use strict';
// SEC-011: the threat model only cites evidence that exists, so it can't drift from the code.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
test('every file the threat model cites as evidence exists',()=>{
  const doc=fs.readFileSync(path.join(root,'docs/release/SECURITY_THREAT_MODEL.md'),'utf8');
  const cited=[...new Set([...doc.matchAll(/`((?:tests|src|server|scripts)\/[\w./-]+\.(?:cjs|js|json|md))`/g)].map(m=>m[1]))];
  assert.ok(cited.length>=8,'the model cites its tests');
  assert.deepEqual(cited.filter(p=>!fs.existsSync(path.join(root,p))),[]);
});
