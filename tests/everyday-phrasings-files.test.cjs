const test=require('node:test');
const assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');

// Everyday ways people ask about downloads, their last file, updates and reading a page.
// Each one used to fall to the AI (slow, and it can't see the PC) or to a vague "Which app?".
test('downloads phrasings list or open the Downloads folder',()=>{
  assert.deepEqual(interpretRequest('What did I download today?'),{type:'files',op:'recent',folder:'downloads',days:0});
  assert.deepEqual(interpretRequest('show my recent downloads'),{type:'files',op:'recent',folder:'downloads',days:3});
  assert.deepEqual(interpretRequest('what did I download yesterday'),{type:'files',op:'recent',folder:'downloads',days:1,only:true});
  for(const q of ['open the file I just downloaded','open my latest download','Open the last download','open what I downloaded'])
    assert.deepEqual(interpretRequest(q),{type:'files',op:'open',kind:'file',folder:'downloads'},q);
  assert.deepEqual(interpretRequest('show my downloads'),{type:'known-folder',folder:'downloads'});
});

test('the last file I worked on opens the newest changed file',()=>{
  for(const q of ['open the last file I edited','reopen the last document I worked on','Open the most recent file I saved?'])
    assert.deepEqual(interpretRequest(q),{type:'files',op:'open',kind:'file'},q);
});

test('what was I working on asks lost and found, not the AI',()=>{
  const r=interpretRequest('What was I working on?');
  assert.equal(r.topic,'lost-found');assert.equal(r.when,'recently');
});

test('update questions open Windows Update',()=>{
  for(const q of ['is my computer up to date','Does my PC need updates?','do I have any updates'])
    assert.deepEqual(interpretRequest(q),{type:'system',control:'settings',page:'update'},q);
});

test('read this page reads the selection and says how to select a page',()=>{
  assert.deepEqual(interpretRequest('read this page to me'),{type:'speak',op:'selection'});
  assert.deepEqual(interpretRequest('read the article aloud'),{type:'speak',op:'selection'});
});

test('nearby phrases keep their old meaning',()=>{
  assert.equal(interpretRequest('show me my photos').type,'known-folder');
  assert.equal(interpretRequest('open my last document').kind,'document');
  assert.equal(interpretRequest('check for updates').page,'update');
  assert.notEqual(interpretRequest('download the conversation').type,'files');
});

test('notifications, startup apps and headphones open the right Windows page',()=>{
  for(const q of ['turn off notifications','Turn notifications off','disable notifications','no more notifications'])
    assert.deepEqual(interpretRequest(q),{type:'system',control:'settings',page:'notifications'},q);
  assert.deepEqual(interpretRequest('turn off startup apps'),{type:'system',control:'settings',page:'startup'});
  for(const q of ['connect my headphones','pair my AirPods','connect my bluetooth speaker'])
    assert.deepEqual(interpretRequest(q),{type:'system',control:'bluetooth-settings'},q);
});

test('kill, force quit and close-all-windows close the app the normal way',()=>{
  for(const [q,name] of [['close all chrome windows','chrome'],['kill spotify','spotify'],['force quit Word','word'],['end task for Teams','teams']])
    assert.deepEqual(interpretRequest(q),{type:'window',op:'close',app:name},q);
  assert.equal(interpretRequest('close all windows').type,'clarify');
  assert.notEqual(interpretRequest('kill the computer').type,'window');
});
