'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {EventEmitter}=require('node:events');
const {makeTempDir,removeTempDir}=require('../scripts/safe-temp.cjs');
const {LocalAI,completeAnswer,answerBudget,mergeUsage,MAX_PASSES}=require('../src/core/local-ai.cjs');

const sse=(parts,finish)=>new Response(parts.map(t=>'data: '+JSON.stringify({choices:[{delta:{content:t}}]})+'\n\n').join('')+'data: '+JSON.stringify({choices:[{delta:{},finish_reason:finish}]})+'\n\ndata: [DONE]\n\n',{status:200});
const plain=(content,finish)=>Response.json({choices:[{message:{content},finish_reason:finish}]});

test('answer budget follows the response length preference',()=>{
  assert.equal(answerBudget({}),1024);assert.equal(answerBudget({responseLength:'concise'}),512);assert.equal(answerBudget({responseLength:'detailed'}),2048);assert.equal(answerBudget({responseLength:'bogus'}),1024);
});

test('a long answer is continued instead of being cut off, and nothing is lost between passes',async()=>{
  const sent=[],shown=[];
  const passes=[['The report has ','three par'],['ts: one, two','and three.']];
  const finishes=['length','stop'];
  const answer=await completeAnswer({messages:[{role:'system',content:'s'},{role:'user',content:'Summarize'}],maxTokens:1024,stream:true,signal:undefined,onText:t=>shown.push(t),
    request:async(m,max)=>{sent.push({m,max});const i=sent.length-1;return sse(passes[i],finishes[i]);}});
  assert.equal(answer,'The report has three parts: one, twoand three.');
  assert.equal(sent.length,2);assert.equal(sent[0].max,1024);
  assert.equal(sent[1].m.at(-2).role,'assistant');assert.equal(sent[1].m.at(-2).content,'The report has three par');
  assert.match(sent[1].m.at(-1).content,/Continue your previous answer/);
  assert.equal(shown.at(-1),'The report has three parts: one, twoand three.');
  assert.equal(answer.includes('length limit'),false);
});

test('continuation stops after three passes and says so, and a failed continuation keeps the text',async()=>{
  let calls=0;
  const capped=await completeAnswer({messages:[{role:'user',content:'x'}],maxTokens:10,stream:false,request:async()=>{calls++;return plain('part'+calls+' ','length');}});
  assert.equal(calls,MAX_PASSES);assert.match(capped,/^part1 part2 part3\n\n\[Answer reached the on-device length limit\.\]$/);
  let n=0;
  const kept=await completeAnswer({messages:[{role:'user',content:'x'}],maxTokens:10,stream:false,request:async()=>{if(++n===2)throw new Error('engine stopped');return plain('first half','length');}});
  assert.match(kept,/^first half\n\n\[Answer reached/);
  await assert.rejects(completeAnswer({messages:[{role:'user',content:'x'}],maxTokens:10,stream:false,request:async()=>{throw new Error('boom');}}),/boom/);
  const done=await completeAnswer({messages:[{role:'user',content:'x'}],maxTokens:10,stream:false,request:async()=>plain('  short answer  ','stop')});
  assert.equal(done,'short answer');
});

test('usage from several passes is summed and unknown figures stay unknown',()=>{
  assert.equal(mergeUsage([]),undefined);
  assert.deepEqual(mergeUsage([{a:1,b:2}]),{a:1,b:2});
  assert.deepEqual(mergeUsage([{a:1,b:2,c:null},{a:3,b:null,c:null}]),{a:4,b:null,c:null});
});

function fakeEngine(t,behaviors){
  const dir=makeTempDir('gpu-test');t.after(()=>removeTempDir(dir));
  const manifest={runtime:{sha256:'r'},model:{bytes:5,sha256:'m'},gpuRuntime:{sha256:'g1',bytes:1,url:'x'}};
  fs.writeFileSync(path.join(dir,'model.gguf'),'12345');
  for(const sub of ['runtime','runtime-gpu']){fs.mkdirSync(path.join(dir,sub));fs.writeFileSync(path.join(dir,sub,'llama-server.exe'),'');}
  fs.writeFileSync(path.join(dir,'gpu.json'),JSON.stringify({runtime:'g1'}));
  const spawned=[],servers=[];
  const spawnProcess=(exe,args)=>{
    const child=new EventEmitter();child.stderr=new EventEmitter();child.kill=()=>{child.killed=true;};
    spawned.push({exe,args});
    const mode=behaviors[spawned.length-1];
    if(mode==='crash')setImmediate(()=>child.emit('exit',1));
    else{const port=Number(args[args.indexOf('--port')+1]);const server=http.createServer((q,r)=>{r.setHeader('content-type','application/json');r.end(JSON.stringify({data:[{id:'talby-local'}]}));}).listen(port,'127.0.0.1');servers.push(server);}
    return child;
  };
  const ai=new LocalAI({dir,manifest,python:'python',extractor:'x',spawnProcess});ai.forceGpu=true;
  t.after(()=>{ai.closed=true;for(const s of servers)s.close();});
  return {ai,dir,spawned};
}

test('the graphics-card engine is used first with all layers offloaded',async t=>{
  const {ai,spawned}=fakeEngine(t,['ok']);
  assert.equal(ai.gpuStatus(),'ready');
  await ai.start();
  assert.equal(spawned.length,1);
  assert.match(spawned[0].exe.replace(/\\/g,'/'),/runtime-gpu\/llama-server\.exe$/);
  assert.equal(spawned[0].args[spawned[0].args.indexOf('--n-gpu-layers')+1],'99');
  assert.equal(spawned[0].args[spawned[0].args.indexOf('--ctx-size')+1],'8192');
  assert.equal(ai.gpuStatus(),'active');assert.match(ai.snapshot().message,/graphics card/);
});

test('if the graphics-card engine cannot start, the CPU engine answers and the GPU stays off for a while',async t=>{
  const {ai,dir,spawned}=fakeEngine(t,['crash','ok']);
  await ai.start();
  assert.equal(spawned.length,2);
  assert.match(spawned[1].exe.replace(/\\/g,'/'),/runtime\/llama-server\.exe$/);
  assert.equal(spawned[1].args.includes('--n-gpu-layers'),false);
  assert.equal(ai.gpuStatus(),'unavailable');assert.equal(ai.snapshot().state,'ready');
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'gpu-failed.json'),'utf8')).kind,'start');
  ai.suspend();ai.state='sleeping';
  await ai.start();assert.equal(spawned.length,3);assert.equal(spawned[2].args.includes('--n-gpu-layers'),false,'does not retry the GPU engine while it is marked failed');
});

