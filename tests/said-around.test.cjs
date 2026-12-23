'use strict';
// People talk around a request (CAT-A446): the words before and after must not change what it does.
const test=require('node:test'),assert=require('node:assert');
const {interpretRequest:r}=require('../src/core/request-routing.cjs');

const same=['open notepad','set a timer for five minutes','mute','scan my PC for viruses','switch to my headphones','show my rules','join it now','what windows are open','close the window','bring them back'];
const around=[s=>'Um, '+s,s=>'Okay, so '+s,s=>'Alright '+s,s=>'I want you to '+s,s=>s+' for me',s=>s+', please.',s=>s+' thanks',s=>'Uh, '+s+' for me please'];

test('fillers and politeness change nothing',()=>{
  const off=[];
  for(const phrase of same){const want=r(phrase);for(const wrap of around){const said=wrap(phrase);try{assert.deepStrictEqual(r(said),want);}catch{off.push(said+' → '+JSON.stringify(r(said)));}}}
  assert.deepStrictEqual(off,[]);
});

test('words that are part of what is wanted stay',()=>{
  assert.equal(r('type hello thanks').text,'hello thanks');
  assert.equal(r('search for now').query,'now');
  assert.equal(r('thanks').type,'calculation');
  assert.notEqual(r('click for me').type,'click');
  assert.equal(r('wake me up at 7 AM for me').type,'timer');
});

test('a repeated first word, a leading “let’s” and a trailing “now” change nothing',()=>{
  const same=(said,plain)=>assert.deepStrictEqual(r(said,{messages:[]}),r(plain,{messages:[]}),said);
  same('Open, open calculator','open calculator');same('open open calculator','open calculator');
  same('let’s scroll down','scroll down');same('Lets scroll down','scroll down');
  same('Find my saved design references now','Find my saved design references');
  assert.equal(r('let’s talk about Rome',{messages:[]}).text,'let’s talk about Rome');
});
