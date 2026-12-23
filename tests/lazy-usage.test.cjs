const test=require('node:test'),assert=require('node:assert');
const {lazyUsageRecorder}=require('../src/core/ai-usage.cjs');

test('the usage database opens at first use, once, and never after close',()=>{
  let opened=0;const calls=[];
  const real={record:f=>(calls.push(f),true),summary:()=>'sum',clean:()=>true,close:()=>calls.push('closed'),failures:0};
  const lazy=lazyUsageRecorder(()=>(opened++,real));
  assert.equal(opened,0);
  assert.equal(lazy.record('a'),true);assert.equal(lazy.summary({}),'sum');assert.equal(opened,1);
  lazy.close();assert.deepEqual(calls,['a','closed']);
  assert.equal(lazy.record('b'),false);assert.equal(opened,1);
});

test('a database that cannot open stays quiet',()=>{
  const lazy=lazyUsageRecorder(()=>null);
  assert.equal(lazy.record({}),false);assert.equal(lazy.summary({}),null);lazy.close();
});
