'use strict';
const http=require('node:http');
const {isIP}=require('node:net');
const {PublicError,fail}=require('./policy.cjs');
const {requireAdmin,adminAsset}=require('./admin.cjs');
const {prefix:previewPrefix}=require('./preview-billing.cjs');
const authLimits=new Map([
  ['POST /auth/start',30],
  ['GET /auth/callback',60],
  ['POST /auth/exchange',60],
  ['POST /auth/refresh',60],
  ['GET /v1/account/export',20],
  ['POST /v1/account/delete',10],
]);
async function read(req,raw=false){
  if(!raw&&!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))fail(415,'content','Send a JSON request.');
  const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>(raw?1000000:100000))fail(413,'size','Request is too large.');chunks.push(chunk);}
  const buffer=Buffer.concat(chunks);if(raw)return buffer;try{const data=JSON.parse(buffer.toString('utf8'));if(!data||Array.isArray(data)||typeof data!=='object')throw new Error();return data;}catch{fail(400,'json','Invalid JSON request.');}
}
// Recent turns from the desktop, bounded here and again by the plan's input limit.
function conversation(value){
  if(value===undefined||value===null)return [];
  if(!Array.isArray(value)||value.length>24||value.some(t=>!t||!['user','assistant'].includes(t.role)||typeof t.text!=='string'||t.text.length>20000))fail(400,'history','Invalid conversation history.');
  return value.map(t=>({role:t.role,text:t.text}));
}
function createServer({store,auth,billing,router,stripe,webhookSecret,adminToken,trustLoopbackProxy=false,previewBilling=null,tolbyCloud=null}){
  const server=http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
    res.setHeader('X-Frame-Options','DENY');
    // Also set by the Caddy front end; repeated here so a proxy misconfiguration can't drop it. Browsers ignore it over plain http.
    res.setHeader('Strict-Transport-Security','max-age=31536000');
    res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
    const send=(status,data)=>{if(res.destroyed)return;res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));};
    const page=text=>{res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8'});res.end(text);};
    try{
      const url=new URL(req.url,'http://localhost'),route=`${req.method} ${url.pathname}`;
      if(route==='GET /health')return send(200,{ok:true,service:'talby-gateway'});
      if(route==='GET /health/signin'){
        const configured=!previewBilling&&auth.configured();
        return send(configured?200:503,{service:'talby-gateway',googleClientConfigured:configured});
      }
      if(route==='POST /webhooks/stripe'){
        if(!stripe||!webhookSecret)fail(503,'billing','Billing unavailable.');const raw=await read(req,true);let event;
        try{event=stripe.webhooks.constructEvent(raw,req.headers['stripe-signature'],webhookSecret);}catch{fail(400,'signature','Invalid payment signature.');}
        await billing.event(event);return send(200,{received:true});
      }
      const peer=req.socket.remoteAddress;
      const forwarded=req.headers['x-talby-client-ip'];
      const clientIp=trustLoopbackProxy&&['127.0.0.1','::1','::ffff:127.0.0.1'].includes(peer)&&typeof forwarded==='string'&&isIP(forwarded)?forwarded:peer;
      store.limit(`ip:${clientIp}`,180,60000);
      if(route==='GET /billing/return')return page(previewBilling?'Return to Talby and refresh your account. Verified sandbox invoices update the test subscription.':'Return to Talby and refresh your account. Premium activates only after payment is verified. You can manage or cancel your subscription from Account & plan.');
      if(previewBilling){
        if(!url.pathname.startsWith(previewPrefix+'/'))fail(404,'route','Not found.');
        return await previewBilling(req,url,send,()=>read(req));
      }
      const authLimit=authLimits.get(route);
      if(authLimit)store.limit(`auth:${route}:${clientIp}`,authLimit,60000);
      if(req.method==='GET'&&adminAsset(url.pathname,res))return;
      if(route==='GET /admin/api/financials'){requireAdmin(req.headers.authorization,adminToken);return send(200,store.financials());}
      if(route==='POST /auth/start')return send(200,auth.start(await read(req)));
      if(route==='GET /auth/callback'){const location=await auth.callback(Object.fromEntries(url.searchParams));res.writeHead(302,{Location:location});return res.end();}
      if(route==='POST /auth/exchange')return send(200,auth.exchange(await read(req)));
      if(route==='POST /auth/refresh'){const data=store.refresh((await read(req)).refresh);if(data.invalid)fail(401,'auth','Your session expired. Sign in again.');return send(200,data);}
      const bearer=req.headers.authorization?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1],user=store.authenticate(bearer);
      // Tolby while your PC is off: Premium only, opt-in, read-only jobs (server/tolby-cloud.cjs).
      if(route.startsWith('POST /v1/tolby/')||route.startsWith('GET /v1/tolby/')){
        if(!tolbyCloud)fail(404,'route','Not found.');
        const premium=user.plan==='premium'&&user.paid_until>store.now();
        if(route==='POST /v1/tolby/clear'){await read(req);return send(200,tolbyCloud.purge(user.id));}
        if(!premium)fail(402,'premium','Tolby while your PC is off is part of Premium.');
        if(route==='POST /v1/tolby/jobs'){const body=await read(req);return send(200,await tolbyCloud.setJobs(user.id,body?.jobs));}
        if(route==='GET /v1/tolby/inbox')return send(200,{items:tolbyCloud.inbox(user.id),jobs:tolbyCloud.jobs(user.id).length});
        if(route==='POST /v1/tolby/inbox/ack'){const body=await read(req);return send(200,tolbyCloud.ack(user.id,body?.ids));}
      }
      if(route==='GET /v1/account'){
        const {costMicro,budgetMicro,...usage}=store.usage(user);
        // A payment-provider outage must not sign people out or hide their AI allowance.
        const catalog=await Promise.resolve().then(()=>billing.catalog()).catch(()=>({available:false,temporarilyUnavailable:true}));
        return send(200,{id:user.id,email:user.email,usage,catalog,plans:router.planOffers?.(),models:router.availableModels?.(user)??[]});
      }
      if(route==='GET /v1/account/export'){res.setHeader('Content-Disposition','attachment; filename="talby-account-export.json"');return send(200,store.exportAccount(user.id));}
      if(route==='POST /v1/account/delete'){const body=await read(req);if(body.confirm!=='DELETE MY TALBY ACCOUNT')fail(400,'confirm','Type DELETE MY TALBY ACCOUNT to confirm.');return send(200,store.deleteAccount(user.id));}
      if(route==='POST /v1/logout'){store.logout(bearer);return send(200,{ok:true});}
      if(route==='POST /v1/checkout'){const body=await read(req);return send(200,await billing.checkout(user,{interval:body?.interval==='year'?'year':'month'}));}
      if(route==='POST /v1/portal'){await read(req);return send(200,await billing.portal(user));}
      if(route==='POST /v1/answer'){
        const data=await read(req),abort=new AbortController();res.on('close',()=>{if(!res.writableEnded)abort.abort();});
        // Streaming: newline-delimited JSON. Headers go out with the first words, so
        // any failure before that is still an ordinary JSON error with its status.
        let streaming=false;
        const onDelta=data.stream===true?text=>{
          if(res.destroyed)return;
          if(!streaming){streaming=true;res.writeHead(200,{'Content-Type':'application/x-ndjson; charset=utf-8','X-Accel-Buffering':'no'});}
          res.write(JSON.stringify({type:'delta',text})+'\n');
        }:null;
        try{
          const result=await router.ask(user,{text:data.text,id:data.id,signal:abort.signal,correlationId:data.correlationId,sessionId:data.sessionId,onDelta,requirements:{minimumQuality:data.quality,inputMode:data.inputMode,mode:data.mode,route:data.route,history:conversation(data.history)}});delete result.usage.costMicro;delete result.usage.budgetMicro;
          if(!streaming)return send(200,result);
          return res.end(JSON.stringify({type:'done',...result})+'\n');
        }catch(error){
          if(!streaming)throw error;
          const known=error instanceof PublicError;
          return res.end(JSON.stringify({type:'error',error:known?error.message:'Talby could not finish this answer.',code:known?error.code:'unavailable'})+'\n');
        }
      }
      if(route==='POST /v1/plan'){
        const data=await read(req),abort=new AbortController();res.on('close',()=>{if(!res.writableEnded)abort.abort();});
        const result=await router.plan(user,{text:data.text,id:data.id,signal:abort.signal,correlationId:data.correlationId,sessionId:data.sessionId,catalog:data.catalog,types:data.types,requirements:{mode:data.mode,route:data.route}});
        delete result.usage.costMicro;delete result.usage.budgetMicro;return send(200,{plan:result.answer,usage:result.usage,routing:result.routing});
      }
      fail(404,'route','Not found.');
    }catch(e){
      if(e instanceof PublicError){
        if(e.status===429&&Number.isFinite(e.extra?.resetAt)){
          res.setHeader('Retry-After',String(Math.max(1,Math.ceil((e.extra.resetAt-Date.now())/1000))));
        }
        send(e.status,{error:e.message,code:e.code,...e.extra});
      }else{
        console.error(JSON.stringify({event:'request_failed',category:e?.name||'Error'}));
        send(503,{error:'Talby is temporarily unavailable. Please try again.',code:'unavailable'});
      }
    }
  });
  server.requestTimeout=60000;server.headersTimeout=15000;server.keepAliveTimeout=5000;return server;
}
module.exports={createServer};
