const test=require('node:test'),assert=require('node:assert/strict');
const w=require('../src/core/went-online.cjs');
const {parseIntent}=require('../src/core/intent.cjs');
const {keptLocal}=require('../src/core/transparency.cjs');
test('only server names are kept, for today only, and nothing on this PC',()=>{
  const now=Date.parse('2026-12-22T10:00:00');
  let log=w.record(undefined,'https://www.api.open-meteo.com/v1/forecast?latitude=37.9&q=secret',now);
  log=w.record(log,'https://api.open-meteo.com/v1/x',now);
  for(const local of ['http://127.0.0.1:8080/v1/models','http://localhost:11434','talby://report/1','file:///c:/a.txt','not a url'])assert.equal(w.record(log,local,now),log);
  assert.doesNotMatch(JSON.stringify(log),/secret|latitude|forecast/);
  assert.match(w.lines(log,now),/contacted one server:\n• api\.open-meteo\.com \(weather\), 2 times/);
  assert.match(w.lines(log,now+86400000),/hasn’t contacted any server/);
  assert.equal(w.clean(log,now+86400000),null);assert.deepEqual(w.clean(log,now),log);
});
test('it hears Node’s own requests',async()=>{
  const http=require('node:http'),dc=require('node:diagnostics_channel');const heard=[];
  w.watch(url=>heard.push(url),{diagnostics:dc});
  const server=http.createServer((q,r)=>r.end('ok'));await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const url=`http://127.0.0.1:${server.address().port}/`;
  await (await fetch(url,{headers:{connection:'close'}})).text();
  await new Promise(r=>http.get(url,{agent:false},res=>res.resume().on('end',r)));
  server.close();
  assert.equal(heard.filter(u=>u.startsWith('http://127.0.0.1')).length,2,heard.join(' '));
});
test('“What left my PC?” is answered here, and a web lookup is not counted as staying on the PC',()=>{
  for(const q of ['What left my PC today?','What went online today?','Who did Talby contact today?','What did you send?'])assert.deepEqual(parseIntent(q),{type:'help',topic:'kept-local'},q);
  const now=Date.now(),m=route=>({role:'assistant',kind:'ai',route,time:now});
  assert.match(keptLocal([{messages:[m('local'),m('web'),m('cloud'),m('pc')]}],now),/4 requests answered, 2 of them on this PC.*1 request looked something up online.*1 question went to a cloud AI/);
});
