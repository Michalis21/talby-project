'use strict';
// GDPR access and erasure for gateway accounts: own data only, explicit confirmation, no deletion while still being charged.
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {Store}=require('../server/store.cjs'),{createServer}=require('../server/http.cjs');
async function serve(t,store){const server=createServer({store,auth:{},billing:{},router:{}});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>{server.close(r);server.closeAllConnections();}));return `http://127.0.0.1:${server.address().port}`;}
const json=(token,body)=>({method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(body)});
test('export returns only the signed-in account and never prompts, hashes or tokens',async t=>{
  const store=new Store(':memory:');t.after(()=>store.close());
  const a=store.identity('a','a@example.invalid'),b=store.identity('b','b@example.invalid');
  store.reserve(a,randomUUID(),'secret-prompt-hash',10,100000);store.reserve(b,randomUUID(),'other-hash',10,100000);
  const session=store.issue(a.id),origin=await serve(t,store);
  const res=await fetch(origin+'/v1/account/export',{headers:{Authorization:`Bearer ${session.access}`}});
  assert.equal(res.status,200);assert.match(res.headers.get('content-disposition'),/attachment/);
  const text=await res.text(),data=JSON.parse(text);
  assert.equal(data.account.email,'a@example.invalid');assert.equal(data.requests.length,1);
  for(const leak of ['b@example.invalid','secret-prompt-hash','other-hash',session.access,session.refresh])assert.ok(!text.includes(leak),leak);
  assert.equal((await fetch(origin+'/v1/account/export')).status,401);
});
test('delete needs the exact phrase, removes every row for that user only and ends the session',async t=>{
  const store=new Store(':memory:');t.after(()=>store.close());
  const a=store.identity('a','a@example.invalid'),b=store.identity('b','b@example.invalid');
  store.reserve(a,randomUUID(),'h',10,100000);store.reserve(b,randomUUID(),'h',10,100000);
  const session=store.issue(a.id),other=store.issue(b.id),origin=await serve(t,store);
  assert.equal((await fetch(origin+'/v1/account/delete',json(session.access,{confirm:'yes'}))).status,400);
  assert.ok(store.user(a.id));
  const res=await fetch(origin+'/v1/account/delete',json(session.access,{confirm:'DELETE MY TALBY ACCOUNT'}));
  assert.equal(res.status,200);const body=await res.json();assert.equal(body.deleted,true);assert.equal(body.counts.requests,1);
  assert.equal(store.user(a.id),undefined);
  assert.equal(store.db.prepare('SELECT count(*) AS n FROM requests WHERE user_id=?').get(a.id).n,0);
  assert.equal(store.db.prepare('SELECT count(*) AS n FROM sessions WHERE user_id=?').get(a.id).n,0);
  assert.equal((await fetch(origin+'/v1/account',{headers:{Authorization:`Bearer ${session.access}`}})).status,401);
  assert.ok(store.user(b.id));assert.equal((await fetch(origin+'/v1/account/export',{headers:{Authorization:`Bearer ${other.access}`}})).status,200);
  const again=store.identity('a','a@example.invalid');assert.notEqual(again.id,a.id);
});
test('delete is refused while a paid subscription is still running',()=>{
  const store=new Store(':memory:');try{
    const a=store.identity('a','a@example.invalid');
    store.db.prepare("UPDATE users SET plan='premium',subscription='sub_test',paid_until=? WHERE id=?").run(Date.now()+86400000,a.id);
    assert.throws(()=>store.deleteAccount(a.id),e=>e.status===409||/Cancel Premium/.test(e.message));assert.ok(store.user(a.id));
    store.db.prepare('UPDATE users SET paid_until=? WHERE id=?').run(Date.now()-1000,a.id);
    assert.equal(store.deleteAccount(a.id).deleted,true);
  }finally{store.close();}
});
test('desktop client deletes through the service, then forgets the session on this device',async()=>{
  const {Gateway}=require('../src/core/gateway.cjs');const calls=[];let saved='x';
  const fetcher=async(url,init)=>{calls.push([url,init.method,init.body]);return new Response(JSON.stringify(url.endsWith('/v1/account/delete')?{deleted:true,counts:{}}:{format:'talby-account-export'}),{status:200,headers:{'Content-Type':'application/json'}});};
  const g=Object.assign(Object.create(Gateway.prototype),{origin:'https://gateway.example.invalid',fetcher,session:{access:'a'.repeat(43),refresh:'r',expiresAt:Date.now()+600000},account:{id:'x'},accountGeneration:0,save:async v=>{saved=v;},emit(){}});
  await assert.rejects(()=>g.deleteAccount('yes'),/DELETE MY TALBY ACCOUNT/);assert.equal(calls.length,0);
  assert.equal((await g.exportAccount()).format,'talby-account-export');assert.equal(calls[0][1],'GET');
  assert.deepEqual(await g.deleteAccount('DELETE MY TALBY ACCOUNT'),{deleted:true});
  assert.equal(calls[1][1],'POST');assert.equal(g.session,null);assert.equal(saved,null);
});
