const test=require('node:test'),assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {TolbyCloud,LIMITS,privateAddress,assertPublicHttps,fetchPublicText}=require('../server/tolby-cloud.cjs');
const pub=async()=>[{address:'93.184.216.34'}];
const make=(over={})=>{let t=1e12;const clock={t};const c=new TolbyCloud({db:new DatabaseSync(':memory:'),now:()=>clock.t,...over});return {c,clock};};
test('private, loopback, link-local and metadata addresses are refused',()=>{
  for(const ip of ['127.0.0.1','10.1.2.3','192.168.0.5','172.20.0.1','169.254.169.254','100.64.0.1','0.0.0.0','::1','fd00::1','fe80::1','::ffff:127.0.0.1','224.0.0.1'])assert.equal(privateAddress(ip),true,ip);
  for(const ip of ['93.184.216.34','8.8.8.8','2606:4700::1111'])assert.equal(privateAddress(ip),false,ip);
});
test('only plain public https addresses pass',async()=>{
  await assertPublicHttps('https://example.com/price',pub);
  for(const bad of ['http://example.com','https://user:pw@example.com','https://example.com:8443/','https://127.0.0.1/','https://localhost/','https://printer.local/','ftp://example.com','nonsense'])await assert.rejects(()=>assertPublicHttps(bad,pub),bad);
  await assert.rejects(()=>assertPublicHttps('https://evil.example/',async()=>[{address:'10.0.0.8'}]),/not a public website/);
  await assert.rejects(()=>assertPublicHttps('https://evil.example/',async()=>[{address:'93.184.216.34'},{address:'127.0.0.1'}]),/not a public website/);
});
test('a redirect to a private address is stopped, a public page is read',async()=>{
  const redirect=async()=>({status:302,headers:{get:k=>k==='location'?'https://127.0.0.1/admin':null}});
  await assert.rejects(()=>fetchPublicText('https://example.com/',{fetchImpl:redirect,lookup:pub}),/not a public website/);
  const ok=async()=>({status:200,ok:true,headers:{get:()=>'text/html'},text:async()=>'<p>Price $79</p>'});
  assert.match(await fetchPublicText('https://example.com/',{fetchImpl:ok,lookup:pub}),/Price \$79/);
  const big=async()=>({status:200,ok:true,headers:{get:()=>'image/png'},text:async()=>'x'});
  await assert.rejects(()=>fetchPublicText('https://example.com/',{fetchImpl:big,lookup:pub}),/not text/);
});
test('jobs are validated and replaced as a set',async()=>{
  const {c}=make();
  const lookupBad=await c.setJobs('u1',[]).then(()=>true);assert.ok(lookupBad);
  await assert.rejects(()=>c.setJobs('u1',[{kind:'watch',url:'https://127.0.0.1/'}]));
  await assert.rejects(()=>c.setJobs('u1',[{kind:'brief',text:'send an email to my boss'}]),/never sends/);
  await assert.rejects(()=>c.setJobs('u1',[{kind:'shell',cmd:'rm -rf /'}]),/page watches and brief/);
  await assert.rejects(()=>c.setJobs('u1',Array.from({length:9},(_,i)=>({id:'a'+i,kind:'brief',text:'what is the weather'}))),/At most 8/);
  assert.equal(c.jobs('u1').length,0);
});
test('a price watch tells once when the condition starts to hold, only while Premium',async()=>{
  let page='<p>Now $95</p>';const {c,clock}=make({fetchText:async()=>page});
  // bypass DNS in validation by stubbing the public check through a public literal address
  await c.setJobs('u1',[{id:'tv',kind:'watch',url:'https://93.184.216.34/tv',label:'TV',when:{op:'below',value:80},everyMs:3600000}]);
  clock.t+=61000;await c.tick();assert.equal(c.inbox('u1').length,0);
  page='<p>Now $79</p>';clock.t+=3600000;await c.tick();assert.equal(c.inbox('u1').length,1);assert.match(c.inbox('u1')[0].text,/\$79/);
  clock.t+=3600000;await c.tick();assert.equal(c.inbox('u1').length,1,'no repeat while the condition keeps holding');
  page='<p>Now $85</p>';clock.t+=3600000;await c.tick();page='<p>Now $70</p>';clock.t+=3600000;await c.tick();assert.equal(c.inbox('u1').length,2);
  const free=make({fetchText:async()=>page});await free.c.setJobs('u2',[{id:'tv',kind:'watch',url:'https://93.184.216.34/tv',when:{op:'below',value:80},everyMs:3600000}]);free.clock.t+=61000;await free.c.tick(()=>false);assert.equal(free.c.inbox('u2').length,0);
});
test('a page watch posts what was added, and a failing site backs off',async()=>{
  let page='<p>Open Monday. Closed Sunday.</p>',fail=false;const {c,clock}=make({fetchText:async()=>{if(fail)throw new Error('down');return page;}});
  await c.setJobs('u1',[{id:'shop',kind:'watch',url:'https://93.184.216.34/',label:'Shop',everyMs:3600000}]);
  clock.t+=61000;await c.tick();page='<p>Open Monday. Closed Sunday. Sale starts Friday.</p>';clock.t+=3600000;await c.tick();
  const [item]=c.inbox('u1');assert.match(item.text,/Sale starts Friday/);assert.equal(item.why,'A page watch you set; checked while your PC was off.');
  fail=true;clock.t+=3600000;await c.tick();const row=c.jobs('u1')[0];assert.ok(row.next-clock.t>=7200000,'backs off after a failure');
});
test('inbox is capped, can be acknowledged, exported and purged',async()=>{
  const {c,clock}=make();for(let i=0;i<70;i++){clock.t+=1000;c.post('u1',{title:'t'+i,text:'x'.repeat(900),why:'w'});}
  assert.equal(c.inbox('u1').length,LIMITS.inbox);assert.equal(c.inbox('u1')[0].text.length,600);
  const ids=c.inbox('u1').slice(0,2).map(x=>x.id);c.ack('u1',ids);assert.equal(c.inbox('u1').length,LIMITS.inbox-2);
  assert.equal(c.exportData('u1').inbox.length,LIMITS.inbox);assert.equal(c.inbox('u2').length,0);
  assert.deepEqual(c.purge('u1').inbox,LIMITS.inbox);assert.equal(c.inbox('u1',{unseenOnly:false}).length,0);
});
test('a brief runs through the injected answer function and never without one',async()=>{
  const none=make();await none.c.setJobs('u1',[{id:'b',kind:'brief',text:'What is on the news today?'}]);none.clock.t+=61000;await none.c.tick();assert.equal(none.c.inbox('u1').length,0);
  const calls=[];const {c,clock}=make({answer:async(u,q)=>{calls.push([u,q]);return 'Here is your brief.';}});
  await c.setJobs('u1',[{id:'b',kind:'brief',text:'What is on the news today?'}]);clock.t+=61000;await c.tick();
  assert.equal(calls.length,1);assert.equal(c.inbox('u1')[0].text,'Here is your brief.');
});
test('a phrase watch tells once, with the sentence, while the PC is off',async()=>{
  let page='<p>Sold out for now.</p>';const {c,clock}=make({fetchText:async()=>page});
  await c.setJobs('u1',[{id:'k',kind:'watch',url:'https://93.184.216.34/k',label:'Kettle',when:{op:'mentions',text:'back in stock'},everyMs:3600000}]);
  clock.t+=61000;await c.tick();assert.equal(c.inbox('u1').length,0);
  page='<p>The kettle is back in stock today.</p>';clock.t+=3600000;await c.tick();
  assert.equal(c.inbox('u1').length,1);assert.match(c.inbox('u1')[0].text,/back in stock today/);
  clock.t+=3600000;await c.tick();assert.equal(c.inbox('u1').length,1,'no repeat while it stays');
});
test('a cloud brief is answered through the router only for a paid Premium user, and never leaks the router text format',async()=>{
  const {briefAnswerFor}=require('../server/tolby-cloud.cjs');
  const calls=[];const router={ask:async(user,args)=>{calls.push(args);return {answer:'Bring an umbrella.\n\nIt rains.'};}};
  const users={p:{plan:'premium',paid_until:2e12},f:{plan:'free',paid_until:0},x:{plan:'premium',paid_until:1}};
  const answer=briefAnswerFor({store:{now:()=>1e12,user:id=>users[id]},router});
  assert.equal(await answer('p','Weather in Athens today?'),'Bring an umbrella. It rains.');
  assert.match(calls[0].text,/cannot see the person/);assert.match(calls[0].text,/Weather in Athens today\?$/);
  assert.equal(await answer('f','x'),'');assert.equal(await answer('x','x'),'');assert.equal(await answer('nobody','x'),'');assert.equal(calls.length,1);
});
test('with an answer function wired, a due brief job posts the answer to the inbox',async()=>{
  const {c,clock}=make({answer:async()=> 'Bring an umbrella.'});
  await c.setJobs('u1',[{id:'b',kind:'brief',text:'Weather in Athens today?',label:'Morning brief',everyMs:20*3600000}]);
  clock.t+=61000;await c.tick();assert.equal(c.inbox('u1').length,1);assert.match(c.inbox('u1')[0].text,/umbrella/);
});
