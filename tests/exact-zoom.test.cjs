const test=require('node:test'),assert=require('node:assert');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const keys=s=>{const r=interpretRequest(s);return r.type==='plan'?r.steps.map(x=>[x.combo,x.repeat]):r.type==='keys'?[[r.combo,r.repeat]]:r.type;};

test('an exact zoom level is reset, then stepped to',()=>{
  assert.deepEqual(keys('zoom to 150 percent'),[['ctrl+0',1],['ctrl+plus',3]]);
  assert.deepEqual(keys('Please zoom the page to 125%.'),[['ctrl+0',1],['ctrl+plus',2]]);
  assert.deepEqual(keys('set the zoom to 80 percent'),[['ctrl+0',1],['ctrl+minus',2]]);
  assert.deepEqual(keys('zoom to 100 percent'),[['ctrl+0',1]]);
});

test('a level browsers do not have names the two nearest',()=>{
  const r=interpretRequest('zoom to 140 percent');
  assert.equal(r.type,'clarify');assert.match(r.message,/zoom to 125 percent” or “zoom to 150 percent/);
  for(const n of [125,150])assert.equal(keys(`zoom to ${n} percent`)[0][0],'ctrl+0');
});

test('duplicating a tab is address bar, then open in a new tab',()=>{
  assert.deepEqual(keys('duplicate this tab'),[['alt+d',1],['alt+enter',1]]);
});
