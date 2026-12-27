'use strict';
// Reproducible capacity and cost model for Talby Cloud Answers. Every price comes from
// server/model-registry.json (official pages, verified dates inside); every assumption is below
// and printed with the result. Run: node scripts/cloud-capacity-model.cjs [--json]
const {catalog}=require('../server/model-registry.cjs');
const price=id=>{const m=catalog.models.find(x=>`${x.provider}:${x.model}`===id);return {in:m.prices.input,out:m.prices.output,rate:m.rateLimits};};
// ---- assumptions (all estimates, not measurements) ----
const A={inputTokens:700,outputTokens:350,   // system prompt ~250 + short history + question; ~250 words out
  efficientShare:0.9,                        // routing sends 9 in 10 to the efficient tier (cost weight 0.55, quality 'high' only for hard tasks)
  cacheHit:0.10,                             // timeless-question cache; typical consumer assistants repeat popular questions, measured value unknown
  efficient:'anthropic:claude-haiku-5-5',advanced:'anthropic:claude-sonnet-5-5',cheapOpen:'groq:openai/gpt-oss-120b',cerebras:'cerebras:gpt-oss-120b',
  premiumBudgetUsd:2.7,freeCloudDailyUsd:0.01,dauShare:0.25,
  infraBaseUsd:25,infraPerThousandUsersUsd:3,   // small VPS + SQLite/Postgres + monitoring, estimate
  usage:{light:5,average:20,heavy:80}};          // answers per active user per day, estimate
const cost=(id,i=A.inputTokens,o=A.outputTokens)=>{const p=price(id);return (i*p.in+o*p.out)/1e6;};
const per={haiku:cost(A.efficient),sonnet:cost(A.advanced),groq:cost(A.cheapOpen),cerebras:cost(A.cerebras)};
const blended=(A.efficientShare*per.haiku+(1-A.efficientShare)*per.sonnet)*(1-A.cacheHit);
const blendedOpen=(A.efficientShare*per.groq+(1-A.efficientShare)*per.sonnet)*(1-A.cacheHit);
const out={assumptions:A,perAnswerUsd:{...per,blendedHaikuSonnet:blended,blendedGroqSonnet:blendedOpen}};
// Free pooled capacity per day from VERIFIED free quotas (organization-wide, not per user).
const tokensPerAnswer=A.inputTokens+A.outputTokens;
const free={groq:Math.min(price(A.cheapOpen).rate.rpd,Math.floor(price(A.cheapOpen).rate.tpd/tokensPerAnswer)),routerUnpaid:50,routerAfter10Usd:1000,cerebrasTrial:Math.floor(1_000_000/tokensPerAnswer)};
out.freePooledAnswersPerDay={...free,verifiedProductionSafe:free.groq+free.routerUnpaid,note:'Cerebras trial and a third-party router-after-credit are shown for reference; Cerebras trial commercial terms are not verified, a third-party router free models are labelled by a third-party router as not suitable for production.'};
// Premium: how many answers the capped AI budget buys.
out.premium={answersPerMonthBudgetCapped:Math.floor(A.premiumBudgetUsd/blended),answersPerDay:Math.floor(A.premiumBudgetUsd/blended/30),
  efficientOnlyPerMonth:Math.floor(A.premiumBudgetUsd/(per.haiku*(1-A.cacheHit))),openEfficientPerMonth:Math.floor(A.premiumBudgetUsd/((A.efficientShare*per.groq+(1-A.efficientShare)*per.sonnet)*(1-A.cacheHit)))};
// Sponsored free-cloud pool: what 1 US cent a day buys.
out.freeSponsoredPool={answersPerDayPerCent:Math.floor(A.freeCloudDailyUsd/blended)};
// Scenarios: users, 25% daily active, 3 usage mixes, 5% Premium, all Free users on-device first so 20% of their asks reach the sponsored cloud pool.
const scen=[100,1000,5000,10000,50000,100000].map(users=>{
  const dau=Math.round(users*A.dauShare),avg=A.usage.average,reqDay=dau*avg,mix={light:0.4,average:0.45,heavy:0.15};
  const mean=mix.light*A.usage.light+mix.average*A.usage.average+mix.heavy*A.usage.heavy;
  const premiumUsers=Math.round(users*0.05),freeUsers=users-premiumUsers;
  const premiumCostMonth=Math.min(A.premiumBudgetUsd,mean*30*blended)*premiumUsers;      // cap enforced by the gateway
  const freeCloudCostMonth=Math.min(freeUsers*A.dauShare*mean*0.2*blended*30,A.freeCloudDailyUsd*30*Math.max(1,users/1000));
  const ai=premiumCostMonth+freeCloudCostMonth,infra=A.infraBaseUsd+A.infraPerThousandUsersUsd*users/1000;
  return {users,dailyActive:dau,answersPerActiveUserPerDayMean:+mean.toFixed(1),dailyRequestsAll:Math.round(dau*mean),monthlyRequestsAll:Math.round(dau*mean*30),
    aiCostUsdMonth:+ai.toFixed(2),infraUsdMonth:+infra.toFixed(2),totalUsdMonth:+(ai+infra).toFixed(2),premiumUsers,premiumRevenueEurMonth:+(premiumUsers*9.99).toFixed(2),
    costPerCloudAnswerUsd:+blended.toFixed(6),costPerPremiumUserUsdMonth:+Math.min(A.premiumBudgetUsd,mean*30*blended).toFixed(2)};
});
out.scenarios=scen;
if(process.argv.includes('--json')){console.log(JSON.stringify(out,null,2));}
else{console.log('Per answer (USD):',JSON.stringify(out.perAnswerUsd));console.log('Free pooled answers/day:',JSON.stringify(out.freePooledAnswersPerDay));console.log('Premium:',JSON.stringify(out.premium));console.log('Sponsored free pool, 1 US cent/day buys:',out.freeSponsoredPool.answersPerDayPerCent,'answers');console.table(scen);}
