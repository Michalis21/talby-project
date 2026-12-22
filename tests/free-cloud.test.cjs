'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {FreeCloud,FreeCloudError,chooseModels,readAllowance,nextUtcMidnight}=require('../src/core/free-cloud.cjs');
const {eligibility,personalReason,useFreeCloud}=require('../src/core/free-eligibility.cjs');
const {isHardRequest}=require('../src/core/request-routing.cjs');

const KEY='sk-or-v1-0123456789abcdef0123456789abcdef';
const model=(id,extra={})=>({id,name:id+' (free)',created:1,context_length:128000,pricing:{prompt:'0',completion:'0'},
  architecture:{input_modalities:['text'],output_modalities:['text']},description:'A general model.',...extra});
const sse=(chunks,{model:served='vendor/good:free',fail=false}={})=>{
  const enc=new TextEncoder();let i=0;
  return new Response(new ReadableStream({pull(c){
    if(i<chunks.length){c.enqueue(enc.encode(`: OPENROUTER PROCESSING\n\ndata: ${JSON.stringify({model:served,choices:[{delta:{content:chunks[i++]}}]})}\n\n`));return;}
    if(fail){c.error(new Error('reset'));return;}
    c.enqueue(enc.encode(`data: ${JSON.stringify({model:served,choices:[{delta:{},finish_reason:'stop'}]})}\n\ndata: [DONE]\n\n`));c.close();
  }}),{status:200,headers:{'content-type':'text/event-stream'}});
};
function harness(routes={},{clock=()=>Date.UTC(2026,10,29,12)}={}){
  const calls=[],store={key:null,usage:null,opened:[]};
  const fetcher=async(url,init={})=>{
    calls.push({url,init});
    const route=routes[url.replace('https://openrouter.ai/api/v1','')];
    if(!route)return new Response('{}',{status:404});
    return typeof route==='function'?route(init,calls):route;
  };
  const free=new FreeCloud({fetcher,clock,loadKey:async()=>store.key,saveKey:async v=>{store.key=v;},loadUsage:async()=>store.usage,saveUsage:async v=>{store.usage=v;},openUrl:async u=>{store.opened.push(u);}});
  return {free,calls,store};
}
const models=()=>Response.json({data:[model('vendor/good:free',{benchmarks:{artificial_analysis:{intelligence_index:14}}}),model('other/small:free')]});
const ready=async(routes)=>{const h=harness({'/models?max_price=0':models,'/key':()=>Response.json({data:{}}),...routes});h.store.key=KEY;await h.free.initialize();await h.free.refresh();return h;};

test('free model choice skips paid, non-text, expired, small-context and prompt-keeping models',()=>{
  const now=Date.UTC(2026,10,29);
  const chosen=chooseModels([
    model('a/paid:free',{pricing:{prompt:'0.1',completion:'0'}}),
    model('a/image:free',{architecture:{input_modalities:['text'],output_modalities:['text','audio']}}),
    model('a/old:free',{expiration_date:'2026-01-01'}),
    model('a/tiny:free',{context_length:4096}),
    model('a/keeps:free',{description:'Prompts and outputs may be retained and used to improve the model.'}),
    model('a/not-free'),
    model('b/slow:free',{reasoning:{mandatory:true},benchmarks:{artificial_analysis:{intelligence_index:30}}}),
    model('c/best:free',{benchmarks:{artificial_analysis:{intelligence_index:13}}}),
    model('c/ok:free',{benchmarks:{artificial_analysis:{intelligence_index:5}}})
  ],{now});
  assert.deepEqual(chosen.map(m=>m.id),['c/best:free','c/ok:free','b/slow:free']);
  assert.deepEqual(chooseModels(null),[]);
});

test('allowance fields are read by meaning and bad values are ignored',()=>{
  assert.deepEqual(readAllowance({data:{free_model_daily_requests:{limit:50,remaining:42}}}),{limit:50,remaining:42});
  assert.deepEqual(readAllowance({data:{free_model_daily_requests:{limit:1000,used:10}}}),{limit:1000,remaining:990});
  assert.equal(readAllowance({data:{free_model_daily_requests:{limit:-1,remaining:'x'}}}),null);
  assert.equal(readAllowance({}),null);
});

