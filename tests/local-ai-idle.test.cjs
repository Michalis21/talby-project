'use strict';
const {makeTempDir,removeTempDir,copyTree}=require('../scripts/safe-temp.cjs');
// Controlled localhost engine fixture: tests lifecycle/auth/cancellation, not AI quality.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{EventEmitter}=require('node:events');
const {LocalAI}=require('../src/core/local-ai.cjs');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(check){const end=Date.now()+3000;while(Date.now()<end){if(check())return;await wait(5);}throw new Error('Local AI lifecycle did not settle.');}
function fixture(t,{responseDelay=0,startupDelay=0,idleMs=40,freeMemory=2*1024**3}={}){
  // The engine is synthetic; isolate lifecycle checks from unrelated desktop
  // memory pressure. A separate test below exercises the real admission guard.
  t.mock.method(require('node:os'),'freemem',()=>freeMemory);
  t.mock.method(require('../src/core/platform.cjs'),'availableMemory',()=>freeMemory);
  const directory=makeTempDir('ai-idle');fs.mkdirSync(path.join(directory,'runtime'));fs.writeFileSync(path.join(directory,'runtime/llama-server.exe'),'fixture, never executed');fs.writeFileSync(path.join(directory,'model.gguf'),'x');
  const servers=[],children=[],keys=new Set();let requests=0;
  const model=new LocalAI({dir:directory,manifest:{model:{bytes:1}},idleMs,spawnProcess:(_binary,args)=>{
    const child=new EventEmitter();child.stderr=new EventEmitter();child.killed=false;
    const key=fs.readFileSync(args[args.indexOf('--api-key-file')+1],'utf8');keys.add(key);
    const readyAt=Date.now()+startupDelay;
    const server=http.createServer((req,res)=>{if(req.headers.authorization!=='Bearer '+key){res.writeHead(401);res.end();return;}res.setHeader('Content-Type','application/json');if(req.url==='/v1/models'){if(Date.now()<readyAt){res.writeHead(503);res.end();return;}res.end(JSON.stringify({data:[{id:'talby-local'}]}));return;}requests++;req.resume();const timer=setTimeout(()=>res.end(JSON.stringify({choices:[{message:{content:'27'},finish_reason:'stop'}]})),responseDelay);res.on('close',()=>clearTimeout(timer));});
    server.listen(Number(args[args.indexOf('--port')+1]),'127.0.0.1');servers.push(server);children.push(child);
    child.kill=()=>{if(child.killed)return false;child.killed=true;server.closeAllConnections();server.close();setImmediate(()=>child.emit('exit',0));return true;};return child;
  }});
  t.after(async()=>{model.dispose();for(const server of servers){server.closeAllConnections();server.close();}await wait(10);removeTempDir(directory);});
  return {model,children,keys,get requests(){return requests;},directory};
}
test('low-memory admission rejects loading before any engine is spawned',async t=>{
  const engine=fixture(t,{freeMemory:0});await assert.rejects(engine.model.start(),/make room/);assert.equal(engine.children.length,0);
});
test('installed AI stays unloaded until asked, then idle releases the process and a later question securely restarts it',async t=>{
  const engine=fixture(t);assert.equal(engine.model.snapshot().installed,true);assert.equal(engine.model.snapshot().state,'sleeping');assert.equal(engine.children.length,0);
  assert.equal(await engine.model.ask('12 plus15?',[],new AbortController().signal),'27');assert.equal(engine.children.length,1);
  await until(()=>engine.children[0].killed);assert.equal(engine.model.snapshot().state,'sleeping');assert.equal(engine.model.port,null);assert.equal(engine.model.key,null);assert.equal(fs.readFileSync(path.join(engine.directory,'model.gguf'),'utf8'),'x');
  assert.equal(await engine.model.ask('Again?',[],new AbortController().signal),'27');assert.equal(engine.children.length,2);assert.equal(engine.keys.size,2);assert.equal(engine.requests,2);
});
test('the idle timeout and explicit suspend cannot terminate an answer in progress',async t=>{
  const engine=fixture(t,{responseDelay:150,idleMs:25}),answer=engine.model.ask('A slow fixture response',[],new AbortController().signal);
  await until(()=>engine.requests===1);await wait(70);assert.equal(engine.model.suspend(),false);assert.equal(engine.children[0].killed,false);assert.equal(await answer,'27');await until(()=>engine.children[0].killed);
});
test('cancelled requests still release idle resources and disposal cannot restart the engine',async t=>{
  const engine=fixture(t,{responseDelay:300,idleMs:25}),controller=new AbortController(),answer=engine.model.ask('Cancel the fixture response',[],controller.signal);
  const rejected=assert.rejects(answer,/Task cancelled/);await until(()=>engine.requests===1);controller.abort();await rejected;await until(()=>engine.children[0].killed);engine.model.dispose();await assert.rejects(engine.model.start(),/closing/);assert.equal(engine.children.length,1);
});
test('a request cancelled during startup exits before model readiness and a later request can reuse the starting engine',async t=>{
  const engine=fixture(t,{startupDelay:650}),controller=new AbortController();
  const answer=engine.model.ask('Cancel while warming',[],controller.signal);
  const rejected=assert.rejects(answer,/Task cancelled/);
  await until(()=>engine.children.length===1);
  controller.abort();await rejected;
  assert.equal(engine.model.state,'loading');assert.equal(engine.model.active,false);assert.equal(engine.requests,0);
  assert.equal(await engine.model.ask('Use the existing engine',[],new AbortController().signal),'27');
  assert.equal(engine.children.length,1);assert.equal(engine.requests,1);
});
test('spawn failure clears transient AI identity and removes the session key file before a retry',async t=>{
  const engine=fixture(t),spawn=engine.model.spawnProcess;
  engine.model.spawnProcess=()=>{throw Object.assign(new Error('Injected spawn error'),{code:'EACCES'});};
  await assert.rejects(engine.model.start(),/Windows could not open/);
  assert.equal(engine.model.state,'error');assert.equal(engine.model.port,null);assert.equal(engine.model.key,null);
  assert.equal(fs.readdirSync(engine.directory).some(name=>name.endsWith('.key')),false);
  engine.model.spawnProcess=spawn;
  assert.equal(await engine.model.ask('Try again'), '27');
});
