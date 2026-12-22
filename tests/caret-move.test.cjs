'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const keys=t=>{const r=interpretRequest(t,{messages:[]});return r.type==='keys'?r.combo+(r.repeat>1?'*'+r.repeat:''):r.type==='plan'?r.steps.map(s=>s.combo).join(' then '):r.type;};
test('moving, selecting and deleting from the cursor are plain keys (CAT-A375)',()=>{
  for(const [t,want] of [['Go to the end of the line.','end'],['go to the start of the line','home'],['go to the end of the document','ctrl+end'],['go down two lines','down*2'],['go back three words','ctrl+left*3'],
    ['go to the next word','ctrl+right'],['next paragraph','ctrl+down'],['select the last three words','ctrl+shift+left*3'],['select the next word','ctrl+shift+right'],['select to the end of the line','shift+end'],
    ['delete the last two words','ctrl+backspace*2'],['delete the last word','ctrl+backspace'],['delete to the end of the line','shift+end then delete']])assert.equal(keys(t),want,t);
});
test('neighbouring requests keep their meaning',()=>{
  assert.notEqual(keys('next song'),'ctrl+right');assert.notEqual(keys('go back'),'ctrl+left');assert.notEqual(keys('go down 40 lines'),'down*40');
  assert.deepEqual(interpretRequest('open the second result'),{type:'click',name:'link',pick:2});
});