test('connecting uses PKCE, checks the state, and stores the returned key',async()=>{
  const h=harness({'/auth/keys':init=>{const b=JSON.parse(init.body);h.seen=b;return Response.json({key:KEY});},'/models?max_price=0':models,'/key':()=>Response.json({data:{free_model_daily_requests:{limit:50,remaining:48}}})});
  const pending=h.free.connect();
  await new Promise(r=>setTimeout(r,50));
  assert.equal(h.free.snapshot().state,'connecting');
  const link=new URL(h.store.opened[0]);
  assert.equal(link.origin+link.pathname,'https://openrouter.ai/auth');
  assert.equal(link.searchParams.get('code_challenge_method'),'S256');
  const callback=new URL(link.searchParams.get('callback_url'));
  assert.equal(callback.hostname,'localhost');assert.equal(callback.pathname,'/callback');
  // A page that does not know the state cannot finish the connection.
  const bad=await fetch(`http://127.0.0.1:${callback.port}/callback?code=abcdefgh12&state=wrong`);
  assert.equal(bad.status,400);assert.equal(h.store.key,null);
  const good=await fetch(`http://127.0.0.1:${callback.port}/callback?code=abcdefgh12&state=${link.searchParams.get('state')}`);
  assert.equal(good.status,200);
  const snap=await pending;
  assert.equal(snap.connected,true);assert.equal(h.store.key,KEY);
  assert.equal(h.seen.code,'abcdefgh12');
  const challenge=crypto.createHash('sha256').update(h.seen.code_verifier).digest('base64url');
  assert.equal(challenge,link.searchParams.get('code_challenge'));
  assert.equal(JSON.stringify(h.free.snapshot()).includes(KEY),false);
  await new Promise(r=>setTimeout(r,30));
  assert.equal(h.free.snapshot().remaining,48);
});

test('a refused sign-in and a cancelled sign-in leave nothing connected',async()=>{
  const h=harness({});
  const denied=h.free.connect();denied.catch(()=>{});await new Promise(r=>setTimeout(r,50));
  const link=new URL(h.store.opened[0]),port=new URL(link.searchParams.get('callback_url')).port;
  await fetch(`http://127.0.0.1:${port}/callback?error=access_denied&state=${link.searchParams.get('state')}`);
  await assert.rejects(denied,e=>e.code==='denied');
  assert.equal(h.free.snapshot().state,'disconnected');
  const second=h.free.connect();second.catch(()=>{});await new Promise(r=>setTimeout(r,30));h.free.cancelConnect();
  await assert.rejects(second,e=>e.code==='cancelled');
  assert.equal(h.store.key,null);
});

test('an answer streams, uses privacy-preserving options and counts down the allowance',async()=>{
  let body;
  const h=await ready({'/chat/completions':init=>{body=JSON.parse(init.body);h.headers=init.headers;return sse(['Hello ','world']);}});
  const seen=[];
  const result=await h.free.ask('Compare Raft and Paxos in depth',[],undefined,t=>seen.push(t));
  assert.equal(result.answer,'Hello world');assert.deepEqual(seen,['Hello ','Hello world']);
  assert.equal(body.provider.data_collection,'deny');assert.equal(body.stream,true);
  assert.deepEqual(body.models,['vendor/good:free','other/small:free']);
  assert.equal(h.headers.Authorization,'Bearer '+KEY);
  assert.equal(result.label,'vendor/good:free');assert.equal(result.confirmed,true);
  assert.equal(h.free.snapshot().remaining,49);
  assert.equal(JSON.stringify(body.messages).includes('preferences'),false);
});

test('the daily limit stops cloud use without another request, and tomorrow starts fresh',async()=>{
  let now=Date.UTC(2026,10,29,12);
  const h=harness({'/models?max_price=0':models,'/key':()=>Response.json({data:{}}),
    '/chat/completions':()=>new Response(JSON.stringify({error:{code:429,message:'Rate limit exceeded: free-models-per-day'}}),{status:429,headers:{'x-ratelimit-remaining':'0'}})},{clock:()=>now});
  h.store.key=KEY;await h.free.initialize();await h.free.refresh();
  await assert.rejects(h.free.ask('Explain quantum error correction in depth',[]),e=>e.code==='used_up'&&e.streamed===false);
  const snap=h.free.snapshot();
  assert.equal(snap.state,'used-up');assert.equal(snap.usable,false);assert.equal(snap.remaining,0);assert.equal(snap.resetsAt,nextUtcMidnight(now));
  const before=h.calls.filter(c=>c.url.endsWith('/chat/completions')).length;
  await assert.rejects(h.free.ask('Another hard question please',[]),e=>e.code==='used_up');
  assert.equal(h.calls.filter(c=>c.url.endsWith('/chat/completions')).length,before);
  now=nextUtcMidnight(now)+1000;
  assert.equal(h.free.snapshot().state,'ready');assert.equal(h.free.snapshot().remaining,50);
});

