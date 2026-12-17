'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest,previewRoute}=require('../src/core/request-routing.cjs');
// Deterministic random phrases built from command words, punctuation, quotes and emoji: the router must always
// answer with an intent object and never throw (a crash in routing would drop a person's command).
const WORDS=['open','close','play','set','a','timer','for','5','minutes','the','my','chrome','notepad','tomorrow','at','remind','me','to','email','text','delete','file','named','click','right','double','type','in','field','new','line','undo','that','focus','mode','what','is','using','cpu','schedule','lunch','with','on','friday','noon','snooze','quiet','copy','url','?','!',',','"','“','’','😀','é','ά'];
test('3,000 random phrases never crash the router',()=>{
  let seed=12345;const rnd=n=>{seed=(seed*1103515245+12345)&0x7fffffff;return seed%n;};
  for(let i=0;i<3000;i++){
    const text=Array.from({length:1+rnd(7)},()=>WORDS[rnd(WORDS.length)]).join(' ').trim()||'ok';
    const intent=interpretRequest(text);
    assert.ok(intent&&typeof intent.type==='string',JSON.stringify(text));
    assert.ok(previewRoute(text),JSON.stringify(text));
  }
});
test('odd inputs are refused politely or routed, never thrown',()=>{
  for(const text of ['x'.repeat(5000),'\u0000','🙂'.repeat(300),'!!!','“”','a\nb\nc'])
    assert.doesNotThrow(()=>interpretRequest(text),JSON.stringify(text).slice(0,30));
});
