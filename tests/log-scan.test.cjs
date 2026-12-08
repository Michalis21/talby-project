'use strict';
// SEC-010: a day of gateway use, scanned. Sign-in refresh, answers, plans, a provider
// failure that echoes the prompt, malformed and unauthorised requests, export, sign-out
// and account deletion all run with planted canaries in prompts, emails and tokens.
// Everything the process writes to the console, stdout or stderr is captured, and no
// canary may appear in it.
const test=require('node:test'),assert=require('node:assert/strict');
const {Store}=require('../server/store.cjs'),{createServer}=require('../server/http.cjs');

const PROMPT='CANARY-PROMPT-q7v2 my bank PIN is 4417';
const EMAIL='canary.person.k3@example.invalid';
const CANARIES=[PROMPT,'CANARY-PROMPT','4417',EMAIL,'canary.person'];

function capture(){
  const out=[];const saved={};
  for(const k of ['log','info','warn','error','debug'])saved[k]=console[k],console[k]=(...a)=>{out.push(a.map(v=>typeof v==='string'?v:JSON.stringify(v,(key,val)=>val instanceof Error?{message:val.message,stack:val.stack}:val)).join(' '));};
  const so=process.stdout.write,se=process.stderr.write;
  process.stdout.write=function(chunk,...rest){out.push(String(chunk));return true;};
  process.stderr.write=function(chunk,...rest){out.push(String(chunk));return true;};
  return {out,restore(){Object.assign(console,saved);process.stdout.write=so;process.stderr.write=se;}};
}

test('a day of gateway use logs no prompts, emails or tokens',async t=>{
  const store=new Store(':memory:');t.after(()=>store.close());
  const router={
    ask:async(user,body)=>{if(String(body?.text||'').includes('fail'))throw new Error('provider rejected: '+body.text);return {answer:'ok',route:'cloud'};},
    plan:async(user,body)=>{throw new Error('planner choked on '+JSON.stringify(body));},
  };
  const server=createServer({store,auth:{configured:()=>false},billing:{},router});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  t.after(()=>new Promise(r=>{server.close(r);server.closeAllConnections();}));
  const origin=`http://127.0.0.1:${server.address().port}`;
  const session=store.issue(store.identity('sub-canary',EMAIL).id);
  const tokens=[session.access,session.refresh].filter(Boolean);
  const post=(path,body,auth=session.access)=>fetch(origin+path,{method:'POST',headers:{'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+auth}:{})},body:typeof body==='string'?body:JSON.stringify(body)}).then(r=>r.text());
  const cap=capture();
  try{
    for(let i=0;i<20;i++)await post('/v1/answer',{text:PROMPT+' question '+i,history:[{role:'user',text:PROMPT}]});
    await post('/v1/answer',{text:'please fail '+PROMPT});
    await post('/v1/plan',{text:PROMPT});
    await post('/v1/answer','{"text":"'+PROMPT+'" broken json');
    await post('/v1/answer',{text:PROMPT},'a'.repeat(43));
    await post('/v1/answer',{text:PROMPT},null);
    if(session.refresh)await post('/auth/refresh',{refresh:session.refresh},null);
    await post('/auth/refresh',{refresh:'CANARY-PROMPT-refresh'},null);
    await fetch(origin+'/v1/account/export',{headers:{Authorization:'Bearer '+session.access}}).then(r=>r.text());
    await post('/v1/account/delete',{confirm:'no '+EMAIL});
    await post('/v1/logout',{});
  }finally{cap.restore();}
  const logged=cap.out.join('\n');
  assert.match(logged,/request_failed/,'the failures were logged, so the capture works');
  for(const secret of [...CANARIES,...tokens])assert.ok(!logged.includes(secret),`log contains ${secret.slice(0,12)}…:\n${logged.slice(0,2000)}`);
});