test('a busy provider is not mistaken for a used-up day',async()=>{
  const h=await ready({'/chat/completions':()=>new Response(JSON.stringify({error:{code:429,message:'Provider is busy'}}),{status:429,headers:{'retry-after':'5'}})});
  await assert.rejects(h.free.ask('Explain distributed consensus carefully',[]),e=>e.code==='busy');
  assert.equal(h.free.snapshot().state,'ready');
});

test('a revoked key is forgotten and offline is reported without losing the connection',async()=>{
  const revoked=await ready({'/chat/completions':()=>new Response('{}',{status:401})});
  await assert.rejects(revoked.free.ask('Explain distributed consensus carefully',[]),e=>e.code==='auth');
  assert.equal(revoked.store.key,null);assert.equal(revoked.free.snapshot().state,'reconnect');
  const offline=await ready({'/chat/completions':()=>{throw new TypeError('fetch failed');}});
  await assert.rejects(offline.free.ask('Explain distributed consensus carefully',[]),e=>e.code==='offline');
  assert.equal(offline.free.snapshot().state,'offline');assert.equal(offline.store.key,KEY);
});

test('an answer cut off after words is reported as streamed so nothing finishes it silently',async()=>{
  const h=await ready({'/chat/completions':()=>sse(['Half an answer'],{fail:true})});
  await assert.rejects(h.free.ask('Explain distributed consensus carefully',[],undefined,()=>{}),e=>e.streamed===true);
});

test('disconnecting removes the key and the counter keeps no secret',async()=>{
  const h=await ready({});
  await h.free.disconnect();
  assert.equal(h.store.key,null);assert.equal(h.free.snapshot().state,'disconnected');
  assert.equal(JSON.stringify(h.store.usage||{}).includes('sk-or'),false);
  await assert.rejects(h.free.ask('Explain distributed consensus carefully',[]),e=>e instanceof FreeCloudError&&e.code==='not_connected');
});

test('only hard, general and non-personal questions may leave this PC',()=>{
  const hard=isHardRequest('Compare the trade-offs of Raft and Paxos in detail and prove which is simpler to reason about');
  assert.equal(hard,true);
  assert.equal(eligibility({text:'Compare Raft and Paxos in detail',hard}).ok,true);
  assert.equal(eligibility({text:'Compare Raft and Paxos',hard:false}).reason,'simple-request');
  for(const text of ['Analyze my doctor report and compare options','Write a detailed plan using my password hunter2','Compare these: mail me at ann@example.com','Review C:\\Users\\me\\notes.txt in depth','Explain my salary options thoroughly','Συγκρινε αναλυτικα τον μισθο μου με την αγορα','Call +30 694 123 4567 and plan the trip in detail'])
    assert.equal(eligibility({text,hard:true}).ok,false,text);
  for(const flag of ['fromClipboard','fromDocument','hasFile'])assert.equal(eligibility({text:'Compare Raft and Paxos in detail',hard:true,[flag]:true}).ok,false);
  assert.equal(eligibility({text:'Compare Raft and Paxos in detail',hard:true,history:[{text:'my bank is slow'}]}).ok,false);
  assert.equal(eligibility({text:'x'.repeat(9000),hard:true}).reason,'too-long');
  assert.equal(personalReason('Explain how TCP congestion control works'),null);
});

test('with no on-device AI, simple general questions go to free AI and private ones still stay',()=>{
  const simple={text:'What is the capital of France?',hard:false};
  assert.equal(eligibility(simple).reason,'simple-request','on-device AI answers simple questions by default');
  assert.deepEqual(eligibility({...simple,localAvailable:false}),{ok:true,reason:'no-on-device-ai'});
  assert.equal(eligibility({...simple,localAvailable:true}).ok,false);
  for(const text of ['What is my bank address?','Email ann@example.com a hello','What is my password hint?'])
    assert.equal(eligibility({text,hard:false,localAvailable:false}).ok,false,text);
  for(const flag of ['fromClipboard','fromDocument','hasFile'])assert.equal(eligibility({...simple,localAvailable:false,[flag]:true}).reason,'local-material',flag);
  assert.equal(eligibility({...simple,localAvailable:false,history:[{text:'my doctor said rest'}]}).ok,false);
  assert.equal(eligibility({text:'  ',localAvailable:false}).reason,'empty');
  assert.equal(eligibility({text:'Compare Raft and Paxos in detail',hard:true,localAvailable:false}).reason,'hard-general-request');
  const base={usable:true,mode:'auto',answerChoice:{route:'answer',model:'local-text',reason:'on-device-text'},check:eligibility({...simple,localAvailable:false})};
  assert.equal(useFreeCloud(base),true,'answered by free AI instead of a setup error');
  assert.equal(useFreeCloud({...base,mode:'local'}),false,'Local only never leaves this PC');
});

