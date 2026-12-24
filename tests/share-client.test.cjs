'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const client=require('../src/core/share-client.cjs'),shared=require('../src/core/shared-moves.cjs');
const entry={key:'turn on line wrapping|notes',expect:'Lines are wrapped',runs:1,moves:[{do:'click',name:'Wrap lines',kind:'Button'}]};
const reply=value=>async()=>({ok:true,json:async()=>value});
test('a learned task is sent once, locked, and a personal one not at all',async()=>{
  const bodies=[],fetcher=async(url,options)=>{bodies.push(options.body);return {ok:true,json:async()=>true};};
  const device=client.newDevice(),sent=await client.contribute({entry,device,fetcher});
  assert.equal(sent.length,1);assert.ok(!bodies[0].includes('Wrap'));
  assert.deepEqual(await client.contribute({entry,device,sent,fetcher}),sent);
  await client.contribute({entry:{...entry,key:'open my diary|notes'},device,fetcher});
  assert.equal(bodies.length,1);
});
test('only what opens and passes the checks is kept, and it is found by the request',async()=>{
  const recipe=shared.shareable(entry),pieces=[1,2,3].map(n=>shared.seal(recipe,'device-secret-number-'+n));
  const got=await client.sync({fetcher:reply([{seq:4,pieces},{seq:5,pieces:pieces.slice(0,2)}])});
  assert.equal(got.after,5);assert.deepEqual(got.recipes,[recipe]);
  assert.equal(client.recall(got.recipes,'Turn on line wrapping','notes').moves[0].name,'Wrap lines');
  assert.equal(client.recall(got.recipes,'turn on line wrapping','other'),null);
  await assert.rejects(client.sync({fetcher:async()=>({ok:false})}));
});
