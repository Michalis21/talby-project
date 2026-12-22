'use strict';
// What does the keyless endpoint really allow? Short made-up prompts only. Prints status, limit headers and error text.
const BASE='https://oai.endpoints.kepler.ai.cloud.ovh.net/v1';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const started=Date.now();
async function ask(label,model,length){
  const content='Reply with the word ok. '+'x '.repeat(Math.max(0,Math.floor((length-24)/2)));
  try{
    const r=await fetch(BASE+'/chat/completions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model,max_tokens:20,messages:[{role:'user',content}]}),signal:AbortSignal.timeout(60000)});
    const headers=[...r.headers].filter(([k])=>/limit|retry|remaining|reset|quota/i.test(k)).map(([k,v])=>`${k}=${v}`).join(' ');
    const body=(await r.text()).replace(/\s+/g,' ').slice(0,r.ok?80:300);
    console.log(`+${Math.round((Date.now()-started)/1000)}s  ${label}  ${model}  ${content.length} chars  HTTP ${r.status}  ${headers}  ${body}`);
  }catch(error){console.log(`${label}  ${model}  ${error.message}`);}
}
(async()=>{
  for(const i of [1,2,3])await ask('burst '+i,'gpt-oss-120b',100);
  await ask('other model','Mistral-Small-3.2-24B-Instruct-2506',100);
  await ask('third model','Qwen3.5-9B',100);
  await sleep(65000);await ask('after 65 s','gpt-oss-120b',100);
  await sleep(35000);await ask('long prompt','gpt-oss-20b',1500);
  await sleep(35000);await ask('long prompt','Mistral-Small-3.2-24B-Instruct-2506',1500);
  await sleep(35000);await ask('long prompt','Qwen3.8-27B',1500);
  await sleep(35000);await ask('at the limit','Qwen3.8-27B',990);
  await sleep(120000);await ask('after 2 min','gpt-oss-120b',1500);
})();
