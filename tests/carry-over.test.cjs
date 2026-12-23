'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');

const now=new Date(2026,11,23,12,0,0).getTime();
test.mock.timers.enable({apis:['Date'],now});
const after=(said,next)=>interpretRequest(next,{now,messages:[...[].concat(said).flatMap(text=>[{role:'user',text,time:now-5000},{role:'assistant',text:'Done.',time:now-4000}])]});

test('only the new thing needs saying',()=>{
  assert.deepEqual(after('Open Chrome','And Excel too'),{type:'app',target:'excel'});
  assert.deepEqual(after('Open Chrome','Do the same for Edge'),{type:'app',target:'edge'});
  assert.deepEqual(after('Close Chrome','Same for Spotify'),{type:'window',op:'close',app:'spotify'});
  assert.equal(after('Set a timer for 10 minutes','Another one for 5').seconds,300);
  assert.equal(after('Search YouTube for cats','And on Google').site,'google');
  assert.deepEqual(after(['Open Chrome','And Excel too'],'And Word'),{type:'app',target:'word'});
});

test('weather and time carry the place or the day',()=>{
  assert.equal(after('What is the weather in Athens','And in London?').place,'London');
  assert.deepEqual([after('What is the weather in Athens','And tomorrow?').place,after('What is the weather in Athens','And tomorrow?').day],['Athens','tomorrow']);
  assert.equal(after('What is the weather in Athens tomorrow','What about London?').day,'tomorrow');
  assert.match(after('What time is it in Tokyo','And Sydney?').result,/in Sydney/);
});

test('ordinary talk is left alone',()=>{
  for(const [said,next] of [['Open Chrome','And thanks'],['Open my notes','And also milk'],['Open Chrome','And how are you'],['Close Chrome','And the lights'],['What is the weather in Athens','And what is love'],['Tell me a story','And in London?']])
    assert.equal(after(said,next).type,'ai',`${said} / ${next}`);
});

test('the thing alone with “too”, and “the calculator”',()=>{
  assert.deepEqual(after('Open Spotify','Word too'),{type:'app',target:'word'});
  assert.deepEqual(after('Close Notepad','Chrome as well'),{type:'window',op:'close',app:'chrome'});
  assert.equal(after('Close Notepad','And the calculator').op,'close');
  assert.equal(after(['Close Notepad','And the calculator'],'And Chrome').app,'chrome');
  for(const next of ['That is too','Me too','Not that too','It was good too'])assert.equal(after('Open Chrome',next).type,'ai',next);
});
