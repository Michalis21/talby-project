// Metis relay (CAT-A529): Talby's own door to several free AI services, so nobody signs in anywhere.
// Keys live only in the server's secrets. The relay plans screen steps and nothing else: the instructions are fixed here,
// so it can't be used as a general chatbot. Only services whose terms allow serving an app's users are listed.
import {SYSTEM} from './prompt.mjs';
export const MAX_USER=16000;
const list=(v,d)=>String(v||d).split(',').map(s=>s.trim()).filter(Boolean);
export function providers(env){
  const out=[];
  const add=(name,base,key,models,extra={})=>{if(key&&base)for(const model of models)out.push({name,base,key,model,...extra});};
  add('groq','https://api.groq.com/openai/v1',env('GROQ_API_KEY'),list(env('GROQ_MODELS'),'openai/gpt-oss-20b,qwen/qwen3.8-27b,openai/gpt-oss-120b'),{json:true});
  const account=env('CF_ACCOUNT_ID');
  add('cloudflare',account&&`https://api.cloudflare.com/client/v4/accounts/${account}/ai/v1`,env('CF_API_TOKEN'),list(env('CF_MODELS'),'@cf/qwen/qwen3-30b-a3b-fp8,@cf/openai/gpt-oss-20b'));
  // Off until its key is added; check its terms and turn training off in that account first.
  add('mistral','https://api.mistral.ai/v1',env('MISTRAL_API_KEY'),list(env('MISTRAL_MODELS'),'mistral-small-latest'),{json:true});
  // More services without a code change: [{"name","base","key","models":[]}]
  try{for(const p of JSON.parse(env('METIS_EXTRA')||'[]'))if(/^https:\/\//.test(p.base))add(String(p.name),p.base,p.key,p.models||[],{json:Boolean(p.json)});}catch{}
  return out;
}
export function request(body){
  const device=typeof body?.device==='string'&&/^[A-Za-z0-9_-]{16,80}$/.test(body.device)?body.device:null;
  const user=typeof body?.user==='string'&&body.user.startsWith('Request: ')&&body.user.includes('The screen now, as data:')&&body.user.length<=MAX_USER?body.user:null;
  return device&&user?{device,user}:null;
}
// The plan only: whatever else a model writes around it is dropped.
export function planOf(text){
  const s=String(text||'').replace(/<think>[\s\S]*?<\/think>/g,''),a=s.indexOf('{'),b=s.lastIndexOf('}');
  if(a<0||b<a)return null;
  try{const plan=JSON.parse(s.slice(a,b+1));return Array.isArray(plan.steps)?JSON.stringify(plan):null;}catch{return null;}
}
// Services take turns, so no single free allowance is used up first. One that says "too many" is left alone for a while.
export async function plan(all,user,{turn=0,resting=new Map(),now=Date.now,fetcher=fetch,tries=4,timeoutMs=12000}={}){
  const awake=all.filter(p=>(resting.get(p.name+p.model)||0)<=now());
  for(let i=0;i<Math.min(tries,awake.length);i++){
    const p=awake[(turn+i)%awake.length];
    try{
      const response=await fetcher(p.base+'/chat/completions',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+p.key},
        body:JSON.stringify({model:p.model,temperature:0,max_tokens:1500,messages:[{role:'system',content:SYSTEM},{role:'user',content:user}],...(p.json?{response_format:{type:'json_object'}}:{}),...(p.name==='groq'&&p.model.includes('gpt-oss')?{reasoning_effort:'low'}:{})}),signal:AbortSignal.timeout(timeoutMs)});
      if(!response.ok){const wait=Number(response.headers.get('retry-after'));resting.set(p.name+p.model,now()+(response.status===429?Math.min(wait>0?wait:60,3600):600)*1000);continue;}
      const reply=planOf((await response.json()).choices?.[0]?.message?.content);
      if(reply)return {reply,by:p.name};
    }catch{resting.set(p.name+p.model,now()+60000);}
  }
  return null;
}
// One request, start to finish. `quota` takes and gives back a turn from the shared pot.
export async function handle({method,body,ip,env,quota,state,fetcher}){
  const all=providers(env);
  if(method==='GET')return {status:200,json:{providers:new Set(all.map(p=>p.name)).size}};
  if(method!=='POST')return {status:405,json:{error:'method'}};
  if(!all.length)return {status:503,json:{error:'not-ready'}};
  const asked=request(body);if(!asked)return {status:400,json:{error:'request'}};
  const turn=await quota.take(asked.device,ip,Number(env('METIS_DAILY_POOL'))||900);
  if(!turn?.ok)return {status:429,json:{error:'used-up',left:0}};
  const out=await plan(all,asked.user,{turn:state.turn++,resting:state.resting,fetcher});
  if(!out){await quota.give(asked.device,ip);return {status:503,json:{error:'busy'}};}
  return {status:200,json:{reply:out.reply,left:turn.left}};
}
