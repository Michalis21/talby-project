const test=require('node:test'),assert=require('node:assert/strict');
const {createNoticer}=require('../src/core/noticed.cjs');
test('the same thing after the same app on three days is offered once, in words that work (CAT-A646)',()=>{
  let t=Date.UTC(2026,11,1,12),kept=[];const note=createNoticer({now:()=>t});
  const say=words=>{const seen=note(kept,words);if(seen)kept=seen.kept;return seen?.offer||'';};
  const offers=[];
  for(let d=0;d<4;d++){t+=86400000;say('open Spotify');t+=20000;offers.push(say('Set the volume to 30'));t+=600000;}
  assert.deepEqual(offers.map(Boolean),[false,false,true,false]);
  assert.match(offers[2],/Say “When I open Spotify, set the volume to 30” and I’ll do it for you\./);
  // Too long after the app, or not an action: nothing is counted.
  const fresh=createNoticer({now:()=>t});fresh([],'open Spotify');t+=300000;assert.equal(fresh([],'mute'),null);
  fresh([],'open Spotify');assert.equal(fresh([],'what is photosynthesis'),null);
});
