const test=require('node:test'),assert=require('node:assert/strict');
const {parseIntent}=require('../src/core/intent.cjs');
test('“down to 30%” is the level to end at, “down 10 percent” is a step',()=>{
  for(const said of ['Turn the volume down to 30%','Turn the volume down to thirty percent.','Lower the volume to 30%','Turn it down to 30%','Turn down the volume to 30'])
    assert.deepEqual(parseIntent(said),{type:'system',control:'volume-set',level:30},said);
  assert.deepEqual(parseIntent('Turn the brightness up to 80 percent'),{type:'system',control:'brightness-set',level:80});
  assert.deepEqual(parseIntent('Turn the volume down 10 percent'),{type:'system',control:'volume-down',step:10});
  assert.equal(parseIntent('Turn the volume down').level,undefined);
});
