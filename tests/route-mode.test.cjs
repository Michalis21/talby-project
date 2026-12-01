'use strict';
// Free / Auto / Best: the local-or-cloud choice follows the task and the
// user's setting, not just whether an account is signed in.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {answerRoute,previewRoute}=require('../src/core/request-routing.cjs');

const cloud={configured:true,signedIn:true,usage:{plan:'test'},plans:{test:{cloudAvailable:true}}};
const offline={configured:false,signedIn:false};
const easy='what is a turtle';
const hard='compare the trade-offs of SQLite and Postgres for a desktop app step by step';
const long='tell me about this text '+'lorem ipsum dolor sit amet '.repeat(300);

test('auto keeps simple questions on the device even when cloud is available',()=>{
  assert.equal(answerRoute(easy,cloud,{mode:'auto'}).model,'local-text');
  assert.equal(answerRoute(easy,cloud).model,'local-text','auto is the default');
  assert.equal(answerRoute(hard,cloud,{mode:'auto'}).model,'cloud');
  assert.equal(answerRoute(long,cloud,{mode:'auto'}).model,'cloud');
});

test('auto uses cloud for simple questions only when the on-device model is not ready',()=>{
  assert.equal(answerRoute(easy,cloud,{mode:'auto',localReady:false}).model,'cloud');
});

test('free never selects cloud and best prefers it',()=>{
  for(const text of [easy,hard,long])assert.equal(answerRoute(text,cloud,{mode:'free'}).model,'local-text',text.slice(0,20));
  for(const text of [easy,hard])assert.equal(answerRoute(text,cloud,{mode:'best'}).model,'cloud');
});

test('a hard request without cloud is attempted on the device and marked low accuracy instead of blocked',()=>{
  for(const [account,mode] of [[offline,'auto'],[offline,'best'],[cloud,'free']]){
    const route=answerRoute(hard,account,{mode});
    assert.equal(route.route,'answer',mode);assert.equal(route.model,'local-text',mode);assert.equal(route.lowAccuracy,true,mode);
  }
  assert.equal(answerRoute(easy,offline,{mode:'auto'}).lowAccuracy,undefined);
  assert.equal(answerRoute(hard,offline,{mode:'auto',localReady:false}).route,'blocked','nothing can answer it');
});

test('web research stays blocked in every mode and unknown modes fall back to auto',()=>{
  for(const mode of ['free','auto','best'])assert.equal(answerRoute('research the latest Windows release',cloud,{mode}).route,'blocked');
  assert.equal(answerRoute(easy,cloud,{mode:'turbo'}).model,'local-text');
  assert.equal(previewRoute(easy,{account:cloud,routeMode:'best'}).model,'cloud');
});
