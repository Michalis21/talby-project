'use strict';
// Word-by-word cloud answers: each provider's event stream, failover only before
// the first words, honest interruption after them, and the desktop reader.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {Store}=require('../server/store.cjs');
const {Router}=require('../server/router.cjs');
const {validateRoutes}=require('../server/policy.cjs');
const {requestProvider}=require('../server/providers.cjs');
const {resolveRoutes}=require('../server/model-registry.cjs');
const {Gateway,allowsOnDeviceFallback}=require('../src/core/gateway.cjs');

// Event streams shaped like each provider's documented streaming format (not recordings).
function sse(events,{chunk=7,done=false}={}){
  const text=events.map(e=>'data: '+(typeof e==='string'?e:JSON.stringify(e))+'\n\n').join('')+(done?'data: [DONE]\n\n':'');
  const bytes=new TextEncoder().encode(text);
  return new Response(new ReadableStream({start(c){for(let i=0;i<bytes.length;i+=chunk)c.enqueue(bytes.slice(i,i+chunk));c.close();}}),{status:200,headers:{'content-type':'text/event-stream'}});
}
function broken(events){
  const bytes=new TextEncoder().encode(events.map(e=>'data: '+JSON.stringify(e)+'\n\n').join(''));
  return new Response(new ReadableStream({start(c){c.enqueue(bytes);},pull(c){c.error(new Error('reset'));}}),{status:200,headers:{'content-type':'text/event-stream'}});
}
const anthropicEvents=[{type:'message_start',message:{usage:{input_tokens:40,output_tokens:1,cache_read_input_tokens:0,cache_creation_input_tokens:0}}},
  {type:'content_block_delta',delta:{type:'text_delta',text:'Turtles are '}},{type:'content_block_delta',delta:{type:'text_delta',text:'reptiles.'}},
  {type:'message_delta',delta:{stop_reason:'end_turn'},usage:{output_tokens:6}},{type:'message_stop'}];
const openaiEvents=[{type:'response.output_text.delta',delta:'Hello '},{type:'response.output_text.delta',delta:'there.'},
  {type:'response.completed',response:{status:'completed',output:[{type:'message',content:[{type:'output_text',text:'Hello there.'}]}],usage:{input_tokens:30,output_tokens:3,input_tokens_details:{cached_tokens:0}}}}];
const googleEvents=[{candidates:[{content:{parts:[{text:'Ge'}]}}]},{candidates:[{content:{parts:[{text:'mini.'}]},finishReason:'STOP'}],usageMetadata:{promptTokenCount:10,candidatesTokenCount:2}}];
const chatEvents=[{choices:[{delta:{content:'Fast '}}]},{choices:[{delta:{content:'answer.'},finish_reason:'stop'}]},{choices:[],usage:{prompt_tokens:12,completion_tokens:3}}];

const ref=(id,keyEnv,extra={})=>({id,keyEnv,plans:['free'],authorized:true,...extra});
const KEYS={ANTHROPIC_API_KEY:'a',OPENAI_API_KEY:'o',GEMINI_API_KEY:'g',GROQ_API_KEY:'q'};
function setup(configured,reply){
  const store=new Store(),user=store.identity('google:stream','s@example.invalid');
  const calls=[];
  const fetcher=async(url,options)=>{calls.push({url,body:JSON.parse(options.body)});return reply(new URL(url).hostname,calls.length);};
  const router=new Router({store,routes:validateRoutes(resolveRoutes(configured)),keys:KEYS,freeDailyBudgetMicro:5000000,dailyBudgetMicro:10000000,wait:async()=>{},request:(route,o)=>requestProvider(route,{...o,fetcher})});
  return {router,user,calls,ask:(text,onDelta,extra={})=>router.answer(user,{text,id:randomUUID(),onDelta,requirements:extra})};
}

test('every provider streams words in order and keeps usage and cost',async()=>{
  const cases=[
    [ref('anthropic:claude-haiku-5-5','ANTHROPIC_API_KEY'),()=>sse(anthropicEvents),'Turtles are reptiles.'],
    [ref('openai:gpt-6-luna','OPENAI_API_KEY'),()=>sse(openaiEvents),'Hello there.'],
    [ref('google:gemini-3.8-flash','GEMINI_API_KEY',{freeTier:true}),()=>sse(googleEvents),'Gemini.'],
  ];
  for(const [route,reply,expected] of cases){
    const s=setup([route],reply),seen=[];
    const r=await s.ask('what is a turtle',t=>seen.push(t));
    assert.equal(r.answer,expected);assert.equal(seen.at(-1),expected);assert.ok(seen.length>=2,'arrives in pieces');
    assert.ok(r.routing.tokens&&r.routing.tokens.output>0,route.id+' keeps usage');
    if(route.id.startsWith('google'))assert.match(s.calls[0].url,/:streamGenerateContent\?alt=sse$/);else assert.equal(s.calls[0].body.stream,true);
  }
  const groq={provider:'groq',model:'openai/gpt-oss-120b',authorized:true,plans:['free'],keyEnv:'GROQ_API_KEY',inputUsdPerMillion:0.15,outputUsdPerMillion:0.6,capabilities:['text'],reasoningTier:'standard',contextWindow:131072,maxOutput:8000};
  const store=new Store(),user=store.identity('google:g','g@example.invalid');
  const router=new Router({store,routes:validateRoutes([groq]),keys:KEYS,freeDailyBudgetMicro:5000000,request:(route,o)=>requestProvider(route,{...o,fetcher:async()=>sse(chatEvents,{done:true})})});
  const r=await router.answer(user,{text:'what is a turtle',id:randomUUID(),onDelta:()=>{}});
  assert.equal(r.answer,'Fast answer.');assert.equal(r.routing.tokens.input,12);
});

