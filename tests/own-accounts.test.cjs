const test=require('node:test'),assert=require('node:assert/strict');
const {createAccounts}=require('../src/core/own-accounts.cjs'),{cloudGoal}=require('../src/core/cloud-actions.cjs'),{interpretRequest}=require('../src/core/request-routing.cjs');
const memory=()=>{let v=null;return {read:async()=>v,write:async t=>{v=t||null;},peek:()=>v};};
const groq='gsk_'+'a'.repeat(48);
test('cancelling during Groq cooldown stops immediately without disconnecting',async()=>{
  const accounts=createAccounts({store:memory(),now:()=>1000,
    fetcher:async url=>url.endsWith('/models')?{ok:true}:{status:429,headers:{get:()=>'15'}}});
  await accounts.connect('groq',groq);
  await assert.rejects(accounts.act([]),{code:'unavailable'});
  const controller=new AbortController();
  const pending=accounts.act([],controller.signal);
  controller.abort();
  await assert.rejects(pending,{name:'AbortError'});
  assert.equal(accounts.usable(),true);
});
test('a key is checked before it is kept, and accounts take turns around a full one',async()=>{
  const store=memory(),asked=[];
  const fetcher=async(url,o)=>{if(url.endsWith('/models'))return {ok:!o.headers.Authorization.endsWith('zzzz')};const model=JSON.parse(o.body).model;asked.push(model);
    return model==='openai/gpt-oss-120b'?{ok:false,status:429,headers:{get:()=>'30'}}:{ok:true,status:200,json:async()=>({choices:[{message:{content:'<think>x</think>{"steps":[]}'}}]})};};
  const accounts=createAccounts({store,fetcher});
  await assert.rejects(accounts.connect('groq','password123'),{code:'shape'});
  await assert.rejects(accounts.connect('groq','gsk_'+'z'.repeat(48)),{code:'denied'});assert.equal(store.peek(),null);
  await accounts.connect('groq',groq); await assert.rejects(accounts.connect('mistral','b'.repeat(32)),{code:'shape'});
  assert.equal(await accounts.act([{role:'user',content:'hi'}]),'{"steps":[]}');assert.deepEqual(asked,['openai/gpt-oss-120b','qwen/qwen3.8-27b']);
  const again=createAccounts({store,fetcher});await again.load();assert.equal(again.usable(),true);
  await again.remove('groq');assert.equal(store.peek(),null);assert.equal(again.usable(),false);
});
test('with a capable model, orders in any wording are worked out instead of refused or chatted about',()=>{
  const goal=(t,smart)=>cloudGoal(t,interpretRequest(t,{messages:[]}),{smart});
  for(const t of ['ok now buy me this jacket','find me an affordable north face jacket','I want to see my order history','put some relaxing music on spotify for me','give me a fresh tab','keep my work before the battery dies','oh no, take back what i just did'])assert.ok(goal(t,true),t);
  for(const t of ['what is the capital of France?','why is the sky blue','write a poem about turtles','give me some dinner ideas','make me laugh','delete all my files'])assert.equal(goal(t,true),null,t);
});
test('a picture goes only to a model that can see, and thinking is kept short',async()=>{
  const sent=[],fetcher=async(url,o)=>{if(url.endsWith('/models'))return {ok:true};sent.push(JSON.parse(o.body));return {ok:true,status:200,json:async()=>({choices:[{message:{content:'{}'}}]})};};
  const accounts=createAccounts({store:memory(),fetcher});
  assert.equal(accounts.sees(),false);
  await accounts.connect('groq',groq);assert.equal(accounts.sees(),true);
  await accounts.act([{role:'user',content:'x'}],undefined,{picture:true});await accounts.act([{role:'user',content:'x'}],undefined,{picture:true});
  assert.deepEqual(sent.map(b=>[b.model,b.reasoning_effort]),[['qwen/qwen3.8-27b','none'],['qwen/qwen3.8-27b','none']]);
});

test('a slow reply is raced against the next model, and the loser is not punished',async()=>{
  const asked=[];
  const fetcher=async(url,o)=>{
    if(url.endsWith('/models'))return {ok:true,status:200,json:async()=>({})};
    const model=JSON.parse(o.body).model;asked.push(model);
    if(asked.length===1)await new Promise((_,no)=>o.signal.addEventListener('abort',()=>no(new Error('aborted'))));
    return {ok:true,status:200,json:async()=>({choices:[{message:{content:'{"ok":1}'}}]})};
  };
  let kept='';const accounts=createAccounts({store:{read:async()=>kept,write:async v=>{kept=v;}},fetcher,hedgeMs:20});
  await accounts.connect('groq','gsk_'+'a'.repeat(52));
  assert.equal(await accounts.act([{role:'user',content:'x'}]),'{"ok":1}');
  assert.equal(asked.length,2);assert.notEqual(asked[0],asked[1]);
  for(let i=0;i<3;i++)await accounts.act([{role:'user',content:'x'}]);
  assert.ok(asked.includes(asked[0],2));
});
test('action usage records provider retries and tokens without request or response content',async()=>{
  const rows=[],{beginUsage}=require('../src/core/ai-usage.cjs');
  let calls=0;
  const accounts=createAccounts({store:memory(),serial:true,usage:()=>beginUsage({record:e=>rows.push(e)},{}),
    fetcher:async url=>url.endsWith('/models')?{ok:true}:++calls===1?{status:429}:
      {ok:true,json:async()=>({choices:[{message:{content:'private-output'}}],usage:{prompt_tokens:12,completion_tokens:3}})}});
  await accounts.connect('groq',groq);
  assert.equal(await accounts.act([{role:'user',content:'private-input'}]),'private-output');
  const attempts=rows.filter(r=>r.record_type==='attempt');
  assert.deepEqual(attempts.map(r=>r.request_status),['failed','success']);
  assert.equal(attempts[1].provider,'groq');
  assert.equal(attempts[1].usage.input_tokens,12);
  assert.doesNotMatch(JSON.stringify(rows),/private-|gsk_/);
});
