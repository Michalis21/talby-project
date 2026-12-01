'use strict';
const {makeTempDir,removeTempDir}=require('../scripts/safe-temp.cjs');
const test=require('node:test'),assert=require('node:assert/strict');
const {OllamaAI,detect,remoteModel,ORIGIN}=require('../src/core/ollama.cjs');

const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
const sse=frames=>new Response(frames.map(f=>'data: '+(typeof f==='string'?f:JSON.stringify(f))+'\n\n').join(''),{status:200,headers:{'content-type':'text/event-stream'}});

// A fake Ollama that records every request.
function fakeOllama({running=true,tags,shows={},chat}={}){
  const calls=[];
  const fetcher=async(url,init={})=>{
    calls.push({url,init,body:init.body?JSON.parse(init.body):null});
    assert.ok(url.startsWith(ORIGIN+'/'),'only the loopback Ollama address is used');
    assert.equal(init.redirect,'error');
    if(!running)throw new TypeError('fetch failed');
    const path=url.slice(ORIGIN.length);
    if(path==='/api/version')return json({version:'0.12.3'});
    if(path==='/api/tags')return json({models:tags});
    if(path==='/api/show'){const name=JSON.parse(init.body).model;return shows[name]?json(shows[name]):json({error:'not found'},404);}
    if(path==='/v1/chat/completions')return chat(JSON.parse(init.body));
    return json({},404);
  };
  return {fetcher,calls};
}
const tags=[
  {name:'llama3.2:3b',size:2019393189,details:{parameter_size:'3.2B',family:'llama'}},
  {name:'qwen3:8b',size:5200000000,details:{parameter_size:'8.2B',family:'qwen3'}},
  {name:'nomic-embed-text:latest',size:274000000,details:{family:'nomic-bert'}},
  {name:'gpt-oss:120b-cloud',size:384,remote_host:'https://ollama.com:443',remote_model:'gpt-oss:120b'},
  {name:'deepseek-v3.1:671b-cloud',size:400},
];
const shows={
  'llama3.2:3b':{capabilities:['completion','tools']},
  'qwen3:8b':{capabilities:['completion','tools','thinking']},
  'nomic-embed-text:latest':{capabilities:['embedding']},
  'gpt-oss:120b-cloud':{capabilities:['completion'],remote_host:'https://ollama.com:443'},
};

test('only models that run on this PC and can write text are offered',async()=>{
  const {fetcher,calls}=fakeOllama({tags,shows});
  const found=await detect({fetcher});
  assert.equal(found.available,true);assert.equal(found.version,'0.12.3');
  assert.deepEqual(found.models.map(m=>m.name),['llama3.2:3b','qwen3:8b']);
  assert.equal(found.models[0].parameters,'3.2B');assert.equal(found.models[0].plans,true);
  assert.ok(!calls.some(c=>c.body?.model?.includes('cloud')),'cloud models are never even inspected');
  assert.equal(remoteModel({name:'x:latest',remote_host:'https://example.com'}),true);
  assert.equal(remoteModel({name:'kimi-k2:1t-cloud'}),true);
  assert.equal(remoteModel({name:'cloudy-model:7b'}),false);
});

test('when Ollama is not running nothing is offered and the built-in engine stays in charge',async()=>{
  const ai=new OllamaAI({fetcher:fakeOllama({running:false}).fetcher,model:'llama3.2:3b'});
  await ai.refresh();
  assert.equal(ai.state,'unavailable');assert.equal(ai.installed(),false);
  await assert.rejects(ai.ask('hello',[],undefined),/Ollama is not available/);
  assert.equal(await ai.propose('open notepad',{catalog:'',schema:{}}),null);
});

test('a chosen model that was removed from Ollama is not used',async()=>{
  const ai=new OllamaAI({fetcher:fakeOllama({tags,shows}).fetcher,model:'mistral:7b'});
  await ai.refresh();
  assert.equal(ai.state,'ready');assert.equal(ai.installed(),false);
  ai.setModel('qwen3:8b');assert.equal(ai.installed(),true);
  assert.throws(()=>ai.setModel('bad name with spaces'),/Choose an Ollama model/);
});

