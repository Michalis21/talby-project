'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {validateAction}=require('../src/core/action-registry.cjs');

test('a new folder can be named with its place first or last',()=>{
  for(const t of ['Create a new folder on the desktop called Taxes','make a folder in my desktop named Taxes','create a folder called Taxes on the desktop'])
    assert.deepEqual(interpretRequest(t),{type:'files',op:'mkdir',name:'Taxes',folder:'desktop'},t);
  assert.deepEqual(interpretRequest('create a folder called Taxes'),{type:'files',op:'mkdir',name:'Taxes'});
});
test('the Start menu and the Windows key open the Start menu',()=>{
  for(const t of ['open the start menu','open start','press windows key','press the windows key','start menu'])assert.deepEqual(interpretRequest(t),{type:'start-menu'},t);
  assert.deepEqual(validateAction({type:'start-menu'}),{type:'start-menu'});
  assert.throws(()=>validateAction({type:'start-menu',extra:1}));
});
test('restart an app closes it and opens it again, a computer restart stays a power action',()=>{
  const r=interpretRequest('restart chrome');assert.equal(r.type,'plan');assert.deepEqual(r.steps.map(s=>s.type),['window','app']);
  assert.equal(interpretRequest('restart the computer').type,'power');
  assert.notEqual(interpretRequest('restart foobarbaz').type,'plan');
});
test('files can be found by name',()=>{
  for(const t of ['find files named invoice','find invoice files'])assert.deepEqual(interpretRequest(t),{type:'files',op:'search',query:'invoice'},t);
  assert.equal(interpretRequest('find large files').op,'largest');
});
test('messages are drafted, never sent',()=>{
  const m=interpretRequest('WhatsApp george hi');assert.equal(m.type,'ai');assert.match(m.text,/george: hi/);
  assert.equal(interpretRequest('Email Anna about lunch tomorrow').type,'ai');
  const ask=interpretRequest('email anna');assert.equal(ask.type,'clarify');assert.match(ask.message,/never sends/);
  assert.equal(interpretRequest('message me later').type,'ai');
});
test('install opens the Store search instead of refusing',()=>{
  assert.deepEqual(interpretRequest('install vlc'),{type:'address',host:'apps.microsoft.com',url:'https://apps.microsoft.com/search?query=vlc'});
  assert.equal(interpretRequest('install it').type,'blocked');
});
test('two apps side by side, with or without a verb',()=>{
  for(const t of ['chrome and notepad side by side','put chrome and notepad next to each other'])assert.equal(interpretRequest(t).clarification.kind,'desktop-split',t);
});
test('a refusal names the closest thing that works',()=>{
  const r=interpretRequest('delete my photos from onedrive');assert.equal(r.type,'blocked');assert.match(r.message,/not connected to a Talby tool yet/);
});
