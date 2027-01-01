'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {FreeCloud}=require('../src/core/free-cloud.cjs');
const {createAccounts}=require('../src/core/own-accounts.cjs');
const key=c=>'gsk_'+c.repeat(48);
const ok=()=>Response.json({choices:[{message:{content:'ok'}}]});
async function setup(reply,serial=true){
  const accounts=createAccounts({serial,hedgeMs:5,store:{write:async()=>{}},
    fetcher:url=>url.endsWith('/models')?new Response('{}'):reply()});
  await accounts.connect('groq',key('a'));
  return {accounts,cloud:new FreeCloud({accounts})};
}
test('count each wire request once, including a retry and direct planning',async()=>{
  let n=0;
  const {cloud,accounts}=await setup(()=>++n===1?new Response('',{status:429}):ok());
  assert.equal(await cloud.act([]),'ok');
  assert.equal(cloud.snapshot().used,2);
  await accounts.act([]);
  assert.equal(cloud.snapshot().used,n);
  assert.equal(n,3);
});
test('late rejection cannot remove or retry with a replacement credential',async()=>{
  const deferred=Promise.withResolvers();
  const {cloud,accounts}=await setup(()=>deferred.promise);
  const old=cloud.act([]);
  await accounts.connect('groq',key('b'));
  deferred.resolve(new Response('',{status:401}));
  await assert.rejects(old);
  assert.equal(accounts.key('groq'),key('b'));
  assert.equal(cloud.snapshot().used,1);
});
test('stop even if transport ignores abort and prevent delayed races',async()=>{
  const {cloud}=await setup(()=>new Promise(()=>{}),false);
  const c=new AbortController();
  const task=cloud.act([],{},c.signal);
  c.abort();
  await assert.rejects(task,/cancelled/i);
  await new Promise(resolve=>setTimeout(resolve,30));
  await assert.rejects(cloud.act([],{},c.signal));
  assert.equal(cloud.snapshot().used,1);
});
test('a failed plan validator releases the busy state',async()=>{
  const {cloud}=await setup(ok);
  await assert.rejects(cloud.act(Object.assign([],{usable(){throw Error('invalid')}})));
  assert.equal(await cloud.act([]),'ok');
});
