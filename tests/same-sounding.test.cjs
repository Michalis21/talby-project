'use strict';
// Words that sound alike ("whether", "turn of", "scroll done") are read as the request they were (CAT-A451).
const test=require('node:test'),assert=require('node:assert/strict');
const {fixMisheard}=require('../src/core/misheard.cjs'),{interpretRequest}=require('../src/core/request-routing.cjs');

test('same-sounding words still do what was asked',()=>{
  for(const [heard,meant] of [['Turn of the volume','turn off the volume'],["What's the whether","What's the weather"],['Lock the pea sea','lock the PC'],['Claws the window','close the window'],
    ['Scroll done','scroll down'],['Zoom inn','zoom in'],['Volume dawn','volume down'],['Turn the brightness too sixty','Turn the brightness to sixty'],['Show my down loads','Show my downloads']]){
    const got=fixMisheard(heard+'.',{installed:[]});assert.equal(got.toLowerCase(),meant.toLowerCase()+'.',heard);
    assert.ok(!['ai','blocked','clarify'].includes(interpretRequest(got,{messages:[]}).type),got);
  }
});

test('ordinary sentences with those words are left alone, and nothing is sent or deleted',()=>{
  for(const said of ['Do you know whether it will rain','Tell me the turn of the century','I saw a go bag at the shop','Rite an email to Sam.','Empty the recycle been.','He is safe this week'])
    assert.equal(fixMisheard(said,{installed:[]}),said);
});
