'use strict';
const test=require('node:test'),assert=require('node:assert');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const read=s=>interpretRequest(s,{messages:[]});

test('everyday wordings found by the 24 Dec measure',()=>{
  for(const [said,type,key,value] of [
    ['shrink everything down','show-desktop'],
    ['i want bluetooth on','system','state','on'],
    ['give me a ten minute countdown','timer','seconds',600],
    ['what did i write down earlier','notes','op','list'],
    ['cross off buy milk','task','ref','buy milk'],
    ['cross buy milk off my list','task','ref','buy milk'],
    ["save what's on screen as an image",'screenshot'],
    ["show me today's downloads",'known-folder','folder','downloads'],
    ["i'm stepping away lock it",'system','control','lock'],
    ['shut it all down in an hour','power','delay',3600],
    ['is my disk getting full','system','control','disk'],
    ['read me this page','browser-read'],
    ['get rid of the chrome window','window','op','close'],
    ['bring back the tab i shut','keys','combo','ctrl+shift+t']
  ]){const got=read(said);assert.equal(got.type,type,said);if(key)assert.equal(got[key],value,said);}
});
test('look-alikes are left alone',()=>{
  assert.notEqual(read('get rid of the chrome app').type,'window');
  assert.notEqual(read('cross the road').type,'task');
});
