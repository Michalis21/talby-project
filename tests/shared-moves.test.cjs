'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const shared=require('../src/core/shared-moves.cjs');
const entry=(over={})=>({key:'turn on line wrapping|notes',expect:'Lines are wrapped',runs:1,moves:[{do:'click',name:'View',kind:'MenuItem'},{do:'click',name:'Wrap lines',kind:'MenuItem'}],...over});
const folder={key:'make a folder called holiday photos|explorer',expect:'holiday photos',runs:2,slot:{before:'make a folder called',after:'',app:'explorer'},
  moves:[{do:'click',name:'New folder',kind:'Button'},{do:'type',text:'holiday photos'},{do:'key',combo:'enter'}]};
const device=n=>'device-secret-number-'+n;

test('a recipe is only commands, and only after it worked again by itself',()=>{
  assert.deepEqual(Object.keys(shared.shareable(entry())),['v','app','goal','expect','moves']);
  assert.equal(shared.shareable(entry({runs:0})),null);
  assert.equal(shared.shareable(entry({misses:1})),null);
});
test('anything that may be the person’s own is never shared',()=>{
  for(const over of [{key:'open my taxes|notes'},{key:'send it to maria|notes'},{key:'go to bank.example.com|notes'},{expect:'mike@example.com'},
    {moves:[{do:'click',name:'Quarterly report',kind:'ListItem'}]},{moves:[{do:'click',name:'Sign out Jordan',kind:'Button'}]},{moves:[{do:'open',name:'Notepad'}]}])
    assert.equal(shared.shareable(entry(over),{own:['Jordan']}),null,JSON.stringify(over));
});
test('the typed words stay on the PC: only the blank is shared',()=>{
  const recipe=shared.shareable({...folder,key:'make a new folder called holiday photos|explorer',slot:{before:'make a new folder called',after:'',app:'explorer'}});
  assert.equal(recipe.goal,'make a new folder called namehere','the whole name is the blank');
  assert.ok(!JSON.stringify(recipe).includes('holiday'));
  assert.equal(shared.shareable({...folder,key:'make a folder called holiday photos for anna|explorer',slot:{before:'make a folder called',after:'photos for anna',app:'explorer'}}),null,'a name only partly blanked is never shared');
  const titled=shared.shareable({key:'create a fresh folder holiday photos|explorer',expect:'holiday photos',runs:1,slot:{before:'create a fresh folder',after:'',app:'explorer'},moves:folder.moves});
  assert.equal(titled.goal,'create a fresh folder namehere');
  assert.ok(!JSON.stringify(titled).includes('holiday'));
});
test('nothing can be read until three different PCs sent the same recipe',()=>{
  const recipe=shared.shareable(entry()),sent=[1,2,3].map(n=>shared.seal(recipe,device(n)));
  assert.ok(!sent[0].data.includes('Wrap'));
  assert.equal(shared.open(sent.slice(0,2)),null);
  assert.equal(shared.open([sent[0],shared.seal(recipe,device(1)),sent[1]]),null,'one PC twice counts once');
  assert.deepEqual(shared.open(sent),recipe);
});
test('a forged piece does not block three honest ones, and a different recipe does not count',()=>{
  const recipe=shared.shareable(entry()),sent=[1,2,3].map(n=>shared.seal(recipe,device(n)));
  assert.deepEqual(shared.open([{...sent[0],x:'99',y:'1234'},...sent]),recipe);
  const other=shared.seal(shared.shareable(entry({expect:'Wrapped'})),device(9));
  assert.equal(shared.open([sent[0],sent[1],other]),null);
});
test('only a list signed by Talby is used, and it works with new words',()=>{
  const {publicKey,privateKey}=crypto.generateKeyPairSync('ed25519');
  const recipe=shared.shareable({key:'create a fresh folder holiday photos|explorer',expect:'holiday photos',runs:1,slot:{before:'create a fresh folder',after:'',app:'explorer'},moves:folder.moves});
  const text=JSON.stringify({v:1,recipes:[recipe,{...recipe,moves:[{do:'click',name:'Delete all',kind:'Button'}]}]});
  const sign=crypto.sign(null,Buffer.from(text),privateKey).toString('base64');
  const entries=shared.library(text,sign,publicKey);
  assert.equal(entries.length,1,'a risky recipe is dropped even when signed');
  const found=shared.recall(entries,'Create a fresh folder Work','explorer');
  assert.equal(found.moves[1].text,'Work');assert.equal(found.expect,'Work');
  assert.deepEqual(shared.library(text+' ',sign,publicKey),[]);
});
