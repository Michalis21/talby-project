'use strict';
const fs=require('node:fs'),path=require('node:path');
const {openUsageRecorder}=require('../src/core/ai-usage.cjs');
const {Store}=require('./store.cjs');const {Auth}=require('./auth.cjs');const {Billing}=require('./billing.cjs');const {Router}=require('./router.cjs');const {createServer}=require('./http.cjs');const {validateRoutes}=require('./policy.cjs');
const {DEFAULT_PLANS}=require('./plan-policy.cjs');
const {resolveRoutes,validateCatalog}=require('./model-registry.cjs');
const {verifyStripeConfiguration}=require('./stripe-config.cjs');
const {readPreviewSettings,createFirebaseVerifier,createPreviewBilling}=require('./preview-billing.cjs');
async function main(){
  const origin=new URL(process.env.TALBY_PUBLIC_ORIGIN||'http://127.0.0.1:8787');
  if(origin.pathname!=='/'||origin.search||origin.hash||origin.username||origin.password||(origin.protocol!=='https:'&&!(process.env.NODE_ENV!=='production'&&origin.hostname==='127.0.0.1'&&origin.protocol==='http:')))throw new Error('Use an HTTPS public origin; loopback HTTP is development-only.');
  const host=process.env.HOST||'127.0.0.1';
  const port=Number(process.env.PORT||8787);
  const trustLoopbackProxy=process.env.TALBY_TRUST_LOOPBACK_PROXY==='1';
  if(trustLoopbackProxy&&host!=='127.0.0.1')throw new Error('Trusted proxy mode requires a loopback-only gateway listener.');
  const routes=validateRoutes(resolveRoutes(JSON.parse(process.env.TALBY_ROUTES||'[]')),{strict:true});
  const preview=readPreviewSettings(process.env,{origin:origin.origin,host,port,routes,trustLoopbackProxy});
  const {stripe,live,priceId,yearlyPriceId,portalId,webhookSecret}=await verifyStripeConfiguration();
  if(preview&&(!stripe||live||!webhookSecret))throw new Error('Configure verified Stripe test resources before enabling preview billing.');
  const data=path.resolve(process.env.TALBY_DATA||path.join(__dirname,'data'));fs.mkdirSync(data,{recursive:true,mode:0o700});const store=new Store(path.join(data,preview?'talby-billing-preview.sqlite':'talby.sqlite'),Date.now,process.env.TALBY_PLAN_POLICY?JSON.parse(process.env.TALBY_PLAN_POLICY):undefined);
  store.syncModelCatalog(validateCatalog(require('./model-registry.json')));
  const {createRemoteJWKSet,jwtVerify}=await import('jose'),jwks=createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
  const auth=new Auth({store,origin:origin.origin,clientId:process.env.GOOGLE_CLIENT_ID,clientSecret:process.env.GOOGLE_CLIENT_SECRET,verifyIdentity:async id=>{const {payload}=await jwtVerify(id,jwks,{issuer:['https://accounts.google.com','accounts.google.com'],audience:process.env.GOOGLE_CLIENT_ID,algorithms:['RS256'],maxTokenAge:'10m'});return payload;}});
  const billing=new Billing({store,stripe,priceId,yearlyPriceId,portalId,origin:origin.origin,live,preview:Boolean(preview)});
  const previewBilling=preview?createPreviewBilling({key:preview.key,verifyIdentity:createFirebaseVerifier({jwtVerify,createRemoteJWKSet},preview.projectId),store,billing}):null;
  const budget=Number(process.env.TALBY_DAILY_BUDGET_USD||(process.env.NODE_ENV==='production'&&routes.length?'0':'10'));
  const dailyBudgetMicro=Math.floor(budget*1000000);
  if(!Number.isSafeInteger(dailyBudgetMicro)||dailyBudgetMicro<1||budget>10000)throw new Error('Set an explicit, finite daily company budget for cloud routes.');
  const freeDailyBudgetMicro=Math.floor(Number(process.env.TALBY_FREE_DAILY_BUDGET_USD||'0')*1000000);
  if(!Number.isSafeInteger(freeDailyBudgetMicro)||freeDailyBudgetMicro<0||freeDailyBudgetMicro>=dailyBudgetMicro)throw new Error('The sponsored Free pool must be zero or smaller than the company budget.');
  // Ceiling for one answer, including its fallback attempts. Protects against a misconfigured route or plan.
  const maxRequestMicro=Math.floor(Number(process.env.TALBY_MAX_REQUEST_USD||'0.5')*1000000);
  if(!Number.isSafeInteger(maxRequestMicro)||maxRequestMicro<1||maxRequestMicro>dailyBudgetMicro)throw new Error('TALBY_MAX_REQUEST_USD must be a positive amount no larger than the daily budget.');
  const usageRecorder=openUsageRecorder(path.join(data,'ai-usage.sqlite'),{source:'talby_runtime',
    environment:live?'production':preview||process.env.NODE_ENV==='production'?'staging':'development',
    warn:code=>console.warn(JSON.stringify({event:code,location:'gateway'}))});
  const {QuotaManager}=require('./quota.cjs');
  const router=new Router({store,routes,dailyBudgetMicro,freeDailyBudgetMicro,maxRequestMicro,usageRecorder,policy:process.env.TALBY_ROUTING_POLICY?JSON.parse(process.env.TALBY_ROUTING_POLICY):undefined});
  router.quota=new QuotaManager();
  router.cache=new (require('./answer-cache.cjs').AnswerCache)();
  if(live&&(!billing.configured()||!auth.configured()||!router.planOffers().premium.cloudAvailable))throw new Error('Live billing requires Google sign-in and a configured Premium cloud route.');
  if(live&&['dailyRequests','periodRequests','maxInput','maxOutput','budgetMicro'].some(key=>store.plans.premium[key]!==DEFAULT_PLANS.premium[key]))throw new Error('The live Premium policy must match the verified launch offer.');
  const {TolbyCloud}=require('./tolby-cloud.cjs');
  // Cloud Tolby runs read-only page and price watches while a Premium PC is off. Briefs are answered through the Premium router (same budget and limits); a user who is not Premium gets nothing.
  const tolbyCloud=new TolbyCloud({db:store.db,now:store.now,answer:require('./tolby-cloud.cjs').briefAnswerFor({store,router})});store.tolbyCloud=tolbyCloud;
  const tolbyTick=setInterval(()=>{tolbyCloud.tick(id=>{const u=store.user(id);return !!u&&u.plan==='premium'&&u.paid_until>store.now();}).catch(()=>{});},300000);tolbyTick.unref();
  const server=createServer({store,auth,billing,router,stripe,webhookSecret,adminToken:process.env.TALBY_ADMIN_TOKEN,trustLoopbackProxy,previewBilling,tolbyCloud});
  server.listen(port,host,()=>console.log(JSON.stringify({event:'gateway_ready',port,accounts:!preview&&auth.configured(),billing:billing.configured(),previewBilling:!!preview,routes:routes.length,mode:live?'live':'test'})));
  store.clean();const cleanup=setInterval(()=>{store.clean();tolbyCloud.clean();usageRecorder?.clean();},3600000);cleanup.unref();
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{server.close(()=>{usageRecorder?.close();store.close();process.exit(0);});setTimeout(()=>process.exit(1),65000).unref();});
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exit(1);});
module.exports={main};
