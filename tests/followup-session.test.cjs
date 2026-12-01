'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {FollowupSession}=require('../src/core/followup-session.cjs');
const context={scope:'local',conversationId:'a'};
test('typed answers, timer notifications and unrelated visible messages cannot authorize a microphone',()=>{
  const policy=new FollowupSession();assert.equal(policy.claim(context,'typed-answer'),null);
  const token=policy.begin(context);assert.equal(policy.claim(context,'timer-notification'),null);
  assert.equal(policy.bind(null,context,'typed-answer'),false);policy.bind(token,context,'voice-answer');
  assert.equal(policy.claim(context,'typed-answer'),null);assert.ok(policy.claim(context,'voice-answer'));
});
test('voice responses authorize once, with a strict automatic turn limit despite new replies',()=>{
  const policy=new FollowupSession(),token=policy.begin(context);
  for(let i=0;i<3;i++){policy.bind(token,context,'reply-'+i);assert.equal(!!policy.claim(context,'reply-'+i),i<2);assert.equal(policy.claim(context,'reply-'+i),null);}
  assert.equal(policy.bind(token,context,'reply-0'),false);
});
test('continuations cannot refresh their time budget; a long initial answer may finish before the first window',()=>{
  let clock=100;const policy=new FollowupSession({now:()=>clock}),token=policy.begin(context);
  clock+=80000;policy.bind(token,context,'first');assert.equal(policy.claim(context,'first').remainingMs,30000);
  clock+=29000;policy.bind(token,context,'second');assert.equal(policy.claim(context,'second').remainingMs,1000);
  clock+=1001;policy.bind(token,context,'third');assert.equal(policy.claim(context,'third'),null);
});
test('expiry, backwards clocks, account changes, replacement activation and cancellation fail closed',()=>{
  let clock=100;const policy=new FollowupSession({now:()=>clock});let token=policy.begin(context);policy.bind(token,context,'a');
  assert.equal(policy.claim({...context,scope:'other'},'a'),null);clock=99;assert.equal(policy.claim(context,'a'),null);
  clock=120100;assert.equal(policy.claim(context,'a'),null);clock=200000;token=policy.begin(context);policy.bind(token,context,'b');
  policy.begin(context);assert.equal(policy.bind(token,context,'c'),false);assert.equal(policy.claim(context,'b'),null);
  policy.clear();assert.equal(policy.isCurrent(token,context),false);assert.equal(policy.claim(context,'b'),null);
});
