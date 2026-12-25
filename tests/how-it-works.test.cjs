'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {guideFor}=require('../src/core/how-it-works.cjs'),ca=require('../src/core/cloud-actions.cjs');
test('the planner is told how the thing in front works (CAT-A594)',()=>{
  const window={title:'2048 - Google Chrome',app:'chrome'};
  assert.match(guideFor(window),/arrow keys/);assert.match(guideFor({title:'Book1 - Excel',app:'EXCEL'}),/formula/);assert.equal(guideFor({title:'Desk check',app:'desk'}),'');
  assert.match(ca.buildMessages('play it',{window,items:[]},[],true)[1].content,/How this works: 2048/);
});
