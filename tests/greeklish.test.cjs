'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {fromGreeklish}=require('../src/core/greeklish.cjs');
const {interpretRequest:route}=require('../src/core/request-routing.cjs');

test('Greeklish command words become the Greek the parsers know; other words stay',()=>{
  assert.equal(fromGreeklish('anoixe to spotify'),'ανοιξε το spotify');
  assert.equal(fromGreeklish('vale xronometro 5 lepta'),'βαλε χρονομετρο 5 λεπτα');
  assert.equal(fromGreeklish('to be or not to be'),null);
  assert.equal(fromGreeklish('me and you'),null);
  assert.equal(fromGreeklish('άνοιξε το spotify'),null);
  assert.equal(fromGreeklish(42),null);
});

test('Greeklish requests run the same local actions as Greek',()=>{
  assert.deepEqual(route('anoixe to spotify'),{type:'app',target:'spotify'});
  assert.deepEqual(route('vale xronometro 5 lepta'),{type:'timer',seconds:300});
  assert.deepEqual(route('dynamose tin entasi'),{type:'system',control:'volume-up'});
  assert.match(route('ti ora einai').result,/^Η ώρα είναι /);
  assert.equal(route('ti kairo kanei').type,'weather');
  assert.deepEqual(route('epomeno tragoudi'),{type:'media',key:'next'});
  assert.deepEqual(route('kleidose ton ypologisti'),{type:'system',control:'lock'});
  assert.equal(route('to be or not to be').type,'ai');
  assert.equal(route('I spent 5 lepta').type,'ai');
});