test('answers stream word by word from the chosen model and usage is recorded as on-device',async t=>{
  const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
  const dir=makeTempDir('ollama');
  const usageRecorder=require('../src/core/ai-usage.cjs').openUsageRecorder(path.join(dir,'usage.sqlite'),{source:'talby_runtime',environment:'development'});
  t.after(()=>{usageRecorder.close();removeTempDir(dir);});
  const {fetcher,calls}=fakeOllama({tags,shows,chat:body=>{
    assert.equal(body.model,'llama3.2:3b');assert.equal(body.stream,true);
    assert.equal(body.messages[0].role,'system');assert.equal(body.messages.at(-1).content,'τι είναι μια χελώνα;');
    return sse([{choices:[{delta:{content:'Ένα '}}]},{choices:[{delta:{content:'ερπετό.'}}]},{choices:[{delta:{},finish_reason:'stop'}]},
      {choices:[],usage:{prompt_tokens:40,completion_tokens:6,total_tokens:46}},'[DONE]']);
  }});
  const ai=new OllamaAI({fetcher,usageRecorder,model:'llama3.2:3b'});await ai.refresh();
  const seen=[];
  const answer=await ai.ask('τι είναι μια χελώνα;',[{role:'user',text:'γεια'},{role:'assistant',text:'Γεια σου!'}],undefined,{},t=>seen.push(t));
  assert.equal(answer,'Ένα ερπετό.');assert.deepEqual(seen,['Ένα ','Ένα ερπετό.']);
  const sent=calls.find(c=>c.url.endsWith('/v1/chat/completions')).body;
  assert.equal(sent.messages.length,4,'history is kept');
  assert.equal(ai.label(),'llama3.2:3b via Ollama');
  const summary=usageRecorder.summary();
  assert.equal(summary.local.attempts,1);assert.equal(summary.cloud.attempts,0);
  assert.equal(summary.byModel[0].model,'ollama:llama3.2:3b');assert.equal(summary.byModel[0].input,40);assert.equal(summary.byModel[0].output,6);
  assert.equal(summary.totals.estimatedMicro,0,'on-device answers cost nothing');
});

test('plans use a schema-constrained request; models without plan support are skipped',async()=>{
  const {fetcher,calls}=fakeOllama({tags:[...tags,{name:'old:7b',size:1}],shows,chat:body=>{
    assert.equal(body.stream,false);assert.equal(body.response_format.type,'json_schema');
    return json({choices:[{message:{content:'{"steps":[{"type":"open_app","name":"Notepad"}]}'},finish_reason:'stop'}]});
  }});
  const ai=new OllamaAI({fetcher,model:'qwen3:8b'});await ai.refresh();
  assert.equal(await ai.propose('open notepad',{catalog:'open_app(name)',schema:{type:'object'}}),'{"steps":[{"type":"open_app","name":"Notepad"}]}');
  // A model whose capabilities Ollama does not report may answer but never plans.
  ai.setModel('old:7b');assert.equal(ai.installed(),true);assert.equal(ai.canPlan(),false);
  const before=calls.length;assert.equal(await ai.propose('open notepad',{catalog:'',schema:{}}),null);assert.equal(calls.length,before);
});

test('a dropped connection reports a clear message and frees the engine',async()=>{
  let up=true;
  const base=fakeOllama({tags,shows,chat:()=>{throw new TypeError('fetch failed');}});
  const ai=new OllamaAI({fetcher:(u,i)=>{if(!up)throw new TypeError('fetch failed');return base.fetcher(u,i);},model:'llama3.2:3b'});
  await ai.refresh();up=true;
  await assert.rejects(ai.ask('hello',[],undefined),/Ollama stopped responding/);
  assert.equal(ai.active,false);
});

test('the Ollama address is fixed to this PC',()=>{
  assert.equal(ORIGIN,'http://127.0.0.1:11434');
  const src=require('node:fs').readFileSync(require.resolve('../src/core/ollama.cjs'),'utf8');
  assert.ok(!/process\.env/.test(src),'no environment variable can point it elsewhere');
});

test('automatic engine picks the largest model that still answers quickly, preferring ones that plan',async()=>{
  const {bestModel}=require('../src/core/ollama.cjs');
  const m=(name,parameters,plans=true)=>({name,parameters,plans});
  assert.equal(bestModel([m('tiny:1b','1B'),m('mid:8b','8B'),m('big:70b','70B'),m('base:12b','12B',false)]),'mid:8b');
  assert.equal(bestModel([m('a:7b','7B',false),m('b:3b','3B',true)]),'b:3b');
  assert.equal(bestModel([m('only:70b','70B')]),'only:70b');
  assert.equal(bestModel([m('x','unknown'),m('y:270m','270M')]),'y:270m');
  assert.equal(bestModel([]),null);
  const {fetcher}=fakeOllama({tags:[{name:'llama3.2:3b',size:1,details:{parameter_size:'3.2B'}},{name:'qwen:7b',size:1,details:{parameter_size:'7.6B'}}],
    shows:{'llama3.2:3b':{capabilities:['completion']},'qwen:7b':{capabilities:['completion']}}});
  const ai=new OllamaAI({fetcher});ai.autoSelect=true;await ai.refresh();
  assert.equal(ai.model,'qwen:7b');assert.equal(ai.installed(),true);
  const chosen=new OllamaAI({fetcher,model:'llama3.2:3b'});chosen.autoSelect=true;await chosen.refresh();
  assert.equal(chosen.model,'llama3.2:3b');
});
