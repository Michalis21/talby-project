'use strict';
// CAT-A522 end to end against the real server: three machines send the same test recipe, a fourth reads it back.
// The recipe belongs to an app that doesn't exist, so it can never be offered to a person.
const assert=require('node:assert/strict');
const client=require('../src/core/share-client.cjs'),shared=require('../src/core/shared-moves.cjs');
const entry={key:'turn on line wrapping|talbyselftest',expect:'Lines are wrapped',runs:1,moves:[{do:'click',name:'Wrap lines',kind:'Button'}]};
const tag=shared.seal(shared.shareable(entry),'device-for-reading-the-tag').tag;
(async()=>{
  if(process.argv[2]==='send'){
    const sent=await client.contribute({entry,device:client.newDevice()});
    assert.deepEqual(sent,[tag],'the server did not accept the piece');console.log('sent one locked piece');return;
  }
  const got=await client.sync({});
  const found=client.recall(got.recipes,'turn on line wrapping','talbyselftest');
  assert.ok(found,`the recipe did not become readable (${got.recipes.length} readable, cursor ${got.after})`);
  assert.equal(found.moves[0].name,'Wrap lines');
  const again=await client.sync({after:got.after,recipes:got.recipes});
  assert.equal(again.after,got.after);
  console.log('read back after three places sent it, cursor',got.after);
})().catch(error=>{console.error(error.message);process.exit(1);});
