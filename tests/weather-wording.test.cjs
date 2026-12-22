'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const place=t=>{const r=interpretRequest(t,{messages:[]});assert.equal(r.type,'weather',t);return r.place;};
test('the words around a weather question are never taken for a place',()=>{
  for(const t of ['check the weather','check weather','show me the weather','tell me the weather','give me the forecast','pull up the weather','read me the weather',"check tomorrow's weather",'weather right now','get the local weather'])assert.equal(place(t),undefined,t);
  assert.equal(place('show me paris weather'),'Paris');assert.equal(place('check the weather in Athens'),'Athens');
  assert.equal(place('the hague weather'),'The Hague');assert.equal(place('reading weather'),'Reading');assert.equal(place('weather new york tomorrow'),'New York');
});
