// The server entry for the Metis relay; all of its behaviour is in core.mjs.
import {handle} from './core.mjs';
const state={turn:Math.floor(Math.random()*1000),resting:new Map<string,number>()};
const url=Deno.env.get('SUPABASE_URL')!,service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const rpc=async(name:string,args:unknown)=>{
  const r=await fetch(`${url}/rest/v1/rpc/${name}`,{method:'POST',headers:{'Content-Type':'application/json',apikey:service,Authorization:'Bearer '+service},body:JSON.stringify(args)});
  if(!r.ok)throw new Error('quota '+r.status);
  return r.status===204?null:r.json();
};
const quota={
  take:(device:string,ip:string,pool:number)=>rpc('metis_take',{device,ip,pool}),
  give:(device:string,ip:string)=>rpc('metis_give',{device,ip}),
};
Deno.serve(async req=>{
  try{
    const text=req.method==='POST'?await req.text():'';
    if(text.length>40000)return Response.json({error:'request'},{status:413});
    let body=null;try{body=JSON.parse(text);}catch{}
    const ip=(req.headers.get('x-forwarded-for')||'').split(',')[0].trim()||'unknown';
    const out=await handle({method:req.method,body,ip,env:(k:string)=>Deno.env.get(k),quota,state,fetcher:fetch});
    return Response.json(out.json,{status:out.status});
  }catch{return Response.json({error:'busy'},{status:503});}
});
