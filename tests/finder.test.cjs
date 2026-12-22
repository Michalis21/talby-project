'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {rank,marks}=require('../src/ui/finder.js'),{peek}=require('../src/core/peek.cjs'),{interpretRequest}=require('../src/core/request-routing.cjs');
const app=fs.readFileSync(path.join(__dirname,'../src/ui/app.js'),'utf8');
const places=[...app.matchAll(/\{label:'([^']+)',words:'([^']+)',icon:'\w+',(?:say:'([^']+)',)?run:/g)].map(([,label,words,say])=>({label,words,say}));
const block=app.slice(app.indexOf('const SETTINGS=['),app.indexOf('].map(([label,words,page,id])'));
const settings=[...block.matchAll(/\['([^']+)','([^']+)','(display|settings)','([\w-]+)'\]/g)].map(([,label,words,page,id])=>({label,words,page,id}));
test('every voice line Search shows is one Talby acts on without AI',()=>{
  assert.ok(places.length>=15);
  const said=places.filter(place=>place.say);assert.ok(said.length>=6);
  for(const place of said)assert.notEqual(interpretRequest(place.say).type,'ai',place.say);
});
test('settings are found by what bothers you',()=>{
  assert.ok(settings.length>=12);
  for(const [text,label] of [['the text is too small','Text size'],['make the letters bigger','Text size'],['it doesn’t hear me','Microphone'],['its too bright','Appearance'],['dark mode','Appearance'],['wakes by accident','Wake sensitivity'],['stop the animations','Motion'],['it talks too fast','Spoken answers'],['hands free','Hey Talby wake word']]){
    assert.equal(rank(text,settings)[0]?.label,label,text);
  }
  assert.ok(rank('volume',settings)[0].label==='Spoken answers');
});
test('every setting Search opens is a real control',()=>{
  const speech=app,display=fs.readFileSync(path.join(__dirname,'../src/ui/presentation.js'),'utf8');
  for(const row of settings)assert.ok(row.page==='display'?display.includes(`['${row.id}'`):speech.includes(`id="${row.id}"`),row.label);
});
test('ranking: names first, one slip forgiven, every meaningful word must match',()=>{
  assert.equal(rank('timr',places)[0].label,'Timers');
  assert.equal(rank('settings',places)[0].label,'Settings');
  assert.equal(rank('tiemrs',places)[0].label,'Timers','two swapped letters are one slip');
  assert.deepEqual(rank('zzqx timers',places),[]);
  assert.deepEqual(rank('   ',places),[]);assert.deepEqual(rank('a+b(',places),[]);
  assert.equal(rank('café',[{label:'Cafe plans'}]).length,1);
  assert.deepEqual(marks('Text size','the text'),[['Text',true],[' ',false],['size',false]]);
  const many=Array.from({length:5000},(_,index)=>({label:'Conversation about topic '+index,words:''})),from=performance.now();
  rank('topic 4999',many);const first=performance.now()-from;assert.ok(first<250,`5000 conversations took ${first} ms`);
});
test('answers while typing are exact, read-only and never drawn by chance',()=>{
  assert.equal(peek('12*7').result,'84');assert.match(peek('15% of 80').result,/12/);assert.match(peek('20 km in miles').result,/12\.4/);
  for(const text of ['flip a coin','give me a password','thanks','roll a dice','pick one: a, b','1/0','voice','set a timer for 10 minutes','x'.repeat(121),'',null,undefined,{}])assert.equal(peek(text),null,String(text));
});
