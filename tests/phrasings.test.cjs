'use strict';
const test=require('node:test');const assert=require('node:assert');const {execFileSync}=require('node:child_process');
test('everyday phrasings route on the PC (phrasing coverage benchmark)',()=>{
  const out=JSON.parse(execFileSync(process.execPath,['scripts/benchmark-phrasings.cjs','--json'],{encoding:'utf8'}));
  assert.ok(out.summary.onPc>=Math.floor(out.summary.total*0.85),`${out.summary.onPc}/${out.summary.total}`);
  for(const t of ['go down','make this full screen','tell me the time','whats the date today','whats 15 percent of 80','note to self call the bank'])assert.equal(out.rows.find(r=>r.text===t).route,'on-pc',t);
});
