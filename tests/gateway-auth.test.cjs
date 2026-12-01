'use strict';
// SEC-012 / ASVS V6, V7, V10: Google sign-in with PKCE, loopback-only return,
// single-use codes, refresh rotation and reuse detection. Google is faked.
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {Store}=require('../server/store.cjs'),{Auth}=require('../server/auth.cjs');
const b64=()=>crypto.randomBytes(32).toString('base64url');
function setup(t,claims={}){
  const store=new Store(':memory:');t.after(()=>store.close());
  let lastNonce;const auth=new Auth({store,origin:'https://gw.example.invalid',clientId:'cid',clientSecret:'csecret',
    fetcher:async()=>({ok:true,json:async()=>({id_token:'idt'})}),
    verifyIdentity:async()=>({sub:'123',email:'a@example.invalid',email_verified:true,nonce:lastNonce,...claims})});
  const start=(redirect='http://127.0.0.1:5123/callback')=>{const verifier=b64()+'x',challenge=crypto.createHash('sha256').update(verifier).digest('base64url'),desktopState=b64();const {url}=auth.start({redirect,challenge,state:desktopState});const u=new URL(url);lastNonce=u.searchParams.get('nonce');return {u,verifier,desktopState};};
  return {store,auth,start};
}
test('full sign-in: PKCE to Google, desktop state returned, code works once',async t=>{
  const {auth,start}=setup(t);const {u,verifier,desktopState}=start();
  assert.equal(u.origin,'https://accounts.google.com');assert.equal(u.searchParams.get('code_challenge_method'),'S256');
  assert.equal(u.searchParams.get('redirect_uri'),'https://gw.example.invalid/auth/callback');
  const back=new URL(await auth.callback({state:u.searchParams.get('state'),code:'g'}));
  assert.equal(back.origin,'http://127.0.0.1:5123');assert.equal(back.searchParams.get('state'),desktopState);
  const code=back.searchParams.get('code');const session=auth.exchange({code,verifier});
  assert.match(session.access,/^[A-Za-z0-9_-]{43}$/);
  assert.throws(()=>auth.exchange({code,verifier}),/expired/i,'desktop code is single use');
  await assert.rejects(auth.callback({state:u.searchParams.get('state'),code:'g'}),/expired/i,'state is single use');
});
test('wrong PKCE verifier is refused',async t=>{
  const {auth,start}=setup(t);const {u}=start();
  const code=new URL(await auth.callback({state:u.searchParams.get('state'),code:'g'})).searchParams.get('code');
  assert.throws(()=>auth.exchange({code,verifier:b64()+'y'}),/verification failed/i);
});
test('only a loopback callback on 127.0.0.1 is accepted as the return address',t=>{
  const {start}=setup(t);
  for(const bad of ['https://evil.example/callback','http://localhost:5123/callback','http://127.0.0.1/callback','http://127.0.0.1:5123/other','http://127.0.0.1:5123/callback?x=1','http://u:p@127.0.0.1:5123/callback'])
    assert.throws(()=>start(bad),/return address/i,bad);
});
test('unverified email or a wrong nonce never signs in',async t=>{
  for(const claims of [{email_verified:false},{nonce:'other'}]){
    const {auth,start}=setup(t,claims);const {u}=start();
    await assert.rejects(auth.callback({state:u.searchParams.get('state'),code:'g'}),/could not be verified/i);
  }
});
test('refresh rotates tokens and reusing an old refresh token ends the whole session',t=>{
  const store=new Store(':memory:');t.after(()=>store.close());
  const user=store.identity('s','a@example.invalid');const first=store.issue(user.id);
  const second=store.refresh(first.refresh);assert.ok(second.access&&second.access!==first.access);
  assert.throws(()=>store.authenticate(first.access),'old access token stops working after refresh');
  assert.deepEqual(store.refresh(first.refresh),{invalid:true},'reuse is refused');
  assert.throws(()=>store.authenticate(second.access),'reuse ends the newer session too');
  assert.deepEqual(store.refresh(second.refresh),{invalid:true});
});
test('tokens are stored only as hashes',t=>{
  const store=new Store(':memory:');t.after(()=>store.close());
  const s=store.issue(store.identity('s','a@example.invalid').id);
  const dump=JSON.stringify(store.db.prepare('SELECT * FROM sessions').all());
  assert.ok(!dump.includes(s.access)&&!dump.includes(s.refresh));
});
