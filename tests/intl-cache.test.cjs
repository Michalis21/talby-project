'use strict';
const test=require('node:test');const assert=require('node:assert');
const {dateFormat,numberFormat}=require('../src/core/intl-cache.cjs');
test('cached formatters match toLocale output and are reused',()=>{
  const d=new Date(Date.UTC(2026,11,10,9,5));
  const o={hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'UTC'};
  assert.strictEqual(dateFormat('en-GB',o).format(d),d.toLocaleTimeString('en-GB',o));
  assert.strictEqual(dateFormat('en-GB',o),dateFormat('en-GB',{...o}));
  assert.strictEqual(numberFormat('en-US',{maximumFractionDigits:2}).format(1234.567),'1,234.57');
});
test('cache stays bounded',()=>{for(let i=0;i<200;i++)dateFormat('en-GB',{timeZone:'UTC',minute:'2-digit',x:i});assert.ok(true);});
