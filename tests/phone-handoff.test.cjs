'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http');
const {createHandoff,homeAddress}=require('../src/core/phone-handoff.cjs');
const call=(url,{method='GET',body,host}={})=>new Promise((resolve,reject)=>{const req=http.request(url,{method,headers:host?{host}:{}},res=>{let text='';res.on('data',d=>text+=d);res.on('end',()=>resolve({status:res.statusCode,text}));});req.on('error',reject);req.end(body);});

test('the phone address is the home Wi-Fi, never a virtual or public one',()=>{
  const at=address=>[{family:'IPv4',internal:false,address}];
  assert.equal(homeAddress({'vEthernet (WSL)':at('172.20.0.1'),Ethernet:at('10.0.0.4'),'Wi-Fi':at('192.168.1.7')}),'192.168.1.7');
  assert.equal(homeAddress({Ethernet:at('81.2.3.4')}),null);
});
test('one key crosses once: a wrong path or name is refused, a bad key can be retried, then it closes',async()=>{
  const got=[],h=createHandoff({address:()=>'127.0.0.1',accept:async key=>{if(key!=='good')throw new Error('That doesn’t look like a Groq key.');got.push(key);}});
  const {url,phase}=await h.start();assert.equal(phase,'waiting');
  assert.equal((await call(url+'x')).status,404);assert.equal((await call(url,{host:'evil.example'})).status,404);
  assert.match((await call(url)).text,/Send to my PC/);assert.equal(h.status().phase,'phone');
  assert.match((await call(url,{method:'POST',body:'key=bad'})).text,/doesn’t look like/);
  assert.match((await call(url,{method:'POST',body:'key=good'})).text,/Done/);
  assert.deepEqual(got,['good']);assert.equal(h.status().phase,'connected');
  await assert.rejects(call(url));
});
test('no home network means no code to scan',async()=>{
  assert.equal((await createHandoff({address:()=>null,accept:async()=>{}}).start()).phase,'no-network');
});
