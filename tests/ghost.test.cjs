'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {suggest}=require('../src/ui/ghost.js');
test('Talby finishes a sentence you have said before, and stays quiet otherwise (CAT-A441)',()=>{
  const lines=['Set a timer for 20 minutes','Set a timer for 1 hour','Open calculator','two\nlines of text'];
  assert.equal(suggest('set a ti',lines),'mer for 20 minutes','your newest words come first');
  assert.equal(suggest('Open ',lines),'calculator');
  for(const typed of ['se',' set a','open calculator','two','play music',''])assert.equal(suggest(typed,lines),'',JSON.stringify(typed));
});
