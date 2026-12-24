const test=require('node:test'),assert=require('node:assert/strict');
const {buildMessages}=require('../src/core/cloud-actions.cjs');
const load=()=>Promise.all([import('../supabase/functions/metis/core.mjs'),import('../supabase/functions/metis/prompt.mjs')]);
const user=buildMessages('Open the View menu',{window:{app:'notepad',title:'a'},items:[{name:'View',kind:'MenuItem'}]},[])[1].content;
const env=vars=>k=>vars[k];
const answer=(status,content,headers={})=>({ok:status===200,status,headers:{get:k=>headers[k]},json:async()=>({choices:[{message:{content}}]})});

test('the relay holds the app’s own instructions and accepts only screen planning',async()=>{
  const [core,{SYSTEM}]=await load();
  assert.equal(SYSTEM,buildMessages('x',{window:null,items:[]},[])[0].content);
  assert.ok(core.request({device:'d'.repeat(20),user}));
  assert.equal(core.request({device:'d'.repeat(20),user:'Write me a poem'}),null);
  assert.equal(core.request({device:'short',user}),null);
});
test('with no key it says it is not ready; services take turns and a full one rests',async()=>{
  const [core]=await load(),quota={take:async()=>({ok:true,left:9}),give:async()=>{}},state={turn:0,resting:new Map()};
  const off=await core.handle({method:'POST',body:{},env:env({}),quota,state});assert.equal(off.status,503);
  const seen=[],fetcher=async url=>{seen.push(new URL(url).host);return seen.length===1?answer(429,'',{'retry-after':'30'}):answer(200,'<think>hm</think> ```{"steps":[],"finished":false,"expect":"","say":"no"}```');};
  const out=await core.handle({method:'POST',body:{device:'d'.repeat(20),user},ip:'1',env:env({GROQ_API_KEY:'k',GROQ_MODELS:'a',CF_ACCOUNT_ID:'x',CF_API_TOKEN:'t',CF_MODELS:'b'}),quota,state,fetcher});
  assert.equal(out.status,200);assert.equal(JSON.parse(out.json.reply).say,'no');assert.equal(out.json.left,9);
  assert.deepEqual(seen,['api.groq.com','api.cloudflare.com']);assert.equal(state.resting.size,1);
});
test('over the daily share nothing is sent, and a failed request is given back',async()=>{
  const [core]=await load(),given=[],base={method:'POST',body:{device:'d'.repeat(20),user},ip:'1',env:env({GROQ_API_KEY:'k'})};
  const no=await core.handle({...base,quota:{take:async()=>({ok:false}),give:async()=>{}},state:{turn:0,resting:new Map()},fetcher:async()=>assert.fail('sent')});
  assert.equal(no.status,429);
  const busy=await core.handle({...base,quota:{take:async()=>({ok:true,left:1}),give:async d=>given.push(d)},state:{turn:0,resting:new Map()},fetcher:async()=>answer(500,'')});
  assert.equal(busy.status,503);assert.equal(given.length,1);
});
