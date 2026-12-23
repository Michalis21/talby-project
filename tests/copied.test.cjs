'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const ask=(said,copied)=>interpretRequest(said,{readClipboard:()=>copied});

test('what I copied is searched or opened, never read for anything else',()=>{
  assert.deepEqual(ask('Search for what I copied','blue whale\nfacts'),{type:'search',query:'blue whale facts'});
  assert.deepEqual(ask('Open the link I copied','https://example.com/a?b=1'),{type:'address',host:'example.com',url:'https://example.com/a?b=1'});
  let reads=0;interpretRequest('Open Notepad',{readClipboard:()=>{reads++;return 'x';}});assert.equal(reads,0);
});

test('only a real web address is opened, and long or empty text says so',()=>{
  for(const copied of ['hello world','javascript:alert(1)','file:///etc/passwd','https://user:pw@evil.com'])assert.equal(ask('Open what I copied',copied).type,'clarify',copied);
  assert.match(ask('Google my clipboard','').message,/Nothing is copied/);
  assert.match(ask('Google my clipboard','a'.repeat(400)).message,/too long/);
});

test('“this” means the words selected now, not the word “this”',()=>{
  for(const said of ['Search for this','Google this','Look this up','Copy this and search for it'])
    assert.deepEqual(interpretRequest(said),{type:'help',topic:'point-words',op:'search',unit:'selection'},said);
});
