'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const read=t=>interpretRequest(t,{messages:[]});
test('everyday ways to ask for a video search YouTube instead of asking the AI',()=>{
  for(const [t,q] of [['Watch Mr Beast on YouTube','Mr Beast'],['I want to watch Mr Beast on YouTube.','Mr Beast'],['I’d like to see the latest Mr. Beast video on YouTube','the latest Mr. Beast video'],['Show me some cat videos on YouTube','cat videos'],['Show me how to tie a tie on YouTube','how to tie a tie'],['Find me a pasta recipe on YouTube','a pasta recipe']]){
    const r=read(t);assert.deepEqual([r.type,r.site,r.query],['search','youtube',q],t);
  }
  assert.equal(read('Show me YouTube').url,'https://www.youtube.com/');
});
test('keeping an eye on something, and lists of steps, are not a video search',()=>{
  for(const t of ['Watch for new videos on YouTube','Watch my screen','Watch this','Show me my notes','Watch the clipboard','Show me my history on YouTube'])assert.notEqual(read(t).site,'youtube',t);
});
