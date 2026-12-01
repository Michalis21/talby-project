'use strict';
// How people actually talk to Talby: politeness, fillers, other verbs and word orders still reach the right action.
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const cases=[
  ['open spotify now','app'],['go ahead and open notepad','app'],['fire up chrome','app'],['open the spotify app','app'],['open spotify, thanks','app'],['could you please open spotify for me','app'],
  ['5 minute timer','timer'],['a 10 minute timer','timer'],['countdown 2 minutes','timer'],['set a timer for 5 minutes please','timer'],
  ['how long is left on my timer','timer-list'],['make it louder','system'],['make the music quieter','system'],['google best pizza near me','search'],
  ['add buy milk to my to do list','task'],['show my to do list','task'],['show me my windows','window'],['what windows are open','window'],
  ['open discord','start-app'],['launch steam','start-app'],['open reddit','website'],['open github.com','address'],['open my downloads','known-folder'],
];
test('natural phrasings reach the intended action',()=>{
  const wrong=cases.filter(([text,type])=>interpretRequest(text).type!==type).map(([text,type])=>text+' → '+interpretRequest(text).type+' (want '+type+')');
  assert.deepEqual(wrong,[]);
});
test('the same words in a question, negation or statement stay a question',()=>{
  for(const text of ["don't open spotify now",'how do I open spotify for me','google is a company that makes phones','what is a 5 minute timer','just tell me a joke','go ahead and explain recursion','start my workday'])
    assert.ok(['ai','clarify'].includes(interpretRequest(text).type),text);
});
