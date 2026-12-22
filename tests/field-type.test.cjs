'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const route=t=>interpretRequest(t,{messages:[]});
test('text goes into the box you name, with its own capitals (CAT-A329)',()=>{
  assert.deepEqual(route('Type Hello World in the search box'),{type:'plan',steps:[{type:'click',name:'search',part:'field'},{type:'keys',text:'Hello World',repeat:1}]});
  assert.deepEqual(route('put Maria in the first name field and press enter').steps,[{type:'click',name:'first name',part:'field'},{type:'keys',text:'Maria',repeat:1},{type:'keys',combo:'enter',repeat:1}]);
  // No name to find it by: still explained, never guessed.
  for(const t of ['type my name in the first field','type hello in this box'])assert.equal(route(t).type,'clarify',t);
  assert.equal(route('type hello').text,'hello');
});
test('dropdowns open by name, and a choice is made inside them',()=>{
  assert.deepEqual(route('open the country dropdown'),{type:'click',name:'country',part:'dropdown'});
  assert.deepEqual(route('pick Greece from the country dropdown').steps,[{type:'click',name:'country',part:'dropdown'},{type:'click',name:'Greece'}]);
  assert.deepEqual(route('click in the search box'),{type:'click',name:'search'});assert.deepEqual(route('go to the search box'),{type:'click',name:'search'});
  for(const [t,type] of [['open the start menu','start-menu'],['put milk on my shopping list','task']])assert.equal(route(t).type,type,t);
});
