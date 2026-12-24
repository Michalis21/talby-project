'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const file=require('../src/core/task-file.cjs'),moves=require('../src/core/learned-moves.cjs');
const entry={key:'turn on line wrapping|notes',alias:'tidy lines',expect:'Lines are wrapped',moves:[{do:'click',name:'View',kind:'MenuItem'},{do:'click',name:'Wrap lines',kind:'MenuItem'}]};
test('a sent task arrives with its name and runs by it',()=>{
  const packed=file.pack(entry);assert.equal(packed.file,'tidy-lines.talbytask');
  const got=file.unpack(packed.text),list=moves.cleanMoves([got.entry]);
  assert.equal(moves.named(list,'do my tidy lines').app,'notes');
  assert.ok(moves.recall(list,'turn on line wrapping','notes'));
  assert.equal(file.steps(got.recipe.moves),'1. Click “View”\n2. Click “Wrap lines”');
});
test('nothing personal is sent, and a tampered or risky file is refused',()=>{
  assert.equal(file.pack({...entry,key:'email my boss|notes'}),null);
  const text=file.pack(entry).text;
  for(const bad of [text.replace('Wrap lines"','Delete all"'),text.replace('"talbytask": 1','"talbytask": 2'),'{}','x'.repeat(file.MAX_BYTES+1)])assert.equal(file.unpack(bad),null);
});
test('learned tasks chain only when every part is a task name',()=>{
  const list=[entry,{...entry,key:'start again|notes',alias:'clean slate'}];
  assert.deepEqual(moves.chain(list,'Do my tidy lines, then clean slate.').map(t=>t.alias),['tidy lines','clean slate']);
  assert.equal(moves.chain(list,'tidy lines then make coffee'),null);
  assert.equal(moves.chain(list,'tidy lines'),null);
});
test('fixing a step changes only that step, and never to something risky',()=>{
  const list=moves.mend([{...entry,misses:2}],entry.key,1,{do:'click',name:'Word wrap',kind:'MenuItem'});
  assert.deepEqual(list[0].moves.map(m=>m.name),['View','Word wrap']);assert.equal(list[0].misses,undefined);
  assert.equal(moves.mend([entry],entry.key,1,{do:'click',name:'Delete all',kind:'Button'}),null);
  assert.equal(moves.mend([entry],entry.key,5,{do:'click',name:'Word wrap',kind:'MenuItem'}),null);
});
test('when the model on the PC gives up, Talby opens one menu itself and asks again',async()=>{
  const {runCloudAction}=require('../src/core/cloud-actions.cjs');
  let at=['Search','Menu'];const did=[];
  const look=async()=>({window:{handle:1,app:'whatsapp',title:'Family'},items:at.map((name,i)=>({name,kind:'Button',ref:i+1}))});
  const replies=['{"steps":[],"finished":false,"expect":"","say":"No"}','{"steps":[],"finished":true,"expect":"","say":"No"}','{"steps":[{"do":"click","n":1}],"finished":true,"expect":"Muted","say":""}'];
  const out=await runCloudAction({goal:'Mute this chat',local:true,look,words:async()=>'',settle:1,ask:async()=>replies.shift(),
    click:async item=>{did.push(item.name);at=item.name==='Menu'?['Mute notifications']:['Muted'];},keys:async()=>{},open:async()=>true});
  assert.deepEqual(did,['Menu','Mute notifications']);assert.equal(out.state,'done');
});
test('a name box left empty is filled from the request',async()=>{
  const {runCloudAction}=require('../src/core/cloud-actions.cjs');
  let at=['More'],title='x';const did=[];
  const look=async()=>({window:{handle:1,app:'spotify',title},items:at.map((name,i)=>({name,kind:'Button',ref:i+1}))});
  const out=await runCloudAction({goal:'Rename this playlist to Summer',look,words:async()=>'',settle:1,
    ask:async()=>'{"steps":[{"do":"click","n":1}],"finished":true,"expect":"Summer","say":""}',
    click:async item=>{did.push(item.name);if(item.name==='More')at=['Name','Save'];if(item.name==='Save'){at=['More'];title='Summer';}},
    keys:async step=>{did.push(step.text||step.combo);},open:async()=>true});
  assert.deepEqual(did,['More','Name','ctrl+a','Summer','Save']);assert.equal(out.state,'done');
});
test('two tasks that keep following each other are offered as one, the third time only',()=>{
  let pairs=[],offers=[];
  for(let i=0;i<4;i++){const out=moves.followed(pairs,{alias:'tidy lines',at:1000},'send report',2000);pairs=out.pairs;offers.push(Boolean(out.offer));}
  assert.deepEqual(offers,[false,false,true,false]);
  assert.equal(moves.followed([],{alias:'a b',at:0},'c d',400000).pairs.length,0,'too long apart');
});