test('a provider that fails before any words fails over; one that fails after words is reported as interrupted',async()=>{
  const before=setup([ref('anthropic:claude-haiku-5-5','ANTHROPIC_API_KEY'),ref('openai:gpt-6-luna','OPENAI_API_KEY')],host=>host==='api.anthropic.com'?new Response('{}',{status:529}):sse(openaiEvents));
  const r=await before.ask('what is a turtle',()=>{},{mode:'cost'});
  assert.ok(['Hello there.','Turtles are reptiles.'].includes(r.answer));
  const after=setup([ref('anthropic:claude-haiku-5-5','ANTHROPIC_API_KEY'),ref('openai:gpt-6-luna','OPENAI_API_KEY')],host=>host==='api.anthropic.com'?broken(anthropicEvents.slice(0,2)):broken(openaiEvents.slice(0,1)));
  const seen=[];
  await assert.rejects(after.ask('what is a turtle',t=>seen.push(t)),e=>e.code==='interrupted');
  assert.ok(seen.length>=1);assert.equal(after.calls.length,1,'no second model finishes a half-shown answer');
});

test('plans never stream',async()=>{
  const s=setup([ref('openai:gpt-6-luna','OPENAI_API_KEY')],()=>new Response(JSON.stringify({status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{"steps":[]}'}]}],usage:{input_tokens:1,output_tokens:1,input_tokens_details:{cached_tokens:0}}}),{status:200,headers:{'content-type':'application/json'}}));
  await s.router.plan(s.user,{text:'open it',id:randomUUID(),catalog:'app(target) Open',types:['app'],onDelta:()=>assert.fail('streamed')});
  assert.equal(s.calls[0].body.stream,undefined);
});

function lines(items,{cut=false}={}){
  const bytes=new TextEncoder().encode(items.map(i=>JSON.stringify(i)).join('\n')+'\n');
  return new Response(new ReadableStream({start(c){for(let i=0;i<bytes.length;i+=5)c.enqueue(bytes.slice(i,i+5));cut?c.error(new Error('reset')):c.close();}}),{status:200,headers:{'content-type':'application/x-ndjson; charset=utf-8'}});
}
function gateway(response){
  const g=new Gateway({origin:'https://talby.example',load:async()=>null,save:async()=>{},open:async()=>{},fetcher:async(url,options)=>{g.sent=JSON.parse(options.body);return response();}});
  g.session={access:'x'.repeat(43),refresh:'r',expiresAt:Date.now()+3600000};return g;
}
test('the desktop shows streamed words and returns the final answer and routing',async()=>{
  const g=gateway(()=>lines([{type:'delta',text:'Hel'},{type:'delta',text:'Hello.'},{type:'done',answer:'Hello.',usage:{plan:'free'},routing:{provider:'anthropic',model:'claude-haiku-5-5',quality:'standard'}}]));
  const seen=[];let routed;
  const answer=await g.ask('hi',undefined,{onText:t=>seen.push(t),onRoute:r=>routed=r});
  assert.equal(answer,'Hello.');assert.deepEqual(seen,['Hel','Hello.']);assert.equal(routed.model,'claude-haiku-5-5');assert.equal(g.sent.stream,true);
});
test('a stream that ends early or reports an error is not silently finished on the device',async()=>{
  const cut=gateway(()=>lines([{type:'delta',text:'Hel'}],{cut:true}));
  await assert.rejects(cut.ask('hi',undefined,{onText:()=>{}}),e=>{assert.equal(allowsOnDeviceFallback(e),false);return true;});
  const err=gateway(()=>lines([{type:'delta',text:'Hel'},{type:'error',error:'The answer was interrupted part way.',code:'interrupted'}]));
  await assert.rejects(err.ask('hi',undefined,{onText:()=>{}}),e=>e.code==='interrupted'&&allowsOnDeviceFallback(e)===false);
  const plain=gateway(()=>new Response(JSON.stringify({answer:'Hi.',usage:{},routing:{quality:'standard'}}),{status:200,headers:{'content-type':'application/json'}}));
  assert.equal(await plain.ask('hi',undefined,{onText:()=>{}}),'Hi.','a non-streamed reply still works');
});
