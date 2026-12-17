'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {Loudness,SOFT_VOLUME}=require('../src/core/whisper.cjs');
const say=(l,levels)=>{l.start();for(const v of levels)l.observe(v);return l.finish();};

test('no whisper until Talby knows the person’s usual voice',()=>{
  const l=new Loudness();
  for(let i=0;i<3;i++)assert.equal(say(l,[0.1,0.5,0.3]).whisper,false);
  assert.equal(say(l,[0.05,0.08]).whisper,false,'only 3 requests heard so far');
});

test('a request far quieter than usual is a whisper and gets a soft answer',()=>{
  const l=new Loudness();
  for(let i=0;i<5;i++)say(l,[0.2,0.6,0.4]);
  const r=say(l,[0.03,0.12,0.09]);
  assert.equal(r.whisper,true);assert.equal(r.peak,0.12);assert.equal(r.usual,0.6);
  assert.ok(SOFT_VOLUME>0&&SOFT_VOLUME<0.5);
});

test('a quiet microphone is the person’s normal, not a whisper',()=>{
  const l=new Loudness();
  for(let i=0;i<6;i++)say(l,[0.05,0.1]);
  assert.equal(say(l,[0.09]).whisper,false);
});

test('whispers don’t lower the baseline, and silence is ignored',()=>{
  const l=new Loudness();
  for(let i=0;i<5;i++)say(l,[0.6]);
  for(let i=0;i<10;i++)assert.equal(say(l,[0.1]).whisper,true,'still a whisper the 10th time');
  assert.deepEqual(say(l,[0,0]),{whisper:false,peak:0});
  assert.equal(l.history.length,5);
});

test('levels outside a request are not counted',()=>{
  const l=new Loudness();l.observe(0.9);
  assert.deepEqual(l.finish(),{whisper:false,peak:0});
  for(let i=0;i<5;i++)say(l,[0.5]);
  l.start();l.observe(0.1);l.observe(Number.NaN);l.observe(7);assert.equal(l.finish().peak,1);
});
