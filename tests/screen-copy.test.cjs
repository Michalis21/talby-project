'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {parseScreenCopy,extract,describe}=require('../src/core/screen-copy.cjs');
test('phrasings',()=>{
  assert.deepEqual(parseScreenCopy('Copy the email address on my screen'),{type:'help',topic:'screen-copy',kind:'email'});
  assert.equal(parseScreenCopy('copy the link from this window').kind,'link');
  assert.equal(parseScreenCopy('copy all the numbers on my screen').kind,'number');
  assert.equal(parseScreenCopy('copy the error message on screen').kind,'error');
  assert.equal(parseScreenCopy('copy the text from this window'),null);
  assert.equal(parseScreenCopy('copy the file to the desktop'),null);
});
test('extract',()=>{
  const t='Contact anna.k@example.com or call +30 210 555 1234.\nVisit https://talby.app/pricing, then enter code 482913.\nError: file not found\nTotal $1,250.50';
  assert.equal(extract('email',t).value,'anna.k@example.com');
  assert.equal(extract('link',t).value,'https://talby.app/pricing');
  assert.match(extract('phone',t).value,/210 555 1234/);
  assert.equal(extract('error',t).value,'Error: file not found');
  assert.ok(extract('number',t).value.includes('1,250.50'));
  assert.equal(extract('email','nothing here'),null);
});
test('describe is honest',()=>{
  assert.match(describe('email',null),/copied nothing/);
  assert.match(describe('link',{value:'https://a.b',count:2},'chrome.exe'),/first/);
  assert.match(describe('link',{value:'https://a.b',count:1},'chrome.exe'),/Nothing left this PC/);
});
test('all and nth',()=>{
  const t='a@x.com b@y.org c@z.net';
  assert.equal(extract('email',t,{all:true}).value,'a@x.com\nb@y.org\nc@z.net');
  assert.equal(extract('email',t,{nth:2}).value,'b@y.org');
  assert.equal(extract('email',t,{nth:-1}).value,'c@z.net');
  assert.equal(extract('email',t,{nth:9}),null);
  assert.deepEqual([parseScreenCopy('copy all the links on my screen').all,parseScreenCopy('copy the second link on this page').nth],[true,2]);
  assert.match(describe('email',extract('email',t,{all:true})),/Copied 3 email addresses, one per line/);
  assert.match(describe('email',extract('email',t,{nth:2})),/second email address/);
});
