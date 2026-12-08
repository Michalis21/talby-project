'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');

test('“Write a …” for any kind of text is answered in the chat instead of being refused as an action',()=>{
  for(const t of ['Write a haiku about rain','Write a one-sentence strategy for learning to cook.','Write a one-sentence travel strategy for visiting that city.',
    'Draft a short paragraph about our new office','Compose a limerick about cats','Write me a joke about Mondays','Write two sentences about the sea','Please write a thank-you card for my neighbour'])
    assert.equal(interpretRequest(t).type,'ai',t);
});
test('writing into a place outside the chat is still never treated as chat text',()=>{
  for(const t of ['Write a file called notes','Write a line into the file report.txt','Write a comment on the page'])assert.notEqual(interpretRequest(t).type,'ai',t);
  assert.equal(interpretRequest('Write a file called notes').type,'blocked');
  assert.equal(interpretRequest('create a pdf explaining the french revolution').type,'deliverable');
});
