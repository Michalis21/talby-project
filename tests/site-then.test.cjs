'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {parseSiteThen}=require('../src/core/site-then.cjs');
const top=(query,site='youtube')=>({type:'search',query,...(site?{site}:{}),lucky:true});

test('a site first and the wish second is one request for the best match there',()=>{
  for(const [said,want] of [
    ["Search YouTube and open MrBeast's show",top("MrBeast's show")],
    ["Search YouTube and open Mr. Beast's show.",top("Mr. Beast's show")],
    ['Search YouTube, and open MrBeast',top('MrBeast')],
    ["Go to YouTube and open MrBeast's channel",top("MrBeast's channel")],
    ['Open YouTube and play the latest MrBeast video',top('latest MrBeast video')],
    ['Open YouTube, search MrBeast and play the first video',top('MrBeast')],
    ['Go on YouTube and play some jazz',top('jazz')],
    ['Search YouTube and open The Office',top('The Office')],
    ['Search Wikipedia and open black holes',top('black holes','wikipedia')],
    ['Search Google and open the BBC website',top('the BBC website','')]
  ])assert.deepEqual(interpretRequest(said),want,said);
});
test('looking something up shows the results page',()=>{
  assert.deepEqual(interpretRequest('Open YouTube then search for MrBeast'),{type:'search',query:'MrBeast',site:'youtube'});
  assert.deepEqual(interpretRequest('Search Amazon and find me a kettle'),{type:'search',query:'a kettle',site:'amazon'});
  assert.deepEqual(interpretRequest('Search YouTube for how to open a jar'),{type:'search',query:'how to open a jar',site:'youtube'});
});
test('the site alone opens the site',()=>{
  assert.equal(interpretRequest('Search YouTube').url,'https://www.youtube.com/');
  assert.equal(interpretRequest('Browse on Wikipedia').type,'website');
  assert.notEqual(interpretRequest('Search Bing').type,'website');
});
test('two real things stay two steps, and unclear words are never searched for',()=>{
  for(const said of ['Search YouTube and open Notepad','Open YouTube and open Notepad']){
    const plan=interpretRequest(said);assert.equal(plan.type,'plan',said);
    assert.deepEqual(plan.steps.map(s=>s.type),['website','app'],said);
  }
  assert.deepEqual(interpretRequest('Open YouTube and open Photoshop').steps.map(s=>s.type),['website','start-app']);
  assert.deepEqual(interpretRequest('Open YouTube and pause the music').steps.map(s=>s.type),['website','media']);
  for(const said of ['Search YouTube and play it','Open YouTube and open my subscriptions','Go to YouTube and open settings','Go to Amazon and buy a kettle','Open YouTube and play lofi and set a timer for five minutes','Open Spotify and play Taylor Swift'])
    assert.equal(parseSiteThen(said,name=>name==='settings'),null,said);
});
