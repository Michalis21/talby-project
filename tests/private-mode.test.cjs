'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {parsePrivate,describe}=require('../src/core/private-mode.cjs');
const {previewRoute}=require('../src/core/request-routing.cjs');
test('private mode phrasings',()=>{
  assert.deepEqual(parsePrivate('Go private'),{type:'help',topic:'private-mode',op:'on',minutes:60});
  assert.equal(parsePrivate('private mode for 2 hours').minutes,120);
  assert.equal(parsePrivate('private mode for 30 minutes').minutes,30);
  assert.equal(parsePrivate('private mode for 99 hours').minutes,480);
  assert.equal(parsePrivate('dont look at my screen').op,'on');
  assert.equal(parsePrivate('Leave private mode').op,'off');
  assert.equal(parsePrivate('am I in private mode').op,'status');
  for(const t of ['open chrome','what is private equity','go to the private folder'])assert.equal(parsePrivate(t),null,t);
});
test('private mode routes on the PC and explains itself',()=>{
  assert.equal(previewRoute('go private',{messages:[],now:2e5}).route,'control');
  assert.match(describe('on',{minutes:60,stopped:['screen memory']}),/Private mode is on for 60 minutes\. I stopped screen memory/);
  assert.match(describe('status',{until:Date.now()+600000}),/more minutes/);
});

test('"what can you see" lists what is reading the screen',()=>{
  assert.equal(parsePrivate('What can you see right now?'),null,'that question already belongs to the privacy glass');
  assert.equal(parsePrivate('are you watching me').op,'status');
  assert.equal(parsePrivate('what do you see on my screen'),null);
  assert.match(describe('status',{eyes:['screen memory is on (3 moments)']}),/Right now: screen memory is on/);
  assert.match(describe('status',{}),/nothing is reading your screen/);
});
