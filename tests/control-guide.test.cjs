'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {previewRoute}=require('../src/core/request-routing.cjs');
const {validateNumbersStep}=require('../src/core/key-press.cjs');
const {stepFor,overlayHTML,aligned,matches}=require('../src/core/control-guide.cjs');
const route=text=>previewRoute(text,{messages:[],now:200000});
test('voice guide steps stay local, reversible and explicitly advanced',()=>{
  const start=route('Guide me from Settings to Privacy to Camera');
  assert.equal(start.route,'local');
  const a=stepFor(start),b=stepFor(route('Next guide step'),a),c=stepFor(route('Continue guide'),b);
  assert.equal(b.steps[b.index],'privacy');
  assert.deepEqual(stepFor(route('Previous guide step'),c),b);
  assert.equal(stepFor(route('Next guide step'),c),null);
  assert.equal(route('Stop guide').op,'hide');
  assert.equal(route('Show me how to print').query,'file to print');
  assert.equal(route('Highlight the save button here').query,'save');
  const chained=require('../src/core/request-routing.cjs').interpretRequest('Guide me from file to print then open calculator');
  assert.equal(chained.type,'blocked');
  assert.equal(route('Circle the Share button').query,'share');
  assert.throws(()=>validateNumbersStep({type:'numbers',op:'guide',query:'a to b',number:1}));
  assert.throws(()=>stepFor({op:'guide',query:'a to b to c to d to e to f'}));
  assert.throws(()=>stepFor({op:'advance'}));
});
test('guides distinguish duplicate controls and stale windows',()=>{
  const w={pid:7,started:'10',handle:'A',className:'Win',bounds:{x:10,y:2,width:500,height:300}};
  assert.ok(aligned(w,w));
  assert.ok(!aligned(w,{...w,started:'11'}));
  assert.ok(!aligned(w,{...w,bounds:{...w.bounds,x:20}}));
  const controls=[{name:'Print preview'},{name:'&Print…'}];
  assert.deepEqual(matches(controls,'print'),[controls[1]]);
  assert.equal(matches([...controls,{name:'Print'}],'print').length,2);
});
test('safe labels, edge-aware arrows and no injected markup on a second monitor',()=>{
  const area={x:-1280,y:-35,width:1280,height:800},item={name:'<img src=x> & Save'};
  const html=overlayHTML(area,[item],[{x:-90,y:710,width:100,height:65}],{highlight:true,guide:{index:0,steps:['a','b']}});
  assert.match(html,/Step 1 of 2/);assert.match(html,/&lt;img/);assert.doesNotMatch(html,/<img/);
  assert.match(html,/rotate\([0-9.]+\)/);assert.match(html,/prefers-reduced-motion/);
  assert.throws(()=>overlayHTML(area,[item],[{x:500,y:0,width:5,height:5}]));
});

test('window tour shows only unambiguous navigation landmarks in the current window',()=>{
  const {tour,landmark}=require('../src/core/control-guide.cjs');
  assert.equal(route('Show me around this window').op,'tour');
  const controls=['&File','Search','Search','Delete','Help','Private document'].map(name=>({kind:'Button',name}));
  const first=tour(controls);
  assert.deepEqual(first.steps,['File','Help']);
  const next=stepFor(route('Next guide step'),first);
  assert.equal(next.hints[1],'Find help for this app.');
  assert.equal(landmark(controls.slice(0,1),next.steps[1]),null);
  assert.equal(tour([{kind:'Document',name:'File'}]),null);
});
