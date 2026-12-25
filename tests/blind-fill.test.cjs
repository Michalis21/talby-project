'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fill=require('../src/core/blind-fill.cjs');
const COPIED='Maria Papadopoulos\nAcme Trading Ltd\nmaria@acme.example\n+30 210 123 4567\nVAT: EL123456789\nCard number: 4111 1111 1111 1111';
const form=(names,start={})=>{const values={...start},items=names.map((name,i)=>({ref:String(i),name,kind:'Edit',bounds:{x:0,y:i*40,width:100,height:20}}));let at=null,sent=[];
  return {values,sent:()=>sent,deps:{window:{handle:7},items,read:async p=>{const n=names[Math.floor(p.y/40)];return {window:{handle:7},element:{kind:'Edit',value:values[n]||''}};},
    click:async box=>{at=box.name;},type:async v=>{values[at]=v;},ask:async m=>{sent=m;return {pairs:[{box:0,detail:0}]};}}};};
test('the sentence is recognised, and ordinary ones are not (CAT-A591)',()=>{
  for(const t of ['Fill this form from what I copied','fill it in with my clipboard, please','Paste my details into this form.'])assert.equal(fill.parse(t),true,t);
  for(const t of ['fill this form','fill the glass','paste this'])assert.equal(fill.parse(t),false,t);
});
test('boxes are filled on this PC, read back, and the AI sees names only (CAT-A591)',async()=>{
  const f=form(['First name','Surname','E-mail address','Mobile','Business name','Tax reference','Password','City'],{City:'Athens'});
  const done=await fill.run({...f.deps,text:COPIED});
  assert.equal(f.values['First name'],'Maria');assert.equal(f.values.Surname,'Papadopoulos');assert.equal(f.values['E-mail address'],'maria@acme.example');
  assert.equal(f.values.Mobile,'+30 210 123 4567');assert.equal(f.values['Business name'],'Acme Trading Ltd');assert.equal(f.values['Tax reference'],'EL123456789');
  assert.equal(f.values.Password,undefined);assert.equal(f.values.City,'Athens');
  const asked=JSON.stringify(f.sent());for(const secret of ['Maria','acme.example','EL123456789','4111'])assert.ok(!asked.includes(secret),secret);
  assert.match(done.message,/Filled 6 boxes/);assert.match(done.message,/names of the boxes only/);
});
test('with nothing useful copied it says what to copy (CAT-A591)',async()=>{
  assert.match((await fill.run({...form(['Name']).deps,text:'hello there'})).message,/Copy something like/);
});

test('main reads the clipboard only through the async wrapper (CAT-A591)',()=>{
  const main=require('node:fs').readFileSync(require('node:path').join(__dirname,'../src/main.cjs'),'utf8');
  assert.doesNotMatch(main,/\bclipboard\.(?:readText|writeText)\(/);
});
