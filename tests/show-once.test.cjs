'use strict';
// CAT-A518: a task learned from watching the person do it.
const test=require('node:test'),assert=require('node:assert/strict');
const {parseShowOnce,movesFrom,proofFrom}=require('../src/core/show-once.cjs'),moves=require('../src/core/learned-moves.cjs');
const step=(name,at=0,more={})=>({name,kind:'Button',app:'notepad',at,...more});

test('the ways of asking, with and without a name',()=>{
  for(const t of ['Watch me, call it export pdf','watch me do this and call it export pdf.','Talby, learn this from me called export pdf','Watch and learn: export pdf'])assert.equal(parseShowOnce(t)?.name,'export pdf',t);
  assert.equal(parseShowOnce('Watch me').name,'');for(const t of ['watch for the download to finish','watch this video','show me how to save here'])assert.equal(parseShowOnce(t),null,t);
});
test('presses become steps; two quick ones are a double-click; the unkeepable is refused whole',()=>{
  const r=movesFrom([step('View',0),step('Report',1000),step('Report',1200),step('Menu',3000,{right:true})]);
  assert.deepEqual(r.moves.map(m=>[m.do,m.name]),[['click','View'],['double','Report'],['right','Menu']]);assert.equal(r.app,'notepad');
  for(const bad of [[],[step('')],[step('View'),step('Send')],[step('A'),step('B',9,{app:'chrome'})],Array.from({length:13},(_,i)=>step('B'+i,i*1000))])assert.ok(movesFrom(bad).error,JSON.stringify(bad).slice(0,60));
});
test('what was shown is kept under its name, replays by that name, and needs a visible change',()=>{
  assert.equal(proofFrom({window:{title:'A'},items:[{name:'View'}]},{window:{title:'A'},items:[{name:'View'},{name:'Word wrap is on'}]}),'Word wrap is on');
  assert.equal(proofFrom({window:{title:'A'},items:[{name:'View'}]},{window:{title:'A'},items:[{name:'View'}]}),null);
  const list=moves.teach([],{name:'tidy lines',app:'notepad',expect:'Lines are wrapped',moves:[{do:'click',name:'Wrap lines',kind:'Button'}]});
  assert.equal(moves.named(list,'run tidy lines').app,'notepad');assert.ok(moves.recall(list,'tidy lines','notepad'));
  assert.equal(moves.teach(list,{name:'Tidy lines',app:'word',expect:'ok',moves:[{do:'click',name:'View',kind:'Button'}]}).filter(e=>e.alias).length,1,'a name belongs to one task');
  assert.equal(moves.teach([],{name:'x',app:'notepad',expect:'ok',moves:[{do:'click',name:'View',kind:'Button'}]}),null);
});
