const test=require('node:test'),assert=require('node:assert/strict');
const {dashboardSize}=require('../src/core/runtime.cjs');
test('the dashboard fits the screen at any scaling, and keeps its usual size where there is room',()=>{
  assert.deepEqual(dashboardSize({width:1920,height:1040}),{width:1320,height:900,minWidth:720,minHeight:560});
  // 1366x768 at 125% and 150%, and 1920x1080 at 200%.
  for(const area of [{width:1093,height:575},{width:911,height:472},{width:960,height:500}]){
    const s=dashboardSize(area);assert.ok(s.width<=area.width&&s.height<=area.height&&s.minWidth<=area.width&&s.minHeight<=area.height,JSON.stringify([area,s]));}
});
