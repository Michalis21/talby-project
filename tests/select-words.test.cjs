'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {spanOf,selectWords}=require('../src/core/select-words.cjs'),{interpretRequest}=require('../src/core/request-routing.cjs'),{validateAction}=require('../src/core/action-registry.cjs');
const row=(text,y,x=0)=>({words:text.split(' ').map((t,i)=>({text:t,x:x+i*60,y,width:50,height:12}))});
const lines=[row('Heading',0),row('The umbrella is red. It stands',60),row('by the door. Nobody uses it.',76),row('Another total part',140)];

test('the everyday ways to say it, and what stays as it was',()=>{
  const ask=t=>interpretRequest(t),is=(t,want)=>{const got=ask(t);assert.deepEqual(got,validateAction(got));assert.deepEqual(got,{type:'click',...want},t);};
  is('Select this paragraph.',{name:'the pointer',at:'pointer',how:'select',unit:'paragraph'});
  is('select from budget to net total',{name:'budget',how:'select',until:'net total'});
  is('select everything from here to deadline',{name:'the pointer',at:'pointer',how:'select',until:'deadline'});
  is('select from budget to here',{name:'budget',at:'pointer',how:'select',until:'the pointer'});
  is('select the words net total',{name:'net total',how:'select'});
  assert.equal(ask('select this word').how,'double');
  assert.equal(ask('select all').type,'keys');
  assert.notEqual(ask('select Greece from the country dropdown').how,'select');
  assert.throws(()=>validateAction({type:'click',name:'x',unit:'line'}));
  assert.throws(()=>validateAction({type:'click',name:'the pointer',at:'pointer',how:'select'}));
});

test('selecting and what to do with it, in one sentence',()=>{
  const steps=t=>{const r=interpretRequest(t);return r.type==='plan'?r.steps.map(s=>s.combo||s.unit||s.name+'>'+s.until):r.type;};
  assert.deepEqual(steps('Select this paragraph and copy it'),['paragraph','ctrl+c']);
  assert.deepEqual(steps('select this sentence and make it bold'),['sentence','ctrl+b']);
  assert.deepEqual(steps('make this line italic'),['line','ctrl+i']);
  assert.deepEqual(steps('copy from budget to net total'),['budget>net total','ctrl+c']);
  assert.ok(!JSON.stringify(interpretRequest('copy from downloads to documents')).includes('select'));
});
test('both ends are found in reading order',()=>{
  const on=(intent,p={x:70,y:65})=>spanOf(lines,intent,p);
  const s=on({unit:'sentence',at:'pointer'});assert.equal(s.text,'The umbrella is red.');assert.equal(s.last.x,180);
  const p=on({unit:'paragraph',at:'pointer'});assert.deepEqual([p.first.y,p.last.y,p.last.x],[60,76,300]);
  const r=on({name:'red',until:'nobody'});assert.deepEqual([r.first.x,r.last.y],[180,76]);
  assert.equal(on({name:'nobody',until:'umbrella'}).order,true);
  assert.equal(on({name:'red',until:'giraffe'}).missing,'giraffe');
  assert.equal(on({name:'the pointer',at:'pointer',until:'door'}).first.x,60);
  assert.equal(on({unit:'line',at:'pointer'},{x:400,y:300}).missing,'pointer');
});

const deps=(selected,extra={})=>{const calls=[];return {calls,bridge:{foregroundWindow:async()=>({handle:'A1',pid:5,app:'notepad',title:'x',bounds:{x:100,y:100,width:800,height:400}}),selectBetween:async spot=>{calls.push(spot);return {selected};}},
  read:async()=>({width:400,height:200,lines}),point:{x:240,y:230},blocked:()=>false,talbyPid:9,label:()=>'Notepad',...extra};};
test('it presses the right spots and only calls it checked when the app agrees',async()=>{
  const d=deps('The umbrella is red.'),r=await selectWords({at:'pointer',name:'the pointer',how:'select',unit:'sentence'},d);
  assert.deepEqual(d.calls[0],{x:102,y:232,toX:558,toY:232,handle:'A1'});
  assert.equal(r.evidence.state,'verified');assert.match(r.message,/^Selected the sentence: “The umbrella is red\.”/);
  assert.equal((await selectWords({name:'red',until:'nobody'},deps('something else'))).evidence.state,'handoff');
  assert.equal((await selectWords({name:'red',until:'nobody'},deps(null))).evidence.state,'handoff');
  await assert.rejects(selectWords({name:'red'},deps('')),/didn’t select/);
});
test('private windows, a mouse elsewhere and missing words press nothing',async()=>{
  for(const [extra,intent,why] of [[{blocked:()=>true},{name:'red'},/private/],[{point:{x:5,y:5}},{at:'pointer',name:'the pointer',unit:'line'},/isn’t over/],[{},{name:'giraffe'},/don’t see “giraffe”/],[{talbyPid:5},{name:'red'},/Click into the text/]]){
    const d=deps('x',extra);await assert.rejects(selectWords(intent,d),e=>why.test(e.message)&&e.notStarted);assert.equal(d.calls.length,0);}
});
