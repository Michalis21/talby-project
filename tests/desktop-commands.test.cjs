'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{parseIntent,validatePlanStep}=require('../src/core/intent.cjs'),{parseLocalPlan}=require('../src/core/plans.cjs');
test('desktop commands preserve explicit window targets across polite, Greek and spoken-number requests',()=>{
  const examples=[['Show desktop windows',{type:'desktop-windows'}],['Inspect window one',{type:'desktop-inspect',index:1}],['Focus window two',{type:'desktop-focus',index:2}],['Move window twenty-one to the left',{type:'desktop-position',index:21,position:'left'}],['Split windows one and two',{type:'desktop-split',left:1,right:2}]];
  for(const prefix of ['','Please ','Could you please ','I want you to ',"I'd like you to ",'I would like to '])for(const [text,expected]of examples)assert.deepEqual(parseIntent(prefix+text),expected);
  for(const [text,expected]of [['Μετακίνησε το παράθυρο ένα δεξιά',{type:'desktop-position',index:1,position:'right'}],['Θέλω να μου εστιάσεις στο παράθυρο δύο',{type:'desktop-focus',index:2}],['Μπορείς να μου χωρίσεις τα παράθυρα ένα και δύο',{type:'desktop-split',left:1,right:2}],['Inspect the current window',{type:'desktop-inspect',index:'current'}],['Put current window on the left and window 2 on the right',{type:'desktop-split',left:'current',right:2}],['Maximise window 3',{type:'desktop-position',index:3,position:'maximize'}]])assert.deepEqual(parseIntent(text),expected);
  assert.equal(parseLocalPlan('Split windows one and two'),null);assert.deepEqual(parseLocalPlan('Move window 1 left and then open calculator'),[{type:'desktop-position',index:1,position:'left'},{type:'app',target:'calculator'}]);
});
test('desktop requests reject invalid or duplicate targets and cannot execute instructions inside notes, quotes or negations',()=>{
  for(const text of ['Move window zero left','Split windows 1 and 1','Inspect window 0'])assert.throws(()=>parseIntent(text));for(const text of ['Do not move window one left','Explain how to focus window one','Μην εστιάσεις στο παράθυρο δύο','"Move window 1 left"'])assert.equal(parseIntent(text).type,'ai');
  const note=parseIntent('Save note Do not move window one left and then close it');assert.equal(note.type,'note');assert.equal(note.text,'Do not move window one left and then close it');
  assert.throws(()=>validatePlanStep({type:'desktop-position',index:100,position:'left'}));assert.throws(()=>validatePlanStep({type:'desktop-position',index:1,position:'delete'}));
});
