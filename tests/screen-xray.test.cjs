'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {parseXray,build,message}=require('../src/core/screen-xray.cjs');
test('phrasings',()=>{
  for(const t of ['X-ray my screen','xray this window','scan my screen','screen x-ray'])assert.equal(parseXray(t).topic,'screen-xray',t);
  assert.equal(parseXray('what is on my screen'),null);
});
test('pulls out only what is literally there, once each',()=>{
  const t='Contact anna@x.com, anna@x.com, https://talby.app/p, call +30 210 555 1234. Code 482913. Total $1,250.50 and $20\nError: file not found';
  const x=build(t);
  assert.deepEqual([x.emails,x.links,x.codes],[['anna@x.com'],['https://talby.app/p'],['482913']]);
  assert.deepEqual(x.money,['$1,250.50','$20']);
  assert.equal(x.errors[0],'Error: file not found');
  assert.ok(!x.codes.includes('1234'),'phone digits are not a code');
  const m=message(x,'chrome.exe');
  assert.match(m,/^Screen X-ray of your chrome window:/);assert.match(m,/Emails \(1\): anna@x.com/);
});
test('an empty window says so plainly',()=>{
  assert.match(message(build('hello there'),'notepad.exe'),/Nothing to pull out/);
});
test('the card parser reads the reply lines',()=>{
  global.window={};require('../src/ui/receipts-card.js');
  const R=global.window.TalbyReceipts;
  const m=message(build('a@x.com b@y.org https://t.app items 3 4 5'),'excel.exe');
  assert.ok(R.isXray(m));
  const g=R.xray(m).groups;
  assert.deepEqual(g.find(x=>x.label==='Emails').items,['a@x.com','b@y.org']);
  assert.ok(g.find(x=>x.label==='Numbers').total);
});
test('no misleading total when amounts or codes are on screen',()=>{
  assert.doesNotMatch(message(build('total $5 and $7 code 123456'),'x.exe'),/Numbers \(/);
  assert.match(message(build('3 4 5'),'x.exe'),/Numbers \(3\): total 12/);
});
