'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {parsePointerAsk,pointerAnswer}=require('../src/core/pointer-ask.cjs');
const {parseIntent}=require('../src/core/intent.cjs');
const win={app:'notepad.exe',pid:42};
test('“What’s this?”, “Explain this error” and “Read this” mean the thing under the mouse; other questions are untouched',()=>{
  assert.deepEqual(parseIntent('What’s this?'),{type:'help',topic:'point',ask:'what'});
  assert.deepEqual(parseIntent('Explain this error'),{type:'help',topic:'point',ask:'explain'});
  assert.deepEqual(parseIntent('Read this'),{type:'help',topic:'point',ask:'read'});
  assert.equal(parseIntent('Read this out loud').type,'speak');assert.equal(parseIntent('What is a turtle').type,'ai');assert.equal(parsePointerAsk('What is this song'),null);
});
test('a button is described on the PC at once, with its tooltip; Talby itself and empty spots get an honest next step',()=>{
  assert.equal(pointerAnswer({ask:'what'},{window:win,element:{name:'Save',kind:'Button',help:'Save the document (Ctrl+S)',parent:'Toolbar'}}).answer,'That’s the “Save” button in Notepad, inside “Toolbar”. Notepad describes it as: Save the document (Ctrl+S)');
  assert.match(pointerAnswer({ask:'what'},{window:{app:'talby.exe',pid:7},element:{name:'X',kind:'Button'}},{talbyPid:7}).answer,/^That’s Talby itself/);
  assert.match(pointerAnswer({ask:'what'},{window:win,element:{name:'',kind:'Pane'}}).answer,/^There’s no readable text under the mouse in Notepad \(it’s an area\)\./);
});
test('an error message or long text goes to the AI route with its context; “Read this” speaks it',()=>{
  const r=pointerAnswer({ask:'what'},{window:{app:'excel.exe',pid:3},element:{name:'',value:'Error 0x80070005: Access is denied.',kind:'Text',parent:'Microsoft Excel'}});
  assert.ok(r.ask&&/Access is denied/.test(r.ask)&&/in Excel/.test(r.ask));
  const read=pointerAnswer({ask:'read'},{window:win,element:{name:'Hello there',kind:'Text'}});assert.equal(read.read,'Hello there');assert.match(read.answer,/Reading what’s under the mouse in Notepad/);
});
