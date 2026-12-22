const test=require('node:test'),assert=require('node:assert/strict');
const {VoiceTrace}=require('../src/core/voice-trace.cjs');
const mk=()=>{let t=0;const v=new VoiceTrace({now:()=>t});return {v,at:(ms,stage)=>{t=ms;return v.mark(stage);}};};
test('records stage durations on one clock and keeps no text',()=>{
  const {v,at}=mk();
  at(0,'wake');at(180,'capture');at(500,'firstWords');at(540,'firstWords');at(1400,'endpoint');at(2100,'transcript');at(2300,'acted');at(2650,'spoken');
  const row=v.finish();
  assert.deepEqual(row.seg,{wakeToListening:180,firstWords:320,endpointToText:700,textToResult:200,resultToSpeech:350,endToEnd:900});
  assert.ok(Object.values(row.seg).every(Number.isFinite));
});
test('a missing stage drops only the segments that need it; unknown stages are ignored',()=>{
  const {v,at}=mk();assert.equal(at(0,'bogus'),false);
  at(0,'capture');at(900,'endpoint');at(1500,'transcript');
  assert.deepEqual(v.finish('failed').seg,{endpointToText:600});
  assert.equal(v.finish(),null);
});
test('summary gives p50/p95 per segment over the kept traces',()=>{
  const {v,at}=mk();
  for(let i=0;i<10;i++){at(i*10000,'capture');at(i*10000+100,'endpoint');at(i*10000+100+(i+1)*100,'transcript');v.finish();}
  const s=v.summary().find(x=>x.name==='endpointToText');
  assert.equal(s.count,10);assert.equal(s.p50Ms,600);assert.equal(s.p95Ms,1000);assert.equal(s.maxMs,1000);
});
test('the painted answer is counted once, on the request it belongs to, and never when the pill appears much later',()=>{
  const {v,at}=mk();
  at(0,'capture');at(500,'endpoint');at(700,'transcript');at(720,'acted');v.finish();at(790,'bogus');
  assert.deepEqual([v.shown()?.seg.resultToShown,v.shown()],[70,null]);assert.equal(v.summary().find(x=>x.name==='endToShown').p50Ms,290);
  at(1000,'capture');at(1100,'endpoint');at(1200,'acted');v.finish();at(9000,'bogus');assert.equal(v.shown(),null);
});
