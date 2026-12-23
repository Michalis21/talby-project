'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {parseTold,save,cleanFacts,savedMessage,answerMessage,listMessage,unknownMessage,mayAnswer,maySave,about,toYou,MAX}=require('../src/core/told-me.cjs');
const now=new Date(2026,11,22,18,0).getTime();
const keep=(...said)=>said.reduce((f,s,i)=>{const p=parseTold(s,f);assert.equal(p?.op,'save',s);return save(f,p.text,now-(said.length-i)*60000).facts;},[]);
const said=(q,f)=>{const p=parseTold(q,f);return p?.op==='answer'?p.hits[0].text:p?.op??null;};

test('things people tell a friend are kept, with or without “remember”',()=>{
  for(const [t,kept] of [['Remember I parked on level 3','I parked on level 3'],['Talby, remember that Tom’s birthday is June 5.',"Tom's birthday is June 5"],['I put my passport in the top drawer','I put my passport in the top drawer'],['I lent Anna my drill','I lent Anna my drill'],['Don’t forget Sam is allergic to nuts please','Sam is allergic to nuts'],['I just parked near the station','I just parked near the station']]){
    const p=parseTold(t,[]);assert.deepEqual([p?.op,p?.text],['save',kept],t);assert.equal(maySave(interpretRequest(t)),true,t);
  }
  for(const t of ['remember to call Mum','Remember this','I left my job at Google','I put on weight','I left the door open','remember','remember when we met','open Notepad','What is the capital of France?','I want to buy a car'])assert.equal(parseTold(t,[]),null,t);
});
test('passwords, PINs and card numbers are refused, never kept',()=>{
  for(const t of ['Remember my wifi password is hunter2','remember my PIN is 4821','Remember my card is 4111 1111 1111 1111','remember that the recovery phrase is apple pear'])assert.equal(parseTold(t,[]).op,'refuse',t);
  assert.equal(parseTold('I put my password in the notebook',[]),null);
  assert.equal(parseTold('Remember my locker number is 214',[]).op,'save');
});
const facts=keep('Remember that Tom’s birthday is June 5','I put my passport in the top drawer','I lent Anna my drill','Remember my locker number is 214','Remember the spare key is under the blue pot','I parked on level 3');
test('questions find the right thing in other words',()=>{
  for(const [q,a] of [['Where’s my car?',/level 3/],['where did I park',/level 3/],['When is Tom’s birthday?',/June 5/],['Where is my passport?',/drawer/],['Do you remember where I put my passport?',/drawer/],['Who has my drill?',/Anna/],['What did I lend Anna?',/drill/],['What’s my locker number?',/214/],['Where’s the spare key?',/blue pot/]])assert.match(String(said(q,facts)),a,q);
});
test('questions about the world stay questions about the world',()=>{
  for(const q of ['What is a drill?','What is a passport?','Who is Tom Hanks?','Where is the Eiffel Tower?','What’s a birthday?','Where is my order?','When is my flight?','How do I change a key?','What is the weather?'])assert.equal(said(q,facts),null,q);
});
test('the newest place replaces the old one, and only about the same thing',()=>{
  let f=keep('I parked on level 3');const r=save(f,'I parked at the station',now);
  assert.deepEqual(r.facts.map(x=>x.text),['I parked at the station']);assert.match(savedMessage('I parked at the station',r.old),/^Got it: you parked at the station\. That replaces “you parked on level 3”\. Ask me “Where did I park\?”/);
  f=keep('I put my passport in the drawer','I put my keys in the drawer','I put my passport in the safe');assert.deepEqual(f.map(x=>x.text),['I put my keys in the drawer','I put my passport in the safe']);
  assert.equal(keep('Remember my locker number is 214','Remember my locker number is 99').length,1);
  assert.equal(keep('I lent Anna my drill','I lent Tom my ladder').length,2);
  assert.equal(about('I lent Anna my drill'),'');
});
test('answers speak to the person and say when they said it; an unknown place is not guessed',()=>{
  const at=h=>[{text:"I put my passport in Anna's drawer",at:now-h*3600000}];
  assert.equal(answerMessage(at(2),now),'You put your passport in Anna’s drawer. You told me today at 16:00.');
  assert.match(answerMessage(at(24),now),/yesterday at 18:00\.$/);assert.match(answerMessage(at(24*9),now),/on 13 December\.$/);
  assert.equal(toYou("I'm sure I've lent it to me"),'you’re sure you’ve lent it to you');
  assert.equal(parseTold('Where did I park?',[]).op,'unknown');assert.match(unknownMessage('park'),/^You haven’t told me\./);
  assert.match(savedMessage('I put my keys in the bowl',[]),/“Where are my keys\?”/);
});
test('it can be listed, forgotten one by one or all at once, and survives a damaged file',()=>{
  assert.equal(parseTold('What did I tell you to remember?',facts).op,'list');assert.match(listMessage(facts,now),/^You told me:\n1\. You parked on level 3/);assert.match(listMessage([]),/^Nothing yet/);
  assert.deepEqual(parseTold('Forget where I parked',facts).hits.map(x=>x.text),['I parked on level 3']);
  assert.equal(parseTold('Forget everything I told you',facts).hits.length,facts.length);
  assert.equal(parseTold('forget it',facts),null);assert.equal(parseTold('forget my habits',facts),null);
  assert.deepEqual(cleanFacts([{text:'a b',at:1,x:2},{text:'',at:1},{text:'c'},null,'z',{text:'x'.repeat(500),at:1}]),[{text:'a b',at:1}]);assert.deepEqual(cleanFacts('x'),[]);
  assert.equal(cleanFacts(Array.from({length:500},(_,i)=>({text:'f'+i,at:i}))).length,MAX);
});
test('in privacy mode only what they ask for is kept, and real commands are never taken over',()=>{
  assert.equal(parseTold('I parked on level 3',[],{quiet:true}),null);assert.equal(parseTold('Remember I parked on level 3',[],{quiet:true}).op,'save');
  for(const t of ['Open Spotify','Set a timer for 5 minutes','Remind me to call Mum at 5','What’s 5 plus 5?'])assert.equal(mayAnswer(interpretRequest(t)),false,t);
});
