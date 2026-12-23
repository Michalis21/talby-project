'use strict';
const test=require('node:test'),assert=require('node:assert');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const read=text=>interpretRequest(text,{messages:[]});

test('the shortest way of asking is enough',()=>{
  assert.deepEqual(read('note buy milk'),{type:'note',text:'buy milk'});
  assert.deepEqual(read('add eggs to my list'),{type:'task',op:'add',title:'eggs'});
  assert.equal(read('snap chrome left').clarification.requested.position,'left');
});
test('talk about notes and lists is still talk',()=>{
  for(const said of ['note taking apps compared','how do i add a column to a list in excel'])assert.equal(read(said).type,'ai',said);
});
