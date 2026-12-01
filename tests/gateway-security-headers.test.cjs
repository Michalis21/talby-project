'use strict';
// SEC-012 (ASVS 5.0 level 1, gateway): security headers on every response, no caching,
// plain errors that never echo internals, and auth required on account routes.
const test=require('node:test'),assert=require('node:assert/strict');
const {Store}=require('../server/store.cjs'),{createServer}=require('../server/http.cjs');
async function serve(t,router={}){const store=new Store(':memory:');t.after(()=>store.close());const server=createServer({store,auth:{configured:()=>false},billing:{},router});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>{server.close(r);server.closeAllConnections();}));return {origin:`http://127.0.0.1:${server.address().port}`,store};}
const EXPECTED={'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-frame-options':'DENY','strict-transport-security':'max-age=31536000'};
// Unknown routes answer 401 before 404, so routes can't be enumerated without signing in.
test('every response carries the security headers, including errors',async t=>{
  const {origin}=await serve(t);
  for(const [path,status] of [['/health',200],['/nope',401],['/v1/account',401]]){
    const res=await fetch(origin+path);assert.equal(res.status,status,path);
    for(const [k,v] of Object.entries(EXPECTED))assert.equal(res.headers.get(k),v,`${path} ${k}`);
    assert.match(res.headers.get('content-security-policy'),/default-src 'none'/);
    assert.match(res.headers.get('permissions-policy'),/microphone=\(\)/);
  }
});
test('account and AI routes refuse missing, malformed and unknown tokens',async t=>{
  const {origin}=await serve(t);
  for(const auth of [undefined,'Bearer short','Basic abc','Bearer '+'a'.repeat(43)]){
    const res=await fetch(origin+'/v1/answer',{method:'POST',headers:{'Content-Type':'application/json',...(auth?{Authorization:auth}:{})},body:'{"text":"hi"}'});
    assert.equal(res.status,401,String(auth));
  }
});
test('unexpected failures answer with a plain message and no stack or internals',async t=>{
  const {origin,store}=await serve(t,{ask:async()=>{throw new Error('db at /srv/secret/path exploded');}});
  const session=store.issue(store.identity('a','a@example.invalid').id);
  const res=await fetch(origin+'/v1/answer',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${session.access}`},body:'{"text":"hi"}'});
  const text=await res.text();assert.equal(res.status,503);
  assert.ok(!/secret|exploded|at \w+ \(/.test(text),text);
});
test('wrong content type and oversized bodies are refused before any work',async t=>{
  const {origin}=await serve(t);
  assert.equal((await fetch(origin+'/auth/exchange',{method:'POST',headers:{'Content-Type':'text/plain'},body:'x'})).status,415);
  assert.equal((await fetch(origin+'/auth/exchange',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:'x'.repeat(200001)})})).status,413);
});
