'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const r=require('../src/core/rewrite-here.cjs');
const {rewriteRequest}=require('../src/core/write-mode.cjs');

test('said plainly, it is about the words you selected (CAT-A417)',()=>{
  for(const text of ['Fix my spelling','Fix the grammar and punctuation in this','Correct my grammar, please','Proofread this','Spell check this','Make this shorter','Make this sound a bit more professional','Can you make this email more polite?','Rewrite this so it’s friendlier','Shorten this paragraph','Say this better','Say this in plain English','Turn this into bullet points','Translate this to French','Translate the selected text into Spanish','Tidy this up','Hey Talby, improve this','Make what I wrote clearer','Make this shorter and more formal'])assert.equal(r.rewriteHere(text)?.about,'this',text);
  for(const text of ['Make it shorter','Make that more formal','Translate it into German','Rephrase that'])assert.equal(r.rewriteHere(text)?.about,'it',text);
});
test('requests about windows, sound or something named stay what they are',()=>{
  for(const text of ['Make this window smaller','Make this louder','Make this bigger','Make this full screen','Fix my printer','Fix this','Check my email','Translate hello to French','Translate good morning into Spanish','Make a list','Shorten this link https://x.com','Rewrite the constitution','Fix the sound','Write an email to Sam','Make the text bigger','Clean up my desktop','Improve my battery life','Turn this off','Make this my wallpaper','Make this a rule','Check this'])assert.equal(r.rewriteHere(text),null,text);
});
test('“this” is the selection, “it” is the answer just given, and nothing is a hint',()=>{
  const T={about:'this'},I={about:'it'};
  assert.equal(r.whichText(T,{selection:'hello',answered:true}),'selection');assert.equal(r.whichText(T,{selection:' ',answered:true}),'answer');
  assert.equal(r.whichText(I,{selection:'hello',answered:true}),'answer');assert.equal(r.whichText(I,{selection:'hello'}),'selection');assert.equal(r.whichText(I),'none');
  assert.match(r.NOTHING,/^Highlight the text/);
  assert.equal(r.started('one two three','Word'),'Working on the 3 words you selected in Word. I’ll type the new version over them.');assert.equal(r.started('hi'),'Working on the word you selected. I’ll type the new version over it.');
});
test('the space after a double-clicked word stays, and a translation needs no language',()=>{
  assert.equal(r.sameEdges('zebra ','striped horse'),'striped horse ');assert.equal(r.sameEdges(' a b','c'),' c');assert.equal(r.sameEdges('line\n','new'),'new');assert.equal(r.sameEdges('  ','x'),'  x');
  assert.equal(r.instruction('Translate this'),'Translate this to English');assert.equal(r.instruction('Translate this to French'),'Translate this to French');assert.equal(r.instruction('Make this shorter'),'Make this shorter');
});
test('the writer understands every one of them as a change, not as something new to write',()=>{
  for(const text of ['Make this shorter','Translate this to French','Shorten this paragraph','Tidy this up'])assert.ok(rewriteRequest(text),text);
});
