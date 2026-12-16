'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
global.window={};require('../src/ui/shore-log-view.js');const V=window.TalbyShoreLog,log=require('../src/core/shore-log.cjs');
test('the engine log text parses back into timeline rows with the reason',()=>{
  let l=log.add([],{kind:'noticed',text:'Download finished: “a.pdf” (4 KB).',why:'A file appeared.'});l=log.add(l,{kind:'ran',text:'You started “focus time”.',why:'You said it.'});
  const text=log.render(l,{name:'Iggy'}),p=V.parse(text);
  assert.equal(V.isLog(text),true);assert.equal(p.name,'Iggy');assert.deepEqual(p.entries.map(e=>[e.kind,e.why]),[['ran','You said it.'],['noticed','A file appeared.']]);
  assert.match(p.footer,/Clear Tolby/);
});
test('other messages are not treated as a log, and an empty log stays plain text',()=>{
  assert.equal(V.isLog('Tolby’s evening wrap.'),false);assert.equal(V.parse('hello'),null);
  assert.equal(V.parse(log.render([],{name:'Tolby'})),null);
});
