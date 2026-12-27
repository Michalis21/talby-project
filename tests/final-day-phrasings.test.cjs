'use strict';
// Everyday phrasings that missed in the final sweep (27 Dec).
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const said=text=>interpretRequest(text,{messages:[]});

test('final sweep phrasings stay on this PC',()=>{
  assert.deepEqual(said('new note buy milk'),{type:'note',text:'buy milk'});
  assert.deepEqual(said('show me all of my open windows'),{type:'window',op:'list'});
  assert.deepEqual(said('shut the computer down in 30 minutes'),{type:'power',op:'shutdown',delay:1800});
  for(const text of ['full screen the video','make the video full screen'])assert.equal(said(text).combo,'f11',text);
  assert.equal(said('navigate to youtube').type,'website');
  assert.equal(said('navigate to Times Square').site,'directions');
  assert.equal(said('louder again').control,'volume-up');
  assert.equal(said('how much ram am i using').control,'memory');
});
