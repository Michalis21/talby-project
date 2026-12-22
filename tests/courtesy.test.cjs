'use strict';
// CAT-A613: every advertised command, asked the ways people really say things, lands in the same place.
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs'),{courtesy}=require('../src/core/courtesy.cjs'),commands=require('../src/ui/commands.json');
const ask=t=>interpretRequest(t,{messages:[]});
const lc=s=>s[0].toLowerCase()+s.slice(1);
const WAYS=[s=>'Please '+lc(s),s=>s+' please',s=>'Can you '+lc(s),s=>'Could you please '+lc(s),s=>'Hey Talby, '+lc(s),s=>'Um, '+lc(s),s=>'Okay '+lc(s),s=>s+' for me',s=>s+', thanks',s=>s+'.'];
// Where the same words may differ: a clock time in the answer.
const same=i=>JSON.stringify({...i,until:undefined,text:undefined});
test('every advertised command survives polite and hesitant wording',()=>{
  const wrong=[];
  for(const {example} of commands){const plain=example.replace(/[.!?]+$/,''),want=ask(plain);if(['ai','clarify','blocked'].includes(want.type))continue;
    for(const way of WAYS){const said=way(plain),got=ask(said);if(got.type!==want.type)wrong.push(`${said} → ${got.type}, not ${want.type}`);}}
  assert.deepEqual(wrong,[]);
});
test('what is to be typed or sent keeps every word',()=>{
  assert.equal(ask('Type thank you').text,'thank you');
  assert.match(JSON.stringify(ask('Play Thank You on Spotify')),/Thank You/i);assert.match(JSON.stringify(ask('Play Thank You')),/Thank You/i);
  assert.equal(courtesy('Note buy a card for me').tail,null);
  assert.equal(ask('Type hello for me in the search box for me').steps[1].text,'hello for me');
  assert.equal(ask('Rename todo.txt to shopping.txt for me').to,'shopping.txt');
  assert.equal(courtesy('ok').lead,'ok');assert.equal(courtesy('Okay, no').lead,'Okay, no');
  assert.deepEqual(ask('Could you please ring the dentist').type,ask('Ring the dentist').type);
});
