'use strict';
const test=require('node:test'),assert=require('node:assert/strict');const {VoiceInbox}=require('../src/core/voice-inbox.cjs');
const context={scope:'local',conversationId:'chat-a'};
const item=(n,text=`Request ${n}`)=>({id:`11111111-1111-4111-8111-111111111111:${n}`,text});
test('revoking automatic continuation preserves intentional voice requests and hides internal authorization from the renderer',()=>{
  const inbox=new VoiceInbox();inbox.offer(item(1),context,{sessionToken:'first',automatic:true});inbox.offer(item(2),context,{sessionToken:'manual',automatic:false});
  assert.equal(inbox.view(context).some(value=>'sessionToken' in value||'automatic' in value),false);
  assert.equal(inbox.discardAutomatic(),1);assert.equal(inbox.take(context).request.sessionToken,'manual');assert.equal(inbox.size,0);
});
test('voice requests retain arrival order and a full queue never replaces earlier work',()=>{
  const inbox=new VoiceInbox();for(let i=1;i<=3;i++)assert.equal(inbox.offer(item(i),context).status,'queued');assert.equal(inbox.offer(item(4),context).status,'full');
  assert.deepEqual([inbox.take(context).request.text,inbox.take(context).request.text,inbox.take(context).request.text],['Request 1','Request 2','Request 3']);assert.equal(inbox.take(context).status,'empty');
});
test('utterance IDs suppress duplicates while repeated speech with a new ID stays intentional',()=>{
  const inbox=new VoiceInbox();assert.equal(inbox.offer(item(1,'Same command'),context).status,'queued');assert.equal(inbox.offer(item(1,'Same command'),context).status,'duplicate');
  inbox.take(context);assert.equal(inbox.offer(item(1),context).status,'duplicate');assert.equal(inbox.offer(item(2,'Same command'),context).status,'queued');
});
test('queued content cannot leak into another account or conversation and a context switch cancels it',()=>{
  const inbox=new VoiceInbox();inbox.offer(item(1,'Private words'),context);assert.deepEqual(inbox.view({...context,scope:'account:other'}),[]);assert.deepEqual(inbox.view({...context,conversationId:'chat-b'}),[]);
  assert.deepEqual(inbox.take({...context,scope:'account:other'}),{status:'context-changed',cancelled:1});assert.equal(inbox.size,0);
  assert.equal(inbox.offer(item(2),{scope:null,conversationId:'chat-a'}).status,'context-unavailable');
});
test('cancelling one queued request preserves the others and a clear cannot replay removed IDs',()=>{
  const inbox=new VoiceInbox();for(let i=1;i<=3;i++)inbox.offer(item(i),context);assert.equal(inbox.remove(item(2).id),true);assert.equal(inbox.remove(item(2).id),false);
  assert.deepEqual(inbox.view(context).map(r=>r.id),[item(1).id,item(3).id]);assert.equal(inbox.clear(),2);assert.equal(inbox.offer(item(1),context).status,'duplicate');
  assert.throws(()=>inbox.remove('arbitrary'));assert.throws(()=>inbox.offer({...item(4),text:''},context));
});
