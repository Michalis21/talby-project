'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');

test('words said before “to my notes” become the note',()=>{
  for(const [said,text] of [['Add to my notes buy milk','buy milk'],['Put buy milk in my notes','buy milk'],['Save buy milk to my notes','buy milk'],
    ['Could you add the venue number to my notes, please','the venue number'],['Jot down call Dana in my notes','call Dana']])
    assert.deepEqual(interpretRequest(said),{type:'note',text},said);
});
test('“this”, the selection and the clipboard are never saved as literal words',()=>{
  for(const said of ['Save this to my notes','Save the selected text to my notes','Save my clipboard to notes'])
    assert.notEqual(interpretRequest(said).type,'note',said);
});
test('asking whether the PC is slow is answered on the PC',()=>{
  for(const said of ['Is my PC slow','Is my computer really slow today'])assert.deepEqual(interpretRequest(said),{type:'system',control:'health'},said);
});
