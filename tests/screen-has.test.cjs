'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {parseScreenHas,look,answer}=require('../src/core/screen-has.cjs');
test('phrasings',()=>{
  assert.equal(parseScreenHas('Is there an error on my screen?').what,'error');
  assert.equal(parseScreenHas('does my screen say invoice').needle,'invoice');
  assert.equal(parseScreenHas('is there a link on this page').what,'link');
  assert.equal(parseScreenHas('is the save button on my screen'),null);
  assert.equal(parseScreenHas('what is on my screen'),null);
});
test('look and answer are honest',()=>{
  const t='Invoice 12\nTotal due\nError: disk full\ninvoice paid';
  assert.deepEqual([look({needle:'invoice'},t).found,look({needle:'invoice'},t).count],[true,2]);
  assert.match(answer(look({needle:'invoice'},t),'notepad.exe'),/^Yes\. “invoice” appears 2 times in your notepad window/);
  assert.match(answer(look({what:'error'},t),'chrome.exe'),/^Yes\. I found 1 in your chrome window; the first is “Error: disk full”/);
  assert.match(answer(look({needle:'refund'},t)),/^No\./);
  assert.match(answer(look({what:'link'},t)),/^No\. I read that window and found no link/);
});
test('read the screen aloud phrasings',()=>{
  const {parseScreenRead}=require('../src/core/screen-has.cjs');
  assert.deepEqual([parseScreenRead('read the error on my screen aloud').topic,parseScreenRead('read the error on my screen aloud').what],['screen-read','error']);
  assert.equal(parseScreenRead('read this window out loud').what,undefined);
  assert.equal(parseScreenRead('read my screen'),null);
});
