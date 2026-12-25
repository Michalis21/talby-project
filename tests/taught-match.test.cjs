const test=require('node:test');
const assert=require('node:assert');
const {judge}=require('../src/core/taught-match.cjs');
const moves=require('../src/core/learned-moves.cjs');
// The first question is answered by its schema, so the order the two are asked in does not matter.
const answers=(pick,check)=>{const asked=[];const ask=async(messages,schema)=>{asked.push(schema.required[0]);return JSON.stringify(schema.required[0]==='same'?check||{same:false}:pick);};return {ask,asked};};
const cands=[{say:'open the quarterly report'},{say:'make a folder called <value>',typed:true}];

test('a task is taken only when both answers agree',async()=>{
  assert.deepStrictEqual(await judge(answers({n:1,value:''},{same:true}).ask,'pull up last quarter’s numbers',cands),{index:0,value:''});
  assert.strictEqual(await judge(answers({n:1,value:''},{same:false}).ask,'archive the quarterly report',cands),null);
  assert.strictEqual(await judge(answers({n:0,value:''}).ask,'order a pizza',cands),null);
  assert.strictEqual(await judge(answers({n:9,value:''}).ask,'order a pizza',cands),null);
  assert.strictEqual(await judge(async()=>'no idea','order a pizza',cands),null);
});
test('new words must be the person’s own, and numbers and opposites must agree',async()=>{
  assert.deepStrictEqual(await judge(answers({n:2,value:'Work'},{same:true}).ask,'I need somewhere to put things, a directory for Work',cands),{index:1,value:'Work'});
  assert.strictEqual(await judge(answers({n:2,value:'Holiday'},{same:true}).ask,'I need a directory for Work',cands),null);
  assert.strictEqual(await judge(answers({n:1,value:''},{same:true}).ask,'do not open the quarterly report',cands),null);
  assert.strictEqual(await judge(answers({n:1,value:''},{same:true}).ask,'focus off please',[{say:'turn on focus view'}]),null);
  assert.strictEqual(await judge(answers({n:1,value:''},{same:true}).ask,'zoom to 200',[{say:'zoom to 150'}]),null);
});
const entry=(goal,list,extra={})=>({key:moves.keyOf(goal,'explorer'),expect:'Holiday',moves:list,at:1,...extra});
const folder=entry('make a folder called Holiday',[{do:'click',name:'New folder',kind:'Button'},{do:'type',text:'Holiday'}],{slot:{before:'',after:'',app:'explorer'}});
test('a wording that worked runs from then on with no AI, with new words too',()=>{
  const open=entry('open the quarterly report',[{do:'double',name:'Quarterly report',kind:'ListItem'}]);
  let list=moves.phrase([open,folder],open.key,'pull up last quarter numbers');
  assert.ok(moves.recall(list,'Pull up last quarter numbers, please','explorer'));
  assert.strictEqual(moves.recall(list,'delete last quarter numbers','explorer'),null);
  list=moves.phrase(list,folder.key,'I need a directory for Work','Work');
  assert.strictEqual(moves.recall(list,'i need a directory for Invoices','explorer').moves[1].text,'Invoices');
  assert.strictEqual(moves.cleanMoves(JSON.parse(JSON.stringify(list))).length,2);
});
test('taught tasks are offered for this app, or one the request names',()=>{
  assert.deepStrictEqual(moves.choices([folder],'explorer','anything').map(c=>[c.say,c.typed]),[['make a folder called <value>',true]]);
  assert.deepStrictEqual(moves.choices([folder],'word','anything'),[]);
  assert.strictEqual(moves.choices([folder],'word','do it in explorer').length,1);
});
test('a task other PCs taught is offered too, with the new word blank',()=>{
  const {shareable}=require('../src/core/shared-moves.cjs'),{choices}=require('../src/core/share-client.cjs');
  const recipe=shareable({...folder,runs:1});
  const [found]=choices([recipe],'Explorer');
  assert.strictEqual(found.say,'make a folder called <value>');
  assert.strictEqual(moves.filled(found.entry,'Work').moves[1].text,'Work');
});

test('a likely task is checked while it is being picked, so a hit is one round trip',async()=>{
  let open=0,most=0;const ask=async(messages,schema)=>{open++;most=Math.max(most,open);await new Promise(r=>setTimeout(r,5));open--;return schema.required[0]==='same'?{same:true}:{n:1,value:''};};
  let calls=0;assert.deepStrictEqual(await judge((...a)=>{calls++;return ask(...a);},'bring me the quarterly report',cands),{index:0,value:''});
  assert.strictEqual(most,2);assert.strictEqual(calls,2);
});

test('a plain question never waits for matching, a request still does',()=>{
  const {asks}=require('../src/core/taught-match.cjs');
  for(const q of ['What is a focus view?','hey Talby how do I save a pdf','why is it slow'])assert.ok(asks(q),q);
  for(const r of ['I need a pdf copy of the sales sheet','can you bring the report on screen','keep this chat quiet'])assert.ok(!asks(r),r);
});

test('the lead-in a model copies with the new words is cut off',async()=>{
  const mail=[{say:'search my mail for <value>',typed:true}];
  for(const [request,given,want] of [['find the emails about the boiler','the emails about the boiler','the boiler'],['dig out mail mentioning Lisbon','dig out mail mentioning Lisbon','Lisbon'],['search mail for Tax for 2026','Tax for 2026','Tax for 2026']])
    assert.strictEqual((await judge(answers({n:1,value:given},{same:true}).ask,request,mail)).value,want);
});
