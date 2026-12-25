'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest:read}=require('../src/core/request-routing.cjs');
const same=(said,plain)=>assert.deepEqual(read(said,{messages:[]}),read(plain,{messages:[]}),said);

test('wordings that used to do something else now do what was asked',()=>{
  same('kill the audio','mute');same('no sound please','mute');same('move on to another tune','next song');
  same("capture what i'm seeing",'take a screenshot');same('bring up the notepad thing','open notepad');
  same('highlight the entire thing','select all');same('duplicate the selection to memory','copy');
  same('show me my downloaded files','open downloads');same('switch to the night look','turn on dark mode');
});

test('asking for advice never closes a window',()=>{
  assert.equal(read('close the deal with the client, what should i say',{messages:[]}).type,'ai');
});
