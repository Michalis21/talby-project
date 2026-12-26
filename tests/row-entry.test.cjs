'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const rows=require('../src/core/row-entry.cjs');
const form=()=>{const items=['First name','Email'].map((name,i)=>({name,kind:'Edit',bounds:{x:0,y:i*40,width:10,height:10}})).concat({name:'Add',kind:'Button'},{name:'Send',kind:'Button'});
  const values={},saved=[];let at;
  return {items,saved,values,hands:{read:async p=>({window:{handle:1},element:{kind:'Edit',value:values[Math.floor(p.y/40)]||''}}),click:async b=>{if(b.name==='Add'){saved.push([values[0],values[1]]);delete values[0];delete values[1];}else at=items.indexOf(b);},type:async v=>{values[at]=v;},wait:async()=>{}}};};
test('rows from a spreadsheet are typed, read back and saved, only after a yes (CAT-A663)',async()=>{
  const f=form(),text='First name\tE-mail\nAda\tada@x.example\nAlan\talan@x.example',plan=rows.plan(f.items,text);
  assert.equal(plan.save.name,'Add');
  const first=await rows.run({window:{handle:1},plan,...f.hands});assert.equal(first.ready,true);assert.equal(f.saved.length,0);assert.equal(f.values[0],'Ada');
  const all=await rows.run({window:{handle:1},plan,go:true,...f.hands});assert.deepEqual(f.saved,[['Ada','ada@x.example'],['Alan','alan@x.example']]);assert.match(all.message,/^Saved all 2 rows/);
  assert.equal(rows.parse('Enter all of these from what I copied'),'start');assert.equal(rows.parse('enter them all'),'go');assert.equal(rows.parse('enter the room'),null);
  assert.deepEqual(rows.table('a,b\n"x, y",2').rows,[['x, y','2']]);
});