test('without the graphics-card engine, or off Windows, the CPU engine is used and nothing is downloaded',async t=>{
  const {ai}=fakeEngine(t,['ok']);ai.forceGpu=false;
  if(process.platform!=='win32'){assert.equal(ai.gpuStatus(),'off');assert.equal(ai.ensureGpu(),null);}
});

test('thread counts follow the processor, never below the old four and never starving the app',()=>{
  const {threadPlan}=require('../src/core/local-ai.cjs');
  assert.deepEqual(threadPlan(2),{decode:4,batch:4});assert.deepEqual(threadPlan(4),{decode:4,batch:4});
  assert.deepEqual(threadPlan(8),{decode:4,batch:6});assert.deepEqual(threadPlan(16),{decode:8,batch:12});assert.deepEqual(threadPlan(64),{decode:8,batch:12});
  assert.deepEqual(threadPlan(undefined),{decode:4,batch:4});
});

test('on-device AI is kept ready longer only when memory is plentiful, and warm() starts it once and primes it',async t=>{
  const {ai,spawned}=fakeEngine(t,['ok']);
  ai.forceGpu=false;ai.idleMs=60000;
  ai.freeMemory=()=>8*1024**3;assert.equal(ai.idleDelay(),300000);
  ai.freeMemory=()=>2*1024**3;assert.equal(ai.idleDelay(),60000);
  ai.freeMemory=()=>{throw new Error('unavailable');};assert.equal(ai.idleDelay(),60000);
  ai.freeMemory=()=>8*1024**3;
  // The fake engine answers the model list only; a primer request that fails must not break warming.
  const [a,b]=await Promise.all([ai.warm(),ai.warm()]);
  assert.equal(a,true);assert.equal(b,true);assert.equal(spawned.length,1,'two warm-ups start one engine');
  assert.equal(ai.state,'ready');
  const args=spawned[0].args;assert.equal(args[args.indexOf('--threads')+1],String(Math.max(4,Math.min(8,Math.floor(require('node:os').cpus().length/2)))));
  assert.equal(await ai.warm(),true);assert.equal(spawned.length,1,'an engine that is already ready is not started again');
  ai.closed=true;assert.equal(await ai.warm(),false);
});

test('Ollama warm-up asks only the loopback server to load the chosen model for 15 minutes',async()=>{
  const {OllamaAI}=require('../src/core/ollama.cjs');
  const calls=[];
  const fetcher=async(url,init={})=>{calls.push({url,body:init.body?JSON.parse(init.body):null});
    if(url.endsWith('/api/version'))return Response.json({version:'1'});
    if(url.endsWith('/api/tags'))return Response.json({models:[{name:'m:7b',size:1,details:{parameter_size:'7B'}}]});
    if(url.endsWith('/api/show'))return Response.json({capabilities:['completion']});
    return Response.json({});};
  const ai=new OllamaAI({fetcher,model:'m:7b'});
  assert.equal(await ai.warm(),false,'nothing to warm before Ollama is checked');
  await ai.refresh();assert.equal(await ai.warm(),true);
  const warm=calls.at(-1);assert.equal(warm.url,'http://127.0.0.1:11434/api/generate');assert.equal(warm.body.keep_alive,'15m');assert.equal(warm.body.model,'m:7b');
  const failing=new OllamaAI({fetcher:async(u)=>{if(u.endsWith('/api/generate'))throw new TypeError('down');return fetcher(u,{});},model:'m:7b'});
  await failing.refresh();assert.equal(await failing.warm(),false);
});
