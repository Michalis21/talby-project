'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');

test('everyday requests Talby can do itself no longer go to the AI',()=>{
  for(const [said,want] of [
    ['How many tasks do I have',{type:'task',op:'list',filter:'open'}],['What’s due today',{type:'task',op:'list',filter:'today'}],['Finish the last task',{type:'task',op:'done',ref:'last'}],
    ['How long until my alarm',{type:'timer-list'}],['What does the stopwatch say',{type:'stopwatch',op:'status'}],['How’s my battery?',{type:'system',control:'battery'}],
    ['Find on this page',{type:'keys',combo:'ctrl+f',repeat:1}]])assert.deepEqual(interpretRequest(said),want,said);
  for(const said of ['Give me a random number','Tip 15 percent on 60','Tip 10% on €45'])assert.equal(interpretRequest(said).type,'calculation',said);
  for(const said of ['How long until Christmas dinner is ready in a slow cooker','Give me a tip on writing better'])assert.equal(interpretRequest(said).type,'ai',said);
});
