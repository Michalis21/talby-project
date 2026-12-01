'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {controlSpotify}=require('../src/core/spotify-media.cjs');

test('Spotify uses observed session outcomes and distinguishes a request acknowledgment',{skip:process.platform!=='win32'},async()=>{
  for(const [request,receipt,expected,committed] of [
    ['pause','paused',/Paused Spotify/,true],
    ['pause','already-paused',/already paused/,false],
    ['next','track-changed',/different track/,true],
    ['previous','track-restarted',/restarted the current track/,true]
  ]){
    const result=await controlSpotify(request,undefined,'',async()=>({stdout:receipt}));
    assert.equal(result.evidence.state,'verified');
    assert.equal(result.committed,committed);
    assert.match(result.message,expected);
  }
  const accepted=await controlSpotify('pause',undefined,'',async()=>({stdout:'accepted'}));
  assert.equal(accepted.evidence.state,'handoff');
  assert.match(accepted.message,/was not verified/);
  await assert.rejects(controlSpotify('pause',undefined,'',async()=>({stdout:'unavailable'})),{notStarted:true});
});

test('Spotify aborts before native dispatch and protects an unconfirmed named request',{skip:process.platform!=='win32'},async()=>{
  const abort=new AbortController();
  abort.abort();
  await assert.rejects(controlSpotify('play',abort.signal,'Track',async()=>assert.fail('Cannot dispatch after cancel.')),{name:'AbortError'});
  const result=await controlSpotify('play',undefined,'Track',async()=>({stdout:'no-match'}));
  assert.equal(result,null);
  await assert.rejects(controlSpotify('play',undefined,'Track',async()=>({stdout:'unverified'})),{mayHaveRun:true});
});

test('playback observation cannot invoke a transport command',{skip:process.platform!=='win32'},async()=>{
  const capture=async(_binary,args)=>{
    const script=Buffer.from(args.at(-1),'base64').toString('utf16le');
    const start=script.indexOf("if('observe' -eq 'observe')");
    const end=script.indexOf("if('observe' -eq 'random')",start);
    assert.ok(start>0&&end>start);
    const observe=script.slice(start,end);
    assert.match(observe,/Track-Matches/);
    assert.match(observe,/PlaybackStatus -eq 'Playing'/);
    assert.doesNotMatch(observe,/TryPlayAsync|TryPauseAsync|TrySkip/);
    assert.match(observe,/'unverified'; exit 0/);
    return {stdout:'unverified'};
  };
  await assert.rejects(controlSpotify('observe',undefined,'Song by Artist',capture),{mayHaveRun:true});
});

test('a Spotify search without playback only sends the search URI',async()=>{
  const {findSpotify}=require('../src/core/spotify-media.cjs');
  const sent=[];
  const result=await findSpotify('Song by Artist',false,undefined,async uri=>sent.push(uri));
  assert.deepEqual(sent,['spotify:search:Song%20by%20Artist']);
  assert.equal(result.evidence.state,'handoff');
});
