'use strict';
// Cloud Tolby over HTTP: Premium only, signed in only, read-only jobs, erased with the account.
const test=require('node:test'),assert=require('node:assert/strict');
const {Store}=require('../server/store.cjs'),{createServer}=require('../server/http.cjs'),{TolbyCloud}=require('../server/tolby-cloud.cjs');
async function serve(t){
  const store=new Store(':memory:');t.after(()=>store.close());
  const tolbyCloud=new TolbyCloud({db:store.db,now:store.now,fetchText:async()=>'<p>Price $70</p>'});store.tolbyCloud=tolbyCloud;
  const server=createServer({store,auth:{configured:()=>false},billing:{},router:{},tolbyCloud});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>{server.close(r);server.closeAllConnections();}));
  const id=store.identity('sub-1','a@example.invalid');const user=store.user(id.id||id)||store.db.prepare('SELECT * FROM users').get();
  const {access}=store.issue(user.id);
  const call=(method,path,body,token=access)=>fetch(`http://127.0.0.1:${server.address().port}${path}`,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body)});
  return {store,tolbyCloud,user,call};
}
const job={jobs:[{id:'tv',kind:'watch',url:'https://93.184.216.34/tv',label:'TV',when:{op:'below',value:80},everyMs:3600000}]};
test('signed-out and free accounts cannot use cloud Tolby; Premium can, and only with safe jobs',async t=>{
  const {store,user,call}=await serve(t);
  assert.equal((await call('POST','/v1/tolby/jobs',job,null)).status,401);
  assert.equal((await call('POST','/v1/tolby/jobs',job)).status,402);
  store.db.prepare("UPDATE users SET plan='premium',paid_until=? WHERE id=?").run(store.now()+86400000,user.id);
  assert.equal((await call('POST','/v1/tolby/jobs',job)).status,200);
  assert.equal((await call('POST','/v1/tolby/jobs',{jobs:[{kind:'watch',url:'https://127.0.0.1/'}]})).status,400);
  assert.equal((await call('POST','/v1/tolby/jobs',{jobs:[{kind:'brief',text:'please send an email to everyone'}]})).status,400);
  const inbox=await (await call('GET','/v1/tolby/inbox')).json();assert.deepEqual(inbox,{items:[],jobs:1});
});
test('results wait in the inbox, are acknowledged, exported and erased with the account',async t=>{
  const {store,tolbyCloud,user,call}=await serve(t);
  store.db.prepare("UPDATE users SET plan='premium',paid_until=? WHERE id=?").run(store.now()+86400000,user.id);
  await call('POST','/v1/tolby/jobs',job);tolbyCloud.post(user.id,{title:'TV: price condition met',text:'TV is now $70',why:'A price watch you set'});
  const first=await (await call('GET','/v1/tolby/inbox')).json();assert.equal(first.items.length,1);
  assert.equal(store.exportAccount(user.id).tolbyCloud.inbox.length,1);
  await call('POST','/v1/tolby/inbox/ack',{ids:[first.items[0].id]});assert.equal((await (await call('GET','/v1/tolby/inbox')).json()).items.length,0);
  assert.equal((await call('POST','/v1/tolby/clear',{})).status,200);assert.equal(tolbyCloud.jobs(user.id).length,0);
  await call('POST','/v1/tolby/jobs',job);tolbyCloud.post(user.id,{title:'x',text:'y',why:'z'});
  store.db.prepare('UPDATE users SET subscription=NULL WHERE id=?').run(user.id);
  store.deleteAccount(user.id);assert.equal(store.db.prepare('SELECT count(*) AS n FROM tolby_jobs').get().n,0);assert.equal(store.db.prepare('SELECT count(*) AS n FROM tolby_inbox').get().n,0);
});