test('free cloud is used only where the answer mode and the request allow it',()=>{
  const ok={ok:true},local={route:'answer',model:'local-text'};
  const base={usable:true,mode:'auto',answerChoice:local,check:ok};
  assert.equal(useFreeCloud(base),true);
  for(const mode of ['quality','fast','cost'])assert.equal(useFreeCloud({...base,mode}),true,mode);
  for(const mode of ['local','manual'])assert.equal(useFreeCloud({...base,mode}),false,mode);
  assert.equal(useFreeCloud({...base,usable:false}),false);
  assert.equal(useFreeCloud({...base,check:{ok:false}}),false);
  assert.equal(useFreeCloud({...base,answerChoice:{route:'answer',model:'cloud'}}),false,'Talby cloud answers itself');
  assert.equal(useFreeCloud({...base,answerChoice:{route:'blocked',reason:'reasoning-unavailable'}}),true);
  assert.equal(useFreeCloud({...base,answerChoice:{route:'blocked',reason:'research-unavailable'}}),false,'blocked research is never rescued');
});
test('times and date ranges in a day plan do not count as a phone number, but real numbers still keep a chat on this PC',()=>{
  const {personalReason}=require('../src/core/free-eligibility.cjs');
  for(const t of ['9.00 - 10.30 Talby design, 10.30 - 12.00 email','The trip runs 2026-12-02 to 2026-12-05','From 1990 to 2000 sales doubled'])assert.equal(personalReason(t),null,t);
  for(const t of ['Call me on +30 694 123 4567','My card is 4111 1111 1111 1111','Ring 020 7946 0958 tomorrow'])assert.equal(personalReason(t),'number-sequence',t);
});

// Cloud actions (CAT-A501): one planning request, only on hosts that keep nothing.
const planner=(id,extra={})=>model(id,{supported_parameters:['structured_outputs','reasoning'],...extra});
const plan=()=>Response.json({choices:[{message:{content:'{"steps":[]}'}}]});
const actRoutes=chat=>({'/models?max_price=0':()=>Response.json({data:[model('a/no-shape:free',{benchmarks:{artificial_analysis:{intelligence_index:50}}}),planner('b/strong:free',{reasoning:{mandatory:true},benchmarks:{artificial_analysis:{intelligence_index:40}}}),planner('c/small:free')]}),'/chat/completions':chat});
test('a planning request demands zero retention, a fixed shape and the strongest planner, and is counted',async()=>{
  const h=await ready(actRoutes(plan)),before=h.free.usage.used;
  assert.equal(await h.free.act([{role:'user',content:'x'}],{type:'object'}),'{"steps":[]}');
  const body=JSON.parse(h.calls.find(c=>c.url.endsWith('/chat/completions')).init.body);
  assert.deepEqual(body.models,['b/strong:free','c/small:free']);assert.equal(body.provider.zdr,true);assert.equal(body.provider.data_collection,'deny');
  assert.equal(body.provider.require_parameters,true);assert.equal(body.response_format.type,'json_schema');assert.equal(body.reasoning.effort,'low');
  assert.equal(h.free.usage.used,before+1);assert.equal(h.free.active,false);
});
test('when the best planners have no such host, the list of hosts that keep nothing is read once and used',async()=>{
  const sent=[],h=await ready({...actRoutes(init=>{const b=JSON.parse(init.body);sent.push(b.models);return b.models.includes('b/strong:free')?new Response('{}',{status:404}):plan();}),'/endpoints/zdr':()=>Response.json({data:[{model_id:'c/small:free'}]})});
  await h.free.act([],{});assert.deepEqual(sent,[['b/strong:free','c/small:free'],['c/small:free']]);
  await h.free.act([],{});assert.equal(h.calls.filter(c=>c.url.endsWith('/endpoints/zdr')).length,1);
});
test('a planning request never falls back to a host that may keep the names',async()=>{
  const h=await ready(actRoutes(()=>new Response('{}',{status:404})));
  await assert.rejects(h.free.act([],{}),e=>e.code==='unavailable');assert.equal(h.free.active,false);
  const none=await ready({'/chat/completions':plan});await assert.rejects(none.free.act([],{}),e=>e.code==='unavailable');
  assert.equal(none.calls.filter(c=>c.url.endsWith('/chat/completions')).length,0);
});
